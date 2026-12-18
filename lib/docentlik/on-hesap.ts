/*
  DOÇENTLİK · OTOMATİK ÖN HESAPLAMA (15.12.2026, 20261215103927).

  Aday formu gönderdiğinde alanın onaylı seti yoksa, ArvoAI'nın ÜAK
  PDF'inden çıkardığı TASLAK set (ya da başka dönemin onaylı seti) ile
  hesap yapılır. Eskiden taslak hiçbir hesapta kullanılmıyordu: personel
  her kuralı tek tek inceleyip uzman onaylayana kadar CRM "Kriter
  doğrulaması bekleniyor" yazıyordu.

  Kural kural karar:
    - Kaynak denetiminden (alıntı PDF'in gösterilen sayfasında, kuralın
      sayısı alıntıda; lib/docentlik/kaynak-denetimi.ts) geçen ve
      okunamıyor/çelişkili işaretli OLMAYAN kural hesapta kullanılır.
      Personelin kural kural onayı ŞART DEĞİL.
    - Geçmeyen PUAN kuralı (yayın satırı, faaliyet, atıf) hesaba katılmaz:
      doğrulanmamış bir puanla ön puanı şişirmektense eksik göstermek
      temkinli taraf. Etkilediği madde ve koşul "İnceleme gerekli" olur.
    - Geçmeyen YAPI kuralı (madde tavanı, ortak yazarlık, alt tavan, koşul)
      yazıldığı gibi uygulanır ama dayandığı sonuç "İnceleme gerekli" olur:
      tavanı ya da koşulu atlamak sonucu daha da yanlış yapardı.
    - Yalnızca adayın beyanında GERÇEKTEN kullanılan kural sonucu etkiler:
      adayın patenti yoksa okunamayan patent satırı onun sonucunu
      incelemeye düşürmez.
    - Dönem ya da alan eşleşmiyorsa, dönem PDF'te yazmıyor ve doğrulanmadıysa
      ya da motorun hesaplamadığı (desteklenmeyen) kural çözülmediyse
      sonucun tamamı "İnceleme gerekli".
  Kısmi ön hesaplama (15.12.2026): çözülmemiş bir kural (motorun
  hesaplamadığı, ya da beyanda bilgisi olmadığı için uygulanamayan) adayın
  KULLANDIĞI bir maddeyi etkiliyorsa o madde toplama girmez, nedeni ve
  olası puanı yazılır; durum "Kısmi ön hesaplama". Eskiden aynı durum
  bütün sonucu "İnceleme gerekli" yapıyordu ve hangi maddenin neden
  eksik kaldığı yazmıyordu. "İnceleme gerekli" artık yalnızca sonucun
  TAMAMINI etkileyen nedenler için (dönem/alan uyuşmazlığı, maddeye
  bağlanamayan kural).
  Uzman seti onaylayınca aynı beyan onaylı setle yeniden hesaplanır
  (onayliHesapla) ve sonuç "Doğrulandı" olur; ön hesaplamanın özeti
  `hesap.onceki`de kalır.

  Saf modül; testi tests/unit/docentlik-on-hesap.test.ts.
*/
import { donemAdi, type AdayBeyani } from "./beyan";
import { tabloDonemi } from "./deneme-seti";
import { kaynaklariDenetle, kurallarinKaynaklari, type BelgeMetni, type KaynakSonucu } from "./kaynak-denetimi";
import { belirsizMi, cozulmemisDesteklenmeyen } from "./kriter-durumu";
import { ansiklopediBolumleri, faaliyetAdedi, olcutMaddeleri, onPuanHesapla, puanYazisi, yayinSiniflandir, type KriterKurallari, type KriterSeti, type OnPuan } from "./puan";

export type HesapDurumu = "on_hesap" | "kismi" | "inceleme_gerekli" | "dogrulandi";

/** Bir puanın dayandığı ÜAK kuralı: bent, PDF sayfası, alıntı ve denetim sonucu. */
export type Dayanak = { etiket: string; bent: string | null; sayfa: number | null; alinti: string | null; url: string | null; gecti: boolean; neden: string | null };

