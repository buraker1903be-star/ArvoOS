import type { ReactNode } from "react";
import { formatPersonName } from "@/lib/format-name";
import { formatPhone } from "@/lib/format-phone";
import { takipEtiketi, takipDurumu, type KayitTuru } from "@/lib/crm-takip";
import { TakipEylemleri, HatirlaticiEylemi } from "../../takip/takip-bilesenleri";
import type { Takip } from "../../takip/takip-sunucu";
import { DetaySimgesi } from "./simgeler";

/*
  SAĞ PANEL: müşteri (tam ad), sorumlu, iletişim ve sonraki takip.
  Sonraki takip, kaydın kullanıcının GÖREBİLDİĞİ en yakın açık
  hatırlatıcısı (RLS: personel kendisininkini, yönetici kurumunkileri);
  Ertele · Tamamla aynı sunucu işlemleri. Temsilci değişince hatırlatıcının
  sorumlusu kendiliğinden değişmez; yönetici kendi yetkisiyle yönetir.
*/
const basHarf = (ad: string) => ad.split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("");

export function YanMusteri({ ad, alt, sorumlu, eposta, telefon, musteriSayfasi }: {
  ad: string; alt?: string | null; sorumlu?: string | null; eposta?: string | null; telefon?: string | null; musteriSayfasi?: string;
}) {
  const tamAd = formatPersonName(ad) || ad;
  return (
    <section className="detay-yan-kart" aria-label="Müşteri">
      <div className="detay-musteri-kimlik">
        <span className="detay-avatar" aria-hidden="true">{basHarf(tamAd)}</span>
        <div>
          <h2>{musteriSayfasi ? <a href={musteriSayfasi}>{tamAd}</a> : tamAd}</h2>
          <small>{alt || "Müşteri"}</small>
        </div>
      </div>
      <dl className="detay-iletisim">
        <div><dt><DetaySimgesi ad="kisi" />Sorumlu</dt><dd>{sorumlu ? formatPersonName(sorumlu) : <em>Atanmamış</em>}</dd></div>
        <div><dt><DetaySimgesi ad="eposta" />E-posta</dt><dd>{eposta ? <a href={`mailto:${eposta}`}>{eposta}</a> : <em>Yok</em>}</dd></div>
        <div><dt><DetaySimgesi ad="telefon" />Telefon</dt><dd>{telefon ? <a href={`tel:${telefon}`}>{formatPhone(telefon)}</a> : <em>Yok</em>}</dd></div>
      </dl>
    </section>
  );
}

export function YanTakip({ takipler, simdi, tur, kayitId, baslik }: { takipler: Takip[]; simdi: Date; tur: KayitTuru; kayitId: string; baslik: string }) {
  const ilk = takipler[0];
  return (
    <section className="detay-yan-kart detay-takip" aria-labelledby="detay-takip-baslik">
      <h2 id="detay-takip-baslik"><DetaySimgesi ad="takvim" />Sonraki takip</h2>
      {ilk ? (
        <>
          <p className="detay-takip-ad">{ilk.title}</p>
          <p className="detay-takip-zaman" data-durum={takipDurumu(new Date(ilk.starts_at), simdi)}>{takipEtiketi(new Date(ilk.starts_at), simdi)}</p>
          <TakipEylemleri id={ilk.id} birincilTamamla />
        </>
      ) : <p className="detay-takip-bos">Planlı takip yok.</p>}
      <HatirlaticiEylemi tur={tur} kayitId={kayitId} baslik={baslik} takipler={takipler} simdi={simdi} />
    </section>
  );
}

export function YanKart({ baslik, simge, children }: { baslik: string; simge: string; children: ReactNode }) {
  return (
    <section className="detay-yan-kart" aria-label={baslik}>
      <h2><DetaySimgesi ad={simge} />{baslik}</h2>
      {children}
    </section>
  );
}

/*
  BİLGİ ŞERİDİ (09.12.2026, çekmece görünümü): sağ paneldeki müşteri
  kartının kompakt hâli, Özet'in başında tek satır. Çekmecede sağ sütun
  yok; eskiden 360 px'lik müşteri sütunu 880 px'lik çekmecede Özet'i
  yarıya indiriyordu.
*/
export function BilgiSeridi({ ad, sorumlu, eposta, telefon, musteriSayfasi }: {
  ad: string; sorumlu?: string | null; eposta?: string | null; telefon?: string | null; musteriSayfasi?: string;
}) {
  const tamAd = formatPersonName(ad) || ad;
  return (
    <dl className="detay-bilgi-serit" aria-label="Müşteri ve sorumlu">
      <div><dt><DetaySimgesi ad="kisi" />Müşteri</dt><dd>{musteriSayfasi ? <a href={musteriSayfasi}>{tamAd}</a> : tamAd}</dd></div>
      <div><dt><DetaySimgesi ad="kisi" />Sorumlu</dt><dd>{sorumlu ? formatPersonName(sorumlu) : <em>Atanmamış</em>}</dd></div>
      <div><dt><DetaySimgesi ad="telefon" />Telefon</dt><dd>{telefon ? <a href={`tel:${telefon}`}>{formatPhone(telefon)}</a> : <em>Yok</em>}</dd></div>
      <div><dt><DetaySimgesi ad="eposta" />E-posta</dt><dd>{eposta ? <a href={`mailto:${eposta}`}>{eposta}</a> : <em>Yok</em>}</dd></div>
    </dl>
  );
}
