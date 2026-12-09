"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/*
  ÇEKMECE AÇILIP KAPANIRKEN LİSTE YERİNDE KALIR (09.12.2026, Tahsilatlar →
  alacak detayı). Detay çekmecesi adresle açılıyor (?alacak=…), sekmesi ve
  formu da (?bolum=, ?islem=) — her biri aynı sayfanın yeni bir çizimi.
  Arkadaki liste bu sırada iki yoldan kayıyordu (Chromium'da ölçüldü):
    • satırın bağlantısına basınca bağlantı odak alıyor ve tarayıcı satır
      zaten görünürken kaydırma kutusunu en alta (300 → 2357 px) itiyordu;
      sonsuz yükleme ikinci grubu çekiyordu, telefonda sayfa 4669 px'e
      iniyordu;
    • panelin yükleme sınırı (app/panel/loading.tsx) geçiş sırasında
      içeriği bir an gizliyor, gizlenen kutunun kaydırması sıfırlanıyor.
  Kişi tıkladığı satırı göremiyor, Vazgeç'te "liste konumu" bu yanlış
  konum oluyordu.

  Aynı sayfada kalan bir bağlantıya basıldığı an listenin konumu (kutu +
  sayfa) saklanıyor; ardından gelen kısa pencerede kullanıcının kendisi
  kaydırmadığı her değişiklik (odak, gizle-göster, yeniden çizim) o konuma
  geri yazılıyor. Tekerlek, dokunma ya da tuşla kaydırma pencereyi hemen
  kapatır. Kap, bileşenin ebeveyni (SatirTiklama ile aynı kalıp).
*/
const PENCERE_MS = 4000;
type Kayit = { kutu: number; sayfa: number; bitis: number };

export function OdakKaydirmaKoruyucu() {
  const isaret = useRef<HTMLSpanElement>(null);
  const kayit = useRef<Kayit | null>(null);

  const geriYaz = () => {
    const k = kayit.current;
    const kap = isaret.current?.parentElement;
    if (!k || !kap) return;
    if (performance.now() > k.bitis) { kayit.current = null; return; }
    if (kap.clientHeight > 0 && kap.scrollHeight > kap.clientHeight && kap.scrollTop !== k.kutu) kap.scrollTop = k.kutu;
    if (window.scrollY !== k.sayfa && document.documentElement.scrollHeight - window.innerHeight >= k.sayfa) window.scrollTo({ top: k.sayfa });
  };

  /* Her çizimde (yükleme sınırı içeriği yeniden gösterdiğinde de) konum geri yazılır. */
  useLayoutEffect(() => { geriYaz(); });

  useEffect(() => {
    const kap = isaret.current?.parentElement;
    if (!kap) return;
    const basti = (olay: PointerEvent) => {
      const a = (olay.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank") return;
      const hedef = new URL(a.href, window.location.href);
      if (hedef.origin !== window.location.origin || hedef.pathname !== window.location.pathname) return;
      /* Pencere zaten açıksa ilk konum korunur (ardışık sekme/form geçişleri). */
      if (kayit.current && performance.now() <= kayit.current.bitis) { kayit.current.bitis = performance.now() + PENCERE_MS; return; }
      kayit.current = { kutu: kap.scrollTop, sayfa: window.scrollY, bitis: performance.now() + PENCERE_MS };
    };
    const kaydirdi = () => { if (kayit.current) requestAnimationFrame(geriYaz); };
    const kullanici = () => { kayit.current = null; };
    const tus = (olay: KeyboardEvent) => { if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(olay.key)) kayit.current = null; };
    document.addEventListener("pointerdown", basti, true);
    kap.addEventListener("scroll", kaydirdi, { passive: true });
    window.addEventListener("scroll", kaydirdi, { passive: true });
    kap.addEventListener("focusin", kaydirdi);
    window.addEventListener("wheel", kullanici, { passive: true });
    window.addEventListener("touchmove", kullanici, { passive: true });
    window.addEventListener("keydown", tus);
    return () => {
      document.removeEventListener("pointerdown", basti, true);
      kap.removeEventListener("scroll", kaydirdi);
      window.removeEventListener("scroll", kaydirdi);
      kap.removeEventListener("focusin", kaydirdi);
      window.removeEventListener("wheel", kullanici);
      window.removeEventListener("touchmove", kullanici);
      window.removeEventListener("keydown", tus);
    };
  }, []);
  return <span ref={isaret} hidden />;
}
