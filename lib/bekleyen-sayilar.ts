import type { SupabaseClient } from "@supabase/supabase-js";
import { TALEP_ACIK_ASAMALARI } from "@/lib/talep-asamalari";
import { buHaftaAraligi } from "@/lib/operasyon-termin";

/*
  BEKLEYEN İŞ SAYILARI — tek yerde (03.12.2026). CRM Genel Bakış'ın üç
  kartı ve ana ekranın dört kartı bunu okuyor; eskiden sorgular CRM
  sayfasının içindeydi ve ana ekran ikinci bir kopya yazacaktı.

  KARTIN SAYISI GİDİLEN LİSTENİN SAYISIDIR (AGENTS.md "Liste sayfaları"):
  her sayı, bağlantısının açtığı listenin okuduğu kaynaktan ve AYNI
  süzgeçle sayılır. Yetki ayrıca uygulanmıyor çünkü kaynaklar
  security_invoker / çağıranın oturumu: kullanıcı yalnızca listede
  görebildiği kaydı sayar (kısıtlı satışçı kendi taleplerini).

  Okunamayan sayı `null` döner, 0 DEĞİL: kart "Yüklenemedi" yazar
  (AGENTS.md "Okunamayan sorgu denetimi").
*/
export type BekleyenSayi = { sayi: number | null; hata: string | null };

const sonuc = ({ count, error }: { count: number | null; error: { message: string } | null }): BekleyenSayi =>
  error ? { sayi: null, hata: error.message } : { sayi: count ?? 0, hata: null };

/** Bağlantılar: sayının geldiği süzülmüş listeler. */
export const BEKLEYEN_LISTELER = {
  talep: "/panel/crm",
  teklif: "/panel/crm/proposals?status=sent",
  sozlesme: "/panel/crm/contracts?status=sent",
  teslim: "/panel/operations/isler?termin=bu-hafta",
  geciken: "/panel/operations/isler?termin=geciken",
} as const;

export async function crmBekleyenSayilari(supabase: SupabaseClient, organizationId: string) {
  const [talep, teklif, sozlesme] = await Promise.all([
    /* Talepler listesinin varsayılan (Aktif) görünümü: süzgeçsiz crm_talep_suz + açık aşamalar. */
    supabase.rpc("crm_talep_suz", { p_org: organizationId, p_desen: null, p_telefon: null, p_temsilci: null }, { count: "exact" })
      .select("id").in("stage", [...TALEP_ACIK_ASAMALARI]).range(0, 0),
    /* Teklifler → "Gönderildi" grubu (süresi dolan gönderilmiş teklif listede ayrı grupta). */
    supabase.from("crm_teklif_liste").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).eq("teklif_grubu", "sent"),
    /* Sözleşmeler → "Gönderildi" grubu. */
    supabase.from("crm_sozlesme_liste").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).eq("sozlesme_grubu", "sent"),
  ]);
  return { talep: sonuc(talep), teklif: sonuc(teklif), sozlesme: sonuc(sozlesme) };
}

/*
  Bu hafta teslim: işler listesinin ?termin=bu-hafta süzgeci — süzgeçsiz
  operasyon_is_suz (iptal/arşiv hariç), tamamlanmamış, termini bugünden
  pazara (buHaftaAraligi).
*/
export async function buHaftaTeslimSayisi(supabase: SupabaseClient, organizationId: string, bugun: string): Promise<BekleyenSayi> {
  const { bas, son } = buHaftaAraligi(bugun);
  return sonuc(await supabase.rpc("operasyon_is_suz", { p_org: organizationId, p_desen: null, p_sorumlu: null }, { count: "exact" })
    .select("id").neq("status", "completed").not("due_date", "is", null).gte("due_date", bas).lte("due_date", son).range(0, 0));
}

/*
  Geciken işler (03.12.2026, ana ekran · Yaklaşan teslimler başlığı): işler
  listesinin ?termin=geciken süzgeci — süzgeçsiz operasyon_is_suz (iptal/arşiv
  hariç), tamamlanmamış, termini bugünden önce. Ana ekrandan Operasyon kartı
  kalktığında gecikmiş işler ana ekranda hiç görünmeyecekti: Yaklaşan teslimler
  bilerek yalnızca bugün ve sonrasını listeliyor.
*/
export async function gecikenIsSayisi(supabase: SupabaseClient, organizationId: string, bugun: string): Promise<BekleyenSayi> {
  return sonuc(await supabase.rpc("operasyon_is_suz", { p_org: organizationId, p_desen: null, p_sorumlu: null }, { count: "exact" })
    .select("id").neq("status", "completed").not("due_date", "is", null).lt("due_date", bugun).range(0, 0));
}
