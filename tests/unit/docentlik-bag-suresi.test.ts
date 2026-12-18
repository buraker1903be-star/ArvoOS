import { test } from "node:test";
import assert from "node:assert/strict";
import { gecerlilikSatiri, yonelmeEki } from "../../lib/docentlik/bag-suresi.ts";

test("yönelme eki yılın okunuşunun son kelimesine göre", () => {
  assert.deepEqual([2026, 2027, 2028, 2029, 2030, 2031, 2040, 2050, 2060, 2070, 2080, 2090, 2100, 2000, 2022, 2023].map(yonelmeEki),
    ["ya", "ye", "e", "a", "a", "e", "a", "ye", "a", "e", "e", "a", "e", "e", "ye", "e"]);
});

test("geçerlilik satırı Türkiye gününe göre (UTC 21:30 → ertesi gün)", () => {
  assert.equal(gecerlilikSatiri("2026-12-28T18:40:00Z"), "28 Aralık 2026’ya kadar geçerli");
  assert.equal(gecerlilikSatiri("2027-03-31T21:30:00Z"), "1 Nisan 2027’ye kadar geçerli");
});
