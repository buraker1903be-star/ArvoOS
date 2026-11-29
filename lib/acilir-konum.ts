/*
  AÇILIR PENCERENİN KONUMU (29.11.2026). Saf modül; testi
  tests/unit/acilir-konum.test.ts. Kullanan:
  app/panel/components/acilir-konum.ts (kanca) → konsol bağlam seçicisi.

  Kaynak: ArvoLab lib/acilir-konum.ts. Oradaki gerekçe aynen geçerli:
  seçici ilk sürümde düğmenin altına `position: absolute` ile açılıyordu
  ve kırpan bir ata (`overflow: hidden` kart, `overflow-y: auto` çekmece
  gövdesi) pencerenin alt yarısını yutuyordu. Konsolun araç satırı da
  böyle bir kartın içinde (`.talep-bilgi` kaydırma alanı): pencere artık
  tarayıcının ÜST KATMANINDA (popover) ve ekrana göre konumlanıyor.
*/

export interface Kutu {
  top: number;
  left: number;
  bottom: number;
  right: number;
  width: number;
}

export interface Konum {
  x: number;
  y: number;
  /** Düğmenin üstüne mi açıldı (aşağıda yer yoksa). */
  yukari: boolean;
}

/**
 * Pencere düğmenin altına, sol kenarı hizalı açılır. Altta yer yoksa ve
 * üstte daha çok yer varsa üste; sağa taşıyorsa sağ kenarı düğmeyle
 * hizalanır; hiçbir durumda ekranın `kenar` piksel içine girmez.
 */
export function acilirKonum(
  dugme: Kutu,
  pencere: { genislik: number; yukseklik: number },
  ekran: { genislik: number; yukseklik: number },
  bosluk = 6,
  kenar = 8,
): Konum {
  const altta = ekran.yukseklik - dugme.bottom - bosluk - kenar;
  const ustte = dugme.top - bosluk - kenar;
  const yukari = pencere.yukseklik > altta && ustte > altta;
  let y = yukari ? dugme.top - bosluk - pencere.yukseklik : dugme.bottom + bosluk;
  y = Math.max(kenar, Math.min(y, ekran.yukseklik - kenar - pencere.yukseklik));

  let x = dugme.left;
  if (x + pencere.genislik > ekran.genislik - kenar) x = dugme.right - pencere.genislik;
  x = Math.max(kenar, Math.min(x, ekran.genislik - kenar - pencere.genislik));
  return { x: Math.round(x), y: Math.round(y), yukari };
}
