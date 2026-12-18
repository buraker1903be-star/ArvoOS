/*
  ÖNİZLEME SORGU SAYACI (14.12.2026, performans turu).

  "Bu ekran kaç sorgu atıyor" sorusu ölçümle yanıtlansın diye: taklit
  PostgREST'in her zincir yürütmesi (bir HTTP isteğinin karşılığı) ve her
  RPC burada sayılır, süresiyle. Sayaç süreç genelinde (globalThis):
  sunucu bileşenleri, sunucu işlemleri ve tarayıcı köprüsü
  (/onizleme-istemci) aynı sayaca yazar. Okuma/sıfırlama /onizleme-sayac
  ucundan, yalnızca önizlemede. Ölçüm tek istemciyle yapıldığı için
  sıfırla → ekranı aç → oku arası yalnızca o ekranın sorgularıdır.
*/
type Kayit = { sayi: number; ms: number };
type Sayac = { baslangic: number; kayitlar: Map<string, Kayit> };

const kok = globalThis as unknown as { __arvoOnizlemeSayac?: Sayac };
const sayac = (): Sayac => (kok.__arvoOnizlemeSayac ??= { baslangic: Date.now(), kayitlar: new Map() });

export async function olc<T>(tur: "tablo" | "rpc", ad: string, is: () => Promise<T>): Promise<T> {
  const bas = performance.now();
  try {
    return await is();
  } finally {
    const anahtar = `${tur}:${ad}`;
    const k = sayac().kayitlar.get(anahtar) ?? { sayi: 0, ms: 0 };
    k.sayi += 1;
    k.ms += performance.now() - bas;
    sayac().kayitlar.set(anahtar, k);
  }
}

export function sayacOku() {
  const s = sayac();
  const ayrinti = [...s.kayitlar.entries()].map(([ad, k]) => ({ ad, sayi: k.sayi, ms: Math.round(k.ms) })).sort((a, b) => b.sayi - a.sayi);
  return { toplam: ayrinti.reduce((t, x) => t + x.sayi, 0), ms: ayrinti.reduce((t, x) => t + x.ms, 0), ayrinti, baslangic: s.baslangic };
}

export function sayacSifirla() {
  kok.__arvoOnizlemeSayac = { baslangic: Date.now(), kayitlar: new Map() };
}
