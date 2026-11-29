import assert from "node:assert/strict";
import test from "node:test";
import { acilirKonum } from "@/lib/acilir-konum";

/* Kaynak ve gerekçe: lib/acilir-konum.ts (ArvoLab'dan taşındı). */

const ekran = { genislik: 1280, yukseklik: 800 };
const kutu = (top: number, left: number, w = 200, h = 40) => ({ top, left, bottom: top + h, right: left + w, width: w });

test("altta yer varsa düğmenin altına, sol kenarı hizalı açılır", () => {
  const k = acilirKonum(kutu(100, 300), { genislik: 230, yukseklik: 240 }, ekran);
  assert.deepEqual(k, { x: 300, y: 146, yukari: false });
});

test("altta yer yoksa ve üstte daha çoksa yukarı açılır", () => {
  /* Araç satırı sayfanın dibinde olabiliyor; liste ekranın dışına taşmamalı. */
  const k = acilirKonum(kutu(700, 300), { genislik: 230, yukseklik: 240 }, ekran);
  assert.equal(k.yukari, true);
  assert.equal(k.y, 454);
});

test("sağa taşıyorsa sağ kenar düğmeyle hizalanır", () => {
  const k = acilirKonum(kutu(100, 1150, 120), { genislik: 230, yukseklik: 200 }, ekran);
  assert.equal(k.x, 1270 - 230, "düğmenin sağ kenarı (1270) eksi pencere genişliği");
});

test("hiçbir durumda ekranın 8 px kenarının içine girmez", () => {
  const sol = acilirKonum(kutu(100, -40, 60), { genislik: 230, yukseklik: 200 }, ekran);
  assert.equal(sol.x, 8);
  /* Ekrandan uzun bir liste üstten de taşmıyor. */
  const uzun = acilirKonum(kutu(400, 300), { genislik: 230, yukseklik: 900 }, ekran);
  assert.equal(uzun.y, 8);
});
