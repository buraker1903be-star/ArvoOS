/*
  MÜŞTERİLER TELEFON ÖZETİ — ÖNCE / SONRA (29.11.2026).

  Ölçülen tek şey: ilk müşteri satırının TAMAMINI görmek için ne kadar
  kaydırmak gerekiyor. Sabit alt çubuk (dock) hesaba katılıyor; altına
  giren satır "görünür" sayılmaz.

  İki yükseklik, çünkü 844'te ölçüm doygun (kaydırma zaten 0) ve
  kazanç yalnızca kısa ekranda sayıya dönüşüyor.

  Aynı veri VE aynı filtre durumu: iki süzgeç açık, uzun TRY/USD
  tutarları (ARVOOS_ONIZLEME_UZUN_TUTAR=1).

  Kullanım: ETIKET=once TABAN=http://localhost:3127 node scripts/musteri-ozet-olcumu.mjs
*/
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const ETIKET = process.env.ETIKET ?? "?";
/* Filtreli durum: iki süzgeç açık ve kutu açık. */
const SUZ = process.env.SUZ ?? "?urun=arvolab&etkinlik=sessiz";

const t = await chromium.launch({ args: ["--no-sandbox"] });
const satirlar = [];
for (const yukseklik of [667, 844]) {
  for (const tema of ["light", "dark"]) {
    const c = await t.newContext({ viewport: { width: 390, height: yukseklik }, hasTouch: true, isMobile: true, colorScheme: tema });
    const p = await c.newPage();
    await p.goto(TABAN + "/panel/platform/musteriler" + SUZ, { waitUntil: "domcontentloaded", timeout: 120000 });
    await p.waitForSelector(".kl-liste tbody tr", { timeout: 60000 });
    await p.waitForTimeout(1100);
    const o = await p.evaluate(() => {
      const tr = document.querySelector(".kl-liste tbody tr");
      const k = tr.getBoundingClientRect();
      const dockUst = document.querySelector(".os-dock")?.getBoundingClientRect().top ?? window.innerHeight;
      const serit = document.querySelector(".kayit-serit");
      const sr = serit?.getBoundingClientRect();
      return {
        ilkSatirUst: Math.round(k.top),
        ilkSatirAlt: Math.round(k.bottom),
        gereken: Math.max(0, Math.round(k.bottom - dockUst)),
        seritYuksekligi: sr ? Math.round(sr.height) : 0,
        seritKutu: document.querySelectorAll(".kayit-serit dl > div").length,
        /* Toplam birim birim mi yazılıyor? */
        birimler: [...document.querySelectorAll(".kayit-serit .serit-birim")].map((e) => e.textContent.trim()),
        toplamMetni: document.querySelector(".kayit-serit dd")?.textContent.trim() ?? "",
        cip: [...document.querySelectorAll(".kl-cip")].length,
        ozetYolu: (() => { const a = document.querySelector(".kl-ozet-yolu"); if (!a) return null;
          const r = a.getBoundingClientRect(); const st = getComputedStyle(a);
          return { görünür: st.display !== "none" && r.height > 0, h: Math.round(r.height), metin: a.textContent.trim() }; })(),
      };
    });
    satirlar.push({ etiket: ETIKET, yukseklik, tema, ...o });
    console.log(`${ETIKET} 390×${yukseklik} ${tema}: ilk satır ${o.ilkSatirUst}–${o.ilkSatirAlt}, gereken kaydırma ${o.gereken}px · şerit ${o.seritYuksekligi}px/${o.seritKutu} kutu · çip ${o.cip} · birim ${o.birimler.length ? o.birimler.join(" + ") : "tek satır: " + o.toplamMetni} · panel yolu ${o.ozetYolu ? (o.ozetYolu.görünür ? `görünür ${o.ozetYolu.h}px` : "gizli") : "yok"}`);
    await c.close();
  }
}
await t.close();
console.log("JSON " + JSON.stringify(satirlar));
