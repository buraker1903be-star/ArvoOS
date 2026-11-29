/*
  DESTEK: TELEFONDA KONUŞMADAN LİSTEYE DÖNÜŞ (29.11.2026).

  İstenen davranış: konuşmayı açıp listeye dönünce HEM süzgeç (hangi
  sekmedeydik) HEM kaydırma konumu korunmalı. Kaydırma geri yüklemeyi
  KonsolListeKaydirma yapıyor; bu betik onun telefonda gerçekten
  çalıştığını ölçüyor — "bileşen duruyor" demek, çalıştığı anlamına
  gelmiyor.

  Kuyruğun kayacak kadar uzun olması gerekiyor; varsayılan tohumda
  yirmi kapanmış talep var, bu yüzden "Tümü" sekmesinde ölçülüyor.
*/
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const t = await chromium.launch({ args: ["--no-sandbox"] });
let kusur = 0;
for (const yukseklik of [667, 844]) {
  const c = await t.newContext({ viewport: { width: 390, height: yukseklik }, hasTouch: true, isMobile: true });
  const p = await c.newPage();
  /* Süzgeçli hâl: "Tümü" sekmesi — liste orada uzun. */
  await p.goto(`${TABAN}/panel/platform/destek?durum=tumu`, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.waitForSelector(".kl-liste tbody tr", { timeout: 60000 });
  await p.waitForTimeout(1200);

  /*
    Kaydırma kabı TELEFONDA `.kl-liste-govde` (ölçüldü: clientHeight
    418, scrollHeight 1357). İlk sürümde `.talep-tablo` kaydırılıyordu
    ve o kap kaymıyor: test 0'ı 0'la karşılaştırıp YEŞİL kalıyordu —
    ölçtüğü şey yoktu.
  */
  const kaydirildi = await p.evaluate(() => {
    const kutu = document.querySelector(".kl-liste-govde") ?? document.scrollingElement;
    kutu.scrollTop = 240;
    return Math.round(kutu.scrollTop);
  });
  if (!kaydirildi) { console.log(`390×${yukseklik}: liste KAYMADI — ölçüm anlamsız olurdu, kusur sayılıyor`); kusur++; await c.close(); continue; }
  await p.waitForTimeout(700);

  /* Bir talebi aç. */
  const href = await p.evaluate(() => document.querySelector(".kl-liste tbody tr a[href*='secili=']")?.getAttribute("href") ?? null);
  await p.goto(TABAN + href, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.waitForSelector(".kl-panel", { timeout: 60000 });
  await p.waitForTimeout(900);
  const konusma = await p.evaluate(() => ({
    listeGizli: getComputedStyle(document.querySelector(".kl-liste")).display === "none",
    geri: document.querySelector(".kl-geri")?.getAttribute("href") ?? null,
  }));

  /* Listeye dön. */
  await p.locator(".kl-geri").first().click();
  await p.waitForLoadState("domcontentloaded");
  await p.waitForTimeout(1400);
  const donus = await p.evaluate(() => {
    const kutu = document.querySelector(".kl-liste-govde") ?? document.scrollingElement;
    return {
      adres: location.search,
      konum: Math.round(kutu.scrollTop),
      etkinSekme: document.querySelector(".ek-segment a.is-active")?.textContent.replace(/\s+/g, " ").trim() ?? null,
    };
  });

  const suzgecTamam = /durum=tumu/.test(donus.adres) && !/secili=/.test(donus.adres);
  /* Konum TAM eşit olmak zorunda değil; satır yüksekliği kadar sapma
     kabul (geri yükleme bir sonraki boyaya denk gelebiliyor). */
  const konumTamam = Math.abs(donus.konum - kaydirildi) <= 40;
  console.log(`390×${yukseklik}: kaydırıldı ${kaydirildi} → dönüşte ${donus.konum} · adres ${donus.adres} · sekme ${donus.etkinSekme} · liste konuşmada gizliydi: ${konusma.listeGizli}`);
  console.log(`   süzgeç korundu: ${suzgecTamam ? "✓" : "✗"} · kaydırma korundu: ${konumTamam ? "✓" : "✗"}`);
  if (!suzgecTamam || !konumTamam || !konusma.listeGizli) kusur++;
  await c.close();
}
await t.close();
console.log(kusur ? `\n✗ ${kusur} yükseklikte kusur` : "\n✓ iki yükseklikte de süzgeç ve kaydırma korunuyor");
process.exit(kusur ? 1 : 0);
