"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { BAGLAM_ANAHTARI, BAGLAM_KAPALI, BAGLAM_OZNITELIGI, kapaliDegeri } from "@/lib/baglam-cekmecesi";
import { etkinUygulama, type OsUygulama } from "./os-apps";
import { etkinBolum } from "./os-bolumler";
import { OsSimge, type OsIkonAdi } from "./os-icons";
import "./os-musteri-kabugu.css";

/*
  BAĞLAM ÇEKMECESİ (01.12.2026, onaylı AkademikMerkez CRM mockup'ı).

  Müşteri panelinin masaüstünde (≥1200 px) üç sütun var: lacivert ana
  menü, hemen sağında bu çekmece (açık modülün bölümleri), ortada içerik.
  Eskiden (30.11.2026, #346 9124a2ff) bölümler ana menünün İÇİNDE, etkin
  modülün altında girintiliydi; onaylı mockup onları ayrı, kapanabilen
  bir sütuna aldı. Ana menü her modülde aynı kalıyor, değişen yalnızca
  bu sütun.

  - Liste katalogdan (os-bolumler.ts → uygulamanın `bolumler`'i): yetki
    ve modül süzgeci orada zaten uygulanmış. Burada hesap yok.
  - Bölümü olmayan sayfada (ana ekran, posta…) çekmece ÇİZİLMİYOR:
    boş bir sütun içerik alanını boşuna daraltırdı. Kabuk genişliği
    `:has(.os-baglam)` ile buna bakıyor (os-musteri-kabugu.css).
  - Sola doğru kapanıyor; tercih <html data-baglam> özniteliğinde ve
    tarayıcıda (lib/baglam-cekmecesi.ts). Kapalıyken yeniden açma
    düğmesi üst çubukta, konum satırının başında (OsUstKonum).
  - Tablette ve telefonda çizilmiyor (CSS): orada bölümler içeriğin
    üstündeki sekmelerde/düğmede (os-bolum-menusu.tsx). Aynı bağlantıyı
    iki yerde "seçili" göstermemek için sekmeler tam bu genişlikte gizli.
*/

/* Bölüm ikonları anahtardan. Katalogda ikon yok (ray ve telefon
   bölümleri yazıyla gösteriyor); bilinmeyen anahtar ikonsuz kalmasın
   diye nötr bir ok. */
const BOLUM_IKONLARI: Record<string, OsIkonAdi> = {
  "genel-bakis": "chart",
  talepler: "list",
  teklifler: "tag",
  sozlesmeler: "documents",
  takvim: "calendar",
  "is-akisi": "list",
  pano: "apps",
  ekip: "hr",
  arsiv: "box",
  sablon: "repeat",
  cari: "wallet",
  maliyet: "finance",
  raporlar: "chart",
  abonelik: "check",
  personel: "hr",
  departmanlar: "building",
  hedefler: "pulse",
  maaslar: "wallet",
  hakedisler: "wallet",
  canli: "pulse",
  kurulum: "settings",
};

/* Çekmecenin DOM kimliği: aç/kapat düğmeleri aria-controls ile ona bağlı. */
const CEKMECE_ID = "os-baglam-cekmecesi";
const AC_ID = "os-baglam-ac";

function kapaliOku(): boolean {
  return document.documentElement.getAttribute(BAGLAM_OZNITELIGI) === BAGLAM_KAPALI;
}
function abone(degisti: () => void) {
  const gozcu = new MutationObserver(degisti);
  gozcu.observe(document.documentElement, { attributes: true, attributeFilter: [BAGLAM_OZNITELIGI] });
  return () => gozcu.disconnect();
}
/* Sunucuda tercih bilinmiyor: "açık" çizilir, görünümü CSS (öznitelik) belirler. */
const sunucuKapali = () => false;

/*
  Tercihi kaydedip <html>'e yazar; ön boyama betiğiyle AYNI öznitelik,
  yoksa bir sonraki yenilemede eski hâl geri gelirdi. Odak, kapanınca
  üst çubuktaki aç düğmesine, açılınca çekmecenin kapat düğmesine
  taşınıyor: tıklanan düğme gizleniyor ve odak orada kalsaydı klavye
  kullanıcısı sayfanın başına düşerdi.
*/
function tercihiUygula(kapali: boolean) {
  try {
    window.localStorage.setItem(BAGLAM_ANAHTARI, kapaliDegeri(kapali));
  } catch {
    // Gizli sekmede depolama kapalı olabilir: seçim yalnızca bu sayfada geçerli olur.
  }
  const kok = document.documentElement;
  if (kapali) kok.setAttribute(BAGLAM_OZNITELIGI, BAGLAM_KAPALI);
  else kok.removeAttribute(BAGLAM_OZNITELIGI);
  requestAnimationFrame(() => {
    const hedef = kapali
      ? document.getElementById(AC_ID)
      : document.querySelector<HTMLElement>(`#${CEKMECE_ID} .os-baglam-kapat`);
    hedef?.focus();
  });
}

