"use client";

import type { ReactNode } from "react";
import { PanelDrawer } from "../../components/panel-drawer";
import { CekmeceAdresi } from "../fn/istemci";
import "./dokum-ozeti.css";

/*
  RAPOR LİSTESİNİN TAMAMI (10.12.2026, dokum-ozeti.tsx). Adresle açılan sağ
  çekmece (?dokum=<anahtar>); kapanınca değişken düşer, rapor, dönem ve
  kaydırma yerinde kalır. Başarıda açık kalır: çekmecedeki satırdan açılan
  kayıtta yapılan işlem listeyi kapatmamalı.
*/
export const DOKUM_OLAYI = "rapor-dokum-ac";

export function DokumCekmecesi({ baslik, ek, children }: { baslik: string; ek: string; children: ReactNode }) {
  return (
    <PanelDrawer triggerLabel="" tetikleyicisiz baslangicAcik islemiKoru yerlesim="sag" genis kompakt basaridaAcikKal acmaOlayi={DOKUM_OLAYI}
      title={baslik} baslikEki={<span className="rapor-dokum-adet">{ek}</span>}>
      <CekmeceAdresi olay={DOKUM_OLAYI} degiskenler={["dokum"]} />
      <div className="rapor-dokum-cekmece">{children}</div>
    </PanelDrawer>
  );
}
