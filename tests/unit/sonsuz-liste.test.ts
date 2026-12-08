import assert from "node:assert/strict";
import test from "node:test";
import { GRUP_BOYU, devamVarMi, grupAraligi, yeniSatirlar } from "@/lib/sonsuz-liste";

test("görülen kimlik atlanıyor, yenisi kümeye ekleniyor", () => {
  const gorulen = new Set(["a", "b"]);
  const sonuc = yeniSatirlar([["b", 1], ["c", 2], ["d", 3]], gorulen);
  assert.deepEqual(sonuc.map((s) => s[0]), ["c", "d"]);
  assert.deepEqual([...gorulen].sort(), ["a", "b", "c", "d"]);
});

test("aynı grupta tekrar eden kimlik bir kez alınıyor", () => {
  assert.equal(yeniSatirlar([["x", 1], ["x", 2]], new Set()).length, 1);
});

test("araya kayıt girip aralık kayınca önceki grubun son satırı yinelenmiyor", () => {
  const gorulen = new Set<string>();
  yeniSatirlar([["1", 0], ["2", 0], ["3", 0]], gorulen);
  assert.deepEqual(yeniSatirlar([["3", 0], ["4", 0]], gorulen).map((s) => s[0]), ["4"]);
});

test("grup aralığı başlangıçtan boy kadar; bozuk başlangıç sıfıra düşüyor", () => {
  assert.deepEqual(grupAraligi(0), [0, GRUP_BOYU - 1]);
  assert.deepEqual(grupAraligi(50, 10), [50, 59]);
  assert.deepEqual(grupAraligi(-5, 10), [0, 9]);
  assert.deepEqual(grupAraligi(Number.NaN, 10), [0, 9]);
  assert.deepEqual(grupAraligi(3.7, 10), [3, 12]);
});

test("devamı: dolu grup her zaman devam; eksik grupta toplam söylüyor", () => {
  assert.equal(devamVarMi(120, 50, 50), true);
  assert.equal(devamVarMi(null, 0, GRUP_BOYU), true);
  assert.equal(devamVarMi(undefined, 0, 12), false);
  assert.equal(devamVarMi(30, 0, 12), true);
  assert.equal(devamVarMi(12, 0, 12), false);
});

test("devamı: aralığa kırpılmış sayım (toplam = gelen = 50) listeyi erken bitirmiyor", () => {
  assert.equal(devamVarMi(50, 0, 50), true);
});
