/*
  FİNANS · DESTEK · AYARLAR — ÖNCE/SONRA KARELERİ (29.11.2026).

  Beş ekran × üç boyut (1440×900, 390×667, 390×844) × iki tema.
  Aynı tohum: ARVOOS_ONIZLEME_UZUN_TUTAR=1 ARVOOS_ONIZLEME_FDA=1.

  Kareler EKRAN kadrajında, tam sayfa DEĞİL: ölçülen şey "açınca ne
  görünüyor"; tam sayfa karesi tam da gizlemek istediğimiz kaydırmayı
  görünmez yapar.

  ETIKET=once TABAN=http://localhost:3127 node scripts/fda-kareleri.mjs
  ETIKET=sonra TABAN=http://localhost:3126 node scripts/fda-kareleri.mjs
*/
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const ETIKET = process.env.ETIKET ?? "sonra";
const CIKTI = process.env.CIKTI ?? "docs/kanit/fda";

const EKRANLAR = [
  { ad: "tahsilat", yol: "/panel/platform/tahsilat" },
  { ad: "odemeler", yol: "/panel/platform/payments" },
  { ad: "sozlesmeler", yol: "/panel/platform/sozlesmeler" },
  { ad: "destek", yol: "/panel/platform/destek" },
  { ad: "ayarlar", yol: "/panel/platform/ayarlar?bolum=yetkiler" },
];
const BOYUTLAR = [[1440, 900], [390, 667], [390, 844]];

await mkdir(CIKTI, { recursive: true });
const t = await chromium.launch({ args: ["--no-sandbox"] });
let sayac = 0;
for (const [g, h] of BOYUTLAR) {
  const mob = g <= 860;
  for (const tema of ["light", "dark"]) {
    const c = await t.newContext({ viewport: { width: g, height: h }, hasTouch: mob, isMobile: mob, colorScheme: tema });
    const p = await c.newPage();
    for (const e of EKRANLAR) {
      await p.goto(TABAN + e.yol, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `${CIKTI}/${ETIKET}-${e.ad}-${g}x${h}-${tema}.png` });
      sayac++;
    }
    await c.close();
  }
}
await t.close();
console.log(`${ETIKET}: ${sayac} kare → ${CIKTI}`);
