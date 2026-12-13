"use client";

import { useState } from "react";
import {
  ARVOLAB_KREDI_PAKETLERI, DONEM_ADI, EK_KULLANICI, KURULUM, PAKET_ADI, STANDART_EK_KULLANICI_METNI, URUN_ADI, USD_KATALOG, USD_URUNLER,
  donemFiyati, usdYaz, type Donem,
} from "@/lib/abonelik/usd-katalog";
import "./abonelik.css";

/*
  PAKET KARŞILAŞTIRMASI (13.12.2026, USD kataloğu). Üç ürün × Standart /
  Plus / Pro; Aylık ↔ Yıllık seçimi bütün kartları birlikte çevirir.
  Rakamlar lib/abonelik/usd-katalog.ts'ten (onaylanan tablo, testli).

  SATIN ALMA DÜĞMESİ YOK: USD tahsilatı Paddle pilotuyla (ArvoLab aylık +
  kredi paketi) ayrı adımda açılacak. Bugün bir düğme koymak ya PayTR'nin
  TL yoluna yanlış fiyatla gitmek ya da çalışmayan bir düğme demekti.
  Kartın altındaki not bunu söylüyor; mevcut abonelik değişmez.

  Seçim bir radyo grubu (role=radiogroup): iki durumlu, klavyede oklarla
  değil Tab + Boşluk ile; iki seçenekte ok gezinmesi kazandırmıyor.
*/
export function PaketKarsilastirma({ mevcutPaketler = {} }: { mevcutPaketler?: Partial<Record<string, string>> }) {
  const [donem, setDonem] = useState<Donem>("aylik");
  const birim = donem === "aylik" ? "/ ay" : "/ yıl";
  return (
    <div className="abk-karsilastirma">
      <div className="abk-donem-secimi" role="radiogroup" aria-label="Ödeme dönemi">
        {(["aylik", "yillik"] as const).map((d) => (
          <button key={d} type="button" role="radio" aria-checked={donem === d} className="abk-donem-secenek" onClick={() => setDonem(d)}>
            {DONEM_ADI[d]}{d === "yillik" ? <small>2 ay bedava</small> : null}
          </button>
        ))}
      </div>
      {USD_URUNLER.map((urun) => (
        <section key={urun} className="abk-urun-paketleri" aria-label={`${URUN_ADI[urun]} paketleri`} data-urun={urun}>
          <header className="abk-urun-paket-bas">
            <h3>{URUN_ADI[urun]}</h3>
            {mevcutPaketler[urun] ? <small>Bugünkü aboneliğiniz: {mevcutPaketler[urun]}</small> : <small>Aboneliğiniz yok</small>}
          </header>
          <ul className="abk-paketler">
            {USD_KATALOG.filter((s) => s.urun === urun).map((s) => (
              <li key={s.paket} className="abk-paket" data-paket={s.paket}>
                <b className="abk-paket-ad">{PAKET_ADI[s.paket]}</b>
                <p className="abk-paket-fiyat"><strong>{usdYaz(donemFiyati(s, donem))}</strong><small>{birim}</small></p>
                <p className="abk-paket-alt">{donem === "yillik" ? `aylık ${usdYaz(s.aylikSent)} yerine` : `yıllık ödemede ${usdYaz(s.yillikSent)}`}</p>
                <ul className="abk-paket-maddeler">
                  {s.ozellikler.map((m) => <li key={m}>{m}</li>)}
                </ul>
              </li>
            ))}
          </ul>
          {urun === "arvoos" ? (
            <dl className="abk-ek-kalemler">
              <div><dt>Ek kullanıcı</dt><dd>{usdYaz(donem === "aylik" ? EK_KULLANICI.aylikSent : EK_KULLANICI.yillikSent)} {birim} · Plus&apos;ta en fazla 5, Pro&apos;da 15 kullanıcının üzeri için · Standart&apos;ta yok: {STANDART_EK_KULLANICI_METNI}</dd></div>
              <div><dt>Kurulum</dt><dd>Kendi kendine kurulum ücretsiz · Destekli kurulum {usdYaz(KURULUM.destekli)} tek seferlik</dd></div>
            </dl>
          ) : null}
          {urun === "arvolab" ? (
            <dl className="abk-ek-kalemler">
              <div><dt>AI kredi paketleri</dt><dd>
                <span className="abk-kredi-paketleri">{ARVOLAB_KREDI_PAKETLERI.map((k) => <span key={k.kredi} className="abk-kredi">{new Intl.NumberFormat("tr-TR").format(k.kredi)} kredi<small>{k.fiyatSent === null ? "fiyat kararı bekleniyor" : usdYaz(k.fiyatSent)}</small></span>)}</span>
                Tek seferlik, abonelikten ayrı kalem. Pro pakette AI kredisi sınırsız.
              </dd></div>
            </dl>
          ) : null}
        </section>
      ))}
      <p className="ek-not">USD fiyatlarına vergi dahil değildir. Kartla USD ödeme yakında açılacak; bugünkü TL aboneliğiniz bu tablodan etkilenmez ve kendi fiyatı ve dönemiyle sürer.</p>
    </div>
  );
}
