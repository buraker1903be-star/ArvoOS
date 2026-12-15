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
import type { AdayBeyani, AdayTuru, AdayYayini, FaaliyetAlani, Indeks, YayinDurumu, YayinTuru } from "./beyan";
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
export type Kaynak = { url: string; sayfa: number; bent?: string; alinti?: string; belirsiz?: string; celiski?: string; sayfa_duzeltildi?: number; alinti_tamamlandi?: string };

/*
  `sayfa_duzeltildi` (15.12.2026, ArvoLab kaynak sohbetindeki sayfa
  düzeltmesinin karşılığı): ArvoAI alıntıyı yanlış sayfaya bağladıysa ve
  alıntı belgenin BAŞKA bir sayfasında birebir geçiyorsa sayfa düzeltilir,
  ArvoAI'nın yazdığı sayfa burada kalır ve ekranda görünür. Alıntı hiçbir
  sayfada yoksa düzeltilmez (uydurma alıntı uyuşmazlık olarak kalır).

  `alinti_tamamlandi` aynı ruhla: alıntı sayfada birebir geçiyor ama
  kuralın sayıları içinde yoksa (ör. atıf a–d bentlerinden yalnız a
  alıntılanmış), alıntı PDF'in kendi sonraki satırlarıyla, aynı maddenin
  içinde kalarak tamamlanır; ArvoAI'nın kısa alıntısı burada kalır.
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
  /**
    Kuralın nitelediği kural yeri (16.12.2026): "kosul:K6", "genel:aday_istisnasi",
    "faaliyet:patent_ulusal" … Varsa etki o kurala göre ölçülür: aday o kuralı
    kullanmıyorsa sonucuna dokunmaz, koşulsa yalnızca koşul incelemeye düşer.
    Eskiden belirsiz bir hüküm bağlı olduğu maddenin TAMAMINI dışarıda
    bırakıyordu (yabancı aday istisnası T.C. adayın 2. maddesini düşürdü).
  */
  yer?: string;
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
  /*
    15.12.2026 (Doçentlik Hesaplayıcı uçtan uca): Eğitim Bilimleri Tablo
    1'in "desteklenmeyen" yedi kuralı motora alındı. Hepsi PDF'te açıkça
    tanımlı; eskiden beyanda karşılığı olmadığı için set her adayda "puan
    motoru hesaplamıyor" diyordu. Her biri kaynakla saklanır ve kaynak
    denetiminden geçer (yer: genel:<ad>).
  */
  /** Yabancı uyruklu / denklik adayında koşulun yerine geçen ölçüt (madde 2: TR Dizin yerine 1. madde a–c). Asıl ölçüt VEYA bu. */
  aday_istisnasi?: { kosul: string; aday_turleri: Exclude<AdayTuru, "">[]; olcut: Olcut; kaynak?: Kaynak };
  /** Kitap kısıtları (madde 4): ders kitabı puanlanmaz, aynı kitaptan yalnızca bir bölüm puanlanır. */
  kitap_kisitlari?: { maddeler: string[]; ders_kitabi_haric: boolean; ayni_kitap_tek_bolum: boolean; kaynak?: Kaynak };
  /** Aynı bilimsel toplantıdan en fazla bir çalışma (madde 8). */
  ayni_toplanti_tek?: { maddeler: string[]; kaynak?: Kaynak };
  /** Atıf sayımı (madde 5): kendine atıf sayılmaz, aynı yayındaki birden çok atıf bir sayılır — adayın teyidi istenir. */
  atif_sayimi?: { kendi_haric: boolean; ayni_yayin_tek: boolean; kaynak?: Kaynak };
  /** İkinci/eş danışman asıl danışman puanının bu katını alır (madde 6: yarısı → 0,5). */
  es_danisman?: { carpan: number; kaynak?: Kaynak };
  /** Doktora sonrası en az `asgari_yil` yıl kadrolu öğretim elemanı: maddeden `puan` almış sayılır (madde 9). */
  kadro_yili?: { madde: string; asgari_yil: number; puan: number; kaynak?: Kaynak };
  /**
    "Doktora eğitimini tamamladıktan sonra" verilen dersler (Eğitim-Öğretim
    maddesi). Aday formu ders sorularını baştan (b987369d) yalnız doktora
    sonrası için soruyor, yani beyan kuralı zaten sağlıyor; kural puanı
    değiştirmez, maddenin dayanağı olarak görünür. 15.12.2026'dan önce
    "desteklenmeyen" yazılıyordu ve gerçek ArvoAI kabulünde Madde 9'u (4 puan)
    dışarıda bırakıyordu.
  */
  ders_doktora_sonrasi?: { madde: string; kaynak?: Kaynak };
  /** Puanı buluşçu sayısına bölünen faaliyetler (madde 10: "Patentlerde puan kişi sayısına bölünür"). */
  patent_kisi_bolme?: { alanlar: FaaliyetAlani[]; kaynak?: Kaynak };
  /**
    Ansiklopedi maddeleri (madde 4, 16.12.2026 gerçek ArvoAI kabulü): "üç
    veya daha çok ansiklopedi maddesi bir kitap bölümü kabul edilir".
    Aynı ansiklopedinin her `adet` maddesi o ansiklopedinin bir bölümü
    sayılır; bölüm, ansiklopedinin indeksine göre bölüm satırıyla puanlanır
    ve aynı kitaptan tek bölüm kuralına girer. Eskiden beyanda ansiklopedi
    maddesi türü yoktu ve kural "puan motoru hesaplamıyor" diye her kitap
    bölümü olan adayın 4. maddesini dışarıda bırakıyordu.
  */
  ansiklopedi?: { madde: string; adet: number; kaynak?: Kaynak };
  /** Tanımlar sayfası: "Yayımlanmış makale" (sayilan_durumlar'ın dayanağı). */
  yayimlanmis_tanimi?: { kaynak?: Kaynak };
  /** Dipnot: Q dilimi neye göre (ör. "Web of Science Journal Impact Factor (JIF) Quartile"). */
  q_tanimi?: { aciklama?: string; kaynak?: Kaynak };
};

