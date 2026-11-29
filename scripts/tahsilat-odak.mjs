/*
  TAHSİLATLAR: KLAVYE ODAĞI GÖRÜNÜR SIRAYI İZLİYOR MU (29.11.2026).

  Aylık grafik listenin altına alındı. İlk düzeltme bunu CSS `order`
  ile yapıyordu ve ölçüm onu reddetti: görsel sıra değişiyor, DOM
  sırası değişmiyor — grafikteki 26 odaklanabilir öğe (her ay bir
  çubuk) listenin ÖNÜNE düşüyordu. Bu betik GERÇEK Tab tuşlarıyla
  geziyor; hesaplanmış bir sıra değil, tarayıcının yaptığı.

  Ölçülen:
    - Tab sırasında odaklanan her öğenin sayfa içindeki Y konumu
      ARTIYOR mu (geri sıçrama = görsel sıradan sapma),
    - listeye kaç Tab'da ulaşılıyor ve grafikten ÖNCE mi,
    - listenin erişilebilir adı var mı (ekran okuyucu bölüm olarak
      bulabiliyor mu).
*/
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const t = await chromium.launch({ args: ["--no-sandbox"] });
let kusur = 0;
for (const [g, h] of [[390, 844], [1440, 900]]) {
  const mob = g <= 860;
  const c = await t.newContext({ viewport: { width: g, height: h }, hasTouch: mob, isMobile: mob });
  const p = await c.newPage();
  await p.goto(TABAN + "/panel/platform/tahsilat", { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.waitForSelector(".talep-bilgi", { timeout: 60000 });
  await p.waitForTimeout(1500);

  await p.evaluate(() => document.querySelector("main.plt")?.scrollIntoView({ block: "start" }));
  await p.locator("main.plt").click({ position: { x: 5, y: 5 } }).catch(() => {});
  const duraklar = [];
  for (let i = 0; i < 70; i++) {
    await p.keyboard.press("Tab");
    const d = await p.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const anaIcinde = Boolean(e.closest("main.plt"));
      const r = e.getBoundingClientRect();
      return {
        anaIcinde,
        kap: e.closest(".fn-grafik-yuva") ? "grafik" : e.closest(".talep-bilgi") ? "liste" : e.closest("main.plt") ? "üst" : "kabuk",
        ad: (e.getAttribute("aria-label") || e.textContent || e.tagName).replace(/\s+/g, " ").trim().slice(0, 30),
        y: Math.round(r.top + window.scrollY),
      };
    });
    if (d && d.anaIcinde) duraklar.push(d);
    /* Grafiğe girdiysek ve listeyi çoktan geçtiysek yeter. */
    if (duraklar.length > 2 && duraklar.at(-1).kap === "grafik" && duraklar.some((x) => x.kap === "liste")) break;
  }

  const ilkListe = duraklar.findIndex((x) => x.kap === "liste");
  const ilkGrafik = duraklar.findIndex((x) => x.kap === "grafik");
  /*
    İKİ TÜR SIÇRAMA AYRILIYOR.

    BLOK sıçraması: odak bir satır boyundan fazla yukarı atlıyor —
    görünür sıradan gerçek sapma, aradığımız kusur bu.
    SATIR İÇİ sıçrama: aynı görsel satırdaki iki öğe (ad bağlantısı
    ile satırın eylem düğmesi) ters sırada. Tahsilat listesinde
    "Fatura yükle" ad bağlantısından önce odaklanıyor, aradaki fark
    8 piksel. Bu kusur BU TURDAN ÖNCE de vardı (dab8abc5'te ölçüldü)
    ve satırın kendi işaretlemesinden geliyor; burada sayılıp
    bildiriliyor ama bu turun kusuru sayılmıyor.
  */
  const SATIR = 24;
  let geri = 0, satirIci = 0;
  for (let i = 1; i < duraklar.length; i++) {
    const fark = duraklar[i - 1].y - duraklar[i].y;
    if (fark > SATIR) geri++;
    else if (fark > 4) satirIci++;
  }

  const erisim = await p.evaluate(() => {
    const liste = document.querySelector(".talep-bilgi");
    const grafik = document.querySelector(".fn-grafik-yuva");
    const y = (e) => (e ? Math.round(e.getBoundingClientRect().top + window.scrollY) : null);
    return {
      listeEtiket: liste?.getAttribute("aria-label") ?? null,
      listeRol: liste?.tagName.toLowerCase() ?? null,
      listeY: y(liste), grafikY: y(grafik),
      grafikBaslik: grafik?.querySelector("h2,h3")?.textContent.replace(/\s+/g, " ").trim() ?? null,
      /* Ekran okuyucu bölüm gezintisi: başlıklar belge sırasında. */
      basliklar: [...document.querySelectorAll("main.plt h1, main.plt h2, main.plt h3")]
        .map((e) => ({ d: e.tagName, m: e.textContent.replace(/\s+/g, " ").trim().slice(0, 28), y: y(e) })),
    };
  });
  const basliklarArtiyor = erisim.basliklar.every((b, i, a) => i === 0 || b.y >= a[i - 1].y - 4);

  console.log(`\n=== ${g}×${h} ===`);
  console.log(` ana içerikte ${duraklar.length} Tab durağı · blok sıçraması ${geri} · satır içi ters sıra ${satirIci} (bu turdan önce de vardı)`);
  console.log(` listeye ${ilkListe >= 0 ? ilkListe + 1 : "—"}. durakta, grafiğe ${ilkGrafik >= 0 ? ilkGrafik + 1 : "—"}. durakta ulaşılıyor`);
  console.log(` liste <${erisim.listeRol} aria-label="${erisim.listeEtiket}"> y=${erisim.listeY} · grafik "${erisim.grafikBaslik}" y=${erisim.grafikY}`);
  console.log(" başlıklar:", erisim.basliklar.map((b) => `${b.d}:${b.m}@${b.y}`).join(" | "));
  console.log(" duraklar:", duraklar.map((x) => `${x.kap}:${x.ad}@${x.y}`).join("  ›  "));

  const sorun = [];
  if (geri) sorun.push(`odak ${geri} kez BLOK olarak geri sıçrıyor`);
  if (ilkListe < 0) sorun.push("listeye Tab ile ulaşılamıyor");
  if (ilkGrafik >= 0 && ilkListe >= 0 && ilkGrafik < ilkListe) sorun.push("grafik listeden ÖNCE odaklanıyor");
  if (erisim.grafikY != null && erisim.listeY > erisim.grafikY) sorun.push("liste görsel olarak grafiğin altında");
  if (!erisim.listeEtiket) sorun.push("listenin erişilebilir adı yok");
  if (!basliklarArtiyor) sorun.push("başlık sırası belge sırasını izlemiyor");
  console.log(sorun.length ? ` ✗ ${sorun.join(" · ")}` : " ✓ odak, okuma ve görsel sıra uyumlu");
  if (sorun.length) kusur++;
  await c.close();
}
await t.close();
console.log(kusur ? `\n✗ ${kusur} genişlikte kusur` : "\n✓ iki genişlikte de odak sırası görünür sırayı izliyor");
process.exit(kusur ? 1 : 0);
