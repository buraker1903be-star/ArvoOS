"use client";

import "./portal-ara-surum.css";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "@/app/panel/components/ui/kart.css";
import "@/app/panel/components/ui/os5-bilesenler.css";
import { useActionState, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { araSurumYorumla, type AraSurumYorumState, type TakipAraSurumu } from "../../takip/actions";
import { alintiSorunu, alintiyiTemizle, belgeyiCoz, YORUM_EN_COK, type BelgeBlogu, type BelgeMetni } from "@/lib/arvolab-belge";
import { formatDateTime } from "./status-view";

/*
  ARA SÜRÜM (14.12.2026). Uzmanın ArvoLab'da yazdığı metnin PAYLAŞILAN
  sürümü: uzman sonra yazmaya devam etse de burada aynı metin durur, ta ki
  yeniden paylaşana kadar. Müşteri metinden bir bölüm seçer, yorumunu
  yazar; yorum seçilen alıntıyla birlikte uzmana gider.

  Seçim document'in selectionchange olayından okunuyor ve yalnızca
  makalenin İÇİNDEKİ boş olmayan seçim alınıyor: yorum kutusuna tıklamak
  seçimi kapatır, o an alıntı kaybolsaydı müşteri hiçbir zaman yazamazdı.
  Belge HTML'e çevrilmeden React düğümleriyle çiziliyor (lib/arvolab-belge).
*/

function Metin({ m }: { m: BelgeMetni }) {
  if ("kesme" in m) return <br />;
  let d: ReactNode = m.metin;
  if (m.alti) d = <u>{d}</u>;
  if (m.italik) d = <em>{d}</em>;
  if (m.kalin) d = <strong>{d}</strong>;
  return <>{d}</>;
}

function Blok({ b }: { b: BelgeBlogu }) {
  const ic = b.cocuklar.map((c, i) => ("cocuklar" in c ? <Blok key={i} b={c} /> : <Metin key={i} m={c} />));
  switch (b.tur) {
    case "paragraf": return <p>{ic}</p>;
    case "baslik": {
      // Sayfanın kendi başlıkları h1–h2; belge başlıkları h3'ten aşağı iner.
      const Etiket = (["h3", "h3", "h4", "h5", "h6", "h6"] as const)[(b.seviye ?? 2) - 1];
      return <Etiket>{ic}</Etiket>;
    }
    case "liste": return <ul>{ic}</ul>;
    case "sirali": return <ol>{ic}</ol>;
    case "madde": return <li>{ic}</li>;
    case "alinti": return <blockquote>{ic}</blockquote>;
    case "tablo": return <div className="prt-ara-tablo"><table><tbody>{ic}</tbody></table></div>;
    case "satir": return <tr>{ic}</tr>;
    case "hucre": return <td>{ic}</td>;
    default: return <div>{ic}</div>;
  }
}

function Gonder() {
  const { pending } = useFormStatus();
  return <button type="submit" className={dugmeSinifi()} disabled={pending} aria-busy={pending || undefined}>{pending ? "Gönderiliyor…" : "Yorumu gönder"}</button>;
}

const bos: AraSurumYorumState = { error: null, success: null, araSurum: undefined };

export function PortalAraSurum({ kod, ilk }: { kod: string; ilk: TakipAraSurumu }) {
  const [durum, eylem] = useActionState(araSurumYorumla, bos);
  /* Sunucu güncel sürümü döndürdüyse (yeni yorum ya da yeni paylaşım) o geçerli; null → paylaşım kalktı. */
  const surum = durum.araSurum === undefined ? ilk : durum.araSurum;
  const makale = useRef<HTMLElement>(null);
  const [alinti, setAlinti] = useState("");
  const [metin, setMetin] = useState("");
  const [yerelHata, setYerelHata] = useState<string | null>(null);

  useEffect(() => {
    const dinle = () => {
      const secim = document.getSelection();
      const kok = makale.current;
      if (!secim || secim.isCollapsed || !kok) return;
      if (!secim.anchorNode || !secim.focusNode || !kok.contains(secim.anchorNode) || !kok.contains(secim.focusNode)) return;
      const yeni = alintiyiTemizle(secim.toString());
      if (yeni) { setAlinti(yeni); setYerelHata(null); }
    };
    document.addEventListener("selectionchange", dinle);
    return () => document.removeEventListener("selectionchange", dinle);
  }, []);

  /* Başarıdan sonra kutu ve alıntı boşalır (aynı yere ikinci yorum için yeniden seçilir). Önceki duruma göre, çizim sırasında. */
  const [oncekiDurum, setOncekiDurum] = useState(durum);
  if (durum !== oncekiDurum) {
    setOncekiDurum(durum);
    if (durum.success) { setMetin(""); setAlinti(""); }
  }

  if (!surum) {
    return <section className="panel-card opd-kart5"><p className="prt-bos">Ekibiniz paylaşımı kaldırdı; yeni bir sürüm paylaşıldığında burada görünür.</p></section>;
  }

  const bloklar = belgeyiCoz(surum.content);
  const gonder = (olay: FormEvent<HTMLFormElement>) => {
    const sorun = alintiSorunu(surum.content, alinti);
    if (sorun) { olay.preventDefault(); setYerelHata(sorun); }
  };

  return (
    <div className="prt-ara">
      <section className="panel-card opd-kart5 prt-ara-belge-kart" aria-labelledby="prt-ara-baslik">
        <div className="opd-kart5-bas">
          <h2 id="prt-ara-baslik">Ara sürüm</h2>
          <span>{formatDateTime(surum.paylasildi)} · {surum.kelime.toLocaleString("tr-TR")} kelime</span>
        </div>
        <p className="prt-not">Ekibinizin sizinle paylaştığı sürüm. Yorum yazmak için metinden bir bölüm seçin.</p>
        <article ref={makale} className="prt-ara-belge" aria-label="Paylaşılan metin" data-paylasim={surum.paylasimId}>
          {bloklar.length ? bloklar.map((b, i) => <Blok key={i} b={b} />) : <p className="prt-bos">Bu sürümde gösterilecek metin yok.</p>}
        </article>
      </section>

      <aside className="prt-ara-yan" aria-label="Yorumlar">
        <section className={alinti ? "panel-card opd-kart5 prt-ara-form-kart is-secili" : "panel-card opd-kart5 prt-ara-form-kart"} aria-labelledby="prt-ara-yorum-baslik">
          <div className="opd-kart5-bas"><h2 id="prt-ara-yorum-baslik">Yorum yazın</h2></div>
          <form action={eylem} onSubmit={gonder} className="prt-ara-form">
            <input type="hidden" name="tracking_code" value={kod} />
            <input type="hidden" name="paylasim_id" value={surum.paylasimId} />
            <input type="hidden" name="alinti" value={alinti} />
            {alinti ? (
              <div className="prt-ara-secim">
                <span>Seçilen metin</span>
                <blockquote data-alinti>“{alinti}”</blockquote>
                <button type="button" className="prt-metin-bag" onClick={() => setAlinti("")}>Seçimi kaldır</button>
              </div>
            ) : <p className="prt-bos">Metinden yorumlamak istediğiniz bölümü seçin.</p>}
            <label className="prt-alan">
              <span className="prt-gizli">Yorumunuz</span>
              <textarea className="os5-metin prt-girdi" name="metin" rows={3} maxLength={YORUM_EN_COK} required value={metin} onChange={(e) => setMetin(e.target.value)} placeholder="Ör. Bu cümleyi daha sade yazabilir miyiz?" disabled={!alinti} />
            </label>
            <label className="prt-alan prt-ara-ad">
              <span className="prt-ara-etiket">Adınız (isteğe bağlı)</span>
              <input className="os5-girdi prt-girdi" name="yazan" maxLength={120} autoComplete="name" disabled={!alinti} />
            </label>
            {yerelHata || durum.error ? <p className="prt-hata" role="alert">{yerelHata ?? durum.error}</p> : null}
            {/* Yeni bir seçim yapılınca önceki "iletildi" yazısı kalkar. */}
            {durum.success && !yerelHata && !alinti ? <p className="prt-basari" role="status">{durum.success}</p> : null}
            <div className="prt-soru-eylem">{alinti ? <Gonder /> : null}</div>
          </form>
        </section>

        <section className="panel-card opd-kart5" aria-labelledby="prt-ara-yorumlar-baslik">
          <div className="opd-kart5-bas"><h2 id="prt-ara-yorumlar-baslik">Yorumlarınız</h2>{surum.yorumlar.length ? <span>{surum.yorumlar.length}</span> : null}</div>
          {surum.yorumlar.length ? (
            <ol className="prt-ara-yorumlar">
              {surum.yorumlar.map((y) => (
                <li key={y.id}>
                  <blockquote>“{y.alinti}”</blockquote>
                  <p>{y.metin}</p>
                  <small>{y.yazan || "Siz"} · {formatDateTime(y.created_at)}</small>
                </li>
              ))}
            </ol>
          ) : <p className="prt-bos">Bu sürüme henüz yorum yazmadınız.</p>}
        </section>
      </aside>
    </div>
  );
}
