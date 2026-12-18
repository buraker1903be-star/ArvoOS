/*
  LOGONUN MÜREKKEP KUTUSUNDAN ÇİZİM YERLEŞİMİ (18.12.2026) — saf modül.

  lib/logo-murekkep.ts dosyayı ölçer; burası ölçüyü CSS'e çevirir.
  Kutu tuvale ORANLA tutulur: SVG'yi sharp 72 dpi'da, tarayıcı kendi
  ölçüsünde çiziyor — piksel değil oran ikisinde de aynı.

  Çizim (app/_components/kurum-logosu): kapsayıcı mürekkebin en/boy
  oranında ve taşanı gizliyor; görsel içinde mutlak konumda, genişliği
  kapsayıcının (1 / genislik) katı, sol/üst kayması mürekkebin
  başlangıcı kadar eksi. Böylece görünen alan TAM mürekkep: kapsayıcının
  sol kenarı logonun sol kenarı, yüksekliği yazının yüksekliği.
*/

export type MurekkepKutusu = {
  /** Mürekkebin en/boy oranı (piksel). */
  oran: number;
  /** Tuvale oranla mürekkebin solu, üstü, eni, boyu (0–1). */
  sol: number;
  ust: number;
  genislik: number;
  yukseklik: number;
};

/** Piksel ölçüsünden oranlı kutu. Kırpılacak anlamlı boşluk yoksa ya da ölçü bozuksa null (görsel olduğu gibi çizilir). */
export function murekkepOrani(p: { en: number; boy: number; x: number; y: number; w: number; h: number }): MurekkepKutusu | null {
  const sayi = [p.en, p.boy, p.x, p.y, p.w, p.h].every((d) => Number.isFinite(d));
  if (!sayi || p.en <= 0 || p.boy <= 0 || p.w <= 0 || p.h <= 0) return null;
  if (p.x < 0 || p.y < 0 || p.x + p.w > p.en || p.y + p.h > p.boy) return null;
  /* Neredeyse boş bir tuvalde (tek nokta, ince çizgi) kırpmak logoyu dev gösterir; ölçü güvenilmez sayılır. */
  if (p.w < 4 || p.h < 4) return null;
  /* Kenarlarda toplam %2'den az boşluk: kırpmanın görünür faydası yok. */
  if (p.w / p.en > 0.98 && p.h / p.boy > 0.98) return null;
  return { oran: p.w / p.h, sol: p.x / p.en, ust: p.y / p.boy, genislik: p.w / p.en, yukseklik: p.h / p.boy };
}

const yuvarla = (d: number) => Math.round(d * 10_000) / 10_000;

/** Kapsayıcıya yazılan CSS değişkenleri (kurum-logosu.css okur). */
export function murekkepStili(k: MurekkepKutusu): Record<string, string> {
  return {
    "--logo-oran": String(yuvarla(k.oran)),
    "--logo-gorsel-en": `${yuvarla(100 / k.genislik)}%`,
    "--logo-gorsel-sol": `${yuvarla((-k.sol / k.genislik) * 100)}%`,
    "--logo-gorsel-ust": `${yuvarla((-k.ust / k.yukseklik) * 100)}%`,
  };
}
