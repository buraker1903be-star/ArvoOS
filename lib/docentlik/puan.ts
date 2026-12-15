/*
  DOÇENTLİK ÖN PUANI (13.12.2026): adayın beyanına SÜRÜMLÜ ve DOĞRULANMIŞ
  bir kriter setini uygular. Sunucuda, form tesliminde çalışır; sonuç
  docentlik_formlari.on_puan'a bir kez yazılır ve değişmez.

  Eskiden puan AkademikMerkez'in HTML formunda, adayın tarayıcısında ve
  dosyaya GÖMÜLÜ eşiklerle hesaplanıyordu (ör. "SCIE Q1 30 puan", "toplam
  en az 100"): eşiğin hangi resmî metinden ve hangi başvuru dönemi için
  alındığı belli değildi. Burada HİÇBİR eşik yok; hepsi kriter setinin
  `kurallar` nesnesinden gelir. Set yoksa ya da doğrulanmamışsa çağıran
  puan hesaplamaz, "Kriter doğrulaması bekleniyor" der.

  Hesap kuralları ArvoLab'ın kaldırılan hesaplayıcısından (20.11.2026'ya
  kadar lib/docentlik-puan.ts, lib/docentlik-ozeti.ts) taşındı:
    - ortak yazarlık katsayısı (eşit bölüşüm ya da başlıca yazar),
    - madde tavanı: sayılan puan tavanı aşmaz, toplam sayılanların toplamı,
    - dönem: faaliyet doktora tarihinden SONRA mı (aynı gün "sonra"
      sayılmaz; tarihi bilinmeyen faaliyet doktora sonrasına sayılmaz),
    - 6 haneye yuvarlama (kayan nokta kayması birikmesin).
  HTML formunda tarihi olmayan yayın doktora SONRASI sayılıyordu; bu puanı
  şişirebildiği için temkinli taraf seçildi ve aday uyarılır.

  Saf modül: tests/unit/docentlik-puan.test.ts.
*/
import type { AdayBeyani, AdayYayini, FaaliyetAlani, Indeks, YayinDurumu, YayinTuru } from "./beyan";
import { gunYazisi } from "./beyan";
import type { HesapBilgisi } from "./on-hesap";

export type Olcut =
  | { tur: "toplam"; asgari: number }
  | { tur: "doktora_sonrasi"; asgari: number }
  | { tur: "madde"; madde: string; asgari: number; donem?: "tum" | "sonra" }
  | { tur: "yayin_sayisi"; asgari: number; donem?: "tum" | "sonra"; suzgec: YayinSuzgeci }
  /*
    Süzülen yayınların SAYILAN puanlarının toplamı (15.12.2026). Eğitim
    Bilimleri Tablo 1, madde 1: "doktora ünvanının alınmasından sonra, a
    bendinden Q1, Q2 veya Q3 dergilerde yayımlanmış makalelerden en az 30
    puan". Eskiden yalnızca maddenin TOPLAMI (madde) ya da yayın SAYISI
    (yayin_sayisi) ölçülebiliyordu; bentin bir alt kümesinden puan şartı
    motorda yoktu. Puan, ortak yazarlık payı uygulanmış puandır.
  */
  | { tur: "yayin_puani"; asgari: number; donem?: "tum" | "sonra"; suzgec: YayinSuzgeci }
  | { tur: "dil"; asgari: number }
  | { tur: "doktora_unvani" }
  | { tur: "ve"; olcutler: Olcut[] }
  | { tur: "veya"; olcutler: Olcut[] };

export type YayinSuzgeci = {
  maddeler?: string[];
  indeksler?: Indeks[];
  q?: string[];
  baslica?: boolean;
  tek_yazar?: boolean;
  /** Yayın türü (ör. madde 3'ün "a–h bentleri": bildiriler hariç). */
  turler?: YayinTuru[];
};

