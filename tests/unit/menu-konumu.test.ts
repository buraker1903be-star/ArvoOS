// Ortak DurumSecici'nin açılır menü konumu (lib/arayuz/menu-konumu.ts).
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { menuKonumu } from "@/lib/arayuz/menu-konumu";

const ekran = { genislik: 1440, yukseklik: 900 };
const kutu = (left: number, top: number, w = 140, h = 32) => ({ left, top, right: left + w, bottom: top + h });

describe("açılır menü konumu", () => {
  test("yer varsa düğmenin altında, sol kenarı düğmeyle hizalı", () => {
    const k = menuKonumu({ dugme: kutu(400, 200), menu: { genislik: 200, yukseklik: 180 }, ekran });
    assert.deepEqual([k.top, k.left, k.yukari, k.sagaYasli, k.maxYukseklik], [238, 400, false, false, 180]);
  });
  test("sağ kenara yakın seçicide menünün sağ kenarı düğmenin sağ kenarına hizalanır", () => {
    const k = menuKonumu({ dugme: kutu(1255, 200), menu: { genislik: 220, yukseklik: 180 }, ekran });
    assert.equal(k.sagaYasli, true);
    assert.equal(k.left + k.genislik, 1255 + 140);
  });
  test("altta yer yoksa üstte açılır ve düğmeye yapışır", () => {
    const k = menuKonumu({ dugme: kutu(400, 820), menu: { genislik: 200, yukseklik: 180 }, ekran });
    assert.equal(k.yukari, true);
    assert.equal(k.top + k.maxYukseklik, 820 - 6);
  });
  test("iki yönde de sığmıyorsa geniş tarafta, o alana kısalarak açılır", () => {
    const k = menuKonumu({ dugme: kutu(10, 300, 140, 32), menu: { genislik: 200, yukseklik: 800 }, ekran: { genislik: 390, yukseklik: 844 } });
    assert.equal(k.yukari, false);
    assert.equal(k.maxYukseklik, 844 - 8 - (332 + 6));
    assert.ok(k.top + k.maxYukseklik <= 844 - 8);
  });
  test("menü en az düğme kadar geniş, en çok ekran eksi kenar payı; hiçbir zaman ekrandan taşmaz", () => {
    assert.equal(menuKonumu({ dugme: kutu(100, 100, 260), menu: { genislik: 120, yukseklik: 100 }, ekran }).genislik, 260);
    const dar = menuKonumu({ dugme: kutu(20, 100, 100), menu: { genislik: 600, yukseklik: 100 }, ekran: { genislik: 390, yukseklik: 844 } });
    assert.equal(dar.genislik, 390 - 16);
    assert.ok(dar.left >= 8 && dar.left + dar.genislik <= 390 - 8);
  });
});
