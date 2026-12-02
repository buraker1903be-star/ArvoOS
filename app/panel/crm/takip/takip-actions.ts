"use server";

import { revalidatePath } from "next/cache";
import { runPanelAction } from "@/lib/panel-action";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { istanbulTimestamp } from "@/lib/istanbul-date";
import { ertelemeAni, kayitTuruMu } from "@/lib/crm-takip";

/*
  HATIRLATICI İŞLEMLERİ (02.12.2026, CRM 2. etap): ekle, ertele, tamamla.

  YETKİ ÜÇ YERDE. Sunucu: CRM modülü (Takvim'in randevu işlemleriyle
  aynı kapı; takip satışçının günlük işi, ayrı bir yetenek istemiyor).
  RLS: personel yalnızca kendi hatırlatıcısını yazar/günceller,
  owner/admin/manager kurumunkini; kayda bağlı satırı yalnızca o
  talebi OKUYABİLEN yazar (restrictive politika, 20261202113602). Bağın
  tutarlılığını (teklif o talebe mi ait) tetikleyici denetler. Ekranda:
  eylem yalnızca kaydı açabilen kullanıcının detay sayfasında.

  Kaydın fırsatı burada kullanıcının oturumuyla okunuyor: göremediği bir
  kaydın kimliğini gönderen kullanıcı "bulunamadı" alır, veritabanına
  hiç gitmez.
*/

async function baglam() {
  const context = await getPanelContext();
  if (!context.modules.some((m) => m.code === "crm")) throw new Error("CRM modülüne erişiminiz yok.");
  assertModuleKeyAccess(context.membership.role, "crm", context.hiddenModuleKeys);
  return context;
}

const metin = (formData: FormData, ad: string) => String(formData.get(ad) ?? "").trim();

async function hatirlaticiEkle__impl(formData: FormData) {
  const { supabase, membership, userId } = await baglam();
  const organizationId = membership.organization_id;
  const tur = metin(formData, "kayit_turu");
  const kayitId = metin(formData, "kayit_id");
  if (!kayitTuruMu(tur) || !kayitId) throw new Error("Hatırlatıcının bağlanacağı kayıt seçilmedi.");

  const title = metin(formData, "title");
  if (title.length < 2 || title.length > 160) throw new Error("Hatırlatıcı başlığı 2–160 karakter olmalı.");
  const an = istanbulTimestamp(metin(formData, "tarih"), metin(formData, "saat") || "09:00");
  if (!an) throw new Error("Geçerli bir tarih ve saat girin.");
  const note = metin(formData, "note").slice(0, 2000);

  // Kaydın fırsatı (RLS içinde): teklif ve sözleşme fırsatına bağlı.
  const tablo = tur === "talep" ? "crm_opportunities" : tur === "teklif" ? "crm_proposals" : "crm_contracts";
  const sutun = tur === "talep" ? "id" : "opportunity_id";
  const { data: kayit, error: kayitHatasi } = await supabase.from(tablo).select(sutun)
    .eq("organization_id", organizationId).eq("id", kayitId).maybeSingle();
  if (kayitHatasi) throw new Error("Kayıt okunamadı: " + kayitHatasi.message);
  const opportunityId = (kayit as Record<string, string> | null)?.[sutun];
  if (!opportunityId) throw new Error("Kayıt bulunamadı ya da erişiminiz yok.");

  const [{ data: firsat, error: firsatHatasi }, { data: personel, error: personelHatasi }] = await Promise.all([
    supabase.from("crm_opportunities").select("customer_name,contact_phone").eq("id", opportunityId).maybeSingle(),
    supabase.from("hr_employees").select("id").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle(),
  ]);
  if (firsatHatasi || personelHatasi) throw new Error("Kayıt okunamadı: " + (firsatHatasi ?? personelHatasi)!.message);
  if (!personel?.id) throw new Error("Hatırlatıcının bağlanacağı personel kaydınız yok. Önce Ekip Yönetimi'nden panel erişiminizi tanımlayın.");

  const { error } = await supabase.from("crm_appointments").insert({
    organization_id: organizationId,
    employee_id: personel.id,
    title,
    note: note || null,
    contact_name: firsat?.customer_name ?? null,
    contact_phone: firsat?.contact_phone ?? null,
    starts_at: an.toISOString(),
    created_by: userId,
    opportunity_id: opportunityId,
    kayit_turu: tur,
    kayit_id: kayitId,
  });
  if (error) throw new Error("Hatırlatıcı eklenemedi: " + error.message);
  revalidatePath("/panel/crm", "layout");
}

async function hatirlaticiErtele__impl(formData: FormData) {
  const { supabase, membership } = await baglam();
  const id = metin(formData, "hatirlatici_id");
  if (!id) throw new Error("Hatırlatıcı seçilmedi.");
  const { data: satir, error: okumaHatasi } = await supabase.from("crm_appointments").select("starts_at")
    .eq("organization_id", membership.organization_id).eq("id", id).eq("status", "planned").maybeSingle();
  if (okumaHatasi) throw new Error("Hatırlatıcı okunamadı: " + okumaHatasi.message);
  if (!satir) throw new Error("Hatırlatıcı bulunamadı ya da zaten kapanmış.");
  const yeni = ertelemeAni(metin(formData, "secenek"), new Date(satir.starts_at));
  if (!yeni) throw new Error("Erteleme süresi seçilmedi.");
  const { data, error } = await supabase.from("crm_appointments")
    .update({ starts_at: yeni.toISOString(), updated_at: new Date().toISOString() })
    .eq("organization_id", membership.organization_id).eq("id", id).select("id");
  if (error) throw new Error("Hatırlatıcı ertelenemedi: " + error.message);
  // RLS satırı sessizce eleyebilir (başkasının hatırlatıcısı): "ertelendi" denmesin.
  if (!data?.length) throw new Error("Bu hatırlatıcıyı erteleme yetkiniz yok.");
  revalidatePath("/panel/crm", "layout");
}

async function hatirlaticiTamamla__impl(formData: FormData) {
  const { supabase, membership } = await baglam();
  const id = metin(formData, "hatirlatici_id");
  if (!id) throw new Error("Hatırlatıcı seçilmedi.");
  const { data, error } = await supabase.from("crm_appointments")
    .update({ status: "done", updated_at: new Date().toISOString() })
    .eq("organization_id", membership.organization_id).eq("id", id).eq("status", "planned").select("id");
  if (error) throw new Error("Hatırlatıcı tamamlanamadı: " + error.message);
  if (!data?.length) throw new Error("Hatırlatıcı bulunamadı, zaten kapanmış ya da yetkiniz yok.");
  revalidatePath("/panel/crm", "layout");
}

export async function hatirlaticiEkle(formData: FormData) {
  return runPanelAction(() => hatirlaticiEkle__impl(formData), "Hatırlatıcı eklendi");
}
export async function hatirlaticiErtele(formData: FormData) {
  return runPanelAction(() => hatirlaticiErtele__impl(formData), "Hatırlatıcı ertelendi");
}
export async function hatirlaticiTamamla(formData: FormData) {
  return runPanelAction(() => hatirlaticiTamamla__impl(formData), "Takip tamamlandı");
}
