"use client";

import { useId, type ReactNode, type SelectHTMLAttributes } from "react";
import { aciklamaBaglantisi } from "@/lib/arayuz/os5-bilesen";
import { Alan } from "./alan";

/*
  SEÇİM (ArvoLab app/_components/ui/secim.tsx): yerel select; telefonda
  sistem seçicisi ve ekran okuyucu desteği kendiliğinden. Ok işareti CSS'te
  (ArvoLab'da ikon öğesi): sarmalayıcı olmadan satır düzenine girsin diye.

  `otomatikGonder` (ArvoOS eki): değişince formunu gönderir. Liste
  süzgeçleri adreste (GET formu), ayrı "Filtrele" düğmesi yok — eski
  OtomatikSecim'in davranışı; JavaScript yoksa form Enter ile gönderilir.
*/
export function Secim({
  etiket,
  etiketGizli,
  aciklama,
  hata,
  id,
  required,
  otomatikGonder,
  onChange,
  className,
  children,
  ...geri
}: { etiket: string; etiketGizli?: boolean; aciklama?: ReactNode; hata?: ReactNode; otomatikGonder?: boolean; children: ReactNode } & SelectHTMLAttributes<HTMLSelectElement>) {
  const uretilen = useId();
  const kimlik = id ?? uretilen;
  return (
    <Alan kimlik={kimlik} etiket={etiket} etiketGizli={etiketGizli} zorunlu={required} aciklama={aciklama} hata={hata}>
      <select
        {...geri}
        id={kimlik}
        required={required}
        className={className ? `os5-secim ${className}` : "os5-secim"}
        aria-invalid={hata ? true : undefined}
        aria-describedby={aciklamaBaglantisi(kimlik, { aciklama: Boolean(aciklama), hata: Boolean(hata) })}
        onChange={(olay) => {
          onChange?.(olay);
          if (otomatikGonder) olay.currentTarget.form?.requestSubmit();
        }}
      >
        {children}
      </select>
    </Alan>
  );
}
