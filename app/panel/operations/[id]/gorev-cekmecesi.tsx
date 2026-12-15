import type { CSSProperties } from "react";
import { tarihleriDagit } from "@/lib/tarih-dagitimi";
import { asamalaraBol, gorevRozeti, type StepStatus } from "@/lib/is-adimlari";
import { formatPersonName } from "@/lib/format-name";
import { initials } from "@/lib/table-format";
import { distributeStepDates } from "../actions";
import { GorevListesi, type GorevSatiri } from "./gorev-listesi";
import "../../components/ui/ilerleme-cubugu.css";
import "./detail.css";
import "../../components/kayit-formu.css";

/*
  GÖREVLER ÇEKMECESİNİN İÇERİĞİ (08.12.2026). İş detayının Görevler
  çekmecesi ile İşler listesinin "Aşamayı güncelle" çekmecesi AYNI
  içeriği çiziyor: ilerleme, tarihleri dağıt ve görev listesi (tamamlama,
  durum, termin, sorumlu — gorev-listesi.tsx). Eskiden içerik detay
  sayfasının içine yazılıydı; listede aşama adlarının ayrı bir radyo
  listesi vardı (moveWorkflowToStage) ve görev işlemleri yalnızca
  detaydan yapılabiliyordu. Görev satırının biçimi de burada tek yerde
  (gorevSatirlariKur): iki çağıran aynı satırı çizsin.

  Sunucu bileşeni; yetki bayrakları çağırandan gelir ve son söz yine
  sunucu işlemlerinde (operations/actions.ts) ve RLS'te.
*/

import { sorumluRolAdi } from "@/lib/is-akisi";

const TZ = "Europe/Istanbul";

export type GorevAdimi = {
  id: string; title: string; is_completed: boolean; sort_order: number;
  completed_at: string | null; completed_by: string | null; due_date: string | null;
  status: StepStatus; assigned_employee_id: string | null; phase_title: string | null;
  /* İş akışından gelen sorumlu rol ve zorunluluk (20261212235711); eski sorgularda yok. */
  sorumlu_rol?: string | null; zorunlu?: boolean | null;
};

const formatDate = (value?: string | null, withTime = false) =>
  value
    ? new Intl.DateTimeFormat("tr-TR", withTime ? { timeZone: TZ, dateStyle: "medium", timeStyle: "short" } : { timeZone: TZ, dateStyle: "long" }).format(
        new Date(value.includes("T") ? value : `${value}T12:00:00`),
      )
    : "—";

/**
 * Görev satırları: tarih ve ad biçimi sunucuda. `steps` sıralı gelmeli
 * (sort_order). `kisiAdlari` tamamlayan kullanıcıların adları.
 */
export function gorevSatirlariKur(
  steps: GorevAdimi[],
  { calisanAdlari, kisiAdlari, bugun }: { calisanAdlari: Map<string, string>; kisiAdlari: Map<string, string>; bugun: string },
): GorevSatiri[] {
  const grupBaslari = new Map<string, { no: number | null; baslik: string; biten: number; toplam: number }>();
  for (const grup of asamalaraBol(steps)) {
    if (!grup.baslik) continue;
    grupBaslari.set(grup.adimlar[0].id, {
      no: grup.no,
      baslik: grup.baslik,
      biten: grup.adimlar.filter((adim) => adim.is_completed).length,
      toplam: grup.adimlar.length,
    });
  }
  const kisaGun = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "numeric", month: "short" });
  const siradaki = steps.find((step) => !step.is_completed) ?? null;
  return steps.map((step, sira) => {
    const sorumluAdi = step.assigned_employee_id ? calisanAdlari.get(step.assigned_employee_id) ?? null : null;
    const rozet = gorevRozeti(step, bugun);
    return {
      id: step.id,
      no: sira + 1,
      baslik: step.title,
      tamam: step.is_completed,
      tamamBilgi: step.is_completed
        ? `Tamamlandı · ${formatDate(step.completed_at, true)}${step.completed_by ? ` · ${kisiAdlari.get(step.completed_by) ?? "Ekip üyesi"}` : ""}`
        : null,
      sorumluId: step.assigned_employee_id,
      sorumluAd: sorumluAdi ? formatPersonName(sorumluAdi) : null,
      sorumluBas: sorumluAdi ? initials(sorumluAdi) : null,
      termin: step.due_date,
      terminKisa: step.due_date ? kisaGun.format(new Date(`${step.due_date}T12:00:00`)) : null,
      terminUzun: step.due_date ? formatDate(step.due_date) : null,
      rozet: { etiket: rozet.etiket, ton: rozet.ton },
      siradaki: step.id === siradaki?.id,
      asama: grupBaslari.get(step.id) ?? null,
      rolAd: sorumluRolAdi(step.sorumlu_rol ?? null),
      zorunlu: Boolean(step.zorunlu),
    };
  });
}

