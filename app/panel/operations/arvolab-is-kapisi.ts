import "server-only";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { isErisimKipi } from "@/lib/is-takibi";
import { arvolabLisansiAcik } from "@/lib/arvolab-ara-surum";

/*
  İŞİN ARVOLAB KAPISI (14.12.2026). Ara paylaşım işlemleri (server action)
  ile teslim paketi indirme rotası AYNI kapıdan geçer; rota kendi başına
  çağrılabilen bir adres olduğu için yetkiyi kendisi sormalı (AGENTS.md
  "Yetki üç yerdedir"). Eskiden kapı arvolab-actions.ts'in içindeydi ve
  "use server" dosyasından yardımcı dışa açılamadığı için rota bunu
  kopyalayacaktı. Üç koşul, üçü de gerekli:
    1. Operasyon modülü ve işin kurumda görünmesi (RLS: kullanıcının
       kendi istemcisiyle okunuyor).
    2. İşi YÜRÜTEN olmak (isErisimKipi "tam"). Satış temsilcisi işi takip
       eder; müşteriye metin göstermek, çalışma açmak ya da teslim paketi
       almak işi yürütenin.
    3. Kurumun ArvoLab lisansı açık.
*/

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function arvolabIsKapisi(isIdHam: unknown) {
  const context = await getPanelContext();
  if (!context.modules.some((m) => m.code === "operations")) throw new Error("Operasyon modülüne erişiminiz yok.");
  assertModuleKeyAccess(context.membership.role, "operations", context.hiddenModuleKeys);
  const { supabase, membership, userId } = context;
  const isId = String(isIdHam ?? "");
  if (!UUID.test(isId)) throw new Error("İş seçilmedi.");
  const { data: is, error } = await supabase.from("operation_workflows").select("id,title")
    .eq("id", isId).eq("organization_id", membership.organization_id).maybeSingle();
  if (error) throw new Error("İş okunamadı: " + error.message);
  if (!is) throw new Error("İş bulunamadı.");
  if ((await isErisimKipi(supabase, isId)) !== "tam") throw new Error("Bu işi yalnızca takip ediyorsunuz; ArvoLab çalışmasını işin sorumluları yönetir.");
  if (!(await arvolabLisansiAcik(membership.organization_id))) throw new Error("Kurumun ArvoLab aboneliği açık değil.");
  return { context, organizationId: membership.organization_id, userId, isId, baslik: String(is.title ?? "") };
}

export const kimlikGecerli = (x: unknown): x is string => typeof x === "string" && UUID.test(x);
