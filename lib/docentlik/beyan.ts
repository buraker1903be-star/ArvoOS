/*
  DOÇENTLİK ADAY BEYANI (13.12.2026): adayın formda doldurduğu her şeyin
  tipi, FormData'dan okunması ve teslim denetimi.

  Alanlar AkademikMerkez'in eski tek dosyalık HTML formundan
  (Doçentlik Ön Değerlendirme Formu) alındı: kişisel ve akademik bilgiler,
  başvuru durumu, yayınlar, atıflar, ders, diğer faaliyetler, yabancı dil,
  belgeler ve beyan. Eskiden form tarayıcıda JSON'a çevrilip indiriliyor ve
  e-postayla danışmana gönderiliyordu; artık aynı alanlar sunucuya gelir ve
  CRM kaydına yazılır.

  Saf modül (Next/React/Supabase yok): tests/unit/docentlik-beyan.test.ts.
*/

export const YAYIN_TURLERI = [
  ["mak", "Araştırma makalesi"],
  ["der", "Derleme makale"],
  ["vaka", "Olgu sunumu"],
  ["not", "Editöre mektup / not / kitap kritiği"],
  ["kit", "Kitap"],
  ["bol", "Kitap bölümü"],
  /* 16.12.2026: ÜAK "üç veya daha çok ansiklopedi maddesi bir kitap bölümü" sayar (genel.ansiklopedi). */
  ["ans", "Ansiklopedi maddesi"],
  ["bil", "Bildiri (tam metin)"],
  ["bilo", "Bildiri (özet)"],
] as const;
export type YayinTuru = (typeof YAYIN_TURLERI)[number][0];

export const INDEKSLER = [
  ["scie", "SCI / SCI-E"],
  ["ssci", "SSCI"],
  ["ahci", "AHCI"],
  ["esci", "ESCI"],
  ["scopus", "Scopus"],
  ["uld", "Diğer uluslararası indeks"],
  ["trd", "TR Dizin"],
  ["ulh", "Diğer ulusal hakemli"],
  ["bkci", "BKCI (kitap)"],
  ["cpci", "CPCI (bildiri)"],
  ["yok", "İndeks yok / bilmiyorum"],
] as const;
export type Indeks = (typeof INDEKSLER)[number][0];

export const YAYIN_DURUMLARI = [
  ["yay", "Yayımlandı"],
  ["erken", "Erken görünüm (DOI aldı)"],
  ["baski", "Kabul edildi / baskıda"],
  ["gon", "Gönderildi / hakemde"],
] as const;
export type YayinDurumu = (typeof YAYIN_DURUMLARI)[number][0];

export const DIL_SINAVLARI = [
  ["yds", "YDS"],
  ["eyds", "e-YDS"],
  ["yokdil", "YÖKDİL"],
  ["toefl", "TOEFL iBT"],
  ["intl", "Diğer uluslararası (IELTS, PTE vb.)"],
  ["drdil", "Doktora merkezî yabancı dil sınavı"],
] as const;
export type DilSinavi = (typeof DIL_SINAVLARI)[number][0];

export const BELGE_TURLERI = [
  ["cv", "Akademik CV"],
  ["diploma", "Lisans, yüksek lisans ve doktora belgeleri"],
  ["yayin", "Yayın PDF dosyaları"],
  ["kabul", "Yayın kabul belgeleri"],
  ["atif", "Atıf raporları"],
  ["ders", "Ders verme belgeleri"],
  ["dil", "Yabancı dil sonuç belgeleri"],
  ["proje", "Proje belgeleri"],
  ["tez", "Tez danışmanlığı belgeleri"],
  ["kitap", "Kitap ve kitap bölümü belgeleri"],
  ["bildiri", "Bildiri belgeleri"],
  ["diger", "Diğer akademik belgeler"],
] as const;
export type BelgeTuru = (typeof BELGE_TURLERI)[number][0];

