/*
  GRUP İÇİ SEKMESİNİN ÜÇ KURULUMU (29.11.2026).

  Sekme ve bölüm eskiden yalnızca `grupSatirlar.length` ile
  çiziliyordu; üst şeritteki madde ise `grup || arvo` ile. Madde
  sadeleştirmede sağ panele taşınınca YALNIZCA ARVO kaydı olan bir
  kurulumda toplam hesaplanıyor ama hiçbir yerde görünmüyordu.

  Bu betik üç kurulumu da gerçek ekranda sınıyor:
    arvo  → yalnızca Arvo kaydı
    yok   → ikisi de yok (sekme gizli)
    grup  → yalnızca grup markası
    ikisi → ikisi birlikte
  Saf kural ve aynı dört hâl: tests/unit/grup-ici.test.ts.

  Ölçülen: sekme var mı, bölüm çiziliyor mu, listedeki kayıt sayısı
  toplamın kapsadığı küme ile aynı mı, toplam TRY ve USD'yi AYRI mı
  yazıyor.

  Her kurulum kendi önizleme sunucusunu ister:
    ARVOOS_ONIZLEME=1 ARVOOS_ONIZLEME_DB=1 \
      ARVOOS_ONIZLEME_GRUP_KURULUMU=<kurulum> npx next dev -p 3126

  Kullanım: KURULUM=<arvo|grup|ikisi> node scripts/grup-ici-kabulu.mjs
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const KURULUM = process.env.KURULUM ?? "arvo";
/* "yok" kurulumunda sekme GİZLİ olmalı; ötekilerde görünür. */
const BEKLENEN_GORUNUR = KURULUM !== "yok";

const t = await chromium.launch({ args: ["--no-sandbox"] });
const c = await t.newContext({ viewport: { width: 1440, height: 1000 } });
const p = await c.newPage();
await p.goto(`${TABAN}/panel/platform/musteriler`, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForSelector(".kayit-serit", { timeout: 60000 });
await p.waitForTimeout(1200);

const sonuc = await p.evaluate(() => {
  const sekmeler = [...document.querySelectorAll('[role="tab"], .talep-akis-sekme, .ek-sag [role="tab"]')]
    .map((e) => (e.textContent || "").trim()).filter(Boolean);
  const metin = (document.body.innerText || "");
  return { sekmeler, grupSekmesiVar: sekmeler.some((x) => /Grup içi/.test(x)), metin };
});

let bolum = null;
if (sonuc.grupSekmesiVar) {
  /* Sekmeye geç ve bölümü ölç. */
  const sekme = p.locator('[role="tab"]', { hasText: "Grup içi" }).first();
  if (await sekme.count()) { await sekme.click(); await p.waitForTimeout(500); }
  bolum = await p.evaluate(() => {
    const s = document.querySelector('[aria-label="Grup içi değer"]');
    if (!s) return { var: false };
    const toplam = s.querySelector(".mu-toplam")?.textContent?.trim() ?? "";
    return {
      var: true,
      kayitSayisi: s.querySelectorAll(".pu-liste > li").length,
      kayitlar: [...s.querySelectorAll(".pu-liste > li b")].map((b) => b.textContent.trim()),
      toplam,
      /* TRY ve USD AYRI yazılmalı: tek sayıya toplanmamalı. */
      tryVar: /₺/.test(toplam),
      usdVar: /USD/.test(toplam),
    };
  });
}

const kusurlar = [];
if (sonuc.grupSekmesiVar !== BEKLENEN_GORUNUR) kusurlar.push(`sekme görünürlüğü yanlış: ${sonuc.grupSekmesiVar}`);
if (sonuc.grupSekmesiVar && !bolum?.var) kusurlar.push("sekme var ama bölüm çizilmedi");
if (bolum?.var && !bolum.kayitSayisi) kusurlar.push("bölümde kayıt yok (toplamın kapsadığı küme boş görünüyor)");
if (bolum?.var && !bolum.toplam) kusurlar.push("toplam yazılmamış");
/* TRY ve USD AYRI: tek bir sayıya toplanmış olmamalı. */
if (bolum?.var && !(bolum.tryVar && bolum.usdVar)) kusurlar.push(`toplam iki birimi ayrı göstermiyor: "${bolum.toplam}"`);
/* Üst şeritte artık bu madde OLMAMALI: sağ panele taşındı. */
if (/Grup içi değer\s*\n?/.test(sonuc.metin.split("Tümü")[0] ?? "")) {
  const serit = sonuc.metin.slice(0, sonuc.metin.indexOf("Tümü"));
  if (/Grup içi değer/.test(serit)) kusurlar.push("üst şeritte hâlâ 'Grup içi değer' var");
}

console.log(JSON.stringify({ kurulum: KURULUM, sekmeler: sonuc.sekmeler, bolum }, null, 1));
console.log(kusurlar.length
  ? `\n✗ ${KURULUM}: ${kusurlar.join(" · ")}`
  : BEKLENEN_GORUNUR
    ? `\n✓ ${KURULUM}: sekme görünür, bölüm çizildi, ${bolum.kayitSayisi} kayıt, toplam "${bolum.toplam}"`
    : `\n✓ ${KURULUM}: iki tür kayıt da yok, sekme GİZLİ`);
await c.close(); await t.close();
process.exit(kusurlar.length ? 1 : 0);
