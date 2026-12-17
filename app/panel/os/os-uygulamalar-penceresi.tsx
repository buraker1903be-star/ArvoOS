"use client";

import Link from "next/link";
import { useId, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MarkaLogosu } from "../panel-navigation";
import { etkinUygulama, type OsUygulama } from "./os-apps";
import { etkinBolum } from "./os-bolumler";
import { OsSimge } from "./os-icons";
import { modulSayfalari, pencereAra, pencereModulleri, yoldanSayfa, type ArvoUrunu } from "./uygulama-penceresi";
import "./os-uygulamalar-penceresi.css";
import { C, usePanelDili } from "./dil-baglami";

/*
  UYGULAMALAR PENCERESİ, MÜŞTERİ PANELİ (13.12.2026).

  Eskiden tek sütunlu, iki katlı bir listeydi: modüle basınca liste yerini
  o modülün bölümlerine bırakıyor, diğer Arvo ürünleri listenin dibinde
  yalnızca lisanslıysa görünüyordu. Kullanıcı bir modülün sayfalarına
  bakmak için her seferinde bir kat inip çıkıyor, lisanssız ürünün var
  olduğunu hiç görmüyordu.

  Şimdi:
  - Masaüstü iki sütun: solda modüller, sağda seçili modülün sayfaları.
    Pencere kullanıcının bulunduğu modül seçili açılır, açık sayfa
    işaretli.
  - Arama modül ve sayfa adını birlikte arar, sonuçta üst modül yazar
    (uygulama-penceresi.ts · pencereAra; kaynak Ctrl+K ile aynı).
  - "Arvo ürünleri" ayrı sekme: ArvoOS "Şu an buradasınız", lisanslı ürün
    "Aç", lisanssız ürün abonelik yetkilisine Abonelik ve Faturalama.
  - Telefon tek sütun: modül seçilince sayfalar, başında "Modüllere dön".

  Kurucu konsolu bu pencereyi KULLANMIYOR (kapsam dışı): os-navigasyon.tsx
  orada eski pencereyi çizer.
*/

export type UygulamalarPenceresiTutamagi = { ac: (modul?: string) => void };

/* Telefon düzeni: CSS'teki kırılımla AYNI değer (os-uygulamalar-penceresi.css). */
const TELEFON = "(max-width: 760px)";