function useBaglam(uygulamalar: OsUygulama[]) {
  const yol = usePathname();
  const sorgu = useSearchParams();
  const uygulama = etkinUygulama(uygulamalar, yol);
  const bolumler = uygulama?.bolumler ?? [];
  const etkin = bolumler.length ? etkinBolum(bolumler, yol, sorgu.toString()) : null;
  return { uygulama, bolumler, etkin, var: Boolean(uygulama && bolumler.length >= 2) };
}

export function OsBaglamCekmecesi({ uygulamalar }: { uygulamalar: OsUygulama[] }) {
  const { uygulama, bolumler, etkin, var: gorunur } = useBaglam(uygulamalar);
  const kapali = useSyncExternalStore(abone, kapaliOku, sunucuKapali);
  if (!gorunur || !uygulama) return null;
  const baslikId = `${CEKMECE_ID}-baslik`;
  return (
    /*
      Kapalıyken `inert`: çekmece CSS ile ekranın dışına kayıyor ama
      DOM'da kalıyor (geçiş animasyonu için); inert olmasa Tab görünmeyen
      bağlantılara giderdi.
    */
    <nav id={CEKMECE_ID} className="os-baglam" aria-labelledby={baslikId} inert={kapali || undefined}>
      <div className="os-baglam-bas">
        <h2 id={baslikId} className="os-baglam-baslik">{uygulama.kisaEtiket ?? uygulama.label}</h2>
        <button
          type="button"
          className="os-baglam-kapat"
          aria-controls={CEKMECE_ID}
          aria-expanded={!kapali}
          aria-label={`${uygulama.label} bölümlerini gizle`}
          title="Bölümleri gizle"
          onClick={() => tercihiUygula(true)}
        >
          <OsSimge ad="chevron-left" boyut={18} />
        </button>
      </div>
      <ul className="os-baglam-liste">
        {bolumler.map((b) => {
          const secili = etkin?.key === b.key;
          return (
            <li key={b.key}>
              <Link href={b.href} className={secili ? "os-baglam-oge is-active" : "os-baglam-oge"} aria-current={secili ? "page" : undefined}>
                <OsSimge ad={BOLUM_IKONLARI[b.key] ?? "chevron-right"} boyut={18} />
                <span>{b.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/*
  ÜST ÇUBUKTAKİ KONUM SATIRI: "CRM › Talepler" (onaylı mockup).
  Eskiden (#346) bu satır içeriğin üstündeydi; mockup'ta üst çubuğun
  solunda. Çekmece kapalıyken başında "bölümleri göster" düğmesi duruyor:
  çekmeceyi kapatan kullanıcının onu geri açacağı tek yer burası.
  Yalnızca masaüstünde görünüyor (CSS); tablet ve telefonda üst çubukta
  marka ve geri düğmesi var, bölümler içeriğin üstünde.
*/
export function OsUstKonum({ uygulamalar }: { uygulamalar: OsUygulama[] }) {
  const { uygulama, etkin, var: cekmeceVar } = useBaglam(uygulamalar);
  const kapali = useSyncExternalStore(abone, kapaliOku, sunucuKapali);
  if (!uygulama) return null;
  return (
    <div className="os-ust-konum">
      {cekmeceVar ? (
        <button
          id={AC_ID}
          type="button"
          className="os-baglam-ac"
          aria-controls={CEKMECE_ID}
          aria-expanded={!kapali}
          aria-label={`${uygulama.label} bölümlerini göster`}
          title="Bölümleri göster"
          hidden={!kapali}
          onClick={() => tercihiUygula(false)}
        >
          <OsSimge ad="panel" boyut={18} />
        </button>
      ) : null}
      <nav aria-label="Konum">
        <ol className="os-ust-konum-iz">
          {etkin ? (
            <>
              <li><Link href={uygulama.href}>{uygulama.kisaEtiket ?? uygulama.label}</Link></li>
              <li aria-hidden="true"><OsSimge ad="chevron-right" boyut={14} /></li>
              <li><b aria-current="page">{etkin.label}</b></li>
            </>
          ) : (
            <li><b aria-current="page">{uygulama.kisaEtiket ?? uygulama.label}</b></li>
          )}
        </ol>
      </nav>
    </div>
  );
}
