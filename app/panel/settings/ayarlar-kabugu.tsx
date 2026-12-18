"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ayarAra, ayarAramaGruplari, etkinAyarBolumu, type AyarAltBolum, type AyarAramaGirdisi, type AyarBolumu } from "@/lib/ayarlar-gezinme";
import { StgIcon } from "./settings-ui";
import { AramaKutusu } from "../components/ui/arama-kutusu";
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
  Escape önce listeyi kapatır, ikinci Escape kutuyu boşaltır. Sonuçlar
  listbox: ekran okuyucu etkin seçeneği duyar.

  17.12.2026: kutu panelin ortak AramaKutusu'su (tek çerçeve, simge,
  temizle, odak halkası); eskiden kendi çerçevesinin içinde panelin genel
  girdi kuralıyla çizilen ikinci bir kutu vardı. Sonuçlar ayar başlığı
  altında gruplu (Hesabım, Güvenlik, Tercihler, kurum ayarları); arama
  Türkçe ve İngilizce karşılıklarla eşleşir (lib/ayarlar-gezinme.ts).
*/
function AyarArama({ girdiler }: { girdiler: AyarAramaGirdisi[] }) {
  const [sorgu, setSorgu] = useState("");
  const [acik, setAcik] = useState(false);
  const [etkin, setEtkin] = useState(0);
  const kutu = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const kimlik = useId();
  const { t, e: et } = useT();
  const { gruplar, sirali } = useMemo(() => ayarAramaGruplari(ayarAra(girdiler, sorgu)), [girdiler, sorgu]);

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
  let sira = -1;
  return (
    <div className="ayar-arama" role="search">
      <AramaKutusu
        girdiRef={kutu}
        etiket={t({ tr: "Ayarlarda ara", en: "Search settings" })}
        placeholder={t({ tr: "Ayarlarda ara", en: "Search settings" })}
        kisayol="/"
        value={sorgu}
        role="combobox"
        aria-expanded={gorunur}
        aria-controls={`${kimlik}-sonuc`}
        aria-activedescendant={gorunur && sirali[etkin] ? `${kimlik}-${etkin}` : undefined}
        data-testid="ayar-arama"
        onChange={(e) => { setSorgu(e.target.value); setEtkin(0); setAcik(true); }}
        onTemizle={() => { setSorgu(""); setEtkin(0); }}
        onFocus={() => setAcik(true)}
        /* Gecikme: sonuca tıklama, liste kapanmadan işlesin. Odak bu arada kutuya
           döndüyse kapatılmaz — eskiden Shift+Tab/Tab ile hemen geri gelip yazınca
           eski zamanlayıcı listeyi sonradan kapatıyor, sonuçlar görünmüyordu. */
        onBlur={() => setTimeout(() => { if (document.activeElement !== kutu.current) setAcik(false); }, 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setAcik(true); setEtkin((i) => Math.min(i + 1, Math.max(sirali.length - 1, 0))); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setEtkin((i) => Math.max(i - 1, 0)); }
          else if (e.key === "Enter" && sirali[etkin]) { e.preventDefault(); git(sirali[etkin]); }
          else if (e.key === "Escape" && gorunur) { e.preventDefault(); setAcik(false); }
        }}
      />
      {gorunur ? (
        <div className="ayar-arama-sonuc" id={`${kimlik}-sonuc`} role="listbox" aria-label={t({ tr: "Ayar arama sonuçları", en: "Settings search results" })} data-testid="ayar-arama-sonuc">
          {sirali.length ? gruplar.map((grup) => (
            <div key={grup.grup} role="group" aria-labelledby={`${kimlik}-g-${grup.girdiler[0].sira}`} className="ayar-arama-grup" data-grup={grup.grup}>
              <div className="ayar-arama-grup-ad" id={`${kimlik}-g-${grup.girdiler[0].sira}`} role="presentation">{et(grup.grup)}</div>
              {grup.girdiler.map((g) => {
                sira += 1;
                const i = sira;
                return (
                  <div key={g.href + g.baslik} id={`${kimlik}-${i}`} role="option" aria-selected={i === etkin}
                    className={i === etkin ? "ayar-arama-oge is-active" : "ayar-arama-oge"} data-href={g.href}
                    onMouseDown={(e) => { e.preventDefault(); git(g); }}
                    onMouseEnter={() => setEtkin(i)}>
                    {et(g.baslik)}
                  </div>
                );
              })}
            </div>
          )) : <div className="ayar-arama-bos" role="presentation">{t({ tr: "Erişebildiğiniz ayarlarda sonuç yok.", en: "No results in the settings you can access." })}</div>}
        </div>
      ) : null}
    </div>
  );
}
