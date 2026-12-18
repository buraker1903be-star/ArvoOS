"use client";

import Link from "next/link";
import "@/app/panel/components/ui/os5-bilesenler.css";
import { useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Dugme } from "../components/ui";
import { kayitIslemOlayi, type KayitOzeti } from "../crm/kayit-menusu/tipler";
import "./genel-bakis.css";

/*
  OPERASYON GENEL BAKIŞ — İSTEMCİ PARÇALARI (08.12.2026).

  TekrarDene: kartın okuması düştüğünde yalnızca sayfayı sunucudan yeniden
  ister (router.refresh); adres ve açık çekmece yerinde kalır. Eskiden
  genel bakışta bir okuma düşünce ya bütün sayfa hata ekranına gidiyordu
  ya da kart "yok" diyordu; artık kart kendi hatasını ve çaresini söylüyor.

  SorumluAtaDugmesi: İşler listesindeki dişli menüsüyle AYNI çekmeceyi
  açar (is-islemleri.tsx → Cekmece eylem="sorumlu"; olay
  crm-kayit-islemi:sorumlu, ayrıntıda işin özeti). Form ve sunucu işlemi
  (setWorkflowAssignees: yetki + RLS) orada; burada ikinci bir atama
  formu yazılmadı.

  TerminSekmeleri: Geciken / Yaklaşan. İki liste de sunucuda çiziliyor,
  sekme yalnızca hangisinin görüneceğini seçiyor; "Tümünü gör" seçili
  sekmenin süzgecini açıyor.
*/

export function TekrarDene({ etiket }: { etiket: string }) {
  const router = useRouter();
  const [bekliyor, basla] = useTransition();
  return (
    <Dugme tur="ikincil" boyut="sik" yukleniyor={bekliyor} aria-label={`${etiket}: tekrar dene`} onClick={() => basla(() => router.refresh())}>
      Tekrar dene
    </Dugme>
  );
}

export function SorumluAtaDugmesi({ kayit }: { kayit: KayitOzeti }) {
  return (
    <Dugme tur="ikincil" boyut="sik" className="ogb-ata" aria-label={`${kayit.no}: sorumlu ata`}
      onClick={() => window.dispatchEvent(new CustomEvent(kayitIslemOlayi("sorumlu"), { detail: kayit }))}>
      Sorumlu ata
    </Dugme>
  );
}

type TerminSekmesi = { kimlik: string; etiket: string; href: string; icerik: ReactNode };

export function TerminSekmeleri({ sekmeler }: { sekmeler: TerminSekmesi[] }) {
  const [secili, setSecili] = useState(sekmeler[0]?.kimlik);
  const dugmeler = useRef<(HTMLButtonElement | null)[]>([]);
  const aktif = sekmeler.find((s) => s.kimlik === secili) ?? sekmeler[0];
  const tus = (olay: KeyboardEvent<HTMLButtonElement>, sira: number) => {
    const adet = sekmeler.length;
    const yeni = olay.key === "ArrowRight" ? (sira + 1) % adet : olay.key === "ArrowLeft" ? (sira - 1 + adet) % adet
      : olay.key === "Home" ? 0 : olay.key === "End" ? adet - 1 : null;
    if (yeni === null) return;
    olay.preventDefault();
    setSecili(sekmeler[yeni].kimlik);
    dugmeler.current[yeni]?.focus();
  };
  return (
    <>
      <header className="ogb-kart-bas">
        <h2 id="ogb-termin-baslik">Termin takibi</h2>
        {aktif ? <Link className="ogb-tumu" href={aktif.href}>Tümünü gör <Ok /></Link> : null}
      </header>
      <div className="os5-sekme-listesi ogb-sekmeler" role="tablist" aria-labelledby="ogb-termin-baslik">
        {sekmeler.map((s, sira) => (
          <button key={s.kimlik} ref={(el) => { dugmeler.current[sira] = el; }} type="button" role="tab" id={`ogb-sekme-${s.kimlik}`}
            aria-selected={s.kimlik === aktif?.kimlik} aria-controls={`ogb-panel-${s.kimlik}`} tabIndex={s.kimlik === aktif?.kimlik ? 0 : -1}
            className="os5-sekme" onClick={() => setSecili(s.kimlik)} onKeyDown={(o) => tus(o, sira)}>
            {s.etiket}
          </button>
        ))}
      </div>
      {sekmeler.map((s) => (
        <div key={s.kimlik} role="tabpanel" id={`ogb-panel-${s.kimlik}`} aria-labelledby={`ogb-sekme-${s.kimlik}`} hidden={s.kimlik !== aktif?.kimlik} className="ogb-sekme-panel">
          {s.icerik}
        </div>
      ))}
    </>
  );
}

export const Ok = () => (
  <svg className="ogb-ok" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
);
