/*
  KRİTER KAYNAK DENETİMİ (14.12.2026). Kriter setindeki HER kural (madde
  tavanı, yayın puanı, faaliyet puanı, atıf, ortak yazarlık, grup tavanı,
  koşul) resmî ÜAK PDF'inin bir sayfasına, bendine ve o sayfadan birebir
  bir alıntıya bağlanır. Bu modül iki şeyi denetler:
    1. Alıntı, kaynağın gösterdiği belgenin GÖSTERİLEN SAYFASINDA geçiyor mu
       (boşluk ve satır sonundan bağımsız; PDF metni yaklaşık boşluklu).
    2. Kuralın sayıları (puan, tavan, asgari) alıntıda geçiyor mu
       ("doksan (90)", "en az üç" gibi yazıyla da).
  Eskiden (13.12.2026) kaynak yalnızca "bağlantı + sayfa" idi ve sayfada
  ne yazdığına bakılmıyordu: yanlış sayfa ya da uydurulmuş bir eşik
  "kaynaklı" görünüyordu. ArvoAI taslağı bu denetimden geçmeden uzman
  onayına gidemez; ilk madde veritabanında da var
  (private.arvo_docentlik_alinti_denetimi, aynı anahtar kuralıyla),
  ikincisi yalnızca burada (sayıların yazıyla da geçebilmesi SQL'de
  kırılgan olurdu) ve onay işlemi bunu sunucuda ayrıca sorar.

  Saf modül; testi tests/unit/docentlik-kaynak-denetimi.test.ts.
*/
import { GENEL_KURAL_ADLARI, YAYIN_SARTI_ADI, type GenelKurallar, type Kaynak, type KriterKurallari, type Olcut } from "./puan";

export type KuralYeri = { yer: string; etiket: string; kaynak: Kaynak | undefined; sayilar: number[] };

/* Yer adları veritabanındaki denetimle aynı (alinti_denetimi): değiştirirseniz ikisini birlikte değiştirin. */
export function kurallarinKaynaklari(k: KriterKurallari): KuralYeri[] {
  const out: KuralYeri[] = [];
  for (const m of k.maddeler ?? []) out.push({ yer: `madde:${m.kod}`, etiket: m.ad, kaynak: m.kaynak, sayilar: m.tavan == null ? [] : [m.tavan] });
  (k.yayin_puanlari ?? []).forEach((y, i) => out.push({ yer: `yayin:${i + 1}`, etiket: y.ad, kaynak: y.kaynak, sayilar: [y.puan] }));
  for (const f of k.faaliyetler ?? []) out.push({ yer: `faaliyet:${f.alan}`, etiket: FAALIYET_ETIKETI[f.alan] ?? f.alan, kaynak: f.kaynak, sayilar: [f.puan] });
  if (k.atif) out.push({ yer: "atif", etiket: "Atıf puanları", kaynak: k.atif.kaynak, sayilar: [...new Set([k.atif.wos, k.atif.scopus, k.atif.bkci, k.atif.trd, k.atif.diger])].filter((n) => n > 0) });
  if (k.ortak_yazarlik) {
    const o = k.ortak_yazarlik;
    out.push({ yer: "ortak_yazarlik", etiket: "Ortak yazarlık katsayıları", kaynak: o.kaynak, sayilar: o.kural === "baslica" ? [o.iki_baslica, o.iki_diger] : [] });
  }
  for (const [ad, tavan] of Object.entries(k.grup_tavanlari ?? {})) out.push({ yer: `grup:${ad}`, etiket: `Alt tavan (${ad})`, kaynak: k.grup_tavan_kaynaklari?.[ad], sayilar: [tavan] });
  for (const c of k.kosullar ?? []) out.push({ yer: `kosul:${c.kod}`, etiket: c.ad, kaynak: c.kaynak, sayilar: olcutSayilari(c.olcut) });
  /*
    15.12.2026: sayısız genel kurallar ve motorun hesaplamadığı kurallar da
    kaynaklı birer satır. Eskiden "tez yayını yalnız 3. maddede", "her eser
    tek bölümde" ve "doktora sonrası puana 3. madde girmez" kuralları
    kurallarda vardı ama hiçbir sayfaya bağlanmıyordu; uzman onları
    belgeyle karşılaştıramıyordu.
  */
  /*
    "Hariç" kuralı (15.12.2026) kaynağıyla ayrı bir kural; ama yalnızca
    kaynağı yazılmışsa ya da set PDF'ten çıkarıldıysa (cikarim). Elle
    hazırlanmış eski setlerde (Sağlık resmî taslağı) liste kaynaksız
    duruyordu: onları birden "kaynağı eksik" yapıp onayı kapatmamak için.
    PDF'ten gelen sette kaynak eksikse kural işaretli görünür.
  */
  if (k.doktora_sonrasi_haric?.length && (k.doktora_sonrasi_haric_kaynak || k.cikarim)) out.push({ yer: "haric", etiket: `Doktora sonrası puana katılmaz: ${k.doktora_sonrasi_haric.join(", ")}`, kaynak: k.doktora_sonrasi_haric_kaynak, sayilar: [] });
  /*
    Genel kurallar (15.12.2026'dan beri adıyla: genel:<ad>). Eskiden yalnızca
    tez_yayinlari ve tek_bolum vardı; Eğitim Bilimleri'nin yedi
    "desteklenmeyen" kuralı motora alınınca hepsi buradan kaynaklı satır
    oldu. Veritabanındaki arvo_docentlik_kural_kaynaklari genel nesnesinin
    BÜTÜN anahtarlarını aynı adla sayar.
  */
  for (const ad of Object.keys(GENEL_KURAL_ADLARI) as (keyof GenelKurallar)[]) {
    const x = k.genel?.[ad];
    if (!x || typeof x !== "object") continue;
    out.push({ yer: `genel:${ad}`, etiket: GENEL_KURAL_ADLARI[ad], kaynak: x.kaynak, sayilar: genelSayilari(k.genel!, ad) });
  }
  (k.yayin_puanlari ?? []).forEach((y, i) => { if (y.sart) out.push({ yer: `yayin_sart:${i + 1}`, etiket: `${y.ad} · şart: ${YAYIN_SARTI_ADI[y.sart.beyan] ?? y.sart.beyan}`, kaynak: y.sart.kaynak, sayilar: [] }); });
  for (const d of k.desteklenmeyen ?? []) out.push({ yer: `destek:${d.kod}`, etiket: d.ad, kaynak: d.kaynak, sayilar: [] });
  for (const n of k.nitel_sartlar ?? []) out.push({ yer: `nitel:${n.kod}`, etiket: n.ad, kaynak: n.kaynak, sayilar: [] });
  return out;
}

