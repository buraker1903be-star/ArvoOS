/*
  PANO ↔ ÇALIŞAN EKRAN — YAN YANA (29.11.2026).

  Solda onaylı tasarım panosunun ilgili bölmesi, sağda çalışan
  ekranın aynı kadrajdaki karesi. Pano 1536×1024'lük tek bir görsel;
  bölmeler CSS ile kırpılıyor (ayrı bir görüntü kütüphanesi yok).

  Kırpma kutuları panonun kendi ızgarasından ölçüldü; değişirse
  burada tek yerde güncellenir.
*/
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
const { chromium } = createRequire(import.meta.url)("playwright");

const PANO = process.env.PANO ?? "/tmp/claude-0/-workspace/df684442-90cd-5315-b2d7-90989624d8cf/images/14.webp";
const KARE = process.env.KARE ?? "docs/kanit/pano";
const CIKTI = process.env.CIKTI ?? "docs/kanit/pano-karsilastirma";

/* Panodaki dört bölmenin yeri (1536×1024 içinde). */
const BOLME = {
  "1-musteriler-masaustu-acik": { x: 28, y: 38, w: 1140, h: 458, ad: "1 · Masaüstü – Müşteriler (açık tema)" },
  "2-musteriler-mobil-acik": { x: 1196, y: 38, w: 320, h: 458, ad: "2 · Mobil – Müşteri listesi (açık tema)" },
  "3-odeme-masaustu-koyu": { x: 28, y: 548, w: 1140, h: 458, ad: "3 · Masaüstü – Ödeme onayları (koyu tema)" },
  "4-odeme-mobil-koyu": { x: 1196, y: 548, w: 320, h: 458, ad: "4 · Mobil – Ödeme detayı (koyu tema)" },
};

/*
  KARŞILAŞTIRMALAR: hangi pano bölmesi, hangi ekran karesiyle.

  Dört pano görünümü bire bir eşleşiyor. Ödeme detayının mobil
  bölmesi (4) ÜÇ kez kullanılıyor: panonun örnek kaydı kısa ve
  uyarısız, üründe karar ekranının iki hâli var ve ikisi de
  karşılaştırmaya giriyor — uyarısız bildirim (panonun örneğine
  karşılık gelen hâl) ve tutar uyuşmazlığı olan bildirim. Küçük
  telefonda (667) ikisi de ayrıca gösteriliyor: düğmelere erişim
  orada belirleniyor.
*/
const KARSILASTIRMALAR = [
  { cikti: "1-musteriler-masaustu-acik", bolme: "1-musteriler-masaustu-acik", kare: "1-musteriler-masaustu-acik", ek: "" },
  { cikti: "2-musteriler-mobil-acik", bolme: "2-musteriler-mobil-acik", kare: "2-musteriler-mobil-acik", ek: "" },
  { cikti: "3-odeme-masaustu-koyu", bolme: "3-odeme-masaustu-koyu", kare: "3-odeme-masaustu-koyu", ek: "" },
  { cikti: "4-odeme-mobil-koyu-uyusmazlik", bolme: "4-odeme-mobil-koyu", kare: "4-odeme-mobil-koyu",
    ek: " · tutar uyuşmazlığı · 390×844" },
  { cikti: "5-odeme-mobil-koyu-uyumlu", bolme: "4-odeme-mobil-koyu", kare: "9-odeme-mobil-uyumlu-koyu",
    ek: " · normal ödeme · 390×844" },
  { cikti: "6-odeme-mobil-koyu-uyumlu-667", bolme: "4-odeme-mobil-koyu", kare: "10-odeme-mobil-uyumlu-667-koyu",
    ek: " · normal ödeme · 390×667" },
  { cikti: "7-odeme-mobil-koyu-uyusmazlik-667", bolme: "4-odeme-mobil-koyu", kare: "11-odeme-mobil-uyusmazlik-667-koyu",
    ek: " · tutar uyuşmazlığı · 390×667" },
];

