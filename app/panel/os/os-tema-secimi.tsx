"use client";

import { useSyncExternalStore } from "react";
import { TEMA_TERCIHLERI, type TemaTercihi } from "@/lib/konsol-giris/tema";
import { temaAbone, temaDurumu, temaTercihiniUygula } from "@/app/_components/tema-istemci";
import { useT } from "./dil-baglami";
import type { Metin } from "@/lib/panel-dil";

/*
  PROFİL MENÜSÜNDEKİ GÖRÜNÜM SEÇİMİ (30.11.2026).

  Konsolda tema yalnızca üst çubuktaki iki durumlu düğmedeydi
  (app/panel/theme-toggle.tsx): basınca açık/koyu arasında geçiyor,
  "sisteme uy"a dönmenin yolu yoktu — oysa tercih 26.11.2026'dan beri
  ÜÇ durumlu (lib/konsol-giris/tema.ts) ve giriş ekranı üçünü de
  gösteriyordu. Referans paket de görünümü profil menüsünden seçtiriyor.

  Bileşen İKİ YERDE: sol menünün altındaki profil bloğu (≥761px) ve üst
  çubuktaki hesap menüsü (telefon). İkincisi bir boşluğu kapatıyor —
  tema düğmesi 520 px altında zaten gizliydi (os-shell.css) ve
  telefonda temayı değiştirmenin HİÇBİR yolu yoktu; kiracı paneli de
  aynı menüyü kullandığı için orada da açıldı.

  Karar ve uygulama ortak modülde: tercih localStorage'a, <html>'e iki
  öznitelik olarak yazılıyor ve ön boyama betiği aynı yerden okuyor.
  Burada ayrı bir durum TUTULMUYOR — iki kaynak olsaydı biri ötekinden
  sapardı; öznitelik değişince abone bileşeni yeniden çiziyor.

  Sunucuda tercih bilinmiyor: ilk çizim "system" der, istemci
  hidrasyondan sonra gerçeğine geçer (tema düğmesindeki hata notu:
  sunucuyla farklı başlayan bir ilk çizim <html>'deki niteliği
  siliyordu).
*/
const SECENEK: Record<TemaTercihi, { ad: Metin; ipucu?: Metin }> = {
  light: { ad: { tr: "Açık", en: "Light" } },
  dark: { ad: { tr: "Koyu", en: "Dark" } },
  system: { ad: { tr: "Sistem", en: "System" }, ipucu: { tr: "Cihazın ayarı", en: "Device setting" } },
};

const sunucuDurumu = () => "system";
const istemciDurumu = () => temaDurumu().tercih;

export function OsTemaSecimi() {
  const tercih = useSyncExternalStore(temaAbone, istemciDurumu, sunucuDurumu);
  const { t } = useT();
  return (
    <div className="os-tema-secim" role="group" aria-label={t({ tr: "Görünüm", en: "Appearance" })}>
      {TEMA_TERCIHLERI.map((secenek) => {
        const ad = t(SECENEK[secenek].ad);
        const ipucu = SECENEK[secenek].ipucu ? t(SECENEK[secenek].ipucu!) : undefined;
        const secili = secenek === tercih;
        return (
          <button
            key={secenek}
            type="button"
            /* radio DEĞİL buton+aria-pressed: seçim anında uygulanıyor ve
               form göndermiyor; ekran okuyucu "seçili/seçili değil" diye
               okuyor. */
            aria-pressed={secili}
            className={secili ? "is-active" : undefined}
            title={ipucu ? `${ad} · ${ipucu}` : ad}
            onClick={() => temaTercihiniUygula(secenek)}
          >
            {ad}
          </button>
        );
      })}
    </div>
  );
}
