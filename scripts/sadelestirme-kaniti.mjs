/*
  SADELEŞTİRME ÖNCE/SONRA KANIT SAYFASI (29.11.2026).
  İki dizini (önce · sonra) aynı kare adına göre yan yana diziyor.

  Kullanım: node scripts/sadelestirme-kaniti.mjs <once> <sonra> <cikti.html>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const fs = req("fs"), path = req("path");
const [once, sonra, cikti] = process.argv.slice(2);
if (!once || !sonra || !cikti) { console.error("Kullanım: node scripts/sadelestirme-kaniti.mjs <once> <sonra> <cikti.html>"); process.exit(1); }

const EKRAN = { musteriler: "Müşteriler", urunler: "Ürünler", fiyat: "ArvoLab · Fiyat basamakları" };
const OLCU = { 1440: "Masaüstü · 1440 px", 390: "Telefon · 390 px" };
const veri = (d, f) => { const y = path.join(d, f); return fs.existsSync(y) ? `data:image/png;base64,${fs.readFileSync(y).toString("base64")}` : null; };
const kac = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

let govde = "";
for (const [ek, ekAd] of Object.entries(EKRAN)) {
  govde += `<h2>${kac(ekAd)}</h2>`;
  for (const [o, oAd] of Object.entries(OLCU)) {
    for (const tema of ["light", "dark"]) {
      const f = `${ek}-${o}-${tema}.png`;
      const a = veri(once, f), b = veri(sonra, f);
      if (!a && !b) continue;
      govde += `<section><h3>${kac(oAd)} · ${tema === "light" ? "açık" : "koyu"} tema</h3><div class="satir">`
        + `<figure><figcaption>Önce</figcaption>${a ? `<img src="${a}" alt="${kac(ekAd)} önce">` : '<p class="yok">kare yok</p>'}</figure>`
        + `<figure><figcaption>Sonra</figcaption>${b ? `<img src="${b}" alt="${kac(ekAd)} sonra">` : '<p class="yok">kare yok</p>'}</figure>`
        + `</div></section>`;
    }
  }
}

fs.writeFileSync(cikti, `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Konsol sadeleştirmesi — önce/sonra</title>
<style>
 :root{color-scheme:light dark;--z:#fff;--y:#111827;--c:#e5e7eb;--s:#6b7280;--k:#f9fafb}
 @media (prefers-color-scheme:dark){:root{--z:#0f1115;--y:#e5e7eb;--c:#2a2f3a;--s:#9ca3af;--k:#171a21}}
 body{margin:0;padding:24px 16px 64px;background:var(--z);color:var(--y);font:15px/1.6 system-ui,sans-serif}
 h1{font-size:21px;margin:0 0 4px} .alt{color:var(--s);margin:0 0 28px;max-width:76ch}
 h2{font-size:17px;margin:38px 0 6px;padding-bottom:6px;border-bottom:1px solid var(--c)}
 h3{font-size:13px;font-weight:600;color:var(--s);margin:18px 0 8px}
 .satir{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}
 @media (max-width:900px){.satir{grid-template-columns:1fr}}
 figure{margin:0;min-width:0} figcaption{font-size:12px;font-weight:600;color:var(--s);margin-bottom:6px}
 img{display:block;width:100%;height:auto;border:1px solid var(--c);border-radius:6px;background:var(--k)}
 .yok{margin:0;padding:20px;border:1px dashed var(--c);border-radius:6px;color:var(--s);text-align:center}
</style></head><body>
<h1>Yönetim Merkezi sadeleştirmesi — önce / sonra</h1>
<p class="alt">Aynı veri, aynı genişlik, aynı tema. Önizleme uzun TRY/USD tutarlarıyla koşuyor; Müşteriler adresi iki AÇIK FİLTRE taşıyor (Ürün: ArvoLab, Kullanım: Sessiz) ve fiyat tohumunda BEKLEYEN TASLAK var — sadeleştirme boş ekranda değil, dolu ekranda sınanmalı. "Önce" kareleri envanter commit'inden (<code>e81333f7</code>), "sonra" kareleri bu daldan. Envanter ve yeni yerleşim: <code>docs/konsol-sadelestirme.md</code>.</p>
${govde}</body></html>`);
console.log(`yazıldı: ${cikti} (${(fs.statSync(cikti).size / 1048576).toFixed(1)} MB)`);
