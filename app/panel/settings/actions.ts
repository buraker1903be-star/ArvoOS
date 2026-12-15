"use server";

import { createAdminClient } from "@/lib/supabase/admin";

import { runPanelAction } from "@/lib/panel-action";
import { OZEL_ALAN_ADI_UYARISI, ozelAlanAdiAcikMi } from "@/lib/paket-adlari";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { LEGAL_FIELDS, firstLegalError, legalDetailsFrom, normalizeLegalDetails, validateLegalDetails } from "./legal-details";
import { uploadOrganizationImage } from "@/lib/organization-assets";
import { assertYetki } from "@/lib/yetkiler";
import { denetimliCalistir, kurumAnligi } from "@/lib/ayar-denetimi-sunucu";

/*
  Denetim kaydı (12.12.2026, Ayarlar yönetim merkezi): her işlem
  denetimliCalistir ile sarılı; önceki/yeni değerler kurum satırının bu
  sütunlarından, hassas olanlar (IBAN, vergi no) maskeli. Alan adının DNS
  doğrulama kayıtları kayda girmiyor: uzun ve teknik, durum yeterli.
*/
const KIMLIK_ALANLARI = ["logo_url", "favicon_url", "primary_color", "document_footer", "contact_email", "contact_phone", "website_url", "signature_stamp_url", "revision_days", "tracking_show_phases"] as const;
const ALAN_ADI_ALANLARI = ["custom_domain", "custom_domain_status"] as const;

const text = (formData: FormData, key: string, max = 500) =>
  String(formData.get(key) ?? "").trim().slice(0, max);

async function updateDocumentBranding__impl(formData: FormData) {
  const { supabase, membership, yetkiler } = await getPanelContext();
  assertYetki(yetkiler, "settings.kurum.yonet");
  // Kayıt yalnızca Kurum Sahibine açık (RLS 20261212202715 ile aynı kural).
  assertYetki(yetkiler, "settings.kurum.duzenle");

  // Varsayılan: panelin şampanya vurgusu (eskiden yeşil #183f31 yazılıyordu)
  const primaryColor = text(formData, "primary_color", 20) || "#8e6d33";
  if (!/^#[0-9a-fA-F]{6}$/.test(primaryColor)) {
    throw new Error("Kurumsal renk geçersiz.");
  }

  const { data: current, error: currentError } = await supabase
    .from("organizations")
    .select("signature_stamp_url")
    .eq("id", membership.organization_id)
    .single();

  if (currentError) {
    throw new Error("Mevcut kurumsal kimlik bilgileri okunamadı: " + currentError.message);
  }

  let signatureStampUrl = current?.signature_stamp_url ?? null;
  const removeSignature = formData.get("remove_signature") === "on";
  const signatureFile = formData.get("signature_file");

  if (removeSignature) {
    signatureStampUrl = null;
  }

  const uploadedSignature = await uploadOrganizationImage(supabase, membership.organization_id, signatureFile, "signature-stamp", "Kaşe ve imza görseli");
  if (uploadedSignature) signatureStampUrl = uploadedSignature;

  /*
    Teslim sonrası ücretsiz revizyon süresi (gün). Boş = kurumun revizyon
    penceresi yok. İşin kendi istisnası iş detayından yazılıyor; pencereyi
    veritabanı türetiyor (teslim anı + gün).
  */
  const revizyonHam = text(formData, "revision_days", 10);
  const revizyonGun = revizyonHam === "" ? null : Number(revizyonHam);
  if (revizyonGun !== null && (!Number.isInteger(revizyonGun) || revizyonGun < 1 || revizyonGun > 3650)) {
    throw new Error("Revizyon süresi 1 ile 3650 gün arasında olmalı; boş bırakırsanız revizyon penceresi kapalı olur.");
  }

  // Logo dosyası yüklendiyse adres alanının yerine geçer
  const uploadedLogo = await uploadOrganizationImage(supabase, membership.organization_id, formData.get("logo_file"), "logo", "Logo");

  /* Sekme simgesi (kare; lib/kurum-simgesi). Yalnızca yüklenince ya da
     kaldırılınca yazılıyor: sütun 20261012111830 ile geldi ve her
     kayıtta yazılsaydı migration'dan önce bütün formu düşürürdü. */
  const uploadedFavicon = await uploadOrganizationImage(supabase, membership.organization_id, formData.get("favicon_file"), "favicon", "Sekme simgesi");
  const faviconDegisimi = uploadedFavicon
    ? { favicon_url: uploadedFavicon }
    : formData.get("remove_favicon") === "on" ? { favicon_url: null } : {};

  /* Koyu zemin için açık renk logo (takip portalı girişi, 20261215071440).
     Sekme simgesi gibi yalnızca yüklenince ya da kaldırılınca yazılıyor:
     her kayıtta yazılsaydı migration canlıya uygulanmadan bütün formu düşürürdü. */
  const uploadedAcikLogo = await uploadOrganizationImage(supabase, membership.organization_id, formData.get("logo_acik_file"), "logo-acik", "Açık renk logo");
  const acikLogoDegisimi = uploadedAcikLogo
    ? { logo_acik_url: uploadedAcikLogo }
    : formData.get("remove_logo_acik") === "on" ? { logo_acik_url: null } : {};

  const { data: saved, error } = await supabase
    .from("organizations")
    .update({
      logo_url: uploadedLogo ?? (text(formData, "logo_url", 1000) || null),
      ...faviconDegisimi,
      ...acikLogoDegisimi,
      primary_color: primaryColor,
      document_footer: text(formData, "document_footer", 500) || null,
      contact_email: text(formData, "contact_email", 240) || null,
      contact_phone: text(formData, "contact_phone", 80) || null,
      website_url: text(formData, "website_url", 500) || null,
      signature_stamp_url: signatureStampUrl,
      revision_days: revizyonGun,
      /*
        Takip sayfası genel beş aşama yerine işin kendi aşamalarını
        göstersin mi. Adım başlıkları hiçbir durumda dışarı çıkmıyor;
        yalnızca aşama başlıkları (arvo_tracking_asamalar).
      */
      tracking_show_phases: formData.get("tracking_show_phases") === "1",
      updated_at: new Date().toISOString(),
    })
    .eq("id", membership.organization_id)
    .select("id");

  if (error) {
    throw new Error("Kurumsal kimlik kaydedilemedi: " + error.message);
  }
  if (!saved?.length) throw new Error("Kurumsal kimlik kaydedilemedi: bu işlem için yetkiniz yok.");

  revalidatePath("/panel/settings");
}