/**
  Resmî belgedeki yer: uzman onayının ön şartı. 14.12.2026'dan beri HER
  kuralda (madde, yayın puanı, faaliyet, atıf, ortak yazarlık, grup tavanı,
  koşul) ve bent + alıntıyla: alıntının o sayfada geçtiği yüklenen PDF'in
  metniyle denetlenir (lib/docentlik/kaynak-denetimi.ts). Eskiden yalnızca
  madde ve koşullarda bağlantı + sayfa isteniyordu.

  `belirsiz` (14.12.2026): ArvoAI değeri metinden kesin okuyamadıysa
  (tablo sütunu kaymış, iki okuma mümkün) nedenini buraya yazar. Böyle
  bir kural uzman incelemesine düşer; "doğrulandı" sayılmaz.
*/
export type Kaynak = { url: string; sayfa: number; bent?: string; alinti?: string; belirsiz?: string; celiski?: string; sayfa_duzeltildi?: number };

/*
  `sayfa_duzeltildi` (15.12.2026, ArvoLab kaynak sohbetindeki sayfa
  düzeltmesinin karşılığı): ArvoAI alıntıyı yanlış sayfaya bağladıysa ve
  alıntı belgenin BAŞKA bir sayfasında birebir geçiyorsa sayfa düzeltilir,
  ArvoAI'nın yazdığı sayfa burada kalır ve ekranda görünür. Alıntı hiçbir
  sayfada yoksa düzeltilmez (uydurma alıntı uyuşmazlık olarak kalır).
*/

/*
  `celiski` (15.12.2026): ArvoAI ya da uzman aynı kuralın belgede iki
  farklı değerle geçtiğini gördüyse (ör. iki PDF'te farklı puan) nedeni
  buraya yazılır. Belirsiz gibi uzman incelemesine düşer; çözülmeden set
  onaylanmaz.
*/

/**
  Puan motorunun HESAPLAYAMADIĞI ama belgede bulunan kural (15.12.2026).
  Örnek: "ikinci danışman puanın yarısını alır", "yabancı uyruklu adaylar
  için TR Dizin koşulu yerine…". Eskiden ArvoAI bunları ya hiç yazmıyor
  ya da desteklenen bir kurala zorla benzetiyordu: set "tam" görünüp
  sessizce yanlış puanlıyordu. Artık ayrı listelenir ve uzman açıkça
  çözene kadar (elle değerlendirilir / kapsam dışı) set onaylanamaz.
*/
export type DesteklenmeyenKural = {
  kod: string;
  ad: string;
  aciklama: string;
  kaynak?: Kaynak;
  cozum?: { karar: "elle" | "kapsam_disi"; notu: string; ad?: string | null; at?: string | null };
};

/**
  Tablonun genel kuralları (15.12.2026): sayısı olmayan ama hesabı
  belirleyen cümleler. Kaynakla saklanır ve motor uygular:
    - tez_yayinlari: lisansüstü tezden üretilen yayın YALNIZCA bu maddede
      puanlanır, tezden olmayan yayın bu maddede puanlanmaz;
    - tek_bolum: her çalışma tabloda tek bölümde puanlanır (motor her
      yayını ilk eşleşen tek satıra koyar; kural kaynağıyla görünür olsun).
*/
export type GenelKurallar = {
  tez_yayinlari?: { madde: string; kaynak?: Kaynak };
  tek_bolum?: { kaynak?: Kaynak };
};

