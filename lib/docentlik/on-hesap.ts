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
  Uzman seti onaylayınca aynı beyan onaylı setle yeniden hesaplanır
  (onayliHesapla) ve sonuç "Doğrulandı" olur; ön hesaplamanın özeti
  `hesap.onceki`de kalır.

  Saf modül; testi tests/unit/docentlik-on-hesap.test.ts.
*/
import { donemAdi, type AdayBeyani } from "./beyan";
import { tabloDonemi } from "./deneme-seti";
import { kaynaklariDenetle, kurallarinKaynaklari, type BelgeMetni, type KaynakSonucu } from "./kaynak-denetimi";
import { belirsizMi, cozulmemisDesteklenmeyen } from "./kriter-durumu";
import { onPuanHesapla, puanYazisi, yayinSiniflandir, type KriterKurallari, type KriterSeti, type Olcut, type OnPuan } from "./puan";

export type HesapDurumu = "on_hesap" | "inceleme_gerekli" | "dogrulandi";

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
  /** Ön hesaplamanın özeti; onaylı setle yeniden hesaplanınca yazılır. */
  onceki?: { toplam: number; doktoraSonrasi: number; kriter: { ad: string; surum: number }; durum: HesapDurumu } | null;
};

export type OnHesapSeti = KriterSeti & { durum: "taslak" | "dogrulandi"; donem_durumu?: string | null };

export const DURUM_ADI: Record<HesapDurumu, string> = { on_hesap: "Ön hesaplama", inceleme_gerekli: "İnceleme gerekli", dogrulandi: "Doğrulandı" };
export const DURUM_TONU: Record<HesapDurumu, "info" | "warning" | "success"> = { on_hesap: "info", inceleme_gerekli: "warning", dogrulandi: "success" };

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

function pdfListesi(k: KriterKurallari, belgeler: BelgeMetni[]): { url: string; ad: string }[] {
  const adlar = new Map((k.cikarim?.pdfler ?? []).map((p) => [p.url, p.ad]));
  const urller = [...new Set(kurallarinKaynaklari(k).map((y) => y.kaynak?.url).filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)))];
  // Önce yüklenmiş (metni olan) PDF'ler; yüklenmemiş adres de açılabilir, ÜAK'taki asıl belge o.
  const yuklu = new Set(belgeler.map((b) => b.url));
  return urller.sort((a, b) => Number(yuklu.has(b)) - Number(yuklu.has(a))).map((url) => ({ url, ad: adlar.get(url) ?? (k.belge?.tablo_url === url ? k.belge.ad : "ÜAK belgesi") }));
}

/** Koşulun dayandığı madde kodları (toplam ve doktora sonrası: hepsi). */
function olcutMaddeleri(o: Olcut, tum: string[], yayinMaddeleri: string[]): string[] {
  switch (o.tur) {
    case "toplam": case "doktora_sonrasi": return tum;
    case "madde": return [o.madde];
    case "yayin_sayisi": case "yayin_puani": return o.suzgec.maddeler ?? yayinMaddeleri;
    case "ve": case "veya": return [...new Set(o.olcutler.flatMap((x) => olcutMaddeleri(x, tum, yayinMaddeleri)))];
    default: return [];
  }
}