/** ÜAK'ın temel alan adları (öneri; kriter seti hangi adı taşıyorsa eşleşme o adla). */
export const TEMEL_ALANLAR = [
  "Eğitim Bilimleri",
  "Fen Bilimleri ve Matematik",
  "Filoloji",
  "Güzel Sanatlar",
  "Hukuk",
  "İlahiyat",
  "Mimarlık, Planlama ve Tasarım",
  "Mühendislik",
  "Sağlık Bilimleri",
  "Sosyal, Beşerî ve İdari Bilimler",
  "Spor Bilimleri",
  "Ziraat, Orman ve Su Ürünleri",
] as const;

export const UNVANLAR = ["Araştırma Görevlisi Dr.", "Öğretim Görevlisi Dr.", "Dr. Öğretim Üyesi", "Uzman Dr.", "Diğer"] as const;
export const DOKTORA_TURLERI = ["Doktora", "Tıpta uzmanlık", "Diş hek. / eczacılık / veteriner uzmanlığı", "Sanatta yeterlik"] as const;

export type AdayYayini = {
  baslik: string;
  tur: YayinTuru;
  indeks: Indeks;
  /** SCIE/SSCI çeyrek dilimi; bilinmiyorsa boş. */
  q: "" | "1" | "2" | "3" | "4";
  durum: YayinDurumu;
  yazar_sayisi: number;
  sira: number;
  /** Sorumlu yazar ya da danışman olarak başlıca yazar sayılır. */
  sorumlu: boolean;
  tezden: boolean;
  /** YYYY-MM-DD; bilinmiyorsa boş. */
  tarih: string;
  /*
    15.12.2026 (Doçentlik Hesaplayıcı uçtan uca): ÜAK tablolarının "aynı
    kitaptan tek bölüm", "ders kitabı puanlanmaz", "aynı toplantıdan tek
    çalışma", "YÖKSİS'e kayıtlı editör" ve "düzenleme komitesinde
    akademisyen temsilci" kuralları için. Eskiden beyanda yoktu ve bu
    kurallar "puan motoru hesaplamıyor" diye bütün sonucu incelemeye
    düşürüyordu. İsteğe bağlı (?): bu tarihten önce teslim edilmiş
    beyanlarda alan YOK; motor o durumda kuralı uygulayamadığını yazar
    (Kısmi ön hesaplama), yanlış bir varsayımla puanlamaz.
  */
  /** Kitap bölümü: bölümün yer aldığı kitabın adı (ISBN de olur). */
  kitap?: string;
  /** Kitap: ders kitabı mı (özgün bilimsel kitap değil). */
  ders_kitabi?: boolean;
  /** Bildiri: sunulduğu bilimsel toplantının adı. */
  toplanti?: string;
  /** Kitap bölümü: kitabın editörü YÖKSİS'e kayıtlı öğretim üyesi. */
  editor_yoksis?: boolean;
  /** Bildiri: toplantının düzenleme komitesinde resmî görevli akademisyen temsilci var. */
  komite_temsilci?: boolean;
};

/** Patent ve faydalı model satırı: puan buluşçu sayısına bölünebilir (ÜAK "Patentlerde puan kişi sayısına bölünür"). */
export const PATENT_TURLERI = [
  ["patent_uluslararasi", "Tescilli uluslararası patent"],
  ["patent_ulusal", "Tescilli ulusal patent"],
  ["faydali_model", "Tescilli faydalı model"],
  ["patent_basvuru", "Kişisel patent başvurusu"],
] as const;
export type PatentTuru = (typeof PATENT_TURLERI)[number][0];
export type AdayPatenti = { tur: PatentTuru; kisi: number };

/** Başvuru türü: yabancı uyruklu ya da yurt dışı doçentlik denkliği başvurusu (ÜAK tablolarındaki istisnalar). */
export const ADAY_TURLERI = [
  ["", "T.C. uyruklu, Türkiye'de doçentlik başvurusu"],
  ["yabanci", "Yabancı uyruklu aday"],
  ["denklik", "Yurt dışı doçentlik denkliği başvurusu"],
] as const;
export type AdayTuru = (typeof ADAY_TURLERI)[number][0];