export type KriterKurallari = {
  /** Setin hazırlandığı resmî belge (yalnızca gösterim). */
  belge?: { ad: string; tablo_url: string; liste_url?: string; kilavuz_url?: string; hazirlanan_donem?: string; not?: string };
  /**
    Taslak ArvoAI ile PDF'ten çıkarıldıysa iz (14.12.2026): hangi sağlayıcı,
    hangi PDF'ler (sha256) ve çıkarım anındaki kaynak denetimi. Yalnızca
    gösterim; onayda denetim yüklenen PDF'lerle YENİDEN yapılır.
  */
  cikarim?: { saglayici: string; model: string | null; tarih: string; pdfler: { url: string; ad: string; sha256: string; sayfa_sayisi: number }[]; tamam: number; sorunlu: number };
  maddeler: { kod: string; ad: string; tavan: number | null; kaynak?: Kaynak; not?: string }[];
  /** İlk eşleşen satır uygulanır; hiçbiri eşleşmezse yayın puanlanmaz. */
  yayin_puanlari: { madde: string; puan: number; ad: string; turler: YayinTuru[]; indeksler: Indeks[]; q?: string[]; tezden?: boolean; grup?: string; kaynak?: Kaynak }[];
  /** Madde içi alt tavan (ör. "g ve h bentlerinden en çok 5 puan"): grup adı → tavan. */
  grup_tavanlari?: Record<string, number>;
  /** Grup tavanlarının kaynağı (grup adı → kaynak). */
  grup_tavan_kaynaklari?: Record<string, Kaynak>;
  ortak_yazarlik:
    | { kural: "esit"; kaynak?: Kaynak }
    | { kural: "baslica"; turler: YayinTuru[]; iki_baslica: number; iki_diger: number; cok_baslica: number; cok_diger_toplam: number; kaynak?: Kaynak };
  sayilan_durumlar: YayinDurumu[];
  atif: { madde: string; wos: number; scopus: number; bkci: number; trd: number; diger: number; kaynak?: Kaynak };
  faaliyetler: { alan: FaaliyetAlani | "ders_yariyil" | "h5" | "yurtdisi"; madde: string; puan: number; blok?: number; kaynak?: Kaynak }[];
  /** Doktora sonrası puana katılmayan maddeler (ör. lisansüstü tezden üretilen yayın). */
  doktora_sonrasi_haric?: string[];
  /** doktora_sonrasi_haric'in belgedeki yeri (15.12.2026). */
  doktora_sonrasi_haric_kaynak?: Kaynak;
  genel?: GenelKurallar;
  desteklenmeyen?: DesteklenmeyenKural[];
  kosullar: { kod: string; ad: string; aciklama: string; olcut: Olcut; eylem?: string; kaynak?: Kaynak }[];
};

export type KriterSeti = { id: string; ad: string; surum: number; temel_alan: string; donem: string; kurallar: KriterKurallari };

export type YayinSonucu = {
  sira: number;
  baslik: string;
  madde: string | null;
  sinif: string;
  birim: number;
  katsayi: number;
  puan: number;
  /** null: doktora tarihi ya da yayın tarihi bilinmiyor. */
  doktoraSonrasi: boolean | null;
  sayildi: boolean;
  not: string | null;
  /** Dayandığı kural (yayin:3); ön hesapta dayanak bu anahtarla okunur (15.12.2026). */
  yer?: string;
  /** Ön hesapta kuralı doğrulanmadı: puan sayılmadı, nedeni burada. */
  inceleme?: string | null;
};

/* `yerler` ve `inceleme` (15.12.2026, ön hesaplama): maddenin puanında kullanılan kurallar ve doğrulanmayan varsa nedeni. */
export type MaddeSonucu = { kod: string; ad: string; ham: number; sayilan: number; hamSonra: number; sayilanSonra: number; tavan: number | null; yerler?: string[]; inceleme?: string | null };
export type KosulSonucu = { kod: string; ad: string; aciklama: string; karsilaniyor: boolean; mevcut: string; eksik: string | null; eylem: string | null; yer?: string; inceleme?: string | null };

export type OnPuan = {
  kriter: { id: string; ad: string; surum: number; temel_alan: string; donem: string };
  toplam: number;
  doktoraSonrasi: number;
  hamToplam: number;
  maddeler: MaddeSonucu[];
  yayinlar: YayinSonucu[];
  kosullar: KosulSonucu[];
  eksikler: string[];
  uyarilar: string[];
  /** Kabul/baskıda/hakemde olup henüz sayılmayan yayınların olası puanı. */
  bekleyenPuan: number;
  /** Ön hesaplama / onaylı hesap bilgisi: durum, dayanaklar (bent, sayfa, alıntı), kaynak PDF (lib/docentlik/on-hesap.ts). */
  hesap?: HesapBilgisi;
};

