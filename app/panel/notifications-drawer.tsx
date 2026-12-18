"use client";

import { OsSimge } from "./os/os-icons";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PanelDrawer, usePanelCekmece } from "./components/panel-drawer";
import { Dugme } from "./components/ui";
import { fetchNotificationFeed } from "./notifications/actions";
import { groupFeedByDay, type NotificationFeedItem } from "./notifications/feed";
import { bildirimSayfasiAdresi, BILDIRIM_SAYFASI } from "./notifications/filters";
import { useLiveNotifications, type BildirimKapsami } from "./notifications/live";
import { NotificationIcon } from "./notifications/notification-icon";
import { BildirimGrubu, BildirimSatiri } from "./notifications/bildirim-satiri";
import { bildirimiOku, hepsiniOku, useOkunanlar } from "./notifications/bildirim-islemleri";
import {
  OPEN_NOTIFICATIONS_EVENT,
  openNotificationsDrawer,
  setNotificationUnread,
  useNotificationArrivals,
  useNotificationUnread,
} from "./notifications/unread-store";
import "./components/ui/os5-bilesenler.css";
import "./notifications/notifications-drawer.css";

/*
  ZİL VE BİLDİRİM ÇEKMECESİ (13.12.2026, panel bileşenleriyle yenilendi).

  Çekmece panelin ORTAK sağ çekmecesi (PanelDrawer yerlesim="sag"):
  masaüstünde sağdan açılır, telefonda tam ekran; odak tuzağı, Esc, arka
  plan ve kapanışta odağın zile dönmesi oradan gelir. Eskiden kendi
  portalı, kendi yüzen kartı, kendi Esc dinleyicisi ve dokuz modül çipi
  vardı. Modül süzgeci artık yalnızca tam sayfada; çekmecede Tümü /
  Okunmamış.

  Açılış "arvo:open-notifications" olayıyla (zil ve başka bileşenler aynı
  yoldan). Zil tıklanınca önce kendini odaklar: WebKit düğmeye tıklamayı
  odak saymıyor, çekmece kapanınca odak zile değil hiçbir yere dönmüyordu.

  Okundu işlemleri bildirim-islemleri.ts'te: zil sayacı, çekmece ve sayfa
  aynı durumu gösterir.
*/

const badgeText = (count: number) => (count > 99 ? "99+" : String(count));
const isOnPage = (pathname: string) => pathname === BILDIRIM_SAYFASI || pathname.startsWith(`${BILDIRIM_SAYFASI}/`);
/** Yeni bildirimde rozet yeniden çizilir ve bir kez zıplar (ilk çizimde değil). */
const popClass = (arrivals: number) => (arrivals ? " ntd-badge-pop" : "");
const YENILE = "arvo:bildirim-cekmecesi-yenile";

type Sekme = "tumu" | "okunmamis";
type Akis = { durum: "yukleniyor" | "hazir" | "hata"; ogeler: NotificationFeedItem[]; hata: string | null; an: number };

function Chevron() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>;
}

/** Başlığın yanındaki okunmamış sayısı: zil rozetiyle aynı kaynak. */
function OkunmamisEki({ yedek }: { yedek: number }) {
  const sayi = useNotificationUnread(yedek);
  return <span className="bld-cekmece-sayi" aria-live="polite">{sayi ? `${sayi} okunmamış` : "Hepsi okundu"}</span>;
}

/*
  "Tümünü okundu işaretle" — çekmecenin başlığında ve sayfanın başlığında
  aynı düğme. Kişinin bütün bildirimleri; süzgeç yok (actions.ts notu).
  Okunmamış yoksa çizilmez. Hata düğmenin yanında yazar.
*/
export function TumunuOkuDugmesi({ yedek }: { yedek: number }) {
  const sayi = useNotificationUnread(yedek);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  if (!sayi && !bekliyor && !hata) return null;
  return (
    <span className="bld-hepsi">
      <Dugme tur="ikincil" boyut="sik" yukleniyor={bekliyor} disabled={!sayi && !bekliyor} onClick={async () => {
        setBekliyor(true);
        setHata(null);
        const sonuc = await hepsiniOku();
        setBekliyor(false);
        setHata(sonuc);
      }}>
        Tümünü okundu işaretle
      </Dugme>
      {hata ? <span className="bld-hata" role="alert">{hata}</span> : null}
    </span>
  );
}