export type HesapBilgisi = {
  mod: "on_hesap" | "onayli";
  durum: HesapDurumu;
  /** Hesapta kullanılan setin durumu (taslak: PDF'ten çıkarıldı, uzman onaylamadı). */
  setDurumu: "taslak" | "dogrulandi";
  /** Formun alanı ve dönemi (setinkiyle eşleşmeyebilir). */
  hedef: { temel_alan: string; donem: string };
  /** Sonucun TAMAMINI incelemeye düşüren nedenler (dönem/alan, desteklenmeyen kural). */
  nedenler: string[];
  /** Kural yeri (madde:m1, yayin:3, kosul:k2 …) → dayanak. */
  dayanaklar: Record<string, Dayanak>;
  pdfler: { url: string; ad: string }[];
  /**
    Puana çevrilmeyen nitel şartlar (bilim alanıyla ilgi, tanımlar): puanı
    değiştirmez, uzman değerlendirir. Dayanağı `nitel:<kod>` yerinde.
  */
  nitel?: { kod: string; ad: string; aciklama: string }[];
  /** Ön hesaplamanın özeti; onaylı setle yeniden hesaplanınca yazılır. */
  onceki?: { toplam: number; doktoraSonrasi: number; kriter: { ad: string; surum: number }; durum: HesapDurumu } | null;
};

export type OnHesapSeti = KriterSeti & { durum: "taslak" | "dogrulandi"; donem_durumu?: string | null };

export const DURUM_ADI: Record<HesapDurumu, string> = { on_hesap: "Ön hesaplama", kismi: "Kısmi ön hesaplama", inceleme_gerekli: "İnceleme gerekli", dogrulandi: "Doğrulandı" };
export const DURUM_TONU: Record<HesapDurumu, "info" | "warning" | "success"> = { on_hesap: "info", kismi: "warning", inceleme_gerekli: "warning", dogrulandi: "success" };

/** Kural hesapta kullanılabilir mi: kaynak denetimi tamam ve okunamıyor/çelişkili işareti yok. */
export const gecerMi = (r: KaynakSonucu) => r.durum === "tamam" && !belirsizMi(r);

function nedenYazisi(r: KaynakSonucu): string {
  const k = r.kaynak;
  if (k?.celiski?.trim()) return `Çelişkili: ${k.celiski.trim()}`;
  if (k?.belirsiz?.trim()) return `Okunamadı: ${k.belirsiz.trim()}`;
  return r.aciklama ?? "Kaynak denetiminden geçmedi";
}

function dayanak(r: KaynakSonucu, gecti: boolean): Dayanak {
  const k = r.kaynak;
  return {
    etiket: r.etiket,
    bent: k?.bent?.trim() || null,
    sayfa: typeof k?.sayfa === "number" ? k.sayfa : null,
    alinti: k?.alinti?.trim() || null,
    url: typeof k?.url === "string" && /^https:\/\//.test(k.url) ? k.url : null,
    gecti,
    neden: gecti ? null : nedenYazisi(r),
  };
}

const nitelSartlar = (k: KriterKurallari) => (k.nitel_sartlar ?? []).map((n) => ({ kod: n.kod, ad: n.ad, aciklama: n.aciklama }));

function pdfListesi(k: KriterKurallari, belgeler: BelgeMetni[]): { url: string; ad: string }[] {
  const adlar = new Map((k.cikarim?.pdfler ?? []).map((p) => [p.url, p.ad]));
  const urller = [...new Set(kurallarinKaynaklari(k).map((y) => y.kaynak?.url).filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)))];
  // Önce yüklenmiş (metni olan) PDF'ler; yüklenmemiş adres de açılabilir, ÜAK'taki asıl belge o.
  const yuklu = new Set(belgeler.map((b) => b.url));
  return urller.sort((a, b) => Number(yuklu.has(b)) - Number(yuklu.has(a))).map((url) => ({ url, ad: adlar.get(url) ?? (k.belge?.tablo_url === url ? k.belge.ad : "ÜAK belgesi") }));
}