const YUVARLA = 1e6;
const yuvarla = (n: number) => Math.round(n * YUVARLA) / YUVARLA;

/** "12,5" — ekranda ondalık virgülle, gereksiz sıfırsız. */
export const puanYazisi = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });

/* Aynı gün "sonra" sayılmaz: unvan o gün alınıyor, ÜAK "aldıktan sonra" diyor. */
export function doktoraSonrasiMi(yayinTarihi: string, doktoraTarihi: string): boolean | null {
  if (!yayinTarihi || !doktoraTarihi) return null;
  return yayinTarihi.slice(0, 10) > doktoraTarihi.slice(0, 10);
}

export const baslicaYazarMi = (y: AdayYayini) => y.yazar_sayisi <= 1 || y.sira === 1 || y.sorumlu;

export function paylasimKatsayisi(kural: KriterKurallari["ortak_yazarlik"], y: AdayYayini): number {
  const n = Math.max(1, Math.floor(y.yazar_sayisi || 1));
  if (n === 1) return 1;
  if (kural.kural === "esit" || !kural.turler.includes(y.tur)) return 1 / n;
  const baslica = baslicaYazarMi(y);
  if (n === 2) return baslica ? kural.iki_baslica : kural.iki_diger;
  return baslica ? kural.cok_baslica : kural.cok_diger_toplam / (n - 1);
}

export function yayinSiniflandir(kurallar: KriterKurallari, y: AdayYayini) {
  /* Tez yayını kuralı (15.12.2026): satırın tezden işareti eksik olsa da tez yayını yalnızca kendi maddesinde puanlanır. */
  const tezMaddesi = kurallar.genel?.tez_yayinlari?.madde;
  return kurallar.yayin_puanlari.find((r) =>
    (tezMaddesi === undefined || (r.madde === tezMaddesi) === Boolean(y.tezden))
    && r.turler.includes(y.tur)
    && r.indeksler.includes(y.indeks)
    && (r.q === undefined || r.q.includes(y.q))
    && (r.tezden === undefined || r.tezden === y.tezden)) ?? null;
}

function yayinSuzgecindenGecer(s: YayinSuzgeci, y: AdayYayini, sonuc: YayinSonucu): boolean {
  if (s.maddeler && (!sonuc.madde || !s.maddeler.includes(sonuc.madde))) return false;
  if (s.indeksler && !s.indeksler.includes(y.indeks)) return false;
  if (s.q && !s.q.includes(y.q)) return false;
  if (s.baslica && !baslicaYazarMi(y)) return false;
  if (s.tek_yazar && y.yazar_sayisi > 1) return false;
  if (s.turler && !s.turler.includes(y.tur)) return false;
  return true;
}

type Baglam = {
  beyan: AdayBeyani;
  toplam: number;
  sonra: number;
  maddeler: Map<string, MaddeSonucu>;
  yayinlar: { y: AdayYayini; s: YayinSonucu }[];
};

