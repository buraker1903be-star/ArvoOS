"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { satirTiklamaKipi } from "@/lib/satir-tiklama";
import { kayittaAc } from "../components/kayit-gezinme";
import { LISTE_DONUS_HAZIR, bekleyenDonus, kaydirmayiGeriYaz, listeDonusunuKaydet, listeDonusunuTuket, listeKabiniBildir } from "./liste-donusu";

/*
  SATIRIN TAMAMI TIKLANABİLİR.

  Eskiden bu, ilk hücredeki bağlantıya konan görünmez bir ::after
  kaplamasıyla yapılıyordu: tr{position:relative} + ::after{inset:0}.
  Kaplamanın satır boyunda kalması <tr>'nin mutlak konumlu alt öğeler için
  kapsayıcı blok oluşturmasına bağlı ve Safari bunu yapmıyor — kaplama
  kartın tamamına yayılıyor, boş bir yere tıklamak alakasız bir kayıt
  açıyor ve liste hiç kaymıyordu (08.10.2026).

  Artık konumlandırmaya hiç dayanmıyor: tabloya TEK bir dinleyici
  bağlanıyor, tıklanan satırın ilk hücresindeki gerçek bağlantı bulunup
  oraya gidiliyor. Satır başına bileşen yok; yüz satırlık bir tabloda bile
  tek dinleyici.

  Gerçek bağlantı yerinde duruyor: klavyeyle gezinme, ekran okuyucu ve
  "yeni sekmede aç" onun üzerinden çalışmaya devam ediyor. Bu dinleyici
  yalnızca satırın BOŞ alanına yapılan tıklamayı ekliyor.
*/

/** Kendi işini yapan öğeler: onlara yapılan tıklama satıra sayılmaz. */
const KENDI_ISI = "a,button,input,select,textarea,label,summary,details,form,[role='button']";

