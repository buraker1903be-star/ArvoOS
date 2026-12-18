"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/*
  SAYFA BAŞLIĞI ÜST ÇUBUĞUN ALTINDA YARIM KALMASIN (12.12.2026).

  Üst çubuk (.os-bar) yapışkan ve 60 px. Next sayfa ya da sekme
  değişiminde kaydırmayı yalnızca yeni sayfanın üstü EKRANIN dışındaysa
  sıfırlıyor; yapışkan çubuğu hesaba katmıyor. Eskiden sayfa birkaç on
  piksel aşağıdayken sekmeye basınca (Ücret ve Hakediş → Prim
  Kuralları, Hedefler'in görünüm sekmeleri) kaydırma yerinde kalıyor,
  başlık ve ana düğme ("Yeni prim kuralı", "Yeni hedef") çubuğun altında
  yarım görünüyordu — WebKit'te ölçüldü: kaydırma 46 px, h1'in üstü
  32 px, çubuğun altı 60 px. Safari yenilemede eski kaydırmayı geri
  yüklediği için ilk açılışta da oluyordu.

  Kural başlık KISMEN örtülüyken ya da çubuğa yapışıkken (16 px'ten
  yakın; kısa sayfadan geçişte 1 px kalıyordu) çalışır: tamamen yukarıda
  kalmışsa (kullanıcı listenin ortasında süzgeç değiştiriyorsa)
  kaydırmaya dokunmaz. Kullanıcının kaydırmasını izlemez; yalnızca
  adres değişince ve ilk açılışta bakar.
*/
const BOSLUK = 16;

function duzelt() {
  const bas = document.querySelector<HTMLElement>("main .talep-bas");
  const bar = document.querySelector<HTMLElement>(".os-bar");
  if (!bas || !bar) return;
  const cubukAlt = bar.getBoundingClientRect().bottom;
  const r = bas.getBoundingClientRect();
  if (r.top >= cubukAlt + BOSLUK || r.bottom <= cubukAlt || window.scrollY <= 0) return;
  const hedef = Math.max(0, Math.round(r.top + window.scrollY - cubukAlt - BOSLUK));
  window.scrollTo({ top: hedef, behavior: "instant" as ScrollBehavior });
}

function Izleyici() {
  const yol = usePathname();
  const sorgu = useSearchParams().toString();
  useEffect(() => {
    // Next kendi kaydırmasını yerleşim sonrası yapıyor; ondan sonra bakmak için iki kare ve kısa bir gecikme.
    let k2 = 0;
    const k1 = requestAnimationFrame(() => { k2 = requestAnimationFrame(duzelt); });
    const z = window.setTimeout(duzelt, 350);
    return () => { cancelAnimationFrame(k1); cancelAnimationFrame(k2); window.clearTimeout(z); };
  }, [yol, sorgu]);
  return null;
}

export function BaslikGorunur() {
  return <Suspense fallback={null}><Izleyici /></Suspense>;
}
