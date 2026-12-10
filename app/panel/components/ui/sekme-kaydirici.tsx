"use client";

import { useEffect, useRef } from "react";

/*
  SEÇİLİ SEKME GÖRÜNÜR ALANDA (10.12.2026, sekme standardı). Dar ekranda
  şerit sığmazsa kendi içinde yatay kayıyor (os5-bilesenler.css); adresle
  açılan sayfada seçili sekme sağda kalıp görünmeyebiliyordu. Şeridin
  içine konan bu işaret, ilk çizimde şeridi seçili sekmeye kaydırır.
  scrollIntoView değil: o sayfayı da dikey kaydırır.
*/
export function SekmeKaydirici() {
  const isaret = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const serit = isaret.current?.parentElement;
    const secili = serit?.querySelector<HTMLElement>('[aria-current="page"], [aria-current="true"], [aria-selected="true"], [aria-pressed="true"]');
    if (!serit || !secili || serit.scrollWidth <= serit.clientWidth) return;
    const sol = secili.offsetLeft - serit.offsetLeft;
    if (sol < serit.scrollLeft || sol + secili.offsetWidth > serit.scrollLeft + serit.clientWidth) serit.scrollLeft = Math.max(0, sol - 12);
  }, []);
  return <span ref={isaret} hidden />;
}
