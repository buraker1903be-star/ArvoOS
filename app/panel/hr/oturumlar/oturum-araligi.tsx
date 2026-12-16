"use client";

import { useState } from "react";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { Dugme } from "@/app/panel/components/ui";
import "@/app/panel/components/ui/os5-bilesenler.css";
import "./oturumlar.css";

/*
  ÖZEL TARİH ARALIĞI (16.12.2026). Finans raporlarının dönem seçicisiyle
  aynı davranış: "Özel aralık" düğmesi tarih kutularını açar, aralık
  ancak "Uygula" ile seçilir — kutuları açmak bir dönem seçmek değil,
  ekrandaki liste "Uygula"ya basılana kadar eski aralığını gösterir.
*/
export function OturumAraligi({ secili, bas, bit, enGec }: { secili: boolean; bas: string; bit: string; enGec: string }) {
  const [acik, setAcik] = useState(secili);
  return (
    <div className="oturum-ozel">
      <button type="button" className="os5-sekme" data-secili={acik || secili ? "true" : "false"} aria-current={secili ? "page" : undefined}
        aria-expanded={acik} aria-controls="oturum-ozel-aralik" onClick={() => setAcik((a) => !a)}>
        Özel aralık
      </button>
      {acik ? (
        <form id="oturum-ozel-aralik" className="oturum-ozel-form" method="get" action="/panel/hr/oturumlar">
          <input type="hidden" name="aralik" value="ozel" />
          <TarihSecici className="tsc-kucuk" name="bas" defaultValue={bas} max={enGec} required aria-label="Başlangıç tarihi" />
          <span aria-hidden="true">–</span>
          <TarihSecici className="tsc-kucuk" name="bit" defaultValue={bit} max={enGec} required aria-label="Bitiş tarihi" />
          <Dugme type="submit" tur="ikincil">Uygula</Dugme>
        </form>
      ) : null}
    </div>
  );
}