export const FAALIYET_ALANLARI = [
  ["proje_yurutucu", "Tamamlanmış TÜBİTAK/AB vb. proje – yürütücü"],
  ["proje_arastirmaci", "Tamamlanmış TÜBİTAK/AB vb. proje – araştırmacı"],
  ["proje_danisman", "Tamamlanmış TÜBİTAK/AB vb. proje – danışman"],
  ["proje_uluslararasi", "Tamamlanmış uluslararası destekli proje"],
  ["proje_arge", "Tamamlanmış kamu/özel Ar-Ge / Ür-Ge projesi"],
  ["bap_yurutucu", "Tamamlanmış BAP projesi – yürütücü"],
  // 15.12.2026: asıl ve ikinci/eş danışman ayrı; ÜAK ikinci danışmana puanın yarısını veriyor.
  ["doktora_tez", "Tamamlanmış doktora tez danışmanlığı (asıl danışman)"],
  ["doktora_tez_es", "Tamamlanmış doktora tez danışmanlığı (ikinci / eş danışman)"],
  ["yl_tez", "Tamamlanmış yüksek lisans tez danışmanlığı (asıl danışman)"],
  ["yl_tez_es", "Tamamlanmış yüksek lisans tez danışmanlığı (ikinci / eş danışman)"],
  // Eskiden "(yıl)" yazıyordu; ÜAK tablosu editörlüğü görev başına puanlıyor.
  ["editor_indeksli_yil", "SCIE/SSCI/AHCI/ESCI/Scopus dergide editörlük"],
  ["editor_kitap", "BKCI/Scopus kitapta editörlük"],
  ["editor_trd_yil", "TR Dizin dergide editörlük"],
  ["patent_uluslararasi", "Tescilli uluslararası patent"],
  ["patent_ulusal", "Tescilli ulusal patent"],
  ["faydali_model", "Tescilli faydalı model"],
  ["patent_basvuru", "Kişisel patent başvurusu"],
  ["odul", "YÖK / TÜBİTAK / TÜBA bilim ödülü"],
] as const;
export type FaaliyetAlani = (typeof FAALIYET_ALANLARI)[number][0];

export type AdayBeyani = {
  kisisel: {
    ad: string; unvan: string; eposta: string; telefon: string;
    kurum: string; fakulte: string; bolum: string; orcid: string; profil_url: string;
    lisans: string; lisans_yil: string; yl: string; yl_yil: string;
    doktora_turu: string; doktora_kurum: string; doktora_tarihi: string; tez_basligi: string;
  };
  basvuru: {
    temel_alan: string; bilim_alani: string; donem: string;
    onceki: "" | "h" | "e"; onceki_donem: string; onceki_sonuc: string; aciklama: string;
    /** 15.12.2026; eski beyanda yok (T.C. uyruklu sayılır: istisna uygulanmaz). */
    aday_turu?: AdayTuru;
  };
  yayinlar: AdayYayini[];
  /**
    Doktora SONRASI eserlere yapılan atıf sayıları. `teyit` (15.12.2026):
    aday sayıların kendi eserlerine yaptığı atıfları içermediğini ve aynı
    yayındaki birden çok atıfı bir saydığını onayladı. Eski beyanda yok.
  */
  atif: { wos: number; scopus: number; bkci: number; trd: number; diger: number; teyit?: boolean };
  /**
    Doktora sonrası ders verilen yarıyıl (Güz/Bahar) sayısı; 15.12.2026'dan
    beri yıllık programda ders verilen farklı yıl ve doktora sonrası
    kadrolu öğretim elemanı olarak geçen tam yıl da. Eski beyanda yok.
  */
  ders: { yariyil: number; yillik_yil?: number; kadro_yil?: number };
  faaliyet: Record<FaaliyetAlani, number> & { h5: boolean; yurtdisi: boolean };
  /** Patent / faydalı model satırları (15.12.2026); eski beyanda yok, yalnızca faaliyet sayısı vardı. */
  patentler?: AdayPatenti[];
  dil: { tur: "" | DilSinavi; puan: number; tarih: string };
  notlar: string;
  beyan: boolean;
};

type FormOkur = { get(ad: string): FormDataEntryValue | null; keys(): IterableIterator<string> | Iterable<string> };

