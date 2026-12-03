"use client";

import { useEffect, useRef, useState } from "react";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { Dugme } from "@/app/panel/components/ui";
import { kurusOku, liraYazisi } from "@/lib/turkish-amount";
import {
  EN_COK_TAKSIT,
  ODEME_TURLERI,
  PLAN_ADLARI,
  esitBol,
  esitDagit,
  hazirPlan,
  kayitliTur,
  odemeTuruMu,
  planDegistir,
  planMetni,
  planSorunlari,
  planToplami,
  satirEkle,
  satirSil,
  takvimdenSatirlar,
  takvimeCevir,
  turuDuzelt,
  yeniToplamaTasi,
  type OdemeSatiri,
  type OdemeTuru,
} from "@/lib/odeme-plani";
import "./odeme-plani-duzenleyici.css";

/*
  ÖDEME PLANI DÜZENLEYİCİ (03.12.2026). Teklif oluşturma, direkt sözleşme,
  teklif ve sözleşme detayındaki "Ödeme planı → Düzenle" çekmecesi aynı
  bileşeni kullanır. Kurallar lib/odeme-plani.ts'de (sunucu da aynılarını
  uygular: gelenPlaniDogrula).

  Eskiden: plan bir açılır listeden seçiliyor, özel planda yalnızca YÜZDE
  giriliyor, açıklamalar sabit ("Son Ödeme" + "Sözleşme Onayıyla" gibi
  koşullar) ve vade tarihleri ayrı bir kutuda toplanıyordu; sunucu toplamı
  tutmayan planı sessizce ölçekliyordu. Şimdi:
   • Sütun sırası Taksit → Açıklama → Tarih → Tutar; her satır düzenlenir.
   • Hazır plan seçilince satırlar varsayılan açıklamalarla, ödenecek
     toplam eşit bölünerek kurulur; artan kuruş SON takside.
   • Satır ekle / Satırı sil öteki satırların elle girilen tutarını
     korur; satır sayısı hazır plandan farklılaşınca plan Özel Taksit Planı
     olur. "Tutarları eşit dağıt" açıklama ve tarihlere dokunmaz.
   • Bir satırın tarihi değişince öteki satırlar yerinde kalır.
   • Ödenecek toplam, Taksitler toplamı, Kalan fark anlık. Taksitler
     toplamı birebir tutmadan ya da bir taksidin tarihi eksikken kayıt
     yapılamaz (gizli zorunlu alan formu durdurur; sunucu yine doğrular).
   • Ödenecek toplam değişirse (teklif formunda tutar yazılırken) plan
     yeni toplama taşınır: açıklama ve tarihler korunur.
*/

type Satir = OdemeSatiri & { _k: number };
export type PlanDurumu = { tur: OdemeTuru; satirlar: Satir[] };

let sayac = 0;
const anahtarla = (satirlar: readonly OdemeSatiri[]): Satir[] =>
  satirlar.map((s) => ("_k" in s && typeof (s as Satir)._k === "number" ? (s as Satir) : { ...s, _k: ++sayac }));

function ilkDurum(tur: unknown, takvim: unknown, toplam: number): PlanDurumu {
  const satirlar = takvimdenSatirlar(takvim);
  if (satirlar.length) return { tur: kayitliTur(tur, satirlar.length), satirlar: anahtarla(satirlar) };
  const t: OdemeTuru = odemeTuruMu(tur) ? tur : "cash";
  return { tur: t, satirlar: anahtarla(hazirPlan(t, toplam)) };
}

const para = (kurus: number) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(kurus / 100);

/** Plan durumu; ödenecek toplam değişince plan yeni toplama taşınır (çizim sırasında, efektsiz). */
export function useOdemePlani(tur: unknown, takvim: unknown, toplam: number) {
  const [durum, setDurum] = useState<PlanDurumu>(() => ilkDurum(tur, takvim, toplam));
  const [oncekiToplam, setOncekiToplam] = useState(toplam);
  if (oncekiToplam !== toplam) {
    setOncekiToplam(toplam);
    setDurum((d) => ({ ...d, satirlar: anahtarla(yeniToplamaTasi(d.satirlar, d.tur, toplam)) }));
  }
  const sifirla = () => setDurum(ilkDurum(tur, takvim, toplam));
  return { durum, setDurum, sifirla };
}

