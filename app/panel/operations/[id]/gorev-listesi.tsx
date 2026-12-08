"use client";

import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useFormStatus } from "react-dom";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { SimgeTakvim } from "@/app/panel/components/konsol-simgeler";
import { assignStep, setStepDueDate, toggleWorkflowStep } from "../actions";
import { AnindaForm } from "./aninda";
import "./gorev-listesi.css";
import { DurumEtiketi } from "../../components/ui/durum-etiketi";
import { Secici } from "../../components/ui/secici";

/*
  İŞ DETAYI GÖREV LİSTESİ (07.12.2026, kurum sahibinin çizimi).

  Aynı satır iki yerde çiziliyor: Görevler kartında sıradaki görevin
  çevresindeki birkaç satır ("ozet") ve sağdan açılan çekmecede bütün
  liste ("cekmece"). Sütunlar ikisinde de Görev · Sorumlu · Termin ·
  Durum; tamamlama kutusu ikisinde de AYNI sunucu işlemi
  (toggleWorkflowStep), yani kartta ve çekmecede tiklemek aynı şey.

  Eskiden her görev satırında üç anında kaydeden denetim vardı (durum
  seçici, tarih kutusu, sorumlu seçici) ve liste sayfanın sağ sütununu
  boydan boya kaplıyordu. Şimdi:
  - Termin çekmecede bir DÜĞME: tarihe ya da takvim simgesine tıklayınca
    satırın altında "Görev terminini düzenle" penceresi açılıyor; Kaydet
    yalnızca O görevin terminini yazıyor (setStepDueDate — yetki kuralı
    sunucuda aynı: yönetici, işin sorumlusu ya da ek sorumlusu). Tarihi
    olmayan görevde düğmenin yazısı "Tarih gir". Yetkisi olmayan düz
    tarih görür.
  - Durum sütunu salt okunur bir rozet (lib/is-adimlari gorevRozeti):
    gecikme, adımın durumunun önüne geçiyor ve yeni termin kaydedilince
    sayfa yenilenip rozet yeni tarihe göre hesaplanıyor.
  - İşin kendi termini burada değil, başlıktaki "Yeni termin tarihi
    belirle"de.
*/
export type GorevSatiri = {
  id: string;
  no: number;
  baslik: string;
  tamam: boolean;
  /** "Tamamlandı · 4 Ara 2026 14:05 · Deniz Yılmaz" */
  tamamBilgi: string | null;
  sorumluId: string | null;
  sorumluAd: string | null;
  sorumluBas: string | null;
  termin: string | null;
  /** "4 Ara" */
  terminKisa: string | null;
  /** "4 Aralık 2026" (ekran okuyucu ve ipucu) */
  terminUzun: string | null;
  rozet: { etiket: string; ton: string };
  /** Tamamlanmamış ilk görev: satır vurgulu. */
  siradaki: boolean;
  /** Bu görev bir aşamanın ilk göreviyse aşamanın başlığı (yalnızca çekmecede). */
  asama: { no: number | null; baslik: string; biten: number; toplam: number } | null;
};

const CheckIcon = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);

function KaydetDugmesi() {
  const { pending } = useFormStatus();
  return <button className="panel-primary" type="submit" disabled={pending}>{pending ? "Kaydediliyor…" : "Kaydet"}</button>;
}