/** Genel kural adları (kaynak yeri genel:<ad>); kaynak denetimi ve ekran bu sırayla okur. */
export const GENEL_KURAL_ADLARI: Record<keyof GenelKurallar, string> = {
  tez_yayinlari: "Tez yayınları yalnızca kendi maddesinde",
  tek_bolum: "Her çalışma tek bölümde puanlanır",
  aday_istisnasi: "Yabancı uyruklu / denklik adayı istisnası",
  kitap_kisitlari: "Ders kitabı ve aynı kitaptan tek bölüm",
  ayni_toplanti_tek: "Aynı bilimsel toplantıdan tek çalışma",
  atif_sayimi: "Kendine atıf ve aynı yayında tek atıf",
  es_danisman: "İkinci / eş danışman puanı",
  kadro_yili: "Kadrolu öğretim elemanı yılı",
  ders_doktora_sonrasi: "Yalnız doktora sonrası dersler",
  patent_kisi_bolme: "Patent puanı kişi sayısına bölünür",
  ansiklopedi: "Ansiklopedi maddeleri bölüm sayılır",
  yayimlanmis_tanimi: "Yayımlanmış makale tanımı",
  q_tanimi: "Q dilimi tanımı",
};

/** Yayın satırının beyan şartı (ör. "YÖKSİS'e kayıtlı öğretim üyesinin editör olduğu kitap", "düzenleme komitesinde akademisyen temsilci"). */
export type YayinSarti = { beyan: "editor_yoksis" | "komite_temsilci"; kaynak?: Kaynak };
export const YAYIN_SARTI_ADI: Record<YayinSarti["beyan"], string> = {
  editor_yoksis: "Kitabın editörü YÖKSİS'e kayıtlı öğretim üyesi",
  komite_temsilci: "Düzenleme komitesinde resmî görevli akademisyen temsilci",
};

