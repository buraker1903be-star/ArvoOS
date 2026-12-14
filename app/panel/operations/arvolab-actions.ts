"use server";

import { revalidatePath } from "next/cache";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { runPanelAction } from "@/lib/panel-action";
import { isErisimKipi } from "@/lib/is-takibi";
import { createAdminClient } from "@/lib/supabase/admin";
import { araSurumKaldir, araSurumPaylas, arvolabLisansiAcik, calismaAc } from "@/lib/arvolab-ara-surum";

/*
  İş sayfasının ArvoLab kartı (14.12.2026). Üç kapı, üçü de gerekli:
    1. Operasyon modülü ve işin kurumda görünmesi (RLS: kullanıcının
       kendi istemcisiyle okunuyor).
    2. İşi YÜRÜTEN olmak (isErisimKipi "tam"). Satış temsilcisi işi takip
       eder; müşteriye metin göstermek ya da çalışma açmak işi yürütenin.
       Kart takipçiye düğmeleri çizmiyor, burada da reddediliyor.
    3. Kurumun ArvoLab lisansı açık.
  "Tek çalışma" kuralı ArvoLab'da (arvoos_is_id tekil + kilit): çift tık,
  iki sekme ya da yeniden deneme var olan çalışmayı döndürür.
*/

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function isiDogrula(formData: FormData) {
  const context = await getPanelContext();
  if (!context.modules.some((m) => m.code === "operations")) throw new Error("Operasyon modülüne erişiminiz yok.");
  assertModuleKeyAccess(context.membership.role, "operations", context.hiddenModuleKeys);
  const { supabase, membership, userId } = context;
  const isId = String(formData.get("workflow_id") ?? "");
  if (!UUID.test(isId)) throw new Error("İş seçilmedi.");
  const { data: is, error } = await supabase.from("operation_workflows").select("id,title")
    .eq("id", isId).eq("organization_id", membership.organization_id).maybeSingle();
  if (error) throw new Error("İş okunamadı: " + error.message);
  if (!is) throw new Error("İş bulunamadı.");
  if ((await isErisimKipi(supabase, isId)) !== "tam") throw new Error("Bu işi yalnızca takip ediyorsunuz; ArvoLab çalışmasını işin sorumluları yönetir.");
  if (!(await arvolabLisansiAcik(membership.organization_id))) throw new Error("Kurumun ArvoLab aboneliği açık değil.");
  const { data: personel, error: personelHatasi } = await supabase.from("hr_employees").select("full_name")
    .eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle();
  // Ad yalnızca "paylaşan" etiketi; okunamazsa iş durmaz ama günlüğe düşer.
  if (personelHatasi) console.error("[arvolab] paylaşanın adı okunamadı", personelHatasi.message);
  return { organizationId: membership.organization_id, userId, isId, baslik: String(is.title ?? ""), ad: personel?.full_name ?? "Operasyon ekibi" };
}

async function calismaAc__impl(formData: FormData) {
  const { organizationId, userId, isId, baslik } = await isiDogrula(formData);
  /* E-posta oturumdaki kullanıcıdan; formdan alınsaydı çalışma başkası adına açılabilirdi. */
  const admin = createAdminClient();
  if (!admin) throw new Error("ArvoLab bağlantısı şu an kullanılamıyor.");
  const { data: kullanici, error } = await admin.auth.admin.getUserById(userId);
  if (error) throw new Error("Hesap bilgisi okunamadı: " + error.message);
  const email = kullanici.user?.email;
  if (!email) throw new Error("Hesabınızda e-posta adresi olmadığı için ArvoLab çalışması açılamıyor.");
  const sonuc = await calismaAc(organizationId, isId, baslik.trim().length >= 3 ? baslik.trim() : "ArvoOS işi", email);
  if (!sonuc.ok) throw new Error(sonuc.hata);
  revalidatePath(`/panel/operations/${isId}`);
}

async function paylas__impl(formData: FormData) {
  const { organizationId, isId, ad } = await isiDogrula(formData);
  const sonuc = await araSurumPaylas(organizationId, isId, ad);
  if (!sonuc.ok) throw new Error(sonuc.hata);
  revalidatePath(`/panel/operations/${isId}`);
}

async function kaldir__impl(formData: FormData) {
  const { organizationId, isId } = await isiDogrula(formData);
  const sonuc = await araSurumKaldir(organizationId, isId);
  if (!sonuc.ok) throw new Error(sonuc.hata);
  revalidatePath(`/panel/operations/${isId}`);
}

export async function arvolabCalismasiAc(formData: FormData): Promise<void> {
  await runPanelAction(() => calismaAc__impl(formData), "ArvoLab çalışması hazır");
}
export async function araSurumuPaylas(formData: FormData): Promise<void> {
  await runPanelAction(() => paylas__impl(formData), "Ara sürüm müşteriyle paylaşıldı");
}
export async function araSurumPaylasiminiKaldir(formData: FormData): Promise<void> {
  await runPanelAction(() => kaldir__impl(formData), "Paylaşım kaldırıldı; müşteri artık metni görmüyor");
}