export function GorevCekmecesiIcerik({
  workflow,
  steps,
  satirlar,
  calisanlar,
  terminDuzenler,
  atayabilir,
  saltOkunur = false,
}: {
  workflow: { id: string; start_date: string | null; due_date: string | null };
  steps: GorevAdimi[];
  satirlar: GorevSatiri[];
  calisanlar: { id: string; ad: string }[];
  /** Termin ve tarih dağıtımı: yönetici ya da sorumlu, arşivde değil. */
  terminDuzenler: boolean;
  /** Görev sorumlusu atama: operations.gorev.ata, arşivde değil. */
  atayabilir: boolean;
  /** Satış temsilcisinin takip görünümü: görev tamamlanamaz (08.12.2026). */
  saltOkunur?: boolean;
}) {
  const completedCount = steps.filter((step) => step.is_completed).length;
  const progress = steps.length ? Math.round((completedCount / steps.length) * 100) : 0;
  const dagitim = tarihleriDagit(steps, { baslangic: workflow.start_date, termin: workflow.due_date });
  return (
    <div className="opd-gc">
      {/*
        TEK SATIR İLERLEME (07.12.2026): sayı · ince çubuk · yüzde.
        Eskiden iki satırdı (sayı ve yüzde üstte, çubuk altta).
      */}
      <div className="opd-gc-ilerleme">
        <span><b>{completedCount} / {steps.length}</b> tamamlandı</span>
        <div className="opd-bar" aria-hidden="true"><i style={{ "--p": `${progress}%` } as CSSProperties} /></div>
        <strong>%{progress}</strong>
      </div>
      {/*
        TARİHLERİ DAĞIT. Canlıda işlerin hiçbirinde aşama tarihi
        yoktu; tek tek girmek iş başına sekiz giriş demek ve kimse
        yapmıyordu. Elle girilmiş tarihler çapa olarak korunuyor.
        Dağıtılacak ya da atlanan aşama yoksa kutu çizilmez.
        07.12.2026: açıklama tek cümleye indi, düğme aynı satırda;
        ayrıntı (takvim aralığı, korunan tarihler) düğmenin
        title'ında. Eskiden üç satırlık mavi bir kutuydu.
      */}
      {/* steps.length > 0: eskiden "steps.length &&" görevsiz işte ekrana 0 yazdırabilirdi. */}
      {terminDuzenler && steps.length > 0 && (dagitim.atamalar.length || dagitim.atlanan) ? (
        <div className="opd-gc-dagit">
          {dagitim.atamalar.length ? (
            <>
              <p>
                <b>{dagitim.atamalar.length} aşama tarihsiz</b>
                {dagitim.atlanan ? ` · ${dagitim.atlanan} aşamanın aralığı yok` : ""}
              </p>
              <form action={distributeStepDates}>
                <input type="hidden" name="workflow_id" value={workflow.id} />
                <button
                  type="submit"
                  className="panel-secondary"
                  title={`${workflow.start_date ? `${formatDate(workflow.start_date)} – ` : ""}${formatDate(workflow.due_date)} takvimine dağıtılır; girilmiş tarihler korunur.`}
                >Tarihleri dağıt</button>
              </form>
            </>
          ) : (
            <p>
              <b>{dagitim.atlanan} aşama tarihsiz</b>
              {workflow.due_date ? " · dağıtmak için işin başlangıç tarihini girin" : " · dağıtmak için önce teslim tarihini girin"}
            </p>
          )}
        </div>
      ) : null}
      {steps.length ? (
        <GorevListesi
          gorunum="cekmece"
          satirlar={satirlar}
          workflowId={workflow.id}
          terminDuzenler={terminDuzenler}
          atayabilir={atayabilir}
          calisanlar={calisanlar}
          saltOkunur={saltOkunur}
        />
      ) : (
        <p className="opd-empty">Henüz görev yok. Görevler çalışma türünün listesinden gelir; “Türü değiştir” ile seçilir.</p>
      )}
    </div>
  );
}
