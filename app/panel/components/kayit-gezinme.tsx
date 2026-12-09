"use client";

import { createContext, useCallback, useContext, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { KAYIT_DEGISKENI, ayniKayit, cekmecedeAcilir, kayitCoz, kayitliAdres, kayitsizAdres } from "@/lib/arayuz/kayit-acilisi";

/*
  PANEL İÇİ KAYIT AÇILIŞININ İSTEMCİ PARÇASI (09.12.2026). Karar saf
  modülde (lib/arayuz/kayit-acilisi.ts); burada:

   - KayitYakalayici: panelin her sayfasında TEK dinleyici. Kayıt adresine
     giden bağlantı tıklaması ve GET formu (ekstre tarih aralığı) bulunulan
     sayfaya `?kayit_ac=` olarak döner. Yakalama aşamasında
     preventDefault: Next'in Link'i önlenmiş tıklamayı yok sayıyor.
     Ctrl/Cmd/Shift/orta tık, target, download ve `data-tam-sayfa`
     dokunulmaz — yeni sekmede açmak ve "Tam sayfada aç" sayfaya gider.
   - kayitAdresi / useKayitGezinme: kodla gezinen yerler (satır tıklaması,
     dişli menüsü, Ctrl+K, başarıda dönüş) aynı kararı kullanır.
   - Geri dönüş yığını: çekmeceyi BİZ açtıysak (push) kapanış geri gider
     — önceki çekmece ya da sayfa, girilen form değerleriyle birlikte
     yerinde. Adres yenilenip açıldıysa geçmişte gidilecek yer yoktur;
     kapanış `kayit_ac`'ı replace ile düşürür.
   - Odak açan denetime döner (bağlantı, dişli, satır).
*/

type Yigin = { adres: string; acan: HTMLElement | null }[];
const yigin: Yigin = [];
let bekleyenAcan: HTMLElement | null = null;

const bulunulan = () => ({ pathname: window.location.pathname, search: window.location.search });
const acikKayit = () => kayitCoz(new URLSearchParams(window.location.search).get(KAYIT_DEGISKENI) ?? "");

/** Kodla gezinme: adres bir kayıt açılışıysa bulunulan sayfaya `kayit_ac` adresi, değilse adresin kendisi. */
export function kayitAdresi(adres: string): { adres: string; kayit: boolean; ayni: boolean } {
  let u: URL;
  try { u = new URL(adres, window.location.href); } catch { return { adres, kayit: false, ayni: false }; }
  if (u.origin !== window.location.origin) return { adres, kayit: false, ayni: false };
  const k = cekmecedeAcilir(u.pathname + u.search, bulunulan());
  if (!k) return { adres, kayit: false, ayni: false };
  return { adres: kayitliAdres(bulunulan(), k), kayit: true, ayni: ayniKayit(acikKayit(), k) };
}

type Router = ReturnType<typeof useRouter>;
/** Kayıt adresiyse çekmecede açar (geçmişe adım yazar; aynı kaydın sekmesiyse yazmaz). */
export function kayittaAc(router: Router, adres: string, acan?: HTMLElement | null, secenek: { replace?: boolean } = {}): boolean {
  const k = kayitAdresi(adres);
  if (!k.kayit) return false;
  if (k.ayni || secenek.replace) {
    if (yigin.length) yigin[yigin.length - 1].adres = k.adres;
    router.replace(k.adres, { scroll: false });
  } else {
    yigin.push({ adres: k.adres, acan: acan ?? bekleyenAcan ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null) });
    router.push(k.adres, { scroll: false });
  }
  bekleyenAcan = null;
  return true;
}

/** Çekmeceyi kapat: biz açtıysak geri, değilse kayit_ac'ı düşür. Odak açan denetime. */
export function kayitKapat(router: Router) {
  const su = window.location.pathname + window.location.search;
  const ust = yigin[yigin.length - 1];
  const acan = ust?.acan ?? null;
  if (ust && ust.adres === su) { yigin.pop(); router.back(); }
  else { yigin.length = 0; router.replace(kayitsizAdres(bulunulan()), { scroll: false }); }
  /* Açan öğe arkadaki sayfada duruyor (sayfa yeniden kurulmuyor); geri dönüş çizildikten sonra odak. */
  if (acan) odakDondur(acan);
}

