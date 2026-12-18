"use server";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { runPanelAction } from "@/lib/panel-action";
import { assertYetki } from "@/lib/yetkiler";
import { kimlikMi } from "@/lib/kimlik";
import { SABLON_EN_COK, secenekleriAyristir, soruSorunu, soruTuruMu } from "@/lib/musteri-sorulari";

/*
  AYARLAR → SATIŞ → MÜŞTERİ SORULARI (13.12.2026, 20261213191828).

  İmzalı sözleşmeden müşteriye gönderilen soru şablonları; kurum ve
  (isteğe bağlı) hizmete göre. Yetki: crm.soru_sablonu.yonet ve RLS'te
  owner/admin. Değişiklik yalnızca YENİ gönderimleri etkiler: gönderilen
  soru metni, türü ve seçenekleriyle birlikte saklanıyor
  (musteri_sorulari), şablon silinse de cevabın anlamı kaybolmaz. Tür
  eklendikten sonra değişmez (devir formuyla aynı kural).
*/
async function baglam() {
  const context = await getPanelContext();
  if (!context.modules.some((m) => m.code === "crm")) throw new Error("CRM modülüne erişiminiz yok.");
  assertModuleKeyAccess(context.membership.role, "crm", context.hiddenModuleKeys);
  assertYetki(context.yetkiler, "crm.soru_sablonu.yonet");
  return context;
}

const tazele = () => revalidatePath("/panel/settings");

function kimlik(formData: FormData) {
  const id = String(formData.get("sablon_id") ?? "");
  if (!kimlikMi(id)) throw new Error("Şablon bulunamadı.");
  return id;
}

function hizmetOku(formData: FormData) {
  const h = String(formData.get("hizmet_adi") ?? "").trim().slice(0, 120);
  return h.length >= 2 ? h : null;
}

async function sablonEkle__impl(formData: FormData) {
  const { supabase, membership } = await baglam();
  const soru = String(formData.get("soru") ?? "").trim();
  const tur = String(formData.get("tur") ?? "");
  if (!soruTuruMu(tur)) throw new Error("Yanıt türünü seçin.");
  const secenekler = tur === "secenek" ? secenekleriAyristir(String(formData.get("secenekler") ?? "")) : [];
  const sorun = soruSorunu({ soru, tur, secenekler });
  if (sorun) throw new Error(sorun);
  const { data: mevcut, error: okumaHatasi } = await supabase.from("musteri_soru_sablonlari").select("sira").eq("organization_id", membership.organization_id).order("sira", { ascending: false });
  if (okumaHatasi) throw new Error("Şablonlar okunamadı: " + okumaHatasi.message);
  if ((mevcut ?? []).length >= SABLON_EN_COK) throw new Error(`En çok ${SABLON_EN_COK} şablon olabilir.`);
  const sonSira = ((mevcut ?? [])[0] as { sira: number } | undefined)?.sira ?? 0;
  const { error } = await supabase.from("musteri_soru_sablonlari").insert({
    organization_id: membership.organization_id, soru, tur, secenekler, hizmet_adi: hizmetOku(formData), sira: sonSira + 10,
  });
  if (error) throw new Error("Şablon eklenemedi: " + error.message);
  tazele();
}

async function sablonGuncelle__impl(formData: FormData) {
  const { supabase, membership } = await baglam();
  const id = kimlik(formData);
  const { data: eski, error: eskiHatasi } = await supabase.from("musteri_soru_sablonlari").select("tur").eq("id", id).eq("organization_id", membership.organization_id).maybeSingle();
  if (eskiHatasi) throw new Error("Şablon okunamadı: " + eskiHatasi.message);
  if (!eski) throw new Error("Şablon bulunamadı.");
  const tur = (eski as { tur: string }).tur;
  const soru = String(formData.get("soru") ?? "").trim();
  const secenekler = tur === "secenek" ? secenekleriAyristir(String(formData.get("secenekler") ?? "")) : [];
  const sorun = soruSorunu({ soru, tur, secenekler });
  if (sorun) throw new Error(sorun);
  const { data, error } = await supabase.from("musteri_soru_sablonlari")
    .update({ soru, secenekler, hizmet_adi: hizmetOku(formData), aktif: formData.get("aktif") === "on", updated_at: new Date().toISOString() })
    .eq("id", id).eq("organization_id", membership.organization_id).select("id");
  if (error) throw new Error("Şablon kaydedilemedi: " + error.message);
  /* RLS satırı sessizce elerse (yetki) "kaydedildi" demeyelim. */
  if (!data?.length) throw new Error("Şablon kaydedilemedi: yetkiniz yok ya da şablon silinmiş.");
  tazele();
}

async function sablonSil__impl(formData: FormData) {
  const { supabase, membership } = await baglam();
  const id = kimlik(formData);
  const { data, error } = await supabase.from("musteri_soru_sablonlari").delete().eq("id", id).eq("organization_id", membership.organization_id).select("id");
  if (error) throw new Error("Şablon silinemedi: " + error.message);
  if (!data?.length) throw new Error("Şablon silinemedi: yetkiniz yok ya da şablon zaten silinmiş.");
  tazele();
}

export async function soruSablonuEkle(formData: FormData) {
  return runPanelAction(() => sablonEkle__impl(formData), "Şablon eklendi");
}
export async function soruSablonuGuncelle(formData: FormData) {
  return runPanelAction(() => sablonGuncelle__impl(formData), "Şablon kaydedildi");
}
export async function soruSablonuSil(formData: FormData) {
  return runPanelAction(() => sablonSil__impl(formData), "Şablon silindi");
}
