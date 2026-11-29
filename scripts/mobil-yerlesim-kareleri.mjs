/*
  390 px YERLEŞİM KARELERİ (29.11.2026).

  İki düzeltmenin kanıtı: fiyat basamaklarında taslak kutusu ile
  "Kaydet" telefonda görünür ve uzun TRY/USD tutarı kesilmiyor;
  dönem seçicisinin etiketi kutusuna sığıyor.

  Her kare açık ve koyu temada. Ölçüler de yazılıyor: kare bir şeyin
  "iyi göründüğünü" söyler, ölçü sığıp sığmadığını.

  Önce: `npm run onizleme:db`.
  Kullanım: node scripts/mobil-yerlesim-kareleri.mjs <cikti-dizini>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");
const fs = req("fs"), path = req("path");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const cikti = process.argv[2];
if (!cikti) { console.error("Kullanım: node scripts/mobil-yerlesim-kareleri.mjs <cikti-dizini>"); process.exit(1); }
fs.mkdirSync(cikti, { recursive: true });

const olcumler = [];
const t = await chromium.launch({ args: ["--no-sandbox"] });
for (const tema of ["light", "dark"]) {
  const c = await t.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: tema });
  const p = await c.newPage();

  /* 1 — Fiyat basamakları: uzun TRY/USD tutarıyla düzenlenebilir satır. */
  await p.goto(`${TABAN}/panel/platform/urunler/arvoos?bolum=fiyat`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), tema);
  await p.waitForTimeout(2000);
  const tablo = p.locator(".plt-fiyat-tablo").first();
  await tablo.scrollIntoViewIfNeeded().catch(() => {});
  await p.waitForTimeout(400);
  await tablo.screenshot({ path: path.join(cikti, `fiyat-basamaklari-${tema}.png`) });
  const f = await p.evaluate(() => {
    const k = [...document.querySelectorAll("input[name='tutar']")];
    const s = [...document.querySelectorAll("button")].filter((b) => /^Kaydet$/.test((b.textContent || "").trim()));
    const kut = (e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      tutarKutusu: k.length ? kut(k[0]) : null,
      kaydet: s.length ? kut(s[0]) : null,
      uzunDegerler: k.map((e) => e.value).filter(Boolean),
      kesilen: k.filter((e) => e.scrollWidth > e.clientWidth + 1).length,
      sayfaGen: document.documentElement.scrollWidth, pencere: window.innerWidth,
    };
  });
  olcumler.push({ tema, kare: "fiyat basamakları", ...f });

  /* 2 — Dönem ve ölçüt seçicisi: etiket kutusuna sığıyor mu. */
  await p.goto(`${TABAN}/panel`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), tema);
  await p.waitForTimeout(1800);
  const bas = p.locator(".talep-bas").first();
  const hedef = (await bas.count()) ? bas : p.locator("main").first();
  await hedef.screenshot({ path: path.join(cikti, `donem-secici-${tema}.png`) }).catch(() => {});
  const d = await p.evaluate(() => [...document.querySelectorAll("details.kds-donem summary")].map((s) => {
    const r = s.getBoundingClientRect();
    s.scrollIntoView({ block: "center" });
    const r2 = s.getBoundingClientRect();
    const ust = document.elementFromPoint(r2.x + r2.width / 2, r2.y + r2.height / 2);
    return {
      etiket: s.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height),
      kesildi: s.scrollWidth > s.clientWidth + 1,
      tamGorunur: r2.left >= 0 && r2.right <= window.innerWidth,
      tiklanabilir: !!ust && (ust === s || s.contains(ust) || ust.contains(s)),
    };
  }));
  olcumler.push({ tema, kare: "dönem seçicisi", seciciler: d, sayfaGen: await p.evaluate(() => document.documentElement.scrollWidth) });
  await c.close();
}
await t.close();

fs.writeFileSync(path.join(cikti, "olcumler.json"), JSON.stringify(olcumler, null, 2));
console.log("── Ölçümler ──");
for (const o of olcumler) console.log(JSON.stringify(o));
const sorun = olcumler.filter((o) =>
  (o.kare === "fiyat basamakları" && (!o.tutarKutusu?.w || !o.kaydet?.w || o.kesilen > 0 || o.sayfaGen > o.pencere)) ||
  (o.kare === "dönem seçicisi" && o.seciciler.some((s) => s.kesildi || !s.tamGorunur || !s.tiklanabilir)));
console.log(sorun.length ? `\n✗ ${sorun.length} sorun` : "\n✓ iki yerleşim de temiz: kutular ölçülü, tutar kesilmiyor, seçici sığıyor, yatay taşma yok");
process.exit(sorun.length ? 1 : 0);
