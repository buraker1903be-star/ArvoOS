/*
  SİSTEM PUANI × UZMAN HESABI (14.12.2026). Sunucunun onaylı kriter
  setiyle hesapladığı puan ile uzmanın belgeleri inceleyerek yaptığı
  hesap madde madde ve toplamda karşılaştırılır. Fark AÇIKKEN
  değerlendirme kabul edilip kapatılamaz.

  Fark ne zaman kapanır: iki puan eşitse (0,005 hoşgörüyle; puanlar 2
  haneye yuvarlı) ya da uzman o maddedeki farkın gerekçesini yazdıysa
  (en az 10 karakter; ör. "2. yayın Q dilimi Q2 değil Q3, belge ekte").
  Toplam ayrıca girilmez, uzmanın madde puanlarının toplamıdır: toplam
  farkı ancak madde farklarından doğabilir, madde farkları kapalıysa
  toplam farkı da açıklanmış olur.

  Eskiden uzman yalnızca TEK bir toplam giriyordu (docentlik_uzman_puani_kaydet):
  "sistem 51, uzman 48,5" görünüyordu ama farkın hangi maddeden geldiği
  ve neden olduğu kayıtta yoktu; değerlendirmeyi "kapatmak" diye bir adım da
  yoktu. Veritabanındaki docentlik_degerlendirmeyi_kapat aynı kuralı uygular.

  Saf modül; testi tests/unit/docentlik-karsilastirma.test.ts.
*/
import type { OnPuan } from "./puan";

export const FARK_HOSGORU = 0.005;
export const GEREKCE_EN_AZ = 10;

export type UzmanHesabi = { maddeler: Record<string, number>; gerekceler: Record<string, string> };

export type FarkSatiri = {
  kod: string;
  ad: string;
  sistem: number;
  uzman: number | null;
  fark: number | null;
  gerekce: string | null;
  durum: "esit" | "gerekceli" | "acik" | "girilmedi";
};

export type Karsilastirma = {
  satirlar: FarkSatiri[];
  sistemToplam: number;
  uzmanToplam: number | null;
  toplamFark: number | null;
  acik: number;
  /** Kabulü kapatan engel; null ise kapatılabilir. */
  engel: string | null;
};

const yuvarla2 = (n: number) => Math.round(n * 100) / 100;

export function karsilastir(p: OnPuan, u: UzmanHesabi | null): Karsilastirma {
  const satirlar: FarkSatiri[] = p.maddeler.map((m) => {
    const sistem = yuvarla2(m.sayilan);
    const ham = u?.maddeler?.[m.kod];
    const uzman = typeof ham === "number" && Number.isFinite(ham) ? yuvarla2(ham) : null;
    const gerekce = (u?.gerekceler?.[m.kod] ?? "").trim() || null;
    if (uzman === null) return { kod: m.kod, ad: m.ad, sistem, uzman, fark: null, gerekce, durum: "girilmedi" };
    const fark = yuvarla2(uzman - sistem);
    const durum = Math.abs(fark) <= FARK_HOSGORU ? "esit" : gerekce && gerekce.length >= GEREKCE_EN_AZ ? "gerekceli" : "acik";
    return { kod: m.kod, ad: m.ad, sistem, uzman, fark, gerekce, durum };
  });
  const girildi = satirlar.every((s) => s.uzman !== null);
  const sistemToplam = yuvarla2(p.toplam);
  const uzmanToplam = u && girildi ? yuvarla2(satirlar.reduce((t, s) => t + (s.uzman ?? 0), 0)) : null;
  const acik = satirlar.filter((s) => s.durum === "acik" || s.durum === "girilmedi").length;
  let engel: string | null = null;
  if (!u) engel = "Uzman hesabı girilmedi.";
  else if (!girildi) engel = `Uzman hesabında ${satirlar.filter((s) => s.uzman === null).length} madde boş.`;
  else if (acik) engel = `${acik} maddede puan farkı açık: uzman puanı sistemle eşitlenmeli ya da farkın gerekçesi yazılmalı.`;
  return { satirlar, sistemToplam, uzmanToplam, toplamFark: uzmanToplam === null ? null : yuvarla2(uzmanToplam - sistemToplam), acik, engel };
}

/** Form verisinden uzman hesabı: "madde_<kod>" ve "gerekce_<kod>" alanları; Türkçe ondalık virgül kabul edilir. */
export function uzmanHesabiniOku(kodlar: string[], al: (ad: string) => string): { hesap: UzmanHesabi; hatalar: string[] } {
  const hesap: UzmanHesabi = { maddeler: {}, gerekceler: {} };
  const hatalar: string[] = [];
  for (const kod of kodlar) {
    const ham = al(`madde_${kod}`).trim().replace(",", ".");
    const n = Number(ham);
    if (!ham || !/^\d+(\.\d+)?$/.test(ham) || !Number.isFinite(n) || n < 0 || n > 1000) hatalar.push(kod);
    else hesap.maddeler[kod] = yuvarla2(n);
    const g = al(`gerekce_${kod}`).trim().slice(0, 1000);
    if (g) hesap.gerekceler[kod] = g;
  }
  return { hesap, hatalar };
}
