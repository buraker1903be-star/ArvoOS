/*
  Dönem karşılaştırması: devam eden yılda önceki yıl eşdeğer tarihe kadar;
  aylıkta önceki ay ve geçen yılın aynı ayı aynı gün sayısına kadar.
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import { aylikKarsilastirma, yillikKarsilastirma, degisim } from "../../lib/finans/donem-karsilastirma";

const kayitlar = [
  { tarih: "2025-12-05", tutar: 100 }, { tarih: "2025-12-20", tutar: 50 },
  { tarih: "2025-03-10", tutar: 30 }, { tarih: "2026-03-10", tutar: 40 },
  { tarih: "2026-12-03", tutar: 70 }, { tarih: "2026-11-07", tutar: 10 }, { tarih: "2026-11-20", tutar: 99 },
];

test("devam eden yıl: önceki yıl eşdeğer tarihe kadar", () => {
  const y = yillikKarsilastirma(kayitlar, 2026, "2026-12-08");
  assert.equal(y.oncekiBitis, "2025-12-08");
  assert.equal(y.oncekiToplam, 130); // 20.12.2025 dışarıda
  assert.equal(y.toplam, 219);
  assert.equal(y.aylar[11].onceki, 100);
  assert.equal(y.aylar[2].bu, 40); assert.equal(y.aylar[2].onceki, 30);
});

test("kapanmış yıl: tam yıl", () => {
  const y = yillikKarsilastirma(kayitlar, 2025, "2026-12-08");
  assert.equal(y.toplam, 180); assert.equal(y.devamEden, false);
});

test("aylık: devam eden ayda önceki ay ve geçen yıl aynı güne kadar", () => {
  const a = aylikKarsilastirma(kayitlar, 2026, 12, "2026-12-08");
  assert.equal(a.bu, 70); assert.equal(a.oncekiAy, 10); assert.equal(a.gecenYil, 100);
  assert.deepEqual(a.oncekiAyAraligi, ["2026-11-01", "2026-11-08"]);
  const b = aylikKarsilastirma(kayitlar, 2026, 11, "2026-12-08");
  assert.equal(b.bu, 109);
});

test("değişim: önceki 0 ise null", () => {
  assert.equal(degisim(10, 0), null);
  assert.equal(degisim(150, 100), 0.5);
});