const metin = (fd: FormOkur, ad: string, sinir = 300): string => {
  const v = fd.get(ad);
  return typeof v === "string" ? v.trim().slice(0, sinir) : "";
};
/** Negatif ya da sayı olmayan değer 0; üst sınır makul bir beyan sınırı (yazım hatası 10.000 atıf olmasın). */
const sayi = (fd: FormOkur, ad: string, ust = 500): number => {
  const ham = metin(fd, ad, 12).replace(",", ".");
  const n = Number(ham);
  if (!ham || !Number.isFinite(n) || n < 0) return 0;
  return Math.min(ust, Math.floor(n));
};
const ondalik = (fd: FormOkur, ad: string, ust = 1000): number => {
  const ham = metin(fd, ad, 12).replace(",", ".");
  const n = Number(ham);
  if (!ham || !Number.isFinite(n) || n < 0) return 0;
  return Math.min(ust, Math.round(n * 100) / 100);
};
const isaret = (fd: FormOkur, ad: string) => fd.get(ad) === "on" || fd.get(ad) === "1" || fd.get(ad) === "true";
const tarih = (fd: FormOkur, ad: string) => { const t = metin(fd, ad, 10); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : ""; };
function secim<T extends string>(fd: FormOkur, ad: string, liste: readonly (readonly [T, string])[], varsayilan: T): T {
  const v = metin(fd, ad, 20);
  return (liste.find(([k]) => k === v)?.[0] ?? varsayilan) as T;
}

export const YAYIN_SINIRI = 80;

/*
  Yayın satırları `yayin_<n>_<alan>` adlarıyla gelir; sıra numarası
  istemcide silinen satırlar yüzünden boşluklu olabilir, o yüzden adlar
  taranır. Başlığı boş satır yok sayılır (yeni eklenip doldurulmamış).
*/
function yayinlariOku(fd: FormOkur): AdayYayini[] {
  const numaralar = new Set<number>();
  for (const ad of fd.keys()) {
    const m = /^yayin_(\d{1,3})_baslik$/.exec(ad);
    if (m) numaralar.add(Number(m[1]));
  }
  return [...numaralar].sort((a, b) => a - b).flatMap((n): AdayYayini[] => {
    const p = `yayin_${n}_`;
    const baslik = metin(fd, `${p}baslik`, 400);
    if (!baslik) return [];
    const q = metin(fd, `${p}q`, 1);
    const yazar = Math.max(1, sayi(fd, `${p}yazar_sayisi`, 200) || 1);
    return [{
      baslik,
      tur: secim(fd, `${p}tur`, YAYIN_TURLERI, "mak"),
      indeks: secim(fd, `${p}indeks`, INDEKSLER, "yok"),
      q: (["1", "2", "3", "4"].includes(q) ? q : "") as AdayYayini["q"],
      durum: secim(fd, `${p}durum`, YAYIN_DURUMLARI, "yay"),
      yazar_sayisi: yazar,
      sira: Math.min(yazar, Math.max(1, sayi(fd, `${p}sira`, 200) || 1)),
      sorumlu: isaret(fd, `${p}sorumlu`),
      tezden: isaret(fd, `${p}tezden`),
      tarih: tarih(fd, `${p}tarih`),
      kitap: metin(fd, `${p}kitap`, 300),
      ders_kitabi: isaret(fd, `${p}ders_kitabi`),
      toplanti: metin(fd, `${p}toplanti`, 300),
      editor_yoksis: isaret(fd, `${p}editor_yoksis`),
      komite_temsilci: isaret(fd, `${p}komite_temsilci`),
    }];
  }).slice(0, YAYIN_SINIRI);
}

export const PATENT_SINIRI = 40;

/* Patent satırları `patent_<n>_tur` / `patent_<n>_kisi`; yayın satırları gibi numara boşluklu olabilir. */
function patentleriOku(fd: FormOkur): AdayPatenti[] {
  const numaralar = new Set<number>();
  for (const ad of fd.keys()) {
    const m = /^patent_(\d{1,3})_tur$/.exec(ad);
    if (m) numaralar.add(Number(m[1]));
  }
  return [...numaralar].sort((a, b) => a - b).flatMap((n): AdayPatenti[] => {
    const tur = PATENT_TURLERI.find(([k]) => k === metin(fd, `patent_${n}_tur`, 30))?.[0];
    if (!tur) return [];
    return [{ tur, kisi: Math.max(1, sayi(fd, `patent_${n}_kisi`, 100) || 1) }];
  }).slice(0, PATENT_SINIRI);
}