const FAALIYET_ETIKETI: Record<string, string> = {
  doktora_tez: "Doktora tez danışmanlığı", yl_tez: "Yüksek lisans tez danışmanlığı", proje_yurutucu: "Proje yürütücülüğü",
  proje_arastirmaci: "Proje araştırmacılığı", proje_danisman: "Proje danışmanlığı", proje_uluslararasi: "Uluslararası proje",
  proje_arge: "Ar-Ge projesi", bap_yurutucu: "BAP yürütücülüğü", ders_yariyil: "Ders (yarıyıl)", ders_yillik: "Ders (yıllık program, yıl)", patent_uluslararasi: "Uluslararası patent",
  patent_ulusal: "Ulusal patent", faydali_model: "Faydalı model", patent_basvuru: "Patent başvurusu", odul: "Ödül",
  editor_indeksli_yil: "İndeksli dergi editörlüğü", editor_kitap: "Kitap editörlüğü", editor_trd_yil: "TR Dizin dergi editörlüğü",
  h5: "h-indeksi", yurtdisi: "Yurt dışı araştırma",
};

/* Genel kuralın alıntıda geçmesi gereken sayıları (yarı = 0,5 yazıyla da geçer). */
function genelSayilari(g: GenelKurallar, ad: keyof GenelKurallar): number[] {
  if (ad === "kadro_yili" && g.kadro_yili) return [...new Set([g.kadro_yili.asgari_yil, g.kadro_yili.puan])];
  if (ad === "ansiklopedi" && g.ansiklopedi) return [g.ansiklopedi.adet];
  if (ad === "es_danisman" && g.es_danisman) return [g.es_danisman.carpan];
  return [];
}

function olcutSayilari(o: Olcut): number[] {
  if (o.tur === "ve" || o.tur === "veya") return [...new Set(o.olcutler.flatMap(olcutSayilari))];
  if (o.tur === "doktora_unvani") return [];
  return [o.asgari];
}

