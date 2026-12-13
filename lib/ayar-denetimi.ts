import { PERMISSION_MODULES, PERMISSION_ROLES } from "./role-permissions";
import { yetkiTanimi } from "./yetkiler";
/*
  AYAR DENETİM KAYDI: FARK VE MASKELEME (12.12.2026).

  Kurum ayarı ve yetki değişikliği sunucu işleminde kaydedilir
  (lib/ayar-denetimi-sunucu.ts → public.ayar_denetim_kayitlari). Bu dosya
  saf: önceki ve yeni değerden YALNIZCA değişen alanları çıkarır, hassas
  değerleri maskeler ve ekranda gösterilecek adları verir. Birim testi
  tests/unit/ayar-denetimi.test.ts.

  Maskeleme YAZARKEN yapılır, gösterirken değil: tablo ham IBAN'ı ya da bir
  anahtarı hiç görmesin. "Değişti mi" kararı ham değerle verilir; yalnızca
  son dört hanesi aynı kalan bir IBAN değişikliği de kayda girer.
*/

/* Son dört hanesi görünür kalanlar: hangi hesabın yazıldığı anlaşılsın, tamamı okunmasın. */
const SON_DORT = new Set(["iban", "tax_number", "national_id", "tc_kimlik", "mersis_no"]);
/* Hiçbir parçası yazılmayanlar. */
const GIZLI_DESEN = /(token|secret|sifre|parola|password|anahtar|api_?key|access_key|private|(^|_)key$|(^|_)salt$)/i;

export const MASKE = "••••";

export function maskele(alan: string, deger: unknown): unknown {
  if (deger === null || deger === undefined || deger === "") return deger ?? null;
  if (GIZLI_DESEN.test(alan)) return MASKE;
  if (SON_DORT.has(alan)) {
    const s = String(deger).replace(/\s+/g, "");
    return s.length <= 4 ? MASKE : `${MASKE} ${s.slice(-4)}`;
  }
  return deger;
}

// Eskiden renk kutusu değeri küçük harfle gönderdiği için (#0b2a5b) kayıtta
// büyük harfle duran aynı renk (#0B2A5B) her kurumsal kimlik kaydında
// "Marka rengi değişti" diye denetime düşüyordu. Onaltılık renk aynı rengi
// anlatır; harf büyüklüğü fark sayılmaz.
const RENK = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i;
const esit = (a: unknown, b: unknown) => {
  if (typeof a === "string" && typeof b === "string" && RENK.test(a) && RENK.test(b)) return a.toLowerCase() === b.toLowerCase();
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
};

/**
 * Değişen alanlar, maskeli. `alanlar` verilirse yalnızca onlara bakılır
 * (kayda girmesi uygun olanlar); değişiklik yoksa null.
 */
export function farkCikar(onceki: Record<string, unknown> | null | undefined, yeni: Record<string, unknown> | null | undefined, alanlar?: readonly string[]): { onceki: Record<string, unknown>; yeni: Record<string, unknown> } | null {
  const o = onceki ?? {};
  const y = yeni ?? {};
  const anahtarlar = alanlar ?? [...new Set([...Object.keys(o), ...Object.keys(y)])];
  const fo: Record<string, unknown> = {};
  const fy: Record<string, unknown> = {};
  for (const k of anahtarlar) {
    if (!(k in y) && !(k in o)) continue;
    if (esit(o[k], y[k])) continue;
    fo[k] = maskele(k, o[k] ?? null);
    fy[k] = maskele(k, y[k] ?? null);
  }
  return Object.keys(fy).length ? { onceki: fo, yeni: fy } : null;
}

export const DENETIM_MODULLERI = [
  { kod: "kurum", ad: "Kurum ve Marka" },
  { kod: "yetki", ad: "Erişim ve Yetkiler" },
  { kod: "hizmet", ad: "Hizmet Kataloğu" },
  { kod: "akis", ad: "İş Akışları" },
  { kod: "sablon", ad: "Belge Şablonları" },
  { kod: "entegrasyon", ad: "Entegrasyonlar" },
] as const;
export type DenetimModulu = (typeof DENETIM_MODULLERI)[number]["kod"];

export const DENETIM_ISLEMLERI: Record<string, { ad: string; modul: DenetimModulu }> = {
  kurumsal_kimlik: { ad: "Kurumsal kimlik güncellendi", modul: "kurum" },
  resmi_bilgiler: { ad: "Resmi bilgiler güncellendi", modul: "kurum" },
  alan_adi: { ad: "Alan adı değiştirildi", modul: "kurum" },
  alan_adi_dogrulama: { ad: "Alan adı doğrulandı", modul: "kurum" },
  rol_modul_yetkileri: { ad: "Rol modül erişimi değiştirildi", modul: "yetki" },
  rol_islem_yetkileri: { ad: "Rol işlem yetkileri değiştirildi", modul: "yetki" },
  kisi_yetkileri: { ad: "Kişi yetkileri değiştirildi", modul: "yetki" },
  yetki_profili: { ad: "Yetki profili uygulandı", modul: "yetki" },
  panel_erisimi: { ad: "Panel erişimi değiştirildi", modul: "yetki" },
  // Hizmet Kataloğu ve İş Akışları (12.12.2026, 20261212235711).
  hizmet_eklendi: { ad: "Hizmet eklendi", modul: "hizmet" },
  hizmet_adi_degisti: { ad: "Hizmet adı değiştirildi", modul: "hizmet" },
  hizmet_silindi: { ad: "Hizmet silindi", modul: "hizmet" },
  hizmet_sirasi: { ad: "Hizmet sırası değiştirildi", modul: "hizmet" },
  hizmet_listesi_sifirlandi: { ad: "Hizmet listesi varsayılana döndü", modul: "hizmet" },
  hizmet_akisi: { ad: "Hizmetin varsayılan iş akışı değişti", modul: "hizmet" },
  hizmet_alani_eklendi: { ad: "Hizmete özel alan eklendi", modul: "hizmet" },
  hizmet_alani_silindi: { ad: "Hizmete özel alan silindi", modul: "hizmet" },
  akis_yayini: { ad: "İş akışı yayımlandı", modul: "akis" },
  // Teklif ve sözleşme tasarımcısı (13.12.2026, 20261213131748).
  belge_sablonu_olusturuldu: { ad: "Belge şablonu oluşturuldu", modul: "sablon" },
  belge_sablonu_silindi: { ad: "Belge şablonu silindi", modul: "sablon" },
  belge_sablonu_yayini: { ad: "Belge şablonu yayımlandı", modul: "sablon" },
  belge_sablonu_varsayilan: { ad: "Hizmetin varsayılan belge şablonu değişti", modul: "sablon" },
};

