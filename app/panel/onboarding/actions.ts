"use server";

import { runPanelAction } from "@/lib/panel-action";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { uploadOrganizationImage } from "@/lib/organization-assets";
import { KURUM_DUZENLEME_KISITI, assertYetki } from "@/lib/yetkiler";

async function completeOnboarding__impl(formData: FormData) {
  const { supabase, organization, membership, yetkiler } = await getPanelContext();
  if (!membership || !yetkiler.has("settings.kurulum.yonet")) {
    throw new Error("Onboarding işlemini yalnızca kurum sahibi veya yöneticisi tamamlayabilir.");
  }
  /* Kurum bilgileri adımı kurum satırına yazıyor ve o satırı 20261212202715'ten
     beri yalnızca Kurum Sahibi güncelleyebiliyor (Ayarlar'daki üç ekranla aynı
     kural). Eskiden Yönetici sihirbazı tamamlayabiliyordu: kurulum "tamamlandı"
     işaretleniyor, kurum kaydı RLS'e takılıp yazılmıyor ve hata yalnızca sunucu
     günlüğüne düşüyordu — girdiği logo ve telefon hiçbir yerde görünmüyordu. */
  assertYetki(yetkiler, "settings.kurum.duzenle");

  const legalName = String(formData.get("legal_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const website = String(formData.get("website") ?? "").trim();
  const primaryColor = String(formData.get("primary_color") ?? "#8e6d33").trim();

  if (legalName.length < 2 || legalName.length > 180) {
    throw new Error("Resmi kurum adı 2–180 karakter olmalı.");
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(primaryColor)) {
    throw new Error("Geçerli bir marka rengi seçin.");
  }

  // Logo dosyası seçildiyse yüklenir; seçilmediyse (daha önce girilmiş) adres korunur.
  const uploadedLogo = await uploadOrganizationImage(supabase, organization.id, formData.get("logo_file"), "logo", "Logo");
  const logoUrl = uploadedLogo ?? String(formData.get("logo_url") ?? "").trim();

  /* Önce kurum kaydı, sonra kurulumun "tamamlandı" işareti. Eskiden sıra
     tersti ve kurum kaydı düşerse hata yutuluyordu ("bilgiler Ayarlar'dan
     düzeltilebilir"): kurulum bitmiş görünüyor, belgelerde logo ve iletişim
     bilgisi çıkmıyordu. Artık kayıt düşerse işlem durur, sihirbaz açık kalır
     ve kullanıcı nedenini görür. */
  const updates: Record<string, unknown> = { primary_color: primaryColor, updated_at: new Date().toISOString() };
  if (logoUrl) updates.logo_url = logoUrl;
  if (phone) updates.contact_phone = phone.slice(0, 80);
  if (website) updates.website_url = website.slice(0, 500);
  const { data: savedOrganization, error: organizationError } = await supabase.from("organizations").update(updates).eq("id", organization.id).select("id");
  if (organizationError) throw new Error(`Kurum bilgileri kaydedilemedi: ${organizationError.message}`);
  // RLS satırı sessizce elerse hata gelmez, 0 satır döner; bu da bir ret.
  if (!savedOrganization?.length) throw new Error(KURUM_DUZENLEME_KISITI);

  // Ticari unvan boşsa resmi ad yazılır (Ayarlar → Resmi bilgiler'de düzenlenir).
  const { error: legalError } = await supabase.from("organizations").update({ legal_name: legalName }).eq("id", organization.id).is("legal_name", null);
  if (legalError) throw new Error(`Ticari unvan kaydedilemedi: ${legalError.message}`);

  const { error } = await supabase.rpc("complete_organization_onboarding", {
    p_organization_id: organization.id,
    p_legal_name: legalName,
    p_phone: phone,
    p_website: website,
    p_logo_url: logoUrl,
    p_primary_color: primaryColor,
  });
  if (error) throw new Error(error.message || "Onboarding tamamlanamadı.");

  revalidatePath("/panel", "layout");
  redirect("/panel?onboarding=completed");
}

// Hata mesajlarını kullanıcıya ulaştıran sarmalayıcılar (lib/panel-action.ts).
export async function completeOnboarding(...args: Parameters<typeof completeOnboarding__impl>) {
  return runPanelAction(() => completeOnboarding__impl(...args), "Çalışma alanınız hazır");
}