await mkdir(CIKTI, { recursive: true });
/*
  GÖRSELLER GÖMÜLÜ VERİ ADRESİ OLARAK. `setContent` ile açılan sayfanın
  kaynağı about:blank ve oradan `file://` okumak ENGELLİ: ilk sürümde
  iki kutu da bomboş çıktı, hata da vermedi. Base64 gömmek tek
  adımda çözüyor.
*/
const veriAdresi = async (yol, tur) => `data:${tur};base64,${(await readFile(yol)).toString("base64")}`;
const panoAdresi = await veriAdresi(PANO, "image/webp");
/* Her iki kutunun genişliği; masaüstü bölmeleri geniş, mobil dar. */
const t = await chromium.launch({ args: ["--no-sandbox"] });
for (const karsilastirma of KARSILASTIRMALAR) {
  const ad = karsilastirma.cikti;
  const b = BOLME[karsilastirma.bolme];
  const GENISLIK_KARSILASTIRMA = b.w > 600 ? 940 : 330;
  /*
    İKİSİ DE AYNI GENİŞLİKTE. İlk sürüm aynı YÜKSEKLİĞE getiriyordu ve
    karşılaştırma işe yaramıyordu: pano bölmesi 1140×458, ekran karesi
    1440×900 — eşit yükseklikte pano bir buçuk kat büyük çıkıyor,
    yan yana konan iki şeyin ölçeği tutmuyordu. Genişlik eşitlenince
    sütun hizaları, boşluklar ve düğme yerleri doğrudan
    karşılaştırılabiliyor.
  */
  const KUTU_GEN = GENISLIK_KARSILASTIRMA;
  const boy = Math.round(b.h * (KUTU_GEN / b.w));
  const ekranAdresi = await veriAdresi(`${KARE}/${karsilastirma.kare}.png`, "image/png");

  const html = `<!doctype html><meta charset="utf-8"><style>
    :root{color-scheme:light}
    body{margin:0;background:#f4f5f7;font:14px/1.4 ui-sans-serif,system-ui,sans-serif;color:#111}
    .sar{display:flex;gap:16px;padding:16px;align-items:flex-start}
    .kutu{background:#fff;border:1px solid #d7dae0;border-radius:10px;overflow:hidden}
    .bas{padding:8px 12px;font-weight:600;border-bottom:1px solid #e6e8ec;background:#fafbfc}
    .pano{width:${KUTU_GEN}px;height:${boy}px;
      background-image:url('${panoAdresi}');background-repeat:no-repeat;
      background-size:${Math.round(1536 * (KUTU_GEN / b.w))}px ${Math.round(1024 * (KUTU_GEN / b.w))}px;
      background-position:-${Math.round(b.x * (KUTU_GEN / b.w))}px -${Math.round(b.y * (KUTU_GEN / b.w))}px}
    .ekran img{display:block;width:${KUTU_GEN}px;height:auto}
  </style>
  <div class="sar">
    <div class="kutu"><div class="bas">ONAYLI PANO — ${b.ad}</div><div class="pano"></div></div>
    <div class="kutu ekran"><div class="bas">ÇALIŞAN EKRAN — gerçek veri${karsilastirma.ek}</div><img src="${ekranAdresi}"></div>
  </div>`;
  const c = await t.newContext({ viewport: { width: KUTU_GEN * 2 + 80, height: 1400 }, deviceScaleFactor: 1 });
  const p = await c.newPage();
  await p.setContent(html, { waitUntil: "load" });
  await p.waitForTimeout(500);
  const kutu = await p.locator(".sar").boundingBox();
  await p.screenshot({ path: `${CIKTI}/${ad}.png`, clip: { x: 0, y: 0, width: Math.ceil(kutu.width + 32), height: Math.ceil(kutu.height + 32) } });
  await c.close();
}
await t.close();
console.log(`${KARSILASTIRMALAR.length} karşılaştırma → ${CIKTI}`);
