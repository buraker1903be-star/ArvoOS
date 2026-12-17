"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { cevrimiciEkipOku, type CevrimiciEkip } from "../hr/oturumlar/cevrimici-actions";
import { cevrimiciMusterilerOku, type CevrimiciMusteriler } from "../crm/portal-cevrimici-actions";
import { cevrimiciIlkOku } from "./os-cevrimici-actions";
import { kisiOturumGecmisiniAc } from "../hr/oturumlar/oturum-gecmisi-cekmecesi";
import { basHarfler } from "./os-apps";
import { OsSimge } from "./os-icons";
import "../components/ui/os5-bilesenler.css";
import "./os-cevrimici.css";

/* Panel dakikada bir sinyal gönderiyor (PresenceHeartbeat); daha sık sormak yeni bilgi getirmez. */
const PERSONEL_YENILEME_MS = 60_000;
/* Portal sekmesi 20 sn'de bir sinyal veriyor; Yeni sorgu ve zaman aşımı sayfa yenilenmeden görünsün. */
const MUSTERI_YENILEME_MS = 20_000;

type Sekme = "personel" | "musteri";

/*
  ÜST ÇUBUKTA ÇEVRİMİÇİ — PERSONEL VE MÜŞTERİ (16.12.2026).

  Eskiden yalnızca personel vardı: avatar yığını + sayı, Personel
  Oturumları verisiyle (hr.oturum.gor; ayrıntı cevrimici-actions.ts).
  Artık iki sayaç YAN YANA: "Personel · N" ve "Müşteri · N". İkisi aynı
  Çevrimiçi menüsünü açar, basılan sayacın sekmesiyle; menü açıkken
  öteki sayaca basmak menüyü kapatmaz, sekmeyi değiştirir.

  Müşteri: doğrulanmış (kodu geçerli, dosyası açık) ve son 90 sn'de
  sinyal vermiş portal oturumları; aynı müşteri iki sekmede, iki cihazda
  ya da iki dosyasında açıksa bir kez (lib/portal-cevrimici.ts). Liste
  kişinin GÖREBİLDİĞİ dosyalarla sınırlı — sunucuda, kendi RLS'iyle
  (portal-cevrimici-actions.ts). 20 sn'de bir sorulur: müşteri "Yeni
  sorgu" ile ayrılınca ya da oturumu zaman aşımına uğrayınca sayaç ve
  liste sayfa yenilenmeden düşer.

  Her sayaç yalnızca yetkisi olana çizilir: sunucu null dönerse o yarı
  yoktur; ikisi de null ise çağıran (OsCanli) eski adsız avatar şeridini
  gösterir. Veri sayfa açıldıktan SONRA istenir (kabuk kritik yolda).
*/
export function OsCevrimiciEkip({ tetik, yetkisizse, personelGorur, musteriGorur }: {
  /** Anlık kanaldan gelen varlık değişikliği sayacı (OsCanli). */
  tetik: number;
  /** İki taraf da yetkisizse gösterilecek eski görünüm. */
  yetkisizse: React.ReactNode;
  personelGorur: boolean;
  musteriGorur: boolean;
}) {
  const [ekip, setEkip] = useState<CevrimiciEkip | null | undefined>(personelGorur ? undefined : null);
  const [musteri, setMusteri] = useState<CevrimiciMusteriler | null | undefined>(musteriGorur ? undefined : null);
  const [hata, setHata] = useState<Partial<Record<Sekme, boolean>>>({});
  const [sekme, setSekme] = useState<Sekme>(personelGorur ? "personel" : "musteri");
  const istek = useRef({ personel: 0, musteri: 0 });
  const detay = useRef<HTMLDetailsElement>(null);

  const ekipYenile = useCallback(async () => {
    if (!personelGorur) return;
    const no = ++istek.current.personel;
    try {
      const sonuc = await cevrimiciEkipOku();
      if (no !== istek.current.personel) return;
      setEkip(sonuc);
      setHata((h) => ({ ...h, personel: false }));
    } catch {
      /* Okunamadı "kimse yok" değildir: eski liste kalır, altta hata yazılır. */
      if (no === istek.current.personel) setHata((h) => ({ ...h, personel: true }));
    }
  }, [personelGorur]);

  const musteriYenile = useCallback(async () => {
    if (!musteriGorur) return;
    const no = ++istek.current.musteri;
    try {
      const sonuc = await cevrimiciMusterilerOku();
      if (no !== istek.current.musteri) return;
      setMusteri(sonuc);
      setHata((h) => ({ ...h, musteri: false }));
    } catch {
      if (no === istek.current.musteri) setHata((h) => ({ ...h, musteri: true }));
    }
  }, [musteriGorur]);

  /* İki taraf da görülüyorsa ilk okuma TEK istek (os-cevrimici-actions.ts); yetki her tarafta ayrı denetleniyor. */
  const ilkOku = useCallback(async () => {
    if (!personelGorur || !musteriGorur) { void ekipYenile(); void musteriYenile(); return; }
    const p = ++istek.current.personel;
    const m = ++istek.current.musteri;
    try {
      const { ekip: e, musteri: mu } = await cevrimiciIlkOku();
      if (p === istek.current.personel) {
        if (e.tamam) setEkip(e.deger);
        setHata((h) => ({ ...h, personel: !e.tamam }));
      }
      if (m === istek.current.musteri) {
        if (mu.tamam) setMusteri(mu.deger);
        setHata((h) => ({ ...h, musteri: !mu.tamam }));
      }
    } catch {
      if (p === istek.current.personel) setHata((h) => ({ ...h, personel: true }));
      if (m === istek.current.musteri) setHata((h) => ({ ...h, musteri: true }));
    }
  }, [personelGorur, musteriGorur, ekipYenile, musteriYenile]);

  useEffect(() => {
    void ilkOku(); // eslint-disable-line react-hooks/set-state-in-effect -- dış kaynaktan ilk okuma bilerek etkide
    const p = window.setInterval(() => { if (!document.hidden) void ekipYenile(); }, PERSONEL_YENILEME_MS);
    const m = window.setInterval(() => { if (!document.hidden) void musteriYenile(); }, MUSTERI_YENILEME_MS);
    const gorunur = () => { if (!document.hidden) void ilkOku(); };
    document.addEventListener("visibilitychange", gorunur);
    return () => { window.clearInterval(p); window.clearInterval(m); document.removeEventListener("visibilitychange", gorunur); };
  }, [ilkOku, ekipYenile, musteriYenile]);

  /* Varlık değişikliği art arda gelebilir (her sekme dakikada bir yazar); 4 sn içinde tek okuma. */
  useEffect(() => {
    if (!tetik) return;
    const z = window.setTimeout(() => void ekipYenile(), 4000);
    return () => window.clearTimeout(z);
  }, [tetik, ekipYenile]);

  const personelVar = ekip != null;
  const musteriVar = musteri != null;
  if (ekip === null && musteri === null) return <>{yetkisizse}</>;
  /*
    İLK OKUMA BİTMEDEN YER TUTAR (16.12.2026, performans turu 2): sayaç
    "–" ile çizilir, sayı gelince yalnızca rakam değişir. Eskiden ilk
    okuma bitene kadar hiçbir şey çizilmiyordu ve sayaçlar gelince
    üst çubuğun sağ tarafı (arama, marka) sola kayıyordu: her panel
    açılışında iki-üç küçük yerleşim kayması (CLS 0,001–0,002 her biri).
    Başlangıç durumu sunucuda ve tarayıcıda aynı (görme yetkisinden),
    hidrasyon tutarlı kalır. Okuma düşerse yer tutucu kalkar.
  */
  const personelBekliyor = ekip === undefined && !hata.personel;
  const musteriBekliyor = musteri === undefined && !hata.musteri;
  const personelGoster = personelVar || personelBekliyor;
  const musteriGoster = musteriVar || musteriBekliyor;
  if (!personelGoster && !musteriGoster) return hata.personel || hata.musteri ? <>{yetkisizse}</> : null;

  const etkin: Sekme = sekme === "personel" && !personelGoster ? "musteri" : sekme === "musteri" && !musteriGoster ? "personel" : sekme;
  const personelSayi = ekip?.kisiler.length ?? 0;
  const musteriSayi = musteri?.musteriler.length ?? 0;
  const ozet = [personelVar ? `Personel ${personelSayi}` : null, musteriVar ? `Müşteri ${musteriSayi}` : null].filter(Boolean).join(", ") || "yükleniyor";

  const sayactanAc = (e: React.MouseEvent<HTMLElement>) => {
    const hedef = (e.target as HTMLElement).closest<HTMLElement>("[data-sekme]")?.dataset.sekme as Sekme | undefined;
    if (!hedef) return;
    const acik = detay.current?.open;
    if (acik && hedef !== etkin) e.preventDefault(); // açık menüde öteki sayaç: kapatma, sekmeyi değiştir
    setSekme(hedef);
  };

  const kisiSatirlari = ekip ? (ekip.kisiler.length ? (
    <ul className="os-cevrimici-liste">
      {ekip.kisiler.map((k) => (
        <li key={k.id}>
          {/* Kişiye basınca oturum geçmişi sağ çekmecede (oturum-gecmisi-cekmecesi.tsx); liste kapanır. */}
          <button type="button" className="os-cevrimici-kisi" data-kisi={k.id} aria-haspopup="dialog" aria-label={`${k.ad}: oturum geçmişini aç`}
            onClick={(e) => { (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); kisiOturumGecmisiniAc({ kullanici: k.id, ad: k.ad }); }}>
            <span className="os-avatar os-avatar--sm">{basHarfler(k.ad)}</span>
            <span className="os-cevrimici-kim">
              <b>{k.ad}{k.ben ? <em> · Siz</em> : null}</b>
              {k.unvan ? <small>{k.unvan}</small> : null}
            </span>
            <span className="os-cevrimici-sure">
              <b>{k.sureBugun}</b>
              <small>{k.beri}’den beri{k.cihazSayisi > 1 ? ` · ${k.cihazSayisi} cihaz` : ""}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  ) : <p className="os-cevrimici-bos">Şu an panelde oturumu açık kimse yok.</p>) : null;

  const musteriSatirlari = musteri ? (musteri.musteriler.length ? (
    <ul className="os-cevrimici-liste">
      {musteri.musteriler.map((m) => (
        <li key={m.anahtar} className="os-cevrimici-musteri" data-musteri={m.anahtar}>
          <span className="os-avatar os-avatar--sm">{basHarfler(m.ad)}</span>
          <span className="os-cevrimici-kim">
            <b>{m.ad}</b>
            {m.dosyalar.map((d) => (
              <Link key={d.id} href={`/panel/crm/contracts/${d.id}`} className="os-cevrimici-dosya" data-dosya={d.id}
                onClick={(e) => (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open")}>
                {[d.no, d.baslik].filter(Boolean).join(" · ") || "Dosya"}
              </Link>
            ))}
          </span>
          <span className="os-cevrimici-sure">
            <b>{m.sonGorulmeSaat}</b>
            <small>son görülme{m.sekmeSayisi > 1 ? ` · ${m.sekmeSayisi} sekme` : ""}</small>
          </span>
        </li>
      ))}
    </ul>
  ) : <p className="os-cevrimici-bos">Şu an portalda dosyası açık müşteri yok.</p>) : null;

  return (
    <details ref={detay} className="os-cevrimici" onToggle={(o) => { if ((o.currentTarget as HTMLDetailsElement).open) { void ekipYenile(); void musteriYenile(); } }}>
      <summary aria-label={`Çevrimiçi: ${ozet}`} title={`Çevrimiçi · ${ozet}`} onClick={sayactanAc}>
        {personelGoster ? (
          <span className="os-cevrimici-sayac" data-sekme="personel" data-secili={etkin === "personel" ? "" : undefined} data-yukleniyor={personelVar ? undefined : ""}>
            <OsSimge ad="hr" boyut={16} /><i aria-hidden="true" /><span className="os-cevrimici-ad">Personel ·</span> <b>{personelVar ? personelSayi : "–"}</b>
          </span>
        ) : null}
        {musteriGoster ? (
          <span className="os-cevrimici-sayac" data-sekme="musteri" data-secili={etkin === "musteri" ? "" : undefined} data-yukleniyor={musteriVar ? undefined : ""}>
            <OsSimge ad="crm" boyut={16} /><i aria-hidden="true" /><span className="os-cevrimici-ad">Müşteri ·</span> <b>{musteriVar ? musteriSayi : "–"}</b>
          </span>
        ) : null}
      </summary>
      <div className="os-cevrimici-panel" role="dialog" aria-label="Çevrimiçi">
        <header className="os-cevrimici-bas">
          <b>Çevrimiçi</b>
          {personelVar && musteriVar ? (
            <div className="os5-sekme-listesi os-cevrimici-sekmeler" role="tablist" aria-label="Çevrimiçi">
              {(["personel", "musteri"] as const).map((s) => (
                <button key={s} type="button" role="tab" className="os5-sekme" aria-selected={etkin === s} data-sekme-dugmesi={s} onClick={() => setSekme(s)}>
                  {s === "personel" ? `Personel · ${personelSayi}` : `Müşteriler · ${musteriSayi}`}
                </button>
              ))}
            </div>
          ) : null}
          <small>
            {etkin === "personel" && ekip ? `${personelSayi} / ${ekip.ekipSayisi} kişi oturum açık · ${ekip.guncellendi} itibarıyla` : null}
            {etkin === "musteri" && musteri ? `${musteriSayi} müşteri portalda · ${musteri.guncellendi} itibarıyla` : null}
          </small>
        </header>
        <div role="tabpanel" data-panel={etkin}>{etkin === "personel" ? kisiSatirlari : musteriSatirlari}</div>
        {hata[etkin] ? (
          <p className="os-cevrimici-hata" role="alert">
            Güncel liste okunamadı.{" "}
            <button type="button" onClick={() => void (etkin === "personel" ? ekipYenile() : musteriYenile())}>Tekrar dene</button>
          </p>
        ) : null}
        <footer className="os-cevrimici-alt">
          {etkin === "personel" ? (
            <>
              <small>Kişiye basınca oturum geçmişi açılır. Süre bugünkü açık oturum süresi; aynı kişinin iki cihazı bir kez sayılır.</small>
              <Link href="/panel/hr/oturumlar" className="os-cevrimici-git">
                Tüm ekip · Personel Oturumları <OsSimge ad="chevron-right" boyut={16} />
              </Link>
            </>
          ) : (
            <small>Doğrulanmış portal oturumları; görebildiğiniz dosyalarla sınırlı. Aynı müşteri birden çok sekmede, cihazda ya da dosyada açıksa bir kez sayılır; 90 sn sinyal vermeyen oturum kapanmış sayılır.</small>
          )}
        </footer>
      </div>
    </details>
  );
}