function olcutDegerlendir(o: Olcut, b: Baglam): { tamam: boolean; mevcut: string; eksik: string | null } {
  switch (o.tur) {
    case "toplam":
      return { tamam: b.toplam >= o.asgari, mevcut: `${puanYazisi(b.toplam)} puan`, eksik: b.toplam >= o.asgari ? null : `${puanYazisi(yuvarla(o.asgari - b.toplam))} puan` };
    case "doktora_sonrasi": {
      if (!b.beyan.kisisel.doktora_tarihi) return { tamam: false, mevcut: "Doktora bitiş tarihi girilmedi", eksik: "Doktora bitiş tarihi" };
      return { tamam: b.sonra >= o.asgari, mevcut: `${puanYazisi(b.sonra)} puan`, eksik: b.sonra >= o.asgari ? null : `${puanYazisi(yuvarla(o.asgari - b.sonra))} puan` };
    }
    case "madde": {
      const m = b.maddeler.get(o.madde);
      const deger = m ? (o.donem === "sonra" ? m.sayilanSonra : m.sayilan) : 0;
      return { tamam: deger >= o.asgari, mevcut: `${puanYazisi(deger)} puan`, eksik: deger >= o.asgari ? null : `${puanYazisi(yuvarla(o.asgari - deger))} puan` };
    }
    case "yayin_sayisi": {
      const sayi = b.yayinlar.filter(({ y, s }) => s.sayildi && s.madde && (o.donem === "tum" || s.doktoraSonrasi === true) && yayinSuzgecindenGecer(o.suzgec, y, s)).length;
      return { tamam: sayi >= o.asgari, mevcut: `${sayi} yayın`, eksik: sayi >= o.asgari ? null : `${o.asgari - sayi} yayın` };
    }
    case "yayin_puani": {
      const toplam = yuvarla(b.yayinlar.filter(({ y, s }) => s.sayildi && s.madde && (o.donem === "tum" || s.doktoraSonrasi === true) && yayinSuzgecindenGecer(o.suzgec, y, s))
        .reduce((t, { s }) => t + s.puan, 0));
      return { tamam: toplam >= o.asgari, mevcut: `${puanYazisi(toplam)} puan`, eksik: toplam >= o.asgari ? null : `${puanYazisi(yuvarla(o.asgari - toplam))} puan` };
    }
    case "dil": {
      const d = b.beyan.dil;
      const merkezi = d.tur === "yds" || d.tur === "eyds" || d.tur === "yokdil";
      if (!d.tur) return { tamam: false, mevcut: "Dil sınavı bilgisi yok", eksik: `En az ${o.asgari} puan` };
      if (d.tur === "drdil") return { tamam: false, mevcut: "Doktora dil sınavı doçentlikte geçmez", eksik: `YDS / e-YDS / YÖKDİL en az ${o.asgari}` };
      if (!merkezi) return { tamam: false, mevcut: `Uluslararası sınav ${puanYazisi(d.puan)} — eşdeğerlik uzman incelemesinde`, eksik: "Eşdeğerlik teyidi" };
      return { tamam: d.puan >= o.asgari, mevcut: `${puanYazisi(d.puan)} puan`, eksik: d.puan >= o.asgari ? null : `${puanYazisi(yuvarla(o.asgari - d.puan))} puan` };
    }
    case "doktora_unvani":
      return b.beyan.kisisel.doktora_tarihi
        ? { tamam: true, mevcut: `Bitiş: ${gunYazisi(b.beyan.kisisel.doktora_tarihi)}`, eksik: null }
        : { tamam: false, mevcut: "Tarih girilmedi", eksik: "Doktora / uzmanlık bitiş tarihi" };
    case "ve": {
      const alt = o.olcutler.map((x) => olcutDegerlendir(x, b));
      return { tamam: alt.every((x) => x.tamam), mevcut: alt.map((x) => x.mevcut).join("; "), eksik: alt.filter((x) => !x.tamam).map((x) => x.eksik).filter(Boolean).join("; ") || null };
    }
    case "veya": {
      const alt = o.olcutler.map((x) => olcutDegerlendir(x, b));
      const tamam = alt.some((x) => x.tamam);
      return { tamam, mevcut: alt.map((x) => x.mevcut).join(" · veya · "), eksik: tamam ? null : alt.map((x) => x.eksik).filter(Boolean).join(" veya ") || null };
    }
  }
}

