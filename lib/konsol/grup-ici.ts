/*
  GRUP İÇİ DEĞERİN KAPSAMI VE GÖRÜNÜRLÜĞÜ (29.11.2026).

  "Grup içi değer", ArvoOS'un kendi grup markalarına ve Arvo'nun kendi
  kaydına sağladığı değeri liste fiyatıyla toplar; müşteri gelirine
  girmez. Toplam İKİ kayıt türünü birden kapsıyor (grup + arvo).

  NEDEN AYRI BİR MODÜL: kapsam ile görünürlük koşulu AYRI yerlerde
  yazılıydı ve ayrıştı. Üst şeritteki madde
  `grupSatirlar.length || arvoSatirlar.length` ile çiziliyordu; sağ
  paneldeki sekme ve bölüm ise yalnızca `grupSatirlar.length` ile.
  Şerit maddesi sadeleştirmede sağ panele taşınınca açık kaldı:
  YALNIZCA ARVO kaydı olan bir kurulumda toplam hesaplanıyor ama
  hiçbir yerde gösterilmiyordu. İkisi artık tek yerden türüyor;
  görünürlük, toplamın kapsadığı satır kümesinin boş olmamasıdır.
*/

export interface GrupIciKapsami<T> {
  /** Toplamın kapsadığı satırlar: önce grup markaları, sonra Arvo. */
  satirlar: T[];
  /** Sekme ve bölüm yalnızca kapsam doluyken çizilir. */
  gorunur: boolean;
}

export function grupIciKapsami<T>(grupSatirlari: readonly T[], arvoSatirlari: readonly T[]): GrupIciKapsami<T> {
  const satirlar = [...grupSatirlari, ...arvoSatirlari];
  return { satirlar, gorunur: satirlar.length > 0 };
}