export function UygulamalarPenceresi({ ref, uygulamalar, urunler, onKapat }: {
  ref?: Ref<UygulamalarPenceresiTutamagi>;
  uygulamalar: OsUygulama[];
  urunler: ArvoUrunu[];
  onKapat: () => void;
}) {
  const dilEn = usePanelDili() === "en";
  const yol = usePathname();
  const sorgu = useSearchParams();
  const router = useRouter();
  const kimlik = useId();
  const pencere = useRef<HTMLDialogElement>(null);
  const aramaKutusu = useRef<HTMLInputElement>(null);
  const geriRef = useRef<HTMLButtonElement>(null);
  const modulListesi = useRef<HTMLUListElement>(null);
  const sayfaListesi = useRef<HTMLUListElement>(null);
  /* Pencereyi açan düğme: kapanınca odak oraya döner. */
  const donus = useRef<HTMLElement | null>(null);

  const [sekme, setSekme] = useState<"moduller" | "urunler">("moduller");
  const [arama, setArama] = useState("");
  const [secili, setSecili] = useState("home");
  /* Telefonda hangi kat görünür; masaüstünde iki sütun birlikte, değer yok sayılır. */
  const [kat, setKat] = useState<"liste" | "sayfalar">("liste");
  const [aktifSonuc, setAktifSonuc] = useState(0);

  const moduller = useMemo(() => pencereModulleri(uygulamalar), [uygulamalar]);
  const etkin = etkinUygulama(uygulamalar, yol);
  const buradaKey = etkin && moduller.some((u) => u.key === etkin.key) ? etkin.key : null;
  const seciliModul = moduller.find((u) => u.key === secili) ?? moduller[0];
  const sayfalar = seciliModul ? modulSayfalari(uygulamalar, seciliModul.key) : [];

  /*
    AÇIK SAYFA: bölümü olan modülde etkinBolum (sekme ve sorgu değişkenine
    de bakıyor; Ctrl+K ve sol menüyle aynı karar), ötekilerde yol birebir.
    Yalnızca kullanıcının bulunduğu modülün sayfası işaretlenir.
  */
  const aktifHref = (() => {
    if (!seciliModul || seciliModul.key !== buradaKey) return null;
    if (seciliModul.bolumler?.length) return etkinBolum(seciliModul.bolumler, yol, sorgu.toString())?.href ?? null;
    return yoldanSayfa(sayfalar, yol)?.href ?? null;
  })();

  const sonuclar = useMemo(() => pencereAra(uygulamalar, arama), [uygulamalar, arama]);
  const araniyor = arama.trim().length > 0;
  const etkinSonuc = Math.min(aktifSonuc, Math.max(sonuclar.length - 1, 0));

  const telefonMu = () => typeof window !== "undefined" && window.matchMedia(TELEFON).matches;

  useImperativeHandle(ref, () => ({
    ac: (modul?: string) => {
      donus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const baslangic = modul && moduller.some((u) => u.key === modul) ? modul : buradaKey ?? "home";
      setSekme("moduller");
      setArama("");
      setAktifSonuc(0);
      setSecili(baslangic);
      /* Raydan bir modülle açılınca (tablet) o modülün sayfaları görünür. */
      setKat(modul ? "sayfalar" : "liste");
      if (!pencere.current?.open) pencere.current?.showModal();
      /* Açılışta odak aramada (telefonda da): kullanıcı çoğunlukla yazarak arar. */
      window.requestAnimationFrame(() => aramaKutusu.current?.focus());
    },
  }), [moduller, buradaKey]);

  const kapat = () => pencere.current?.close();
  const git = (href: string) => { kapat(); router.push(href); };

  const modulSec = (key: string) => {
    setSecili(key);
    if (telefonMu()) {
      setKat("sayfalar");
      window.requestAnimationFrame(() => geriRef.current?.focus());
    }
  };
  const listeyeDon = () => {
    setKat("liste");
    window.requestAnimationFrame(() => modulListesi.current?.querySelector<HTMLElement>(`[data-modul="${secili}"]`)?.focus());
  };

  /*
    KLAVYE. Aramada ↑↓ sonuçlar arasında gezer, Enter açar. Esc kutuda
    yazı varken önce aramayı temizler (pencereyi kapatmaz), boşken
    pencereyi kapatır — yazdığını silmek isteyen kullanıcı pencereyi
    kaybetmesin. Arama boşken ↓ modül listesine iner.
  */
  const aramaTusu = (olay: KeyboardEvent<HTMLInputElement>) => {
    if (olay.key === "Escape" && arama) { olay.preventDefault(); olay.stopPropagation(); setArama(""); setAktifSonuc(0); return; }
    if (!araniyor) {
      if (olay.key === "ArrowDown") { olay.preventDefault(); modulListesi.current?.querySelector<HTMLElement>(`[data-modul="${secili}"]`)?.focus(); }
      return;
    }
    if (olay.key === "ArrowDown") { olay.preventDefault(); setAktifSonuc(Math.min(etkinSonuc + 1, sonuclar.length - 1)); }
    else if (olay.key === "ArrowUp") { olay.preventDefault(); setAktifSonuc(Math.max(etkinSonuc - 1, 0)); }
    else if (olay.key === "Enter") { olay.preventDefault(); const s = sonuclar[etkinSonuc]; if (s) git(s.href); }
  };

  /* Modül listesinde ↑↓ gezer ve seçer (seçim odağı izler), → sayfalara geçer. */
  const modulTusu = (olay: KeyboardEvent<HTMLUListElement>) => {
    const dugmeler = [...(modulListesi.current?.querySelectorAll<HTMLElement>("[data-modul]") ?? [])];
    const i = dugmeler.indexOf(document.activeElement as HTMLElement);
    if (i === -1) return;
    const odakla = (j: number) => {
      const hedef = dugmeler[Math.max(0, Math.min(j, dugmeler.length - 1))];
      if (!hedef) return;
      hedef.focus();
      if (!telefonMu()) setSecili(hedef.dataset.modul ?? secili);
    };
    if (olay.key === "ArrowDown") { olay.preventDefault(); odakla(i + 1); }
    else if (olay.key === "ArrowUp") { olay.preventDefault(); if (i === 0) aramaKutusu.current?.focus(); else odakla(i - 1); }
    else if (olay.key === "Home") { olay.preventDefault(); odakla(0); }
    else if (olay.key === "End") { olay.preventDefault(); odakla(dugmeler.length - 1); }
    else if (olay.key === "ArrowRight" && !telefonMu()) { olay.preventDefault(); sayfaListesi.current?.querySelector<HTMLElement>("a")?.focus(); }
  };
  /* Sayfa listesinde ↑↓ gezer, ← seçili modüle döner. */
  const sayfaTusu = (olay: KeyboardEvent<HTMLUListElement>) => {
    const baglantilar = [...(sayfaListesi.current?.querySelectorAll<HTMLElement>("a") ?? [])];
    const i = baglantilar.indexOf(document.activeElement as HTMLElement);
    if (i === -1) return;
    if (olay.key === "ArrowDown") { olay.preventDefault(); baglantilar[Math.min(i + 1, baglantilar.length - 1)]?.focus(); }
    else if (olay.key === "ArrowUp") { olay.preventDefault(); baglantilar[Math.max(i - 1, 0)]?.focus(); }
    else if (olay.key === "ArrowLeft" && !telefonMu()) { olay.preventDefault(); modulListesi.current?.querySelector<HTMLElement>(`[data-modul="${secili}"]`)?.focus(); }
  };
  /* Sekmeler: ←→ arasında geçer (WAI-ARIA sekme kalıbı). */
  const sekmeTusu = (olay: KeyboardEvent<HTMLDivElement>) => {
    if (olay.key !== "ArrowLeft" && olay.key !== "ArrowRight") return;
    olay.preventDefault();
    const sonraki = sekme === "moduller" ? "urunler" : "moduller";
    setSekme(sonraki);
    window.requestAnimationFrame(() => document.getElementById(`${kimlik}-sekme-${sonraki}`)?.focus());
  };

  const rozetMetni = (n: number) => (n > 99 ? "99+" : String(n));
  const sonucKimligi = (i: number) => `${kimlik}-sonuc-${i}`;

  return (
    <dialog
      ref={pencere}
      className="os-up"
      aria-labelledby={`${kimlik}-baslik`}
      data-kat={kat}
      data-sekme={sekme}
      onClick={(olay) => { if (olay.target === pencere.current) kapat(); }}
      /*
        ESC'İ PENCERE KENDİSİ YÖNETİYOR. Arama kutusu Esc'i yazıyı silmek için
        yakaladığında (preventDefault) WebKit sonraki Esc'lerde de dialog'u
        kapatmıyordu (13.12.2026, WebKit öykünmesinde ölçüldü; Chromium
        kapatıyordu). Yerel iptal yutulur, kapatma close() ile yapılır:
        iki tarayıcıda aynı davranış.
      */
      onKeyDown={(olay) => { if (olay.key === "Escape") { olay.preventDefault(); kapat(); } }}
      onCancel={(olay) => olay.preventDefault()}
      /* close(), Esc ve zemine tıklama: üçü de "close" olayını verir. */
      onClose={() => {
        setArama("");
        onKapat();
        const hedef = donus.current;
        donus.current = null;
        if (hedef?.isConnected) hedef.focus();
      }}
    >
      <header className="os-up-bas">
        <h2 id={`${kimlik}-baslik`}><C tr="Uygulamalar" en="Apps" /></h2>
        <button type="button" className="os-icon-btn" aria-label={dilEn ? "Close" : "Kapat"} onClick={kapat}>
          <OsSimge ad="close" boyut={18} />
        </button>
      </header>

      <div className="os-up-sekmeler" role="tablist" aria-label="Uygulamalar bölümleri" onKeyDown={sekmeTusu}>
        {([["moduller", "Modüller"], ["urunler", "Arvo ürünleri"]] as const).map(([k, ad]) => (
          <button
            key={k}
            id={`${kimlik}-sekme-${k}`}
            type="button"
            role="tab"
            className="os-up-sekme"
            aria-selected={sekme === k}
            aria-controls={`${kimlik}-panel-${k}`}
            tabIndex={sekme === k ? 0 : -1}
            onClick={() => setSekme(k)}
          >
            {ad}
          </button>
        ))}
      </div>

      {sekme === "moduller" ? (
        <div className="os-up-panel" role="tabpanel" id={`${kimlik}-panel-moduller`} aria-labelledby={`${kimlik}-sekme-moduller`}>
          <div className="os-up-ara">
            <OsSimge ad="search" boyut={16} />
            <input
              ref={aramaKutusu}
              type="search"
              role="combobox"
              aria-expanded={araniyor}
              aria-controls={`${kimlik}-sonuclar`}
              aria-autocomplete="list"
              aria-activedescendant={araniyor && sonuclar.length ? sonucKimligi(etkinSonuc) : undefined}
              aria-label="Modül ya da sayfa ara"
              placeholder={dilEn ? "Search modules or pages" : "Modül ya da sayfa ara"}
              value={arama}
              onChange={(olay) => { setArama(olay.target.value); setAktifSonuc(0); }}
              onKeyDown={aramaTusu}
              autoComplete="off"
              enterKeyHint="go"
            />
          </div>

          {araniyor ? (
            <div className="os-up-govde os-up-govde--sonuc">
              {sonuclar.length ? (
                <ul className="os-up-sonuclar" id={`${kimlik}-sonuclar`} role="listbox" aria-label="Arama sonuçları">
                  {sonuclar.map((s, i) => {
                    const ikon = moduller.find((u) => u.key === s.uygulama)?.ikon ?? "apps";
                    return (
                      <li
                        key={s.id}
                        id={sonucKimligi(i)}
                        role="option"
                        aria-selected={i === etkinSonuc}
                        className="os-up-sonuc"
                        onMouseMove={() => { if (i !== etkinSonuc) setAktifSonuc(i); }}
                        onClick={() => git(s.href)}
                      >
                        <span className="os-up-simge"><OsSimge ad={ikon} boyut={18} /></span>
                        <span className="os-up-sonuc-metin">
                          <b>{s.label}</b>
                          <small>{s.tur === "modul" ? "Modül" : s.ust}</small>
                        </span>
                        <OsSimge ad="chevron-right" boyut={16} />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="os-up-bos" role="status" id={`${kimlik}-sonuclar`}>“{arama.trim()}” ile eşleşen modül ya da sayfa yok.</p>
              )}
            </div>
          ) : (
            <div className="os-up-govde os-up-sutunlar">
              <ul ref={modulListesi} className="os-up-moduller" aria-label="Modüller" onKeyDown={modulTusu}>
                {moduller.map((u) => {
                  const sec = seciliModul?.key === u.key;
                  const burada = buradaKey === u.key;
                  return (
                    <li key={u.key}>
                      <button
                        type="button"
                        data-modul={u.key}
                        className="os-up-modul"
                        aria-pressed={sec}
                        aria-controls={`${kimlik}-sayfalar`}
                        onClick={() => modulSec(u.key)}
                      >
                        <span className="os-up-simge"><OsSimge ad={u.ikon} boyut={18} /></span>
                        <span className="os-up-modul-ad">{u.label}{burada ? <span className="sr-only"> (buradasınız)</span> : null}</span>
                        {burada ? <i className="os-up-burada" aria-hidden="true" title="Buradasınız" /> : null}
                        {u.rozet ? <b className="os-up-rozet">{rozetMetni(u.rozet)}<span className="sr-only"> okunmamış</span></b> : null}
                        <span className="os-up-ok" aria-hidden="true"><OsSimge ad="chevron-right" boyut={16} /></span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <section className="os-up-sayfalar" id={`${kimlik}-sayfalar`} aria-labelledby={`${kimlik}-modul-adi`}>
                <div className="os-up-sayfa-bas">
                  {/* Yalnızca telefonda görünür (CSS): masaüstünde modül listesi zaten yanda. */}
                  <button ref={geriRef} type="button" className="os-up-geri" onClick={listeyeDon}>
                    <OsSimge ad="chevron-left" boyut={18} />
                    <span><C tr="Modüllere dön" en="Back to modules" /></span>
                  </button>
                  <h3 id={`${kimlik}-modul-adi`}>{seciliModul?.label}</h3>
                </div>
                <ul ref={sayfaListesi} className="os-up-sayfa-listesi" onKeyDown={sayfaTusu}>
                  {sayfalar.map((s) => {
                    const acik = aktifHref === s.href;
                    return (
                      <li key={s.href}>
                        <Link href={s.href} className="os-up-sayfa" aria-current={acik ? "page" : undefined} onClick={kapat}>
                          <span className="os-up-sayfa-ad">{s.label}</span>
                          {acik ? <span className="os-up-simdi"><C tr="Şu an buradasınız" en="You are here" /></span> : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          )}
        </div>
      ) : (
        <div className="os-up-panel os-up-govde" role="tabpanel" id={`${kimlik}-panel-urunler`} aria-labelledby={`${kimlik}-sekme-urunler`}>
          <ul className="os-up-urunler" aria-label="Arvo ürünleri">
            {urunler.map((u) => (
              <li key={u.kod} className="os-up-urun" data-durum={u.durum}>
                <span className="os-up-urun-logo">
                  {u.marka ? <MarkaLogosu marka={u.marka} ad="" /> : <i aria-hidden="true">{u.ad.replace(/^Arvo\s*/, "").slice(0, 1)}</i>}
                </span>
                <span className="os-up-urun-metin">
                  <b>{u.ad}</b>
                  <small>{u.aciklama}</small>
                </span>
                {u.durum === "burada" ? (
                  <span className="os-up-urun-durum"><C tr="Şu an buradasınız" en="You are here" /></span>
                ) : u.durum === "ac" && u.href ? (
                  <a href={u.href} className="panel-secondary os-up-urun-eylem" onClick={kapat} {...(u.yeniSekme ? { target: "_blank", rel: "noreferrer" } : {})}>
                    Aç{u.yeniSekme ? <><OsSimge ad="external" boyut={14} /><span className="sr-only"> (yeni sekmede açılır)</span></> : null}
                  </a>
                ) : u.durum === "abonelik" && u.href ? (
                  <span className="os-up-urun-kapali">
                    <small><C tr="Kurumunuzun aboneliği yok" en="Your organisation has no subscription" /></small>
                    <Link href={u.href} className="panel-secondary os-up-urun-eylem" onClick={kapat}>Abonelik ve Faturalama</Link>
                  </span>
                ) : (
                  <span className="os-up-urun-kapali"><small>Erişiminiz yok · kurum yöneticinize başvurun</small></span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </dialog>
  );
}
