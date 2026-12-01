"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useOdakTuzagi } from "./odak-tuzagi";
import "./panel-drawer.css";

type PanelDrawerProps = {
  triggerLabel: string;
  title: string;
  description?: string;
  /** Başlığın üstündeki küçük etiket. Varsayılan "YENİ KAYIT" idi ve
   *  "Düzenle" gibi pencerelerde yanlış görünüyordu; artık isteğe bağlı. */
  kicker?: string;
  /** Tetikleyici butonun stili (panel-primary / panel-secondary) */
  triggerClassName?: string;
  /** Geniş pencere (960 px): içinde liste ya da tablo olan formlar için (ör. prim ödemesinin iş listesi). */
  genis?: boolean;
  /*
    Masaüstünde pencerenin yeri. "orta" (varsayılan): ortada açılan
    pencere. "sag": sağdan tam yükseklikte açılan çekmece, arkadaki liste
    hafif karartılmış ve okunur kalır (30.11.2026, Talep Girişi). Telefonda
    (≤760 px) ikisi de alttan açılan sayfa; bu seçenek telefonu etkilemez.
  */
  yerlesim?: "orta" | "sag";
  children: ReactNode;
};

const subscribeNothing = () => () => undefined;

/** İçerikte kaydırılmış alanlar ve sayfa konumu (sağ çekmece kapanınca geri yazılır). */
function kaydirmaOku() {
  const alanlar = [...document.querySelectorAll<HTMLElement>(".os-workspace *")]
    .filter((oge) => oge.scrollTop > 0)
    .map((oge) => [oge, oge.scrollTop] as const);
  return { alanlar, sayfa: window.scrollY };
}

// Pencere, düğmenin bulunduğu yerde değil panelin kökünde (.panel-root;
// tema değişkenleri orada) çizilir. Düğmenin üst öğelerinden biri transform,
// filter ya da backdrop-filter taşıyınca position:fixed o öğeye hapsoluyor
// ve pencere görünmez oluyordu ("+ Yeni talep" açılmıyordu).
export function PanelDrawer({ triggerLabel, title, description, kicker, triggerClassName = "panel-primary", genis = false, yerlesim = "orta", children }: PanelDrawerProps) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const pencereRef = useRef<HTMLElement>(null);
  const acilisKaydirmasi = useRef<ReturnType<typeof kaydirmaOku> | null>(null);
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const portalTarget = isClient ? (document.querySelector(".panel-root") ?? document.body) : null;

  // İşlem başarıyla bitince (FlashToast "arvo:action-success" yayar) pencere kapanır
  useEffect(() => {
    if (!open) return;
    const onSuccess = () => setOpen(false);
    window.addEventListener("arvo:action-success", onSuccess);
    return () => window.removeEventListener("arvo:action-success", onSuccess);
  }, [open]);

  /*
    İÇERİKTEN KAPATMA (01.12.2026, Talep Girişi "Vazgeç"). Formun kendi
    düğmesi pencerenin durumuna erişemiyor; pencerenin içinden yayılan
    `panel-drawer-kapat` olayı X ile AYNI yoldan kapatıyor: taslak
    korunuyor, odak açan düğmeye dönüyor (odak-tuzagi), liste kaydırması
    aşağıdaki etkiyle geri yazılıyor.
  */
  useEffect(() => {
    const pencere = pencereRef.current;
    if (!open || !pencere) return;
    const kapat = () => setOpen(false);
    pencere.addEventListener("panel-drawer-kapat", kapat);
    return () => pencere.removeEventListener("panel-drawer-kapat", kapat);
  }, [open]);

  /* Klavye penceredeyken dışarı kaçmasın (components/odak-tuzagi). */
  useOdakTuzagi(open, pencereRef, "panel-drawer-root");

  /*
    ARKADAKİ LİSTENİN KAYDIRMASI KORUNUR (01.12.2026). Sağ çekmece
    açıkken liste daralıyor ve bazı sütunlar çıkıyor (talep-kontrolleri.css);
    satırlar kısalınca tarayıcı kaydırmayı yeni üst sınıra KIRPIYOR ve
    çekmece kapanınca eski yerine dönmüyordu (ölçüldü: 60 → 53 px). Açılışta
    içerikte kaydırılmış alanlar ve sayfa konumu saklanıyor, kapanışta
    yerleşim eski hâline döndükten sonraki karede geri yazılıyor.

    Konum AÇAN TIKLAMADA okunuyor (01.12.2026): etki çizimden sonra
    çalıştığı için o anda liste zaten daralmış ve kaydırma kırpılmış
    oluyordu; kapanışta kırpılmış değer geri yazılıyordu (temiz örnek
    veride ölçüldü: 28 → 24 px). Düğme dışından açılış olursa (yalnızca
    o durumda) etki anındaki değer kullanılıyor.
  */
  useEffect(() => {
    if (!open || yerlesim !== "sag") return;
    const kayit = acilisKaydirmasi.current ?? kaydirmaOku();
    acilisKaydirmasi.current = null;
    const { alanlar, sayfa } = kayit;
    return () => {
      requestAnimationFrame(() => {
        for (const [oge, konum] of alanlar) if (oge.isConnected) oge.scrollTop = konum;
        if (window.scrollY !== sayfa) window.scrollTo({ top: sayfa });
      });
    };
  }, [open, yerlesim]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Açık bir tarih seçicinin Escape'i yalnızca onu kapatır (tarih-secici.tsx).
      if (event.key === "Escape" && !event.defaultPrevented) setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [open]);

  const drawer = (
    <div className={open ? "panel-drawer-root open" : "panel-drawer-root"} aria-hidden={!open} data-yerlesim={yerlesim === "sag" ? "sag" : undefined}>
      <button className="panel-drawer-backdrop" type="button" aria-label="Pencereyi kapat" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />
      {/* tabIndex -1: açılışta odak buraya alınır, ilk Tab pencerenin
          kendi ilk alanına geçer. */}
      <aside ref={pencereRef} tabIndex={-1} className={genis ? "panel-drawer is-genis" : "panel-drawer"} role="dialog" aria-modal="true" aria-labelledby={titleId} inert={!open}>
        <header className="panel-drawer-header">
          <div>{kicker ? <small className="panel-kicker">{kicker}</small> : null}<h2 id={titleId}>{title}</h2>{description ? <p>{description}</p> : null}</div>
          <button className="panel-drawer-close" type="button" aria-label="Kapat" onClick={() => setOpen(false)}>×</button>
        </header>
        <div className="panel-drawer-body">{children}</div>
      </aside>
    </div>
  );

  return <>
    <button className={triggerClassName} type="button" onClick={() => { if (yerlesim === "sag") acilisKaydirmasi.current = kaydirmaOku(); setOpen(true); }}>{triggerLabel}</button>
    {portalTarget ? createPortal(drawer, portalTarget) : null}
  </>;
}
