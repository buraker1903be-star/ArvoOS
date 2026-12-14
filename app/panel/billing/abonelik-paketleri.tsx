"use client";

import { useState } from "react";
import { GonderDugmesi } from "../components/gonder-dugmesi";
import { DurumEtiketi } from "../components/ui";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import {
  ARVOLAB_KREDI_PAKETLERI, DONEM_ADI, EK_KULLANICI, KURULUM, PAKET_ADI, STANDART_EK_KULLANICI_METNI, USD_KATALOG,
  donemFiyati, usdYaz, type Donem, type UsdPaket, type UsdUrun,
} from "@/lib/abonelik/usd-katalog";
import { EYLEM_ADI, USD_ODEME, paketEylemi } from "@/lib/abonelik/satin-alma-talebi";
import { satinAlmaTalebiOlustur } from "./satin-alma-actions";
import "./abonelik.css";

export type PaketUrunu = {
  kod: UsdUrun;
  ad: string;
  rozet: string;
  abone: boolean;
  /** Kartta durum satırı: "Pro karşılığı · TL abonelik", "Abone değil"… */
  durum: string;
  /** USD kataloğundaki karşılığı; abone değilse ya da bilinmiyorsa null. */
  mevcut: UsdPaket | null;
  /** Mevcut paketin kendi adı (ArvoOS: "Özel kurum"); katalogda karşılığı yoksa paketlerin üstünde yazılır. */
  mevcutAd: string | null;
};