export function onPuanHesapla(beyan: AdayBeyani, set: KriterSeti): OnPuan {
  const k = set.kurallar;
  const drTarihi = beyan.kisisel.doktora_tarihi;
  const haric = new Set(k.doktora_sonrasi_haric ?? []);
  const uyarilar: string[] = [];
  const maddeler = new Map<string, MaddeSonucu>(k.maddeler.map((m) => [m.kod, { kod: m.kod, ad: m.ad, ham: 0, sayilan: 0, hamSonra: 0, sayilanSonra: 0, tavan: m.tavan }]));
  /*
    Alt tavan (grup_tavanlari) iki puanda AYRI izlenir: doktora öncesi bir
    kitap tavanı doldurduysa doktora sonrası kitap yine de doktora sonrası
    puana kendi payı kadar girer. Döndürülen değer toplama giren puan.
  */
  const grupHam = new Map<string, number>();
  const grupSonra = new Map<string, number>();
  const ekle = (kod: string, puan: number, sonra: boolean, grup?: string): number => {
    const m = maddeler.get(kod);
    if (!m || puan <= 0) return 0;
    const tavan = grup ? k.grup_tavanlari?.[grup] : undefined;
    let p = puan, ps = puan;
    if (grup && tavan !== undefined) {
      p = Math.max(0, Math.min(puan, yuvarla(tavan - (grupHam.get(grup) ?? 0))));
      grupHam.set(grup, yuvarla((grupHam.get(grup) ?? 0) + p));
      if (sonra) {
        ps = Math.max(0, Math.min(puan, yuvarla(tavan - (grupSonra.get(grup) ?? 0))));
        grupSonra.set(grup, yuvarla((grupSonra.get(grup) ?? 0) + ps));
      }
    }
    m.ham = yuvarla(m.ham + p);
    if (sonra && !haric.has(kod)) m.hamSonra = yuvarla(m.hamSonra + ps);
    return p;
  };

  let bekleyen = 0;
  let tarihsiz = 0;
  const yayinlar = beyan.yayinlar.map((y, i) => {
    const kural = yayinSiniflandir(k, y);
    const katsayi = paylasimKatsayisi(k.ortak_yazarlik, y);
    const puan = kural ? yuvarla(kural.puan * katsayi) : 0;
    const sonra = drTarihi ? doktoraSonrasiMi(y.tarih, drTarihi) : null;
    const sayildi = Boolean(kural) && k.sayilan_durumlar.includes(y.durum);
    const notlar: string[] = [];
    if (!kural) notlar.push("Bu tür ve indeks seçili kriter tablosunda puanlanmıyor");
    if (kural && !sayildi) { notlar.push("Henüz yayımlanmadı; puana katılmadı"); bekleyen += puan; }
    /* Eskiden not, kural eşleşmese de "en düşük dilim uygulandı" diyordu;
       resmî tabloda dilimsiz makale hiç puanlanmıyor. */
    if ((y.indeks === "scie" || y.indeks === "ssci") && !y.q && ["mak", "der"].includes(y.tur)) {
      notlar.push(kural ? "Q dilimi bilinmiyor; tablonun en düşük dilimi uygulandı" : "Q dilimi bilinmiyor; dilim girilmeden puanlanmaz");
    }
    if (drTarihi && !y.tarih) { notlar.push("Yayın tarihi yok; doktora sonrasına sayılmadı"); tarihsiz++; }
    if (kural && sayildi) {
      const giren = ekle(kural.madde, puan, sonra === true, kural.grup);
      if (giren < puan) notlar.push(`Bent alt tavanı doldu; ${puanYazisi(giren)} puan sayıldı`);
    }
    const s: YayinSonucu = { sira: i + 1, baslik: y.baslik, madde: kural?.madde ?? null, sinif: kural?.ad ?? "Puanlanamadı", birim: kural?.puan ?? 0, katsayi: yuvarla(katsayi), puan, doktoraSonrasi: sonra, sayildi, not: notlar.join(" · ") || null };
    return { y, s };
  });
  if (tarihsiz) uyarilar.push(`${tarihsiz} yayının tarihi girilmediği için doktora sonrası puana katılmadı.`);
  if (!drTarihi) uyarilar.push("Doktora / uzmanlık bitiş tarihi girilmedi; doktora sonrası puan ölçülemedi.");

  // Atıflar: yalnızca doktora sonrası eserlere yapılanlar soruluyor, iki puana da katılır.
  const a = beyan.atif;
  ekle(k.atif.madde, a.wos * k.atif.wos + a.scopus * k.atif.scopus + a.bkci * k.atif.bkci + a.trd * k.atif.trd + a.diger * k.atif.diger, true);

  for (const f of k.faaliyetler) {
    const adet = f.alan === "ders_yariyil" ? beyan.ders.yariyil
      : f.alan === "h5" ? (beyan.faaliyet.h5 ? 1 : 0)
      : f.alan === "yurtdisi" ? (beyan.faaliyet.yurtdisi ? 1 : 0)
      : beyan.faaliyet[f.alan] ?? 0;
    const puan = f.blok && f.blok > 1 ? Math.floor(adet / f.blok) * f.puan : adet * f.puan;
    ekle(f.madde, puan, true);
  }

  let toplam = 0, sonra = 0, ham = 0;
  for (const m of maddeler.values()) {
    m.sayilan = m.tavan !== null ? Math.min(m.ham, m.tavan) : m.ham;
    m.sayilanSonra = m.tavan !== null ? Math.min(m.hamSonra, m.tavan) : m.hamSonra;
    toplam += m.sayilan; sonra += m.sayilanSonra; ham += m.ham;
  }
  const baglam: Baglam = { beyan, toplam: yuvarla(toplam), sonra: yuvarla(sonra), maddeler, yayinlar };
  const kosullar = k.kosullar.map((c): KosulSonucu => {
    const d = olcutDegerlendir(c.olcut, baglam);
    return { kod: c.kod, ad: c.ad, aciklama: c.aciklama, karsilaniyor: d.tamam, mevcut: d.mevcut, eksik: d.tamam ? null : d.eksik, eylem: d.tamam ? null : c.eylem ?? null };
  });

  return {
    kriter: { id: set.id, ad: set.ad, surum: set.surum, temel_alan: set.temel_alan, donem: set.donem },
    toplam: baglam.toplam,
    doktoraSonrasi: baglam.sonra,
    hamToplam: yuvarla(ham),
    maddeler: [...maddeler.values()],
    yayinlar: yayinlar.map(({ s }) => s),
    kosullar,
    eksikler: kosullar.filter((c) => !c.karsilaniyor).map((c) => `${c.ad}: ${c.eksik ?? "karşılanmıyor"}`),
    uyarilar,
    bekleyenPuan: yuvarla(bekleyen),
  };
}

