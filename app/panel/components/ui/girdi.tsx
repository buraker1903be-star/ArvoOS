"use client";

import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { aciklamaBaglantisi } from "@/lib/arayuz/os5-bilesen";
import { Alan } from "./alan";

/* GİRDİ (ArvoLab app/_components/ui/girdi.tsx): 40 px, 4 px radius, 1 px kenarlık; hata hem kenarlıkta hem metinde. */
export function Girdi({
  etiket,
  etiketGizli,
  aciklama,
  hata,
  id,
  required,
  className,
  ...geri
}: { etiket: string; etiketGizli?: boolean; aciklama?: ReactNode; hata?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const uretilen = useId();
  const kimlik = id ?? uretilen;
  return (
    <Alan kimlik={kimlik} etiket={etiket} etiketGizli={etiketGizli} zorunlu={required} aciklama={aciklama} hata={hata}>
      <input
        {...geri}
        id={kimlik}
        required={required}
        className={className ? `os5-girdi ${className}` : "os5-girdi"}
        aria-invalid={hata ? true : undefined}
        aria-describedby={aciklamaBaglantisi(kimlik, { aciklama: Boolean(aciklama), hata: Boolean(hata) })}
      />
    </Alan>
  );
}