function CekmeceIcerigi({ yedek }: { yedek: number }) {
  const cekmece = usePanelCekmece();
  const pathname = usePathname();
  const [ilkYol] = useState(pathname);
  const [sekme, setSekme] = useState<Sekme>("tumu");
  const [akis, setAkis] = useState<Akis>({ durum: "yukleniyor", ogeler: [], hata: null, an: 0 });
  const [uyari, setUyari] = useState<string | null>(null);
  const istek = useRef(0);
  const okunduMu = useOkunanlar();
  const okunmamis = useNotificationUnread(yedek);

  const yukle = useCallback(async (hangi: Sekme) => {
    const no = ++istek.current;
    setAkis((once) => ({ ...once, durum: once.durum === "hazir" ? "hazir" : "yukleniyor", hata: null }));
    const sonuc = await fetchNotificationFeed({ okunmamis: hangi === "okunmamis" }).catch(() => ({ ok: false as const, error: "Bağlantı kurulamadı. Lütfen tekrar deneyin." }));
    if (no !== istek.current) return; // daha yeni bir yükleme var
    if (sonuc.ok) {
      setAkis({ durum: "hazir", ogeler: sonuc.items, hata: null, an: Date.now() });
      if (sonuc.unread !== null) setNotificationUnread(sonuc.unread);
    } else {
      setAkis((once) => (once.durum === "hazir" ? once : { ...once, durum: "hata", hata: sonuc.error }));
      setUyari(sonuc.error);
    }
  }, []);

  // İçerik çekmece açılınca kurulur (icerikAcikkenCiz): her açılışta ve sekme değişince taze liste.
  useEffect(() => {
    // Liste sunucu işleminden geliyor; sonuç gelince durum yazılır.
    Promise.resolve().then(() => yukle(sekme));
  }, [sekme, yukle]);

  useEffect(() => {
    const yenile = () => void yukle(sekme);
    window.addEventListener(YENILE, yenile);
    return () => window.removeEventListener(YENILE, yenile);
  }, [sekme, yukle]);

  // Sayfa değişince (geri tuşu dahil) çekmece kapanır.
  useEffect(() => {
    if (pathname !== ilkYol) cekmece?.kapat();
  }, [pathname, ilkYol, cekmece]);

  const oku = async (oge: NotificationFeedItem) => {
    if (okunduMu(oge)) return;
    const hata = await bildirimiOku(oge.id);
    if (hata) setUyari(hata);
  };

  const gruplar = groupFeedByDay(akis.ogeler, akis.an);
  let govde;
  if (akis.durum === "yukleniyor") {
    govde = <p className="bld-durum" aria-busy="true">Bildirimler yükleniyor…</p>;
  } else if (akis.durum === "hata") {
    govde = (
      <div className="bld-bos" role="alert">
        <span className="bld-bos-simge" aria-hidden="true"><NotificationIcon name="bell" /></span>
        <h3>Bildirimler yüklenemedi</h3>
        <p>{akis.hata}</p>
        <Dugme tur="ikincil" boyut="sik" onClick={() => void yukle(sekme)}>Tekrar dene</Dugme>
      </div>
    );
  } else if (!gruplar.length) {
    govde = (
      <div className="bld-bos">
        <span className="bld-bos-simge" aria-hidden="true"><NotificationIcon name="bell" /></span>
        <h3>{sekme === "okunmamis" ? "Okunmamış bildirim yok" : "Henüz bildiriminiz yok"}</h3>
        <p>{sekme === "okunmamis" ? "Hepsini okudunuz. Yeni bir iş atandığında burada görünecek." : "Size bir iş atandığında, müşteri mesaj bıraktığında ya da duyuru geldiğinde burada görünecek."}</p>
      </div>
    );
  } else {
    govde = gruplar.map((grup) => (
      <BildirimGrubu key={grup.key} etiket={grup.label}>
        {grup.items.map((oge) => (
          <BildirimSatiri
            key={oge.id}
            oge={oge}
            okundu={okunduMu(oge)}
            simdi={akis.an}
            onOkundu={() => void oku(oge)}
            onAc={(acikKalsin) => {
              void oku(oge);
              if (!acikKalsin) cekmece?.kapat();
            }}
          />
        ))}
      </BildirimGrubu>
    ));
  }

  return (
    <div className="bld-cekmece">
      <div className="os5-sekme-listesi bld-sekmeler" role="group" aria-label="Bildirim görünümü">
        {(["tumu", "okunmamis"] as const).map((anahtar) => (
          <button key={anahtar} type="button" className="os5-sekme" aria-pressed={sekme === anahtar} onClick={() => setSekme(anahtar)}>
            {anahtar === "tumu" ? "Tümü" : "Okunmamış"}
            {anahtar === "okunmamis" ? <small className="os5-sekme-sayi">{okunmamis}</small> : null}
          </button>
        ))}
      </div>
      {uyari ? (
        <div className="bld-uyari" role="alert">
          <span>{uyari}</span>
          <button type="button" className="os5-ikon-dugme" onClick={() => setUyari(null)} aria-label="Uyarıyı kapat">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      ) : null}
      <div className="bld-akis">{govde}</div>
      <footer className="bld-alt">
        {/* Okunmamış sekmesi tam sayfaya taşınır (filters.ts → bildirimSayfasiAdresi). */}
        <Link className="bld-tumu" href={bildirimSayfasiAdresi({ okunmamis: sekme === "okunmamis" })} onClick={() => cekmece?.kapat()}>
          Tüm bildirimleri aç<Chevron />
        </Link>
      </footer>
    </div>
  );
}

