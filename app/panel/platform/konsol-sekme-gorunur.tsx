"use client";

import { useEffect, useRef } from "react";

/*
  AÇIK SEKME GÖRÜNÜR ALANA GELİR (30.11.2026, mockup turu · mobil).

  Çekmecenin sekme şeridi beş sekmeye çıktı (Genel Bilgiler ·
  Kullanıcılar · Lisanslar · Ödemeler · Geçmiş) ve telefonda şerit
  kendi içinde yatay kayıyor — sayfanın taşmaması için doğru karar,
  ama şeridin kaydırma konumu her çizimde BAŞA dönüyor. Adres
  `?pencere=gecmis` ile açıldığında (yer imi, paylaşılan bağlantı,
  yenileme) kullanıcı soldaki "Genel Bilgiler"i görüyor ve ekranda
  hangi sekmede olduğunu söyleyen hiçbir şey yoktu.

  `block: "nearest"`: yalnızca YATAY şerit kayıyor. `inline` ile
  birlikte varsayılan `block` değeri verilseydi sayfa dikey olarak da
  zıplar, telefonda başlık ekranın dışına çıkardı.

  Masaüstünde şerit zaten taşmıyor, yani çağrı bir şey yapmıyor.
*/
export function KonsolSekmeGorunur() {
  const isaret = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const serit = isaret.current?.parentElement;
    const etkin = serit?.querySelector<HTMLElement>('[aria-current="page"]');
    etkin?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, []);
  return <span ref={isaret} hidden />;
}