export const islemAdi = (islem: string) => DENETIM_ISLEMLERI[islem]?.ad ?? islem.replace(/_/g, " ");
export const modulAdi = (modul: string) => DENETIM_MODULLERI.find((m) => m.kod === modul)?.ad ?? modul;

/* Ayrıntıda alan adları; listede olmayan anahtar olduğu gibi yazılır. */
const ALAN_ADLARI: Record<string, string> = {
  logo_url: "Logo", favicon_url: "Sekme simgesi", primary_color: "Marka rengi", document_footer: "Belge altbilgisi",
  contact_email: "İletişim e-postası", contact_phone: "İletişim telefonu", website_url: "Web sitesi", signature_stamp_url: "Kaşe ve imza",
  revision_days: "Revizyon süresi (gün)", tracking_show_phases: "Takip sayfasında aşamalar",
  legal_name: "Ticari unvan", legal_address: "Adres", legal_city: "İl", legal_district: "İlçe", tax_office: "Vergi dairesi", tax_number: "Vergi no",
  iban: "IBAN", bank_name: "Banka", bank_account_holder: "Hesap sahibi", mersis_no: "MERSİS no", trade_registry_no: "Ticaret sicil no", kep_address: "KEP adresi",
  custom_domain: "Alan adı", custom_domain_status: "Alan adı durumu",
  role: "Rol", is_active: "Panel erişimi",
  hizmetler: "Hizmet listesi", akis: "İş akışı", surum: "Sürüm", gorevler: "Görevler", yayin_notu: "Yayın notu",
  sablon: "Şablon", sablonlar: "Şablonlar", bloklar: "Blok sırası",
};
/*
  Yetki anlıklarının anahtarları (ayar-denetimi-sunucu.ts): rol tablolarında
  "<rol>.<modül|yetenek>", kişide "modul.<kod>" / "yetki.<anahtar>".
  Ayrıntıda ham anahtar yerine "Satış Personeli · Teklif silme" yazılır.
*/
const ROL_ADLARI: Record<string, string> = Object.fromEntries([["owner", "Kurum Sahibi"], ...PERMISSION_ROLES.map((r) => [r.key, r.label])]);
/** Rol anahtarının ekrandaki adı ("admin" → "Yönetici"); bilinmiyorsa null. */
export function rolAdi(rol: string | null | undefined): string | null {
  return rol ? ROL_ADLARI[rol] ?? null : null;
}
const modulEtiketi = (k: string) => PERMISSION_MODULES.find((m) => m.key === k)?.label ?? null;
const yetkiEtiketi = (k: string) => yetkiTanimi(k)?.label ?? null;
export function alanAdi(k: string): string {
  if (ALAN_ADLARI[k]) return ALAN_ADLARI[k];
  const nokta = k.indexOf(".");
  if (nokta > 0) {
    const bas = k.slice(0, nokta);
    const kalan = k.slice(nokta + 1);
    if (bas === "modul") return `Modül · ${modulEtiketi(kalan) ?? kalan}`;
    if (bas === "yetki") return `Yetki · ${yetkiEtiketi(kalan) ?? kalan}`;
    // Hizmet kataloğu anlığı: "akis.<hizmet>" ve "alan.<hizmet>.<alan>" (ayar-denetimi-sunucu).
    if (bas === "akis") return `Varsayılan akış · ${kalan}`;
    if (bas === "alan") return `Özel alan · ${kalan.replace(".", " · ")}`;
    // Hizmetin varsayılan belge şablonları: "teklif_sablonu.<hizmet>" / "sozlesme_sablonu.<hizmet>".
    if (bas === "teklif_sablonu") return `Teklif şablonu · ${kalan}`;
    if (bas === "sozlesme_sablonu") return `Sözleşme şablonu · ${kalan}`;
    if (ROL_ADLARI[bas]) return `${ROL_ADLARI[bas]} · ${modulEtiketi(kalan) ?? yetkiEtiketi(kalan) ?? kalan}`;
  }
  return k.replace(/[._]/g, " ");
}

/** Ayrıntıda değerin yazısı. */
export function degerYazisi(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Açık" : "Kapalı";
  if (Array.isArray(v)) return v.length ? v.map((x) => degerYazisi(x)).join(", ") : "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}
