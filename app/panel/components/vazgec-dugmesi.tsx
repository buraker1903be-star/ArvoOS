"use client";

import { Dugme } from "./ui";

/*
  ÇEKMECENİN "VAZGEÇ"İ (08.12.2026'da ortak bileşen oldu). X ile aynı
  yoldan kapatır (panel-drawer.tsx, `panel-drawer-kapat`); formu
  sıfırlamaz. Eskiden yalnızca CRM kayıt menüsünde (kayit-islemleri.tsx)
  tanımlıydı: iş detayının termin çekmecesi onu oradan alınca menünün
  teklif formu ve CSS'i de iş detayı rotasına taşınıyordu (check:css).
*/
export function VazgecDugmesi() {
  return <Dugme tur="ikincil" onClick={(olay) => olay.currentTarget.dispatchEvent(new CustomEvent("panel-drawer-kapat", { bubbles: true }))}>Vazgeç</Dugme>;
}
