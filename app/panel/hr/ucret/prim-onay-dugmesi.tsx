"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { OnayPenceresi, type OnayIstegi } from "@/app/panel/components/onay-penceresi";
import { Dugme } from "@/app/panel/components/ui";

/*
  PRİM ONAYI (10.12.2026). Onay Hakedişler'e kayıt açtığı için panelin
  ortak onay penceresinden geçiyor (onay-penceresi.tsx; kurucu
  konsolundaki kullanım değişmedi). Onaylanınca formu gönderir; formdaki
  parmak izi sunucuda yeniden hesaplanan dökümle kıyaslanır.

  Pencere body'ye PORTAL'la çiziliyor ve gönderim pencere kapandıktan
  sonra yapılıyor. Eskiden pencere onay formunun içinde çiziliyordu:
  pencerenin kendi <form>'u onay formunun içinde iç içe kalıyor, onay
  sunucu eylemi olarak değil sorgusuz /panel/hr/ucret adresine düz POST
  olarak gidiyor ve kullanıcı Maaşlar sekmesine düşüyordu (İK kabulü,
  10.12.2026; pencere araya girmeden requestSubmit doğru çalışıyordu).
*/
export function PrimOnayDugmesi({ istek, children }: { istek: OnayIstegi; children: React.ReactNode }) {
  const [acik, setAcik] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const onayla = () => {
    const form = ref.current?.closest("form");
    setAcik(false);
    setTimeout(() => form?.requestSubmit(), 0);
  };
  return (
    <span ref={ref}>
      <Dugme onClick={() => setAcik(true)}>{children}</Dugme>
      {/* Yalnızca açıkken çiziliyor: açılış tıklamayla, yani her zaman tarayıcıda (document var). */}
      {acik ? createPortal(<OnayPenceresi istek={istek} onIptal={() => setAcik(false)} onOnay={onayla} />, document.body) : null}
    </span>
  );
}
