"use client";

import { useLayoutEffect, useRef, type KeyboardEvent } from "react";
import Link from "next/link";
import type { PanoKartIslemi } from "@/lib/pano-kart-islemleri";

/*
  PANO KART MENÜSÜ (07.12.2026). Kartın sağ tık menüsü ile ⋯ düğmesinin
  menüsü bu TEK bileşen; panoda aynı anda bir tane çiziliyor. İşlem
  listesi lib/pano-kart-islemleri.ts'ten (sıra ve yetki orada, testli):
  iki giriş farklı seçenek gösteremez.

  - Konum: sağ tıkta imlecin yanında, ⋯'de düğmenin altında sağa hizalı;
    ekrana sığmazsa yukarı açılıyor ve yatayda ekran içine kırpılıyor.
    Tarayıcının üst katmanında (popover): kolonun overflow'u kırpmasın.
  - Kapanma: Esc (odak açana döner), dışarı tıklama, pencere boyutu, Tab.
  - Kaydırmada menü KARTLA BİRLİKTE gidiyor; kart ekrandan çıkarsa kapanıyor.
    Her kaydırmada kapatmak telefonda kırılgandı: pano yatayda mıknatıslı
    (scroll-snap) ve kaydırma oturmadan ⋯'e dokunulursa geç gelen bir
    kaydırma olayı menüyü açıldığı anda kapatabilirdi. Kartı izlemek bu
    yarışı ortadan kaldırıyor; menü yine karttan kopmuyor.
  - Klavye: ↑/↓, Home/End; ilk öğe açılışta odakta. WAI-ARIA menü kalıbı.
  - Bağlantılar gerçek <a>: Ctrl/orta tıkla yeni sekmede açılabiliyor
    (sağ tık kartta bu menüyü açtığı için tarayıcı menüsünün yerini tutuyor).
*/
export type KartMenuKonumu = {
  /** Sağ tıkta imlecin x'i; ⋯'de düğmenin SAĞ kenarı. */
  x: number;
  /** Menünün üst kenarı (aşağı açılırken). */
  y: number;
  /** Yukarı açılması gerekirse menünün ALT kenarı buraya oturur. */
  yUst: number;
  hizala: "imlec" | "dugme";
};

export function KartMenusu({
  baslik,
  islemler,
  konum,
  acan,
  capa,
  onSec,
  onKapat,
}: {
  baslik: string;
  islemler: PanoKartIslemi[];
  konum: KartMenuKonumu;
  /** Menüyü açan öğe (⋯ düğmesi): ona yapılan tıklama "dışarı" sayılmaz, düğme kendisi aç/kapa yapar. */
  acan: HTMLElement | null;
  /** Menünün bağlı olduğu kart: kaydırmada menü onu izliyor. */
  capa: HTMLElement | null;
  onSec: (islem: PanoKartIslemi) => void;
  /** odakGeri: Esc/Tab ile kapandı, odak açana dönsün. */
  onKapat: (odakGeri: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof el.showPopover === "function" && !el.matches(":popover-open")) el.showPopover();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const hamX = konum.hizala === "dugme" ? konum.x - w : konum.x;
    const x = Math.max(8, Math.min(hamX, window.innerWidth - w - 8));
    const y = konum.y + 4 + h + 8 > window.innerHeight ? Math.max(8, konum.yUst - h - 4) : konum.y + 4;
    const yaz = (dx: number, dy: number) => {
      el.style.setProperty("--acilir-x", `${Math.round(x + dx)}px`);
      el.style.setProperty("--acilir-y", `${Math.round(y + dy)}px`);
    };
    yaz(0, 0);
    const ilk = capa?.getBoundingClientRect() ?? null;
    el.querySelector<HTMLElement>("[role='menuitem']")?.focus({ preventScroll: true });

    const disari = (olay: PointerEvent) => {
      const hedef = olay.target as Node;
      if (el.contains(hedef) || acan?.contains(hedef)) return;
      onKapat(false);
    };
    const tus = (olay: globalThis.KeyboardEvent) => {
      if (olay.key === "Escape") {
        olay.preventDefault();
        onKapat(true);
      }
    };
    const kaydirma = (olay: Event) => {
      if (el.contains(olay.target as Node)) return;
      const simdi = capa?.isConnected ? capa.getBoundingClientRect() : null;
      if (!ilk || !simdi) return onKapat(false);
      if (simdi.bottom < 0 || simdi.top > window.innerHeight || simdi.right < 0 || simdi.left > window.innerWidth) return onKapat(false);
      yaz(simdi.left - ilk.left, simdi.top - ilk.top);
    };
    const boyut = () => onKapat(false);
    document.addEventListener("pointerdown", disari, true);
    document.addEventListener("keydown", tus);
    window.addEventListener("scroll", kaydirma, true);
    window.addEventListener("resize", boyut);
    return () => {
      document.removeEventListener("pointerdown", disari, true);
      document.removeEventListener("keydown", tus);
      window.removeEventListener("scroll", kaydirma, true);
      window.removeEventListener("resize", boyut);
    };
  }, [konum, acan, capa, onKapat]);

  const tusla = (olay: KeyboardEvent<HTMLDivElement>) => {
    const ogeler = [...(ref.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? [])];
    const i = ogeler.indexOf(document.activeElement as HTMLElement);
    const git = (n: number) => { olay.preventDefault(); ogeler[(n + ogeler.length) % ogeler.length]?.focus(); };
    if (olay.key === "ArrowDown") git(i + 1);
    else if (olay.key === "ArrowUp") git(i - 1);
    else if (olay.key === "Home") git(0);
    else if (olay.key === "End") git(ogeler.length - 1);
    else if (olay.key === "Tab") { olay.preventDefault(); onKapat(true); }
  };

  return (
    <div ref={ref} popover="manual" role="menu" aria-label={`${baslik} · işlemler`} className="pano-menu" onKeyDown={tusla}>
      {islemler.map((islem) =>
        islem.tur === "baglanti" ? (
          <Link key={islem.anahtar} role="menuitem" className="pano-menu-oge" data-islem={islem.anahtar} href={islem.adres} onClick={() => onKapat(false)}>
            {islem.etiket}
          </Link>
        ) : (
          <button
            key={islem.anahtar}
            type="button"
            role="menuitem"
            className="pano-menu-oge"
            data-islem={islem.anahtar}
            data-tone={islem.anahtar === "tamamla" ? "success" : undefined}
            title={islem.tur === "durum" ? islem.ipucu : undefined}
            onClick={() => onSec(islem)}
          >
            {islem.etiket}
          </button>
        ),
      )}
    </div>
  );
}
