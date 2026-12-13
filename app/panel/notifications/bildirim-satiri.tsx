"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { fullTime, relativeTime, type NotificationFeedItem } from "./feed";
import { NotificationIcon } from "./notification-icon";
import "./bildirim-satiri.css";

/*
  KOMPAKT BİLDİRİM SATIRI (13.12.2026). Çekmece ve tam sayfa AYNI satırı
  çiziyor. Eskiden sayfada büyük kartlar (simge, başlık, metin, "Kaydı aç"
  ve "Okundu" düğmeleri), çekmecede ayrı bir satır vardı; aynı bildirim iki
  yerde farklı görünüyor, okunmamış işareti yalnızca bir mavi noktaydı.

  - Satırın kendisi kaynağa gider (talep, iş, yorumun bulunduğu kayıt) ve
    bildirimi okundu sayar.
  - Okundu işareti AYRI bir düğme: bildirimi açmadan okumak için, ekran
    okuyucuda "Okundu işaretle: <başlık>".
  - Okunmamış yalnızca renkle anlatılmaz: başlık kalın ve "Okunmamış"
    yazısı görünür (ekran okuyucu da onu okur).
  - Kayıt artık okunamıyorsa (describe.ts → kayitErisilemez) satır
    bağlantı değildir; nedeni satırda yazar. Eskiden tıklayan kişi
    "Sayfa bulunamadı"ya düşüyordu.
  - Bağlantısı olmayan bildirim (duyuru) tıklanınca metni açılır.
*/
export function BildirimSatiri({ oge, okundu, simdi, onAc, onOkundu }: {
  oge: NotificationFeedItem;
  okundu: boolean;
  simdi: number;
  /** Satır açılınca: okundu işaretler; `acikKalsin` false ise çekmece kapanır (yeni sekme ve metni açma hariç). */
  onAc: (acikKalsin: boolean) => void;
  onOkundu: () => void;
}) {
  const [acik, setAcik] = useState(false);
  const baglanti = oge.href && !oge.erisilemez ? oge.href : null;
  const icerik = (
    <>
      <span className="bld-simge" aria-hidden="true"><NotificationIcon name={oge.icon} size={16} /></span>
      <span className="bld-govde">
        <span className="bld-ust">
          <span className="bld-tur">{oge.label}</span>
          {okundu ? null : <span className="bld-yeni">Okunmamış</span>}
          <time dateTime={oge.createdAt} title={fullTime(oge.createdAt)}>{relativeTime(oge.createdAt, simdi)}</time>
        </span>
        <span className="bld-baslik">{oge.headline}</span>
        <span className={acik ? "bld-ayrinti is-acik" : "bld-ayrinti"}>{oge.detail}</span>
        {oge.erisilemez
          ? <span className="bld-erisilemez">Kayıt artık açılamıyor: silinmiş ya da erişiminiz kaldırılmış.</span>
          : oge.context ? <span className="bld-baglam">{oge.context}</span> : null}
      </span>
    </>
  );
  return (
    <li className={`bld-satir${okundu ? "" : " is-okunmamis"}${oge.erisilemez ? " is-erisilemez" : ""}`} data-tone={oge.tone}>
      {baglanti ? (
        <Link
          className="bld-ana"
          href={baglanti}
          onClick={(olay) => onAc(olay.metaKey || olay.ctrlKey || olay.shiftKey || olay.button === 1)}
        >
          {icerik}
        </Link>
      ) : (
        <button
          type="button"
          className="bld-ana"
          aria-expanded={acik}
          onClick={() => {
            setAcik((once) => !once);
            onAc(true);
          }}
        >
          {icerik}
        </button>
      )}
      {okundu ? <span className="bld-oku-yer" aria-hidden="true" /> : (
        <button type="button" className="os5-ikon-dugme bld-oku" onClick={onOkundu} aria-label={`Okundu işaretle: ${oge.headline}`} title="Okundu işaretle">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
        </button>
      )}
    </li>
  );
}

/** Gün grubu başlığı + satırlar; çekmece ve sayfa aynı iskeleti kullanır. */
export function BildirimGrubu({ etiket, children }: { etiket: string; children: ReactNode }) {
  return (
    <section className="bld-grup" aria-label={etiket}>
      <h3 className="bld-gun">{etiket}</h3>
      <ul className="bld-liste">{children}</ul>
    </section>
  );
}
