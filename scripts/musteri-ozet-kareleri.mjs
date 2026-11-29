/*
  MÜŞTERİLER TELEFON ÖZETİ — KANIT KARELERİ (29.11.2026).

  Önce/sonra aynı adreste (iki süzgeç açık) ve aynı tohumla
  (ARVOOS_ONIZLEME_UZUN_TUTAR=1), iki telefon yüksekliğinde ve iki
  temada. Ayrıca "Kullanımda" bilgisinin taşındığı İstatistikler
  panelinin telefonda açılmış hâli.

  Kullanım:
    ETIKET=once  TABAN=http://localhost:3127 node scripts/musteri-ozet-kareleri.mjs
    ETIKET=sonra TABAN=http://localhost:3126 node scripts/musteri-ozet-kareleri.mjs
*/
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const ETIKET = process.env.ETIKET ?? "sonra";
const CIKTI = process.env.CIKTI ?? "docs/kanit/musteri-ozeti";
const SUZ = "?urun=arvolab&etkinlik=sessiz";

await mkdir(CIKTI, { recursive: true });
const t = await chromium.launch({ args: ["--no-sandbox"] });

for (const yukseklik of [667, 844]) {
  for (const tema of ["light", "dark"]) {
    const c = await t.newContext({ viewport: { width: 390, height: yukseklik }, hasTouch: true, isMobile: true, colorScheme: tema });
    const p = await c.newPage();
    await p.goto(TABAN + "/panel/platform/musteriler" + SUZ, { waitUntil: "domcontentloaded", timeout: 120000 });
    await p.waitForSelector(".kl-liste tbody tr", { timeout: 60000 });
    await p.waitForTimeout(1000);
    /* EKRAN KADRAJI (fullPage DEĞİL): ölçülen şey "ekranda ne
       görünüyor"; tam sayfa karesi tam da gizlemek istediğimiz
       kaydırmayı görünmez yapar. */
    await p.screenshot({ path: `${CIKTI}/${ETIKET}-${yukseklik}-${tema}.png` });
    await c.close();
  }
}

/* Panelin telefonda açılmış hâli yalnızca yeni sürümde var. */
if (ETIKET === "sonra") {
  for (const tema of ["light", "dark"]) {
    const c = await t.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: tema });
    const p = await c.newPage();
    await p.goto(`${TABAN}/panel/platform/musteriler${SUZ}&ozet=1`, { waitUntil: "domcontentloaded", timeout: 120000 });
    await p.waitForSelector(".kl-panel", { timeout: 60000 });
    await p.waitForTimeout(1000);
    await p.screenshot({ path: `${CIKTI}/sonra-panel-${tema}.png` });
    await c.close();
  }
}
await t.close();
console.log(`${ETIKET} kareleri → ${CIKTI}`);
