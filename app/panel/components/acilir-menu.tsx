"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import "./acilir-menu.css";

/*
  KÜÇÜK AÇILIR MENÜ (07.12.2026, iş detayı çekmeceleri). Görünüm panelin
  var olan "⋯" menüsü (.os-menu-list / .os-menu-item, panel-ui.css);
  burada yalnızca davranış: dışarı tıklayınca ve Esc ile kapanır, Esc
  önce menüyü kapatır — içinde bulunduğu çekmeceyi değil (PanelDrawer
  Escape'te defaultPrevented'a bakıyor). Mesajın ⋯ menüsü, Hazır
  yanıtlar ve yorumun ⋯ menüsü aynı bileşenle; üç ayrı dışarı-tıklama
  kodu yazılmasın.

  `yukari`: liste dibindeki satırda aşağı açılan kutu kaydırma alanında
  kırpılır; son mesajlar ve yazma alanının menüsü yukarı açılır.
*/
export function AcilirMenu({
  etiket,
  tetik,
  tetikSinif = "acilir-menu-ac",
  yukari = false,
  sol = false,
  children,
}: {
  /** Ekran okuyucu adı; tetik metin değilse görünür ad da budur (title). */
  etiket: string;
  tetik: ReactNode;
  tetikSinif?: string;
  yukari?: boolean;
  /** Kutu tetiğin sol kenarına hizalanır (varsayılan sağ). */
  sol?: boolean;
  children: (kapat: () => void) => ReactNode;
}) {
  const [acik, setAcik] = useState(false);
  const kutuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!acik) return;
    const disari = (olay: PointerEvent) => {
      if (!kutuRef.current?.contains(olay.target as Node)) setAcik(false);
    };
    const kacis = (olay: KeyboardEvent) => {
      if (olay.key !== "Escape") return;
      olay.preventDefault();
      olay.stopPropagation();
      setAcik(false);
    };
    document.addEventListener("pointerdown", disari);
    document.addEventListener("keydown", kacis, true);
    return () => {
      document.removeEventListener("pointerdown", disari);
      document.removeEventListener("keydown", kacis, true);
    };
  }, [acik]);

  return (
    <div className="acilir-menu" ref={kutuRef}>
      <button type="button" className={tetikSinif} aria-label={etiket} title={etiket} aria-haspopup="menu" aria-expanded={acik} onClick={() => setAcik((a) => !a)}>
        {tetik}
      </button>
      {acik ? (
        <div className={`os-menu-list acilir-menu-kutu${yukari ? " is-yukari" : ""}${sol ? " is-sol" : ""}`} role="menu">
          {children(() => setAcik(false))}
        </div>
      ) : null}
    </div>
  );
}
