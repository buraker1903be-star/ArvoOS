"use client";

import { useState } from "react";
import { Dugme } from "@/app/panel/components/ui";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { formatPersonName } from "@/lib/format-name";
import { assignWorkflow, moveWorkflowToStage, setWorkflowDueDate, setWorkflowStatus } from "../actions";
import { Cekmece, KayitKarti, VazgecDugmesi, useBaslik, useKayit } from "../../crm/kayit-menusu/kayit-islemleri";
import type { KayitOzeti } from "../../crm/kayit-menusu/tipler";
import "../../components/kayit-formu.css";
import "../../crm/kayit-menusu/kayit-menusu.css";
import "./isler.css";

/*
  İŞLER LİSTESİNİN ORTAK ÇEKMECELERİ (03.12.2026, onaylı İşler mockup'ı).

  CRM listelerindeki kalıp (crm/kayit-menusu/kayit-islemleri.tsx): liste
  başına HER İŞLEM İÇİN BİR çekmece; satırın dişli menüsü ya da sağ tık
  onu işin özetiyle açıyor. Formlar iş detayındakilerle AYNI sunucu
  işlemlerini çağırıyor — yetki, RLS, kayıt geçmişi ve bildirim orada:
    Düzenle          → setWorkflowDueDate + setWorkflowStatus
    Sorumlu değiştir → assignWorkflow (ek sorumlular iş detayında)
    Aşamayı güncelle → moveWorkflowToStage (panodaki sürükle-bırakla aynı plan)
  Liste yerinde yenileniyor: adres değişmediği için arama, süzgeç ve
  sayfa kalıyor.
*/

export type Personel = { id: string; full_name: string; job_title?: string | null };

const DURUMLAR: [string, string][] = [
  ["planned", "Planlandı"],
  ["in_progress", "Devam ediyor"],
  ["blocked", "Beklemede"],
  ["completed", "Tamamlandı"],
  ["cancelled", "İptal"],
];
const TAMAMLANDI = "__tamamlandi__";

const basHarfler = (ad: string) => ad.split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("");

/* ── Düzenle: termin ve durum ─────────────────────────────────────── */

function Duzenle() {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, () => ({ title: "İşi düzenle", description: "Termin tarihini ve işin durumunu güncelleyin. Adımlar, dosyalar ve yazışmalar iş detayında." }));
  if (!kayit) return null;
  return <DuzenleFormu key={sira} kayit={kayit} />;
}

function DuzenleFormu({ kayit }: { kayit: KayitOzeti }) {
  const [durum, setDurum] = useState(kayit.durum ?? "planned");
  return (
    <div className="is-duzenle">
      <div className="wide"><KayitKarti kayit={kayit} /></div>
      <form className="panel-form kayit-formu" action={setWorkflowDueDate}>
        <input type="hidden" name="workflow_id" value={kayit.id} />
        <label className="wide"><span>Termin tarihi</span>
          <TarihSecici className="tsc-kucuk" name="due_date" defaultValue={kayit.termin ?? ""} min={kayit.baslangic ?? undefined} required aria-label="Termin tarihi" />
        </label>
        <div className="wide panel-form-actions kayit-formu-eylem">
          <p>İşin müşteriye teslim edileceği gün.</p>
          <Dugme type="submit">Termini kaydet</Dugme>
        </div>
      </form>
      <form className="panel-form kayit-formu" action={setWorkflowStatus}>
        <input type="hidden" name="workflow_id" value={kayit.id} />
        <label className="wide"><span>Durum</span>
          <select name="status" value={durum} onChange={(o) => setDurum(o.target.value)}>
            {DURUMLAR.map(([deger, ad]) => <option key={deger} value={deger}>{ad}</option>)}
          </select>
        </label>
        <div className="wide panel-form-actions kayit-formu-eylem">
          <VazgecDugmesi />
          <Dugme type="submit" disabled={durum === kayit.durum}>Durumu kaydet</Dugme>
        </div>
      </form>
    </div>
  );
}

/* ── Sorumlu değiştir ─────────────────────────────────────────────── */

function Sorumlu({ personeller }: { personeller: Personel[] }) {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, (k) => k.temsilciId
    ? { title: "Sorumluyu değiştir", description: "İş yeni sorumlunun listesine geçer; ek sorumlular iş detayında." }
    : { title: "Sorumlu ata", description: "İşi yürütecek asıl sorumluyu seçin." });
  if (!kayit) return null;
  return <SorumluFormu key={sira} kayit={kayit} personeller={personeller} />;
}

