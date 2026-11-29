import assert from "node:assert/strict";
import test from "node:test";
import { grupIciKapsami } from "@/lib/konsol/grup-ici";

/*
  Üç kurulum da gerçek: bazı kurulumlarda yalnızca Arvo'nun kendi
  kaydı var, bazılarında yalnızca grup markası, bazılarında ikisi.
*/

test("yalnızca grup markası: görünür, kapsam grup satırları", () => {
  const k = grupIciKapsami(["grup-1", "grup-2"], []);
  assert.equal(k.gorunur, true);
  assert.deepEqual(k.satirlar, ["grup-1", "grup-2"]);
});

test("YALNIZCA ARVO kaydı: yine görünür", () => {
  /*
    Gerileme koruması. Sekme ve bölüm eskiden yalnızca
    `grupSatirlar.length` ile çiziliyordu; üst şeritteki madde
    sadeleştirmede sağ panele taşınınca bu kurulumda toplam
    hesaplanıyor ama HİÇBİR YERDE görünmüyordu.
  */
  const k = grupIciKapsami([], ["arvo"]);
  assert.equal(k.gorunur, true);
  assert.deepEqual(k.satirlar, ["arvo"]);
});

test("ikisi birlikte: kapsam önce grup, sonra Arvo", () => {
  /* Sıra listeyi de belirliyor: grup markaları üstte, Arvo sonda. */
  const k = grupIciKapsami(["grup-1"], ["arvo"]);
  assert.equal(k.gorunur, true);
  assert.deepEqual(k.satirlar, ["grup-1", "arvo"]);
});

test("ikisi de yoksa gizli ve kapsam boş", () => {
  const k = grupIciKapsami([], []);
  assert.equal(k.gorunur, false);
  assert.deepEqual(k.satirlar, []);
});

test("görünürlük, toplamın kapsadığı kümenin boş olmamasıdır", () => {
  /*
    Asıl değişmez: kapsam ile görünürlük AYRI yazılamaz. Kapsam
    doluysa görünür, boşsa gizli — ikisi tek yerden türüyor.
  */
  for (const [g, a] of [[0, 0], [1, 0], [0, 1], [2, 3]] as const) {
    const k = grupIciKapsami(Array.from({ length: g }, (_, i) => `g${i}`), Array.from({ length: a }, (_, i) => `a${i}`));
    assert.equal(k.gorunur, k.satirlar.length > 0);
    assert.equal(k.satirlar.length, g + a);
  }
});
