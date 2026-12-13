import { getPanelContext } from "@/lib/panel-context";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { YeniIsFormu, type YeniIsHizmeti, type YeniIsPersoneli, type YeniIsTuru } from "./yeni-is-formu";
import type { HizmetAlani } from "@/lib/is-akisi";
import "./operations.css";

// "Yeni iş" formu (İşler ve Pano ortak). Sunucu bileşeni: sorumlu listesi,
// çalışma türleri ve hizmet kataloğu burada okunur; form (Talep Girişi
// düzeni) istemcide.
export async function WorkflowCreateForm() {
  const { supabase, membership } = await getPanelContext();
  const [{ data }, { data: turData }, hizmetler, { data: alanData, error: alanHatasi }] = await Promise.all([
    supabase.from("hr_employees").select("id,full_name").eq("organization_id", membership.organization_id).eq("employment_status", "active").order("full_name"),
    // "*": hizmet_turleri eşlemesi eski şemada yoksa form düşmesin (crm/page.tsx ile aynı).
    supabase.from("organization_step_template_sets").select("*").eq("organization_id", membership.organization_id).eq("is_active", true).order("sort_order").order("code"),
    kurumHizmetTurleri(supabase, membership.organization_id),
    supabase.from("organization_hizmet_alanlari").select("id,hizmet_adi,etiket,tur,secenekler,zorunlu,sira").eq("organization_id", membership.organization_id).order("sira"),
  ]);
  /* Alan tablosu yoksa (20261212235711 uygulanmadı) hizmet yine seçilir, alan sorulmaz; sunucu da aynı tabloyu okur. */
  if (alanHatasi) console.error("[yeni-is] hizmet alanları okunamadı", alanHatasi.message);
  const turler = (turData ?? []) as (YeniIsTuru & { hizmet_turleri?: string[] | null })[];
  const alanlar = (alanData ?? []) as (HizmetAlani & { hizmet_adi: string })[];
  const hizmetListesi: YeniIsHizmeti[] = hizmetler.liste.map((ad) => ({
    ad,
    akis: turler.find((t) => (t.hizmet_turleri ?? []).some((h) => h.toLocaleLowerCase("tr") === ad.toLocaleLowerCase("tr")))?.code ?? null,
    alanlar: alanlar.filter((a) => a.hizmet_adi === ad),
  }));
  return <YeniIsFormu employees={(data ?? []) as YeniIsPersoneli[]} turler={turler.map(({ code, name, is_default }) => ({ code, name, is_default }))} hizmetler={hizmetListesi} />;
}
