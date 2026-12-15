"use client";

import { useEffect, useRef, type ReactNode } from "react";

/*
  PORTAL ÇEKMECESİ (15.12.2026, tek sayfa portal). Kartın ayrıntısı
  sağdan açılır; telefonda (≤760 px) tam ekran.

  Görünüş panelin sağ çekmecesinin (PanelDrawer yerlesim="sag")
  anatomisi: üstte küçük etiket, 22 px başlık, açıklama, köşede kare
  Kapat; 600 px genişlik, 30 px kenar boşluğu. PanelDrawer'ın kendisi
  burada KULLANILAMIYOR: `.panel-root`'a portalla basılıyor, renkleri ve
  telefon davranışı (alttan açılan sayfa) panelin değişkenlerine bağlı;
  bu sayfa oturumsuz ve panelin kabuğu yok. Renkler portalın --trk-*
  paletinden (status-lookup.css).

  Yerel <dialog> + showModal(): üst katman, arkadaki sayfanın inert
  olması, Esc ve odağın açan düğmeye dönmesi tarayıcıdan geliyor; elle
  yazılmış bir odak tuzağı (panelde useOdakTuzagi) .panel-root'u arıyor.
  İçerik kapalıyken de yerinde kalır: mesajlaşmanın 20 sn'lik yenilemesi
  ve yarım yazılmış yorum çekmece kapanınca kaybolmasın.
*/
export function PortalCekmece({
  id, acik, onKapat, ust, baslik, aciklama, alt, children,
}: {
  id: string;
  acik: boolean;
  onKapat: () => void;
  ust?: string;
  baslik: string;
  aciklama?: ReactNode;
  alt?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (acik && !d.open) d.showModal();
    if (!acik && d.open) d.close();
  }, [acik]);

  /* Telefonda sayfa çekmecenin arkasında kaymasın (iOS dialog'da da kaydırıyor). */
  useEffect(() => {
    if (!acik) return;
    const onceki = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = onceki; };
  }, [acik]);

  return (
    <dialog
      ref={ref}
      id={id}
      className="prt-cekmece"
      aria-labelledby={`${id}-baslik`}
      onClose={() => { if (acik) onKapat(); }}
      onCancel={(e) => { e.preventDefault(); onKapat(); }}
      /* Arka plana (dialog'un kendi kutusunun dışı = ::backdrop) tıklayınca kapanır. */
      onClick={(e) => { if (e.target === e.currentTarget) onKapat(); }}
    >
      <div className="prt-cekmece-ic">
        <header className="prt-cekmece-bas">
          <div>
            {ust ? <p className="prt-cekmece-ust">{ust}</p> : null}
            <h2 id={`${id}-baslik`}>{baslik}</h2>
            {aciklama ? <p className="prt-cekmece-aciklama">{aciklama}</p> : null}
          </div>
          <button type="button" className="prt-cekmece-kapat" onClick={onKapat} aria-label="Kapat">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </header>
        <div className="prt-cekmece-govde">{children}</div>
        {alt ? <footer className="prt-cekmece-alt">{alt}</footer> : null}
      </div>
    </dialog>
  );
}
