/*
  USD PAKET KATALOĞU (13.12.2026, kurum sahibinin onayladığı tablo).
  ArvoOS, ArvoLab ve ArvoCal için ORTAK katalog: Standart / Plus / Pro,
  aylık ve yıllık. Para sent cinsinden tamsayı (depo değişmezi: para
  küçük birimde tamsayıdır; USD için küçük birim sent).

  Bu turda yalnızca GÖSTERİLİYOR (Abonelik ve Faturalama → Paket
  karşılaştırması). Satın alma yolu (ödeme isteği, kart) hâlâ yayımlanmış
  TL kataloğundan (lib/site/pricing + fiyat-kaynagi) hesaplıyor; Paddle
  pilotu (ArvoLab aylık + tek seferlik kredi) ayrı adımda bağlanacak.
  Mevcut TL abonelikleri bu tabloya OTOMATİK geçmez: lisans satırındaki
  ücret, dönem ve kullanıcı kotası neyse kurum onu öder (ör.
  AkademikMerkez'in ₺4.500'lük Özel kurum aboneliği).

  Yıllık bedel tabloda aylığın 10 katı (12 ay kullan, 10 ay öde) ama
  hesaplanmıyor, TABLODAN yazılıyor: onaylanan rakam neyse ekranda o
  durmalı; kural değişirse tablo değişir.

  Kodda ArvoCal'ın adı `randevu` (AGENTS.md: metinde ArvoCal, kodda randevu).
*/

export type UsdUrun = "arvoos" | "arvolab" | "randevu";
export type UsdPaket = "standart" | "plus" | "pro";
export type Donem = "aylik" | "yillik";

export const USD_URUNLER: readonly UsdUrun[] = ["arvoos", "arvolab", "randevu"];
export const USD_PAKETLER: readonly UsdPaket[] = ["standart", "plus", "pro"];
export const PAKET_ADI: Record<UsdPaket, string> = { standart: "Standart", plus: "Plus", pro: "Pro" };
export const URUN_ADI: Record<UsdUrun, string> = { arvoos: "ArvoOS", arvolab: "ArvoLab", randevu: "ArvoCal" };
export const DONEM_ADI: Record<Donem, string> = { aylik: "Aylık", yillik: "Yıllık" };

const usd = (dolar: number) => dolar * 100;

export type KatalogSatiri = {
  urun: UsdUrun;
  paket: UsdPaket;
  aylikSent: number;
  yillikSent: number;
  /** Pakete dahil kullanıcı (yalnızca ArvoOS). */
  dahilKullanici?: number;
  /** Paket kartındaki maddeler (mevcut site tanımlarından; aşağıdaki not). */
  ozellikler: readonly string[];
};

/*
  ÖZELLİKLER. ArvoOS'un kullanıcı sayıları ve Pro'daki özel alan adı
  onaylanan tablodan; ArvoLab'ın "sınırsız AI kredisi" Pro'da. Öteki
  maddeler sitenin bugünkü paket tanımlarından (app/(site)/_content/
  pricing.ts) sırayla eşlendi: Başlangıç/Tek salon/Araştırmacı → Standart,
  Kurumsal/Çok şube → Plus, Özel kurum/Zincir/Kurum → Pro. Eşleme kurum
  sahibinin son kontrolüne açık.
*/
// Standart kartında ve ek kalemler satırında AYNI cümle: iki yerde ayrı yazılırsa kart bir şey, satır başka şey söyler.
export const STANDART_EK_KULLANICI_METNI = "Ek kullanıcı için Plus’a geçin";
export const USD_KATALOG: readonly KatalogSatiri[] = [
  { urun: "arvoos", paket: "standart", aylikSent: usd(49), yillikSent: usd(490), dahilKullanici: 1, ozellikler: ["1 kullanıcı dahil", STANDART_EK_KULLANICI_METNI, "CRM ve satış hattı", "Teklif ve e-imzalı sözleşme", "Operasyon ve görev akışı", "Finans ve tahsilat takibi", "E-posta destek"] },
  { urun: "arvoos", paket: "plus", aylikSent: usd(99), yillikSent: usd(990), dahilKullanici: 3, ozellikler: ["3 kullanıcı dahil", "En fazla 5 ek kullanıcı", "Tüm modüller", "Müşteri takip portalı", "Rol × modül yetki matrisi", "Öncelikli destek"] },
  { urun: "arvoos", paket: "pro", aylikSent: usd(219), yillikSent: usd(2190), dahilKullanici: 15, ozellikler: ["15 kullanıcı dahil", "15 üzeri için ek kullanıcı", "Kuruma özel alan adı", "Kuruma özel iş akışları", "Markalı müşteri deneyimi", "Gelişmiş raporlama"] },

  { urun: "arvolab", paket: "standart", aylikSent: usd(24), yillikSent: usd(240), ozellikler: ["Literatür ve atıf yönetimi", "Akademik yazım", "Kılavuz kontrolü", "AI kredisi paket kotasıyla"] },
  { urun: "arvolab", paket: "plus", aylikSent: usd(49), yillikSent: usd(490), ozellikler: ["Standart'taki her şey", "Analiz merkezi (nicel ve nitel)", "Özgünlük ön kontrolü", "AI kredisi paket kotasıyla"] },
  { urun: "arvolab", paket: "pro", aylikSent: usd(99), yillikSent: usd(990), ozellikler: ["Plus'taki her şey", "Sınırsız AI kredisi", "Öncelikli destek"] },

  { urun: "randevu", paket: "standart", aylikSent: usd(12), yillikSent: usd(120), ozellikler: ["Tek şube", "5 personele kadar", "Çevrim içi randevu sayfası", "Randevu takvimi", "Müşteri kaydı ve geçmişi"] },
  { urun: "randevu", paket: "plus", aylikSent: usd(29), yillikSent: usd(290), ozellikler: ["3 şubeye kadar", "Sınırsız personel", "Şube bazlı takvim ve yetki", "Merkezî raporlar", "Öncelikli destek"] },
  { urun: "randevu", paket: "pro", aylikSent: usd(59), yillikSent: usd(590), ozellikler: ["Sınırsız şube", "Kuruma özel alan adı", "Kuruma özel iş akışları", "Kurulum ve ekip eğitimi"] },
];

