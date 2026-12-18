import type { ReactNode } from "react";
import { DetaySimgesi } from "./simgeler";

/*
  DETAY BÖLÜMÜ: başlık (simge + ad) ve sağında tek düzenleme kalemi
  (BolumCekmecesi). Düzenlenemeyen bölümde kalem hiç çizilmez — gösterip
  sunucuda reddetmek, hatayı tıklamadan önce söylememek demek.
*/
export function Bolum({ id, baslik, simge, duzenle, children }: { id: string; baslik: string; simge: string; duzenle?: ReactNode; children: ReactNode }) {
  return (
    <section className="detay-bolum" data-bolum-kart={id} aria-labelledby={`bolum-${id}`}>
      <header className="detay-bolum-bas">
        <DetaySimgesi ad={simge} />
        <h2 id={`bolum-${id}`}>{baslik}</h2>
        {duzenle ? <span className="detay-bolum-eylem">{duzenle}</span> : null}
      </header>
      <div className="detay-bolum-govde">{children}</div>
    </section>
  );
}

/** Etiket–değer satırları (Hizmet, Teslim…). Boş değer "Belirtilmedi". */
export function Satirlar({ satirlar }: { satirlar: [string, ReactNode][] }) {
  return (
    <dl className="detay-satirlar">
      {satirlar.map(([ad, deger]) => (
        <div key={ad}><dt>{ad}</dt><dd>{deger ?? <em>Belirtilmedi</em>}</dd></div>
      ))}
    </dl>
  );
}
