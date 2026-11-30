"use client";

import { useEffect, useRef } from "react";

/*
  ÇEKMECE KAPANINCA ODAK SEÇİLİ SATIRA DÖNER (30.11.2026, mockup turu).

  Çekmece bir `dialog` değil, adresten çizilen bir sütun (konsol-panel-esc
  başlığı). Tarayıcının `dialog`'a verdiği odak yönetimi burada YOK:
  Esc'e basan ya da × üzerinde Enter'a basan kullanıcı listeye dönüyor
  ama odak gövdenin başına düşüyordu — Tab'a basınca üst çubuğun
  başından başlamak, yirmi satırlık bir listede okuduğu yeri yeniden
  bulmak demekti.

  KARAR ADRESTE OLDUĞU İÇİN BURADA ÖLÇÜLÜYOR: bileşen seçimin BİR
  ÖNCEKİ değerini tutuyor; seçim dolu iken boşaldıysa çekmece
  kapanmıştır ve o kaydın satırına odaklanıyor. Üç kapanış yolu da
  (Esc, ×, tarayıcının geri tuşu) aynı yerden geçtiği için üçü de
  çalışıyor; kapatma yolunu dinleseydik yalnızca biri çalışırdı.

  FARE KULLANICISI BUNU GÖRMÜYOR: satır `:focus-visible` ile
  çerçeveleniyor, yani tıklayarak kapatanın ekranında bir şey
  değişmiyor.

  Satır bulunamazsa (süzgeç değişti, kayıt listeden çıktı) hiçbir şey
  yapılmıyor: olmayan bir öğeye odak zorlamak sayfanın başına atmaktan
  farksız olurdu.
*/
export function KonsolSecimOdagi({ secili }: { secili: string | null }) {
  const onceki = useRef<string | null>(null);
  useEffect(() => {
    const kapanan = onceki.current;
    onceki.current = secili;
    if (!kapanan || secili) return;
    /* CSS.escape: seçim anahtarı "kurum:<uuid>" biçiminde ve iki nokta
       seçicide sözdizimi hatası verir. */
    const satir = document.querySelector<HTMLElement>(`[data-satir="${CSS.escape(kapanan)}"]`);
    satir?.focus();
  }, [secili]);
  return null;
}