function SorumluFormu({ kayit, personeller }: { kayit: KayitOzeti; personeller: Personel[] }) {
  const [secili, setSecili] = useState(kayit.temsilciId ?? "");
  return (
    <form className="panel-form kayit-formu temsilci-formu" action={assignWorkflow}>
      <input type="hidden" name="workflow_id" value={kayit.id} />
      <div className="wide">
        <KayitKarti kayit={kayit} alt={<>Mevcut sorumlu: <b>{kayit.temsilciAdi ? formatPersonName(kayit.temsilciAdi) : "Atanmamış"}</b></>} />
      </div>
      <fieldset className="wide temsilci-liste">
        <legend className="os5-etiket">Aktif personel</legend>
        <label className="temsilci-satir" data-secili={secili === "" || undefined}>
          <input type="radio" name="assigned_employee_id" value="" checked={secili === ""} onChange={() => setSecili("")} />
          <span className="temsilci-avatar" aria-hidden="true">—</span>
          <span className="temsilci-ad"><b>Atanmamış</b></span>
        </label>
        {personeller.map((p) => (
          <label key={p.id} className="temsilci-satir" data-secili={secili === p.id || undefined}>
            <input type="radio" name="assigned_employee_id" value={p.id} checked={secili === p.id} onChange={() => setSecili(p.id)} />
            <span className="temsilci-avatar" aria-hidden="true">{basHarfler(p.full_name)}</span>
            <span className="temsilci-ad"><b>{formatPersonName(p.full_name)}</b>{p.job_title ? <small>{p.job_title}</small> : null}</span>
            {p.id === kayit.temsilciId ? <span className="temsilci-mevcut">Mevcut</span> : null}
          </label>
        ))}
      </fieldset>
      <div className="wide panel-form-actions kayit-formu-eylem">
        <VazgecDugmesi />
        <Dugme type="submit" disabled={secili === (kayit.temsilciId ?? "")}>{kayit.temsilciId ? "Sorumluyu değiştir" : "Sorumluyu ata"}</Dugme>
      </div>
    </form>
  );
}

/* ── Aşamayı güncelle ─────────────────────────────────────────────── */

function Asama() {
  const { kayit, sira } = useKayit();
  useBaslik(kayit, () => ({ title: "Aşamayı güncelle", description: "İş seçilen aşamaya taşınır: önceki görevler tamamlanır, seçilen ve sonraki görevler açılır (Aşama panosundaki taşımayla aynı)." }));
  if (!kayit) return null;
  return <AsamaFormu key={sira} kayit={kayit} />;
}

function AsamaFormu({ kayit }: { kayit: KayitOzeti }) {
  const mevcut = kayit.asama ?? TAMAMLANDI;
  const [secili, setSecili] = useState(mevcut);
  const secenekler = [...(kayit.asamalar ?? []).map((ad) => [ad, ad] as const), [TAMAMLANDI, "Tamamlandı (bütün görevler)"] as const];
  return (
    <form className="panel-form kayit-formu temsilci-formu" action={moveWorkflowToStage}>
      <input type="hidden" name="workflow_id" value={kayit.id} />
      <div className="wide">
        <KayitKarti kayit={kayit} alt={<>Güncel aşama: <b>{kayit.asama ?? "Tamamlandı"}</b></>} />
      </div>
      <fieldset className="wide temsilci-liste">
        <legend className="os5-etiket">Aşamalar</legend>
        {secenekler.map(([deger, ad], i) => (
          <label key={deger} className="temsilci-satir" data-secili={secili === deger || undefined}>
            <input type="radio" name="stage" value={deger} checked={secili === deger} onChange={() => setSecili(deger)} />
            <span className="temsilci-avatar" aria-hidden="true">{deger === TAMAMLANDI ? "✓" : i + 1}</span>
            <span className="temsilci-ad"><b>{ad}</b></span>
            {deger === mevcut ? <span className="temsilci-mevcut">Güncel</span> : null}
          </label>
        ))}
      </fieldset>
      <div className="wide panel-form-actions kayit-formu-eylem">
        <VazgecDugmesi />
        <Dugme type="submit" disabled={secili === mevcut}>Aşamayı güncelle</Dugme>
      </div>
    </form>
  );
}

/** İşler listesinin dişli menüsünün açtığı çekmeceler; yalnızca bu sayfada görünebilen işlemlerinki kurulur. */
export function IsIslemleri({ eylemler, personeller }: { eylemler: string[]; personeller: Personel[] }) {
  const var_ = (a: string) => eylemler.includes(a);
  return (
    <>
      {var_("duzenle") ? <Cekmece eylem="duzenle"><Duzenle /></Cekmece> : null}
      {var_("sorumlu") ? <Cekmece eylem="sorumlu"><Sorumlu personeller={personeller} /></Cekmece> : null}
      {var_("asama") ? <Cekmece eylem="asama"><Asama /></Cekmece> : null}
    </>
  );
}
