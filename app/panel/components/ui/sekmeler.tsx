"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { icAdresYaz, useKayitIci } from "../kayit-gezinme";
import { SekmeKaydirici } from "./sekme-kaydirici";
import "./os5-bilesenler.css";

/*
  SEKMELER (müşteri paneli, 02.12.2026). Kaynak ArvoLab
  app/_components/ui/sekmeler.tsx (d9ffc05c): WAI-ARIA "tabs" kalıbı —
  yalnızca seçili sekme Tab sırasında (roving tabindex), oklar/Home/End
  dolaşır ve seçer, panel sekmeye aria-labelledby ile bağlı.

  ArvoOS eki — `adresAnahtari`: seçili sekme adreste (?sekme=…) tutulur
  ve history.replaceState ile yazılır (gezinme geçmişine girmez). Detay
  sayfasında bir bölüm kaydedilince sunucu sayfayı yeniden çiziyor; sekme
  durumu istemcide kaldığı için açık sekme korunuyor, sayfa yenilense de
  adresten geri geliyor. Bütün paneller çiziliyor (hidden): sunucunun
  hazırladığı içerik sekme değişince yeniden istenmiyor.
*/
export type Sekme = { kimlik: string; etiket: ReactNode; icerik: ReactNode };

function sekmeTusu(tus: string, sira: number, adet: number): number | null {
  if (adet <= 0) return null;
  if (tus === "ArrowRight" || tus === "ArrowDown") return (sira + 1) % adet;
  if (tus === "ArrowLeft" || tus === "ArrowUp") return (sira - 1 + adet) % adet;
  if (tus === "Home") return 0;
  if (tus === "End") return adet - 1;
  return null;
}

export function Sekmeler({ sekmeler, etiket, baslangic, adresAnahtari, acmaOlayi, className }: {
  sekmeler: Sekme[];
  etiket: string;
  baslangic?: string;
  adresAnahtari?: string;
  /** Bu adla bir window olayı (detail = sekme kimliği) sekmeyi dışarıdan seçer (ör. dişli → "Yorum yap"). */
  acmaOlayi?: string;
  className?: string;
}) {
  const kok = useId();
  const [secili, setSecili] = useState(() => (baslangic && sekmeler.some((s) => s.kimlik === baslangic) ? baslangic : sekmeler[0]?.kimlik));
  const dugmeler = useRef<(HTMLButtonElement | null)[]>([]);
  const sira = Math.max(0, sekmeler.findIndex((s) => s.kimlik === secili));

  /* Kayıt çekmecesinin içindeyse sekme kaydın kendi adresine (kayit_ac) yazılır; arkadaki listenin ?sekme='si ona ait (kayit-gezinme.tsx). */
  const kayitIci = useKayitIci();
  useEffect(() => {
    if (!adresAnahtari || !secili) return;
    const varsayilan = sekmeler[0]?.kimlik;
    icAdresYaz(kayitIci, (adres) => {
      if (secili === varsayilan) adres.searchParams.delete(adresAnahtari);
      else adres.searchParams.set(adresAnahtari, secili);
    });
  }, [adresAnahtari, secili, sekmeler, kayitIci]);

  useEffect(() => {
    if (!acmaOlayi) return;
    const ac = (olay: Event) => {
      const kimlik = (olay as CustomEvent<string>).detail;
      if (sekmeler.some((s) => s.kimlik === kimlik)) setSecili(kimlik);
    };
    window.addEventListener(acmaOlayi, ac);
    return () => window.removeEventListener(acmaOlayi, ac);
  }, [acmaOlayi, sekmeler]);

  const sec = (i: number) => setSecili(sekmeler[i].kimlik);
  const tus = (olay: KeyboardEvent<HTMLDivElement>) => {
    const yeni = sekmeTusu(olay.key, sira, sekmeler.length);
    if (yeni === null) return;
    olay.preventDefault();
    sec(yeni);
    dugmeler.current[yeni]?.focus();
  };

  return (
    <div className={className}>
      <div className="os5-sekme-listesi" role="tablist" aria-label={etiket} onKeyDown={tus}>
        {sekmeler.map((s, i) => (
          <button
            key={s.kimlik}
            ref={(el) => { dugmeler.current[i] = el; }}
            type="button"
            role="tab"
            id={`${kok}-sekme-${s.kimlik}`}
            aria-selected={i === sira}
            aria-controls={`${kok}-panel-${s.kimlik}`}
            tabIndex={i === sira ? 0 : -1}
            className="os5-sekme"
            data-sekme={s.kimlik}
            onClick={() => sec(i)}
          >
            {s.etiket}
          </button>
        ))}
        <SekmeKaydirici />
      </div>
      {sekmeler.map((s, i) => (
        <div
          key={s.kimlik}
          role="tabpanel"
          id={`${kok}-panel-${s.kimlik}`}
          aria-labelledby={`${kok}-sekme-${s.kimlik}`}
          tabIndex={0}
          hidden={i !== sira}
          className="os5-sekme-paneli"
          data-panel={s.kimlik}
        >
          {s.icerik}
        </div>
      ))}
    </div>
  );
}
