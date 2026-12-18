/*
  GÖREVLER KARTININ SÜTUN GENİŞLİĞİ (08.12.2026). Saf modül; testi
  tests/unit/gorev-sutunlari.test.ts. Kullanıcı Görev · Sorumlu · Termin
  · Durum başlıklarının kenarını sürükleyerek genişliği ayarlıyor;
  tercih kullanıcı başına saklanıyor (panel_tablo_tercihleri,
  "operasyon_gorev_ozeti").

  KART BÜYÜMEZ: sürüklenen kenar iki komşu sütunun arasındaki sınırı
  kaydırır, toplam genişlik sabit kalır (biri genişlerken yanındaki
  daralır). Saklanan değer o anki piksel genişlikleri; ekrana `fr`
  ağırlığı olarak geri yazılıyor, yani başka genişlikte bir kartta
  (dar dizüstü, geniş ekran) ORAN korunuyor ve tablo karttan taşmıyor.
  Her sütunun okunabilir bir alt sınırı var (EN_AZ): sınıra gelen
  kenar daha fazla itilemez.

  Başlık ve satırlar aynı `grid-template-columns`'u kullanıyor (tek
  değişken, .opd-gt üzerinde), yani hizaları ayrışamaz.
*/
export const GOREV_SUTUNLARI = ["gorev", "sorumlu", "termin", "durum"] as const;
export type GorevSutunu = (typeof GOREV_SUTUNLARI)[number];

/** Okunabilir alt sınır (px): görev adının birkaç kelimesi, avatar + kısa ad, "12 Ara", "Gecikti" rozeti. */
export const GOREV_SUTUN_EN_AZ: Record<GorevSutunu, number> = { gorev: 140, sorumlu: 96, termin: 84, durum: 92 };

/** Varsayılan oranlar: eski sabit düzenin (2.4fr · 1.3fr · 92px · 104px) ~640 px karttaki karşılığı. */
export const GOREV_SUTUN_VARSAYILAN: Record<GorevSutunu, number> = { gorev: 300, sorumlu: 160, termin: 92, durum: 104 };

/** Saklı genişliklerden (eksikse varsayılandan) dört sütunun ağırlığı. */
export function gorevSutunAgirliklari(saklanan: Partial<Record<string, number>> | null | undefined): number[] {
  return GOREV_SUTUNLARI.map((s) => {
    const g = saklanan?.[s];
    return typeof g === "number" && Number.isFinite(g) && g > 0 ? g : GOREV_SUTUN_VARSAYILAN[s];
  });
}

/** Başlık ve satırların ortak ızgara tanımı: alt sınır + oran. */
export function gorevSutunSablonu(agirliklar: readonly number[]): string {
  return GOREV_SUTUNLARI.map((s, i) => `minmax(${GOREV_SUTUN_EN_AZ[s]}px, ${Math.max(1, Math.round(agirliklar[i] ?? GOREV_SUTUN_VARSAYILAN[s]))}fr)`).join(" ");
}

/**
 * `kenar` numaralı sütunun SAĞ kenarı `dx` piksel kaydırılınca yeni
 * genişlikler. Sınır komşu sütunla paylaşılıyor: toplam değişmez, iki
 * sütun da alt sınırının altına inmez. Son sütunun sağ kenarı kartın
 * kenarı; o kaydırılmaz.
 */
export function gorevSutunuBoyutla(genislikler: readonly number[], kenar: number, dx: number): number[] {
  const yeni = genislikler.map((g) => Math.round(g));
  if (kenar < 0 || kenar >= GOREV_SUTUNLARI.length - 1 || !Number.isFinite(dx)) return yeni;
  const sol = GOREV_SUTUNLARI[kenar];
  const sag = GOREV_SUTUNLARI[kenar + 1];
  const enAz = -(yeni[kenar] - GOREV_SUTUN_EN_AZ[sol]);
  const enCok = yeni[kenar + 1] - GOREV_SUTUN_EN_AZ[sag];
  const kayma = Math.round(Math.min(Math.max(dx, Math.min(0, enAz)), Math.max(0, enCok)));
  yeni[kenar] += kayma;
  yeni[kenar + 1] -= kayma;
  return yeni;
}

/** Saklanacak nesne: { gorev: 320, sorumlu: 150, … }. */
export const gorevSutunKaydi = (genislikler: readonly number[]): Record<GorevSutunu, number> =>
  Object.fromEntries(GOREV_SUTUNLARI.map((s, i) => [s, Math.round(genislikler[i] ?? GOREV_SUTUN_VARSAYILAN[s])])) as Record<GorevSutunu, number>;
