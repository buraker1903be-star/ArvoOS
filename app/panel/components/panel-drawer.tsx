"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useOdakTuzagi } from "./odak-tuzagi";
import { basaridaKapanir } from "@/lib/cekmece-basari";
import { KAYIT_DEGISKENI } from "@/lib/arayuz/kayit-acilisi";
import { useKayitIci } from "./kayit-gezinme";
import { CekmeceBaglami } from "./cekmece-baglami";
import { useCekmeceGonderimKilidi } from "./cekmece-gonderim-kilidi";
import "./panel-drawer.css";
import { usePanelDili } from "../os/dil-baglami";

export { usePanelCekmece } from "./cekmece-baglami";

/*
  AÇIK ÇEKMECE YIĞINI (09.12.2026, panel içi kayıt açılışı). Bir çekmecenin
  içinden başka bir kayıt açılabiliyor (Tahsilat formundan Cari ekstre,
  sözleşme çekmecesinden talep). Eskiden iki çekmece birden açıkken Esc
  ikisini birden kapatıyor, klavye alttakine de geçebiliyordu. Yalnızca EN
  ÜSTTEKİ çekmece Esc'e yanıt verir ve etkileşimlidir; alttaki inert kalır,
  üstteki kapanınca olduğu gibi (girilen değerlerle) geri gelir.
*/
const acikYigin: string[] = [];
const yiginDinleyicileri = new Set<() => void>();
const yiginYayinla = () => { for (const f of yiginDinleyicileri) f(); };
const yiginaAbone = (f: () => void) => { yiginDinleyicileri.add(f); return () => { yiginDinleyicileri.delete(f); }; };