/*
  Beyanda GERÇEKTEN kullanılan kurallar, maddeye göre (madde kuralı dahil).
  Yayın sonucuna dayandığı satırı (`yer`), maddeye kullanılan kuralları
  (`yerler`) yazar; ekran her puanın dayanağını buradan gösterir.
*/
function kullanimlar(beyan: AdayBeyani, k: KriterKurallari, sonuc: OnPuan): Map<string, Set<string>> {
  const kullanilan = new Map<string, Set<string>>();
  const kullan = (madde: string, yer: string) => { if (!kullanilan.has(madde)) kullanilan.set(madde, new Set([`madde:${madde}`])); kullanilan.get(madde)!.add(yer); };
  /* Ansiklopedi maddesi (16.12.2026): grubu tamamlayan satır bölüm olarak sınıflanır (puan motoruyla aynı). */
  const ans = ansiklopediBolumleri(beyan, k.genel?.ansiklopedi);
  beyan.yayinlar.forEach((asil, i) => {
    if (asil.tur === "ans" && k.genel?.ansiklopedi) kullan(k.genel.ansiklopedi.madde, "genel:ansiklopedi");
    if (asil.tur === "ans" && !ans.bolum.has(i)) return;
    const y = ans.bolum.has(i) ? { ...asil, tur: "bol" as const } : asil;
    const satir = yayinSiniflandir(k, y);
    const s = sonuc.yayinlar[i];
    if (!satir || !s) return;
    const yer = `yayin:${k.yayin_puanlari.indexOf(satir) + 1}`;
    s.yer = yer;
    kullan(satir.madde, yer);
    if (satir.grup) kullan(satir.madde, `grup:${satir.grup}`);
    if (y.yazar_sayisi > 1) kullan(satir.madde, "ortak_yazarlik");
    if (k.genel?.tez_yayinlari && k.genel.tez_yayinlari.madde === satir.madde) kullan(satir.madde, "genel:tez_yayinlari");
  });
  const a = beyan.atif;
  if (a.wos + a.scopus + a.bkci + a.trd + a.diger > 0) kullan(k.atif.madde, "atif");
  for (const f of k.faaliyetler) {
    const adet = faaliyetAdedi(beyan, f.alan) + (f.alan === "doktora_tez" || f.alan === "yl_tez" ? beyan.faaliyet[`${f.alan}_es`] ?? 0 : 0);
    if (adet > 0) kullan(f.madde, `faaliyet:${f.alan}`);
  }
  /* Genel kurallar (15.12.2026): yalnızca adayın beyanında gerçekten devreye girdiği maddeye bağlanır. */
  const g = k.genel ?? {};
  const kullanildi = (m: string) => kullanilan.has(m);
  if (g.atif_sayimi && kullanildi(k.atif.madde)) kullan(k.atif.madde, "genel:atif_sayimi");
  for (const m of g.kitap_kisitlari?.maddeler ?? []) if (kullanildi(m)) kullan(m, "genel:kitap_kisitlari");
  for (const m of g.ayni_toplanti_tek?.maddeler ?? []) if (kullanildi(m)) kullan(m, "genel:ayni_toplanti_tek");
  if (g.es_danisman) for (const f of k.faaliyetler) if ((f.alan === "doktora_tez" || f.alan === "yl_tez") && (beyan.faaliyet[`${f.alan}_es`] ?? 0) > 0) kullan(f.madde, "genel:es_danisman");
  if (g.patent_kisi_bolme) for (const f of k.faaliyetler) if (g.patent_kisi_bolme.alanlar.includes(f.alan as never) && faaliyetAdedi(beyan, f.alan) > 0) kullan(f.madde, "genel:patent_kisi_bolme");
  if (g.kadro_yili && g.kadro_yili.asgari_yil <= (beyan.ders.kadro_yil ?? 0)) kullan(g.kadro_yili.madde, "genel:kadro_yili");
  if (g.ders_doktora_sonrasi && k.faaliyetler.some((f) => f.madde === g.ders_doktora_sonrasi!.madde && (f.alan === "ders_yariyil" || f.alan === "ders_yillik") && faaliyetAdedi(beyan, f.alan) > 0)) kullan(g.ders_doktora_sonrasi.madde, "genel:ders_doktora_sonrasi");
  beyan.yayinlar.forEach((y, i) => { const r = yayinSiniflandir(k, ans.bolum.has(i) ? { ...y, tur: "bol" } : y); if (r?.sart) kullan(r.madde, `yayin_sart:${k.yayin_puanlari.indexOf(r) + 1}`); });
  for (const m of sonuc.maddeler) { const y = kullanilan.get(m.kod); if (y) m.yerler = [...y]; }
  return kullanilan;
}

