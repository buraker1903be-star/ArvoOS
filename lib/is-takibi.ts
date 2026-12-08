import type { SupabaseClient } from "@supabase/supabase-js";

/*
  SATIŞ TEMSİLCİSİNİN İŞ TAKİBİ (08.12.2026, 20261208151500).

  Kullanıcının bir operasyon işindeki kipi:
  - "tam": yönetici, işin sorumlusu ya da ek sorumlusu (arvo_can_access_workflow).
  - "takip": işin bağlı olduğu sözleşmenin satış temsilcisi; salt okunur.
  Haritada olmayan iş kullanıcıya görünmüyor.

  Kip yalnızca ARAYÜZÜ ve kurum düzeyinde RLS'i olan yazmaları (müşteri
  mesajını okundu işaretleme, müşteriye yanıt) yönetir. Görev, termin,
  durum, öncelik ve sorumlu yazmalarını veritabanı zaten reddediyor:
  takip politikaları yalnızca SELECT.

  Eskiden kip diye bir kavram yoktu: işi gören herkes onu yürüten
  kişiydi; satış temsilcisi kendi işini hiç göremiyordu.
*/
export type IsErisimKipi = "tam" | "takip";

/** RPC satırlarını haritaya çevirir; tanımadığı kipi yok sayar (yanlışlıkla yazma hakkı vermesin). */
export function erisimKipleriHaritasi(satirlar: unknown): Map<string, IsErisimKipi> {
  const harita = new Map<string, IsErisimKipi>();
  if (!Array.isArray(satirlar)) return harita;
  for (const satir of satirlar) {
    const { workflow_id: id, kip } = (satir ?? {}) as { workflow_id?: unknown; kip?: unknown };
    if (typeof id !== "string") continue;
    if (kip === "tam" || kip === "takip") harita.set(id, kip);
  }
  return harita;
}

/** Okunamazsa fırlatır: "kip yok" demek takipçiye yazma düğmesi çizmek ya da sorumluya salt okunur sayfa göstermek olur. */
export async function isErisimKipleri(supabase: SupabaseClient, isIdleri: string[]): Promise<Map<string, IsErisimKipi>> {
  const idler = [...new Set(isIdleri.filter(Boolean))];
  if (!idler.length) return new Map();
  const { data, error } = await supabase.rpc("arvo_is_erisim_kipleri", { p_isler: idler });
  if (error) throw new Error("İşteki erişiminiz okunamadı: " + error.message);
  return erisimKipleriHaritasi(data);
}

export async function isErisimKipi(supabase: SupabaseClient, isId: string): Promise<IsErisimKipi | null> {
  return (await isErisimKipleri(supabase, [isId])).get(isId) ?? null;
}
