import type { SupabaseClient } from "@supabase/supabase-js";
import { kisiAdlari } from "@/lib/kisi-adlari";
import { formatPersonName } from "@/lib/format-name";

/*
  LİSTELERİN EKLENEBİLİR SÜTUNLARININ VERİSİ (02.12.2026). Yalnızca o
  sayfadaki kayıtlar için ve yalnızca sütun görünürse okunuyor (sayfa
  çağırırken karar veriyor).

  YORUM SAYISI VE SON YAZAN, kullanıcının KENDİ oturumuyla okunan kurum
  içi yorumlardan: RLS'in göstermediği yorum sayılmıyor, kısıtlı
  satışçının gördüğü sayı kendi görebildiği zincirle aynı. Yorum zinciri
  fırsat (talep) başına; teklif ve sözleşme de kendi talebinin zincirini
  gösteriyor (detaydaki Yorumlar sekmesiyle aynı kural).

  Kullanıcıya özel "okunmamış" bilgisi sunucuda tutulmuyor (görüldü
  bilgisi tarayıcıda, kanal-dugmesi.tsx); bu yüzden "Okunmamış yorumlar"
  sütunu eklenmedi — uydurulmuş bir sayı yanlış güven verirdi.
*/
export type YorumOzeti = { sayi: number; sonYazan: string | null; sonAn: string | null };

export async function yorumOzetleri(supabase: SupabaseClient, organizationId: string, firsatIdleri: string[]): Promise<Map<string, YorumOzeti>> {
  const sonuc = new Map<string, YorumOzeti>();
  const idler = [...new Set(firsatIdleri.filter(Boolean))];
  if (!idler.length) return sonuc;
  /* Sınırsız okuma BİLEREK: sayı bir sayfa satırının bütün yorumları (en
     çok sayfa boyu kadar talep); limit koymak sayıyı sessizce kesmek olurdu. */
  const { data, error } = await supabase
    .from("crm_internal_comments")
    .select("opportunity_id,created_by,created_at")
    .eq("organization_id", organizationId)
    .in("opportunity_id", idler)
    .order("created_at", { ascending: false });
  if (error) throw new Error("Kurum içi yorum sayıları okunamadı: " + error.message);
  const satirlar = (data ?? []) as { opportunity_id: string; created_by: string; created_at: string }[];
  const adlar = await kisiAdlari(supabase, organizationId, satirlar.map((s) => s.created_by));
  for (const s of satirlar) {
    const var_ = sonuc.get(s.opportunity_id);
    if (var_) var_.sayi += 1;
    else sonuc.set(s.opportunity_id, { sayi: 1, sonYazan: adlar.get(s.created_by) ?? null, sonAn: s.created_at });
  }
  return sonuc;
}

/** Personel kimliği → tam ad (takip sorumlusu). Pasif personel de dahil: hatırlatıcı onda kalmış olabilir. */
export async function personelAdlari(supabase: SupabaseClient, organizationId: string, idler: string[]): Promise<Map<string, string>> {
  const tekil = [...new Set(idler.filter(Boolean))];
  if (!tekil.length) return new Map();
  const { data, error } = await supabase.from("hr_employees").select("id,full_name").eq("organization_id", organizationId).in("id", tekil);
  if (error) throw new Error("Takip sorumluları okunamadı: " + error.message);
  return new Map(((data ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, formatPersonName(p.full_name) || p.full_name]));
}
