"use client";

import { useId, type ReactNode } from "react";
import { TarihSecici } from "../tarih-secici";
import { Alan } from "./alan";

/*
  TARİH ALANI (09.12.2026). Ortak alan çerçevesi (Alan: etiket, zorunlu
  işareti, açıklama) + ortak tarih seçici (TarihSecici: gg.aa.yyyy kutu,
  takvim, "bugün"/kısayollar). CRM'in ödeme planı, Operasyon'un termin ve
  İK'nın tarih alanları TarihSecici kullanıyor.

  Eskiden Finans formları `Girdi type="date"` yazıyordu: tarayıcının
  kendi takvimi açılıyor, biçim tarayıcıya göre değişiyor (Safari'de
  aa/gg/yyyy göründü), koyu temada takvim açık kalıyordu.
*/
export function TarihAlani({ etiket, name, required, defaultValue, min, max, aciklama }: {
  etiket: string;
  name: string;
  required?: boolean;
  defaultValue?: string;
  min?: string;
  max?: string;
  aciklama?: ReactNode;
}) {
  const kimlik = useId();
  return (
    <Alan kimlik={kimlik} etiket={etiket} zorunlu={required} aciklama={aciklama}>
      <TarihSecici id={kimlik} name={name} required={required} defaultValue={defaultValue} min={min} max={max} />
    </Alan>
  );
}