/*
  ARVOOS EK KALEMLERİ. Ek kullanıcı $24/ay ya da $240/yıl. Sınır:
  Plus'ta en fazla 5 ek kullanıcı; Pro'da dahil 15'in üzeri için ek
  kullanıcı satırı (üst sınır yazılmadı → null = sınırsız). Standart'ta ek
  kullanıcı YOK, ek kullanıcı isteyen Plus'a geçer (13.12.2026, kurum
  sahibinin kararı). Eskiden bu karar açıktı ve ekran yalnızca "Standart'ta
  tanımlı değil" diyordu; kullanıcıya ne yapacağını söylemiyordu.
*/
export const EK_KULLANICI = { aylikSent: usd(24), yillikSent: usd(240) } as const;
export const EK_KULLANICI_SINIRI: Record<UsdPaket, number | null> = { standart: 0, plus: 5, pro: null };
/** Kendi kendine kurulum ücretsiz; destekli kurulum tek seferlik. */
export const KURULUM = { kendi: 0, destekli: usd(249) } as const;

/*
  ARVOLAB KREDİ PAKETLERİ: tek seferlik, abonelikten AYRI kalem. Fiyat
  kararı açık (null): ekranda "fiyat kararı bekleniyor" yazar, rakam
  uydurulmaz. Paddle pilotunun tek seferlik ürünü bunlardan biri olacak.
*/
export const ARVOLAB_KREDI_PAKETLERI: readonly { kredi: number; fiyatSent: number | null }[] = [
  { kredi: 100, fiyatSent: null },
  { kredi: 250, fiyatSent: null },
  { kredi: 500, fiyatSent: null },
  { kredi: 1000, fiyatSent: null },
];

export function katalogSatiri(urun: UsdUrun, paket: UsdPaket): KatalogSatiri {
  const satir = USD_KATALOG.find((s) => s.urun === urun && s.paket === paket);
  if (!satir) throw new Error(`Katalogda ${urun}/${paket} yok.`);
  return satir;
}

export const donemFiyati = (satir: KatalogSatiri, donem: Donem) => (donem === "aylik" ? satir.aylikSent : satir.yillikSent);

/** "$2.190" — Türkçe binlik ayırıcı, kuruşsuz; küsurat varsa iki hane. */
export function usdYaz(sent: number): string {
  const tam = sent % 100 === 0;
  return "$" + new Intl.NumberFormat("tr-TR", { minimumFractionDigits: tam ? 0 : 2, maximumFractionDigits: tam ? 0 : 2 }).format(sent / 100);
}

export type OzetSatiri = { tur: "paket" | "ek-kullanici" | "kurulum"; etiket: string; sent: number };

/*
  ÖDEME ÖZETİ: paket bedeli, ek kullanıcı ve kurulum AYRI satırlarda.
  Eskiden ekranda tek bir "aylık tutar" vardı ve ek koltuk ona gömülüydü;
  müşteri neyi ödediğini satır satır görmeli. Sınırı aşan ek kullanıcı
  sessizce kırpılmaz, hata verir: ekranda yanlış toplam göstermektense.
*/
export function odemeOzeti(girdi: { urun: UsdUrun; paket: UsdPaket; donem: Donem; ekKullanici?: number; kurulum?: "kendi" | "destekli" }): { satirlar: OzetSatiri[]; toplamSent: number } {
  const satir = katalogSatiri(girdi.urun, girdi.paket);
  const satirlar: OzetSatiri[] = [{ tur: "paket", etiket: `${URUN_ADI[girdi.urun]} ${PAKET_ADI[girdi.paket]} · ${DONEM_ADI[girdi.donem].toLocaleLowerCase("tr-TR")}`, sent: donemFiyati(satir, girdi.donem) }];
  const ek = girdi.ekKullanici ?? 0;
  if (!Number.isInteger(ek) || ek < 0) throw new Error("Ek kullanıcı sayısı geçersiz.");
  if (ek > 0) {
    if (girdi.urun !== "arvoos") throw new Error("Ek kullanıcı yalnızca ArvoOS'ta.");
    const sinir = EK_KULLANICI_SINIRI[girdi.paket];
    if (sinir === 0) throw new Error(`${PAKET_ADI[girdi.paket]} paketinde ek kullanıcı yok. ${STANDART_EK_KULLANICI_METNI}.`);
    if (sinir !== null && ek > sinir) throw new Error(`${PAKET_ADI[girdi.paket]} paketinde en fazla ${sinir} ek kullanıcı.`);
    const birim = girdi.donem === "aylik" ? EK_KULLANICI.aylikSent : EK_KULLANICI.yillikSent;
    satirlar.push({ tur: "ek-kullanici", etiket: `Ek kullanıcı × ${ek}`, sent: birim * ek });
  }
  if (girdi.kurulum === "destekli") {
    if (girdi.urun !== "arvoos") throw new Error("Destekli kurulum yalnızca ArvoOS'ta.");
    satirlar.push({ tur: "kurulum", etiket: "Destekli kurulum · tek seferlik", sent: KURULUM.destekli });
  }
  return { satirlar, toplamSent: satirlar.reduce((t, s) => t + s.sent, 0) };
}