/** Sonucun tamamını incelemeye düşüren nedenler. */
export function genelNedenler(set: OnHesapSeti, hedef: { temel_alan: string; donem: string }): string[] {
  const n: string[] = [];
  if (set.temel_alan !== hedef.temel_alan) n.push(`Kriter seti ${set.temel_alan} alanı için; başvuru ${hedef.temel_alan} alanında.`);
  if (set.donem !== hedef.donem) n.push(`Kriter seti ${donemAdi(set.donem)} dönemi için; başvuru ${donemAdi(hedef.donem)} döneminde.`);
  if (set.donem_durumu === "dogrulanacak") n.push("Setin dönemi PDF'te yazmıyor ve personel henüz doğrulamadı.");
  const kaynak = tabloDonemi(set.kurallar);
  if (kaynak && kaynak !== set.donem && set.donem === hedef.donem) n.push(`Set ${donemAdi(kaynak)} belgesinden hazırlandı; ${donemAdi(set.donem)} belgesi doğrulanmadı.`);
  // Bir maddeye bağlanamayan desteklenmeyen kural bütün sonucu etkiler; bağlananlar yalnızca o maddeyi (onHesapla).
  const genel = acikDesteklenmeyen(set).filter((d) => !d.yer && !destekMaddesi(d, set.kurallar));
  if (genel.length) n.push(`Puan motorunun hesaplamadığı ve bir maddeye bağlanamayan ${genel.length} kural sonuca girmedi (${genel.slice(0, 3).map((d) => d.ad).join("; ")}${genel.length > 3 ? "; …" : ""}).`);
  return n;
}

/* Uzmanın çözmediği desteklenmeyen kurallar (onaylı sette hepsi çözülmüştür). */
function acikDesteklenmeyen(set: OnHesapSeti): NonNullable<KriterKurallari["desteklenmeyen"]> {
  if (set.durum === "dogrulandi") return [];
  const acik = new Set(cozulmemisDesteklenmeyen(set.kurallar));
  return (set.kurallar.desteklenmeyen ?? []).filter((d) => acik.has(d.kod));
}

/*
  Desteklenmeyen kuralın maddesi: kodun başı ("m5_kendi" → m5) ya da bent
  ("Madde 5 · kısıt" → m5). Bulunamazsa null: kural bütün sonucu etkiler.
  Eskiden (ilk taslak) her desteklenmeyen kural bütün sonucu "İnceleme
  gerekli" yapıyordu; Eğitim Bilimleri tablosunda yedi tane var ve hiçbir
  aday ön hesaplamadan temiz çıkamıyordu.
*/
export function destekMaddesi(d: { kod: string; kaynak?: { bent?: string } }, k: KriterKurallari): string | null {
  const kodlar = new Set(k.maddeler.map((m) => m.kod));
  const koddan = /^(m\d+)(?:_|$)/.exec(d.kod)?.[1];
  if (koddan && kodlar.has(koddan)) return koddan;
  const bentten = /^\s*madde\s*(\d+)/i.exec(d.kaynak?.bent ?? "")?.[1];
  return bentten && kodlar.has(`m${bentten}`) ? `m${bentten}` : null;
}

