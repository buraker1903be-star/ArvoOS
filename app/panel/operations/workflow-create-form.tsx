import { getPanelContext } from "@/lib/panel-context";
import { YeniIsFormu, type YeniIsPersoneli, type YeniIsTuru } from "./yeni-is-formu";
import "./operations.css";

// "Yeni iş" formu (İşler ve Pano ortak). Sunucu bileşeni: sorumlu listesi ve
// çalışma türleri burada okunur; form (Talep Girişi düzeni) istemcide.
export async function WorkflowCreateForm() {
  const { supabase, membership } = await getPanelContext();
  const [{ data }, { data: turData }] = await Promise.all([
    supabase.from("hr_employees").select("id,full_name").eq("organization_id", membership.organization_id).eq("employment_status", "active").order("full_name"),
    supabase.from("organization_step_template_sets").select("code,name,is_default").eq("organization_id", membership.organization_id).eq("is_active", true).order("sort_order").order("code"),
  ]);
  return <YeniIsFormu employees={(data ?? []) as YeniIsPersoneli[]} turler={(turData ?? []) as YeniIsTuru[]} />;
}
