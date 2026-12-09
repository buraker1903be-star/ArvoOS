"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { aciklamaBaglantisi } from "@/lib/arayuz/os5-bilesen";
import { TarihSecici } from "../tarih-secici";
import { Alan } from "./alan";

/*
  TARİH VE SAAT ALANI (09.12.2026). Ortak tarih kutusu (TarihSecici) ve
  yanında saat kutusu; ikisi tek bir form alanı taşır:
  `name` = "YYYY-MM-DDTHH:MM" — `datetime-local`'in değeriyle aynı biçim,
  sunucu tarafı (ör. lib/operasyon-devri.ts) değişmeden okur.

  Eskiden bu alanlar `Girdi type="datetime-local"` idi: kutu tarayıcıya
  göre "mm/dd/yyyy, --:-- --" ya da "gg.aa.yyyy --:--" gösteriyor, takvim
  ikonu ve ölçüsü paneldeki öteki tarih kutularından ayrı duruyordu.

  Zorunluysa iki kutu da tarayıcının doğrulamasını kendi üstünde verir.
  Yalnızca biri doldurulursa değer yarım gider ("2026-12-10T") ve sunucu
  "geçerli bir tarih ve saat girin" der; eskiden de yarım datetime-local
  sunucuya boş gidiyor, girilen tarih sessizce kayboluyordu.
*/
export function TarihSaatAlani({ etiket, name, required, defaultValue, aciklama }: {
  etiket: string;
  name: string;
  required?: boolean;
  /** "YYYY-MM-DDTHH:MM" */
  defaultValue?: string;
  aciklama?: ReactNode;
}) {
  const kimlik = useId();
  const [ilkTarih = "", ilkSaat = ""] = (defaultValue ?? "").split("T");
  const [tarih, setTarih] = useState(ilkTarih);
  const [saat, setSaat] = useState(ilkSaat.slice(0, 5));
  const gizliRef = useRef<HTMLInputElement>(null);

  /* React 19 işlemden sonra formu sıfırlıyor; kontrollü iki kutu da ilk değerine dönsün. */
  useEffect(() => {
    const form = gizliRef.current?.form;
    if (!form) return;
    const sifirla = () => { setTarih(ilkTarih); setSaat(ilkSaat.slice(0, 5)); };
    form.addEventListener("reset", sifirla);
    return () => form.removeEventListener("reset", sifirla);
  }, [ilkTarih, ilkSaat]);

  const deger = tarih || saat ? `${tarih}T${saat}` : "";
  return (
    <Alan kimlik={kimlik} etiket={etiket} zorunlu={required} aciklama={aciklama}>
      <div className="os5-tarih-saat">
        <TarihSecici id={kimlik} required={required} value={tarih} onChange={setTarih} />
        <input
          type="time"
          className="os5-girdi"
          aria-label={`${etiket} — saat`}
          aria-describedby={aciklamaBaglantisi(kimlik, { aciklama: Boolean(aciklama), hata: false })}
          required={required}
          value={saat}
          onChange={(olay) => setSaat(olay.target.value)}
        />
        <input ref={gizliRef} type="hidden" name={name} value={deger} />
      </div>
    </Alan>
  );
}
