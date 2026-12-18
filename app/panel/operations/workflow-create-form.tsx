import { getPanelContext } from "@/lib/panel-context";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { akisVerisiOku, hizmetinAlanlari } from "@/lib/is-akisi-oku";
import { YeniIsFormu, type YeniIsHizmeti, type YeniIsPersoneli } from "./yeni-is-formu";
import "./operations.css";

// "Yeni iş" formu (İşler ve Pano ortak). Sunucu bileşeni: sorumlu listesi,
// çalışma türleri, yayımlanmış akışlar ve hizmet kataloğu burada okunur;
// form (Talep Girişi düzeni) istemcide. Akış seçimi CRM devriyle aynı
// kural (lib/is-akisi → akisSec).
export async function WorkflowCreateForm() {
  const { supabase, membership } = await getPanelContext();
  const [{ data }, hizmetler, akis] = await Promise.all([
    supabase.from("hr_employees").select("id,full_name").eq("organization_id", membership.organization_id).eq("employment_status", "active").order("full_name"),
    kurumHizmetTurleri(supabase, membership.organization_id),
    akisVerisiOku(supabase, membership.organization_id),
  ]);
  /* Hizmet listesi okunamazsa varsayılan listeye dönülür (kurumHizmetTurleri); sunucu işlemi aynı listeyle denetler. */
  if (hizmetler.hata) console.error("[yeni-is] hizmet listesi okunamadı", hizmetler.hata);
  const hizmetListesi: YeniIsHizmeti[] = hizmetler.liste.map((ad) => ({ ad, alanlar: hizmetinAlanlari(akis, ad) }));
  return (
    <YeniIsFormu
      employees={(data ?? []) as YeniIsPersoneli[]}
      turler={akis.turler.map(({ code, name, is_default, hizmet_turleri }) => ({ code, name, is_default: Boolean(is_default), hizmet_turleri: hizmet_turleri ?? [] }))}
      yayimlananlar={akis.yayimlananlar}
      hizmetler={hizmetListesi}
    />
  );
}
