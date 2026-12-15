/*
  TCMB KURU İLE TL / USD KARŞILIĞI (15.12.2026, Finans Genel Bakış).

  Kurum kararı: kaynak TCMB gösterge kurlarının DÖVİZ ALIŞ kuru
  (ForexBuying). Eskiden (ilk sürüm, aynı gün) döviz satış kuru
  okunuyordu; kurumun asıl talimatı alış kuruydu ve kartlardaki
  karşılık alış ile satış arasındaki makas kadar (~%0,2) yüksek
  çıkıyordu. Bakiye kartları (açık alacak, vadesi geçen, bu hafta
  beklenen) güncel kurla; "Bu ay tahsil edilen" her tahsilatın KENDİ
  günündeki kurla çevrilir. Ayrı para birimi tutarları olduğu gibi
  kalır; karşılık yalnızca altına yazılan bir bilgi satırıdır, hiçbir
  toplamın, raporun ya da kaydın yerine geçmez (lib/rapor-para-birimi.ts
  kuralı geçerli: raporlar çevirmez).

  Bu modül saftır (ağa çıkmaz): bülteni ayrıştırır, gün için bülteni
  seçer ve karşılığı hesaplar. Ağdan okuma lib/finans/tcmb-kur-oku.ts.

  Tutarlar kuruş / sent (tamsayı); kur 1 birim için TL (TCMB "Unit"
  alanına bölünmüş: JPY bülteni 100 birim için verir).
*/
import type { BirimToplami } from "./liste-motoru";

export type TcmbBulteni = {
  /** Bülten günü (YYYY-MM-DD). TCMB 15:30'da yayımlar; hafta sonu ve tatilde bülten yok. */
  gun: string;
  /** 1 birim döviz için TL (döviz alış). */
  kur: Record<string, number>;
};

const GUN_ESLE = /<Tarih_Date[^>]*\bTarih="(\d{2})\.(\d{2})\.(\d{4})"/;

/** TCMB kurlar XML'i (today.xml ya da arşiv) → bülten. Okunamayan dosya null (çağıran "kur alınamadı" der). */
export function tcmbBulteniOku(xml: string): TcmbBulteni | null {
  const g = GUN_ESLE.exec(xml);
  if (!g) return null;
  const kur: Record<string, number> = {};
  for (const blok of xml.match(/<Currency\b[^>]*>[\s\S]*?<\/Currency>/g) ?? []) {
    const kod = /CurrencyCode="([A-Z]{3})"/.exec(blok)?.[1];
    const birim = Number(/<Unit>\s*([\d.]+)\s*<\/Unit>/.exec(blok)?.[1]);
    const deger = Number(/<ForexBuying>\s*([\d.]+)\s*<\/ForexBuying>/.exec(blok)?.[1]);
    // Bazı birimlerin (ör. SDR) döviz alışı boş gelir; o birim kursuz sayılır.
    if (kod && birim > 0 && deger > 0) kur[kod] = deger / birim;
  }
  if (!kur.USD) return null;
  return { gun: `${g[3]}-${g[2]}-${g[1]}`, kur };
}

/** Bir gün için kullanılacak bülten: o gün ya da ÖNCESİNDE yayımlanan en son bülten (hafta sonu → cuma). */
export function gunBulteni(bultenler: readonly TcmbBulteni[], gun: string): TcmbBulteni | null {
  let en: TcmbBulteni | null = null;
  for (const b of bultenler) if (b.gun <= gun && (!en || b.gun > en.gun)) en = b;
  return en;
}

/** Arşiv adresi: <taban>/YYYYMM/DDMMYYYY.xml */
export function arsivAdresi(taban: string, gun: string): string {
  const [y, a, g] = gun.split("-");
  return `${taban.replace(/\/$/, "")}/${y}${a}/${g}${a}${y}.xml`;
}

export type Karsilik = {
  /** Toplamın TL karşılığı (kuruş). */
  tl: number;
  /** Toplamın USD karşılığı (sent). USD tutarlar çevrilmeden eklenir. */
  usd: number;
  /** Kuru bülette olmadığı için karşılığa giremeyen birimler. */
  eksik: string[];
};

const bos = (): Karsilik => ({ tl: 0, usd: 0, eksik: [] });

/* Tek kaydın karşılığı. USD tutar USD karşılığına AYNEN girer (TL'ye gidip
   dönünce sentlik yuvarlama farkı çıkıyordu); TRY tutar TL'ye aynen. */
function ekle(k: Karsilik, birim: string, tutar: number, b: TcmbBulteni): void {
  const pb = (birim || "TRY").toUpperCase();
  if (pb === "TRY") { k.tl += tutar; k.usd += tutar / b.kur.USD; return; }
  const oran = b.kur[pb];
  if (!oran) { if (!k.eksik.includes(pb)) k.eksik.push(pb); return; }
  const tl = tutar * oran;
  k.tl += tl;
  k.usd += pb === "USD" ? tutar : tl / b.kur.USD;
}

const yuvarla = (k: Karsilik): Karsilik => ({ tl: Math.round(k.tl), usd: Math.round(k.usd), eksik: k.eksik.sort() });

/** Birim toplamlarını TEK bültenle çevirir (bakiye kartları: güncel kur). */
export function karsilikHesapla(birimler: readonly BirimToplami[], b: TcmbBulteni): Karsilik {
  const k = bos();
  for (const x of birimler) ekle(k, x.birim, x.tutar, b);
  return yuvarla(k);
}

/**
 * Kayıtları KENDİ günlerinin bülteniyle çevirir (tahsilat kartı: günlük kur).
 * `eslesme` gün → o gün için kullanılacak bülten (hafta sonu → önceki iş günü,
 * eşlemeyi kuran taraf seçer). Eşlemesi OLMAYAN günün kaydı karşılığa katılmaz,
 * birimi `eksik`e girer: eskiden listedeki en yakın ESKİ bülten kullanılıyordu
 * ve kaynak kesikken bugünün tahsilatı sessizce 11.12'nin kuruyla çevriliyordu
 * (15.12.2026 kabulünde ölçüldü: USD karşılığı 2.069,31 → 2.069,45).
 */
export function gunlukKarsilikEslesme(kayitlar: readonly { gun: string; birim: string; tutar: number }[], eslesme: Readonly<Record<string, TcmbBulteni>>): Karsilik {
  const k = bos();
  for (const x of kayitlar) {
    const b = eslesme[x.gun];
    if (!b) { const pb = (x.birim || "TRY").toUpperCase(); if (!k.eksik.includes(pb)) k.eksik.push(pb); continue; }
    ekle(k, x.birim, x.tutar, b);
  }
  return yuvarla(k);
}

/** Bülten LİSTESİ eksiksizse (her gün ya da önceki iş günü listede) kolaylık: eşlemeyi gunBulteni kurar. */
export function gunlukKarsilik(kayitlar: readonly { gun: string; birim: string; tutar: number }[], bultenler: readonly TcmbBulteni[]): Karsilik {
  const eslesme: Record<string, TcmbBulteni> = {};
  for (const x of kayitlar) { const b = gunBulteni(bultenler, x.gun); if (b) eslesme[x.gun] = b; }
  return gunlukKarsilikEslesme(kayitlar, eslesme);
}

/** "15.12.2026" (bülten günü ekranda). */
export const bultenGunu = (gun: string) => gun.split("-").reverse().join(".");
