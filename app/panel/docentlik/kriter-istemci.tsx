"use client";

import { AcilirMenu } from "../components/acilir-menu";
import "../components/acilir-menu.css";

/*
  Kriter setleri sekmesinin tarayıcı parçaları (14.12.2026). Çekmeceler
  sunucuda çiziliyor (tetikleyicisiz PanelDrawer + acmaOlayi); burada
  yalnızca onları açan olayı yayan iki düğme var.
*/

/** Setin detay çekmecesini açar (satır tıklaması da bunu `.satir-ac` üzerinden tetikler: crm/satir-tiklama.tsx). */
export function SetAcDugmesi({ olay, children, etiket }: { olay: string; children: React.ReactNode; etiket: string }) {
  return (
    <button type="button" className="satir-ac dct-set-ac" aria-label={etiket} onClick={() => window.dispatchEvent(new CustomEvent(olay))}>
      {children}
    </button>
  );
}

/*
  İkincil işlemler menüsü. "JSON ile yeni set" uzman işi değil, yedek bir
  yol: ana eylem ÜAK PDF'inden taslak çıkarmak. Eskiden iki düğme yan
  yanaydı ve JSON yolu ana eylem kadar öne çıkıyordu.
*/
export function DigerIslemler({ jsonOlayi }: { jsonOlayi: string }) {
  return (
    <AcilirMenu etiket="Diğer işlemler" tetik={<span>Diğer işlemler</span>} tetikSinif="panel-secondary dct-diger">
      {(kapat) => (
        <button type="button" role="menuitem" className="os-menu-item" onClick={() => { kapat(); window.dispatchEvent(new CustomEvent(jsonOlayi)); }}>
          JSON ile yeni set
        </button>
      )}
    </AcilirMenu>
  );
}