/*
  Kriter setinin kurallarını OKURKEN denetler: veritabanındaki jsonb elle
  düzenlenebiliyor (yönetici taslağı JSON olarak giriyor) ve bozuk bir
  set hesapta sessizce sıfır puan üretirdi. Hata listesi boşsa geçerli.
*/
/**
  Kaynağı eksik madde ve koşulların kodları (uzman onayının ön şartı).
  Veritabanındaki private.arvo_docentlik_kaynaksiz ile aynı kural:
  https bağlantı + 1'den büyük ya da eşit sayfa.
*/
export function kaynaksizlar(k: Pick<KriterKurallari, "maddeler" | "kosullar">): string[] {
  const gecerli = (x?: Kaynak) => Boolean(x && typeof x.url === "string" && /^https:\/\//.test(x.url) && typeof x.sayfa === "number" && x.sayfa >= 1);
  return [...(k.maddeler ?? []), ...(k.kosullar ?? [])].filter((x) => !gecerli(x?.kaynak)).map((x) => x?.kod ?? "?");
}

export function kurallariDenetle(x: unknown): { kurallar: KriterKurallari | null; hatalar: string[] } {
  const hatalar: string[] = [];
  const o = x as Partial<KriterKurallari> | null;
  if (!o || typeof o !== "object") return { kurallar: null, hatalar: ["Kurallar bir JSON nesnesi olmalı."] };
  if (!Array.isArray(o.maddeler) || !o.maddeler.length) hatalar.push("maddeler listesi boş.");
  const kodlar = new Set((o.maddeler ?? []).map((m) => m?.kod));
  if (!Array.isArray(o.yayin_puanlari)) hatalar.push("yayin_puanlari listesi yok.");
  for (const r of o.yayin_puanlari ?? []) {
    if (r?.grup !== undefined && typeof o.grup_tavanlari?.[r.grup] !== "number") hatalar.push(`yayin_puanlari: "${r?.ad}" için grup_tavanlari.${r.grup} yok.`);
    if (!kodlar.has(r?.madde)) hatalar.push(`yayin_puanlari: bilinmeyen madde "${r?.madde}".`);
    if (typeof r?.puan !== "number" || r.puan < 0) hatalar.push(`yayin_puanlari: "${r?.ad}" puanı geçersiz.`);
  }
  if (!o.ortak_yazarlik || !["esit", "baslica"].includes(o.ortak_yazarlik.kural)) hatalar.push("ortak_yazarlik.kural esit ya da baslica olmalı.");
  if (!Array.isArray(o.sayilan_durumlar) || !o.sayilan_durumlar.length) hatalar.push("sayilan_durumlar boş.");
  if (!o.atif || !kodlar.has(o.atif.madde)) hatalar.push("atif.madde bilinmeyen bir madde.");
  for (const f of o.faaliyetler ?? []) if (!kodlar.has(f?.madde)) hatalar.push(`faaliyetler: bilinmeyen madde "${f?.madde}".`);
  if (!Array.isArray(o.kosullar)) hatalar.push("kosullar listesi yok.");
  if (o.genel?.tez_yayinlari && !kodlar.has(o.genel.tez_yayinlari.madde)) hatalar.push(`genel.tez_yayinlari: bilinmeyen madde "${o.genel.tez_yayinlari.madde}".`);
  for (const h of o.doktora_sonrasi_haric ?? []) if (!kodlar.has(h)) hatalar.push(`doktora_sonrasi_haric: bilinmeyen madde "${h}".`);
  if (o.desteklenmeyen !== undefined && !Array.isArray(o.desteklenmeyen)) hatalar.push("desteklenmeyen bir liste olmalı.");
  const dKodlar = new Set<string>();
  for (const d of o.desteklenmeyen ?? []) {
    if (!d?.kod || typeof d.kod !== "string") hatalar.push("desteklenmeyen: kodsuz kural.");
    else if (dKodlar.has(d.kod)) hatalar.push(`desteklenmeyen: "${d.kod}" iki kez.`);
    else dKodlar.add(d.kod);
  }
  return { kurallar: hatalar.length ? null : (o as KriterKurallari), hatalar };
}

/** CRM yorumuna yazılan kısa özet (talebin kurum içi yorumları). */
export function teslimOzeti(adayAd: string, donemAdi: string, temelAlan: string, sonuc: OnPuan | null, demo = false): string {
  const bas = `${demo ? "[Deneme] " : ""}Doçentlik ön değerlendirme formu teslim edildi · ${adayAd} · ${temelAlan} · ${donemAdi}.`;
  if (!sonuc) return `${bas}\nKriter doğrulaması bekleniyor: bu alan ve dönem için yetkili uzmanın onayladığı resmî kriter seti yok, ön puan hesaplanmadı.`;
  const eksik = sonuc.eksikler.length ? `Eksikler: ${sonuc.eksikler.slice(0, 6).join("; ")}` : "Ön değerlendirmede eksik görünmüyor.";
  if (demo) return `${bas}\nDemo puan (test verisi, resmî doğrulama bekliyor): ${puanYazisi(sonuc.toplam)} (doktora sonrası ${puanYazisi(sonuc.doktoraSonrasi)}) · ${sonuc.kriter.ad} s${sonuc.kriter.surum}.\n${eksik}`;
  return `${bas}\nBeyana dayalı ön puan: ${puanYazisi(sonuc.toplam)} (doktora sonrası ${puanYazisi(sonuc.doktoraSonrasi)}) · ${sonuc.kriter.ad} s${sonuc.kriter.surum}.\n${eksik}`;
}
