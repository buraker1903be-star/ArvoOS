import Link from "next/link";
import type { EtkinlikSatiri, EtkinlikTuru } from "./ana-etkinlik-veri";
import "./ana-oncelikler.css";
import "./ana-etkinlikler.css";

/*
  ANA EKRAN: SON ETKİNLİKLER (03.12.2026, mockup). Kayıt geçmişinden son
  üç işlem (ana-etkinlik-veri.ts); ana ekran ızgarasının sağ alt bölümü,
  solunda Talep hareketi (SeriKarti). Telefonda ilk satır.
*/
export function SonEtkinlikler({ satirlar }: { satirlar: EtkinlikSatiri[] | null }) {
  return (
    <section className="ana-bolum ana-etkinlikler" aria-labelledby="ana-etkinlikler-baslik">
      <header className="ana-bolum-bas">
        <h2 id="ana-etkinlikler-baslik">Son etkinlikler</h2>
      </header>
      {satirlar === null ? (
        <p className="ana-bolum-bos ana-bolum-yuklenemedi" role="status">Etkinlikler yüklenemedi.</p>
      ) : satirlar.length ? (
        <div className="ana-bolum-govde">
          <ol className="ana-etkinlik-liste">
            {satirlar.map((e) => {
              const ic = (
                <>
                  <span className="ana-etkinlik-simge" data-tur={e.tur} aria-hidden="true"><EtkinlikSimgesi tur={e.tur} /></span>
                  <span className="ana-etkinlik-metin">
                    <span className="ana-etkinlik-baslik">{e.baslik}</span>
                    {e.ilgili ? <span className="ana-etkinlik-ilgili">{e.ilgili}</span> : null}
                  </span>
                  {/* Zaman satırın sağında, kısaltılmadan (mockup). İşlemi yapan kişi zamanın ipucunda ve
                      ekran okuyucuda: sağ sütunda adla birlikte durduğunda kayıt adlarını "Hakan Öztürk – Yüksek li…" diye kesiyordu (1440×760, ölçüldü). */}
                  <span className="ana-etkinlik-kim" title={e.kim}><span className="sr-only">{e.kim} · </span><time dateTime={e.zamanIso}>{e.zaman}</time></span>
                  {e.href ? <svg className="ana-satir-ok" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg> : null}
                </>
              );
              return (
                <li key={e.id}>
                  {e.href ? <Link className="ana-etkinlik-satir" href={e.href}>{ic}</Link> : <div className="ana-etkinlik-satir">{ic}</div>}
                </li>
              );
            })}
          </ol>
        </div>
      ) : (
        <p className="ana-bolum-bos">Henüz etkinlik yok. Talep, teklif, sözleşme ve işlerde yapılan işlemler burada görünür.</p>
      )}
    </section>
  );
}

function EtkinlikSimgesi({ tur }: { tur: EtkinlikTuru }) {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {tur === "talep" ? <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5" /><path d="M12 11v6M9 14h6" /></>
        : tur === "teklif" ? <><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /><path d="M8.5 10.5h7M8.5 13.5h4.5" /></>
        : tur === "sozlesme" ? <><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></>
        : <><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z" /><path d="m4 7.5 8 4.5 8-4.5M12 12v9" /></>}
    </svg>
  );
}
