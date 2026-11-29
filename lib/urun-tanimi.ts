import { genelHttpsAdresMi } from "@/lib/genel-adres";

/*
  PANELDEN GİRİLEN ÜRÜN TANIMININ DOĞRULAMASI — SAF VE VERİTABANI
  KISITLARININ İKİZİ (29.11.2026).

  Her kural `platform_urunleri` üzerindeki bir `check` kısıtının
  karşılığı (20261129195631_panelden_urun_tanimi.sql). İkisi de
  gerekiyor ve ikisinin de olması bilerek:

    - KISIT SON SÖZ. Sunucu işlemi atlanabilir, kısıt atlanamaz; ürün
      kodu lisans, abonelik, ödeme isteği, proforma ve WhatsApp
      satırlarında geçiyor ve bozuk bir kod hiçbir panelde görünmeyen
      bir kayıt demek.
    - BURADAKİ DOĞRULAMA SEBEBİ YAZAR. Kısıttan dönen mesaj
      ("violates check constraint platform_urunleri_rozet_check")
      kurucuya hiçbir şey anlatmıyor.

  İkisinin AYRIŞMASINI birim testi yakalıyor: tests/unit/urun-tanimi.test.ts
  kısıtların düzenli ifadelerini migration'dan okuyup aynı girdilerle
  karşılaştırıyor. Kuralı bir yerde gevşetip ötekinde bırakmak, formun
  kabul ettiği bir değerin veritabanında düşmesi demek — tam olarak
  30.10.2026'da proformada yaşanan şey.

  Saf: Next'e ve Supabase'e dokunmuyor.
*/

/** Ürün kodu: adreste, form alanında ve yabancı anahtarlarda geçiyor. */
export const URUN_KODU_DESENI = /^[a-z][a-z0-9_]{1,30}$/;
/** İki harf/rakam, büyük harf: listedeki simge (lib/products.ts, urunSimgesi). */
export const URUN_ROZETI_DESENI = /^[A-Z0-9]{2}$/;
/** Ortam değişkeni adı; `NEXT_PUBLIC_` öneki yasak (AGENTS.md: sırlar). */
export const ORTAM_DEGISKENI_DESENI = /^[A-Z][A-Z0-9_]{2,60}$/;

export const URUN_ADI_EN_COK = 60;
export const URUN_ACIKLAMASI_EN_COK = 200;

export type UrunTanimGirdisi = {
  kod: string;
  ad: string;
  rozet: string;
  aciklama: string;
  adres: string | null;
  kopru_adresi: string | null;
  kopru_sir_degiskeni: string | null;
  sira: number;
};

/*
  ADRES NORMALLEŞTİRME. Veritabanı kısıtı makine adını KÜÇÜK HARF
  bekliyor; kurucu "https://Cal.Arvo-OS.com" yazarsa kısıt bunu
  reddeder ve sebebi anlaşılmaz olurdu. `URL` makine adını kendisi
  küçültüyor, yol kısmını olduğu gibi bırakıyor.
*/
function adresiNormallestir(ham: string, alan: string): string {
  if (!genelHttpsAdresMi(ham)) {
    throw new Error(`${alan} https ile başlayan genel bir adres olmalı (IP, localhost ve iç alan adları kabul edilmiyor).`);
  }
  const adres = new URL(ham.trim());
  /* Kök adresin sonundaki "/" bırakılıyor: URL'in kendi yazımı ve
     kısıt onu kabul ediyor. Sorgu ve çıpa atılıyor — yoklama adresinde
     ikisinin de işi yok ve kısıt boşluksuz bir yol bekliyor. */
  return `${adres.origin}${adres.pathname}`;
}

const metin = (formData: FormData, ad: string) => String(formData.get(ad) ?? "").trim();

/**
 * Form alanlarını okuyup doğrular; ilk geçersiz alanda Türkçe hata
 * fırlatır. Dönen nesne doğrudan `platform_urunleri`ne yazılabilir.
 *
 * `acik` BİLEREK YOK: ürünün listede görünüp görünmediğini tablodaki
 * anahtar yönetiyor (urunuAcKapat), form değil. Formda olsaydı, alanı
 * taşımayan bir düzenleme isteği kapalı bir ürünü sessizce yeniden
 * AÇARDI — düzenlemenin niyeti o değil.
 */
