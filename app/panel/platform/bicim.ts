import type { StgTone } from "../settings/settings-ui";
import { PAKET_ADLARI } from "@/lib/paket-adlari";

/*
  Platform ekranlarının ortak biçimleyicileri.

  Aynı para, tarih ve depolama biçimi sekiz sayfada ayrı ayrı yazılıydı;
  biri düzeltilince diğerleri sapıyordu — depolama kiracı dosyasında GB
  yazarken lisans sayfasında hâlâ "512000 MB" idi.
*/

import { paraBirimiCoz, paraYaz, tutar } from "@/lib/para";

const sayiBicimi = new Intl.NumberFormat("tr-TR");

/**
 * Tutarlar kuruş cinsinden tamsayı (AGENTS.md "Değişmezler").
 *
 * SATIŞ BİRİMLERİNDE YAZIM `lib/para`'DAN (28.11.2026). `Intl` ile
 * `style: "currency"` USD'yi "$29,80" diye yazıyordu: dolar işareti
 * önde, ondalık Türkçe. Konsolun geri kalanı (finans şeritleri,
 * tahsilat toplamları, fiyat çalışma alanı) "29,80 USD" yazıyor ve
 * aynı ekranda iki yazım bir arada duruyordu. Tanınmayan bir birim
 * gelirse eski yol sürüyor — uydurma bir biçim yazmaktansa Intl'in
 * cevabı daha doğru.
 */
export const para = (kurus: number, birim = "TRY") => {
  const satis = paraBirimiCoz(birim);
  return satis
    ? paraYaz(tutar(kurus, satis))
    : new Intl.NumberFormat("tr-TR", { style: "currency", currency: birim || "TRY" }).format(kurus / 100);
};

export const sayi = (deger: number) => sayiBicimi.format(deger);

export const tarih = (deger: string | null) =>
  deger ? new Date(deger).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" }) : "—";

export const tarihSaat = (deger: string | null) =>
  deger
    ? new Date(deger).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short" })
    : "—";

/** <input type="date"> için ISO gün. */
export const tarihDegeri = (deger: string | null) => (deger ? deger.slice(0, 10) : "");

/**
 * Depolamayı okunur birimde yazar. "512000 MB" kimsenin kafasında bir
 * büyüklüğe karşılık gelmiyordu; 500 GB geliyor.
 */
export function depolama(mb: number): string {
  if (mb >= 1024) {
    return `${new Intl.NumberFormat("tr-TR", { maximumFractionDigits: mb >= 10240 ? 0 : 1 }).format(mb / 1024)} GB`;
  }
  return `${sayiBicimi.format(mb)} MB`;
}

/** Kullanım yüzdesi. Limit yoksa (0) oran da yok. */
export const yuzde = (kullanilan: number, limit: number) =>
  limit > 0 ? Math.min(100, Math.round((kullanilan / limit) * 100)) : 0;

/**
 * Kullanım oranının tonu. Eşikler tek yerde: liste rozetiyle sayfa
 * içindeki ölçer aynı anda sarıya dönmeli, yoksa kurucu hangisine
 * inanacağını bilemez.
 */
export const kullanimTonu = (oran: number): StgTone =>
  oran >= 100 ? "danger" : oran >= 85 ? "warning" : "success";

/** Lisans ve abonelik durumlarının tonu (etiketler lib/products.ts'te). */
/*
  HAVALE BİLDİRİMİNİN DURUMU — TEK KAYNAK (15.10.2026).

  Harita iki kez yazılıydı ve biri EKSİKTİ: müşteri detayının Ödemeler
  penceresi dört durumu da tanıyordu, Ödeme Onayları ekranı üçünü
  (pending/approved/rejected). Sütunun kısıtı dördüncüye de izin veriyor
  ('canceled') ve o ekran onu `?? payment.status` ile ham İngilizce
  yazardı — bugün o değeri yazan bir kod yok ama kısıt varsa bir gün
  olur ve o gün kimse bu satırı hatırlamaz.
*/
export const ODEME_DURUMU: Record<string, { ad: string; ton: StgTone }> = {
  pending: { ad: "Onay bekliyor", ton: "warning" },
  approved: { ad: "Onaylandı", ton: "success" },
  rejected: { ad: "Reddedildi", ton: "danger" },
  canceled: { ad: "İptal", ton: "neutral" },
};

export const LISANS_TONU: Record<string, StgTone> = {
  trialing: "info", active: "success", past_due: "warning",
  suspended: "danger", canceled: "danger", inactive: "neutral",
};

/** Paket kodları ekranda görünmemeli. */
export const PAKET_ADI: Record<string, string> = PAKET_ADLARI;

/** Kurulum durumları. Liste tablosu ve kiracı dosyası aynı adı yazmalı. */
export const KURULUM_ADI: Record<string, string> = {
  creating: "Oluşturuluyor",
  inviting_owner: "Davet gönderiliyor",
  waiting_owner: "Sahip bekleniyor",
  active: "Kullanımda",
  suspended: "Askıda",
  archived: "Arşivlendi",
  failed: "Kurulum hatası",
};
/*
  KURULUM KAYDININ İŞLEMİ (15.10.2026).

  Konsolun ana sayfası bu kodları `actionLabels` adlı iki girişlik yerel
  bir haritadan geçiriyordu; Sistem Ayarları'ndaki işlem kaydı ise hiç
  geçirmiyor, kodu olduğu gibi basıyordu. Sonuç: kurucu ekranda
  "owner_accepted · Kullanımda" görüyordu — ötekiler Türkçeyken.

  Üç değer var ve üçü AYRI yerden yazılıyor; haritayı eksik bırakmamak
  için kaynakları burada yazılı:
   - provision_organization → kenar fonksiyonu
     (supabase/functions/provision-organization)
   - owner_access_link      → konsolun sunucu işlemi
     (app/panel/platform/actions.ts)
   - owner_accepted         → veritabanı tetikleyicisi
     (migration 20260802170500)

  Yeni bir işlem eklenirse buraya da eklenir; birim testi üçünü
  sabitliyor.
*/
export const KURULUM_ISLEMI: Record<string, string> = {
  provision_organization: "Kurum kurulumu",
  owner_access_link: "Giriş bağlantısı",
  owner_accepted: "Davet kabulü",
};

export const KURULUM_TONU: Record<string, StgTone> = {
  creating: "info", inviting_owner: "info", waiting_owner: "warning",
  active: "success", suspended: "danger", archived: "neutral", failed: "danger",
};

/** Avatar baş harfleri; adı olmayan kurumda "?". */
export const basHarfleri = (deger: string) =>
  deger.split(/\s+/).filter(Boolean).slice(0, 2).map((parca) => parca[0]?.toLocaleUpperCase("tr-TR")).join("") || "?";

/*
  Geçen süre, Sistem Sağlığı'nın "en son koşma" sütunu için. İki günden
  sonra saat yerine gün: "63 sa önce" okunmuyor.
*/
export function gecenSure(dakika: number): string {
  if (dakika < 1) return "az önce";
  if (dakika < 60) return `${sayi(dakika)} dk önce`;
  if (dakika < 48 * 60) return `${sayi(Math.floor(dakika / 60))} sa önce`;
  return `${sayi(Math.floor(dakika / 1440))} gün önce`;
}