async function updateLegalDetails__impl(formData: FormData) {
  const { supabase, membership, yetkiler } = await getPanelContext();
  assertYetki(yetkiler, "settings.kurum.yonet");
  // Kayıt yalnızca Kurum Sahibine açık (RLS 20261212202715 ile aynı kural).
  assertYetki(yetkiler, "settings.kurum.duzenle");

  const raw = legalDetailsFrom(Object.fromEntries(LEGAL_FIELDS.map((field) => [field, String(formData.get(field) ?? "").slice(0, 1000)])));
  const invalid = firstLegalError(validateLegalDetails(raw));
  if (invalid) throw new Error(invalid);
  const values = normalizeLegalDetails(raw);

  // RLS engellediğinde update hata vermez, 0 satır döner; bu yüzden
  // etkilenen satır ayrıca kontrol edilir.
  const { data: saved, error } = await supabase
    .from("organizations")
    .update({
      ...Object.fromEntries(LEGAL_FIELDS.map((field) => [field, values[field] || null])),
      updated_at: new Date().toISOString(),
    })
    .eq("id", membership.organization_id)
    .select("id");

  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") {
      throw new Error("Kurum bilgileri kaydedilemedi: veritabanı güncellemesi henüz uygulanmamış.");
    }
    if (error.code === "23514") {
      throw new Error("Kurum bilgileri kaydedilemedi: alanlardan biri geçerli biçimde değil (IBAN, vergi numarası veya MERSİS).");
    }
    throw new Error("Kurum bilgileri kaydedilemedi: " + error.message);
  }
  if (!saved?.length) throw new Error("Kurum bilgileri kaydedilemedi: bu işlem için yetkiniz yok.");

  revalidatePath("/panel/settings");
}

