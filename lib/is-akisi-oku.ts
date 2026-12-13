import type { SupabaseClient } from "@supabase/supabase-js";
import { akisSec, type AkisSecimi, type AkisTuru, type HizmetAlani } from "./is-akisi";

/*
  AKIŞ SEÇİMİ İÇİN OKUMA (13.12.2026, 20261213102346). Yeni iş formu, CRM
  Talep Girişi ve Operasyona aktar çekmecesi aynı üç şeyi okur: aktif
  akışlar (hizmet eşlemesiyle), yayımlanmış sürümü olan akışların kodları
  ve hizmete özel alanlar. Kural lib/is-akisi → akisSec (veritabanı ikizi
  public.is_akisi_secimi; iş açılırken asıl karar orada).

  Hata yutulmaz ama ekranı da kapatmaz: okunamayan kısım `hatalar`a yazılır
  ve çağıran ne göstereceğine karar verir. Yayın listesi okunamazsa hiçbir
  akış "yayında" sayılmaz — yanlışlıkla "açılabilir" demek yerine uyarı
  göstermek daha güvenli; veritabanı yine son sözü söyler.
*/
export type AkisVerisi = { turler: AkisTuru[]; yayimlananlar: string[]; sonSurumler: Record<string, number>; alanlar: (HizmetAlani & { hizmet_adi: string })[]; hatalar: string[] };

export async function akisVerisiOku(supabase: SupabaseClient, organizationId: string): Promise<AkisVerisi> {
  const [turSonuc, surumSonuc, alanSonuc] = await Promise.all([
    // "*": hizmet_turleri eşlemesi eski şemada yoksa form düşmesin.
    supabase.from("organization_step_template_sets").select("*").eq("organization_id", organizationId).eq("is_active", true).order("sort_order").order("code"),
    supabase.from("organization_akis_surumleri").select("set_code,surum").eq("organization_id", organizationId),
    supabase.from("organization_hizmet_alanlari").select("id,hizmet_adi,etiket,tur,secenekler,zorunlu,sira").eq("organization_id", organizationId).order("sira"),
  ]);
  const hatalar: string[] = [];
  if (turSonuc.error) hatalar.push("İş akışları okunamadı: " + turSonuc.error.message);
  if (surumSonuc.error) hatalar.push("Akış sürümleri okunamadı: " + surumSonuc.error.message);
  if (alanSonuc.error) hatalar.push("Hizmet alanları okunamadı: " + alanSonuc.error.message);
  if (hatalar.length) console.error("[is-akisi] okuma", hatalar.join(" · "));
  const sonSurumler: Record<string, number> = {};
  for (const v of (surumSonuc.data ?? []) as { set_code: string; surum: number }[]) sonSurumler[v.set_code] = Math.max(sonSurumler[v.set_code] ?? 0, v.surum);
  return {
    turler: (turSonuc.data ?? []) as AkisTuru[],
    yayimlananlar: Object.keys(sonSurumler),
    sonSurumler,
    alanlar: (alanSonuc.data ?? []) as (HizmetAlani & { hizmet_adi: string })[],
    hatalar,
  };
}

export const hizmetinAlanlari = (veri: AkisVerisi, hizmet: string | null | undefined) =>
  hizmet ? veri.alanlar.filter((a) => a.hizmet_adi === hizmet) : [];

export const akisSecimi = (veri: AkisVerisi, hizmet: string | null | undefined, secilenTur: string | null | undefined): AkisSecimi =>
  akisSec({ hizmet, secilenTur, turler: veri.turler, yayimlananlar: veri.yayimlananlar });