export function adayBeyaniniOku(fd: FormOkur): AdayBeyani {
  const faaliyet = Object.fromEntries(FAALIYET_ALANLARI.map(([k]) => [k, sayi(fd, `faaliyet_${k}`, 100)])) as Record<FaaliyetAlani, number>;
  /*
    Patent sayısı satırlardan (15.12.2026): her patentin buluşçu sayısı
    ayrı, puan ona bölünüyor. Eskiden dört ayrı "kaç patent" kutusu vardı;
    satırlar geldiyse kutular yok sayılır (ikisi birden sayılmasın).
  */
  const patentler = patentleriOku(fd);
  if (patentler.length || fd.get("patent_satirlari") === "1") for (const [k] of PATENT_TURLERI) faaliyet[k] = patentler.filter((p) => p.tur === k).length;
  const adayTuru = ADAY_TURLERI.find(([k]) => k && k === metin(fd, "aday_turu", 10))?.[0] ?? "";
  const onceki = metin(fd, "onceki", 1);
  return {
    kisisel: {
      ad: metin(fd, "ad", 120), unvan: metin(fd, "unvan", 80), eposta: metin(fd, "eposta", 200), telefon: metin(fd, "telefon", 40),
      kurum: metin(fd, "kurum", 200), fakulte: metin(fd, "fakulte", 200), bolum: metin(fd, "bolum", 200),
      orcid: metin(fd, "orcid", 40), profil_url: metin(fd, "profil_url", 300),
      lisans: metin(fd, "lisans", 200), lisans_yil: metin(fd, "lisans_yil", 4),
      yl: metin(fd, "yl", 200), yl_yil: metin(fd, "yl_yil", 4),
      doktora_turu: metin(fd, "doktora_turu", 80), doktora_kurum: metin(fd, "doktora_kurum", 200),
      doktora_tarihi: tarih(fd, "doktora_tarihi"), tez_basligi: metin(fd, "tez_basligi", 400),
    },
    basvuru: {
      temel_alan: metin(fd, "temel_alan", 120), bilim_alani: metin(fd, "bilim_alani", 200),
      donem: /^\d{4}-(03|10)$/.test(metin(fd, "donem", 7)) ? metin(fd, "donem", 7) : "",
      onceki: onceki === "e" || onceki === "h" ? onceki : "",
      onceki_donem: metin(fd, "onceki_donem", 40), onceki_sonuc: metin(fd, "onceki_sonuc", 120), aciklama: metin(fd, "onceki_aciklama", 1000),
      aday_turu: adayTuru,
    },
    yayinlar: yayinlariOku(fd),
    atif: { wos: sayi(fd, "atif_wos", 5000), scopus: sayi(fd, "atif_scopus", 5000), bkci: sayi(fd, "atif_bkci", 5000), trd: sayi(fd, "atif_trd", 5000), diger: sayi(fd, "atif_diger", 5000), teyit: isaret(fd, "atif_teyit") },
    ders: { yariyil: sayi(fd, "ders_yariyil", 60), yillik_yil: sayi(fd, "ders_yillik_yil", 30), kadro_yil: sayi(fd, "ders_kadro_yil", 50) },
    faaliyet: { ...faaliyet, h5: isaret(fd, "faaliyet_h5"), yurtdisi: isaret(fd, "faaliyet_yurtdisi") },
    patentler,
    dil: { tur: (DIL_SINAVLARI.find(([k]) => k === metin(fd, "dil_tur", 10))?.[0] ?? "") as AdayBeyani["dil"]["tur"], puan: ondalik(fd, "dil_puan", 200), tarih: tarih(fd, "dil_tarih") },
    notlar: metin(fd, "notlar", 2000),
    beyan: isaret(fd, "beyan"),
  };
}