/**
  Ön hesaplama: kaynak ve şema denetimini geçen kurallarla puan, geçmeyenler
  ve eşleşmeyen dönem/alan için "İnceleme gerekli". Set şema denetiminden
  (kurallariDenetle) geçmiş olmalı; çağıran seti öyle okur.
*/
export function onHesapla(beyan: AdayBeyani, set: OnHesapSeti, belgeler: BelgeMetni[], hedef: { temel_alan: string; donem: string }): OnPuan {
  const k = set.kurallar;
  const sonuclar = kaynaklariDenetle(k, belgeler).sonuclar;
  const yerler = new Map(sonuclar.map((r) => [r.yer, r]));
  const gecmedi = (yer: string) => { const r = yerler.get(yer); return r !== undefined && !gecerMi(r); };
  const neden = (yer: string) => { const r = yerler.get(yer); return r ? `${r.etiket}: ${nedenYazisi(r)}` : yer; };

  // Geçmeyen puan kuralları hesaba katılmaz; satır SİLİNMEZ (yayın başka satıra kaymasın), puanı sıfırlanır.
  const kopya: KriterKurallari = structuredClone(k);
  const disaridaKural = new Set<string>();
  kopya.yayin_puanlari.forEach((r, i) => { if (gecmedi(`yayin:${i + 1}`)) { r.puan = 0; disaridaKural.add(`yayin:${i + 1}`); } });
  for (const f of kopya.faaliyetler) if (gecmedi(`faaliyet:${f.alan}`)) { f.puan = 0; disaridaKural.add(`faaliyet:${f.alan}`); }
  /*
    Atıf maddesi tek kuraldan oluşur: kaynağı doğrulanmazsa madde DIŞARIDA
    kalır ve olası puanı yazılır. Eskiden dört puan sıfırlanıyordu; madde
    "0" görünüyor, Kısmi listesinde yer almıyor, olası puan hiç yazılmıyordu
    (gerçek ArvoAI kabulü 0eb13bc9: Madde 5 0/8).
  */
  const atifDogrulanmadi = gecmedi("atif");
  /* Kaynağı doğrulanmayan "almış sayılır" kuralı puan eklemez (kadro yılı); ötekiler yapı kuralı gibi uygulanır. */
  if (kopya.genel?.kadro_yili && gecmedi("genel:kadro_yili")) { kopya.genel.kadro_yili.puan = 0; disaridaKural.add("genel:kadro_yili"); }

  /*
    Çözülmemiş desteklenmeyen kural adayın KULLANDIĞI maddedeyse madde
    dışarıda kalır (Kısmi ön hesaplama). Kullanılıp kullanılmadığı ancak
    bir ön koşuyla bilinir: adayın patenti yoksa okunamayan patent kuralı
    onun sonucuna dokunmaz.
  */
  const destekler = acikDesteklenmeyen(set);
  const ilk = onPuanHesapla(beyan, { ...set, kurallar: kopya });
  const ilkKullanim = kullanimlar(beyan, kopya, ilk);
  const disarida = new Map<string, string>();
  if (atifDogrulanmadi && ilkKullanim.get(k.atif.madde)?.has("atif")) disarida.set(k.atif.madde, `Kural PDF'le doğrulanmadı · ${neden("atif")}`);
  const motor = new Map<string, string[]>();
  /*
    Yeri bilinen çözülmemiş kural (16.12.2026): etkisi O KURALA göre.
    Aday kuralı kullanmıyorsa sonucuna dokunmaz; koşulu niteliyorsa yalnızca
    koşul incelemeye düşer; tanım ("yayımlanmış makale") yalnızca henüz
    sayılmayan yayını olan adayda maddeye not düşer. Ötekiler kuralı
    kullanan maddeyi dışarıda bırakır. Eskiden madde düzeyinde
    ölçülüyordu: yabancı aday istisnasının belirsizliği T.C. adayın 2.
    maddesini, atıf koşulunun belirsizliği atıf puanının tamamını düşürdü.
  */
  const g = k.genel ?? {};
  const istisnaAdayi = Boolean(g.aday_istisnasi && beyan.basvuru.aday_turu && g.aday_istisnasi.aday_turleri.includes(beyan.basvuru.aday_turu as never));
  const bekleyenYayinMaddeleri = new Set(ilk.yayinlar.filter((y) => y.madde && !y.sayildi && y.puan > 0).map((y) => y.madde!));
  const kosulBelirsiz = new Map<string, string>();
  const maddeNotu = new Map<string, string>();
  const ekleNot = (harita: Map<string, string>, kod: string, metin: string) => harita.set(kod, [harita.get(kod), metin].filter(Boolean).join(" · "));
  for (const d of destekler.filter((x) => x.yer)) {
    const yer = d.yer!;
    const metin = `Belirsiz hüküm: ${d.aciklama || d.ad}`;
    if (yer.startsWith("kosul:")) { ekleNot(kosulBelirsiz, yer.slice(6), metin); continue; }
    if (yer === "genel:aday_istisnasi") { if (istisnaAdayi) ekleNot(kosulBelirsiz, g.aday_istisnasi!.kosul, metin); continue; }
    if (yer === "genel:yayimlanmis_tanimi") { for (const m of bekleyenYayinMaddeleri) ekleNot(maddeNotu, m, metin); continue; }
    for (const [m, yerler] of ilkKullanim) {
      if (!yerler.has(yer)) continue;
      motor.set(m, [...(motor.get(m) ?? []), d.kod]);
      disarida.set(m, [disarida.get(m), `Puan motoru hesaplamıyor: ${d.ad}`].filter(Boolean).join(" · "));
    }
  }
  for (const d of destekler.filter((x) => !x.yer)) {
    const m = destekMaddesi(d, k);
    if (!m || !ilkKullanim.has(m)) continue;
    motor.set(m, [...(motor.get(m) ?? []), d.kod]);
    disarida.set(m, [disarida.get(m), `Puan motoru hesaplamıyor: ${d.ad}`].filter(Boolean).join(" · "));
  }
  const sonuc = disarida.size ? onPuanHesapla(beyan, { ...set, kurallar: kopya }, { disarida }) : ilk;

  const kullanilan = disarida.size ? kullanimlar(beyan, kopya, sonuc) : ilkKullanim;
  sonuc.yayinlar.forEach((s) => {
    if (!s.yer || !disaridaKural.has(s.yer)) return;
    s.birim = k.yayin_puanlari[Number(s.yer.slice(6)) - 1]?.puan ?? s.birim;
    s.inceleme = neden(s.yer);
    s.not = [s.not, "Kural doğrulanmadı; puan sayılmadı"].filter(Boolean).join(" · ");
  });
  for (const m of sonuc.maddeler) {
    const kurallar = kullanilan.get(m.kod);
    if (!kurallar?.size) continue;
    for (const d of motor.get(m.kod) ?? []) kurallar.add(`destek:${d}`);
    m.yerler = [...kurallar];
    const sorunlu = [...kurallar].filter((y) => !y.startsWith("destek:") && gecmedi(y)).map(neden);
    if (sorunlu.length) m.inceleme = sorunlu.slice(0, 2).join(" · ") + (sorunlu.length > 2 ? ` · +${sorunlu.length - 2} kural` : "");
  }
  for (const m of sonuc.maddeler) { const n = maddeNotu.get(m.kod); if (n && !m.disarida) m.inceleme = [m.inceleme, n].filter(Boolean).join(" · "); }
  const tum = sonuc.maddeler.map((m) => m.kod);
  const yayinMaddeleri = [...new Set(k.yayin_puanlari.map((r) => r.madde))];
  const incelemedekiMadde = new Map(sonuc.maddeler.filter((m) => m.inceleme).map((m) => [m.kod, m.ad]));
  for (const c of sonuc.kosullar) {
    const tanim = k.kosullar.find((x) => x.kod === c.kod);
    c.yer = `kosul:${c.kod}`;
    if (gecmedi(c.yer)) { c.inceleme = neden(c.yer); continue; }
    if (kosulBelirsiz.has(c.kod)) { c.inceleme = kosulBelirsiz.get(c.kod)!; continue; }
    /* İstisna kuralının kaynağı doğrulanmadıysa istisnadaki adayın koşulu incelemede (T.C. adayına dokunmaz). */
    if (istisnaAdayi && g.aday_istisnasi!.kosul === c.kod && gecmedi("genel:aday_istisnasi")) { c.inceleme = neden("genel:aday_istisnasi"); continue; }
    if (!tanim || c.inceleme) continue;
    const maddeler = olcutMaddeleri(tanim.olcut, tum, yayinMaddeleri).filter((x) => incelemedekiMadde.has(x));
    if (tanim.olcut.tur === "doktora_sonrasi" && gecmedi("haric")) c.inceleme = neden("haric");
    else if (maddeler.length) c.inceleme = `Dayandığı madde incelemede: ${maddeler.map((x) => incelemedekiMadde.get(x)).join(", ")}`;
  }

  const nedenler = genelNedenler(set, hedef);
  /* Kaynak PDF'i hiç yüklenmemişse hiçbir kural doğrulanamaz: sonucun tamamı incelemede (kısmi değil). */
  if (!pdfListesi(k, belgeler).some((p) => belgeler.some((b) => b.url === p.url))) nedenler.push("Kaynak ÜAK PDF'i yüklenmedi; hiçbir kural PDF'le doğrulanamadı.");
  const kismi = Boolean(sonuc.disarida?.length) || sonuc.maddeler.some((m) => m.inceleme) || sonuc.kosullar.some((c) => c.inceleme);
  sonuc.hesap = {
    mod: "on_hesap",
    durum: nedenler.length ? "inceleme_gerekli" : kismi ? "kismi" : "on_hesap",
    setDurumu: set.durum,
    hedef,
    nedenler,
    dayanaklar: Object.fromEntries(sonuclar.map((r) => [r.yer, dayanak(r, gecerMi(r))])),
    pdfler: pdfListesi(k, belgeler),
    nitel: nitelSartlar(k),
    onceki: null,
  };
  return sonuc;
}