export function OdemePlaniDuzenleyici({
  durum,
  setDurum,
  toplam,
  sifirla,
  adlar = { tur: "payment_plan_type", metin: "payment_plan_text", takvim: "payment_schedule" },
  baslik = "Ödeme planı",
}: {
  durum: PlanDurumu;
  setDurum: (d: PlanDurumu | ((d: PlanDurumu) => PlanDurumu)) => void;
  toplam: number;
  /** Form sıfırlanınca (çekmecede Vazgeç) ilk değerlere dönmek için. */
  sifirla?: () => void;
  /** Form alan adları; `metin` null ise plan metni gönderilmez (teklifte açıklama ayrı bir alan). */
  adlar?: { tur: string; metin: string | null; takvim: string };
  baslik?: string;
}) {
  const kok = useRef<HTMLDivElement>(null);
  const engel = useRef<HTMLInputElement>(null);
  /* Tutar kutusu yazılırken metin olduğu gibi kalır; odak çıkınca biçimlenir. */
  const [yazilan, setYazilan] = useState<Record<number, string>>({});
  const { tur, satirlar } = durum;
  const sorunlar = planSorunlari(satirlar, toplam);
  const taksitToplami = planToplami(satirlar);
  const fark = toplam - taksitToplami;
  const satirSorunu = (i: number, alan: string) => sorunlar.find((s) => s.satir === i && s.alan === alan);

  /* Kayıt engeli: gizli zorunlu alan, ilk sorunun metniyle. Sunucu da aynı kuralları uygular. */
  const ilkSorun = sorunlar[0]?.mesaj ?? "";
  useEffect(() => { engel.current?.setCustomValidity(ilkSorun); }, [ilkSorun]);

  /* Çekmecede Vazgeç formu sıfırlar; denetimli alanlar bunu duymaz, durumu biz geri alırız. */
  const sifirlaRef = useRef(sifirla);
  useEffect(() => { sifirlaRef.current = sifirla; }, [sifirla]);
  useEffect(() => {
    const form = kok.current?.closest("form");
    if (!form) return;
    const geriAl = () => { sifirlaRef.current?.(); setYazilan({}); };
    form.addEventListener("reset", geriAl);
    return () => form.removeEventListener("reset", geriAl);
  }, []);

  const guncelle = (yeni: OdemeSatiri[], yeniTur: OdemeTuru = tur) =>
    setDurum({ tur: turuDuzelt(yeniTur, yeni.length), satirlar: anahtarla(yeni) });
  const satirDegistir = (i: number, parca: Partial<OdemeSatiri>) =>
    guncelle(satirlar.map((s, j) => {
      if (j !== i) return s;
      const yeni = { ...s, ...parca };
      /* Eski kayıttaki koşul, tarih girilince yerini tarihe bırakır. */
      if (parca.tarih) delete yeni.kosul;
      return yeni;
    }));
  const turSec = (yeniTur: OdemeTuru) => {
    setYazilan({});
    guncelle(planDegistir(satirlar, yeniTur, toplam, yeniTur === "custom" ? Math.max(2, satirlar.length) : undefined), yeniTur);
  };
  const adetSec = (n: number) => {
    const adet = Math.min(EN_COK_TAKSIT, Math.max(2, Math.round(n) || 2));
    const yeni: OdemeSatiri[] = satirlar.slice(0, adet);
    while (yeni.length < adet) yeni.push({ aciklama: `${yeni.length + 1}. Taksit`, tarih: "", tutar: 0 });
    setYazilan({});
    guncelle(esitDagit(yeni, toplam), "custom");
  };

  const takvim = takvimeCevir(satirlar, toplam);
  const metin = planMetni(tur, satirlar);
  const esit = esitBol(toplam, satirlar.length);
  const zatenEsit = satirlar.every((s, i) => s.tutar === esit[i]);

  return (
    <div ref={kok} className="wide odeme-plani">
      <input type="hidden" name={adlar.tur} value={tur} />
      {adlar.metin ? <input type="hidden" name={adlar.metin} value={metin} /> : null}
      <input type="hidden" name={adlar.takvim} value={JSON.stringify(takvim)} />

      <div className="odeme-plani-ust">
        <label className="odeme-plani-tur">
          <span>{baslik}</span>
          <select className="os5-secim" value={tur} onChange={(olay) => turSec(olay.target.value as OdemeTuru)}>
            {ODEME_TURLERI.map((t) => <option key={t} value={t}>{PLAN_ADLARI[t]}</option>)}
          </select>
        </label>
        {tur === "custom" ? (
          <label className="odeme-plani-adet">
            <span>Taksit sayısı</span>
            <input className="os5-girdi" type="number" min={2} max={EN_COK_TAKSIT} value={satirlar.length} onChange={(olay) => adetSec(Number(olay.target.value))} />
          </label>
        ) : null}
      </div>

      <div className="odeme-plani-tablo" role="table" aria-label="Taksitler">
        <div className="odeme-plani-satir odeme-plani-bas" role="row">
          <span role="columnheader">Taksit</span>
          <span role="columnheader">Açıklama</span>
          <span role="columnheader">Tarih</span>
          <span role="columnheader" className="odeme-plani-sag">Tutar</span>
          <span role="columnheader"><span className="odeme-plani-gizli">İşlem</span></span>
        </div>
        {satirlar.map((s, i) => {
          const tarihSorunu = satirSorunu(i, "tarih");
          const tutarSorunu = satirSorunu(i, "tutar");
          const ad = `${i + 1}. taksit`;
          return (
            <div className="odeme-plani-satir" role="row" key={s._k} data-taksit={i + 1}>
              <span role="cell" className="odeme-plani-no">{i + 1}</span>
              <span role="cell" className="odeme-plani-aciklama">
                <input
                  className="os5-girdi"
                  value={s.aciklama}
                  maxLength={80}
                  placeholder="Açıklama"
                  aria-label={`${ad} açıklaması`}
                  onChange={(olay) => satirDegistir(i, { aciklama: olay.target.value })}
                />
              </span>
              <span role="cell" className="odeme-plani-tarih" data-hata={tarihSorunu && s.tarih ? "" : undefined}>
                <TarihSecici
                  value={s.tarih}
                  aria-label={`${ad} vade tarihi`}
                  onChange={(deger) => satirDegistir(i, { tarih: deger })}
                />
                {s.kosul && !s.tarih ? <small className="odeme-plani-kosul">{s.kosul}</small> : null}
              </span>
              <span role="cell" className="odeme-plani-tutar">
                <input
                  className="os5-girdi"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label={`${ad} tutarı (₺)`}
                  aria-invalid={tutarSorunu ? true : undefined}
                  value={yazilan[s._k] ?? liraYazisi(s.tutar)}
                  onFocus={(olay) => { setYazilan((y) => ({ ...y, [s._k]: liraYazisi(s.tutar) })); olay.currentTarget.select(); }}
                  onChange={(olay) => {
                    const deger = olay.target.value;
                    setYazilan((y) => ({ ...y, [s._k]: deger }));
                    const kurus = kurusOku(deger);
                    satirDegistir(i, { tutar: Number.isFinite(kurus) ? Math.max(0, kurus) : 0 });
                  }}
                  onBlur={() => setYazilan((y) => { const k = { ...y }; delete k[s._k]; return k; })}
                />
              </span>
              <span role="cell" className="odeme-plani-sil">
                <Dugme
                  tur="sessiz"
                  boyut="sik"
                  aria-label={`${ad} satırını sil`}
                  title="Satırı sil"
                  disabled={satirlar.length <= 1}
                  onClick={() => guncelle(satirSil(satirlar, i))}
                >Sil</Dugme>
              </span>
            </div>
          );
        })}
      </div>

      <div className="odeme-plani-eylem">
        <Dugme tur="ikincil" boyut="sik" disabled={satirlar.length >= EN_COK_TAKSIT} onClick={() => guncelle(satirEkle(satirlar))}>Satır ekle</Dugme>
        <Dugme tur="ikincil" boyut="sik" disabled={zatenEsit} onClick={() => { setYazilan({}); guncelle(esitDagit(satirlar, toplam)); }}>Tutarları eşit dağıt</Dugme>
      </div>

      <dl className="odeme-plani-ozet" aria-live="polite">
        <div><dt>Ödenecek toplam</dt><dd>{para(toplam)}</dd></div>
        <div><dt>Taksitler toplamı</dt><dd>{para(taksitToplami)}</dd></div>
        {fark !== 0 ? (
          <div className="odeme-plani-fark"><dt>Kalan fark</dt><dd>{fark > 0 ? para(fark) : `−${para(-fark)}`}</dd></div>
        ) : null}
      </dl>

      {/* Görünmez zorunlu alan: kurallar tutmazsa tarayıcı formu göndermez ve bu metni gösterir. */}
      <input ref={engel} className="odeme-plani-engel" tabIndex={-1} aria-hidden="true" required value={ilkSorun ? "" : "tamam"} onChange={() => {}} />
      {sorunlar.length ? (
        <ul className="odeme-plani-sorunlar" role="status">
          {sorunlar.slice(0, 4).map((s, i) => <li key={i}>{s.mesaj}</li>)}
          {sorunlar.length > 4 ? <li>…ve {sorunlar.length - 4} sorun daha.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

/** Çekmece içinde kendi durumunu tutan sürüm (sunucu sayfası yalnızca kayıtlı değerleri verir). */
export function OdemePlaniAlani({ tur, takvim, toplam, adlar }: { tur: unknown; takvim: unknown; toplam: number; adlar?: { tur: string; metin: string | null; takvim: string } }) {
  const { durum, setDurum, sifirla } = useOdemePlani(tur, takvim, toplam);
  return <OdemePlaniDuzenleyici durum={durum} setDurum={setDurum} toplam={toplam} sifirla={sifirla} adlar={adlar} />;
}