/** Teslim için eksik zorunlu alanlar; boşsa teslim edilebilir. Taslak her zaman kaydedilir. */
export function teslimEksikleri(b: AdayBeyani): string[] {
  const eksik: string[] = [];
  if (b.kisisel.ad.length < 2) eksik.push("Adınızı ve soyadınızı yazın.");
  if (!b.basvuru.temel_alan) eksik.push("Başvurmayı planladığınız temel alanı seçin.");
  if (!b.basvuru.donem) eksik.push("Hedeflediğiniz başvuru dönemini seçin.");
  /* 15.12.2026: ÜAK atıfta kendine atfı ve aynı yayındaki ikinci atfı saymıyor; sayının buna göre verildiği teyit edilmeden atıf puanlanamaz. */
  if (b.atif.wos + b.atif.scopus + b.atif.bkci + b.atif.trd + b.atif.diger > 0 && !b.atif.teyit) eksik.push("Atıf sayılarının kendi eserlerinize yaptığınız atıfları içermediğini ve aynı yayındaki birden çok atıfı bir saydığınızı onaylayın.");
  /* 15.12.2026: kitap bölümünün kitabı ve bildirinin toplantısı; ÜAK aynı kitaptan / toplantıdan tek çalışma puanlıyor. */
  b.yayinlar.forEach((y, i) => {
    if (y.tur === "bol" && !y.kitap) eksik.push(`Yayın ${i + 1}: bölümün yer aldığı kitabın adını yazın.`);
    if (y.tur === "ans" && !y.kitap) eksik.push(`Yayın ${i + 1}: maddenin yer aldığı ansiklopedinin adını yazın.`);
    if ((y.tur === "bil" || y.tur === "bilo") && !y.toplanti) eksik.push(`Yayın ${i + 1}: bildirinin sunulduğu toplantının adını yazın.`);
  });
  if (!b.beyan) eksik.push("Bilgilerin doğruluğuna ilişkin beyanı onaylayın.");
  return eksik;
}

/** "2027-03" → "Mart 2027". */
export function donemAdi(donem: string | null | undefined): string {
  const m = /^(\d{4})-(03|10)$/.exec(donem ?? "");
  if (!m) return "—";
  return `${m[2] === "03" ? "Mart" : "Ekim"} ${m[1]}`;
}

/*
  Başvuru dönemleri Mart ve Ekim. Bugünden sonraki ilk `adet` dönem;
  bugün dönemin ayındaysa o dönem de listede (başvuru o ay içinde).
  Gün anahtarı Türkiye gününden verilir (todayInIstanbul).
*/
export function donemSecenekleri(bugun: string, adet = 4): string[] {
  const [yil, ay] = bugun.split("-").map(Number) as [number, number];
  const liste: string[] = [];
  for (let y = yil; liste.length < adet; y++) {
    for (const a of [3, 10]) {
      if (y === yil && a < ay) continue;
      liste.push(`${y}-${String(a).padStart(2, "0")}`);
      if (liste.length >= adet) break;
    }
  }
  return liste;
}

/*
  Kriter seti dönemleri (14.12.2026): başvuru bağlantısı yalnızca gelecek
  dönemleri sunar, ama başvurusu yapılmış ve değerlendirmesi süren önceki
  dönem (ör. Aralık'ta Ekim dönemi) için de kriter seti gerekir; tablonun
  ait olduğu dönem de çoğu zaman geçmiş bir dönemdir. Önceki iki dönem
  listenin başına eklenir.
*/
export function kriterDonemSecenekleri(bugun: string, adet = 4): string[] {
  const [yil, ay] = bugun.split("-").map(Number) as [number, number];
  const onceki: string[] = [];
  let y = yil; let a = ay >= 10 ? 10 : ay >= 3 ? 3 : 0;
  if (a === 0) { y -= 1; a = 10; }
  while (onceki.length < 2) {
    onceki.unshift(`${y}-${String(a).padStart(2, "0")}`);
    if (a === 10) a = 3; else { a = 10; y -= 1; }
  }
  return [...onceki, ...donemSecenekleri(bugun, adet).filter((d) => !onceki.includes(d))];
}

/** "2018-03-15" → "15.03.2018". Beyan ve döküm ekranlarında ISO gün yazılmasın; tanınmayan değer olduğu gibi döner. */
export function gunYazisi(gun: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(gun ?? "");
  return m ? `${m[3]}.${m[2]}.${m[1]}` : (gun ?? "");
}