function odakDondur(acan: HTMLElement) {
  let deneme = 0;
  const uygun = () => acan.isConnected && acan.offsetParent !== null && !acan.closest("[inert]");
  const odakla = () => {
    if (uygun()) {
      acan.focus({ preventScroll: true });
      /* Kapanışın sunucu yanıtı odaktan SONRA gelip listeyi yeniden çizebiliyor; odak gövdeye
         düştüyse bir kez daha. Eskiden genel adreste (ağ gecikmesiyle) arada bir dişliye dönmüyordu. */
      for (const ms of [400, 1200]) setTimeout(() => { if ((document.activeElement === document.body || !document.activeElement) && uygun()) acan.focus({ preventScroll: true }); }, ms);
      return;
    }
    if (++deneme < 40) setTimeout(odakla, 50);
  };
  setTimeout(odakla, 50);
}

/*
  AYNI SAYFANIN ÇEKMECESİNİ AÇAN (09.12.2026, Tahsilat kaydet). Adresle
  açılan sayfa çekmeceleri (?yeni=tahsilat, ?alacak=…) kayıt çekmecesi
  değil; kapanınca odak gövdeye düşüyordu: üst düğmeden ya da satırın
  dişli menüsünden açılan Tahsilat kaydet kapanınca klavye kullanıcısı
  sayfanın başına dönüyordu (kabulde ölçüldü). Açılışı yapan bağlantı
  (yakalayıcıda) ya da kendini kapatan menünün dişlisi
  (cekmeceAcaniBildir) burada tutulur; çekmece kapanınca odak ona döner.
*/
export const KAYIT_OLAYI = "panel-kayit-ac";
let cekmeceAcani: HTMLElement | null = null;
export function cekmeceAcaniBildir(oge: HTMLElement | null) { cekmeceAcani = oge; }

/** Menü gibi kendini kapatan açıcılar (dişli) odağın döneceği öğeyi önceden bildirir. */
export function kayitAcaniBildir(oge: HTMLElement | null) { bekleyenAcan = oge; }

/** Kodla gezinen bileşenler için: kayıtsa çekmecede açar, değilse olağan push/replace. */
export function useKayitGezinme() {
  const router = useRouter();
  return useCallback((adres: string, secenek: { replace?: boolean; scroll?: boolean; acan?: HTMLElement | null } = {}) => {
    if (kayittaAc(router, adres, secenek.acan, { replace: secenek.replace })) return;
    if (secenek.replace) router.replace(adres, { scroll: secenek.scroll ?? true });
    else router.push(adres, { scroll: secenek.scroll ?? true });
  }, [router]);
}

/*
  ÇEKMECE İÇİNDEKİ BİLEŞENİN ADRESİ. Detay sayfasının sekmesi (?sekme=) ve
  yorum odağı (?yorum=1) adrese yazılıyor/okunuyor; kayıt çekmecesinin
  içinde bunlar kaydın KENDİ adresine (kayit_ac'ın içine) aittir. Eskiden
  olsaydı Tahsilatlar'ın üstündeki sözleşmede sekme değiştirmek listenin
  ?sekme='sini (Açık / Tahsil edilen) ezerdi.
*/
export function icAdresOku(kayitIci: boolean): URL {
  const ust = new URL(window.location.href);
  const ic = kayitIci ? ust.searchParams.get(KAYIT_DEGISKENI) : null;
  return ic ? new URL(ic, ust.origin) : ust;
}
export function icAdresYaz(kayitIci: boolean, degistir: (u: URL) => void) {
  const ust = new URL(window.location.href);
  const icHam = kayitIci ? ust.searchParams.get(KAYIT_DEGISKENI) : null;
  if (icHam) {
    const ic = new URL(icHam, ust.origin);
    degistir(ic);
    ust.searchParams.set(KAYIT_DEGISKENI, ic.pathname + ic.search);
  } else degistir(ust);
  if (ust.href !== window.location.href) window.history.replaceState(window.history.state, "", ust.pathname + ust.search + ust.hash);
  /* Yığındaki adres de güncel kalsın: kapanışta "biz mi açtık" karşılaştırması bununla. */
  if (icHam && yigin.length) yigin[yigin.length - 1].adres = ust.pathname + ust.search;
}

