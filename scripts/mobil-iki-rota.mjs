/*
  390 px İKİ ROTA ÖLÇÜMÜ (29.11.2026).

    1. Müşteriler özeti — uzun TRY + USD tutarıyla "Beklenen aylık" ve
       "Grup içi değer" ÇAKIŞMAMALI. Ölçü göz kararı değil: iki kutunun
       dikdörtgenleri kesişiyor mu, yazı kendi kutusundan taşıyor mu,
       sayfa yatay kayıyor mu.
    2. Ürünler listesi — "Son 30 gün" seçicisi TAM görünmeli ve gerçek
       bir DOKUNUŞLA açılmalı. "Görünüyor" yetmez: üstünü örten bir
       katman varsa tıklama ona gider.

  Uzun tutar için: ARVOOS_ONIZLEME_UZUN_TUTAR=1 ile önizleme.
  Kullanım: node scripts/mobil-iki-rota.mjs <cikti-dizini>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");
const fs = req("fs"), path = req("path");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const cikti = process.argv[2];
if (!cikti) { console.error("Kullanım: node scripts/mobil-iki-rota.mjs <cikti-dizini>"); process.exit(1); }
fs.mkdirSync(cikti, { recursive: true });

const sonuc = [];
const t = await chromium.launch({ args: ["--no-sandbox"] });
for (const tema of ["light", "dark"]) {
  const c = await t.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: tema });
  const p = await c.newPage();

  /* ── 1. Müşteriler özeti ── */
  await p.goto(`${TABAN}/panel/platform/musteriler`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), tema);
  await p.waitForSelector(".kayit-serit", { timeout: 60000 });
  await p.waitForTimeout(900);
  const ozet = await p.evaluate(() => {
    const serit = document.querySelector(".kayit-serit");
    const kutular = [...serit.querySelectorAll("dl > div")].map((d) => {
      const k = d.getBoundingClientRect();
      const dd = d.querySelector("dd");
      return {
        ad: d.querySelector("dt")?.textContent?.trim() ?? "",
        deger: dd?.textContent?.trim() ?? "",
        x: Math.round(k.x), y: Math.round(k.y), w: Math.round(k.width), h: Math.round(k.height),
        /* Yazı kendi kutusundan taşıyor mu (nowrap + dar kutu). */
        tasti: dd ? dd.scrollWidth > dd.clientWidth + 1 : false,
        sagKenar: Math.round(k.right),
      };
    });
    /* Çakışma: iki dikdörtgen hem yatayda hem dikeyde kesişiyorsa. */
    const cakisanlar = [];
    for (let i = 0; i < kutular.length; i++) for (let j = i + 1; j < kutular.length; j++) {
      const a = kutular[i], b = kutular[j];
      const yatay = a.x < b.x + b.w && b.x < a.x + a.w;
      const dikey = a.y < b.y + b.h && b.y < a.y + a.h;
      if (yatay && dikey) cakisanlar.push(`${a.ad} × ${b.ad}`);
    }
    return {
      kutular, cakisanlar,
      seritGen: Math.round(serit.getBoundingClientRect().width),
      sayfaGen: document.documentElement.scrollWidth, pencere: window.innerWidth,
    };
  });
  await p.locator(".kayit-serit").first().screenshot({ path: path.join(cikti, `musteriler-ozet-${tema}.png`) });
  sonuc.push({ rota: "Müşteriler özeti", tema, ...ozet });

  /* ── 2. Ürünler listesi: dönem seçicisi ── */
  await p.goto(`${TABAN}/panel/platform/urunler`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), tema);
  await p.waitForTimeout(1400);
  const olcSecici = async () => p.evaluate(() => {
    const d = document.querySelector("details.kds-donem");
    if (!d) return { yok: true };
    const s = d.querySelector("summary");
    const k = s.getBoundingClientRect();
    const ust = document.elementFromPoint(k.x + k.width / 2, k.y + k.height / 2);
    return {
      etiket: s.textContent.trim(), w: Math.round(k.width), h: Math.round(k.height),
      tamGorunur: k.left >= 0 && k.right <= window.innerWidth && k.top >= 0 && k.bottom <= window.innerHeight,
      kesildi: s.scrollWidth > s.clientWidth + 1,
      ustunuOrten: ust && (ust === s || s.contains(ust) || ust.contains(s)) ? null : (ust ? (ust.className || ust.tagName).toString().slice(0, 40) : "yok"),
      acik: d.hasAttribute("open"),
    };
  });
  const once = await olcSecici();
  /* GERÇEK DOKUNUŞ: tap, click değil — dokunma hedefi sınanıyor. */
  let acilabildi = false, hata = null;
  try {
    await p.locator("details.kds-donem summary").first().tap({ timeout: 8000 });
    await p.waitForTimeout(500);
    acilabildi = await p.evaluate(() => {
      const d = document.querySelector("details.kds-donem");
      const liste = d?.querySelector(".os-menu-list");
      if (!d?.hasAttribute("open") || !liste) return false;
      const k = liste.getBoundingClientRect();
      /* Açıldı demek için listenin görünür bir kutusu ve girdisi olmalı. */
      return k.width > 2 && k.height > 2 && liste.querySelectorAll("a").length > 0;
    });
  } catch (h) { hata = h.message.split("\n")[0].slice(0, 80); }
  const sonra = await olcSecici();
  await p.screenshot({ path: path.join(cikti, `urunler-donem-${tema}.png`) });
  sonuc.push({ rota: "Ürünler · dönem seçicisi", tema, once, acilabildi, hata, sonra, sayfaGen: await p.evaluate(() => document.documentElement.scrollWidth) });
  await c.close();
}
await t.close();

fs.writeFileSync(path.join(cikti, "iki-rota.json"), JSON.stringify(sonuc, null, 2));
const kusurlar = [];
for (const s of sonuc) {
  if (s.rota.startsWith("Müşteriler")) {
    if (s.cakisanlar.length) kusurlar.push(`${s.tema}: özet kutuları çakışıyor — ${s.cakisanlar.join(", ")}`);
    for (const k of s.kutular) if (k.tasti) kusurlar.push(`${s.tema}: "${k.ad}" değeri kutusundan taşıyor (${k.deger})`);
    for (const k of s.kutular) if (k.sagKenar > s.pencere) kusurlar.push(`${s.tema}: "${k.ad}" ekranın dışına çıkıyor (sağ kenar ${k.sagKenar} > ${s.pencere})`);
    if (s.sayfaGen > s.pencere) kusurlar.push(`${s.tema}: Müşteriler yatay kayıyor (${s.sayfaGen} > ${s.pencere})`);
  } else {
    if (s.once.yok) { kusurlar.push(`${s.tema}: Ürünler'de dönem seçicisi yok`); continue; }
    if (!s.once.tamGorunur) kusurlar.push(`${s.tema}: seçici tam görünmüyor`);
    if (s.once.kesildi) kusurlar.push(`${s.tema}: seçici etiketi kesiliyor (${s.once.etiket})`);
    if (s.once.ustunuOrten) kusurlar.push(`${s.tema}: seçicinin üstünü örten: ${s.once.ustunuOrten}`);
    if (!s.acilabildi) kusurlar.push(`${s.tema}: seçici DOKUNUNCA AÇILMADI${s.hata ? " — " + s.hata : ""}`);
  }
}
for (const s of sonuc) console.log(JSON.stringify(s));
console.log(kusurlar.length ? `\n✗ ${kusurlar.length} kusur:\n  ` + kusurlar.join("\n  ") : "\n✓ iki rota da temiz");
process.exit(kusurlar.length ? 1 : 0);
