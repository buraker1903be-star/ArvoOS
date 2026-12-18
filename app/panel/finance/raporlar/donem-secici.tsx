"use client";

import { useState } from "react";
import Link from "next/link";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { Dugme } from "@/app/panel/components/ui";
import "@/app/panel/components/ui/os5-bilesenler.css";
import "./reporting.css";

/*
  RAPOR DÖNEMİ TEK SATIRDA (09.12.2026, kurum sahibinin isteği).

  Eskiden hazır dönemlerin yanında iki tarih kutusu ve "Uygula" her
  zaman açıktı: araç çubuğu ekranın enini dolduruyor, mobilde dört
  satıra bölünüyordu ve kullanıcıların çoğu yalnızca hazır dönemi
  seçiyordu. Artık "Özel aralık" dördüncü bir dönem düğmesi; tarih
  kutuları yalnızca o seçilince (ya da adres zaten özel aralıktayken)
  aynı satırda açılıyor.

  Açma kapama İSTEMCİDE ve adrese yazılmıyor: kutuları açmak bir dönem
  SEÇMEK değil — tarihler girilip "Uygula"ya basılana kadar ekrandaki
  rapor eski dönemini göstermeye devam etmeli.
*/
export function DonemSecici({
  secili,
  baslangic,
  bitis,
  rapor,
  gizli = [],
  adres,
}: {
  secili: string;
  baslangic: string;
  bitis: string;
  rapor?: string;
  /** Özel aralık gönderilirken korunacak öteki değişkenler (ör. Finansal Performans'ın Aylık/Yıllık'ı). */
  gizli?: [string, string][];
  adres: Record<"bu_ay" | "gecen_ay" | "bu_yil", string>;
}) {
  const ozel = secili === "ozel";
  const [acik, setAcik] = useState(ozel);
  const hazir: { k: keyof typeof adres; ad: string }[] = [
    { k: "bu_ay", ad: "Bu Ay" },
    { k: "gecen_ay", ad: "Geçen Ay" },
    { k: "bu_yil", ad: "Bu Yıl" },
  ];
  return (
    <section className="rpt-toolbar" aria-label="Rapor dönemi">
      <nav className="os5-sekme-listesi" aria-label="Dönem">
        {hazir.map(({ k, ad }) => {
          const aktif = secili === k && !acik;
          return <Link key={k} className="os5-sekme" data-secili={aktif ? "true" : "false"} aria-current={secili === k ? "page" : undefined} href={adres[k]}>{ad}</Link>;
        })}
        <button type="button" className="os5-sekme" data-secili={acik ? "true" : "false"} aria-expanded={acik} aria-controls="rpt-ozel-aralik" onClick={() => setAcik((a) => !a)}>
          Özel aralık
        </button>
      </nav>
      {acik ? (
        <form id="rpt-ozel-aralik" className="rpt-range-form" method="get">
          <input type="hidden" name="aralik" value="ozel" />
          {rapor ? <input type="hidden" name="rapor" value={rapor} /> : null}
          {gizli.map(([ad, deger]) => <input key={ad} type="hidden" name={ad} value={deger} />)}
          <TarihSecici className="tsc-kucuk" name="baslangic" defaultValue={ozel ? baslangic : undefined} required aria-label="Başlangıç tarihi" />
          <span className="rpt-range-sep" aria-hidden="true">–</span>
          <TarihSecici className="tsc-kucuk" name="bitis" defaultValue={ozel ? bitis : undefined} required aria-label="Bitiş tarihi" />
          <Dugme type="submit" tur="ikincil">Uygula</Dugme>
        </form>
      ) : null}
    </section>
  );
}