export function urunTaniminiOku(formData: FormData): UrunTanimGirdisi {
  const kod = metin(formData, "kod").toLowerCase();
  if (!URUN_KODU_DESENI.test(kod)) {
    throw new Error("Ürün kodu küçük harfle başlamalı; yalnızca küçük harf, rakam ve alt çizgi, 2-31 karakter (örn. arvodesk).");
  }

  const ad = metin(formData, "ad");
  if (!ad || ad.length > URUN_ADI_EN_COK) {
    throw new Error(`Ürün adı 1-${URUN_ADI_EN_COK} karakter olmalı.`);
  }

  /* Rozet büyük harfe çevriliyor: kurucunun "lb" yazması bir hata
     değil, kısıtın beklediği biçim büyük harf. */
  const rozet = metin(formData, "rozet").toUpperCase();
  if (!URUN_ROZETI_DESENI.test(rozet)) {
    throw new Error("Rozet iki karakter olmalı (büyük harf ya da rakam, örn. DK). Ürün adlarının hepsi \"Arvo\" ile başladığı için simge baş harften türetilemiyor.");
  }

  const aciklama = metin(formData, "aciklama");
  if (aciklama.length > URUN_ACIKLAMASI_EN_COK) {
    throw new Error(`Açıklama en çok ${URUN_ACIKLAMASI_EN_COK} karakter olabilir.`);
  }

  const adresHam = metin(formData, "adres");
  const adres = adresHam ? adresiNormallestir(adresHam, "Ürün adresi") : null;

  const kopruHam = metin(formData, "kopru_adresi");
  const kopru_adresi = kopruHam ? adresiNormallestir(kopruHam, "Köprü adresi") : null;

  const degiskenHam = metin(formData, "kopru_sir_degiskeni").toUpperCase();
  if (degiskenHam && !ORTAM_DEGISKENI_DESENI.test(degiskenHam)) {
    throw new Error("Köprü anahtarının değişken adı büyük harf, rakam ve alt çizgiden oluşmalı (örn. ARVODESK_BRIDGE_SECRET).");
  }
  if (degiskenHam.startsWith("NEXT_PUBLIC_")) {
    throw new Error("NEXT_PUBLIC_ ile başlayan değişken tarayıcıya gönderilir; köprü anahtarı sır olmaktan çıkar.");
  }
  /* Anahtar adresi OLMAYAN üründe anlamsız: kurucu adresi girmeyi
     unutmuş olabilir, sessizce kaydetmek "köprü kurdum" yanılgısı
     verirdi. */
  if (degiskenHam && !kopru_adresi) {
    throw new Error("Köprü anahtarı için köprü adresi de gerekiyor.");
  }

  const siraHam = metin(formData, "sira");
  const sira = siraHam ? Number(siraHam) : 100;
  if (!Number.isInteger(sira) || sira < 0 || sira > 9999) {
    throw new Error("Sıra 0-9999 arası bir tam sayı olmalı.");
  }

  return {
    kod,
    ad,
    rozet,
    aciklama,
    adres,
    kopru_adresi,
    kopru_sir_degiskeni: degiskenHam || null,
    sira,
  };
}

/*
  ÜRÜN KODUNU TAŞIYAN TABLOLAR (silme engeli).

  Hepsinin `product` sütununda `platform_urunleri(kod)`'a yabancı
  anahtar var (20261129195631). Liste ORADAKİ yabancı anahtarlarla
  birebir olmalı: yeni bir tabloya ürün kodu eklenirse buraya da bir
  satır gelir, yoksa silme engeli o tabloyu görmez ve kurucu yabancı
  anahtarın çıplak hatasıyla karşılaşır (AGENTS.md: silme engeli
  kaskat yüzeyi kadar geniş olmalı). Birim testi ikisini karşılaştırıyor.
*/
export const URUN_BAGIMLILIKLARI = [
  { tablo: "organization_product_licenses", ad: "kurum lisansı" },
  { tablo: "organization_payment_requests", ad: "ödeme isteği" },
  { tablo: "platform_proformalari", ad: "proforma" },
  { tablo: "billing_subscriptions", ad: "faturalama aboneliği" },
  { tablo: "billing_invoices", ad: "faturalama kaydı" },
  { tablo: "payment_links", ad: "ödeme bağlantısı" },
  { tablo: "whatsapp_messages", ad: "WhatsApp mesajı" },
] as const;