function cleanDomain(value: string) {
  const domain = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (!domain) return null;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) throw new Error("Geçerli bir alan adı girin (örn. panel.firma.com).");
  return domain;
}

async function updateCustomDomain__impl(formData: FormData) {
  const { supabase, membership, yetkiler, organization } = await getPanelContext();
  assertYetki(yetkiler, "settings.kurum.yonet");
  // Kayıt yalnızca Kurum Sahibine açık (RLS 20261212202715 ile aynı kural).
  assertYetki(yetkiler, "settings.kurum.duzenle");

  const { connectDomainToVercel, disconnectDomainFromVercel, isPlatformDomain } = await import("@/lib/vercel-domains");
  const domain = cleanDomain(String(formData.get("custom_domain") ?? ""));
  if (domain && isPlatformDomain(domain)) throw new Error("Bu alan adı platforma ait; kendi alan adınızı girin (örn. panel.firma.com).");
  /* Kaldırmak her pakette serbest; bağlamak yalnızca Özel kurum'da (lib/paket-adlari). */
  if (domain && !ozelAlanAdiAcikMi(organization.plan_code)) throw new Error(`${OZEL_ALAN_ADI_UYARISI} Paketinizi yükseltmek için Arvo ile iletişime geçin.`);

  const { data: current } = await supabase.from("organizations").select("custom_domain").eq("id", membership.organization_id).maybeSingle();
  const previous: string | null = current?.custom_domain ?? null;

  // Sıra önemli: veritabanı önce güncellenir, eski alan adı Vercel'den ancak
  // kayıt başarılı olursa kaldırılır. Eskiden eski alan adı önce siliniyor,
  // kayıt başarısız olursa kurumun çalışan alan adı da kapanıyordu.
  if (!domain) {
    const { data: cleared, error } = await supabase.from("organizations").update({
      custom_domain: null, custom_domain_status: null, custom_domain_verification: null, custom_domain_updated_at: new Date().toISOString(),
    }).eq("id", membership.organization_id).select("id");
    if (error) throw new Error("Alan adı kaldırılamadı: " + error.message);
    if (!cleared?.length) throw new Error("Alan adı kaldırılamadı: bu işlem için yetkiniz yok.");
    if (previous) await disconnectDomainFromVercel(previous);
    revalidatePath("/panel/settings");
    return;
  }

  if (domain !== previous) {
    const { data: available, error: availabilityError } = await supabase.rpc("arvo_custom_domain_available", {
      p_domain: domain,
      p_organization_id: membership.organization_id,
    });
    if (availabilityError) throw new Error("Alan adı kontrol edilemedi: " + availabilityError.message);
    if (!available) throw new Error("Bu alan adı başka bir kurum tarafından kullanılıyor.");
  }

  const result = await connectDomainToVercel(domain, { allowExisting: domain === previous });
  if (!result.ok) throw new Error(result.message);

  /*
    Alan adının KENDİSİ kişinin oturumuyla yazılır (RLS: kurum sahibi;
    tetikleyici: paket kuralı, durum "pending"). Doğrulama durumu ve DNS
    kayıtları kanıt sütunu: tarayıcıdaki oturum yazamaz (20261212202715),
    Vercel'in sonucunu aşağıda sunucu yazar. Eskiden ikisi tek güncellemede
    oturumla yazılıyordu; o yol API'den "verified" yazmaya da açıktı.
  */
  const { data: saved, error } = await supabase.from("organizations").update({
    custom_domain: domain,
    custom_domain_updated_at: new Date().toISOString(),
  }).eq("id", membership.organization_id).select("id");
  if (error || !saved?.length) {
    // Az önce eklediğimiz alan adını geri al; kurumun eski alan adı çalışmaya devam eder.
    if (domain !== previous) await disconnectDomainFromVercel(domain);
    throw new Error(error ? "Alan adı kaydedilemedi: " + error.message : "Alan adı kaydedilemedi: bu işlem için yetkiniz yok.");
  }
  await alanAdiKanitiniYaz(membership.organization_id, result);
  if (previous && previous !== domain) await disconnectDomainFromVercel(previous);

  revalidatePath("/panel/settings");
}