/**
  PDF'in sayfa sayfa işlenişi (15.12.2026): ArvoAI her sayfada ne
  okuduğunu (kural tablosu, dipnot, tanım, kısaltma, boş) ve okuyamadığı
  ya da anlamı belirsiz hükmü yazar; hangi sayfanın kaç kurala dayanak
  olduğu kaynaklardan sayılır (lib/docentlik/sayfa-kapsami.ts).
*/
export type SayfaOkumasi = { url: string; sayfa: number; icerik: string[]; ozet: string; belirsiz?: { alinti: string; neden: string; madde?: string; yer?: string }[] };

export type KriterKurallari = {
  /** Setin hazırlandığı resmî belge (yalnızca gösterim). */
  belge?: { ad: string; tablo_url: string; liste_url?: string; kilavuz_url?: string; hazirlanan_donem?: string; not?: string };
  /**
    Taslak ArvoAI ile PDF'ten çıkarıldıysa iz (14.12.2026): hangi sağlayıcı,
    hangi PDF'ler (sha256) ve çıkarım anındaki kaynak denetimi. Yalnızca
    gösterim; onayda denetim yüklenen PDF'lerle YENİDEN yapılır.
  */
  cikarim?: { saglayici: string; model: string | null; tarih: string; pdfler: { url: string; ad: string; sha256: string; sayfa_sayisi: number }[]; tamam: number; sorunlu: number; sayfalar?: SayfaOkumasi[] };
  maddeler: { kod: string; ad: string; tavan: number | null; kaynak?: Kaynak; not?: string }[];
  /** İlk eşleşen satır uygulanır; hiçbiri eşleşmezse yayın puanlanmaz. */
  yayin_puanlari: { madde: string; puan: number; ad: string; turler: YayinTuru[]; indeksler: Indeks[]; q?: string[]; tezden?: boolean; grup?: string; kaynak?: Kaynak; sart?: YayinSarti }[];
  /** Madde içi alt tavan (ör. "g ve h bentlerinden en çok 5 puan"): grup adı → tavan. */
  grup_tavanlari?: Record<string, number>;
  /** Grup tavanlarının kaynağı (grup adı → kaynak). */
  grup_tavan_kaynaklari?: Record<string, Kaynak>;
  ortak_yazarlik:
    | { kural: "esit"; kaynak?: Kaynak }
    | { kural: "baslica"; turler: YayinTuru[]; iki_baslica: number; iki_diger: number; cok_baslica: number; cok_diger_toplam: number; kaynak?: Kaynak };
  sayilan_durumlar: YayinDurumu[];
  atif: { madde: string; wos: number; scopus: number; bkci: number; trd: number; diger: number; kaynak?: Kaynak };
  /* ders_yillik (15.12.2026): yıllık programda ders verilen farklı yıl (madde 9 b). */
  faaliyetler: { alan: FaaliyetKurali; madde: string; puan: number; blok?: number; kaynak?: Kaynak }[];
  /** Doktora sonrası puana katılmayan maddeler (ör. lisansüstü tezden üretilen yayın). */
  doktora_sonrasi_haric?: string[];
  /** doktora_sonrasi_haric'in belgedeki yeri (15.12.2026). */
  doktora_sonrasi_haric_kaynak?: Kaynak;
  genel?: GenelKurallar;
  desteklenmeyen?: DesteklenmeyenKural[];
  /**
    Puanı değiştirmeyen ama uzmanın bakması gereken nitel şartlar
    (15.12.2026): "eserlerin bilim alanıyla ilgili olması", tanım ve
    dipnotlar. Eskiden ya hiç yazılmıyor ya da "desteklenmeyen"e düşüp
    her adayın sonucunu incelemeye atıyordu; oysa hiçbir beyan bunları
    makinece sınayamaz. Kaynaklı satır olarak durur ve CRM'de "uzman
    değerlendirir" diye görünür; ön hesaplamanın durumunu değiştirmez.
  */
  nitel_sartlar?: { kod: string; ad: string; aciklama: string; kaynak?: Kaynak }[];
  kosullar: { kod: string; ad: string; aciklama: string; olcut: Olcut; eylem?: string; kaynak?: Kaynak }[];
};

