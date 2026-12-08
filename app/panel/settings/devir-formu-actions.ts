"use server";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { runPanelAction } from "@/lib/panel-action";
import { assertYetki } from "@/lib/yetkiler";
import { kimlikMi } from "@/lib/kimlik";
import { DEVIR_ALAN_EN_COK, devirAlanTuruMu, devirEtiketiSorunu } from "@/lib/operasyon-devri";

/*
  AYARLAR → OPERASYON → DEVİR FORMU (08.12.2026, 20261208123741).

  Kurum, satış ekibinin işi operasyona aktarırken dolduracağı soruları
  burada tanımlar (onay kutusu, tarih-saat, kısa metin; zorunlu ya da
  isteğe bağlı; sıralı). Yetki: operations.sablon.yonet (adım şablonlarıyla
  aynı kurulum işi) ve RLS'te owner/admin. Değişiklik yalnızca YENİ
  devirleri etkiler: geçmiş devir kaydı yanıtları etiket ve türüyle
  birlikte saklıyor (operasyon_devirleri.yanitlar), alan silinse de anlamı
  kaybolmaz.
*/
async function devirBaglami() {
  const context = await getPanelContext();
  if (!context.modules.some((m) => m.code === "operations")) throw new Error("Operasyon modülüne erişiminiz yok.");
  assertModuleKeyAccess(context.membership.role, "operations", context.hiddenModuleKeys);
  assertYetki(context.yetkiler, "operations.sablon.yonet");
  return context;
}

const tazele = () => revalidatePath("/panel/settings");

function alanKimligi(formData: FormData) {
  const id = String(formData.get("alan_id") ?? "");
  if (!kimlikMi(id)) throw new Error("Alan bulunamadı.");
  return id;
}

async function devirAlaniEkle__impl(formData: FormData) {
  const { supabase, membership } = await devirBaglami();
  const etiket = String(formData.get("etiket") ?? "").trim();
  const sorun = devirEtiketiSorunu(etiket);
  if (sorun) throw new Error(sorun);
  const tur = String(formData.get("tur") ?? "");
  if (!devirAlanTuruMu(tur)) throw new Error("Alan türü seçin.");
  const { data: mevcut, error: okumaHatasi } = await supabase.from("operasyon_devir_alanlari").select("sira").eq("organization_id", membership.organization_id).order("sira", { ascending: false });
  if (okumaHatasi) throw new Error("Devir formu okunamadı: " + okumaHatasi.message);
  if ((mevcut ?? []).length >= DEVIR_ALAN_EN_COK) throw new Error(`Devir formunda en çok ${DEVIR_ALAN_EN_COK} alan olabilir.`);
  const sonSira = ((mevcut ?? [])[0] as { sira: number } | undefined)?.sira ?? 0;
  const { error } = await supabase.from("operasyon_devir_alanlari").insert({
    organization_id: membership.organization_id, etiket, tur, zorunlu: formData.get("zorunlu") === "on", sira: sonSira + 10,
  });
  if (error) throw new Error("Alan eklenemedi: " + error.message);
  tazele();
}

async function devirAlaniGuncelle__impl(formData: FormData) {
  const { supabase, membership } = await devirBaglami();
  const id = alanKimligi(formData);
  const etiket = String(formData.get("etiket") ?? "").trim();
  const sorun = devirEtiketiSorunu(etiket);
  if (sorun) throw new Error(sorun);
  const { data, error } = await supabase.from("operasyon_devir_alanlari")
    .update({ etiket, zorunlu: formData.get("zorunlu") === "on", updated_at: new Date().toISOString() })
    .eq("id", id).eq("organization_id", membership.organization_id).select("id");
  if (error) throw new Error("Alan kaydedilemedi: " + error.message);
  /* RLS satırı sessizce elerse (yetki) "kaydedildi" demeyelim. */
  if (!data?.length) throw new Error("Alan kaydedilemedi: yetkiniz yok ya da alan silinmiş.");
  tazele();
}

async function devirAlaniTasi__impl(formData: FormData) {
  const { supabase, membership } = await devirBaglami();
  const id = alanKimligi(formData);
  const yon = formData.get("yon") === "asagi" ? 1 : -1;
  const { data, error } = await supabase.from("operasyon_devir_alanlari").select("id,sira").eq("organization_id", membership.organization_id).order("sira").order("created_at");
  if (error) throw new Error("Devir formu okunamadı: " + error.message);
  const liste = (data ?? []) as { id: string; sira: number }[];
  const i = liste.findIndex((a) => a.id === id);
  const j = i + yon;
  if (i < 0 || j < 0 || j >= liste.length) return;
  /* Sıra yeniden numaralanıyor (10, 20, …): eşit sıralı eski satırlar da düzelsin. */
  [liste[i], liste[j]] = [liste[j], liste[i]];
  for (const [n, alan] of liste.entries()) {
    const { error: yazmaHatasi } = await supabase.from("operasyon_devir_alanlari").update({ sira: (n + 1) * 10 }).eq("id", alan.id).eq("organization_id", membership.organization_id);
    if (yazmaHatasi) throw new Error("Sıra kaydedilemedi: " + yazmaHatasi.message);
  }
  tazele();
}

async function devirAlaniSil__impl(formData: FormData) {
  const { supabase, membership } = await devirBaglami();
  const id = alanKimligi(formData);
  const { data, error } = await supabase.from("operasyon_devir_alanlari").delete().eq("id", id).eq("organization_id", membership.organization_id).select("id");
  if (error) throw new Error("Alan silinemedi: " + error.message);
  if (!data?.length) throw new Error("Alan silinemedi: yetkiniz yok ya da alan zaten silinmiş.");
  tazele();
}

export async function devirAlaniEkle(formData: FormData) {
  return runPanelAction(() => devirAlaniEkle__impl(formData), "Alan eklendi");
}
export async function devirAlaniGuncelle(formData: FormData) {
  return runPanelAction(() => devirAlaniGuncelle__impl(formData), "Alan kaydedildi");
}
export async function devirAlaniTasi(formData: FormData) {
  return runPanelAction(() => devirAlaniTasi__impl(formData));
}
export async function devirAlaniSil(formData: FormData) {
  return runPanelAction(() => devirAlaniSil__impl(formData), "Alan silindi");
}
