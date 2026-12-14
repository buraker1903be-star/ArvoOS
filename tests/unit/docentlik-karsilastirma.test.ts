import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { karsilastir, uzmanHesabiniOku } from "../../lib/docentlik/karsilastirma.ts";
import type { OnPuan } from "../../lib/docentlik/puan.ts";

/*
  SİSTEM × UZMAN (14.12.2026): madde madde ve toplamda karşılaştırma;
  fark açıkken kabul kapanmaz (veritabanında docentlik_degerlendirmeyi_kapat aynı kural).
*/
const p = {
  toplam: 33, maddeler: [
    { kod: "m1", ad: "1. Uluslararası makale", sayilan: 15 },
    { kod: "m2", ad: "2. Ulusal makale", sayilan: 8.000001 },
    { kod: "m5", ad: "5. Atıf", sayilan: 10 },
  ],
} as unknown as OnPuan;

describe("sistem puanı × uzman hesabı", () => {
  test("uzman hesabı yoksa ya da madde boşsa kabul kapalı", () => {
    assert.equal(karsilastir(p, null).engel, "Uzman hesabı girilmedi.");
    const k = karsilastir(p, { maddeler: { m1: 15, m2: 8 }, gerekceler: {} });
    assert.match(k.engel!, /1 madde boş/);
    assert.equal(k.uzmanToplam, null);
    assert.equal(k.satirlar[2].durum, "girilmedi");
  });

  test("eşit puanlar (yuvarlama hoşgörüsüyle) farksız; toplam maddelerin toplamı", () => {
    const k = karsilastir(p, { maddeler: { m1: 15, m2: 8, m5: 10 }, gerekceler: {} });
    assert.deepEqual(k.satirlar.map((s) => s.durum), ["esit", "esit", "esit"]);
    assert.equal(k.uzmanToplam, 33);
    assert.equal(k.engel, null);
  });

  test("fark varken kabul kapalı; toplam farkı yazılır", () => {
    const acik = karsilastir(p, { maddeler: { m1: 7.5, m2: 8, m5: 10 }, gerekceler: {} });
    assert.equal(acik.satirlar[0].fark, -7.5);
    assert.equal(acik.satirlar[0].durum, "acik");
    assert.match(acik.engel!, /1 maddede sistem ve uzman puanı eşleşmiyor/);
    assert.equal(acik.toplamFark, 25.5 - 33);
  });

  /* 14.12.2026: eskiden ≥ 10 karakterlik gerekçe farkı kapatıp kabulü açıyordu. */
  test("gerekçe farkı kayda alır ama kabulü AÇMAZ; birebir eşitlik şart", () => {
    const gerekceli = karsilastir(p, { maddeler: { m1: 7.5, m2: 8, m5: 10 }, gerekceler: { m1: "Q1 değil Q3: belge ekte, uzun ve ayrıntılı gerekçe" } });
    assert.equal(gerekceli.satirlar[0].durum, "gerekceli");
    assert.equal(gerekceli.satirlar[0].gerekce, "Q1 değil Q3: belge ekte, uzun ve ayrıntılı gerekçe");
    assert.equal(gerekceli.acik, 1);
    assert.match(gerekceli.engel!, /gerekçe farkı kayda alır, kabulü açmaz/);
    const kucuk = karsilastir(p, { maddeler: { m1: 15.01, m2: 8, m5: 10 }, gerekceler: {} });
    assert.equal(kucuk.satirlar[0].durum, "acik");
    assert.notEqual(kucuk.engel, null);
  });

  test("maddeler eşitse toplam da eşit; 2 hane yuvarlamada birikim olmaz", () => {
    const esit = karsilastir(p, { maddeler: { m1: 15, m2: 8, m5: 10 }, gerekceler: { m2: "not" } });
    assert.equal(esit.toplamFark, 0);
    assert.equal(esit.engel, null);
  });

  test("form okuma: Türkçe ondalık virgül; boş, negatif ve metin reddedilir", () => {
    const alan: Record<string, string> = { madde_m1: "7,5", madde_m2: "8", madde_m5: "", gerekce_m1: "  Q3  " };
    const { hesap, hatalar } = uzmanHesabiniOku(["m1", "m2", "m5"], (ad) => alan[ad] ?? "");
    assert.deepEqual(hesap, { maddeler: { m1: 7.5, m2: 8 }, gerekceler: { m1: "Q3" } });
    assert.deepEqual(hatalar, ["m5"]);
    assert.deepEqual(uzmanHesabiniOku(["m1"], () => "-3").hatalar, ["m1"]);
    assert.deepEqual(uzmanHesabiniOku(["m1"], () => "on").hatalar, ["m1"]);
  });
});
