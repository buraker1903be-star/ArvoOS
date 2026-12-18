import type { getPanelContext } from "@/lib/panel-context";
import { istanbulTimestamp } from "@/lib/istanbul-date";
import type { KayitTuru } from "@/lib/crm-takip";

/*
  KAYDA BAĞLI HATIRLATICIYI YAZAN ORTAK ÇEKİRDEK (02.12.2026).

  İki çağıran var: detaydaki "Hatırlatıcı ekle" (takip-actions.ts) ve
  Talep Girişi'ndeki "Takip hatırlatıcısı ekle" (actions.ts,
  createOpportunity). Kural tek yerde kalsın diye buraya alındı: talep
  girişindeki kopya kendi personel/RLS kurallarını yazmaya başlarsa iki
  yol sapar.

  Bu dosya BİLEREK "use server" değil: oradan dışa açılan her işlev
  tarayıcıdan çağrılabilen bir sunucu işlemi olur; bu çekirdek yetki
  kapısını (CRM modülü) çağıranına bırakıyor.

  Kural: hatırlatıcı KULLANICININ KENDİ personel satırına yazılır; kaydın
  fırsatı kullanıcının oturumuyla (RLS) okunur — göremediği kayda bağ
  kuramaz. Kayıt bağının tutarlılığını tetikleyici, kimin yazabileceğini
  restrictive politika denetler (20261202113602).
*/

type Baglam = Pick<Awaited<ReturnType<typeof getPanelContext>>, "supabase" | "membership" | "userId">;

export type HatirlaticiGirdisi = { tur: KayitTuru; kayitId: string; title: string; tarih: string; saat: string; note: string };

/** Başlık ve zamanı denetler; hata metni kullanıcıya gider. Talep girişi bunu talebi yazmadan ÖNCE çağırıyor. */
export function hatirlaticiDenetle(girdi: Pick<HatirlaticiGirdisi, "title" | "tarih" | "saat">) {
  if (girdi.title.length < 2 || girdi.title.length > 160) throw new Error("Hatırlatıcı başlığı 2–160 karakter olmalı.");
  const an = istanbulTimestamp(girdi.tarih, girdi.saat || "09:00");
  if (!an) throw new Error("Hatırlatıcı için geçerli bir tarih ve saat girin.");
  return an;
}

export async function hatirlaticiYaz({ supabase, membership, userId }: Baglam, girdi: HatirlaticiGirdisi) {
  const organizationId = membership.organization_id;
  const an = hatirlaticiDenetle(girdi);
  const note = girdi.note.slice(0, 2000);

  // Kaydın fırsatı (RLS içinde): teklif ve sözleşme fırsatına bağlı.
  const tablo = girdi.tur === "talep" ? "crm_opportunities" : girdi.tur === "teklif" ? "crm_proposals" : "crm_contracts";
  const sutun = girdi.tur === "talep" ? "id" : "opportunity_id";
  const { data: kayit, error: kayitHatasi } = await supabase.from(tablo).select(sutun)
    .eq("organization_id", organizationId).eq("id", girdi.kayitId).maybeSingle();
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
    title: girdi.title,
    note: note || null,
    contact_name: firsat?.customer_name ?? null,
    contact_phone: firsat?.contact_phone ?? null,
    starts_at: an.toISOString(),
    created_by: userId,
    opportunity_id: opportunityId,
    kayit_turu: girdi.tur,
    kayit_id: girdi.kayitId,
  });
  if (error) throw new Error("Hatırlatıcı eklenemedi: " + error.message);
}
