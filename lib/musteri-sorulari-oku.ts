import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hizmeteUyanSablonlar, soruTuruMu, sorulariCoz, type MusteriSorusu, type SoruSablonu } from "@/lib/musteri-sorulari";

/*
  Sözleşmenin müşteri sorularını panelde okur (RLS: talebi görebilen ya da
  işi yürüten — private.arvo_musteri_sorusu_gorebilir). Okuma düşerse hata
  fırlatılır: "soru yok" demek, satışçıya cevap bekleyen soruları
  görmeden işi devrettirir.
*/
export async function sozlesmeSorulariniOku(supabase: SupabaseClient, organizationId: string, sozlesmeId: string): Promise<MusteriSorusu[]> {
  const { data, error } = await supabase.from("musteri_sorulari")
    .select("id,soru,tur,secenekler,durum,cevap,yanit_at,created_at,kaynak,soran_ad")
    .eq("organization_id", organizationId).eq("contract_id", sozlesmeId)
    .order("created_at").order("id");
  if (error) throw new Error("Müşteri soruları okunamadı: " + error.message);
  return sorulariCoz(data ?? []);
}

/** Sözleşmenin hizmetine uyan etkin şablonlar (soru gönderme çekmecesi). */
export async function hizmetSablonlariniOku(supabase: SupabaseClient, organizationId: string, hizmetAdi: string | null): Promise<SoruSablonu[]> {
  const { data, error } = await supabase.from("musteri_soru_sablonlari")
    .select("id,hizmet_adi,soru,tur,secenekler,sira,aktif")
    .eq("organization_id", organizationId).eq("aktif", true).order("sira");
  if (error) throw new Error("Soru şablonları okunamadı: " + error.message);
  return hizmeteUyanSablonlar(((data ?? []) as SoruSablonu[]).filter((s) => soruTuruMu(s.tur)), hizmetAdi);
}
