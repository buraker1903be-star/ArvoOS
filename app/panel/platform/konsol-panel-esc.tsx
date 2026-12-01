"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/*
  ÇEKMECEYİ ESC KAPATIR (30.11.2026, referans paket).

  Çekmece bir `dialog` değil, listenin yanındaki sütun: adresten
  çiziliyor ve sunucuda yaşıyor. Bu yüzden tarayıcının `dialog`'a
  verdiği Escape davranışı burada YOK ve klavye kullanıcısı çekmeceyi
  kapatmak için kapat bağlantısına kadar Tab'lamak zorundaydı.

  Kapanış bir GEZİNME (seçim adreste): `router.push` geçmişe bir adım
  ekliyor, yani Esc'ten sonra geri tuşu çekmeceyi geri açıyor —
  kullanıcı yanlışlıkla kapattığında kaydı yeniden bulmak zorunda
  kalmıyor.

  ESC HER ZAMAN ÇEKMECEYİ KAPATMAZ:
  - Açık bir `dialog` ya da `details` varsa önce o kapanmalı; tarayıcı
    zaten onu yapıyor ve biz araya girmiyoruz.
  - Odak bir metin kutusundaysa Esc orada kendi işini görüyor
    (tarayıcı otomatik tamamlamayı kapatır, bileşen değeri geri alır).
  Yoksa arama kutusuna yazan kullanıcı Esc'e bastığında çekmece
  kapanıyordu — istediği şey bu değildi.
*/
export function KonsolPanelEsc({ kapatAdresi }: { kapatAdresi: string }) {
  const router = useRouter();
  useEffect(() => {
    const tus = (olay: KeyboardEvent) => {
      if (olay.key !== "Escape" || olay.defaultPrevented) return;
      if (document.querySelector("dialog[open], details[open]")) return;
      const odak = document.activeElement;
      if (odak instanceof HTMLInputElement || odak instanceof HTMLTextAreaElement || odak instanceof HTMLSelectElement) return;
      if (odak instanceof HTMLElement && odak.isContentEditable) return;
      olay.preventDefault();
      router.push(kapatAdresi);
    };
    document.addEventListener("keydown", tus);
    return () => document.removeEventListener("keydown", tus);
  }, [kapatAdresi, router]);
  return null;
}