/* Yuvanın içinde mi: çekmecenin kendi kapanışı (CekmeceAdresi) `kayit_ac`'ı düşürür. */
const KayitIci = createContext(false);
export const useKayitIci = () => useContext(KayitIci);
export function KayitIciSaglayici({ children }: { children: ReactNode }) {
  return <KayitIci.Provider value>{children}</KayitIci.Provider>;
}

export function KayitYakalayici() {
  const router = useRouter();
  useEffect(() => {
    const tik = (olay: MouseEvent) => {
      if (olay.defaultPrevented || olay.button !== 0 || olay.metaKey || olay.ctrlKey || olay.shiftKey || olay.altKey) return;
      const a = (olay.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.hasAttribute("download") || a.dataset.tamSayfa !== undefined || (a.target && a.target !== "_self")) return;
      if (!a.closest(".panel-root")) return;
      if (kayittaAc(router, a.href, a)) { olay.preventDefault(); return; }
      /* Aynı sayfada adres değiştiren bağlantı (çekmece açar): çekmecenin İÇİNDEKİ değilse açan budur. */
      if (!a.closest(".panel-drawer") && new URL(a.href, window.location.href).pathname === window.location.pathname) cekmeceAcani = a;
    };
    /* GET formu (ekstre tarih aralığı) kayıt adresine gönderiyorsa: aynı çekmecede, aynı kayıt. */
    const gonder = (olay: SubmitEvent) => {
      const f = olay.target as HTMLFormElement | null;
      if (olay.defaultPrevented || !f || (f.method || "get").toLowerCase() !== "get" || !f.closest(".panel-root")) return;
      const eylem = new URL(f.getAttribute("action") || window.location.href, window.location.href);
      const veri = new FormData(f, olay.submitter ?? undefined);
      const q = new URLSearchParams();
      for (const [k, v] of veri.entries()) if (typeof v === "string") q.append(k, v);
      if (kayittaAc(router, `${eylem.pathname}?${q.toString()}`, null, { replace: true })) olay.preventDefault();
    };
    /* Kullanıcı tarayıcının geri tuşuyla çıktıysa yığın adresle hizalanır. */
    const geri = () => {
      const su = window.location.pathname + window.location.search;
      while (yigin.length && yigin[yigin.length - 1].adres !== su) yigin.pop();
    };
    const kapandi = (e: Event) => {
      if ((e as CustomEvent<{ olay: string | null }>).detail?.olay === KAYIT_OLAYI || !cekmeceAcani) return;
      const acan = cekmeceAcani; cekmeceAcani = null;
      /* Kapanan çekmece `.open`'ı bir sonraki çizimde bırakır; açık çekmece kalmayınca odak açana.
         Üstte başka bir çekmece açık kalırsa odak onda kalır (deneme süresi dolar). */
      let deneme = 0;
      const bak = () => {
        if (!document.querySelector(".panel-drawer-root.open")) { odakDondur(acan); return; }
        if (++deneme < 60) setTimeout(bak, 50);
      };
      setTimeout(bak, 0);
    };
    window.addEventListener("panel-drawer-kapandi", kapandi);
    document.addEventListener("click", tik, true);
    document.addEventListener("submit", gonder, true);
    window.addEventListener("popstate", geri);
    return () => { document.removeEventListener("click", tik, true); document.removeEventListener("submit", gonder, true); window.removeEventListener("popstate", geri); window.removeEventListener("panel-drawer-kapandi", kapandi); };
  }, [router]);
  return null;
}