/*
  Beyanda GERÇEKTEN kullanılan kurallar, maddeye göre (madde kuralı dahil).
  Yayın sonucuna dayandığı satırı (`yer`), maddeye kullanılan kuralları
  (`yerler`) yazar; ekran her puanın dayanağını buradan gösterir.
*/
function kullanimlar(beyan: AdayBeyani, k: KriterKurallari, sonuc: OnPuan): Map<string, Set<string>> {
  const kullanilan = new Map<string, Set<string>>();
  const kullan = (madde: string, yer: string) => { if (!kullanilan.has(madde)) kullanilan.set(madde, new Set([`madde:${madde}`])); kullanilan.get(madde)!.add(yer); };
  beyan.yayinlar.forEach((y, i) => {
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
    const adet = f.alan === "ders_yariyil" ? beyan.ders.yariyil : f.alan === "h5" ? (beyan.faaliyet.h5 ? 1 : 0) : f.alan === "yurtdisi" ? (beyan.faaliyet.yurtdisi ? 1 : 0) : beyan.faaliyet[f.alan] ?? 0;
    if (adet > 0) kullan(f.madde, `faaliyet:${f.alan}`);
  }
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
  const genel = acikDesteklenmeyen(set).filter((d) => !destekMaddesi(d, set.kurallar));
  if (genel.length) n.push(`Puan motorunun hesaplamadığı ${genel.length} kural sonuca girmedi (${genel.slice(0, 3).map((d) => d.ad).join("; ")}${genel.length > 3 ? "; …" : ""}).`);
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
  const disarida = new Set<string>();
  kopya.yayin_puanlari.forEach((r, i) => { if (gecmedi(`yayin:${i + 1}`)) { r.puan = 0; disarida.add(`yayin:${i + 1}`); } });
  for (const f of kopya.faaliyetler) if (gecmedi(`faaliyet:${f.alan}`)) { f.puan = 0; disarida.add(`faaliyet:${f.alan}`); }
  if (gecmedi("atif")) { Object.assign(kopya.atif, { wos: 0, scopus: 0, bkci: 0, trd: 0, diger: 0 }); disarida.add("atif"); }

  const sonuc = onPuanHesapla(beyan, { ...set, kurallar: kopya });

  const kullanilan = kullanimlar(beyan, kopya, sonuc);
  sonuc.yayinlar.forEach((s) => {
    if (!s.yer || !disarida.has(s.yer)) return;
    s.birim = k.yayin_puanlari[Number(s.yer.slice(6)) - 1]?.puan ?? s.birim;
    s.inceleme = neden(s.yer);
    s.not = [s.not, "Kural doğrulanmadı; puan sayılmadı"].filter(Boolean).join(" · ");
  });
  const destekler = acikDesteklenmeyen(set);
  for (const m of sonuc.maddeler) {
    const kurallar = kullanilan.get(m.kod);
    if (!kurallar?.size) continue;
    const motor = destekler.filter((d) => destekMaddesi(d, k) === m.kod);
    for (const d of motor) kurallar.add(`destek:${d.kod}`);
    m.yerler = [...kurallar];
    const sorunlu = [...[...kurallar].filter((y) => !y.startsWith("destek:") && gecmedi(y)).map(neden), ...motor.map((d) => `Puan motoru hesaplamıyor: ${d.ad}`)];
    if (sorunlu.length) m.inceleme = sorunlu.slice(0, 2).join(" · ") + (sorunlu.length > 2 ? ` · +${sorunlu.length - 2} kural` : "");
  }
  const tum = sonuc.maddeler.map((m) => m.kod);
  const yayinMaddeleri = [...new Set(k.yayin_puanlari.map((r) => r.madde))];
  const incelemedekiMadde = new Map(sonuc.maddeler.filter((m) => m.inceleme).map((m) => [m.kod, m.ad]));
  for (const c of sonuc.kosullar) {
    const tanim = k.kosullar.find((x) => x.kod === c.kod);
    c.yer = `kosul:${c.kod}`;
    if (gecmedi(c.yer)) { c.inceleme = neden(c.yer); continue; }
    if (!tanim) continue;
    const maddeler = olcutMaddeleri(tanim.olcut, tum, yayinMaddeleri).filter((x) => incelemedekiMadde.has(x));
    if (tanim.olcut.tur === "doktora_sonrasi" && gecmedi("haric")) c.inceleme = neden("haric");
    else if (maddeler.length) c.inceleme = `Dayandığı madde incelemede: ${maddeler.map((x) => incelemedekiMadde.get(x)).join(", ")}`;
  }

  const nedenler = genelNedenler(set, hedef);
  const inceleme = nedenler.length > 0 || sonuc.maddeler.some((m) => m.inceleme) || sonuc.kosullar.some((c) => c.inceleme);
  sonuc.hesap = {
    mod: "on_hesap",
    durum: inceleme ? "inceleme_gerekli" : "on_hesap",
    setDurumu: set.durum,
    hedef,
    nedenler,
    dayanaklar: Object.fromEntries(sonuclar.map((r) => [r.yer, dayanak(r, gecerMi(r))])),
    pdfler: pdfListesi(k, belgeler),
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
    durum: "dogrulandi",
    setDurumu: "dogrulandi",
    hedef: { temel_alan: set.temel_alan, donem: set.donem },
    nedenler: [],
    dayanaklar: Object.fromEntries(kaynaklariDenetle(set.kurallar, belgeler).sonuclar.map((r) => [r.yer, dayanak(r, true)])),
    pdfler: pdfListesi(set.kurallar, belgeler),
    onceki: onceki ? { toplam: onceki.toplam, doktoraSonrasi: onceki.doktoraSonrasi, kriter: { ad: onceki.kriter.ad, surum: onceki.kriter.surum }, durum: onceki.hesap?.durum ?? "on_hesap" } : null,
  };
  return sonuc;
}

/** Sonucun ekrandaki durumu: kayıttaki kriter durumu + hesabın kendi kararı. */
export function sonucDurumu(kriterDurumu: string | null, p: { hesap?: { durum: HesapDurumu } | null } | null): HesapDurumu | null {
  if (!p) return null;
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
  satirlar.push(p.eksikler.length ? `Eksikler: ${p.eksikler.slice(0, 6).join("; ")}` : "Ön hesaplamada eksik görünmüyor.");
  return satirlar.join("\n");
}