/**
  Onaylı setle hesap (uzman seti onayladı): bütün kurallar uzman
  incelemesinden geçti, sonuç "Doğrulandı". Ön hesaplamanın özeti
  `onceki`de kalır; dayanaklar aynı biçimde yazılır.
*/
export function onayliHesapla(beyan: AdayBeyani, set: KriterSeti, belgeler: BelgeMetni[], onceki: OnPuan | null): OnPuan {
  const sonuc = onPuanHesapla(beyan, set);
  kullanimlar(beyan, set.kurallar, sonuc);
  for (const c of sonuc.kosullar) c.yer = `kosul:${c.kod}`;
  sonuc.hesap = {
    mod: "onayli",
    // Onaylı sette de beyanda olmayan bilgi maddeyi dışarıda bırakabilir (eski teslim): o zaman sonuç kısmi.
    durum: sonuc.disarida?.length ? "kismi" : "dogrulandi",
    setDurumu: "dogrulandi",
    hedef: { temel_alan: set.temel_alan, donem: set.donem },
    nedenler: [],
    dayanaklar: Object.fromEntries(kaynaklariDenetle(set.kurallar, belgeler).sonuclar.map((r) => [r.yer, dayanak(r, true)])),
    pdfler: pdfListesi(set.kurallar, belgeler),
    nitel: nitelSartlar(set.kurallar),
    onceki: onceki ? { toplam: onceki.toplam, doktoraSonrasi: onceki.doktoraSonrasi, kriter: { ad: onceki.kriter.ad, surum: onceki.kriter.surum }, durum: onceki.hesap?.durum ?? "on_hesap" } : null,
  };
  return sonuc;
}