/*
  TAM SAYFA KİPİ (`tamSayfa`, 10.12.2026; Talepler, Teklifler, Sözleşmeler,
  İşler): satırın bağlantısı `data-tam-sayfa` taşıyor ve tıklama kaydın
  kendi sayfasına gider; arada çekmece yok (liste-donusu.ts). Gitmeden
  önce listenin adresi, yüklü satır sayısı ve kaydırması yazılır; liste
  aynı adresle yeniden kurulunca kaydırma geri gelir. Satırdaki menü,
  düğme ve işlem çekmeceleri (Yeni talep, Yeni iş…) bu kipten etkilenmez.
*/
export function SatirTiklama({ tamSayfa = false }: { tamSayfa?: boolean }) {
  const isaret = useRef<HTMLSpanElement>(null);
  const router = useRouter();

  useEffect(() => {
    /* Kap, bileşenin kendi ebeveyni: tabloyu saran kutu. Sınıf adına
       bağlanmıyoruz ki tablo düzeni değişince kural sessizce kopmasın. */
    const kap = isaret.current?.parentElement;
    if (!kap) return;

    const tiklandi = (olay: MouseEvent) => {
      const hedef = olay.target as HTMLElement | null;
      if (!hedef) return;
      // Ctrl/Cmd yeni sekme, Shift yeni pencere: bağlantının kendisi gibi.
      const kip = satirTiklamaKipi(olay);
      if (kip === "yoksay") return;
      /* Tam sayfa bağlantısının kendisine (ilk hücre, telefon satırının başlığı) tıklandı: gidişi bağlantı yapar, biz yalnızca dönüşü kaydederiz. */
      const tamBag = tamSayfa && kip === "ayni-sekme" ? hedef.closest<HTMLAnchorElement>("a[data-tam-sayfa]") : null;
      if (tamBag) { listeDonusunuKaydet(tamBag.href, kap); return; }
      // Hücredeki kendi bağlantısı/düğmesi varsa o çalışsın.
      if (hedef.closest(KENDI_ISI)) return;
      // Metin seçiyorsa gitmeyelim: seçim bitince tıklama da düşüyor.
      if (window.getSelection()?.toString()) return;

      /* Tablo satırı ya da .satir-tiklanir listesinin öğesi (cari
         penceresindeki ödeme takvimi tablo değil liste). */
      const satir = hedef.closest("tbody tr, .satir-tiklanir > li");
      const bag = satir?.querySelector<HTMLAnchorElement>("a.crm-row-link");
      const adres = bag?.getAttribute("href");
      /* Gidilecek sayfası olmayan satır (ör. maliyet kalemi): satırın
         penceresini açan düğme .satir-ac ile işaretlenir, ona basılır. */
      if (!adres) {
        if (kip === "ayni-sekme") satir?.querySelector<HTMLButtonElement>("button.satir-ac")?.click();
        return;
      }
      /* Aynı sayfada kalan adres (ör. ?maliyet=… penceresi) listeyi en
         üste kaydırmasın: pencere kapanınca kişi kaldığı satırı arıyordu. */
      const ayniSayfa = new URL(adres, window.location.href).pathname === window.location.pathname;
      /* Kayıt detayı bulunulan sayfada çekmecede açılır (components/kayit-gezinme.tsx); odak kapanınca satırın bağlantısına döner. */
      if (kip === "ayni-sekme" && bag?.dataset.tamSayfa !== undefined) { listeDonusunuKaydet(adres, kap); router.push(adres); return; }
      if (kip === "ayni-sekme") { if (!kayittaAc(router, adres, satir?.querySelector<HTMLAnchorElement>("a.crm-row-link"))) router.push(adres, ayniSayfa ? { scroll: false } : undefined); }
      else window.open(adres, "_blank", kip === "yeni-pencere" ? "noopener,popup" : "noopener");
    };

    /*
      SATIRA SAĞ TIK = DİŞLİ (02.12.2026, CRM listeleri). Satırın dişlisi
      varsa (kayit-menusu.tsx) aynı kaydın aynı menüsü imlecin yanında
      açılır; dişlisi olmayan listelerde tarayıcının menüsü kalır. Başlık
      satırı (thead) dokunulmuyor: orada sağ tık sütun tercihleri.
      Ctrl/Shift ile sağ tık tarayıcının kendi menüsünü açar (bağlantıyı
      yeni sekmede açmak, metni kopyalamak için).
    */
    const sagTik = (olay: MouseEvent) => {
      if (olay.ctrlKey || olay.shiftKey || olay.metaKey) return;
      const hedef = olay.target as HTMLElement | null;
      if (!hedef || hedef.closest("input,textarea,select,[contenteditable]")) return;
      const disli = hedef.closest("tbody tr")?.querySelector<HTMLButtonElement>("button.kayit-disli");
      if (!disli) return;
      olay.preventDefault();
      disli.dispatchEvent(new CustomEvent("kayit-menusu-ac", { detail: { x: olay.clientX, y: olay.clientY } }));
    };

    kap.addEventListener("click", tiklandi);
    kap.addEventListener("contextmenu", sagTik);
    return () => { kap.removeEventListener("click", tiklandi); kap.removeEventListener("contextmenu", sagTik); };
  }, [router, tamSayfa]);

  /*
    LİSTEYE DÖNÜŞ (tam sayfa kipi). Kayıt bu adresinse: satırlar kayıttaki
    sayıya ulaştıysa hemen, ulaşmadıysa SonsuzSatirlar eksik grupları
    yükleyip haber verince kaydırma geri yazılır. Next yeni adımda sayfayı
    başa kaydırabildiği için birkaç kez (çizimden sonra) yazılıyor.
  */
  useEffect(() => {
    if (!tamSayfa) return;
    const kap = isaret.current?.parentElement ?? null;
    listeKabiniBildir(kap);
    const k = kap ? bekleyenDonus() : null;
    if (!kap || !k) return () => listeKabiniBildir(null);
    const zamanlar: number[] = [];
    let bitti = false;
    const uygula = () => {
      if (bitti) return;
      bitti = true;
      listeDonusunuTuket();
      for (const ms of [0, 60, 200, 450]) zamanlar.push(window.setTimeout(() => kaydirmayiGeriYaz(kap, k), ms));
    };
    const satirSayisi = () => kap.querySelectorAll("tbody tr:not(.sonsuz-gozcu)").length;
    if (satirSayisi() >= k.satir) uygula();
    window.addEventListener(LISTE_DONUS_HAZIR, uygula);
    /* Yükleme takılırsa (hata, liste kısaldı) eldeki satırlarla yine de dön. */
    zamanlar.push(window.setTimeout(uygula, 8000));
    return () => { window.removeEventListener(LISTE_DONUS_HAZIR, uygula); zamanlar.forEach((z) => window.clearTimeout(z)); listeKabiniBildir(null); };
  }, [tamSayfa]);

  return <span ref={isaret} hidden />;
}