export function NotificationsDrawer({ unreadCount, kapsam }: { unreadCount: number; kapsam: BildirimKapsami }) {
  const pathname = usePathname();
  const router = useRouter();
  const onPage = isOnPage(pathname);
  const unread = useNotificationUnread(unreadCount);
  const arrivals = useNotificationArrivals();
  const acikRef = useRef(false);
  const [acik, setAcik] = useState(false);
  const durum = useRef({ onPage });

  useEffect(() => {
    durum.current = { onPage };
  }, [onPage]);

  // Sunucudan gelen sayı (ilk çizim ve her revalidate) rozetlerin kaynağı
  useEffect(() => {
    setNotificationUnread(unreadCount);
  }, [unreadCount]);

  // Çekmecenin açık olup olmadığı ortak çekmecenin haberlerinden (panel-drawer.tsx).
  useEffect(() => {
    const acildi = (olay: Event) => { if ((olay as CustomEvent).detail?.olay === OPEN_NOTIFICATIONS_EVENT) { acikRef.current = true; setAcik(true); } };
    const kapandi = (olay: Event) => { if ((olay as CustomEvent).detail?.olay === OPEN_NOTIFICATIONS_EVENT) { acikRef.current = false; setAcik(false); } };
    window.addEventListener("panel-drawer-acildi", acildi);
    window.addEventListener("panel-drawer-kapandi", kapandi);
    return () => {
      window.removeEventListener("panel-drawer-acildi", acildi);
      window.removeEventListener("panel-drawer-kapandi", kapandi);
    };
  }, []);

  // Canlı bildirimler: çekmece açıksa liste yenilenir; bildirim sayfasındaysa
  // yeni bildirimle sayfa yenilenir. Diğer durumlarda live.ts kesin sayıyı kendisi sorar.
  useLiveNotifications(({ inserted }) => {
    if (acikRef.current) {
      window.dispatchEvent(new Event(YENILE));
      return true;
    }
    if (durum.current.onPage && inserted) {
      router.refresh();
      return true;
    }
    return false;
  }, kapsam);

  const label = `Bildirimler${unread ? `, ${unread} okunmamış` : ""}`;
  const badge = unread ? <span key={arrivals} className={`panel-unread-badge${popClass(arrivals)}`}>{badgeText(unread)}</span> : null;

  return (
    <>
      {onPage ? (
        <Link className="panel-quick-action" href={BILDIRIM_SAYFASI} aria-current="page" aria-label={label}>
          <span className="panel-quick-icon" aria-hidden="true"><OsSimge ad="bell" boyut={20} /></span>
          <b>Bildirimler</b>
          {badge}
        </Link>
      ) : (
        <button
          className="panel-quick-action"
          type="button"
          onClick={(olay) => {
            olay.currentTarget.focus({ preventScroll: true });
            openNotificationsDrawer();
          }}
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={acik}
        >
          <span className="panel-quick-icon" aria-hidden="true"><OsSimge ad="bell" boyut={20} /></span>
          <b>Bildirimler</b>
          {badge}
        </button>
      )}
      {onPage ? null : (
        <PanelDrawer
          triggerLabel="Bildirimler"
          title="Bildirimler"
          tetikleyicisiz
          acmaOlayi={OPEN_NOTIFICATIONS_EVENT}
          yerlesim="sag"
          kompakt
          basaridaAcikKal
          icerikAcikkenCiz
          baslikEki={<OkunmamisEki yedek={unreadCount} />}
          baslikEylemi={<TumunuOkuDugmesi yedek={unreadCount} />}
        >
          <CekmeceIcerigi yedek={unreadCount} />
        </PanelDrawer>
      )}
    </>
  );
}