/** Sonucun ekrandaki durumu: kayıttaki kriter durumu + hesabın kendi kararı. */
export function sonucDurumu(kriterDurumu: string | null, p: { hesap?: { durum: HesapDurumu } | null } | null): HesapDurumu | null {
  if (!p) return null;
  if (p.hesap?.durum === "kismi") return "kismi";
  if (kriterDurumu === "dogrulandi") return "dogrulandi";
  if (kriterDurumu === "on_hesap") return p.hesap?.durum === "on_hesap" ? "on_hesap" : "inceleme_gerekli";
  return null;
}

/** CRM talebine yazılan kurum içi yorum (teslim anında). */
export function onHesapOzeti(adayAd: string, donem: string, temelAlan: string, p: OnPuan): string {
  const h = p.hesap;
  const durum = h ? DURUM_ADI[h.durum] : DURUM_ADI.on_hesap;
  const satirlar = [
    `Doçentlik ön değerlendirme formu teslim edildi · ${adayAd} · ${temelAlan} · ${donemAdi(donem)}.`,
    `Ön hesaplama · PDF ile kontrol edin: ${puanYazisi(p.toplam)} (doktora sonrası ${puanYazisi(p.doktoraSonrasi)}) · ${p.kriter.ad} s${p.kriter.surum} (${h?.setDurumu === "dogrulandi" ? "onaylı" : "uzman onayı bekleyen taslak"}) · ${durum}.`,
  ];
  if (h?.nedenler.length) satirlar.push(`İnceleme gerekli: ${h.nedenler.join(" ")}`);
  const sorunlu = [...p.maddeler.filter((m) => m.inceleme).map((m) => m.ad), ...p.kosullar.filter((c) => c.inceleme).map((c) => c.ad)];
  if (sorunlu.length) satirlar.push(`İncelemede: ${sorunlu.slice(0, 5).join("; ")}${sorunlu.length > 5 ? "; …" : ""}`);
  for (const d of p.disarida ?? []) satirlar.push(`Dışarıda kalan: ${d.ad} (olası ${puanYazisi(d.olasi)} puan) — ${d.neden}`);
  satirlar.push(p.eksikler.length ? `Eksikler: ${p.eksikler.slice(0, 6).join("; ")}` : "Ön hesaplamada eksik görünmüyor.");
  return satirlar.join("\n");
}
