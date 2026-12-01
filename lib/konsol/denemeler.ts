/*
  DENEME KAYITLARININ BİRLEŞTİRİLMESİ (30.11.2026).

  Deneme üç tabloda birden duruyor ve üçünün sütun adları farklı:
  çekirdek lisans (organization_licenses.license_status), ek ürün
  lisansı (organization_product_licenses.status) ve bireysel abone
  (product_subscribers.status). Ekran üçünü tek liste olarak gösteriyor;
  birleştirme ve sıralama kuralı BURADA, sayfada değil — saf modül
  olduğu için birim testiyle sabitlenebiliyor
  (tests/unit/konsol-denemeler.test.ts).

  Çekirdek lisansın ürünü yazılı değil: o lisans ArvoOS'un kendisi.
  "arvoos" burada veriliyor, sayfada değil; iki yerde yazılsaydı biri
  ötekinden sapardı.

  SIRALAMA EN YAKIN KAPANIŞ ÖNCE. Kapanış anı OLMAYAN kayıt en sonda:
  listenin başı "yarın ne kapanıyor" sorusunun yanıtı olmalı, damgası
  eksik bir kayıt onu yukarıdan işgal etmemeli.
*/

export type DenemeKaydi = {
  /** React anahtarı; kurum + ürün ya da abone kimliği. */
  anahtar: string;
  musteri: string;
  tur: "kurumsal" | "bireysel";
  /** Ürün kodu (lib/products). */
  urun: string;
  /** Kapanış anı; kayıtta yoksa null. */
  bitis: string | null;
  baglanti: string;
};

export type DenemeKaynagi = {
  cekirdek: { kurumId: string; bitis: string | null }[];
  urunler: { kurumId: string; urun: string; bitis: string | null; baslangic?: string | null }[];
  aboneler: { id: string; ad: string; urun: string; bitis: string | null; baslangic?: string | null }[];
  /** Kurum kimliği → ekranda yazılacak ad. Haritada OLMAYAN kurum atlanır. */
  kurumAdi: Map<string, string>;
};

/** Çekirdek lisansın ürünü: ArvoOS'un kendisi. */
export const CEKIRDEK_URUN = "arvoos";

export function denemeSatirlari(kaynak: DenemeKaynagi): DenemeKaydi[] {
  const satirlar: DenemeKaydi[] = [];
  /*
    HARİTADA OLMAYAN KURUM ATLANIYOR. Sayfa haritayı Arvo'nun kendi
    kurumlarını (kind = internal) çıkararak kuruyor; "Kurum" diye
    adsız bir satır yazmak, listeye kendi denemelerimizi geri sokmanın
    sessiz yolu olurdu.
  */
  for (const c of kaynak.cekirdek) {
    const ad = kaynak.kurumAdi.get(c.kurumId);
    if (!ad) continue;
    satirlar.push({
      anahtar: `cekirdek-${c.kurumId}`,
      musteri: ad,
      tur: "kurumsal",
      urun: CEKIRDEK_URUN,
      bitis: c.bitis,
      baglanti: `/panel/platform/musteriler/${c.kurumId}?pencere=lisanslar`,
    });
  }
  for (const l of kaynak.urunler) {
    const ad = kaynak.kurumAdi.get(l.kurumId);
    if (!ad) continue;
    satirlar.push({
      anahtar: `urun-${l.kurumId}-${l.urun}`,
      musteri: ad,
      tur: "kurumsal",
      urun: l.urun,
      bitis: l.bitis,
      baglanti: `/panel/platform/musteriler/${l.kurumId}?pencere=urunler`,
    });
  }
  for (const a of kaynak.aboneler) {
    satirlar.push({
      anahtar: `abone-${a.id}`,
      musteri: a.ad,
      tur: "bireysel",
      urun: a.urun,
      bitis: a.bitis,
      baglanti: "/panel/platform/subscribers",
    });
  }
  return satirlar.sort((a, b) => {
    if (a.bitis && b.bitis) return Date.parse(a.bitis) - Date.parse(b.bitis) || a.musteri.localeCompare(b.musteri, "tr");
    if (a.bitis) return -1;
    if (b.bitis) return 1;
    return a.musteri.localeCompare(b.musteri, "tr");
  });
}

/**
 * Kaydın deneme durumu.
 *
 * "damgasiz" ayrı bir durum: kapanış anı olmayan bir denemeyi "süren"
 * saymak, kendiliğinden hiç bitmeyecek bir erişimi normal göstermek
 * olurdu; "biten" saymak da olmayan bir kapanışı olmuş gibi yazardı.
 */
export function denemeDurumu(bitis: string | null, simdi: number): "suren" | "biten" | "damgasiz" {
  if (!bitis) return "damgasiz";
  const an = Date.parse(bitis);
  if (Number.isNaN(an)) return "damgasiz";
  return an >= simdi ? "suren" : "biten";
}
