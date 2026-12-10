import type { ReactNode } from "react";
import { OnayKutusu } from "./onay-kutusu";
import "./os5-bilesenler.css";
import "./coklu-secim.css";

/*
  ÇOKLU SEÇİM (10.12.2026, İK prim kuralı). Formda birden çok kişi,
  departman ya da kural seçmek için: fieldset + legend + os5 onay
  kutuları, her biri aynı `name` ile (sunucu `getAll` ile okur). Eskiden
  ortak bileşenlerde yalnızca tek değerli Secim/Secici vardı; yerel
  `<select multiple>` dokunmatikte ve klavyede kullanışsız olduğu için
  tercih edilmedi. Uzun listede kutu kendi içinde kayar.
*/
export function CokluSecim({ etiket, name, secenekler, secili = [], aciklama, bos = "Seçenek yok" }: {
  etiket: string;
  name: string;
  secenekler: { deger: string; etiket: string; alt?: string }[];
  secili?: readonly string[];
  aciklama?: ReactNode;
  bos?: string;
}) {
  return (
    <fieldset className="os5-alan os5-coklu">
      <legend className="os5-etiket">{etiket}</legend>
      {secenekler.length ? (
        <div className="os5-coklu-liste">
          {secenekler.map((s) => (
            <label key={s.deger} className="os5-coklu-secenek">
              <OnayKutusu name={name} value={s.deger} defaultChecked={secili.includes(s.deger)} />
              <span>{s.etiket}{s.alt ? <small>{s.alt}</small> : null}</span>
            </label>
          ))}
        </div>
      ) : <span className="os5-aciklama">{bos}</span>}
      {aciklama ? <span className="os5-aciklama">{aciklama}</span> : null}
    </fieldset>
  );
}
