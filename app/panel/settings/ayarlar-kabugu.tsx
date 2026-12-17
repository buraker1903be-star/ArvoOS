"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ayarAra, etkinAyarBolumu, type AyarAltBolum, type AyarAramaGirdisi, type AyarBolumu } from "@/lib/ayarlar-gezinme";
import { StgIcon } from "./settings-ui";
import { useT } from "../os/dil-baglami";
import "./ayarlar-kabugu.css";

export type KabukBolumu = Omit<AyarBolumu, "gorur" | "alt"> & { alt: Omit<AyarAltBolum, "gorur">[] };

/*
  Ayarlar kabuğu (istemci): açık başlık adresten (yol + ?bolum=) çözülür,
  yani gezinme bağlantı olarak kalır — geri tuşu ve paylaşılan adres
  çalışır. Birden çok alt ekranı olan başlıkta (Kurum ve Marka, İş
  Akışları) alt sekme şeridi içeriğin üstünde. Erişim ve Yetkiler'in alt
  bölümlerini sayfanın kendi şeridi gösteriyor (rol grupları + kişiler);
  orada ikinci şerit çizilmez.
*/
export function AyarlarKabugu({ bolumler, aramaGirdileri, children }: { bolumler: KabukBolumu[]; aramaGirdileri: AyarAramaGirdisi[]; children: ReactNode }) {
  const yol = usePathname();
  const parametreler = useSearchParams();
  const { bolum, alt } = etkinAyarBolumu(bolumler as AyarBolumu[], yol, parametreler.get("bolum"));
  const altSekmeler = bolum && bolum.key !== "erisim" && bolum.alt.length > 1 ? bolum.alt : null;
  // Dil (17.12.2026): başlık adları veri olarak geliyor; çevirisi lib/panel-dil.ts eşlemesinden.
  const { t, e } = useT();

  return (
    <div className="ayar-merkez">
      <header className="ayar-merkez-bas">
        <div className="ayar-merkez-baslik">
          <h1>{e("Ayarlar")}</h1>
          <p>{t({ tr: "Hesabınızı, kurumunuzu, panelinizi ve çalışma kurallarınızı tek yerden yönetin.", en: "Manage your account, organisation, panel and working rules in one place." })}</p>
        </div>
        <AyarArama girdiler={aramaGirdileri} />
      </header>
      <div className="ayar-merkez-govde">
        <nav className="ayar-merkez-menu" aria-label={t({ tr: "Ayar başlıkları", en: "Settings sections" })}>
          {bolumler.map((b) => {
            const etkin = b.key === bolum?.key;
            return (
              <Link key={b.key} href={b.href} className={etkin ? "is-active" : undefined} aria-current={etkin ? "page" : undefined}>
                <StgIcon name={b.ikon} size={17} />
                <span>{e(b.label)}</span>
              </Link>
            );
          })}
        </nav>
        <div className="ayar-merkez-icerik">
          {altSekmeler ? (
            <nav className="ayar-alt-sekmeler" aria-label={t({ tr: `${bolum!.label} bölümleri`, en: `${e(bolum!.label)} sections` })}>
              {altSekmeler.map((a) => (
                <Link key={a.id} href={a.href} className={a.id === alt?.id ? "is-active" : undefined} aria-current={a.id === alt?.id ? "page" : undefined}>{e(a.label)}</Link>
              ))}
            </nav>
          ) : null}
          {children}
        </div>
      </div>
    </div>
  );
}

/*
  Ayar araması: yalnızca kişinin erişebildiği ekranlar (girdiler sunucuda
  süzüldü). "/" kısayolu kutuya odaklar — Ctrl+K panelin genel araması
  olarak kalıyor, ikisi çakışmasın. Ok tuşları ve Enter ile seçilir,
  Escape kapatır. Sonuçlar listbox: ekran okuyucu etkin seçeneği duyar.
*/
function AyarArama({ girdiler }: { girdiler: AyarAramaGirdisi[] }) {
  const [sorgu, setSorgu] = useState("");
  const [acik, setAcik] = useState(false);
  const [etkin, setEtkin] = useState(0);
  const kutu = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const kimlik = useId();
  const { t, e: et } = useT();
  // "Ayarlar › Kurum ve Marka" yolunun her parçası ayrı ad.
  const yolCevir = (yol: string) => yol.split(" › ").map(et).join(" › ");
  const sonuclar = useMemo(() => ayarAra(girdiler, sorgu), [girdiler, sorgu]);

  useEffect(() => {
    const tus = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const hedef = e.target as HTMLElement | null;
      if (hedef && (hedef.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(hedef.tagName))) return;
      e.preventDefault();
      kutu.current?.focus();
    };
    window.addEventListener("keydown", tus);
    return () => window.removeEventListener("keydown", tus);
  }, []);

  const git = (g: AyarAramaGirdisi) => {
    setAcik(false);
    setSorgu("");
    kutu.current?.blur();
    router.push(g.href);
  };

  const gorunur = acik && sorgu.trim().length > 0;
  return (
    <div className="ayar-arama" role="search">
      <StgIcon name="search" size={16} />
      <input
        ref={kutu}
        type="search"
        value={sorgu}
        placeholder={t({ tr: "Ayarlarda ara", en: "Search settings" })}
        aria-label={t({ tr: "Ayarlarda ara", en: "Search settings" })}
        role="combobox"
        aria-expanded={gorunur}
        aria-controls={`${kimlik}-sonuc`}
        aria-activedescendant={gorunur && sonuclar[etkin] ? `${kimlik}-${etkin}` : undefined}
        autoComplete="off"
        onChange={(e) => { setSorgu(e.target.value); setEtkin(0); setAcik(true); }}
        onFocus={() => setAcik(true)}
        onBlur={() => setTimeout(() => setAcik(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setEtkin((i) => Math.min(i + 1, Math.max(sonuclar.length - 1, 0))); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setEtkin((i) => Math.max(i - 1, 0)); }
          else if (e.key === "Enter" && sonuclar[etkin]) { e.preventDefault(); git(sonuclar[etkin]); }
          else if (e.key === "Escape") { setAcik(false); }
        }}
      />
      <kbd aria-hidden="true">/</kbd>
      {gorunur ? (
        <ul className="ayar-arama-sonuc" id={`${kimlik}-sonuc`} role="listbox" aria-label={t({ tr: "Ayar arama sonuçları", en: "Settings search results" })}>
          {sonuclar.length ? sonuclar.map((g, i) => (
            <li key={g.href} id={`${kimlik}-${i}`} role="option" aria-selected={i === etkin}
              className={i === etkin ? "is-active" : undefined}
              onMouseDown={(e) => { e.preventDefault(); git(g); }}
              onMouseEnter={() => setEtkin(i)}>
              <b>{et(g.baslik)}</b><small>{yolCevir(g.yol)}</small>
            </li>
          )) : <li className="ayar-arama-bos" role="presentation">{t({ tr: "Erişebildiğiniz ayarlarda sonuç yok.", en: "No results in the settings you can access." })}</li>}
        </ul>
      ) : null}
    </div>
  );
}
