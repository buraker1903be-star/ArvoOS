"use client";

import { useState, type ReactNode } from "react";
import "../../components/ui/kart-secici.css";

/*
  İŞ DETAYI KART DÜZENİ (07.12.2026). Kural ana ekranla aynı: sayfa
  kaymaz, kart kayar (os/gorunum-secici.tsx). Kartlar sunucuda çiziliyor;
  burası yalnızca telefonda hangisinin görüneceğini seçiyor, seçim
  değişince yeniden sorgu yok.

  - Masaüstü (≥761px): seçici gizli, dört kart birlikte (detail.css,
    .opd-tek-ekran).
  - Telefon (≤760px): üstte seçici (ana ekranın .dash-gorunum-sec'iyle
    aynı biçim, components/ui/kart-secici.css), altında seçili kart.

  Seçim React durumunda: sunucu işlemi sayfayı yenilediğinde (görev
  tamamlama, mesaj gönderme) istemci bileşeni yerinde kaldığı için seçili
  kart değişmiyor. ?pencere=mesajlar ile gelindiyse mesaj kartı seçili
  başlar.
*/
export type IsKarti = "gorevler" | "bilgi" | "mesaj" | "yorum";

const KARTLAR: { anahtar: IsKarti; etiket: string }[] = [
  { anahtar: "gorevler", etiket: "Görevler" },
  { anahtar: "bilgi", etiket: "İş bilgileri" },
  { anahtar: "mesaj", etiket: "Mesajlar" },
  { anahtar: "yorum", etiket: "Yorumlar" },
];

export function IsKartDuzeni({ baslangic = "gorevler", okunmamisMesaj = 0, children }: {
  baslangic?: IsKarti;
  /** Okunmamış müşteri mesajı: telefonda "Mesajlar" düğmesinde rozet. */
  okunmamisMesaj?: number;
  children: ReactNode;
}) {
  const [secili, setSecili] = useState<IsKarti>(baslangic);
  return (
    <>
      <div className="dash-gorunum-sec opd-kart-sec" role="group" aria-label="İş detayı kartları">
        {KARTLAR.map((kart) => (
          <button
            key={kart.anahtar}
            type="button"
            aria-pressed={kart.anahtar === secili}
            aria-controls={`opd-kart-${kart.anahtar}`}
            onClick={() => setSecili(kart.anahtar)}
          >
            {kart.etiket}
            {kart.anahtar === "mesaj" && okunmamisMesaj ? (
              <span className="opd-kart-sec-rozet" aria-label={`${okunmamisMesaj} okunmamış`}>{okunmamisMesaj}</span>
            ) : null}
          </button>
        ))}
      </div>
      <div className="opd-duzen-v5" data-secili={secili}>{children}</div>
    </>
  );
}
