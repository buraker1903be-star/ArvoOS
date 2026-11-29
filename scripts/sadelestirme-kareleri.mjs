/*
  SADELEŞTİRME ÖNCE/SONRA KARELERİ (29.11.2026).

  Üç ekran, iki genişlik (1440 · 390), iki tema. Aynı veri: önizleme
  uzun tutar tohumuyla koşuyor ve adresler AÇIK FİLTRE taşıyor, fiyat
  tohumunda da bekleyen taslak var — sadeleştirme bu üç durumun
  hepsinde sınanmalı, boş ekranda her yerleşim iyi görünür.

  SALT OKUNUR: hiçbir form gönderilmiyor, hiçbir kutuya yazılmıyor.

  Önizleme:
    ARVOOS_ONIZLEME=1 ARVOOS_ONIZLEME_DB=1 ARVOOS_ONIZLEME_UZUN_TUTAR=1 \
      npx next dev -p 3126

  Kullanım: node scripts/sadelestirme-kareleri.mjs <cikti-dizini>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");
const fs = req("fs"), path = req("path");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const cikti = process.argv[2];
if (!cikti) { console.error("Kullanım: node scripts/sadelestirme-kareleri.mjs <cikti-dizini>"); process.exit(1); }
fs.mkdirSync(cikti, { recursive: true });

const EKRANLAR = [
  {
    kod: "musteriler",
    ad: "Müşteriler",
    /* AÇIK FİLTRE: kutu açık ve iki süzgeç seçili; etkin filtre
       çipleri de böyle görünüyor. */
    yol: "/panel/platform/musteriler?filtre=1&urun=arvolab&etkinlik=sessiz",
    hazir: ".kayit-serit",
  },
  { kod: "urunler", ad: "Ürünler", yol: "/panel/platform/urunler", hazir: ".url-bas, .urun-arac" },
  {
    kod: "fiyat", ad: "ArvoLab · Fiyat basamakları",
    yol: "/panel/platform/urunler/arvolab?bolum=fiyat", hazir: ".plt-fiyat-tablo",
    /* Değişen bölge TABLO; 1440'ta "Satış para birimi" kartı ekranı
       doldurduğu için tam sayfa karesinde tablo alta düşüyor ve
       karşılaştırma hiçbir şey göstermiyordu. */
    kirp: ".plt-fiyat-tablo",
  },
];
const OLCULER = [{ kod: "1440", g: 1440, y: 1000 }, { kod: "390", g: 390, y: 844 }];

const olcumler = [];
const t = await chromium.launch({ args: ["--no-sandbox"] });
for (const tema of ["light", "dark"]) {
  for (const o of OLCULER) {
    const dokunma = o.kod === "390";
    const c = await t.newContext({
      viewport: { width: o.g, height: o.y }, deviceScaleFactor: 2,
      hasTouch: dokunma, isMobile: dokunma, colorScheme: tema,
    });
    const p = await c.newPage();
    for (const e of EKRANLAR) {
      const dosya = `${e.kod}-${o.kod}-${tema}.png`;
      try {
        await p.goto(TABAN + e.yol, { waitUntil: "domcontentloaded", timeout: 120000 });
        await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), tema);
        await p.waitForSelector(e.hazir, { timeout: 60000 });
        await p.waitForTimeout(1100);
        if (e.kirp) {
          const hedef = p.locator(e.kirp).first();
          await hedef.scrollIntoViewIfNeeded().catch(() => {});
          await p.waitForTimeout(350);
          await hedef.screenshot({ path: path.join(cikti, dosya) });
        } else {
          await p.screenshot({ path: path.join(cikti, dosya), fullPage: o.kod === "390" });
        }
        /* Her karede ölçülebilir birkaç şey: yatay taşma ve ekranın
           kendi yükseklik ihtiyacı (sadeleşme burada görünür). */
        const ol = await p.evaluate(() => ({
          sayfaGen: document.documentElement.scrollWidth,
          pencere: window.innerWidth,
          belgeBoy: document.documentElement.scrollHeight,
        }));
        olcumler.push({ ekran: e.ad, olcu: o.kod, tema, dosya, ...ol });
        console.log("  ✓", dosya, `· ${ol.belgeBoy}px boy`);
      } catch (h) {
        console.log("  ✗", dosya, "—", h.message.split("\n")[0].slice(0, 70));
        olcumler.push({ ekran: e.ad, olcu: o.kod, tema, dosya: null, hata: h.message.split("\n")[0].slice(0, 90) });
      }
    }
    await c.close();
  }
}
await t.close();
fs.writeFileSync(path.join(cikti, "olcumler.json"), JSON.stringify(olcumler, null, 2));
const eksik = olcumler.filter((x) => !x.dosya);
const tasan = olcumler.filter((x) => x.dosya && x.sayfaGen > x.pencere);
console.log(`\n── ${olcumler.length - eksik.length} kare · ${eksik.length} alınamadı · ${tasan.length} yatay taşma ──`);
for (const x of tasan) console.log("  ⚠ yatay taşma:", x.dosya, `${x.sayfaGen} > ${x.pencere}`);
