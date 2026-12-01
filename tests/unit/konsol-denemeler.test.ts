import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { CEKIRDEK_URUN, denemeDurumu, denemeSatirlari } from "../../lib/konsol/denemeler";

/*
  Deneme listesinin birleştirme ve sıralama kuralı. Üç kaynak (çekirdek
  lisans, ürün lisansı, bireysel abone) tek listede ve her biri farklı
  sütun adı taşıyor; ekran bunu kendi içinde yapsaydı test edilemezdi.
*/
const kurumAdi = new Map([["k1", "Alfa Üniversitesi"], ["k2", "Beta Kolej"]]);
const SIMDI = Date.parse("2026-11-30T12:00:00Z");

describe("konsol deneme listesi", () => {
  test("üç kaynak tek listede, ürün ve bağlantı kaynağına göre", () => {
    const satirlar = denemeSatirlari({
      cekirdek: [{ kurumId: "k1", bitis: "2026-12-05T06:00:00Z" }],
      urunler: [{ kurumId: "k2", urun: "arvolab", bitis: "2026-12-02T06:00:00Z" }],
      aboneler: [{ id: "a1", ad: "Deniz Yılmaz", urun: "arvolab", bitis: "2026-12-10T06:00:00Z" }],
      kurumAdi,
    });
    assert.deepEqual(satirlar.map((s) => [s.musteri, s.urun, s.tur]), [
      ["Beta Kolej", "arvolab", "kurumsal"],
      ["Alfa Üniversitesi", CEKIRDEK_URUN, "kurumsal"],
      ["Deniz Yılmaz", "arvolab", "bireysel"],
    ]);
    /* Çekirdek lisansın ürünü yazılı değil; ArvoOS'un kendisi. */
    assert.equal(satirlar[1].urun, "arvoos");
    assert.equal(satirlar[0].baglanti, "/panel/platform/musteriler/k2?pencere=urunler");
    assert.equal(satirlar[1].baglanti, "/panel/platform/musteriler/k1?pencere=lisanslar");
    assert.equal(satirlar[2].baglanti, "/panel/platform/subscribers");
  });

  test("en yakın kapanış önce; damgası olmayan kayıt en sonda", () => {
    const satirlar = denemeSatirlari({
      cekirdek: [{ kurumId: "k1", bitis: null }],
      urunler: [
        { kurumId: "k2", urun: "arvolab", bitis: "2026-12-09T06:00:00Z" },
        { kurumId: "k2", urun: "randevu", bitis: "2026-12-01T06:00:00Z" },
      ],
      aboneler: [],
      kurumAdi,
    });
    assert.deepEqual(satirlar.map((s) => s.urun), ["randevu", "arvolab", "arvoos"]);
    /* Damgası olmayan kayıt listenin BAŞINI işgal etmemeli: listenin
       başı "yarın ne kapanıyor" sorusunun yanıtı. */
    assert.equal(satirlar.at(-1)?.bitis, null);
  });

  test("haritada olmayan kurum atlanıyor (Arvo'nun kendi kurumları)", () => {
    const satirlar = denemeSatirlari({
      cekirdek: [{ kurumId: "ic", bitis: "2026-12-01T06:00:00Z" }],
      urunler: [{ kurumId: "ic", urun: "arvolab", bitis: "2026-12-01T06:00:00Z" }],
      aboneler: [],
      kurumAdi,
    });
    assert.deepEqual(satirlar, []);
  });

  test("durum: süren / biten / damgasız üçü ayrı", () => {
    assert.equal(denemeDurumu("2026-12-01T06:00:00Z", SIMDI), "suren");
    assert.equal(denemeDurumu("2026-11-29T06:00:00Z", SIMDI), "biten");
    /* Kapanış anı yok: ürün erişimi o damgaya bakıyor, yani deneme
       kendiliğinden hiç bitmiyor. "Süren" demek sorunu gizlerdi. */
    assert.equal(denemeDurumu(null, SIMDI), "damgasiz");
    /* Ayrıştırılamayan damga da veri eksiği: "süren" sayılmıyor. */
    assert.equal(denemeDurumu("yarın", SIMDI), "damgasiz");
  });
});
