"use client";

import { useEffect, useRef, type ReactNode } from "react";

/*
  AŞAMA ŞERİDİNİN YATAY KAYDIRMASI (30.11.2026).

  Telefonda şerit yana kayan tek bir satır (talep-kontrolleri.css). Üç
  şey istendi ve üçü de bu bileşenin işi:

  1. Kaydırılabildiği ANLAŞILSIN. Kaydırma çubuğu gizli (telefon zaten
     göstermiyor); onun yerine taşan kenarda solma var. Hangi kenarın
     taştığı kaydırmaya göre değişiyor: başta yalnızca sağ, sonda
     yalnızca sol. Sabit bir solma, sona gelince "daha var" diye yalan
     söylerdi.
  2. Seçilen aşama GÖRÜNÜR kalsın. Sayfa ?durum=… ile yeniden çizilince
     şerit başa dönüyordu; sondaki "Arşivlendi"yi seçen kullanıcı seçimini
     ekranda göremiyordu. Açılışta seçili çip ortalanıyor — yalnızca
     şeridin KENDİ kaydırması, sayfa kaydırılmıyor.
  3. Son aşamaya dokunarak YA DA klavyeyle ulaşılsın. Çipler bağlantı;
     Tab ile gelen odak tarayıcının kendi kaydırmasıyla görünür alana
     giriyor, scroll-padding solmanın altında kalmasını önlüyor (CSS).

  Sunucuda çizilen <dl> içeriği değişmiyor; JavaScript yüklenmezse şerit
  yine kayar, yalnızca solma ve ortalama olmaz.
*/
export function SeritKaydirma({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDListElement>(null);

  useEffect(() => {
    const dl = ref.current;
    if (!dl) return;
    const kenarlar = () => {
      const tasiyor = dl.scrollWidth > dl.clientWidth + 1;
      dl.dataset.sol = tasiyor && dl.scrollLeft > 2 ? "evet" : "hayir";
      dl.dataset.sag = tasiyor && dl.scrollLeft + dl.clientWidth < dl.scrollWidth - 2 ? "evet" : "hayir";
    };
    const secili = dl.querySelector<HTMLElement>(":scope > .is-active");
    if (secili && dl.scrollWidth > dl.clientWidth) {
      dl.scrollLeft = Math.max(0, secili.offsetLeft - (dl.clientWidth - secili.offsetWidth) / 2);
    }
    kenarlar();
    dl.addEventListener("scroll", kenarlar, { passive: true });
    const gozcu = new ResizeObserver(kenarlar);
    gozcu.observe(dl);
    return () => {
      dl.removeEventListener("scroll", kenarlar);
      gozcu.disconnect();
    };
  }, []);

  return <dl ref={ref}>{children}</dl>;
}
