/*
  TELEFONDA İLK MÜŞTERİ SATIRINA ULAŞMAK (29.11.2026).

  Sadeleştirmenin telefonda işe yarayıp yaramadığının tek cümlelik
  ölçüsü: listenin ilk satırını görmek için ne kadar kaydırmak
  gerekiyor. Üstte duran her kutu bu sayıyı büyütür.

  Ölçülen (390 px, scrollY = 0):
    ilkSatirUst   ilk satırın üst kenarı (viewport koordinatı)
    gerekenKaydirma  satır TAM görünür olana dek gereken kaydırma;
                     sabit alt çubuk (dock) hesaba katılıyor — altına
                     giren satır "görünür" sayılmaz
    gorunurAlan   üst çubuk ile dock arasında kalan kullanılabilir yükseklik

  Aynı veriyle iki sürümde koşulup karşılaştırılır.
  Kullanım: ETIKET=once|sonra node scripts/ilk-satir-kaydirma.mjs
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const ETIKET = process.env.ETIKET ?? "?";
const YOL = process.env.YOL ?? "/panel/platform/musteriler";

const t = await chromium.launch({ args: ["--no-sandbox"] });
const sonuc = [];
for (const tema of ["light", "dark"]) {
  const c = await t.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: tema });
  const p = await c.newPage();
  await p.goto(TABAN + YOL, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), tema);
  await p.waitForSelector(".kl-liste tbody tr", { timeout: 60000 });
  await p.waitForTimeout(1100);
  const o = await p.evaluate(() => {
    const satir = document.querySelector(".kl-liste tbody tr");
    const bar = document.querySelector(".os-bar");
    const dock = document.querySelector(".os-dock");
    const k = satir.getBoundingClientRect();
    const barAlt = bar ? bar.getBoundingClientRect().bottom : 0;
    const dockUst = dock ? dock.getBoundingClientRect().top : window.innerHeight;
    /* Satırın TAMAMI üst çubuk ile dock arasında görünmeli. */
    const gereken = Math.max(0, Math.round(k.bottom - dockUst));
    return {
      ilkSatirUst: Math.round(k.top),
      ilkSatirAlt: Math.round(k.bottom),
      satirBoyu: Math.round(k.height),
      barAlt: Math.round(barAlt),
      dockUst: Math.round(dockUst),
      gorunurAlan: Math.round(dockUst - barAlt),
      gerekenKaydirma: gereken,
      ilkBakistaTam: gereken === 0 && k.top >= barAlt,
    };
  });
  sonuc.push({ etiket: ETIKET, tema, ...o });
  console.log(`${ETIKET} · ${tema}: ilk satır ${o.ilkSatirUst}–${o.ilkSatirAlt}, görünür alan ${o.barAlt}–${o.dockUst} (${o.gorunurAlan}px), gereken kaydırma ${o.gerekenKaydirma}px, ilk bakışta tam: ${o.ilkBakistaTam}`);
  await c.close();
}
await t.close();
console.log(JSON.stringify(sonuc));
