"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { cevrimiciEkipOku, type CevrimiciEkip } from "../hr/oturumlar/cevrimici-actions";
import { kisiOturumGecmisiniAc } from "../hr/oturumlar/oturum-gecmisi-cekmecesi";
import { basHarfler } from "./os-apps";
import { OsSimge } from "./os-icons";
import "./os-cevrimici.css";

/* Panel dakikada bir sinyal gönderiyor (PresenceHeartbeat); daha sık sormak yeni bilgi getirmez. */
const YENILEME_MS = 60_000;

/*
  ÜST ÇUBUKTA ÇEVRİMİÇİ EKİP — PERSONEL OTURUMLARI VERİSİYLE (16.12.2026).

  Eskiden üst çubuktaki avatarlar user_presence'tan çiziliyordu: son 3
  dakikada sinyal veren, kendini gizlemeyen kişiler; ad yalnızca fare
  üstünde, başka bilgi yok. Personel Oturumları ekranı ise oturum
  kayıtlarından (user_session_logs) okuyor. İki kaynak ayrışıyordu:
  aynı anda üst çubuk 1 kişi, ekran "Oturum açık 2" diyebiliyordu.

  Artık Personel Oturumları'nı görebilen kişi (hr.oturum.gor) burada
  aynı veriyi görür: kim açık, kaç cihazda, saat kaçtan beri, bugün ne
  kadar; altta ekranın kendisine bağlantı. Sayı ekrandaki kartla aynı
  hesaptan gelir (cevrimici-actions.ts). Yetkisi olmayan kişide sunucu
  null döner ve bu bileşen HİÇBİR ŞEY çizmez — çağıran (OsCanli) o
  durumda eski adsız avatar şeridini gösterir.

  Veri sayfa açıldıktan SONRA istenir: kabuk her sayfanın kritik
  yolunda ve tek çağrıya indirildi (arvo_panel_kabugu); üç sorgu daha
  eklemek her sayfayı yavaşlatırdı. Açılışta, dakikada bir, liste
  açılınca ve anlık kanaldan bir varlık değişikliği gelince yenilenir.
*/
export function OsCevrimiciEkip({ tetik, yetkisizse }: {
  /** Anlık kanaldan gelen varlık değişikliği sayacı (OsCanli). */
  tetik: number;
  /** Sunucu yetki yok derse gösterilecek eski görünüm. */
  yetkisizse: React.ReactNode;
}) {
  const [veri, setVeri] = useState<CevrimiciEkip | null | undefined>(undefined);
  const [hata, setHata] = useState(false);
  const [yukleniyor, setYukleniyor] = useState(false);
  const istek = useRef(0);

  const yenile = useCallback(async () => {
    const no = ++istek.current;
    setYukleniyor(true);
    try {
      const sonuc = await cevrimiciEkipOku();
      if (no !== istek.current) return;
      setVeri(sonuc);
      setHata(false);
    } catch {
      /* Okunamadı "kimse yok" değildir: eski liste kalır, altta hata yazılır. */
      if (no === istek.current) setHata(true);
    } finally {
      if (no === istek.current) setYukleniyor(false);
    }
  }, []);

  useEffect(() => {
    void yenile(); // eslint-disable-line react-hooks/set-state-in-effect -- dış kaynaktan ilk okuma bilerek etkide
    const z = window.setInterval(() => { if (!document.hidden) void yenile(); }, YENILEME_MS);
    return () => window.clearInterval(z);
  }, [yenile]);

  /* Varlık değişikliği art arda gelebilir (her sekme dakikada bir yazar); 4 sn içinde tek okuma. */
  useEffect(() => {
    if (!tetik) return;
    const z = window.setTimeout(() => void yenile(), 4000);
    return () => window.clearTimeout(z);
  }, [tetik, yenile]);

  if (veri === null) return <>{yetkisizse}</>;
  /* İlk okuma bitmeden yer tutmaz: hidrasyonda sunucuyla aynı (boş) çizim. */
  if (veri === undefined) return hata ? <>{yetkisizse}</> : null;

  const digerleri = veri.kisiler.filter((k) => !k.ben);
  const gorunen = digerleri.slice(0, 3);
  const kalan = digerleri.length - gorunen.length;
  const sayi = veri.kisiler.length;
  const ozet = `${sayi} kişi çevrimiçi`;

  return (
    <details className="os-cevrimici" onToggle={(o) => { if ((o.currentTarget as HTMLDetailsElement).open) void yenile(); }}>
      <summary aria-label={`Çevrimiçi ekip: ${ozet}`} title={ozet}>
        {gorunen.length ? (
          <span className="os-cevrimici-yigin" aria-hidden="true">
            {gorunen.map((k) => <span key={k.id} className="os-avatar os-avatar--sm">{basHarfler(k.ad)}</span>)}
            {kalan > 0 ? <span className="os-avatar os-avatar--sm os-avatar--more">+{kalan}</span> : null}
          </span>
        ) : null}
        <span className="os-cevrimici-sayi" aria-hidden="true"><i />{sayi}</span>
      </summary>
      <div className="os-cevrimici-panel" role="dialog" aria-label="Çevrimiçi ekip">
        <header className="os-cevrimici-bas">
          <b>Çevrimiçi ekip</b>
          <small>{sayi} / {veri.ekipSayisi} kişi oturum açık · {veri.guncellendi} itibarıyla</small>
        </header>
        {sayi ? (
          <ul className="os-cevrimici-liste">
            {veri.kisiler.map((k) => (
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
        ) : (
          <p className="os-cevrimici-bos">Şu an panelde oturumu açık kimse yok.</p>
        )}
        {hata ? (
          <p className="os-cevrimici-hata" role="alert">
            Güncel liste okunamadı.{" "}
            <button type="button" onClick={() => void yenile()} disabled={yukleniyor}>Tekrar dene</button>
          </p>
        ) : null}
        <footer className="os-cevrimici-alt">
          <small>Kişiye basınca oturum geçmişi açılır. Süre bugünkü açık oturum süresi; aynı kişinin iki cihazı bir kez sayılır.</small>
          <Link href="/panel/hr/oturumlar" className="os-cevrimici-git">
            Tüm ekip · Personel Oturumları <OsSimge ad="chevron-right" boyut={16} />
          </Link>
        </footer>
      </div>
    </details>
  );
}