export type FaaliyetKurali = FaaliyetAlani | "ders_yariyil" | "ders_yillik" | "h5" | "yurtdisi";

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
export type MaddeSonucu = {
  kod: string; ad: string; ham: number; sayilan: number; hamSonra: number; sayilanSonra: number; tavan: number | null; yerler?: string[]; inceleme?: string | null;
  /**
    Kısmi ön hesaplama (15.12.2026): madde toplama GİRMEDİ, nedeni burada
    (çözülmemiş kural ya da beyanda olmayan bilgi). `olasi` maddenin o
    kural olmadan hesaplanan puanı; yalnızca bilgi, toplama katılmaz.
  */
  disarida?: string | null; olasi?: number; olasiSonra?: number;
};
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
  /** Toplama girmeyen maddeler ve nedeni (Kısmi ön hesaplama); boşsa her madde hesaplandı. */
  disarida?: { madde: string; ad: string; neden: string; olasi: number; olasiSonra: number }[];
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
  /** Dışarıda kalan maddelerin yayınları çıkarılmış: koşul ALT sınırla ölçülür. */
  yayinlar: { y: AdayYayini; s: YayinSonucu }[];
};

/** Koşulun dayandığı madde kodları (toplam ve doktora sonrası: hepsi). */
export function olcutMaddeleri(o: Olcut, tum: string[], yayinMaddeleri: string[]): string[] {
  switch (o.tur) {
    case "toplam": case "doktora_sonrasi": return tum;
    case "madde": return [o.madde];
    case "yayin_sayisi": case "yayin_puani": return o.suzgec.maddeler ?? yayinMaddeleri;
    case "ve": case "veya": return [...new Set(o.olcutler.flatMap((x) => olcutMaddeleri(x, tum, yayinMaddeleri)))];
    default: return [];
  }
}

/** Faaliyet kuralının beyandaki adedi. */
export function faaliyetAdedi(beyan: AdayBeyani, alan: FaaliyetKurali): number {
  if (alan === "ders_yariyil") return beyan.ders.yariyil;
  if (alan === "ders_yillik") return beyan.ders.yillik_yil ?? 0;
  if (alan === "h5") return beyan.faaliyet.h5 ? 1 : 0;
  if (alan === "yurtdisi") return beyan.faaliyet.yurtdisi ? 1 : 0;
  return beyan.faaliyet[alan] ?? 0;
}

const kitapAnahtari = (m: string | undefined) => (m ?? "").normalize("NFC").toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "");

/**
  Ansiklopedi maddelerinden bölüm sayılan satırlar (genel.ansiklopedi):
  aynı ansiklopedinin (kitap alanı) maddeleri beyan sırasıyla `adet`lik
  gruplara ayrılır; grubu TAMAMLAYAN satır bölüm olarak puanlanır. Kural
  yoksa hiçbir satır bölüm sayılmaz (madde tek başına puanlanmaz).
*/
export function ansiklopediBolumleri(beyan: AdayBeyani, kural: GenelKurallar["ansiklopedi"]): { bolum: Set<number>; not: Map<number, string> } {
  const bolum = new Set<number>(), not = new Map<number, string>();
  const gruplar = new Map<string, number[]>();
  beyan.yayinlar.forEach((y, i) => { if (y.tur === "ans") { const a = kitapAnahtari(y.kitap) || `#${i}`; gruplar.set(a, [...(gruplar.get(a) ?? []), i]); } });
  for (const satirlar of gruplar.values()) {
    if (!kural) { for (const i of satirlar) not.set(i, "Seçili kriter tablosunda ansiklopedi maddesi puanlanmıyor"); continue; }
    const adet = Math.max(1, Math.floor(kural.adet));
    satirlar.forEach((i, sira) => {
      /* Eskiden bölüm sayılan satırın notu da "tek başına puanlanmaz" diyordu; puanlanan satır bunu söylemeli. */
      if ((sira + 1) % adet === 0) { bolum.add(i); not.set(i, `Ansiklopedi maddesi: aynı ansiklopediden ${adet} madde bir kitap bölümü olarak puanlandı`); }
      else not.set(i, `Ansiklopedi maddesi: aynı ansiklopediden ${adet} madde bir kitap bölümü sayılır (${satirlar.length} madde → ${Math.floor(satirlar.length / adet)} bölüm)`);
    });
  }
  return { bolum, not };
}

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

