"use client";

import { useRef, useState } from "react";
import { OnayPenceresi, type OnayIstegi } from "@/app/panel/components/onay-penceresi";
import { Dugme } from "@/app/panel/components/ui";

/*
  PRİM ONAYI (10.12.2026). Onay Hakedişler'e kayıt açtığı için panelin
  ortak onay penceresinden geçiyor (onay-penceresi.tsx; kurucu
  konsolundaki kullanım değişmedi). Onaylanınca formu gönderir; formdaki
  parmak izi sunucuda yeniden hesaplanan dökümle kıyaslanır.
*/
export function PrimOnayDugmesi({ istek, children }: { istek: OnayIstegi; children: React.ReactNode }) {
  const [acik, setAcik] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  return (
    <span ref={ref}>
      <Dugme onClick={() => setAcik(true)}>{children}</Dugme>
      <OnayPenceresi istek={acik ? istek : null} onIptal={() => setAcik(false)} onOnay={() => { setAcik(false); ref.current?.closest("form")?.requestSubmit(); }} />
    </span>
  );
}
