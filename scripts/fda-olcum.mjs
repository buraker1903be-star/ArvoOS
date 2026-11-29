/*
  FİNANS · DESTEK · AYARLAR — YERLEŞİM ÖLÇÜMÜ (29.11.2026).

  Beş ekranın telefonda ve masaüstünde ne kadar yer harcadığını sayar:
  başlık, özet şeridi, araç satırı ve ilk kayda/birincil eyleme
  ulaşmak için gereken kaydırma. Sabit alt çubuk hesaba katılıyor —
  altına giren bir satır "görünür" değildir.

  ETIKET=once|sonra TABAN=... node scripts/fda-olcum.mjs
*/
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const ETIKET = process.env.ETIKET ?? "?";

/* Her ekran için: adres ve "ilk kayıt ya da birincil eylem" seçicisi. */
const EKRANLAR = [
  /* KARTIN KENDİ listesi: ilk ölçümde seçici ".crm-data-table tbody tr"
     idi ve aylık grafiğin tablosunu yakalıyordu — ekranın hedefi değil. */
  { ad: "Tahsilatlar", yol: "/panel/platform/tahsilat", hedef: ".talep-bilgi .crm-data-table tbody tr" },
  { ad: "Ödeme onayları", yol: "/panel/platform/payments", hedef: ".kl-liste tbody tr" },
  { ad: "Sözleşme onayları", yol: "/panel/platform/sozlesmeler", hedef: ".kl-liste tbody tr" },
  { ad: "Destek", yol: "/panel/platform/destek", hedef: ".kl-liste tbody tr" },
  { ad: "Ayarlar", yol: "/panel/platform/ayarlar", hedef: ".talep-bilgi .crm-data-table tbody tr" },
];

const t = await chromium.launch({ args: ["--no-sandbox"] });
const sonuc = [];
for (const [g, h, mob] of [[1440, 900, false], [390, 667, true], [390, 844, true]]) {
  const c = await t.newContext({ viewport: { width: g, height: h }, hasTouch: mob, isMobile: mob });
  const p = await c.newPage();
  for (const e of EKRANLAR) {
    await p.goto(TABAN + e.yol, { waitUntil: "domcontentloaded", timeout: 120000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const o = await p.evaluate((sec) => {
      const kutu = (s) => { const el = document.querySelector(s); if (!el) return 0; const r = el.getBoundingClientRect();
        return getComputedStyle(el).display === "none" ? 0 : Math.round(r.height); };
      const hedef = document.querySelector(sec);
      const dockUst = document.querySelector(".os-dock")?.getBoundingClientRect().top ?? window.innerHeight;
      const barAlt = document.querySelector(".os-bar")?.getBoundingClientRect().bottom ?? 0;
      const hr = hedef?.getBoundingClientRect();
      return {
        bas: kutu(".talep-bas"), serit: kutu(".kayit-serit"), arac: kutu(".ek-arac"),
        seritKutu: [...document.querySelectorAll(".kayit-serit dl > div")].length,
        sekme: [...document.querySelectorAll(".ek-segment a")].map((a) => a.textContent.replace(/\s+/g, " ").trim()),
        hedefUst: hr ? Math.round(hr.top) : null,
        gereken: hr ? Math.max(0, Math.round(hr.bottom - dockUst)) : null,
        gorunurAlan: Math.round(dockUst - barAlt),
      };
    }, e.hedef);
    sonuc.push({ etiket: ETIKET, g, h, ...e, ...o });
    console.log(`${ETIKET} ${g}×${h} ${e.ad.padEnd(18)} bas ${String(o.bas).padStart(3)} · şerit ${String(o.serit).padStart(3)}/${o.seritKutu} · araç ${String(o.arac).padStart(3)} · hedef ${o.hedefUst ?? "—"} · kaydırma ${o.gereken ?? "—"}`);
  }
  await c.close();
}
await t.close();
console.log("JSON " + JSON.stringify(sonuc));
