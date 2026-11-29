/*
  390 px ÜÇ EKRAN ÖLÇÜMÜ — önizlemede ya da CANLIDA (29.11.2026).

    1. Müşteriler özeti — uzun TRY + USD tutarıyla "Beklenen aylık" ve
       "Grup içi değer" ÇAKIŞMAMALI. Ölçü göz kararı değil: iki kutunun
       dikdörtgenleri kesişiyor mu, yazı kendi kutusundan taşıyor mu,
       sayfa yatay kayıyor mu.
    2. Ürünler listesi — "Son 30 gün" seçicisi TAM görünmeli ve gerçek
       bir DOKUNUŞLA açılmalı. "Görünüyor" yetmez: üstünü örten bir
       katman varsa tıklama ona gider.

    3. Fiyat basamakları — taslak tutar kutusu ve "Kaydet" telefonda
       GÖRÜNÜR ve ölçülü olmalı; uzun tutar kesilmemeli.

  SALT OKUNUR. Betik hiçbir kutuya yazmaz, hiçbir formu göndermez,
  hiçbir düğmeye basmaz — tek istisna dönem seçicisinin açılması, ki
  o da yalnızca bir menüyü açıyor, veri değiştirmiyor. Canlıda gerçek
  fiyatların üstüne yazılmaması bu yüzden yapısal: yazacak bir kod
  yok.

  ÖNİZLEMEDE: uzun tutar için ARVOOS_ONIZLEME_UZUN_TUTAR=1.
  CANLIDA: oturum çerezi gerekiyor (konsol ekranları oturum arkasında).

    TABAN=https://yonetim.arvo-os.com ARVO_COOKIE="$(pbpaste)" \
      node scripts/mobil-iki-rota.mjs <cikti-dizini>

  Çerez DevTools → Network → bir panel isteğine sağ tık → Copy as cURL
  ile alınır; ham çerez dizesi de olur (--cerez-dosyasi ile dosyadan).

  Kullanım: node scripts/mobil-iki-rota.mjs <cikti-dizini>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");
const fs = req("fs"), path = req("path");

import { cerezAl } from "./canli-cerez.mjs";

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const cikti = process.argv.find((a) => !a.startsWith("--") && a !== process.argv[0] && a !== process.argv[1]);
const cerezDosyasi = (() => { const i = process.argv.indexOf("--cerez-dosyasi"); return i > 0 ? process.argv[i + 1] : null; })();
/* Yerel önizlemede çerez istenmiyor; canlıda (http olmayan taban) zorunlu. */
const canli = !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(TABAN);
const cerez = canli || cerezDosyasi || process.env.ARVO_COOKIE
  ? cerezAl({ cerezDosyasi, komut: `TABAN=${TABAN} node scripts/mobil-iki-rota.mjs <cikti-dizini>` })
  : null;
if (!cikti) { console.error("Kullanım: node scripts/mobil-iki-rota.mjs <cikti-dizini>"); process.exit(1); }
fs.mkdirSync(cikti, { recursive: true });

const sonuc = [];
const t = await chromium.launch({ args: ["--no-sandbox"] });
for (const tema of ["light", "dark"]) {
  const c = await t.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: tema });
  if (cerez) {
    /* Çerez başlık olarak veriliyor: tek tek ayrıştırıp alan adı/yol
       tahmin etmek, canlıda sessizce oturumsuz koşmanın yoluydu. */
    await c.setExtraHTTPHeaders({ cookie: cerez });
  }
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

  /* ── 3. Fiyat basamakları: kutu ve Kaydet ölçülür, YAZILMAZ ── */
  await p.goto(`${TABAN}/panel/platform/urunler/arvoos?bolum=fiyat`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), tema);
  await p.waitForTimeout(2000);
  const tablo = p.locator(".plt-fiyat-tablo").first();
  if (await tablo.count()) {
    await tablo.scrollIntoViewIfNeeded().catch(() => {});
    await p.waitForTimeout(400);
    await tablo.screenshot({ path: path.join(cikti, `fiyat-basamaklari-${tema}.png`) }).catch(() => {});
  }
  const fiyat = await p.evaluate(() => {
    const k = [...document.querySelectorAll("input[name='tutar']")];
    const s = [...document.querySelectorAll("button")].filter((b) => /^Kaydet$/.test((b.textContent || "").trim()));
    const kut = (e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; };
    return {
      kutuAdet: k.length, kaydetAdet: s.length,
      tutarKutusu: k.length ? kut(k[0]) : null,
      kaydet: s.length ? kut(s[0]) : null,
      /* Değerler OKUNUYOR, yazılmıyor: canlıda gerçek fiyatlar. */
      kesilen: k.filter((e) => e.scrollWidth > e.clientWidth + 1).length,
      enUzunDeger: k.map((e) => e.value).sort((a, b) => b.length - a.length)[0] ?? "",
      sayfaGen: document.documentElement.scrollWidth, pencere: window.innerWidth,
    };
  });
  sonuc.push({ rota: "Fiyat basamakları", tema, ...fiyat });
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
  } else if (s.rota === "Fiyat basamakları") {
    if (!s.kutuAdet) { kusurlar.push(`${s.tema}: fiyat basamaklarında taslak kutusu yok`); continue; }
    if (!s.kaydetAdet) kusurlar.push(`${s.tema}: "Kaydet" düğmesi yok`);
    if (!s.tutarKutusu?.w || !s.tutarKutusu?.h) kusurlar.push(`${s.tema}: taslak kutusu 0 boyutlu`);
    if (!s.kaydet?.w || !s.kaydet?.h) kusurlar.push(`${s.tema}: "Kaydet" 0 boyutlu`);
    if (s.kesilen) kusurlar.push(`${s.tema}: ${s.kesilen} tutar kutusunda değer kesiliyor`);
    if (s.sayfaGen > s.pencere) kusurlar.push(`${s.tema}: Fiyat basamakları yatay kayıyor`);
  } else {
    if (s.once.yok) { kusurlar.push(`${s.tema}: Ürünler'de dönem seçicisi yok`); continue; }
    if (!s.once.tamGorunur) kusurlar.push(`${s.tema}: seçici tam görünmüyor`);
    if (s.once.kesildi) kusurlar.push(`${s.tema}: seçici etiketi kesiliyor (${s.once.etiket})`);
    if (s.once.ustunuOrten) kusurlar.push(`${s.tema}: seçicinin üstünü örten: ${s.once.ustunuOrten}`);
    if (!s.acilabildi) kusurlar.push(`${s.tema}: seçici DOKUNUNCA AÇILMADI${s.hata ? " — " + s.hata : ""}`);
  }
}
for (const s of sonuc) console.log(JSON.stringify(s));
console.log(kusurlar.length ? `\n✗ ${kusurlar.length} kusur:\n  ` + kusurlar.join("\n  ") : `\n✓ üç ekran da temiz (${canli ? "CANLI" : "önizleme"}: ${TABAN})`);
process.exit(kusurlar.length ? 1 : 0);
