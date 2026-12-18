import type { ReactNode } from "react";
import { kalinAyir, metniCoz } from "@/lib/belge-metni";
import { sablonMetniDoldur, type Hizalama, type SablonBlogu } from "@/lib/belge-sablonu";
import type { Provider } from "@/app/_components/legal/blocks";

/*
  ŞABLON BLOKLARI (13.12.2026, Teklif ve Sözleşme Tasarımcısı). Teklif ve
  sözleşme bileşenleri şablonlu çizimde bu üç serbest bloğu (logo, başlık,
  metin) kullanır; veri blokları (taraflar, kalemler, ödeme planı,
  koşullar, imza) belge bileşeninin kendi parçalarıdır. Stil
  document-styles.ts'te: panel önizlemesi, PDF ve müşteri sayfası aynı
  <style>'ı taşıdığı için üçü aynı düzeni çizer.
*/

const hizaSinifi = (h: Hizalama | undefined) => (h === "orta" ? " doc-al-orta" : h === "sag" ? " doc-al-sag" : "");

function satirIci(metin: string): ReactNode {
  const parcalar = kalinAyir(metin);
  return parcalar.length === 1 && !parcalar[0].kalin ? metin : <>{parcalar.map((p, i) => (p.kalin ? <b key={i}>{p.metin}</b> : p.metin))}</>;
}

export function SablonLogo({ blok, provider }: { blok: SablonBlogu; provider: Provider }) {
  const marka = provider.brandName || provider.name;
  return <div className={`doc-logo${hizaSinifi(blok.hizalama)}`}>
    {provider.logoUrl ? <img src={provider.logoUrl} alt={`${marka} logosu`} /> : <div className="doc-wordmark">{marka}</div>}
  </div>;
}

export function SablonBaslik({ blok, degerler }: { blok: SablonBlogu; degerler: Record<string, string> }) {
  const metin = sablonMetniDoldur(blok.metin ?? "", degerler).trim();
  if (!metin) return null;
  return <section className={`doc-title${hizaSinifi(blok.hizalama)}`}><h1>{metin}</h1></section>;
}

/** Paragraf, "- " ile liste, "## " ile ara başlık ve **kalın** (belge metinleriyle aynı söz dizimi). */
export function SablonMetin({ blok, degerler }: { blok: SablonBlogu; degerler: Record<string, string> }) {
  const satirlar = metniCoz(sablonMetniDoldur(blok.metin ?? "", degerler), null);
  if (!satirlar.length) return null;
  return <section className="doc-sablon-metin">{satirlar.map((satir, i) => {
    if (satir.tur === "blok") return null;
    if (satir.tur === "liste") return <ul className="doc-list" key={i}>{satir.ogeler.map((oge, j) => <li key={j}>{satirIci(oge)}</li>)}</ul>;
    return satir.tur === "baslik" ? <h4 key={i}>{satirIci(satir.metin)}</h4> : <p key={i}>{satirIci(satir.metin)}</p>;
  })}</section>;
}
