"use client";

import { useSyncExternalStore } from "react";
import type { Tema } from "@/lib/konsol-giris/tema";
import { temaAbone, temaDurumu, temaTercihiniUygula } from "@/app/_components/tema-istemci";

/*
  TEMA DÜĞMESİ.

  İLK ÇİZİM SUNUCUDAKİYLE AYNI OLMAK ZORUNDA. Önceki sürüm başlangıç
  durumunu `document.documentElement.getAttribute("data-theme")` ile
  okuyordu: sunucuda `document` yok, orası hep "light" veriyordu;
  istemcide ise gerçek değer okunuyordu. Kayıtlı tema koyuysa ikisi
  uyuşmuyor ve React kökü baştan çiziyor — React'in `<html>` ağacında
  `data-theme` diye bir nitelik olmadığı için, kök yerleşimdeki betiğin
  eklediği nitelik bu sırada SİLİNİYORDU.

  Görünen hata şuydu: panelde koyu tema seçiliyor, sayfa yenilenince
  aydınlığa dönüyor. localStorage'da değer duruyordu, betik de doğru
  çalışıyordu; nitelik hidrasyondan sonra kayboluyordu. 01.10.2026'da
  yerel üretim derlemesinde iki denekle ölçüldü: aynı depo ve aynı
  sistem temasıyla, düğmesi OLMAYAN sayfada nitelik "dark" kalıyor,
  düğmesi OLAN sayfada null oluyordu. Tek fark bu bileşendi.

  Bu yüzden başlangıç değeri artık DOM'dan okunmuyor; sunucunun
  çizdiğiyle aynı sabit değerle başlıyor ve gerçek tema bağlandıktan
  sonra `useEffect` ile alınıyor. Simge bir kare geç düzeliyor, buna
  karşılık tema seçimi yerinde kalıyor.
*/
/*
  TERCİHİ DE YAZMAK ZORUNDA (30.11.2026). Düğme eskiden yalnızca
  localStorage'a "light"/"dark" yazıyor ve <html data-theme>'i
  değiştiriyordu; 26.11.2026'da gelen ÜÇÜNCÜ durumun (system) niteliği
  `data-theme-tercih` güncellenmiyordu. Sonuç: düğmeyle koyuya geçen
  kullanıcı aynı sayfadaki profil menüsünde hâlâ "Sistem" seçili
  görüyordu — iki kontrol aynı tercihi iki ayrı yerden okuyordu.
  Yazma artık ortak modülde (app/_components/tema-istemci.ts); karar ve
  depolama anahtarı lib/konsol-giris/tema.ts'te, tek yerde.
*/
/** Tek doğruluk kaynağı DOM: temayı kök betik, düğme ve menü aynı niteliğe yazıyor. */
const temaOku = (): Tema => temaDurumu().tema;

/* Sunucuda tema bilinmiyor; istemcinin ilk çizimi de bununla aynı olsun diye
   sabit. Gerçek değer hidrasyondan SONRA okunuyor. */
const sunucuTemasi = (): Tema => "light";

export function ThemeToggle() {
  /*
    useState yerine useSyncExternalStore: sunucu ile istemcinin FARKLI
    değer vermesi burada beklenen bir durum ve React bunu uyuşmazlık
    saymadan, yalnızca bu bileşeni yeniden çizerek karşılıyor.
  */
  const theme = useSyncExternalStore(temaAbone, temaOku, sunucuTemasi);

  function toggle() {
    /* Durum ayrıca tutulmuyor: niteliği yazmak gözcüyü tetikliyor ve
       bileşen zaten yeniden çiziliyor. İki kaynak olsaydı biri
       ötekinden sapabilirdi. */
    temaTercihiniUygula(theme === "dark" ? "light" : "dark");
  }

  return (
    <button
      type="button"
      className="panel-icon-button panel-theme-toggle"
      onClick={toggle}
      aria-label={theme === "dark" ? "Aydınlık moda geç" : "Karanlık moda geç"}
      title={theme === "dark" ? "Aydınlık mod" : "Karanlık mod"}
    >
      {theme === "dark" ? "☀" : "☾"}
    </button>
  );
}