function TerminPenceresi({ satir, onKapat }: { satir: GorevSatiri; onKapat: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  /* Açılınca odak tarih kutusunda: hemen yazılabilsin, Esc de pencereye ulaşsın. */
  useEffect(() => {
    ref.current?.querySelector<HTMLInputElement>(".tsc input:not([type=hidden]):not([type=date])")?.focus();
  }, []);
  return (
    <div ref={ref} className="opd-gt-pop" role="dialog" aria-label={`${satir.baslik} · görev terminini düzenle`}>
      <form
        action={async (veri) => {
          await setStepDueDate(veri);
          onKapat();
        }}
      >
        <b className="opd-gt-pop-baslik">Görev terminini düzenle</b>
        <input type="hidden" name="step_id" value={satir.id} />
        <TarihSecici className="tsc-kucuk" name="due_date" defaultValue={satir.termin ?? ""} aria-label={`${satir.baslik} termini`} />
        <div className="opd-gt-pop-eylem">
          <button className="panel-secondary" type="button" onClick={onKapat}>Vazgeç</button>
          <KaydetDugmesi />
        </div>
      </form>
    </div>
  );
}

export function GorevListesi({
  satirlar,
  workflowId,
  gorunum,
  terminDuzenler = false,
  atayabilir = false,
  calisanlar = [],
}: {
  satirlar: GorevSatiri[];
  workflowId: string;
  gorunum: "ozet" | "cekmece";
  /** Satırın terminini düzenleyebilir (sayfadaki canEditDue; arşivde kapalı). */
  terminDuzenler?: boolean;
  /** Görevin sorumlusunu atayabilir (operations.gorev.ata; arşivde kapalı). */
  atayabilir?: boolean;
  calisanlar?: { id: string; ad: string }[];
}) {
  const [acikId, setAcikId] = useState<string | null>(null);
  const kok = useRef<HTMLDivElement>(null);
  const cekmece = gorunum === "cekmece";
  /* Pencere kapanınca odak açan tarih düğmesine döner (klavyeyle çalışan kaybolmasın). */
  const kapat = (id: string) => {
    setAcikId(null);
    requestAnimationFrame(() => kok.current?.querySelector<HTMLElement>(`[data-termin-dugme="${id}"]`)?.focus());
  };

  /*
    Esc AÇIK TERMİN PENCERESİNİ kapatır, çekmeceyi değil. Dinleyici
    listenin kökünde: odak pencerenin içinde de, onu açan tarih düğmesinde
    de olabilir (eskiden yalnızca pencerede dinleniyordu ve odak düğmede
    kalınca Esc bütün çekmeceyi kapatıyordu). Açık takvimin Escape'i
    yalnızca takvimi kapatır (tarih-secici preventDefault ediyor).
  */
  const tus = (olay: KeyboardEvent<HTMLDivElement>) => {
    if (olay.key !== "Escape" || !acikId || olay.defaultPrevented) return;
    olay.preventDefault();
    kapat(acikId);
  };

  return (
    <div ref={kok} className="opd-gt" onKeyDown={tus} data-gorunum={gorunum} role="table" aria-label={cekmece ? "Bütün görevler" : "Görev özeti"}>
      <div className="opd-gt-bas" role="row">
        <span role="columnheader">Görev</span>
        <span role="columnheader">Sorumlu</span>
        <span role="columnheader">Termin</span>
        <span role="columnheader">Durum</span>
      </div>
      {satirlar.map((satir) => (
        <Fragment key={satir.id}>
          {cekmece && satir.asama ? (
            <div className="opd-gt-asama" role="row">
              <span role="cell">
                {satir.asama.no ? <i aria-hidden="true">{satir.asama.no}</i> : null}
                <b>{satir.asama.baslik}</b>
                <small>{satir.asama.biten}/{satir.asama.toplam} görev</small>
              </span>
            </div>
          ) : null}
          <div
            className="opd-gt-satir"
            role="row"
            data-gorev={satir.id}
            data-tamam={satir.tamam ? "1" : undefined}
            data-siradaki={satir.siradaki ? "1" : undefined}
            data-ton={satir.rozet.ton}
          >
            <div className="opd-gt-gorev" role="cell">
              <form action={toggleWorkflowStep}>
                <input type="hidden" name="step_id" value={satir.id} />
                <input type="hidden" name="workflow_id" value={workflowId} />
                <input type="hidden" name="is_completed" value={String(!satir.tamam)} />
                <button
                  className="opd-gt-kutu"
                  type="submit"
                  role="checkbox"
                  aria-checked={satir.tamam}
                  aria-label={satir.tamam ? `${satir.baslik} · yeniden aç` : `${satir.baslik} · tamamla`}
                >
                  {satir.tamam ? <CheckIcon /> : null}
                </button>
              </form>
              <span className="opd-gt-ad">
                <b>{cekmece ? `${satir.no}. ` : ""}{satir.baslik}</b>
                {cekmece && satir.tamamBilgi ? <small>{satir.tamamBilgi}</small> : null}
              </span>
            </div>
            <div className="opd-gt-sorumlu" role="cell">
              {cekmece && atayabilir ? (
                <AnindaForm action={assignStep} className="opd-gt-ata">
                  <input type="hidden" name="step_id" value={satir.id} />
                  {/*
                    SORUMLU SEÇİCİ (08.12.2026): panelin ortak seçicisi
                    (components/ui/secici): düğmede odak halkası, seçili
                    satır onay işaretli, liste tarayıcının üst katmanında
                    açıldığı için çekmece gövdesi onu kırpmıyor. Seçim
                    yalnızca bu satırın formunu gönderir (step_id).
                    Eskiden yerel <select>'ti: koyu temada sistemin gri
                    menüsü açılıyor, seçili satır işaretsiz kalıyordu;
                    React 19 form sıfırlaması yüzünden key ile yeniden
                    kuruluyordu. Secici gizli alanı kendisi yönetiyor ve
                    sunucudan gelen yeni değeri izliyor, key gerekmiyor.
                  */}
                  <Secici
                    name="assigned_employee_id"
                    deger={satir.sorumluId ?? ""}
                    etiket={`${satir.baslik} sorumlusu`}
                    secenekler={[{ deger: "", etiket: "Sorumlu yok" }, ...calisanlar.map((c) => ({ deger: c.id, etiket: c.ad }))]}
                    otomatikGonder
                  />
                </AnindaForm>
              ) : satir.sorumluAd ? (
                <>
                  <i className="opd-gt-avatar" aria-hidden="true">{satir.sorumluBas}</i>
                  <span>{satir.sorumluAd}</span>
                </>
              ) : (
                <span className="opd-gt-yok">—</span>
              )}
            </div>
            <div className="opd-gt-termin" role="cell">
              {cekmece && terminDuzenler ? (
                <button
                  className="opd-gt-tarih"
                  type="button"
                  data-termin-dugme={satir.id}
                  data-bos={satir.termin ? undefined : "1"}
                  aria-expanded={acikId === satir.id}
                  aria-label={satir.termin ? `${satir.baslik} termini ${satir.terminUzun} · düzenle` : `${satir.baslik} · tarih gir`}
                  title={satir.terminUzun ?? undefined}
                  onClick={() => setAcikId(acikId === satir.id ? null : satir.id)}
                >
                  <SimgeTakvim boyut={14} />
                  <span>{satir.terminKisa ?? "Tarih gir"}</span>
                </button>
              ) : satir.termin ? (
                <span className="opd-gt-tarih-duz" title={satir.terminUzun ?? undefined}><SimgeTakvim boyut={14} />{satir.terminKisa}</span>
              ) : (
                <span className="opd-gt-yok">—</span>
              )}
            </div>
            <div className="opd-gt-durum" role="cell">
              <DurumEtiketi ton={satir.rozet.ton}>{satir.rozet.etiket}</DurumEtiketi>
            </div>
            {cekmece && acikId === satir.id ? <TerminPenceresi satir={satir} onKapat={() => kapat(satir.id)} /> : null}
          </div>
        </Fragment>
      ))}
    </div>
  );
}

/*
  "Tüm görevleri göster (n)": kartın sağ üstündeki genişletme simgesiyle
  AYNI çekmeceyi açar (PanelDrawer acmaOlayi). İkinci bir çekmece
  yazılmıyor; odak, kaydırma ve Esc davranışı ortak.
*/
export function GorevleriGoster({ olay, toplam }: { olay: string; toplam: number }) {
  return (
    <button className="opd-gt-hepsi" type="button" onClick={() => window.dispatchEvent(new CustomEvent(olay))}>
      Tüm görevleri göster ({toplam})
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
  );
}
