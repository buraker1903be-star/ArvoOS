/*
  PANELİN ARAYÜZ DİLİ (17.12.2026, Ayarlar → Tercihler → Dil).

  Kişi panelin dilini Türkçe ya da İngilizce seçer; seçim hesabında
  (hesap_tercihleri.dil) durur, her cihazda ve oturumda aynı uygulanır.
  Model yönetim girişindekiyle aynı (lib/konsol-giris/dil.ts): metin
  kullanıldığı yerde iki dilde yazılır, t({ tr, en }).

  KAPSAM (bu teslim): menüler (sol menü, telefonun alt çubuğu, bölüm
  menüsü, uygulamalar penceresi, üst konum, Ctrl+K — hepsi uygulama
  listesinden çizildiği için tek eşlemeyle), profil menüsü, ortak
  bileşenler (çekmece, onay penceresi, kopyala düğmesi, sütun menüsü) ve
  Ayarlar ekranlarının kabuğu ile Hesabım / Güvenlik / Tercihler /
  Analitik Kurulumu. Modüllerin sayfa içerikleri ve kurum ayarı
  formları Türkçe kalır (rapor).

  Menü adları veri olarak geliyor (os-apps, os-bolumler, ayarlar-gezinme):
  onlar için Türkçe adı anahtar alan bir eşleme var. Eşlemede olmayan ad
  Türkçe kalır; birim testi menülerdeki her adın eşlemede olduğunu
  denetler (tests/unit/panel-dil.test.ts).
*/
import { ceviriciKur, dilMi, type Cevirici, type Dil, type Metin } from "./konsol-giris/dil";

export { ceviriciKur, dilMi };
export type { Cevirici, Dil, Metin };

export const PANEL_DIL_ADLARI: Record<Dil, string> = { tr: "Türkçe", en: "English" };

/* Menü ve Ayarlar başlıkları (Türkçe → İngilizce). */
export const ETIKETLER_EN: Readonly<Record<string, string>> = {
  "Ana ekran": "Home",
  "Ana menü": "Main menu",
  "Ayarlar": "Settings",
  "Bildirimler": "Notifications",
  "Kullanım kılavuzu": "User guide",
  "Mesajlar": "Messages",
  "Posta": "Mail",
  "WhatsApp": "WhatsApp",
  "Doçentlik Puan Hesaplayıcısı": "Associate Professorship Calculator",
  "CRM": "CRM",
  "Operasyon": "Operations",
  "Finans": "Finance",
  "İnsan Kaynakları": "Human Resources",
  "Dokümanlar": "Documents",
  "Arşiv": "Archive",
  "Analitik": "Analytics",
  "Genel Bakış": "Overview",
  "Talepler": "Requests",
  "Teklifler": "Proposals",
  "Sözleşmeler": "Contracts",
  "İşler": "Jobs",
  "Pano": "Board",
  "Müşteriler": "Customers",
  "Tedarikçiler": "Suppliers",
  "Tahsilatlar": "Collections",
  "Giderler": "Expenses",
  "Raporlar": "Reports",
  "Personel": "Staff",
  "Hedefler": "Targets",
  "Ücret ve Hakediş": "Pay and Earnings",
  "Canlı": "Live",
  // Ayarlar başlıkları ve alt bölümleri (lib/ayarlar-gezinme.ts)
  "Hesabım": "My account",
  "Güvenlik": "Security",
  "Tercihler": "Preferences",
  "Panel düzeni": "Panel layout",
  "Profil ve parola": "Profile and password",
  "İki adımlı doğrulama ve oturumlar": "Two-step verification and sessions",
  "Tema, dil, bildirimler, tablo": "Theme, language, notifications, tables",
  "Kurum ve Marka": "Organisation and Brand",
  "Kurum bilgileri": "Organisation details",
  "Resmi bilgiler": "Legal details",
  "Kurumsal kimlik": "Brand identity",
  "Alan adı": "Domain",
  "Hizmet Kataloğu": "Service Catalogue",
  "Hizmet türleri": "Service types",
  "İş Akışları": "Workflows",
  "Adım şablonları": "Step templates",
  "Devir formu": "Handover form",
  "Belge Şablonları": "Document Templates",
  "Belge metinleri": "Document texts",
  "Teklif ve sözleşme tasarımcısı": "Proposal and contract designer",
  "Erişim ve Yetkiler": "Access and Permissions",
  "Rol ve modül yetkileri": "Role and module permissions",
  "Kişi yetkileri": "Personal permissions",
  "Entegrasyonlar": "Integrations",
  "Bağlantılar": "Connections",
  "Denetim": "Audit",
  "Denetim kayıtları": "Audit log",
  "Analitik Kurulumu": "Analytics Setup",
  "Siteler ve takip kodu": "Sites and tracking code",
  "Teklif ve sözleşme şablonları": "Proposal and contract templates",
  // Hesabım / Güvenlik / Tercihler içindeki tek tek ayarlar (arama sonuçları)
  "Profil bilgileri": "Profile details",
  "Parola değiştir": "Change password",
  "İki adımlı doğrulama (2FA)": "Two-step verification (2FA)",
  "Açık oturumlar": "Open sessions",
  "Kurtarma kodları": "Recovery codes",
  "Tema": "Theme",
  "Dil": "Language",
  "Tablo görünümü": "Table view",
  "Bildirim tercihleri": "Notification preferences",
  // Ayar başlıklarının açıklamaları (arama sonuçları ve özet)
  "Dikkat gerektiren ayarlar ve son değişiklikler": "Settings that need attention and recent changes",
  "Kurum bilgileri, resmi bilgiler, kurumsal kimlik ve alan adı": "Organisation details, legal details, brand identity and domain",
  "Hizmetler ve talep formundaki hizmet türleri": "Services and the service types on the request form",
  "Operasyon adım şablonları ve devir formu": "Operations step templates and handover form",
  "Teklif ve sözleşme tasarımcısı, belge metinleri": "Proposal and contract designer, document texts",
  "Rol ve kişi bazlı modül ve işlem yetkileri": "Role and person based module and action permissions",
  "Ödeme sağlayıcıları, WhatsApp ve ortak posta kutusu": "Payment providers, WhatsApp and shared mailbox",
  "Kurum ayarı ve yetki değişikliklerinin kaydı": "Log of organisation setting and permission changes",
  "Takip edilen siteler ve web sitesine eklenecek takip kodu": "Tracked sites and the tracking code for your website",
};

/** Menü/başlık adı seçilen dilde; eşlemede yoksa olduğu gibi. */
export function etiket(dil: Dil, tr: string): string {
  return dil === "en" ? ETIKETLER_EN[tr] ?? tr : tr;
}

/** Uygulama listesinin adlarını (ve bölümlerini) çevirir; erişim alanlarına dokunmaz. */
export function uygulamalariCevir<T extends { label: string; kisaEtiket?: string; bolumler?: { label: string }[] }>(dil: Dil, liste: readonly T[]): T[] {
  if (dil === "tr") return [...liste];
  return liste.map((u) => ({
    ...u,
    label: etiket(dil, u.label),
    ...(u.kisaEtiket ? { kisaEtiket: etiket(dil, u.kisaEtiket) } : {}),
    ...(u.bolumler ? { bolumler: u.bolumler.map((b) => ({ ...b, label: etiket(dil, b.label) })) } : {}),
  }));
}
