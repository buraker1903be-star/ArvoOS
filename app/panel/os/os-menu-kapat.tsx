"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/*
  Hesap menüsü (os-user-menu.tsx) sunucuda çizilen bir <details>. Tarayıcı
  onu yalnızca başlığına basınca kapatıyor; eskiden menünün dışına
  tıklamak, Esc ya da menüden bir sayfaya gitmek menüyü açık bırakıyordu.

  Bu bileşen yalnızca kapatma davranışını ekler: dışarıya basınca, Esc'e
  basınca (odak düğmeye döner) ve sayfa değişince. Sayfalardaki "⋯"
  işlem menüleri (details.os-menu, ör. talep detayı) de aynı kuralla;
  ayrıca menüden bir işlem seçilince menü kapanır (açılan çekmece sayfanın
  kökünde olduğu için açık kalır).
*/
/* details.os-cevrimici: üst çubuktaki çevrimiçi ekip listesi (os-cevrimici.tsx), aynı kapanma kuralı. */
const SECICI = "details.os-user[open], details.os-menu[open], details.os-cevrimici[open]";

/* Panelin ekran kenarıyla arasında kalması istenen en az boşluk. */
const KENAR = 8;

/*
  AÇILAN MENÜYÜ EKRANIN İÇİNDE TUT (29.11.2026).

  `.os-menu-list` `right:0` ile tetikleyicisinin SAĞ kenarına
  yaslanıyor. Bu, menü sayfa başlığının sağ ucundayken doğru; sola
  yakın bir tetikleyicide ise 220 px'lik panel ekranın dışına taşıyor
  ve ETİKETLER orada kalıyor: menü açılıyor, konsolda hata yok, ekranda
  boş beyaz bir kutu duruyor. 390 px'te üç ayrı yerde ölçüldü — dönem
  seçicisi (panel x=−105), Ürünler'in "⋯" menüsü (−53) ve Fiyat
  ekranının "⋯" menüsü (−53).

  Üçünü üç ayrı CSS kuralıyla kapatmak kökü bırakır: hizayı değiştiren
  bir sonraki düzen dokunuşu dördüncüsünü getirir. Kural burada, çünkü
  bu bileşen zaten BÜTÜN menüleri yönetiyor. CSS yönü seçiyor, bu
  ölçüp gerekiyorsa kaydırıyor.

  Kaydırma `transform` ile: `left`/`right`'a dokunmak CSS'teki yön
  kararını ezerdi ve menü geniş ekranda da yerinden oynardı.
*/
function ekranaSigdir(menu: HTMLDetailsElement) {
  const liste = menu.querySelector<HTMLElement>(".os-menu-list");
  if (!liste) return;
  /* Önce sıfırla: eski kaydırmayla ölçmek sonucu ikinci açılışta kaydırır. */
  liste.style.transform = "";
  const kutu = liste.getBoundingClientRect();
  const genislik = document.documentElement.clientWidth;
  /* Panel ekrandan GENİŞSE kaydırmak bir yanı kurtarıp ötekini kaybettirir. */
  if (kutu.width > genislik - 2 * KENAR) return;
  const kaydir = kutu.left < KENAR ? KENAR - kutu.left
    : kutu.right > genislik - KENAR ? genislik - KENAR - kutu.right
    : 0;
  if (kaydir) liste.style.transform = `translateX(${Math.round(kaydir)}px)`;
  dikeyeSigdir(menu, liste);
}

/*
  ALTTA YER YOKSA YUKARI AÇ (12.12.2026). Telefonda listenin son
  satırındaki "⋯" menüsü aşağı açılıyor ve alt sekme çubuğunun (.os-dock)
  ve önizleme bandının ARKASINA düşüyordu: Hedefler'de son satırın
  menüsünde "Hedefi güncelle" görünüyor, "Prim dökümünü aç", "Personeli
  aç" ve "Hedefi kaldır" çubuğun altında kalıp tıklanamıyordu. Altta yer
  yoksa ve üstte varsa liste tetikleyicinin üstüne açılır; ikisinde de
  yoksa sayfa taşan kadar kaydırılır.
*/
function dikeyeSigdir(menu: HTMLDetailsElement, liste: HTMLElement) {
  liste.style.top = ""; liste.style.bottom = "";
  const altEngeller = [document.querySelector<HTMLElement>(".os-dock"), document.querySelector<HTMLElement>(".onizleme-serit")]
    .filter((e): e is HTMLElement => !!e && getComputedStyle(e).display !== "none")
    .map((e) => e.getBoundingClientRect())
    .filter((r) => r.width > window.innerWidth / 2 && r.top > window.innerHeight / 2);
  const alt = Math.min(window.innerHeight, ...altEngeller.map((r) => r.top)) - KENAR;
  const kutu = liste.getBoundingClientRect();
  if (kutu.bottom <= alt) return;
  const tetik = menu.querySelector("summary")?.getBoundingClientRect();
  const ust = (document.querySelector<HTMLElement>(".os-bar")?.getBoundingClientRect().bottom ?? 0) + KENAR;
  if (tetik && tetik.top - kutu.height - 6 >= ust) { liste.style.top = "auto"; liste.style.bottom = "calc(100% + 6px)"; return; }
  window.scrollBy({ top: Math.ceil(kutu.bottom - alt), behavior: "instant" as ScrollBehavior });
}

export function OsMenuKapat() {
  const yol = usePathname();

  useEffect(() => {
    document.querySelectorAll<HTMLDetailsElement>(SECICI).forEach((menu) => { menu.open = false; });
  }, [yol]);

  useEffect(() => {
    const disari = (olay: PointerEvent) => {
      document.querySelectorAll<HTMLDetailsElement>(SECICI).forEach((menu) => {
        if (!menu.contains(olay.target as Node)) menu.open = false;
      });
    };
    const tus = (olay: KeyboardEvent) => {
      if (olay.key !== "Escape") return;
      document.querySelectorAll<HTMLDetailsElement>(SECICI).forEach((menu) => {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      });
    };
    const secim = (olay: MouseEvent) => {
      const oge = (olay.target as Element | null)?.closest("details.os-menu .os-menu-item");
      const menu = oge?.closest<HTMLDetailsElement>("details.os-menu");
      if (menu) menu.open = false;
    };
    /* `toggle` KABARMIYOR; yakalama aşamasında dinleniyor. */
    const acilis = (olay: Event) => {
      const menu = olay.target as HTMLDetailsElement | null;
      if (!(menu instanceof HTMLDetailsElement)) return;
      if (!menu.matches("details.os-user, details.os-menu")) return;
      if (menu.open) ekranaSigdir(menu);
      else { const l = menu.querySelector<HTMLElement>(".os-menu-list"); if (l) { l.style.transform = ""; l.style.top = ""; l.style.bottom = ""; } }
    };
    document.addEventListener("toggle", acilis, true);
    document.addEventListener("pointerdown", disari);
    document.addEventListener("keydown", tus);
    document.addEventListener("click", secim);
    return () => {
      document.removeEventListener("toggle", acilis, true);
      document.removeEventListener("pointerdown", disari);
      document.removeEventListener("keydown", tus);
      document.removeEventListener("click", secim);
    };
  }, []);

  return null;
}
