/*
  AÇILIR MENÜNÜN EKRANDAKİ YERİ (08.12.2026, ortak DurumSecici). Menü
  panelin köküne çiziliyor (position: fixed); düğmenin içinde bulunduğu
  kaydırılan kart gövdesi (overflow) onu artık kesemiyor. Eskiden liste
  düğmenin altında position: absolute açılıyordu ve iş detayının İş
  bilgileri kartı en alta kaydırılmışken kartın kenarında kırpılıyordu.

  Kural:
  - Dikey: düğmenin altı; altta sığmıyorsa ve üstte daha çok yer varsa
    üstü. Sığmayan menü o yöndeki alana kadar kısalır, kendi içinde kayar.
  - Yatay: menünün sol kenarı düğmenin sol kenarında; sağ ekran kenarını
    aşıyorsa sağ kenarı düğmenin sağ kenarına hizalanır (sağa yaslı
    seçiciler). Yine de taşıyorsa ekranın içine itilir.
  - Genişlik içerikten (seçenek metinleri kesilmez), en az düğme kadar,
    en çok ekran eksi iki kenar payı.
  Saf işlev: DOM'a dokunmaz, birim testli (tests/unit/menu-konumu.test.ts).
*/
export type Kutu = { top: number; bottom: number; left: number; right: number };

export function menuKonumu({ dugme, menu, ekran, aralik = 6, kenar = 8 }: {
  dugme: Kutu;
  /** Menünün doğal (kısıtsız) eni ve boyu. */
  menu: { genislik: number; yukseklik: number };
  ekran: { genislik: number; yukseklik: number };
  aralik?: number;
  kenar?: number;
}): { top: number; left: number; genislik: number; maxYukseklik: number; yukari: boolean; sagaYasli: boolean } {
  const enCok = Math.max(0, ekran.genislik - 2 * kenar);
  const genislik = Math.min(Math.max(menu.genislik, dugme.right - dugme.left), enCok);

  const altAlan = ekran.yukseklik - kenar - (dugme.bottom + aralik);
  const ustAlan = dugme.top - aralik - kenar;
  const yukari = menu.yukseklik > altAlan && ustAlan > altAlan;
  const maxYukseklik = Math.max(0, Math.min(menu.yukseklik, yukari ? ustAlan : altAlan));
  const top = yukari ? dugme.top - aralik - maxYukseklik : dugme.bottom + aralik;

  let left = dugme.left;
  let sagaYasli = false;
  if (left + genislik > ekran.genislik - kenar) {
    left = dugme.right - genislik;
    sagaYasli = true;
  }
  left = Math.max(kenar, Math.min(left, ekran.genislik - kenar - genislik));

  return { top: Math.round(top), left: Math.round(left), genislik: Math.round(genislik), maxYukseklik: Math.round(maxYukseklik), yukari, sagaYasli };
}
