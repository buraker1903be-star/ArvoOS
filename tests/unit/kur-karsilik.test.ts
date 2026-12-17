import { describe, test } from "node:test";
import assert from "node:assert/strict";
import type { TcmbBulteni } from "../../lib/finans/tcmb-kur.ts";
import { kategoriSecenekleri, kategoriToplamlari, kategoriyeUyar, karsilikToplami, kurNotu, satirKarsiligi } from "../../lib/finans/kur-karsilik.ts";

/* 17.12.2026: Finans → Giderler ve Raporlar'da her gider KENDİ gününün TCMB döviz
   alış kuruyla çevrilir, sonra toplanır. Liste, alt toplam, rapor ve Excel aynı işlevi kullanır. */
const b = (gun: string, usd: number, ek: Record<string, number> = {}): TcmbBulteni => ({ gun, kur: { USD: usd, ...ek } });
const CUMA = b("2026-12-11", 42.5, { EUR: 50 });
const PAZARTESI = b("2026-12-14", 43);
const BUGUN = "2026-12-17";
const SON = b("2026-12-16", 44);
// gunlerinBultenleri'nin eşlemesi: hafta sonu günü önceki cumaya bağlanır.
const ESLESME = { "2026-12-11": CUMA, "2026-12-13": CUMA, "2026-12-14": PAZARTESI, "2026-12-16": SON };

describe("satirKarsiligi", () => {
  test("TL gider kendi günü: TL aynen, USD = tutar / kur, kuruş yuvarlaması satırda", () => {
    const k = satirKarsiligi({ gun: "2026-12-14", birim: "TRY", tutar: 1_000_00 }, ESLESME, BUGUN, SON);
    assert.deepEqual(k, { durum: "gunluk", tl: 1_000_00, usd: Math.round(1_000_00 / 43), kurGunu: "2026-12-14", usdKuru: 43 });
  });
  test("USD gider: USD aynen, TL = tutar × kur", () => {
    const k = satirKarsiligi({ gun: "2026-12-14", birim: "USD", tutar: 250_00 }, ESLESME, BUGUN, SON);
    assert.equal(k.usd, 250_00);
    assert.equal(k.tl, 10_750_00);
  });
  test("hafta sonu: önceki yayımlanan bülten, kur tarihi yazılır", () => {
    const k = satirKarsiligi({ gun: "2026-12-13", birim: "USD", tutar: 100_00 }, ESLESME, BUGUN, SON);
    assert.equal(k.durum, "onceki");
    assert.equal(k.kurGunu, "2026-12-11");
    assert.equal(k.tl, 4_250_00);
    assert.match(kurNotu(k), /Kur 11\.12\.2026 · gider günü yayımlanmadı/);
  });
  test("ileri tarih: son yayımlanan kur, Tahmini karşılık", () => {
    const k = satirKarsiligi({ gun: "2027-01-31", birim: "USD", tutar: 10_00 }, ESLESME, BUGUN, SON);
    assert.equal(k.durum, "tahmini");
    assert.equal(k.kurGunu, "2026-12-16");
    assert.equal(k.tl, 440_00);
    assert.match(kurNotu(k), /^Tahmini karşılık · kur 16\.12\.2026$/);
  });
  test("kur bulunamadı: TRY'nin TL'si ve USD'nin USD'si yine yazılır, karşı taraf null", () => {
    const tl = satirKarsiligi({ gun: "2026-11-01", birim: "TRY", tutar: 500_00 }, ESLESME, BUGUN, SON);
    assert.deepEqual([tl.durum, tl.tl, tl.usd], ["yok", 500_00, null]);
    const usd = satirKarsiligi({ gun: "2026-11-01", birim: "USD", tutar: 5_00 }, ESLESME, BUGUN, SON);
    assert.deepEqual([usd.tl, usd.usd], [null, 5_00]);
    assert.equal(kurNotu(usd), "Kur bulunamadı");
    // İleri tarih ve hiç bülten yok: tahmin de yapılamaz.
    assert.equal(satirKarsiligi({ gun: "2027-02-01", birim: "USD", tutar: 1 }, {}, BUGUN, null).durum, "yok");
  });
  test("EUR: çapraz kurla, bültende olmayan birim kur bulunamadı", () => {
    const k = satirKarsiligi({ gun: "2026-12-11", birim: "eur", tutar: 100_00 }, ESLESME, BUGUN, SON);
    assert.equal(k.tl, 5_000_00);
    assert.equal(k.usd, Math.round(5_000_00 / 42.5));
    const gbp = satirKarsiligi({ gun: "2026-12-11", birim: "GBP", tutar: 100_00 }, ESLESME, BUGUN, SON);
    assert.deepEqual([gbp.durum, gbp.tl, gbp.usd], ["yok", null, null]);
  });
  test("yeni bülten geçmişi değiştirmez: eski gider kendi gününün kuruyla kalır", () => {
    const once = satirKarsiligi({ gun: "2026-12-14", birim: "USD", tutar: 100_00 }, ESLESME, BUGUN, SON);
    const sonra = satirKarsiligi({ gun: "2026-12-14", birim: "USD", tutar: 100_00 }, { ...ESLESME, "2026-12-18": b("2026-12-18", 50) }, "2026-12-18", b("2026-12-18", 50));
    assert.deepEqual(sonra, once);
  });
});

describe("toplamlar", () => {
  const satirlar = [
    { kategori: "Kira", birim: "TRY", tutar: 1_000_00, gun: "2026-12-14" },
    { kategori: "Yazılım", birim: "USD", tutar: 20_00, gun: "2026-12-13" },
    { kategori: "Yazılım", birim: "USD", tutar: 30_00, gun: "2026-11-01" },
    { kategori: null, birim: "TRY", tutar: 1, gun: "2027-03-01" },
  ].map((s) => ({ ...s, karsilik: satirKarsiligi(s, ESLESME, BUGUN, SON) }));

  test("önce satır çevrilir, sonra toplanır; çevrilemeyen sayılır", () => {
    const t = karsilikToplami(satirlar.map((s) => s.karsilik));
    const elle = satirlar.reduce((a, s) => a + (s.karsilik.tl ?? 0), 0);
    assert.equal(t.tl, elle);
    assert.equal(t.tlEksik, 1);
    assert.equal(t.usdEksik, 0);
    assert.equal(t.usd, satirlar.reduce((a, s) => a + (s.karsilik.usd ?? 0), 0));
    assert.equal(t.tahmini, 1);
  });
  test("kategori toplamları iki para biriminde, orijinal tutarlar birim başına", () => {
    const k = kategoriToplamlari(satirlar);
    assert.deepEqual(k.map((x) => x.kategori), ["Kira", "Yazılım", "Kategorisiz"]);
    const yaz = k.find((x) => x.kategori === "Yazılım")!;
    assert.deepEqual(yaz.orijinal, [{ birim: "USD", tutar: 50_00 }]);
    assert.equal(yaz.usd, 50_00);
    assert.equal(yaz.tl, 850_00);
    assert.equal(yaz.tlEksik, 1);
  });
  test("kategori süzgeci: boş kategori 'Kategorisiz' adıyla seçilir", () => {
    assert.deepEqual(kategoriSecenekleri(["Yazılım", "Kira", null, " ", "Kira"]), ["Kategorisiz", "Kira", "Yazılım"]);
    assert.equal(kategoriyeUyar(null, "Kategorisiz"), true);
    assert.equal(kategoriyeUyar("Kira", "Yazılım"), false);
    assert.equal(kategoriyeUyar("Kira", ""), true);
  });
});
