import type { ReactNode } from "react";
import { alanKimlikleri } from "@/lib/arayuz/os5-bilesen";
import "./os5-bilesenler.css";

/*
  ALAN ÇERÇEVESİ: etiket + kontrol + açıklama/hata (ArvoLab
  app/_components/ui/alan.tsx). Girdi, seçim ve metin alanı aynı çerçeveyi
  paylaşır; kimlikler lib/arayuz/os5-bilesen.ts'ten, kontrolün
  aria-describedby'ı ile buradaki metinler aynı kökten türer.

  `etiketGizli` (ArvoOS eki): arama kutusu gibi görünür etiketi olmayan
  süzgeç alanları. Etiket ekran okuyucuda kalır; çerçeve düzenden çekilir
  (display: contents), kontrol bulunduğu satırın doğrudan öğesi gibi
  yerleşir. Eskiden bu alanlar yalnızca aria-label taşıyordu.
*/
export function Alan({
  kimlik,
  etiket,
  etiketGizli,
  zorunlu,
  aciklama,
  hata,
  sonEk,
  children,
}: {
  kimlik: string;
  etiket: string;
  etiketGizli?: boolean;
  zorunlu?: boolean;
  aciklama?: ReactNode;
  hata?: ReactNode;
  sonEk?: ReactNode;
  children: ReactNode;
}) {
  const k = alanKimlikleri(kimlik);
  return (
    <div className={etiketGizli ? "os5-alan os5-alan--satir" : "os5-alan"}>
      <label className={etiketGizli ? "os5-etiket os5-gizli" : "os5-etiket"} htmlFor={kimlik}>
        {etiket}
        {zorunlu ? <span className="os5-zorunlu" aria-hidden="true">*</span> : null}
      </label>
      {children}
      {hata ? <span className="os5-hata-metni" id={k.hata}>{hata}</span> : null}
      {aciklama ? <span className="os5-aciklama" id={k.aciklama}>{aciklama}</span> : null}
      {sonEk}
    </div>
  );
}
