/*
  ÜÇ GÖSTERİM KARESİ (29.11.2026).

  Sadeleştirme sonrası korunması istenen üç etkileşimin ekranda
  göründüğünün kanıtı. Sayı ölçen betik ayrı (scripts/sadelestirme-kabulu.mjs);
  bu betik aynı adımları ÇİZİLİ hâliyle kaydediyor, çünkü "çalışıyor"
  cümlesinin karşılığı ekranda görünen şey.

  1 Etkin filtre çipini kaldırmak  — iki çipli hâl, sonra tek çipli hâl
                                     (adresten hangi süzgecin kalktığı da yazılıyor)
  2 Dönem menüsünü açmak           — Son 30 gün seçicisi açık
  3 Fiyat taslağı eylemleri        — tutar kutusu, Kaydet, Geri al, Koda dön

  Kullanım: node scripts/koruma-kareleri.mjs [--cikti <dizin>]
  Önizleme: ARVOOS_ONIZLEME_UZUN_TUTAR=1 npm run onizleme:db  (3126)
*/
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const argv = process.argv.slice(2);
const CIKTI = argv[argv.indexOf("--cikti") + 1] ?? "docs/kanit/koruma";
const SUZ = "?urun=arvolab&etkinlik=sessiz&filtre=1";

await mkdir(CIKTI, { recursive: true });
const t = await chromium.launch({ args: ["--no-sandbox"] });
const kayit = [];

/* Kareler YARIM ÖLÇEKTE: tam ölçekte set 5 MB'ı geçiyor ve PR'da
   açılmıyor; okunabilirlik için 390 px'te yarım yeterli. */
const cek = async (p, ad) => {
  const yol = `${CIKTI}/${ad}.png`;
  await p.screenshot({ path: yol, fullPage: true, scale: "css" });
  kayit.push(yol);
  return yol;
};

for (const tema of ["light", "dark"]) {
  const c = await t.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: tema });
  const p = await c.newPage();

  /* 1 — ÇİP KALDIRMA. İki süzgeç açıkken iki çip var; birine
     dokunmak YALNIZCA onu kaldırıyor, öteki adreste kalıyor. */
  await p.goto(`${TABAN}/panel/platform/musteriler${SUZ}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.waitForSelector(".kl-cip", { timeout: 60000 });
  await p.waitForTimeout(900);
  await cek(p, `1a-cip-iki-${tema}`);
  const once = new URL(p.url()).search;
  await p.locator(".kl-cip").first().click();
  await p.waitForLoadState("domcontentloaded");
  await p.waitForTimeout(900);
  const sonra = new URL(p.url()).search;
  await cek(p, `1b-cip-kaldirildi-${tema}`);
  console.log(`çip · ${tema}: ${once}  →  ${sonra}`);

  /* 2 — DÖNEM MENÜSÜ. Seçicinin tamamı görünür ve dokununca açılıyor. */
  await p.goto(`${TABAN}/panel/platform/urunler`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.waitForSelector("details.kds-donem summary", { timeout: 60000 });
  await p.waitForTimeout(900);
  await p.locator("details.kds-donem summary").first().click();
  await p.waitForTimeout(700);
  const menu = await p.evaluate(() => {
    const d = document.querySelector("details.kds-donem");
    const s = d.querySelector("summary").getBoundingClientRect();
    return { acik: d.open, seciciGen: Math.round(s.width), seciciBoy: Math.round(s.height), girdi: [...d.querySelectorAll("a")].map((a) => a.textContent.trim()) };
  });
  await cek(p, `2-donem-menu-${tema}`);
  console.log(`dönem · ${tema}: açık ${menu.acik}, seçici ${menu.seciciGen}×${menu.seciciBoy}, ${menu.girdi.length} girdi: ${menu.girdi.join(" / ")}`);

  /* 3 — FİYAT TASLAĞI EYLEMLERİ. Tutar kutusuna yazılmıyor; yalnızca
     erişilebilirliği kaydediliyor (canlı fiyatlara dokunulmaz kuralı). */
  await p.goto(`${TABAN}/panel/platform/fiyatlar?urun=arvolab`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.waitForSelector(".plt-fiyat-bas", { timeout: 60000 });
  await p.waitForTimeout(900);
  const f = await p.evaluate(() => {
    const g = (s) => [...document.querySelectorAll(s)].filter((e) => e.getBoundingClientRect().height > 0).length;
    return { kutu: g('.plt-fiyat-eylem input[type="text"], .plt-fiyat-eylem input[inputmode="decimal"]'),
      kaydet: g(".plt-fiyat-eylem button"), rozet: g('.plt-fiyat-rozet[data-tone="warning"]'),
      birim: [...document.querySelectorAll(".plt-fiyat-birim")].map((e) => e.textContent.trim()) };
  });
  await cek(p, `3-fiyat-taslak-${tema}`);
  console.log(`fiyat · ${tema}: kutu ${f.kutu}, düğme ${f.kaydet}, taslak rozeti ${f.rozet}, birimler ${[...new Set(f.birim)].join("/")}`);
  await c.close();
}
await t.close();
await writeFile(`${CIKTI}/README.md`, `# Korunan üç etkileşim · 390 px\n\n` + kayit.map((y) => `- \`${y.split("/").pop()}\``).join("\n") + "\n", "utf8");
console.log(`\n${kayit.length} kare → ${CIKTI}`);
