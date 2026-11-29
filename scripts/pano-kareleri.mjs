/*
  ONAYLI TASARIM PANOSU — ÇALIŞAN EKRAN KARELERİ (29.11.2026).

  Panodaki dört görünüm, artı her iki ekranın öteki teması. Kareler
  panonun yanına konmak için: aynı kadraj, aynı boyutlar.

  Mobilde kayıt SEÇİLİ açılıyor (panoda mobil ödeme DETAYI var);
  Müşteriler'de mobil panoda liste var, o yüzden seçimsiz.
*/
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const CIKTI = process.env.CIKTI ?? "docs/kanit/pano";
const MUSTERI = "kurum:11111111-1111-4111-8111-111111111111";
/* İki bekleyen bildirim: biri beklenen tutarla UYUŞMUYOR (uyarılı),
   öteki tam tutarında (uyarısız). Karar ekranının iki hâli de
   kanıta giriyor — uyarılı hâl daha uzun ve düğmelere erişimi o
   belirliyor. */
const ODEME = "odeme:bbbb0000-0000-4000-8000-000000000001";
const ODEME_UYUMLU = "odeme:bbbb0000-0000-4000-8000-000000000002";

const GORUNUMLER = [
  { ad: "1-musteriler-masaustu-acik", yol: `/panel/platform/musteriler?secili=${MUSTERI}`, g: 1440, h: 900, tema: "light" },
  { ad: "2-musteriler-mobil-acik", yol: "/panel/platform/musteriler", g: 390, h: 844, tema: "light" },
  { ad: "3-odeme-masaustu-koyu", yol: `/panel/platform/payments?suzgec=bekleyen&secili=${ODEME}`, g: 1440, h: 900, tema: "dark" },
  { ad: "4-odeme-mobil-koyu", yol: `/panel/platform/payments?suzgec=bekleyen&secili=${ODEME}`, g: 390, h: 844, tema: "dark" },
  /* Öteki tema, aynı yerleşim. */
  { ad: "5-musteriler-masaustu-koyu", yol: `/panel/platform/musteriler?secili=${MUSTERI}`, g: 1440, h: 900, tema: "dark" },
  { ad: "6-musteriler-mobil-koyu", yol: "/panel/platform/musteriler", g: 390, h: 844, tema: "dark" },
  { ad: "7-odeme-masaustu-acik", yol: `/panel/platform/payments?suzgec=bekleyen&secili=${ODEME}`, g: 1440, h: 900, tema: "light" },
  { ad: "8-odeme-mobil-acik", yol: `/panel/platform/payments?suzgec=bekleyen&secili=${ODEME}`, g: 390, h: 844, tema: "light" },
  /* Karar ekranının iki örneği, iki telefon boyunda: 667 küçük
     telefon (düğmeler en geç orada görünüyor), 844 güncel boy. */
  { ad: "9-odeme-mobil-uyumlu-koyu", yol: `/panel/platform/payments?suzgec=bekleyen&secili=${ODEME_UYUMLU}`, g: 390, h: 844, tema: "dark" },
  { ad: "10-odeme-mobil-uyumlu-667-koyu", yol: `/panel/platform/payments?suzgec=bekleyen&secili=${ODEME_UYUMLU}`, g: 390, h: 667, tema: "dark" },
  { ad: "11-odeme-mobil-uyusmazlik-667-koyu", yol: `/panel/platform/payments?suzgec=bekleyen&secili=${ODEME}`, g: 390, h: 667, tema: "dark" },
  { ad: "12-odeme-mobil-uyumlu-acik", yol: `/panel/platform/payments?suzgec=bekleyen&secili=${ODEME_UYUMLU}`, g: 390, h: 844, tema: "light" },
];

await mkdir(CIKTI, { recursive: true });
const t = await chromium.launch({ args: ["--no-sandbox"] });
for (const v of GORUNUMLER) {
  const mob = v.g <= 860;
  const c = await t.newContext({ viewport: { width: v.g, height: v.h }, hasTouch: mob, isMobile: mob, colorScheme: v.tema });
  const p = await c.newPage();
  await p.goto(TABAN + v.yol, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.waitForTimeout(1600);
  /* Önizleme uyarı şeridi kareyi kirletiyor; kanıt için gizleniyor —
     ekranın kendisi değişmiyor, yalnızca simülasyon rozeti. */
  await p.evaluate(() => { const e = document.querySelector(".onizleme-serit, [class*='onizleme']"); if (e) e.style.display = "none"; });
  await p.waitForTimeout(200);
  await p.screenshot({ path: `${CIKTI}/${v.ad}.png` });
  await c.close();
}
await t.close();
console.log(`${GORUNUMLER.length} kare → ${CIKTI}`);
