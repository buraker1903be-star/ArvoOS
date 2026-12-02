"use client";

import type { ReactNode } from "react";
import { Dugme } from "../../components/ui";
import type { DugmeTuru } from "@/lib/arayuz/os5-bilesen";
import { kayitIslemOlayi, type KayitOzeti } from "./tipler";

/*
  DETAYDAN ORTAK ÇEKMECEYİ AÇAN DÜĞME (02.12.2026, talep detayı "Teklif
  oluştur").

  Eskiden detaydaki "Teklif oluştur" kendi PanelDrawer'ını kuruyordu:
  ortada açılan pencere, başka başlık, üstte kaynak talep kartı ve altta
  Vazgeç yoktu. Satır menüsündeki aynı işlem ise Yeni talep ile aynı sağ
  çekmecede açılıyordu (kayit-islemleri.tsx). İki giriş, iki görünüm.

  Artık düğme satır menüsüyle AYNI olayı yayıyor ve sayfadaki
  KayitIslemleri çekmecesi açılıyor: aynı form, aynı talep bağlantısı,
  aynı başlık ve telefonda aynı tam ekran.

  Odak önce düğmeye alınıyor, olay bir sonraki karede yayılıyor: Safari
  fareyle tıklanan düğmeye odak vermiyor ve odak tuzağı kapanışta
  "açılıştaki odağa" (body) dönüyordu. Satır menüsü de aynı sırayla
  açıyor (kayit-menusu.tsx · sec).
*/
export function KayitIslemDugmesi({ eylem, kayit, tur = "birincil", children }: {
  eylem: string;
  kayit: KayitOzeti;
  tur?: DugmeTuru;
  children: ReactNode;
}) {
  return (
    <Dugme
      tur={tur}
      onClick={(olay) => {
        olay.currentTarget.focus();
        requestAnimationFrame(() => window.dispatchEvent(new CustomEvent(kayitIslemOlayi(eylem), { detail: kayit })));
      }}
    >
      {children}
    </Dugme>
  );
}

/*
  Aynı kalıp, belirli bir çekmecenin olayı için (02.12.2026, sözleşme
  detayı "Müşteriye gönder" → gönderim kontrolleri). Satır menüsündeki
  "Müşteriye gönder" de bu olayı yayıyor; iki giriş tek çekmece.
*/
export function OlayDugmesi({ olay, tur = "birincil", children }: { olay: string; tur?: DugmeTuru; children: ReactNode }) {
  return (
    <Dugme
      tur={tur}
      onClick={(e) => {
        e.currentTarget.focus();
        requestAnimationFrame(() => window.dispatchEvent(new CustomEvent(olay)));
      }}
    >
      {children}
    </Dugme>
  );
}