/*
  ABONELİK VE PAKETLER (14.12.2026, kurum sahibinin isteği). Sağ ana kart:
  önce üç ürün kartı (ArvoOS, ArvoLab, ArvoCal); seçilen ürünün YALNIZCA
  kendi Standart / Plus / Pro paketleri aynı kartın içinde, aylık ↔ yıllık
  fiyatla ve her paketin durumuyla (Satın al / Paketi yükselt / Mevcut
  paketiniz). Eskiden üç ürünün dokuz paketi sayfanın altında art arda
  diziliyordu; 1440×900'de ilk ekranda hiçbir paket görünmüyor ve
  kartlarda düğme yoktu.

  Ödeme kapalıyken (USD_ODEME.acik = false, Paddle pilotu ayrı adım) düğme
  "Satın alma talebi oluştur": talep numarası bildirimde ve Taleplerim'de
  döner. Tutar formdan gitmez; sunucu katalogdan hesaplar.

  Ürün seçimi istemci durumu (sayfa yenilenmez); ürün kartları
  aria-pressed düğmeleri, dönem seçimi radyo grubu.
*/
export function AbonelikPaketleri({ urunler, yonetebilir, varsayilan }: { urunler: PaketUrunu[]; yonetebilir: boolean; varsayilan?: UsdUrun }) {
  const [secili, setSecili] = useState<UsdUrun>(varsayilan ?? urunler[0]?.kod ?? "arvoos");
  const [donem, setDonem] = useState<Donem>("aylik");
  const urun = urunler.find((u) => u.kod === secili) ?? urunler[0];
  if (!urun) return null;
  const birim = donem === "aylik" ? "/ ay" : "/ yıl";
  return (
    <div className="abk-pk">
      <div className="abk-pk-urunler" role="group" aria-label="Ürün seçin">
        {urunler.map((u) => (
          <button key={u.kod} type="button" className="abk-pk-urun" aria-pressed={u.kod === secili} data-urun={u.kod} onClick={() => setSecili(u.kod)}>
            <span className="abk-rozet" aria-hidden="true">{u.rozet}</span>
            <span className="abk-pk-urun-metin"><b>{u.ad}</b><small>{u.durum}</small></span>
          </button>
        ))}
      </div>

      <div className="abk-pk-bas">
        <h3>{urun.ad} paketleri</h3>
        <div className="abk-donem-secimi" role="radiogroup" aria-label="Ödeme dönemi">
          {(["aylik", "yillik"] as const).map((d) => (
            <button key={d} type="button" role="radio" aria-checked={donem === d} className="abk-donem-secenek" onClick={() => setDonem(d)}>
              {DONEM_ADI[d]}{d === "yillik" ? <small>2 ay bedava</small> : null}
            </button>
          ))}
        </div>
      </div>

      {urun.abone && !urun.mevcut && urun.mevcutAd ? (
        /* Özel kurum gibi katalog dışı paket (14.12.2026): üç USD paketinden hiçbiri "Mevcut paketiniz" değil; mevcut paket burada adıyla. */
        <p className="abk-pk-mevcut" title="Kendi fiyatı ve kotasıyla sürer">Mevcut paketiniz: <b>{urun.mevcutAd}</b> · TL · USD paketlerinin karşılığı değil</p>
      ) : null}
      <ul className="abk-pk-paketler" aria-label={`${urun.ad} paketleri`} data-urun={urun.kod}>
        {USD_KATALOG.filter((s) => s.urun === urun.kod).map((s) => {
          const eylem = paketEylemi(urun.abone, urun.mevcut, s.paket);
          return (
            <li key={s.paket} className="abk-pk-paket" data-paket={s.paket} data-eylem={eylem}>
              <div className="abk-pk-paket-bas">
                <b>{PAKET_ADI[s.paket]}</b>
                {eylem === "mevcut" ? <DurumEtiketi ton="success">Mevcut paketiniz</DurumEtiketi> : null}
              </div>
              <p className="abk-paket-fiyat"><strong>{usdYaz(donemFiyati(s, donem))}</strong><small>{birim}</small></p>
              <p className="abk-paket-alt">{donem === "yillik" ? `aylık ${usdYaz(s.aylikSent)} yerine` : `yıllık ödemede ${usdYaz(s.yillikSent)}`}</p>
              <div className="abk-pk-eylem">
                {eylem === "mevcut" ? (
                  <button type="button" className={dugmeSinifi({ tur: "ikincil", boyut: "sik", tamGenislik: true })} disabled>Mevcut paketiniz</button>
                ) : yonetebilir ? (
                  <form action={satinAlmaTalebiOlustur}>
                    <input type="hidden" name="urun" value={urun.kod} />
                    <input type="hidden" name="paket" value={s.paket} />
                    <input type="hidden" name="donem" value={donem} />
                    {/* Tek düğme standardı (14.12.2026): Satın al, Paketi yükselt ve Paketi değiştir AYNI bileşen ve stil
                        (ArvoCal'daki satın alma düğmesi: dolu birincil, tam genişlik). Eskiden "değiştir" ikincil (beyaz)
                        çiziliyordu; Özel kurum kataloğun dışına çıkınca ArvoOS'un üç düğmesi de beyaz kaldı. */}
                    <GonderDugmesi className={dugmeSinifi({ tur: "birincil", boyut: "sik", tamGenislik: true })} bekleyenEtiket="Talep oluşturuluyor…">
                      {USD_ODEME.acik ? EYLEM_ADI[eylem] : "Satın alma talebi oluştur"}
                    </GonderDugmesi>
                  </form>
                ) : <button type="button" className={dugmeSinifi({ tur: "ikincil", boyut: "sik", tamGenislik: true })} disabled title="Abonelik yönetme yetkisi gerekir">{EYLEM_ADI[eylem]}</button>}
                {eylem !== "mevcut" ? <small className="abk-pk-eylem-not">{EYLEM_ADI[eylem]}{USD_ODEME.acik ? "" : " · ödeme henüz etkin değil"}</small> : <small className="abk-pk-eylem-not">{urun.kod === "arvoos" ? "TL aboneliğiniz kendi fiyatıyla sürer" : "Aboneliğiniz sürer"}</small>}
              </div>
              <ul className="abk-paket-maddeler">
                {s.ozellikler.slice(0, 4).map((m) => <li key={m}>{m}</li>)}
                {s.ozellikler.length > 4 ? <li className="abk-pk-daha">+{s.ozellikler.length - 4} özellik daha</li> : null}
              </ul>
            </li>
          );
        })}
      </ul>

      {urun.kod === "arvoos" ? (
        <p className="abk-pk-ek">Ek kullanıcı {usdYaz(donem === "aylik" ? EK_KULLANICI.aylikSent : EK_KULLANICI.yillikSent)} {birim} (Plus&apos;ta en fazla 5; {STANDART_EK_KULLANICI_METNI.toLocaleLowerCase("tr-TR")}) · destekli kurulum {usdYaz(KURULUM.destekli)} tek seferlik</p>
      ) : urun.kod === "arvolab" ? (
        <p className="abk-pk-ek">AI kredi paketleri ({ARVOLAB_KREDI_PAKETLERI.map((k) => k.kredi).join(" / ")} kredi) abonelikten ayrı, tek seferlik; fiyat kararı bekleniyor. Pro&apos;da AI kredisi sınırsız.</p>
      ) : null}
      <p className="abk-pk-ek">USD fiyatlarına vergi dahil değildir. {USD_ODEME.acik ? "" : "Kartla USD ödeme henüz açılmadı: düğme satın alma talebi oluşturur ve numarasını verir; ücret ya da abonelik değişmez."}</p>
    </div>
  );
}