/*
  Karşılaştırma anahtarı. Veritabanındaki private.arvo_docentlik_anahtar
  ile AYNI: NFC, tırnak/tire birliği, yumuşak tire silinir, BÜTÜN boşluklar
  silinir. PDF çıkarıcısı sözcük içine boşluk koyabildiği ("Ür etilmiş")
  ve satır sonu alıntıda boşluk olduğu için boşluk karşılaştırmaya girmez.
  Büyük/küçük harf korunur: alıntı birebir olmalı.
*/
export function anahtar(m: string): string {
  return m.normalize("NFC")
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”„]/g, "\"")
    .replace(/[–—−]/g, "-")
    .replace(/­/g, "")
    .replace(/[ \t\n\r\f\v   ]+/g, "");
}

const BIRLER = ["", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz"];
const ONLAR = ["", "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan"];

/* 1–100 arası tamsayının yazıyla yazılışı ("elli beş", "doksan", "yüz"); bileşik sayıda boşluk isteğe bağlı. */
function sayiSozcugu(n: number): string | null {
  if (!Number.isInteger(n) || n < 1 || n > 100) return null;
  if (n === 100) return "yüz";
  const o = ONLAR[Math.floor(n / 10)], b = BIRLER[n % 10];
  return o && b ? `${o}\\s?${b}` : o || b;
}

/** Sayı alıntıda geçiyor mu: rakamla ("0.8", "0,8", "30") ya da yazıyla ("üç", "ikisinde", "elli beş"). */
export function sayiGeciyor(alinti: string, n: number): boolean {
  const metin = alinti.normalize("NFC");
  const yazimlar = new Set([String(n), String(n).replace(".", ",")]);
  for (const y of yazimlar) {
    const kacis = y.replace(/[.]/g, "\\.");
    // Başka bir sayının parçası olmasın ("2020" içindeki "20", "10.5" içindeki "10" değil).
    if (new RegExp(`(^|[^0-9.,])${kacis}(?![0-9]|[.,][0-9])`).test(metin)) return true;
  }
  /*
    "biri" (= içlerinden bir tanesi) 1'dir: Eğitim Bilimleri Tablo 1,
    madde 2 "biri a bendinden olmak üzere en az iki yayın". Eskiden "bir"
    ek almadığı için ("birlikte" yanlış eşleşmesin) bu alıntı "1 geçmiyor"
    diye reddediliyordu. Yalnızca tam sözcük "biri".
  */
  if (n === 1 && /(^|[^\p{L}])biri([^\p{L}]|$)/u.test(metin.toLocaleLowerCase("tr"))) return true;
  /* "yarısını alır" 0,5'tir (15.12.2026, eş danışman kuralı); "yarıyıl" yarım sayılmasın. */
  if (n === 0.5 && /(^|[^\p{L}])yarı(sı|sını|sın|m)?([^\p{L}]|$)/u.test(metin.toLocaleLowerCase("tr"))) return true;
  const s = sayiSozcugu(n);
  if (!s) return false;
  // Ek alabilir ("ikisinde", "üçü"); yalnızca "bir" ve "on" ek almaz ("birlikte", "önce" yanlış eşleşmesin).
  const ek = s === "bir" || s === "on" ? "" : "\\p{L}{0,6}";
  return new RegExp(`(^|[^\\p{L}])${s}${ek}([^\\p{L}]|$)`, "u").test(metin.toLocaleLowerCase("tr"));
}

export type BelgeMetni = { url: string; sayfalar: string[] };
export type KaynakDurumu = "tamam" | "kaynak_yok" | "bent_yok" | "alinti_yok" | "belge_yok" | "sayfa_yok" | "alinti_sayfada_yok" | "sayi_alintida_yok";
export type KaynakSonucu = KuralYeri & { durum: KaynakDurumu; aciklama: string | null; bulunduguSayfa: number | null; eksikSayilar: number[] };

export const ALINTI_EN_AZ = 8;
export const ALINTI_EN_COK = 600;

export const DURUM_ACIKLAMASI: Record<KaynakDurumu, string> = {
  tamam: "Alıntı sayfada ve sayılar alıntıda",
  kaynak_yok: "Kaynak (https bağlantı + sayfa) yok",
  bent_yok: "Bent yazılmamış",
  alinti_yok: `Alıntı yok ya da çok kısa (en az ${ALINTI_EN_AZ} karakter)`,
  belge_yok: "Bu bağlantının PDF'i yüklenmedi",
  sayfa_yok: "Belgede böyle bir sayfa yok",
  alinti_sayfada_yok: "Alıntı gösterilen sayfada geçmiyor",
  sayi_alintida_yok: "Kuralın sayısı alıntıda geçmiyor",
};

/** Tek kuralın denetimi (belgeler: yüklenen PDF'lerin sayfa metinleri). */
export function kaynagiDenetle(y: KuralYeri, belgeler: BelgeMetni[]): KaynakSonucu {
  const sonuc = (durum: KaynakDurumu, ek: Partial<KaynakSonucu> = {}): KaynakSonucu =>
    ({ ...y, durum, aciklama: DURUM_ACIKLAMASI[durum], bulunduguSayfa: null, eksikSayilar: [], ...ek });
  const k = y.kaynak;
  if (!k || typeof k.url !== "string" || !/^https:\/\//.test(k.url) || typeof k.sayfa !== "number" || !Number.isInteger(k.sayfa) || k.sayfa < 1) return sonuc("kaynak_yok");
  if (!k.bent || !k.bent.trim()) return sonuc("bent_yok");
  if (!k.alinti || k.alinti.trim().length < ALINTI_EN_AZ || k.alinti.length > ALINTI_EN_COK) return sonuc("alinti_yok");
  const belge = belgeler.find((b) => b.url === k.url);
  if (!belge) return sonuc("belge_yok");
  if (k.sayfa > belge.sayfalar.length) return sonuc("sayfa_yok");
  const a = anahtar(k.alinti);
  if (!anahtar(belge.sayfalar[k.sayfa - 1]).includes(a)) {
    const baska = belge.sayfalar.findIndex((s) => anahtar(s).includes(a));
    return sonuc("alinti_sayfada_yok", {
      bulunduguSayfa: baska >= 0 ? baska + 1 : null,
      // Ek sayıya göre değişir ("s. 3'te", "s. 2'de"); ek yazmamak için "metninde" kalıbı.
      aciklama: baska >= 0 ? `Alıntı s. ${k.sayfa} metninde yok, s. ${baska + 1} metninde geçiyor` : "Alıntı belgenin hiçbir sayfasında geçmiyor",
    });
  }
  const eksik = y.sayilar.filter((n) => !sayiGeciyor(k.alinti!, n));
  if (eksik.length) return sonuc("sayi_alintida_yok", { eksikSayilar: eksik, aciklama: `Kuralın sayısı alıntıda geçmiyor: ${eksik.join(", ")}` });
  return sonuc("tamam");
}

export type KaynakDenetimi = { sonuclar: KaynakSonucu[]; tamam: number; sorunlu: number };

export function kaynaklariDenetle(k: KriterKurallari, belgeler: BelgeMetni[]): KaynakDenetimi {
  const sonuclar = kurallarinKaynaklari(k).map((y) => kaynagiDenetle(y, belgeler));
  const tamam = sonuclar.filter((s) => s.durum === "tamam").length;
  return { sonuclar, tamam, sorunlu: sonuclar.length - tamam };
}

/*
  Sayfa düzeltmesi (15.12.2026): alıntısı gösterilen sayfada değil de
  belgenin tek bir başka sayfasında geçen kuralın sayfasını düzeltir;
  orijinal sayfa kaynak.sayfa_duzeltildi'de kalır. Kurallar yerinde
  değiştirilir; düzeltilen kural sayısı döner.
*/
/*
  GENEL KURALIN KAPSAMI (15.12.2026). "Her çalışma tek bölümde puanlanır",
  "tez yayını yalnız kendi maddesinde" ve "ortak yazar payı" belgenin
  TAMAMINA uygulanır; kaynakları da kapsamı böyle yazan hüküm olmalı.
  Eskiden yalnız alıntının sayfada geçtiğine bakılıyordu: gerçek ArvoAI
  koşusunda (Eğitim Bilimleri Tablo 1) tek bölüm kuralı s. 1'deki genel
  hüküm yerine s. 2'deki "Bu madde kapsamında … aynı kitaptaki
  bölümlerden sadece biri" cümlesine bağlandı — alıntı sayfada birebir
  geçtiği için denetimden "tamam" diye geçti. Kaynak bir maddeye aitse
  (bent "Madde n…" ya da alıntı "Bu madde…") kural "belirsiz" işaretlenir:
  silinmez, uzman PDF'te doğru hükmü bulup düzeltir. Model istemi aynı
  şeyi ister (arvoai.ts); bu denetim modelin uymadığı durum için.
  Kurallar yerinde değiştirilir; işaretlenen kuralların yer adları döner.
*/
const MADDE_BENDI = /^\s*madde\s*\d/i;
const MADDE_ALINTISI = /\bbu\s+madde(nin|den|si)?\b/i;
export function genelKapsamiDenetle(k: KriterKurallari): string[] {
  const yerler: [string, Kaynak | undefined][] = [
    ["genel:tek_bolum", k.genel?.tek_bolum?.kaynak],
    ["genel:tez_yayinlari", k.genel?.tez_yayinlari?.kaynak],
    ["ortak_yazarlik", k.ortak_yazarlik?.kaynak],
  ];
  const isaretlenen: string[] = [];
  for (const [yer, kaynak] of yerler) {
    if (!kaynak || kaynak.belirsiz?.trim() || kaynak.celiski?.trim()) continue;
    const bent = MADDE_BENDI.test(kaynak.bent ?? "");
    if (!bent && !MADDE_ALINTISI.test(kaynak.alinti ?? "")) continue;
    kaynak.belirsiz = `Kaynak yalnız bir maddeye ait (${(kaynak.bent ?? "").trim() || `s. ${kaynak.sayfa}`}); belgenin tamamına uygulandığını yazan hükmü PDF'te gösterin.`;
    isaretlenen.push(yer);
  }
  return isaretlenen;
}

/*
  ALINTI TAMAMLAMA (15.12.2026). Gerçek ArvoAI kabulünde (0eb13bc9) atıf
  kuralının dört puanı (3, 2, 2, 1) doğru okundu ama alıntı yalnız a)
  bendiydi ("… atıf 3"); denetim "2, 1 alıntıda geçmiyor" dedi ve Madde 5
  ön puandan düştü (107,5 yerine 99,5). Alıntı sayfada birebir geçiyorsa
  devamı PDF'in KENDİ metninden alınır: sonraki satırlar, bir sonraki
  madde başlığına ("6. Lisansüstü …") ya da sekiz satıra kadar, kuralın
  bütün sayıları geçene dek. Sayılar o aralıkta yoksa hiçbir şey
  değişmez; uydurma ya da başka sayfadaki alıntıya dokunulmaz. Kurallar
  yerinde değiştirilir; tamamlanan kural sayısı döner.
*/
const MADDE_BASLIGI = /^\s*\d{1,2}\.\s+\p{Lu}/u;
/* anahtar() ile aynı karakter birliği, boşluklar korunarak: tamamlanan alıntı sayfa metnine anahtar() eşitliğiyle bağlı kalır. */
const duzle = (m: string) => m.normalize("NFC").replace(/[’‘`´]/g, "'").replace(/[“”„]/g, "\"").replace(/[–—−]/g, "-").replace(/\u00ad/g, "");
export function alintilariTamamla(k: KriterKurallari, belgeler: BelgeMetni[]): number {
  let n = 0;
  for (const y of kurallarinKaynaklari(k)) {
    const kaynak = y.kaynak;
    if (!kaynak?.alinti || kaynagiDenetle(y, belgeler).durum !== "sayi_alintida_yok") continue;
    const sayfa = belgeler.find((b) => b.url === kaynak.url)?.sayfalar[kaynak.sayfa - 1];
    if (!sayfa) continue;
    const metin = duzle(sayfa);
    const harfler = [...anahtar(kaynak.alinti)].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const bulunan = new RegExp(harfler.join("\\s*"), "u").exec(metin);
    if (!bulunan) continue;
    let aday = bulunan[0];
    for (const satir of metin.slice(bulunan.index + aday.length).split("\n").slice(0, 9)) {
      if (MADDE_BASLIGI.test(satir)) break;
      const sonraki = `${aday}${aday.endsWith(" ") ? "" : " "}${satir.trim()}`.replace(/\s+/g, " ").trim();
      if (sonraki.length > ALINTI_EN_COK) break;
      aday = sonraki;
      if (y.sayilar.every((s) => sayiGeciyor(aday, s))) {
        kaynak.alinti_tamamlandi = kaynak.alinti;
        kaynak.alinti = aday;
        n++;
        break;
      }
    }
  }
  return n;
}

export function sayfalariDuzelt(k: KriterKurallari, belgeler: BelgeMetni[]): number {
  let n = 0;
  for (const y of kurallarinKaynaklari(k)) {
    const sonuc = kaynagiDenetle(y, belgeler);
    if (sonuc.durum !== "alinti_sayfada_yok" || !sonuc.bulunduguSayfa || !y.kaynak) continue;
    y.kaynak.sayfa_duzeltildi = y.kaynak.sayfa;
    y.kaynak.sayfa = sonuc.bulunduguSayfa;
    n++;
  }
  return n;
}