type PanelDrawerProps = {
  triggerLabel: string;
  title: string;
  description?: string;
  /** Başlığın üstündeki küçük etiket. Varsayılan "YENİ KAYIT" idi ve
   *  "Düzenle" gibi pencerelerde yanlış görünüyordu; artık isteğe bağlı. */
  kicker?: string;
  /** Tetikleyici butonun stili (panel-primary / panel-secondary) */
  triggerClassName?: string;
  /** Geniş pencere (960 px): içinde liste ya da tablo olan formlar için (ör. prim ödemesinin iş listesi). */
  genis?: boolean;
  /*
    Masaüstünde pencerenin yeri. "orta" (varsayılan): ortada açılan
    pencere. "sag": sağdan tam yükseklikte açılan çekmece, arkadaki liste
    hafif karartılmış ve okunur kalır (30.11.2026, Talep Girişi). Telefonda
    (≤760 px) ikisi de alttan açılan sayfa; bu seçenek telefonu etkilemez.
  */
  yerlesim?: "orta" | "sag";
  /*
    DIŞARIDAN AÇILIŞ (02.12.2026, Talepler: "Müşteri sorgula"). Bu adla bir
    window olayı gelince pencere açılır; olayın `detail`'i içeriğe
    `usePanelCekmece().acilis.detay` olarak geçer (tetikleyiciyle
    açılışta null). Aynı çekmecenin iki girişi oluyor ve odak, kaydırma,
    Esc davranışı ortak kalıyor; ikinci bir pencere yazılmıyor.
  */
  acmaOlayi?: string;
  /*
    TETİKLEYİCİSİZ (02.12.2026, CRM listelerinin dişli menüsü). Liste
    başına TEK çekmece kuruluyor ve satırın menüsü onu `acmaOlayi` ile
    açıyor; yüz satırlık listede yüz form çizilmesin. Kendi düğmesi
    yok, odak kapanınca menüyü açan düğmeye dönüyor (odak-tuzagi).
  */
  tetikleyicisiz?: boolean;
  /*
    ADRESLE AÇILIŞ: listedeki "Düzenle" detay sayfasına `?islem=duzenle`
    ile gidiyor ve düzenleme çekmecesi açık geliyor. Açılınca değişken
    adresten siliniyor: sayfayı yenileyen ya da kaydettikten sonra geri
    dönen kullanıcı çekmeceyle yeniden karşılaşmasın.
  */
  baslangicAcik?: boolean;
  /*
    ÖZEL TETİKLEYİCİ (02.12.2026, detay sayfalarının bölüm kalemi). Metin
    yerine simge çizen düğme: `tetik` içerik, `triggerLabel` ekran
    okuyucunun adı (aria-label) olur. Kapanınca odak bu düğmeye döner.
  */
  tetik?: ReactNode;
  /*
    BAŞARIDA AÇIK KAL (07.12.2026, iş detayının görev çekmecesi). Çekmece
    bir FORM değil, satır satır çalışılan bir liste: görev tamamlamak ya
    da bir görevin terminini kaydetmek "arvo:action-success" yayıyor ve
    varsayılan kural çekmeceyi kapatıyordu — her tikte liste kayboluyordu.
    Bu seçenekle çekmece yalnızca X, Esc, arka plan ve içerikten kapanır.
    Varsayılan değişmedi.
  */
  basaridaAcikKal?: boolean;
  /*
    İÇERİK YALNIZCA AÇIKKEN (07.12.2026, iş detayının mesaj çekmecesi).
    Pencere içeriği varsayılan olarak HER ZAMAN çiziliyor (taslak korunsun
    diye kapanınca da yerinde kalıyor). Müşteri sohbetinin içinde
    MarkCustomerMessagesRead var: sayfa açılır açılmaz, çekmece hiç
    açılmadan mesajlar "okundu" sayılırdı. Bu seçenekle içerik açılınca
    kurulur, kapanınca kaldırılır. Varsayılan değişmedi.
  */
  icerikAcikkenCiz?: boolean;
  /*
    KOMPAKT BAŞLIK (07.12.2026, iş detayının üç çekmecesi). Varsayılan
    başlık 112 px (üst etiket + 22 px başlık + açıklama); liste ve sohbet
    çekmecesinde içeriğin üçte birini yiyordu. Kompakt: tek satır başlık,
    yanında isteğe bağlı rozet (baslikEki), alt çizgi, aynı kare kapat.
  */
  kompakt?: boolean;
  baslikEki?: ReactNode;
  /*
    KAYIT BAŞLIĞI (09.12.2026, Finans müşteri çekmecesi). baslikOnu
    başlığın solunda kimlik görseli (avatar), baslikEylemi kapatma
    düğmesinin solunda ikincil eylem. Eskiden müşteri çekmecesi adı hem
    başlıkta hem gövdedeki kimlik kartında yazıyor, "Bilgileri düzenle"
    gövdedeki düğme sırasında kalıyordu. İkisi de verilmezse başlık aynı.
  */
  baslikOnu?: ReactNode;
  baslikEylemi?: ReactNode;
  /*
    ADRESTEKİ GÖRÜNÜMÜ KORU (09.12.2026). `islem` bazı çekmecelerde "açık
    gel" değil, çekmecenin GÖRÜNÜMÜ (alacak detayında ?islem=tahsilat formu).
    Eskiden açılışta siliniyordu; ardından aynı sayfada bir kayıt açılınca
    (adres yeniden çizilir) form kayboluyor, girilen tutar gidiyordu.
  */
  islemiKoru?: boolean;
  /*
    BAŞLIK İÇERİKTE (09.12.2026, Sözleşme detay çekmecesi). İçerik kendi
    başlığını çekmecenin başlığı olarak çiziyorsa (kayıt adı, kod, durum,
    eylemler) çekmecenin başlık şeridi görünmez; başlık metni ekran
    okuyucu için kalır, Kapat düğmesi köşede. Eskiden sözleşme çekmecesinde
    "Sözleşme" şeridinin altında sayfanın kendi başlığı ikinci kez vardı.
  */
  basliksiz?: boolean;
  children: ReactNode;
};

