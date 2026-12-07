import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { DEGISTIRME_SURESI_MS, kalanSure } from "../../lib/mesaj-duzenleme";

describe("müşteri mesajı düzenleme penceresi", () => {
  const gonderim = "2026-12-07T10:00:00.000Z";
  const t0 = Date.parse(gonderim);

  test("gönderim anında tam 5:00", () => {
    assert.equal(kalanSure(gonderim, t0), "5:00");
  });
  test("saniyeler yukarı yuvarlanır, iki haneli yazılır", () => {
    assert.equal(kalanSure(gonderim, t0 + 52_300), "4:08");
    assert.equal(kalanSure(gonderim, t0 + 4 * 60_000 + 55_000), "0:05");
  });
  test("süre dolunca (ve sonrasında) null: menü çizilmez", () => {
    assert.equal(kalanSure(gonderim, t0 + DEGISTIRME_SURESI_MS), null);
    assert.equal(kalanSure(gonderim, t0 + DEGISTIRME_SURESI_MS + 1), null);
  });
  test("tarayıcı saati gerideyse 5:00'ı aşmaz", () => {
    assert.equal(kalanSure(gonderim, t0 - 1500), "5:00");
  });
  test("okunamayan damga null (NaN menüyü açık bırakmasın)", () => {
    assert.equal(kalanSure("bozuk", t0), null);
  });
  test("pencere veritabanıyla aynı: 5 dakika", () => {
    assert.equal(DEGISTIRME_SURESI_MS, 300_000);
  });
});
