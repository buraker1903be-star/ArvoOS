import type { ReactNode } from "react";
import "./belge-satiri.css";

/*
  BELGE SATIRI (15.12.2026): solda 48 px simge kutusu, ortada ad ve alt
  satır, sağda eylem. Ölçüler iş detayının saha dosyaları listesinden
  (operations/[id]/saha-dosyalari.css: 48 px kutu, 14 px ad, 12,5 px
  soluk alt satır, ince ayraç). Portalın Paylaşımlar ve belgeler listesi
  bununla çiziliyor; eskiden portalda kendi 32 px kutulu, zeminli satırı
  vardı. `vurgu`: dikkat isteyen satır (paylaşılan ara sürüm) markanın
  açık tonunda.
*/
export function BelgeSatiri({ simge, ad, alt, eylem, vurgu = false, tur }: {
  simge: ReactNode;
  ad: ReactNode;
  alt?: ReactNode;
  eylem?: ReactNode;
  vurgu?: boolean;
  /** Test ve stil için satırın türü (data-tur). */
  tur?: string;
}) {
  return (
    <li className={vurgu ? "belge-satiri is-vurgu" : "belge-satiri"} data-tur={tur}>
      <span className="belge-satiri-simge" aria-hidden="true">{simge}</span>
      <span className="belge-satiri-ad"><b>{ad}</b>{alt ? <small>{alt}</small> : null}</span>
      {eylem ? <span className="belge-satiri-eylem">{eylem}</span> : null}
    </li>
  );
}
