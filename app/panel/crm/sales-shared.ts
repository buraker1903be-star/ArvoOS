// Teklif ve sözleşme işlemlerinin ortak yardımcıları (oturum bağlamı, form
// okuma, rol listeleri, temsilci ataması).
//
// Bu dosya bilerek "use server" DEĞİL: Next, server action dosyalarından
// yalnızca async fonksiyon dışa aktarılmasına izin verir, o yüzden sabitler
// ve tipler burada durur.
//
// Tutar hesapları burada değil, lib/sales-amounts.ts içinde: burası Supabase
// ve Next'e bağlı olduğu için birim testten import edilemez.

import { getPanelContext as getBasePanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { kurusOku } from "@/lib/turkish-amount";

// Teklif ve sözleşme işlemleri CRM modülüne bağlı; Yetkilendirme'den CRM'i
// kapatılmış bir rol bu işlemleri arka planda da çağıramasın.
export async function getPanelContext() {
  const context = await getBasePanelContext();
  assertModuleKeyAccess(context.membership.role, "crm", context.hiddenModuleKeys);
  return context;
}

/** Teklif ve direkt sözleşme formlarının ortak useActionState durumu. */
export type CreateProposalState = {
  error: string | null;
};

export const text = (formData: FormData, key: string, max = 4000) =>
  String(formData.get(key) ?? "")
    .trim()
    .slice(0, max);
export const amount = (formData: FormData, key: string) =>
  kurusOku(formData.get(key));

/*
  Rol listeleri kaldırıldı; karar lib/yetkiler.ts'teki yetenek anahtarlarında
  ve kurum onları panelden değiştirebiliyor.

  Silme yetkileri RLS'e BAĞLI işaretli (rlsBagli): silme politikası
  yalnızca owner/admin'e izin verdiği için panelden bir role "aç" demek
  düğmeyi gösterir, RLS satırı sessizce eler ve kullanıcı "sildim ama
  silinmedi" ile kalır — bu hata bir kez yaşandı. O yüzden o anahtarlar
  yalnızca kısıtlanabiliyor.
*/

// Teklif / direkt sözleşme oluşturmadan önce talebin satış temsilcisi
// olmalı. Atanmamışsa formdaki seçim zorunlu; seçilen temsilci talebe atanır
// (atama bildirimi tetikleyiciyle gider). Hata metni döner, sorun yoksa null.
export async function ensureRepresentative(
  supabase: Awaited<ReturnType<typeof getPanelContext>>["supabase"],
  organizationId: string,
  opportunityId: string,
  selectedEmployeeId: string,
): Promise<string | null> {
  const { data: opportunity } = await supabase
    .from("crm_opportunities")
    .select("id,assigned_employee_id")
    .eq("id", opportunityId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (!opportunity) return "Talep bulunamadı veya bu talebe erişiminiz yok.";
  if (opportunity.assigned_employee_id) return null;
  if (!selectedEmployeeId) return "Bu talebe henüz satış temsilcisi atanmamış. Devam etmeden önce bir satış temsilcisi seçin.";
  const { data: employee } = await supabase
    .from("hr_employees")
    .select("id")
    .eq("id", selectedEmployeeId)
    .eq("organization_id", organizationId)
    .eq("employment_status", "active")
    .eq("can_receive_sales_requests", true)
    .maybeSingle();
  if (!employee) return "Seçilen satış temsilcisi aktif değil veya satış talebi alamıyor.";
  const { data: updated, error } = await supabase
    .from("crm_opportunities")
    .update({ assigned_employee_id: selectedEmployeeId, updated_at: new Date().toISOString() })
    .eq("id", opportunityId)
    .eq("organization_id", organizationId)
    .select("id");
  // RLS engellediğinde güncelleme sessizce 0 satır döner
  if (error || !updated?.length) return "Satış temsilcisi atanamadı. Bu işlem için yetkinizi kontrol edin.";
  return null;
}

export function proposalErrorMessage(message: string) {
  if (message.includes("invalid_payment_plan_type")) {
    return "Seçilen ödeme planı desteklenmiyor. Sayfayı yenileyip tekrar deneyin.";
  }
  if (message.includes("opportunity_not_found")) {
    return "Teklif oluşturulacak talep bulunamadı veya bu talebe erişiminiz yok.";
  }
  if (message.includes("invalid_tax_status")) {
    return "KDV durumu geçersiz.";
  }
  if (message.includes("invalid_amount")) {
    return "Teklif tutarı geçersiz.";
  }
  return "Teklif oluşturulamadı. Bilgileri kontrol edip tekrar deneyin.";
}


/*
  TASLAK SÖZLEŞME BAĞLANTISIZ AÇILIR (02.12.2026).

  Taslağı açan veritabanı işlevi (respond_to_crm_proposal) sözleşmeye bir
  paylaşım anahtarı da yazıyor ve imza sayfası taslağı da imzalatıyor
  (app/sozlesme/[token]: "draft" ve "sent" imzalanabilir). Eskiden bu
  anahtar saklanıp liste "İmza bağlantısı hazır" şeridiyle açılıyordu:
  "Sözleşme oluştur" aslında bağlantı da üretiyordu.

  Artık anahtar silinip özeti, kimsenin bilmediği rastgele bir değerin
  özetiyle değiştiriliyor (sütun boş bırakılamıyor ve tekil). Taslak hiçbir
  bağlantıyla açılamaz; bağlantıyı personel taslağı inceledikten sonra
  "Sözleşme linki oluştur" ile üretir (sozlesme-gonderim-actions.ts).
  Yalnızca TASLAK etkilenir: gönderilmiş bir sözleşmenin bağlantısına
  dokunulmaz.
*/
export async function taslakBaglantisiniKapat(
  supabase: Awaited<ReturnType<typeof getPanelContext>>["supabase"],
  organizationId: string,
  contractId: string,
) {
  const { createHash, randomBytes } = await import("node:crypto");
  const { error } = await supabase
    .from("crm_contracts")
    .update({ share_token: null, access_token_hash: createHash("sha256").update(randomBytes(32)).digest("hex") })
    .eq("id", contractId)
    .eq("organization_id", organizationId)
    .eq("status", "draft");
  if (error) throw new Error("Taslak sözleşmenin bağlantısı kapatılamadı: " + error.message);
}

/*
  ÇİFT GÖNDERİM TASLAK ÜRETMESİN (02.12.2026). "Direkt sözleşme"
  formunun düğmesi gönderilirken kapanıyor, ama ağ yavaşken yeniden deneme
  ya da iki sekme aynı talepten ikinci bir teklif + sözleşme açıyordu.
  Aynı talepte aynı kişinin son iki dakikada açtığı, aynı başlık ve
  tutardaki TASLAK varsa yenisi açılmaz, o açılır.
*/
export async function yeniTaslakSozlesme(
  supabase: Awaited<ReturnType<typeof getPanelContext>>["supabase"],
  organizationId: string,
  girdi: { opportunityId: string; title: string; amount: number; userId: string },
): Promise<string | null> {
  const ikiDakikaOnce = new Date(Date.now() - 2 * 60_000).toISOString();
  const { data, error } = await supabase
    .from("crm_contracts")
    .select("id")
    .eq("organization_id", organizationId)
    .eq("opportunity_id", girdi.opportunityId)
    .eq("status", "draft")
    .eq("title", girdi.title)
    .eq("amount", girdi.amount)
    .eq("created_by", girdi.userId)
    .gte("created_at", ikiDakikaOnce)
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw new Error("Taslak sözleşmeler okunamadı: " + error.message);
  return (data?.[0]?.id as string | undefined) ?? null;
}
