import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { formSecenekleri } from "@/lib/hizmet-turleri";
import { PanelDrawer } from "./components/panel-drawer";
import { TALEP_CEKMECESI_OLAYI, TalepCekmecesi } from "./crm/talep-cekmecesi";
/* Talep formunun düzen kuralları (.crm-create, .req, .wide) — çekmece bu rotada da çizildiği için (AGENTS.md: sınıfın CSS'i rotaya kendi importuyla girer). */
import "./crm/crm.css";
import "./ana-ekran-eylemleri.css";

/*
  ANA EKRAN BAŞLIK EYLEMLERİ (03.12.2026, onaylı AkademikMerkez mockup'ının
  başlık düzeni: solda başlık, sağda ikincil + birincil düğme).

  Eskiden ana ekranın başlığında düğme yoktu: "+ Yeni talep" yalnızca
  Talepler kartının boş durumunda ve telefondaki Bugün panelinde, ikisi de
  /panel/crm?yeni=talep adresine gidip formu orada açıyordu; "Kuruluma devam
  et" kurulum kartının içindeydi.

  • Yeni talep (birincil): CRM'i gören ve modülü açık olan kullanıcıya —
    createOpportunity'nin sunucu kapısıyla (crmContext) aynı kural. Talepler
    sayfasındaki ÇEKMECENİN KENDİSİNİ açar (TalepCekmecesi + RequestEntryForm);
    ikinci bir form yazılmadı, kurallar tek yerde kalıyor.
  • Kuruluma devam et (ikincil): kurulum eksikken ve kullanıcı kurulumu
    yönetebiliyorsa (settings.kurulum.yonet), ilk eksik zorunlu adıma.
    Kurulum bitince düğme de ilerleme kartı da kalkar (page.tsx, showSetup).
*/

type SalesRepresentative = { id: string; full_name: string; job_title: string | null; user_id: string | null };

/*
  Çekmecenin formu için gereken veri: Talepler sayfasındaki okumalarla AYNI
  süzgeçler (crm/page.tsx) — aktif ve talep alabilen personel, akademik
  aşama, çalışma türleri, kurumun hizmet türleri. Okunamayan bir parça
  formu düşürmez: temsilci listesi boş kalırsa form "otomatik atama"yla
  çalışıyor, hizmet türü listesi varsayılana iniyor. Hata yine de günlüğe.
*/
export async function talepFormuVerisi(supabase: SupabaseClient, organizationId: string) {
  const [personel, asamalar, turler, hizmet] = await Promise.all([
    supabase.from("hr_employees").select("id,full_name,job_title,user_id")
      .eq("organization_id", organizationId).eq("employment_status", "active").eq("can_receive_sales_requests", true).order("full_name"),
    supabase.from("organization_crm_stages").select("code").eq("organization_id", organizationId).eq("is_active", true),
    // "*": hizmet_turleri (20261013104639) migration'dan önce yoksa sorgu düşmesin (crm/page.tsx ile aynı).
    supabase.from("organization_step_template_sets").select("*").eq("organization_id", organizationId).eq("is_active", true).order("sort_order").order("code"),
    kurumHizmetTurleri(supabase, organizationId),
  ]);
  const hatalar = [personel.error && `personel: ${personel.error.message}`, asamalar.error && `aşamalar: ${asamalar.error.message}`, turler.error && `çalışma türleri: ${turler.error.message}`, hizmet.hata && `hizmet türleri: ${hizmet.hata}`].filter(Boolean);
  if (hatalar.length) console.error("[panel] ana ekran talep formu verisi eksik", { organizationId, hatalar });
  return {
    representatives: (personel.data ?? []) as SalesRepresentative[],
    academicMode: ((asamalar.data ?? []) as { code: string }[]).some((s) => s.code === "academic_review"),
    calismaTurleri: ((turler.data ?? []) as { code: string; name: string; is_default: boolean; hizmet_turleri?: string[] | null }[])
      .map((t) => ({ code: t.code, name: t.name, is_default: t.is_default, hizmet_turleri: t.hizmet_turleri ?? [] })),
    hizmetTurleri: formSecenekleri(hizmet.liste),
  };
}

export function AnaEkranEylemleri({ kurulumHref, talep }: {
  /** İlk eksik zorunlu kurulum adımı; yalnızca kurulum eksik ve kullanıcı yetkiliyse dolu. */
  kurulumHref: string | null;
  /** Yeni talep çekmecesinin verisi; kullanıcı talep giremiyorsa null. */
  talep: (Awaited<ReturnType<typeof talepFormuVerisi>> & { canAssign: boolean; sorgulayabilir: boolean }) | null;
}) {
  if (!kurulumHref && !talep) return null;
  return (
    <>
      {kurulumHref ? <Link className={dugmeSinifi({ tur: "ikincil", ek: "dash-kurulum-devam" })} href={kurulumHref}>Kuruluma devam et</Link> : null}
      {talep ? (
        <PanelDrawer
          triggerLabel="Yeni talep"
          triggerClassName={dugmeSinifi({ ek: "dash-yeni-talep" })}
          title={talep.academicMode ? "Talep Girişi" : "Yeni talep"}
          yerlesim="sag"
          acmaOlayi={TALEP_CEKMECESI_OLAYI}
        >
          <TalepCekmecesi
            sorgulayabilir={talep.sorgulayabilir}
            academicMode={talep.academicMode}
            salesRepresentatives={talep.representatives}
            canAssign={talep.canAssign}
            calismaTurleri={talep.calismaTurleri}
            hizmetTurleri={talep.hizmetTurleri}
          />
        </PanelDrawer>
      ) : null}
    </>
  );
}
