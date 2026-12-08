"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { runPanelAction } from "@/lib/panel-action";
import { kimlikMi } from "@/lib/kimlik";
import { DEVIR_NOTU_EN_UZUN, devirAlanTuruMu, devirYanitlariniOku, type DevirAlani } from "@/lib/operasyon-devri";

/*
  ONAYLA VE OPERASYONA AKTAR (08.12.2026, 20261208123741).

  İmzalı sözleşmenin işi artık burada açılıyor. Yetki üç yerde:
  menüde/çekmecede (sözleşme detayı yalnızca yetkiliye gösteriyor), burada
  (talebin satış temsilcisi ya da crm.sozlesme.yonet) ve veritabanında
  (operasyona_devret: owner/admin/manager ya da temsilci; zorunlu alanlar;
  tek iş). Zorunlu alan denetimi burada da yapılıyor ki kullanıcı hangi
  alanın eksik olduğunu Türkçe ve tek seferde görsün; veritabanı aynı
  kuralı ikinci kez uygular (form atlanırsa).

  Çift tıklama / yeniden deneme: düğme işlem sürerken kilitli
  (GonderDugmesi) ve veritabanı aynı sözleşme için ikinci çağrıda AYNI işi
  döndürüyor — ikinci iş oluşmaz.
*/
const ONCELIKLER = new Set(["low", "normal", "high", "urgent"]);

async function operasyonaAktar__impl(formData: FormData) {
  const context = await getPanelContext();
  const { supabase, membership, userId, izin } = context;
  if (!context.modules.some((m) => m.code === "crm")) throw new Error("CRM modülüne erişiminiz yok.");
  assertModuleKeyAccess(membership.role, "crm", context.hiddenModuleKeys);
  if (!context.modules.some((m) => m.code === "operations")) throw new Error("Kurumda Operasyon modülü açık değil; iş açılamaz.");

  const sozlesmeId = String(formData.get("contract_id") ?? "");
  if (!kimlikMi(sozlesmeId)) throw new Error("Sözleşme bulunamadı.");
  const sorumluHam = String(formData.get("assigned_employee_id") ?? "").trim();
  const sorumlu = sorumluHam ? sorumluHam : null;
  if (sorumlu && !kimlikMi(sorumlu)) throw new Error("Operasyon sorumlusu geçersiz.");
  const oncelik = String(formData.get("priority") ?? "normal");
  if (!ONCELIKLER.has(oncelik)) throw new Error("Geçersiz öncelik.");
  const not = String(formData.get("devir_notu") ?? "").trim();
  if (not.length > DEVIR_NOTU_EN_UZUN) throw new Error(`Devir notu en çok ${DEVIR_NOTU_EN_UZUN} karakter olabilir.`);

  const [{ data: sozlesme, error: sozlesmeHatasi }, { data: alanData, error: alanHatasi }, { data: ben, error: benHatasi }] = await Promise.all([
    supabase.from("crm_contracts").select("id,status,workflow_id,crm_opportunities!inner(assigned_employee_id)").eq("id", sozlesmeId).eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.from("operasyon_devir_alanlari").select("id,etiket,tur,zorunlu,sira").eq("organization_id", membership.organization_id).eq("aktif", true).order("sira"),
    supabase.from("hr_employees").select("id").eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle(),
  ]);
  if (sozlesmeHatasi) throw new Error("Sözleşme okunamadı: " + sozlesmeHatasi.message);
  if (alanHatasi) throw new Error("Devir formu okunamadı: " + alanHatasi.message);
  if (benHatasi) throw new Error("Personel kaydınız okunamadı: " + benHatasi.message);
  if (!sozlesme) throw new Error("Sözleşme bulunamadı.");
  const firsat = (sozlesme as { crm_opportunities: { assigned_employee_id: string | null } | { assigned_employee_id: string | null }[] }).crm_opportunities;
  const temsilci = (Array.isArray(firsat) ? firsat[0] : firsat)?.assigned_employee_id ?? null;
  const benimId = (ben as { id: string } | null)?.id ?? null;
  if (!izin("crm.sozlesme.yonet") && !(benimId && temsilci === benimId)) throw new Error("Bu sözleşmeyi operasyona aktarma yetkiniz yok.");

  const s = sozlesme as { id: string; status: string; workflow_id: string | null };
  if (s.workflow_id) redirect(`/panel/operations/${s.workflow_id}`);
  if (s.status !== "signed") throw new Error("Yalnızca imzalı sözleşme operasyona aktarılır.");

  const alanlar = ((alanData ?? []) as { id: string; etiket: string; tur: string; zorunlu: boolean; sira: number }[])
    .filter((a): a is DevirAlani => devirAlanTuruMu(a.tur));
  const { yanitlar, eksik, sorunlar } = devirYanitlariniOku(alanlar, (ad) => {
    const deger = formData.get(ad);
    return typeof deger === "string" ? deger : null;
  });
  if (sorunlar.length) throw new Error(sorunlar.join(" "));
  if (eksik.length) throw new Error(`Zorunlu alanlar eksik: ${eksik.join(", ")}`);

  const { error } = await supabase.rpc("operasyona_devret", {
    p_contract: s.id, p_sorumlu: sorumlu, p_oncelik: oncelik, p_not: not || null, p_yanitlar: yanitlar,
  });
  if (error) throw new Error(error.message);

  revalidatePath("/panel/crm", "layout");
  revalidatePath("/panel/operations", "layout");
}

export async function operasyonaAktar(formData: FormData) {
  return runPanelAction(() => operasyonaAktar__impl(formData), "İş operasyona aktarıldı");
}
