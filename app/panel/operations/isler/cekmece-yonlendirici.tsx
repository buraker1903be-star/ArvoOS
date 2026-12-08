"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { kayitIslemOlayi, type KayitOzeti } from "../../crm/kayit-menusu/tipler";
import { IS_PENCERE_OLAYI, MENU_PENCERELERI } from "./is-pencereleri";

/*
  SATIR MENÜSÜ → İŞ DETAYI ÇEKMECESİ (08.12.2026). Menüdeki "Aşamayı
  güncelle", "Müşteri görüşmeleri" ve "Kurum içi yorumlar" ortak menü
  olayını yayıyor (kayit-menusu.tsx → crm-kayit-islemi:<işlem>, ayrıntıda
  satırın özeti). Burada o olay adrese çevriliyor: ?is=<kimlik>&pencere=…
  ve sunucu o işin çekmecesini çiziyor (is-cekmecesi.tsx). Sağ tık ve
  dişli aynı olayı yaydığı için telefonda da masaüstünde de aynı yol.

  Adres `scroll:false` ile değişiyor ve süzgeç değişkenleri olduğu gibi
  kalıyor: liste yerinde durur. Çekmece kapanınca (panel-drawer-kapandi,
  bu çekmecenin olayı) iki değişken `replace` ile düşer — geri tuşu
  kapanmış çekmeceyi yeniden açmasın.
*/
export function IsCekmeceYonlendirici() {
  const router = useRouter();

  useEffect(() => {
    const adres = (degistir: (q: URLSearchParams) => void) => {
      const url = new URL(window.location.href);
      degistir(url.searchParams);
      const q = url.searchParams.toString();
      return q ? `${url.pathname}?${q}` : url.pathname;
    };
    /* Son kapanan çekmece (is:pencere): aşağıdaki hızlı yeniden açma için. */
    let sonKapanan: string | null = null;
    const dinleyiciler = Object.entries(MENU_PENCERELERI).map(([eylem, pencere]) => {
      const ac = (olay: Event) => {
        const kayit = (olay as CustomEvent<KayitOzeti>).detail;
        if (!kayit?.id) return;
        router.push(adres((q) => { q.set("is", kayit.id); q.set("pencere", pencere); }), { scroll: false });
        /*
          Aynı işin aynı çekmecesi, kapanışın router.replace'i bitmeden
          yeniden istenirse ağaçta hâlâ KAPALI duran çekmece aynı anahtarla
          yerinde kalır ve baslangicAcik ilk çizimde okunduğu için
          açılmaz. Ona açma olayı da gönderiliyor; çekmece çoktan
          düştüyse dinleyen yok, bir şey olmaz. Başka işin çekmecesine
          gönderilmez: yeni ağaç gelene kadar yanlış işin içeriği görünürdü.
        */
        if (sonKapanan === `${kayit.id}:${pencere}`) window.dispatchEvent(new CustomEvent(IS_PENCERE_OLAYI));
      };
      window.addEventListener(kayitIslemOlayi(eylem), ac);
      return () => window.removeEventListener(kayitIslemOlayi(eylem), ac);
    });
    const kapandi = (olay: Event) => {
      if ((olay as CustomEvent<{ olay: string | null }>).detail?.olay !== IS_PENCERE_OLAYI) return;
      const simdiki = new URL(window.location.href).searchParams;
      sonKapanan = `${simdiki.get("is")}:${simdiki.get("pencere")}`;
      const hedef = adres((q) => { q.delete("is"); q.delete("pencere"); });
      /*
        Adres HEMEN düzeltiliyor, ağaç ardından. Eskiden yalnızca
        router.replace vardı: adres, sayfanın sunucu çizimi bitince
        değişiyordu (önizlemede 4–8 sn) ve o arada kopyalanan ya da
        yenilenen adres kapanmış çekmeceyi geri açıyordu. Next yerel
        history çağrısını yönlendiriciyle eşitliyor; router.replace yine
        gerekli, çünkü kapalı çekmece sunucu ağacından da düşmeli.
      */
      window.history.replaceState(window.history.state, "", hedef);
      router.replace(hedef, { scroll: false });
    };
    window.addEventListener("panel-drawer-kapandi", kapandi);
    return () => {
      dinleyiciler.forEach((birak) => birak());
      window.removeEventListener("panel-drawer-kapandi", kapandi);
    };
  }, [router]);

  return null;
}
