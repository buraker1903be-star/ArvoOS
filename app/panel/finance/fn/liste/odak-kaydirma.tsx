"use client";

import { useEffect, useRef } from "react";

/*
  TIKLANAN SATIR LİSTEYİ KAYDIRMAZ (09.12.2026, Tahsilatlar → alacak detayı).
  Satırın bağlantısına fareyle/parmakla basınca bağlantı odak alıyor ve
  tarayıcı (Chromium) satır zaten görünür olduğu hâlde kaydırma kutusunu
  odak için yeniden konumluyordu: ölçüldü — 300 px'deki liste 2357 px'e,
  yani en alta atlıyor, sonsuz yükleme ikinci grubu çekiyor, telefonda
  sayfa 4669 px'e iniyordu. Çekmece açılınca kişi tıkladığı satırı
  göremiyor, Vazgeç'te de "liste konumu" bu yanlış konum oluyordu.

  Basış anındaki konum (kutu + sayfa) saklanıyor; hemen ardından gelen
  odak kaydırırsa bir sonraki karede eski yerine yazılıyor. Klavyeyle
  gezinmeye dokunulmuyor (basış yoksa odak kaydırması olağan). Kap,
  bileşenin ebeveyni (SatirTiklama ile aynı kalıp).
*/
export function OdakKaydirmaKoruyucu() {
  const isaret = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const kap = isaret.current?.parentElement;
    if (!kap) return;
    let son: { kutu: number; sayfa: number; an: number } | null = null;
    const basti = () => { son = { kutu: kap.scrollTop, sayfa: window.scrollY, an: performance.now() }; };
    const odak = (olay: FocusEvent) => {
      const kayit = son;
      if (!kayit || performance.now() - kayit.an > 1500 || !(olay.target as HTMLElement | null)?.closest("a")) return;
      son = null;
      requestAnimationFrame(() => {
        if (kap.scrollTop !== kayit.kutu) kap.scrollTop = kayit.kutu;
        if (window.scrollY !== kayit.sayfa) window.scrollTo({ top: kayit.sayfa });
      });
    };
    kap.addEventListener("pointerdown", basti, true);
    kap.addEventListener("focusin", odak);
    return () => { kap.removeEventListener("pointerdown", basti, true); kap.removeEventListener("focusin", odak); };
  }, []);
  return <span ref={isaret} hidden />;
}
