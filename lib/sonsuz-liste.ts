/*
  KAYDIRDIKÇA YÜKLEME — yineleme süzgeci ve grup aralığı.

  Eskiden listeler sayfa numarasıyla geziliyordu (lib/liste-sayfalama);
  her sayfa ayrı bir sunucu çizimiydi ve aynı satırın iki kez görünmesi
  diye bir sorun yoktu. Kaydırdıkça yüklemede gruplar aynı ekranda alt
  alta birikiyor: iki yükleme arasında listeye kayıt eklenirse aralık
  (offset) bir kaydırılmış olur ve bir önceki grubun son satırı bir
  sonrakinin başında yeniden gelir. Görülen kimlikler tutulup ikinci
  kez geleni atlamak bu yüzden.

  Saf modül: birim testi tests/unit/sonsuz-liste.test.ts.
*/

/** Bir yüklemede gelen satır sayısı (ilk grup dahil). */
export const GRUP_BOYU = 50;

/**
 * Daha önce görülmemiş satırları döndürür ve görülenler kümesine ekler.
 * Aynı grubun içinde tekrar eden kimlik de bir kez alınır.
 */
export function yeniSatirlar<T>(gelen: readonly [string, T][], gorulen: Set<string>): [string, T][] {
  const yeni: [string, T][] = [];
  for (const satir of gelen) {
    if (gorulen.has(satir[0])) continue;
    gorulen.add(satir[0]);
    yeni.push(satir);
  }
  return yeni;
}

/**
 * Sorguya verilecek aralık: [başlangıç, bitiş] (PostgREST range).
 * Bozuk ya da eksi başlangıç sıfıra düşer: istemciden gelen bir sayı.
 */
export function grupAraligi(baslangic: number, boyut = GRUP_BOYU): [number, number] {
  const bas = Number.isFinite(baslangic) && baslangic > 0 ? Math.floor(baslangic) : 0;
  return [bas, bas + boyut - 1];
}

/**
 * Devamı var mı. Dolu gelen grup HER ZAMAN "devamı olabilir" sayılır;
 * toplam yalnızca eksik gelen bir grubun ardında kayıt kaldığını
 * söyleyebilir. Toplama tek başına güvenmek bir kez yanılttı: önizleme
 * veritabanında görünüm sorgusunun sayımı aralığa kırpılıyordu (Teklifler
 * ve Sözleşmeler 50'de "listenin sonu" dedi, 61 ve 58 kayıt vardı).
 * Bedeli en çok bir boş yükleme.
 */
export function devamVarMi(toplam: number | null | undefined, baslangic: number, gelen: number, boyut = GRUP_BOYU): boolean {
  if (gelen >= boyut) return true;
  return typeof toplam === "number" && baslangic + gelen < toplam;
}
