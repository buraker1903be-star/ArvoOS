import type { ReactNode } from "react";
import "./kart.css";

/*
  BAŞLIKLI PANEL KARTI (15.12.2026). Operasyon iş detayının dört kartı
  (Görevler, İş bilgileri, Müşteri mesajları, Kurum içi yorumlar) bu
  biçimde: .panel-card zemini, 16 px yarı kalın başlık, sağda eylem.
  Müşteri Takip Portalı'nın kartları da bununla çiziliyor; eskiden
  portalın kendi .prt-kart kuralı vardı (farklı köşe, gölge ve başlık
  boyu). İş detayı aynı sınıfları doğrudan yazıyor; CSS tek: kart.css.
*/
export function Kart({ id, baslik, simge, eylem, className, children }: {
  /** Başlığın kimliği; kart aria-labelledby ile ona bağlanır. */
  id: string;
  baslik: ReactNode;
  simge?: ReactNode;
  /** Başlığın sağındaki eylem (ör. "Ayrıntı" düğmesi). */
  eylem?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={className ? `panel-card opd-kart5 ${className}` : "panel-card opd-kart5"} aria-labelledby={id}>
      <header className="opd-kart5-bas">
        {simge ? <span className="opd-kart5-simge" aria-hidden="true">{simge}</span> : null}
        <h2 id={id}>{baslik}</h2>
        {eylem ? <div className="opd-kart5-eylem">{eylem}</div> : null}
      </header>
      {children}
    </section>
  );
}
