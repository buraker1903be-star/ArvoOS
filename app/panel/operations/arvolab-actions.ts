"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runPanelAction } from "@/lib/panel-action";
import { createAdminClient } from "@/lib/supabase/admin";
import { araSurumKaldir, araSurumPaylas, calismaAc, teslimSurumuKaydet } from "@/lib/arvolab-ara-surum";
import { arvolabYazmaAdresi } from "@/lib/arvolab-ara-istemci";
import { arvolabIsKapisi } from "./arvolab-is-kapisi";

/*
  İş sayfasının ArvoLab işlemleri (14.12.2026). Kapı arvolab-is-kapisi.ts'te
  (teslim paketi indirme rotasıyla ortak; eskiden bu dosyanın içindeydi).
  "Tek çalışma" kuralı ArvoLab'da (arvoos_is_id tekil + kilit): çift tık,
  iki sekme ya da yeniden deneme var olan çalışmayı döndürür.
*/

async function isiDogrula(formData: FormData) {
  const kapi = await arvolabIsKapisi(formData.get("workflow_id"));
  const { supabase, membership } = kapi.context;
  const { data: personel, error: personelHatasi } = await supabase.from("hr_employees").select("full_name")
    .eq("organization_id", membership.organization_id).eq("user_id", kapi.userId).maybeSingle();
  // Ad yalnızca "paylaşan" etiketi; okunamazsa iş durmaz ama günlüğe düşer.
  if (personelHatasi) console.error("[arvolab] paylaşanın adı okunamadı", personelHatasi.message);
  return { ...kapi, ad: personel?.full_name ?? "Operasyon ekibi" };
}

async function calismayiHazirla(formData: FormData) {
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
  return sonuc.veri.projectId;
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

async function surumKaydet__impl(formData: FormData) {
  const { organizationId, isId } = await isiDogrula(formData);
  const sonuc = await teslimSurumuKaydet(organizationId, isId);
  if (!sonuc.ok) throw new Error(sonuc.hata);
  revalidatePath(`/panel/operations/${isId}`);
}

/** Eski imza korunuyor (AGENTS.md): çalışmayı açar, sayfada kalır. */
export async function arvolabCalismasiAc(formData: FormData): Promise<void> {
  await runPanelAction(async () => { await calismayiHazirla(formData); }, "ArvoLab çalışması hazır");
}
/*
  "ArvoLab ile yaz" (14.12.2026, iş detayı başlığı). Çalışma varsa düğme
  doğrudan bağlantıdır ve bu işlem çağrılmaz; yoksa çalışmayı açar ve
  ArvoLab'a götürür. Çift tık ya da yeniden deneme ikinci çalışma açmaz:
  ArvoLab var olanı döndürür, iki istek de aynı çalışmaya iner.
*/
export async function arvolabIleYaz(formData: FormData): Promise<void> {
  await runPanelAction(async () => {
    const projectId = await calismayiHazirla(formData);
    redirect(arvolabYazmaAdresi(projectId));
  });
}
export async function araSurumuPaylas(formData: FormData): Promise<void> {
  await runPanelAction(() => paylas__impl(formData), "Ara sürüm müşteriyle paylaşıldı");
}
export async function araSurumPaylasiminiKaldir(formData: FormData): Promise<void> {
  await runPanelAction(() => kaldir__impl(formData), "Paylaşım kaldırıldı; müşteri artık metni görmüyor");
}
export async function teslimIcinSurumKaydet(formData: FormData): Promise<void> {
  await runPanelAction(() => surumKaydet__impl(formData), "Güncel metin teslim sürümü olarak kaydedildi");
}
