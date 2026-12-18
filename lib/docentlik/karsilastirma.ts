/*
  SİSTEM PUANI × UZMAN HESABI (14.12.2026). Sunucunun onaylı kriter
  setiyle hesapladığı puan ile uzmanın belgeleri inceleyerek yaptığı
  hesap madde madde ve toplamda karşılaştırılır.

  KABUL YALNIZCA BİREBİR EŞLEŞMEYLE (14.12.2026, kurum sahibinin kararı).
  Her madde ve toplam, 2 haneye yuvarlanmış hâliyle birebir aynı olmalı.
  Gerekçe farkı KAYDA ALIR (neden farklı, hangi belge) ama kabulü açmaz:
  fark ya sistem hesabının (beyan, kriter seti) düzeltilip yeniden
  puanlanmasıyla ya da uzmanın kendi hesabını düzeltmesiyle kapanır.
  Eskiden en az 10 karakterlik bir gerekçe farkı "kapalı" sayıyor ve
  kabulü açıyordu: kabul edilen değerlendirmede sistem 51, uzman 56
  yazabiliyordu ve hangisinin geçerli olduğu kayıttan okunamıyordu.

  Toplam ayrıca girilmez, uzmanın madde puanlarının toplamıdır; yine de
  ayrıca karşılaştırılır (yuvarlama birikimi bir maddede görünmeyen
  farkı toplamda gösterebilir). Veritabanındaki
  docentlik_degerlendirmeyi_kapat aynı kuralı uygular.

  Eskiden uzman yalnızca TEK bir toplam giriyordu (docentlik_uzman_puani_kaydet):
  "sistem 51, uzman 48,5" görünüyordu ama farkın hangi maddeden geldiği
  ve neden olduğu kayıtta yoktu.

  Saf modül; testi tests/unit/docentlik-karsilastirma.test.ts.
*/
import type { OnPuan } from "./puan";

export const FARK_HOSGORU = 0.005;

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
    // "gerekceli" yalnızca bilgi: gerekçe kayıtta, fark yine AÇIK sayılır.
    const durum = Math.abs(fark) <= FARK_HOSGORU ? "esit" : gerekce ? "gerekceli" : "acik";
    return { kod: m.kod, ad: m.ad, sistem, uzman, fark, gerekce, durum };
  });
  const girildi = satirlar.every((s) => s.uzman !== null);
  const sistemToplam = yuvarla2(p.toplam);
  const uzmanToplam = u && girildi ? yuvarla2(satirlar.reduce((t, s) => t + (s.uzman ?? 0), 0)) : null;
  const acik = satirlar.filter((s) => s.durum !== "esit").length;
  const toplamFark = uzmanToplam === null ? null : yuvarla2(uzmanToplam - sistemToplam);
  let engel: string | null = null;
  if (!u) engel = "Uzman hesabı girilmedi.";
  else if (!girildi) engel = `Uzman hesabında ${satirlar.filter((s) => s.uzman === null).length} madde boş.`;
  else if (acik) engel = `${acik} maddede sistem ve uzman puanı eşleşmiyor. Kabul için her madde birebir aynı olmalı; gerekçe farkı kayda alır, kabulü açmaz.`;
  else if (toplamFark !== null && Math.abs(toplamFark) > FARK_HOSGORU) engel = "Toplam puan eşleşmiyor. Kabul için toplam da birebir aynı olmalı.";
  return { satirlar, sistemToplam, uzmanToplam, toplamFark, acik, engel };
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