/* İçerikle konuşma bağlamı: cekmece-baglami.ts. */
const subscribeNothing = () => () => undefined;

/** İçerikte kaydırılmış alanlar ve sayfa konumu (sağ çekmece kapanınca geri yazılır). */
function kaydirmaOku() {
  const alanlar = [...document.querySelectorAll<HTMLElement>(".os-workspace *")]
    .filter((oge) => oge.scrollTop > 0)
    .map((oge) => [oge, oge.scrollTop] as const);
  return { alanlar, sayfa: window.scrollY };
}

// Pencere, düğmenin bulunduğu yerde değil panelin kökünde (.panel-root;
// tema değişkenleri orada) çizilir. Düğmenin üst öğelerinden biri transform,
// filter ya da backdrop-filter taşıyınca position:fixed o öğeye hapsoluyor
// ve pencere görünmez oluyordu ("+ Yeni talep" açılmıyordu).
const KENDINI_YONETENLER = ["kayit-menu"] as const;

export function PanelDrawer({ triggerLabel, title, description, kicker, triggerClassName = "panel-primary", genis = false, yerlesim = "orta", acmaOlayi, tetikleyicisiz = false, baslangicAcik = false, tetik, basaridaAcikKal = false, icerikAcikkenCiz = false, kompakt = false, baslikEki, baslikOnu, baslikEylemi, islemiKoru = false, basliksiz = false, children }: PanelDrawerProps) {
  const dilEn = usePanelDili() === "en";
  const kayitIci = useKayitIci();
  const yiginKimligi = useId();
  const [open, setOpen] = useState(baslangicAcik);
  const [acilis, setAcilis] = useState<{ sira: number; detay: unknown }>({ sira: 0, detay: null });
  const [ozelBaslik, setOzelBaslik] = useState<{ title: string; description?: string } | null>(null);
  const ac = (detay: unknown) => {
    if (yerlesim === "sag") acilisKaydirmasi.current = kaydirmaOku();
    /* Açan öğe ÇİZİMDEN ÖNCE kaydediliyor (odak-tuzagi `acan`). */
    const aktif = document.activeElement;
    acanRef.current = aktif instanceof HTMLElement && aktif !== document.body && !aktif.closest(".panel-drawer-root") ? aktif : null;
    setAcilis((onceki) => ({ sira: onceki.sira + 1, detay }));
    /* Açılmadan önce gönderilmiş ve sonucu henüz gelmemiş bir form var mı (aşağıdaki not). */
    gonderim.current = { oncekiBekliyor: gonderim.current.son > gonderim.current.sonBasari, buAcilista: false, son: gonderim.current.son, sonBasari: gonderim.current.sonBasari };
    basaridaKapaniyor.current = false;
    kapanisKilitleriniKaldir();
    setOpen(true);
  };
  const gonderim = useRef({ son: 0, sonBasari: 0, oncekiBekliyor: false, buAcilista: false });
  /* Başarı bu açılışta kapatma kararı verdi mi (cekmece-baglami.ts → basaridaKapaniyor). */
  const basaridaKapaniyor = useRef(false);
  const titleId = useId();
  const pencereRef = useRef<HTMLElement>(null);
  const acilisKaydirmasi = useRef<ReturnType<typeof kaydirmaOku> | null>(null);
  const acanRef = useRef<HTMLElement | null>(null);
  const isClient = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const portalTarget = isClient ? (document.querySelector(".panel-root") ?? document.body) : null;
  /* Çift kayıt kilidi, düğme türünden bağımsız (cekmece-gonderim-kilidi.ts). Pencere portalla
     yalnızca istemcide çiziliyor; dinleyiciler pencere DOM'a girince kurulur. */
  /* Bildirimi beklemeden başarıda kapatma (kilit, sonuç çerezinden "mesajlı başarı" okuyunca): FlashToast'ın yolundaki kuralların aynısı. */
  const basariKurallari = useRef({ open, basaridaAcikKal });
  useEffect(() => { basariKurallari.current = { open, basaridaAcikKal }; });
  const basariylaKapat = () => {
    const { open: acik, basaridaAcikKal: acikKal } = basariKurallari.current;
    if (basaridaKapaniyor.current) return true;
    if (!acik || acikKal || !basaridaKapanir(gonderim.current)) return false;
    basaridaKapaniyor.current = true;
    setOpen(false);
    return true;
  };
  const kapanisKilitleriniKaldir = useCekmeceGonderimKilidi(pencereRef, () => basaridaKapaniyor.current, portalTarget !== null, basariylaKapat);

  /*
    İşlem başarıyla bitince (FlashToast "arvo:action-success" yayar) pencere kapanır.

    BAŞKA BİR KAYDIN GEÇ GELEN BAŞARISI BU PENCEREYİ KAPATMAZ (05.12.2026).
    Olay hangi gönderimin sonucu olduğunu taşımıyor ve eskiden açık olan HER
    pencere kapanıyordu. İşler listesinde A işinin çekmecesinde kaydedip
    çekmeceyi kapatan ve hemen B işinin çekmecesini açan kullanıcı, A'nın
    yanıtı gelince B'nin de kapandığını görüyordu; yeniden açınca form
    baştan geliyor, B için yaptığı seçim kayboluyordu. "Yükleniyor"
    örtüsü yavaş bağlantıda 6 sn'de kalkıyor ve bildirim çerezi 400 ms'de
    bir okunuyor: iki pencere de gerçek (ölçüm: A'nın yanıtı 7,5 sn
    geciktirildi, B 12,24 sn'de açıldı, A'nın başarısı 12,70 sn'de B'yi
    kapattı). Kural: pencere AÇILMADAN ÖNCE gönderilmiş ve sonucu henüz
    gelmemiş bir form varken, bu açılışta pencerenin içinden bir şey
    gönderilmediyse gelen ilk başarı o eski gönderime aittir — pencere
    açık kalır. Diğer her durumda eskisi gibi kapanır (form gönderimi
    olmadan çalışan işlemler dahil).
  */
  useEffect(() => {
    const gonderildi = () => { gonderim.current.son = performance.now(); };
    document.addEventListener("submit", gonderildi, true);
    return () => document.removeEventListener("submit", gonderildi, true);
  }, []);
  useEffect(() => {
    const pencere = pencereRef.current;
    if (!open || !pencere) return;
    const icerdenGonderildi = () => { gonderim.current.buAcilista = true; };
    pencere.addEventListener("submit", icerdenGonderildi, true);
    return () => pencere.removeEventListener("submit", icerdenGonderildi, true);
  }, [open]);
  useEffect(() => {
    const onSuccess = () => {
      const g = gonderim.current;
      g.sonBasari = performance.now();
      if (!open || basaridaAcikKal) return;
      if (!basaridaKapanir(g)) { g.oncekiBekliyor = false; return; }
      basaridaKapaniyor.current = true;
      setOpen(false);
    };
    window.addEventListener("arvo:action-success", onSuccess);
    return () => window.removeEventListener("arvo:action-success", onSuccess);
  }, [open, basaridaAcikKal]);

  /*
    İÇERİKTEN KAPATMA (01.12.2026, Talep Girişi "Vazgeç"). Formun kendi
    düğmesi pencerenin durumuna erişemiyor; pencerenin içinden yayılan
    `panel-drawer-kapat` olayı X ile AYNI yoldan kapatıyor: taslak
    korunuyor, odak açan düğmeye dönüyor (odak-tuzagi), liste kaydırması
    aşağıdaki etkiyle geri yazılıyor.
  */
  useEffect(() => {
    const pencere = pencereRef.current;
    if (!open || !pencere) return;
    const kapat = () => setOpen(false);
    pencere.addEventListener("panel-drawer-kapat", kapat);
    return () => pencere.removeEventListener("panel-drawer-kapat", kapat);
  }, [open]);

  /*
    KAPANIŞ HABERİ (02.12.2026, sözleşmenin gönderim kontrolleri). Bir
    adımın "Düzenle"si kontrol çekmecesini kapatıp bölümün çekmecesini
    açıyor; o çekmece kapanınca (kayıt, Vazgeç, X, Esc) kontrol aynı
    adımda geri açılmalı. Pencere kapanışta `panel-drawer-kapandi` yayar,
    `detail.olay` açma olayının adı. Dinleyen yoksa hiçbir şey olmaz.
  */
  const oncekiAcik = useRef(false);
  useEffect(() => {
    if (oncekiAcik.current && !open) window.dispatchEvent(new CustomEvent("panel-drawer-kapandi", { detail: { olay: acmaOlayi ?? null } }));
    /*
      AÇILIŞ HABERİ (07.12.2026): aynı çekmeceyi açan başka bir düğme
      (iş detayındaki "Mesajları aç" rozeti) hangi yoldan açılırsa açılsın
      — simge, kendisi ya da ?pencere= adresi — "görüldü" yazabilsin.
      İlk değer false: adresle açık gelen çekmece de haber verir.
    */
    if (!oncekiAcik.current && open) window.dispatchEvent(new CustomEvent("panel-drawer-acildi", { detail: { olay: acmaOlayi ?? null } }));
    oncekiAcik.current = open;
  }, [open, acmaOlayi]);

  /*
    TELEFON KLAVYESİ (07.12.2026). Sağ çekmece telefonda tam ekran
    (100dvh). iOS'ta klavye açılınca düzen yüksekliği DEĞİŞMİYOR, yalnızca
    görünür alan (visualViewport) küçülüyor: alttaki "Gönder" klavyenin
    arkasında kalıyordu. Açıkken görünür alanın yüksekliği ve kayması
    kökün CSS değişkenlerine yazılıyor; çekmece o alana sığdırılıyor
    (panel-drawer.css, yalnızca ≤760 px). Android'de düzen zaten küçülüyor,
    değerler aynı çıkıyor.
  */
  const kokRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const kok = kokRef.current;
    const vv = window.visualViewport;
    if (!open || yerlesim !== "sag" || !kok || !vv) return;
    const yaz = () => {
      kok.style.setProperty("--cekmece-vv-h", `${Math.round(vv.height)}px`);
      kok.style.setProperty("--cekmece-vv-ust", `${Math.round(vv.offsetTop)}px`);
    };
    yaz();
    vv.addEventListener("resize", yaz);
    vv.addEventListener("scroll", yaz);
    return () => {
      vv.removeEventListener("resize", yaz);
      vv.removeEventListener("scroll", yaz);
      kok.style.removeProperty("--cekmece-vv-h");
      kok.style.removeProperty("--cekmece-vv-ust");
    };
  }, [open, yerlesim]);

  /* Yığın (yukarıdaki not). Odak tuzağından ÖNCE: kapanışta alttaki çekmece önce üste geçsin. */
  useEffect(() => {
    if (!open) return;
    acikYigin.push(yiginKimligi);
    yiginYayinla();
    return () => {
      const i = acikYigin.lastIndexOf(yiginKimligi);
      if (i >= 0) acikYigin.splice(i, 1);
      yiginYayinla();
    };
  }, [open, yiginKimligi]);
  const ustte = useSyncExternalStore(yiginaAbone, () => !acikYigin.length || acikYigin[acikYigin.length - 1] === yiginKimligi, () => true);
  /*
    Yığındaki sıra katmanı da belirler (14.12.2026). Eskiden bütün açık
    çekmeceler aynı z-index'teydi ve üstte olan, DOM'da sonra gelen
    oluyordu. Bir çekmece ötekinin İÇİNDE yazıldığında (iş detayındaki mesaj
    çekmecesinin başlığında "Müşteriye sor") iç portal dıştakinden ÖNCE
    eklendiği için açılan soru formu mesaj çekmecesinin arkasında kalıyor,
    tıklamaları alttaki çekmecenin perdesi yutuyordu.
  */
  const yiginSirasi = useSyncExternalStore(yiginaAbone, () => acikYigin.lastIndexOf(yiginKimligi), () => -1);

  /* Klavye penceredeyken dışarı kaçmasın (components/odak-tuzagi). */
  /*
    Kayıt dişlisinin menüsü (kayit-menusu.tsx) `.panel-root`'a portalla
    çiziliyor ve kapalıyken `hidden`: kendi erişimini kendisi yönetiyor.
    Eskiden (09.12.2026'ya kadar) çekmece içindeki bir dişlinin menüsü,
    çekmece açılırken kurulduğu için inert listesine giriyordu: menü
    açılıyor ama öğeleri odak ve tıklama almıyor, Esc menüyü değil
    çekmeceyi kapatıyordu (Tahsilatlar → Sözleşmeyi aç → dişli).
  */
  useOdakTuzagi(open, pencereRef, "panel-drawer-root", KENDINI_YONETENLER, acanRef);

  /*
    ARKADAKİ LİSTENİN KAYDIRMASI KORUNUR (01.12.2026). Sağ çekmece
    açıkken liste daralıyor ve bazı sütunlar çıkıyor (talep-kontrolleri.css);
    satırlar kısalınca tarayıcı kaydırmayı yeni üst sınıra KIRPIYOR ve
    çekmece kapanınca eski yerine dönmüyordu (ölçüldü: 60 → 53 px). Açılışta
    içerikte kaydırılmış alanlar ve sayfa konumu saklanıyor, kapanışta
    yerleşim eski hâline döndükten sonraki karede geri yazılıyor.

    Konum AÇAN TIKLAMADA okunuyor (01.12.2026): etki çizimden sonra
    çalıştığı için o anda liste zaten daralmış ve kaydırma kırpılmış
    oluyordu; kapanışta kırpılmış değer geri yazılıyordu (temiz örnek
    veride ölçüldü: 28 → 24 px). Düğme dışından açılış olursa (yalnızca
    o durumda) etki anındaki değer kullanılıyor.
  */
  useEffect(() => {
    if (!open || yerlesim !== "sag") return;
    const kayit = acilisKaydirmasi.current ?? kaydirmaOku();
    acilisKaydirmasi.current = null;
    const { alanlar, sayfa } = kayit;
    return () => {
      requestAnimationFrame(() => {
        for (const [oge, konum] of alanlar) if (oge.isConnected) oge.scrollTop = konum;
        if (window.scrollY !== sayfa) window.scrollTo({ top: sayfa });
      });
    };
  }, [open, yerlesim]);

  /* Adresle açıldıysa `islem` değişkeni bir kez silinir (yukarıdaki not).
     Kayıt çekmecesinin içindeki çekmece kendi `islem`ini kayit_ac'ın
     İÇİNDEN siler; arkadaki sayfanın `islem`i (ör. tahsilat formu) ona ait değil. */
  useEffect(() => {
    if (!baslangicAcik || islemiKoru) return;
    const adres = new URL(window.location.href);
    if (kayitIci) {
      const hedef = adres.searchParams.get(KAYIT_DEGISKENI);
      if (!hedef) return;
      const ic = new URL(hedef, adres.origin);
      if (!ic.searchParams.has("islem")) return;
      ic.searchParams.delete("islem");
      adres.searchParams.set(KAYIT_DEGISKENI, ic.pathname + ic.search);
    } else {
      if (!adres.searchParams.has("islem")) return;
      adres.searchParams.delete("islem");
    }
    window.history.replaceState(window.history.state, "", adres.pathname + adres.search + adres.hash);
  }, [baslangicAcik, islemiKoru, kayitIci]);

  /* Dışarıdan açılış: olay adı verilmişse dinlenir (yukarıdaki not). */
  useEffect(() => {
    if (!acmaOlayi) return;
    const dinle = (olay: Event) => ac((olay as CustomEvent).detail ?? null);
    window.addEventListener(acmaOlayi, dinle);
    return () => window.removeEventListener(acmaOlayi, dinle);
    // ac her çizimde yeni; olay adı değişmedikçe dinleyici aynı kalır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acmaOlayi]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Açık bir tarih seçicinin Escape'i yalnızca onu kapatır (tarih-secici.tsx).
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Yalnızca en üstteki çekmece (yığın notu).
      if (acikYigin.length && acikYigin[acikYigin.length - 1] !== yiginKimligi) return;
      event.preventDefault();
      setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (!acikYigin.length) document.body.style.overflow = "";
    };
  }, [open, yiginKimligi]);

  const drawer = (
    <div ref={kokRef} className={open ? "panel-drawer-root open" : "panel-drawer-root"} style={open && yiginSirasi > 0 ? { zIndex: 1010 + yiginSirasi } : undefined} aria-hidden={!open} data-yerlesim={yerlesim === "sag" ? "sag" : undefined}>
      <button className="panel-drawer-backdrop" type="button" aria-label="Pencereyi kapat" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />
      {/* tabIndex -1: açılışta odak buraya alınır, ilk Tab pencerenin
          kendi ilk alanına geçer. */}
      <aside ref={pencereRef} tabIndex={-1} className={`panel-drawer${genis ? " is-genis" : ""}${kompakt ? " is-kompakt" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId} inert={!open || !ustte}>
        <header className={basliksiz ? "panel-drawer-header is-basliksiz" : baslikOnu || baslikEylemi ? "panel-drawer-header is-kayit" : "panel-drawer-header"}>
          {basliksiz ? <h2 id={titleId} className="panel-drawer-gizli-baslik">{ozelBaslik?.title ?? title}</h2> : <>
          {baslikOnu ? <span className="panel-drawer-baslik-onu">{baslikOnu}</span> : null}
          <div>{kicker ? <small className="panel-kicker">{kicker}</small> : null}<h2 id={titleId}>{ozelBaslik?.title ?? title}</h2>{baslikEki ? <span className="panel-drawer-baslik-eki">{baslikEki}</span> : null}{(ozelBaslik ? ozelBaslik.description : description) ? <p>{ozelBaslik ? ozelBaslik.description : description}</p> : null}</div>
          {baslikEylemi ? <span className="panel-drawer-baslik-eylemi">{baslikEylemi}</span> : null}
          </>}
          {/* Kapat: ortak kare ikon düğmesi (dugme-standardi.css); eskiden "×" karakteri, boyu yazı tipine göre değişiyordu. */}
          <button className="panel-drawer-close" type="button" aria-label={dilEn ? "Close" : "Kapat"} onClick={() => setOpen(false)}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg></button>
        </header>
        <CekmeceBaglami.Provider value={{ acilis, baslikAyarla: setOzelBaslik, kapat: () => setOpen(false), basaridaKapaniyor: () => basaridaKapaniyor.current, basariylaKapat }}>
          <div className="panel-drawer-body">{icerikAcikkenCiz && !open ? null : children}</div>
        </CekmeceBaglami.Provider>
      </aside>
    </div>
  );

  return <>
    {tetikleyicisiz ? null : tetik
      ? <button className={triggerClassName} type="button" aria-label={triggerLabel} title={triggerLabel} onClick={() => ac(null)}>{tetik}</button>
      : <button className={triggerClassName} type="button" onClick={() => ac(null)}>{triggerLabel}</button>}
    {portalTarget ? createPortal(drawer, portalTarget) : null}
  </>;
}
