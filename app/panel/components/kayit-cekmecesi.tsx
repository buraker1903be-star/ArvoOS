"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PanelDrawer } from "./panel-drawer";
import { KAYIT_OLAYI, KayitIciSaglayici, kayitKapat } from "./kayit-gezinme";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "./kayit-cekmecesi.css";

/*
  KAYIT ÇEKMECESİ (09.12.2026, panel içi kayıt açılışı). Talep, teklif,
  sözleşme, iş ve CRM müşteri detayı bulunulan sayfanın üstünde, Finans
  Müşteri/Alacak detayının geniş sağ çekmecesinde. İçerik detay
  sayfasının KENDİSİ (app/panel/@kayit): veri, yetki ve işlem kuralları tek
  yerde. "Tam sayfada aç" kaydın kendi adresine gider (data-tam-sayfa:
  yakalayıcı dokunmaz). Kapanış (X, Esc, arka plan) önceki görünüme döner
  (kayit-gezinme.tsx → kayitKapat).

  Başarıda açık kalır: detaydaki işlemler (yorum, aşama, ödeme planı)
  çekmeceyi kapatmamalı; detay kendi alt çekmecelerini zaten kapatıyor.
*/
export { KAYIT_OLAYI };

/*
  `baslikDetayda` (09.12.2026, Sözleşme): detay kendi başlığını çekmecenin
  başlığı olarak çizer (ad, kod · durum, birincil eylem, Önizle, dişli);
  "Tam sayfada aç" dişli menüsünde. Çekmecenin "Sözleşme" şeridi gizli.
*/
export function KayitCekmecesi({ baslik, kicker, tamSayfa, baslikDetayda = false, children }: { baslik: string; kicker?: string; tamSayfa?: string; baslikDetayda?: boolean; children: ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    const kapandi = (e: Event) => { if ((e as CustomEvent<{ olay: string | null }>).detail?.olay === KAYIT_OLAYI) kayitKapat(router); };
    window.addEventListener("panel-drawer-kapandi", kapandi);
    return () => window.removeEventListener("panel-drawer-kapandi", kapandi);
  }, [router]);
  return (
    <KayitIciSaglayici>
      <PanelDrawer triggerLabel="" tetikleyicisiz baslangicAcik islemiKoru yerlesim="sag" genis kompakt basaridaAcikKal acmaOlayi={KAYIT_OLAYI}
        kicker={kicker} title={baslik} basliksiz={baslikDetayda}
        baslikEylemi={tamSayfa && !baslikDetayda ? <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} href={tamSayfa} data-tam-sayfa="">Tam sayfada aç</a> : undefined}>
        <div className="kayit-cekmecesi-icerik">{children}</div>
      </PanelDrawer>
    </KayitIciSaglayici>
  );
}

/** Finans çekmeceleri (müşteri, alacak, fatura) kendi çekmecesini çiziyor; yalnızca kapanış bağlamı gerekir. */
export function KayitBaglami({ children }: { children: ReactNode }) {
  return <KayitIciSaglayici>{children}</KayitIciSaglayici>;
}