/*
  Vercel'in doğrulama sonucu (durum + DNS kayıtları) service_role ile
  yazılır: kanıt sütunları tarayıcı oturumuna kapalı (20261212202715).
  Yetki çağıranda doğrulandı (assertYetki settings.kurum.duzenle); kurum
  kimliği oturumun üyeliğinden gelir, formdan değil. Yalnızca o anki alan
  adı hâlâ aynıysa yazılır — araya giren bir değişikliğin kanıtını ezmesin.
*/
async function alanAdiKanitiniYaz(organizationId: string, result: { verified: boolean; records: unknown; domain?: string }) {
  const admin = createAdminClient();
  if (!admin) throw new Error("Alan adı doğrulama sonucu kaydedilemedi: sunucu yapılandırması (SUPABASE_SERVICE_ROLE_KEY) eksik. Alan adı \"Doğrulama bekleniyor\" olarak kaldı.");
  const { data, error } = await admin.from("organizations").update({
    custom_domain_status: result.verified ? "verified" : "pending",
    custom_domain_verification: result.records,
    custom_domain_updated_at: new Date().toISOString(),
  }).eq("id", organizationId).not("custom_domain", "is", null).select("id");
  if (error) throw new Error("Alan adı doğrulama sonucu kaydedilemedi: " + error.message);
  if (!data?.length) throw new Error("Alan adı doğrulama sonucu kaydedilemedi: kurumda tanımlı alan adı yok.");
}

async function checkCustomDomainStatus__impl() {
  const { supabase, membership, yetkiler } = await getPanelContext();
  assertYetki(yetkiler, "settings.kurum.yonet");
  // Kayıt yalnızca Kurum Sahibine açık (RLS 20261212202715 ile aynı kural).
  assertYetki(yetkiler, "settings.kurum.duzenle");

  const { data: org } = await supabase.from("organizations").select("custom_domain").eq("id", membership.organization_id).maybeSingle();
  if (!org?.custom_domain) throw new Error("Tanımlı bir özel alan adı yok.");

  // connectDomainToVercel, "zaten ekli" durumunu da düzgün ele alıp güncel
  // doğrulama/DNS bilgisini tazeler — sadece durumu değil, gösterilen
  // kayıtları da günceller.
  const { connectDomainToVercel } = await import("@/lib/vercel-domains");
  const result = await connectDomainToVercel(org.custom_domain, { allowExisting: true });
  if (!result.ok) throw new Error(result.message);

  await alanAdiKanitiniYaz(membership.organization_id, result);

  revalidatePath("/panel/settings");
}

// Hata mesajlarını kullanıcıya ulaştıran sarmalayıcılar (lib/panel-action.ts).
export async function updateDocumentBranding(...args: Parameters<typeof updateDocumentBranding__impl>) {
  return runPanelAction(() => denetimliCalistir({ modul: "kurum", islem: "kurumsal_kimlik", hedef: "Kurumsal kimlik", anlik: kurumAnligi(KIMLIK_ALANLARI) }, () => updateDocumentBranding__impl(...args)), "Belge ayarları kaydedildi");
}
export async function updateLegalDetails(...args: Parameters<typeof updateLegalDetails__impl>) {
  return runPanelAction(() => denetimliCalistir({ modul: "kurum", islem: "resmi_bilgiler", hedef: "Resmi bilgiler", anlik: kurumAnligi(LEGAL_FIELDS) }, () => updateLegalDetails__impl(...args)), "Kurum bilgileri kaydedildi");
}
export async function updateCustomDomain(...args: Parameters<typeof updateCustomDomain__impl>) {
  return runPanelAction(() => denetimliCalistir({ modul: "kurum", islem: "alan_adi", hedef: "Alan adı", anlik: kurumAnligi(ALAN_ADI_ALANLARI) }, () => updateCustomDomain__impl(...args)), "Alan adı kaydedildi");
}
export async function checkCustomDomainStatus(...args: Parameters<typeof checkCustomDomainStatus__impl>) {
  return runPanelAction(() => denetimliCalistir({ modul: "kurum", islem: "alan_adi_dogrulama", hedef: "Alan adı", anlik: kurumAnligi(ALAN_ADI_ALANLARI) }, () => checkCustomDomainStatus__impl(...args)));
}
