import type { CSSProperties, ReactNode } from "react";
import "./ilerleme-cubugu.css";

/*
  İLERLEME ÇUBUĞU (15.12.2026): solda sayı ("2 / 8 tamamlandı"), sağda
  yüzde, altta ince çubuk. Operasyon iş detayının Görevler kartındaki
  çubuk; portalın İş planı kartı da aynısını gösteriyor. Eskiden portalda
  kendi 8 px'lik mavi çubuğu vardı, iş detayında 6 px'lik yeşil.
*/
export function IlerlemeCubugu({ yuzde, etiket, children }: {
  /** 0–100; dışı kırpılır. */
  yuzde: number;
  /** Ekran okuyucu adı ("Görev ilerlemesi"). */
  etiket: string;
  /** Soldaki metin. */
  children?: ReactNode;
}) {
  const deger = Math.max(0, Math.min(100, Math.round(yuzde)));
  return (
    <div className="opd-ilerleme">
      <span>{children}</span>
      <strong>%{deger}</strong>
      <div className="opd-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={deger} aria-label={etiket}>
        <i style={{ "--p": `${deger}%` } as CSSProperties} />
      </div>
    </div>
  );
}