export type HesapSecenegi = {
  /** Çağıranın dışarıda bıraktığı maddeler (ör. çözülmemiş desteklenmeyen kural): madde kodu → neden. */
  disarida?: Map<string, string>;
};

export function onPuanHesapla(beyan: AdayBeyani, set: KriterSeti, secenek: HesapSecenegi = {}): OnPuan {
  const k = set.kurallar;
  const g = k.genel ?? {};
  const disarida = new Map(secenek.disarida ?? []);
  const disaridaBirak = (madde: string, neden: string) => {
    if (!k.maddeler.some((m) => m.kod === madde)) return;
    const onceki = disarida.get(madde);
    if (!onceki) disarida.set(madde, neden);
    else if (!onceki.includes(neden)) disarida.set(madde, `${onceki} · ${neden}`);
  };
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
  const kitapK = g.kitap_kisitlari;
  const toplantiK = g.ayni_toplanti_tek;
  const ans = ansiklopediBolumleri(beyan, g.ansiklopedi);
  const hesaplanan = beyan.yayinlar.map((asil, i) => {
    /* Ansiklopedi maddesi: grubu tamamlayan satır o ansiklopedinin bir bölümü olarak puanlanır, ötekiler notla 0. */
    const y = ans.bolum.has(i) ? { ...asil, tur: "bol" as YayinTuru } : asil;
    const kural = asil.tur === "ans" && !ans.bolum.has(i) ? undefined : yayinSiniflandir(k, y);
    const katsayi = paylasimKatsayisi(k.ortak_yazarlik, y);
    const puan = kural ? yuvarla(kural.puan * katsayi) : 0;
    const sonra = drTarihi ? doktoraSonrasiMi(y.tarih, drTarihi) : null;
    let sayildi = Boolean(kural) && k.sayilan_durumlar.includes(y.durum);
    const notlar: string[] = [];
    if (asil.tur === "ans") notlar.push(ans.not.get(i) ?? "Ansiklopedi maddesi tek başına puanlanmaz");
    if (!kural && (asil.tur !== "ans" || ans.bolum.has(i))) notlar.push("Bu tür ve indeks seçili kriter tablosunda puanlanmıyor");
    if (kural && !sayildi) { notlar.push("Henüz yayımlanmadı; puana katılmadı"); bekleyen += puan; }
    /* Eskiden not, kural eşleşmese de "en düşük dilim uygulandı" diyordu;
       resmî tabloda dilimsiz makale hiç puanlanmıyor. */
    if ((y.indeks === "scie" || y.indeks === "ssci") && !y.q && ["mak", "der"].includes(y.tur)) {
      notlar.push(kural ? "Q dilimi bilinmiyor; tablonun en düşük dilimi uygulandı" : "Q dilimi bilinmiyor; dilim girilmeden puanlanmaz");
    }
    if (drTarihi && !y.tarih) { notlar.push("Yayın tarihi yok; doktora sonrasına sayılmadı"); tarihsiz++; }
    /*
      Satır şartı (15.12.2026): "YÖKSİS'e kayıtlı öğretim üyesinin editör
      olduğu kitap", "düzenleme komitesinde akademisyen temsilci". Şart
      sağlanmıyorsa yayın puanlanmaz; beyanda hiç yoksa (eski teslim)
      madde dışarıda kalır — varsayımla puan verilmez.
    */
    if (kural?.sart && sayildi) {
      const deger = y[kural.sart.beyan];
      if (deger === undefined) disaridaBirak(kural.madde, `${YAYIN_SARTI_ADI[kural.sart.beyan]} bilgisi beyanda yok`);
      else if (!deger) { sayildi = false; notlar.push(`Şart sağlanmadı: ${YAYIN_SARTI_ADI[kural.sart.beyan]}`); }
    }
    if (kural && sayildi && kitapK?.ders_kitabi_haric && kitapK.maddeler.includes(kural.madde) && y.tur === "kit") {
      if (y.ders_kitabi === undefined) disaridaBirak(kural.madde, "Kitabın ders kitabı olup olmadığı beyanda yok");
      else if (y.ders_kitabi) { sayildi = false; notlar.push("Ders kitabı bu maddede puanlanmaz"); }
    }
    return { y, i, kural, katsayi, puan, sonra, sayildi, notlar };
  });

  /*
    Aynı kitaptan tek bölüm / aynı toplantıdan tek çalışma (15.12.2026):
    aynı anahtarlı çalışmalardan EN YÜKSEK puanlısı sayılır, ötekiler
    notla dışarıda. Anahtar (kitap/toplantı adı) yoksa ve maddede birden
    çok çalışma varsa kural uygulanamaz: madde dışarıda kalır.
  */
  const tekle = (maddeler: string[], turler: YayinTuru[], alan: "kitap" | "toplanti", neden: string, not: string) => {
    const adaylar = hesaplanan.filter((h) => h.kural && h.sayildi && maddeler.includes(h.kural.madde) && turler.includes(h.y.tur));
    if (adaylar.length < 2) return;
    const anahtarsiz = adaylar.filter((h) => !kitapAnahtari(h.y[alan]));
    for (const h of anahtarsiz) disaridaBirak(h.kural!.madde, neden);
    const gruplar = new Map<string, typeof adaylar>();
    for (const h of adaylar) { const a = kitapAnahtari(h.y[alan]); if (a) gruplar.set(a, [...(gruplar.get(a) ?? []), h]); }
    for (const grup of gruplar.values()) {
      if (grup.length < 2) continue;
      const en = grup.reduce((a, b) => (b.puan > a.puan ? b : a));
      for (const h of grup) if (h !== en) { h.sayildi = false; h.notlar.push(not); }
    }
  };
  if (kitapK?.ayni_kitap_tek_bolum) tekle(kitapK.maddeler, ["bol"], "kitap", "Kitap bölümlerinin kitap adı beyanda yok; aynı kitaptan tek bölüm kuralı uygulanamadı", "Aynı kitaptan yalnızca bir bölüm puanlanır");
  if (toplantiK) tekle(toplantiK.maddeler, ["bil", "bilo"], "toplanti", "Bildirilerin toplantı adı beyanda yok; aynı toplantıdan tek çalışma kuralı uygulanamadı", "Aynı bilimsel toplantıdan yalnızca bir çalışma puanlanır");

  const yayinlar = hesaplanan.map(({ y, i, kural, katsayi, puan, sonra, sayildi, notlar }) => {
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
  const atifToplam = a.wos + a.scopus + a.bkci + a.trd + a.diger;
  /* Kendine atıf / aynı yayında tek atıf (15.12.2026): sayı ancak aday bu kurala göre saydığını teyit ettiyse puanlanır. */
  if (g.atif_sayimi && atifToplam > 0 && a.teyit !== true) disaridaBirak(k.atif.madde, "Atıf sayılarının kendine atıf hariç ve aynı yayında tek atıf sayılarak verildiği teyit edilmedi");
  ekle(k.atif.madde, a.wos * k.atif.wos + a.scopus * k.atif.scopus + a.bkci * k.atif.bkci + a.trd * k.atif.trd + a.diger * k.atif.diger, true);

  const patentBol = new Set<string>(g.patent_kisi_bolme?.alanlar ?? []);
  for (const f of k.faaliyetler) {
    const adet = faaliyetAdedi(beyan, f.alan);
    let puan = f.blok && f.blok > 1 ? Math.floor(adet / f.blok) * f.puan : adet * f.puan;
    /* Patent puanı buluşçu sayısına bölünür (15.12.2026); satırları olmayan eski beyanda bölünemez → madde dışarıda. */
    if (patentBol.has(f.alan) && adet > 0) {
      if (beyan.patentler) puan = yuvarla(beyan.patentler.filter((p) => p.tur === f.alan).reduce((t, p) => t + f.puan / Math.max(1, p.kisi), 0));
      else disaridaBirak(f.madde, "Patentlerin buluşçu sayısı beyanda yok; puan kişi sayısına bölünemedi");
    }
    /* İkinci/eş danışman (15.12.2026): asıl danışman puanının `carpan` katı. Eski beyanda rol yok → madde dışarıda. */
    if (g.es_danisman && (f.alan === "doktora_tez" || f.alan === "yl_tez")) {
      const es = beyan.faaliyet[`${f.alan}_es`];
      if (es === undefined) { if (adet > 0) disaridaBirak(f.madde, "Tez danışmanlığının asıl mı ikinci/eş mi olduğu beyanda yok"); }
      else puan = yuvarla(puan + es * f.puan * g.es_danisman.carpan);
    }
    ekle(f.madde, puan, true);
  }
  /* Kadro yılı (15.12.2026): doktora sonrası en az N yıl kadrolu öğretim elemanı → maddeden P puan almış sayılır. */
  if (g.kadro_yili) {
    if (beyan.ders.kadro_yil === undefined) uyarilar.push(`Doktora sonrası kadrolu görev yılı beyan edilmedi; "${g.kadro_yili.puan} puan almış sayılır" kuralı uygulanmadı.`);
    else if (beyan.ders.kadro_yil >= g.kadro_yili.asgari_yil) ekle(g.kadro_yili.madde, g.kadro_yili.puan, true);
  }

  let toplam = 0, sonra = 0, ham = 0;
  const disaridakiler: NonNullable<OnPuan["disarida"]> = [];
  for (const m of maddeler.values()) {
    m.sayilan = m.tavan !== null ? Math.min(m.ham, m.tavan) : m.ham;
    m.sayilanSonra = m.tavan !== null ? Math.min(m.hamSonra, m.tavan) : m.hamSonra;
    /*
      Dışarıda kalan madde (Kısmi ön hesaplama, 15.12.2026) toplama ve
      koşullara GİRMEZ: kural uygulanamadan hesaplanan puan şişkin
      olabilir (kendine atıf, aynı kitabın ikinci bölümü). Olası puan
      bilgi olarak kalır.
    */
    const neden = disarida.get(m.kod);
    if (neden) {
      m.disarida = neden; m.olasi = m.sayilan; m.olasiSonra = m.sayilanSonra;
      disaridakiler.push({ madde: m.kod, ad: m.ad, neden, olasi: m.sayilan, olasiSonra: m.sayilanSonra });
      m.sayilan = 0; m.sayilanSonra = 0;
      continue;
    }
    toplam += m.sayilan; sonra += m.sayilanSonra; ham += m.ham;
  }
  const baglam: Baglam = { beyan, toplam: yuvarla(toplam), sonra: yuvarla(sonra), maddeler, yayinlar: yayinlar.filter(({ s }) => !s.madde || !disarida.has(s.madde)) };
  const tum = k.maddeler.map((m) => m.kod);
  const yayinMaddeleri = [...new Set(k.yayin_puanlari.map((r) => r.madde))];
  const istisna = g.aday_istisnasi;
  const adayTuru = beyan.basvuru.aday_turu ?? "";
  const kosullar = k.kosullar.map((c): KosulSonucu => {
    /* Yabancı uyruklu / denklik adayı (15.12.2026): asıl ölçüt ya da istisnanın ölçütü. */
    const istisnali = istisna && istisna.kosul === c.kod && adayTuru !== "" && istisna.aday_turleri.includes(adayTuru);
    const olcut: Olcut = istisnali ? { tur: "veya", olcutler: [c.olcut, istisna.olcut] } : c.olcut;
    const d = olcutDegerlendir(olcut, baglam);
    const sonuc: KosulSonucu = { kod: c.kod, ad: c.ad, aciklama: c.aciklama, karsilaniyor: d.tamam, mevcut: istisnali ? `${d.mevcut} (yabancı uyruklu / denklik istisnası)` : d.mevcut, eksik: d.tamam ? null : d.eksik, eylem: d.tamam ? null : c.eylem ?? null };
    /* Alt sınırla karşılanmıyor ve dışarıda kalan maddeye bağlıysa sonuç bilinemez: eksik değil, inceleme. */
    const bagli = d.tamam ? [] : olcutMaddeleri(olcut, tum, yayinMaddeleri).filter((x) => disarida.has(x));
    if (bagli.length) sonuc.inceleme = `Dışarıda kalan maddeye bağlı: ${bagli.map((x) => maddeler.get(x)?.ad ?? x).join(", ")}`;
    return sonuc;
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
    disarida: disaridakiler,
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
  const gn = o.genel ?? {};
  for (const [ad, x] of [["kitap_kisitlari", gn.kitap_kisitlari], ["ayni_toplanti_tek", gn.ayni_toplanti_tek]] as const) {
    if (x && (!Array.isArray(x.maddeler) || !x.maddeler.length || x.maddeler.some((m) => !kodlar.has(m)))) hatalar.push(`genel.${ad}: madde listesi geçersiz.`);
  }
  if (gn.kadro_yili && (!kodlar.has(gn.kadro_yili.madde) || typeof gn.kadro_yili.puan !== "number" || typeof gn.kadro_yili.asgari_yil !== "number")) hatalar.push("genel.kadro_yili: madde, asgari_yil ve puan gerekli.");
  if (gn.ders_doktora_sonrasi && !kodlar.has(gn.ders_doktora_sonrasi.madde)) hatalar.push(`genel.ders_doktora_sonrasi: bilinmeyen madde "${gn.ders_doktora_sonrasi.madde}".`);
  if (gn.es_danisman && !(typeof gn.es_danisman.carpan === "number" && gn.es_danisman.carpan > 0 && gn.es_danisman.carpan <= 1)) hatalar.push("genel.es_danisman.carpan 0 ile 1 arasında olmalı.");
  if (gn.aday_istisnasi && (!(o.kosullar ?? []).some((c) => c?.kod === gn.aday_istisnasi!.kosul) || !gn.aday_istisnasi.olcut)) hatalar.push("genel.aday_istisnasi: bilinmeyen koşul ya da ölçüt yok.");
  if (gn.ansiklopedi && (!kodlar.has(gn.ansiklopedi.madde) || !(typeof gn.ansiklopedi.adet === "number" && gn.ansiklopedi.adet >= 1))) hatalar.push("genel.ansiklopedi: madde ve adet (≥ 1) gerekli.");
  if (gn.patent_kisi_bolme && (!Array.isArray(gn.patent_kisi_bolme.alanlar) || !gn.patent_kisi_bolme.alanlar.length)) hatalar.push("genel.patent_kisi_bolme.alanlar boş.");
  for (const r of o.yayin_puanlari ?? []) if (r?.sart && !(r.sart.beyan in YAYIN_SARTI_ADI)) hatalar.push(`yayin_puanlari: "${r.ad}" için bilinmeyen şart "${r.sart.beyan}".`);
  for (const h of o.doktora_sonrasi_haric ?? []) if (!kodlar.has(h)) hatalar.push(`doktora_sonrasi_haric: bilinmeyen madde "${h}".`);
  if (o.desteklenmeyen !== undefined && !Array.isArray(o.desteklenmeyen)) hatalar.push("desteklenmeyen bir liste olmalı.");
  const dKodlar = new Set<string>();
  for (const d of o.desteklenmeyen ?? []) {
    if (!d?.kod || typeof d.kod !== "string") hatalar.push("desteklenmeyen: kodsuz kural.");
    else if (dKodlar.has(d.kod)) hatalar.push(`desteklenmeyen: "${d.kod}" iki kez.`);
    else dKodlar.add(d.kod);
  }
  if (o.nitel_sartlar !== undefined && (!Array.isArray(o.nitel_sartlar) || o.nitel_sartlar.some((n) => !n?.kod || typeof n.kod !== "string"))) hatalar.push("nitel_sartlar kodlu bir liste olmalı.");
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
