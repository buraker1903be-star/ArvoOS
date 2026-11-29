/*
  390 px YERLEŞİM KANITI (29.11.2026). mobil-yerlesim-kareleri.mjs'in
  kareleri ile ölçümlerini tek sayfada, açık/koyu yan yana.

  Kullanım: node scripts/mobil-yerlesim-kaniti.mjs <dizin> <cikti.html>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const fs = req("fs"), path = req("path");
const [dizin, cikti] = process.argv.slice(2);
if (!dizin || !cikti) { console.error("Kullanım: node scripts/mobil-yerlesim-kaniti.mjs <dizin> <cikti.html>"); process.exit(1); }

const olcumler = JSON.parse(fs.readFileSync(path.join(dizin, "olcumler.json"), "utf8"));
const veri = (d) => { const y = path.join(dizin, d); return fs.existsSync(y) ? `data:image/png;base64,${fs.readFileSync(y).toString("base64")}` : null; };
const kac = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const BOLUMLER = [
  { kod: "fiyat-basamaklari", ad: "Fiyat basamakları — taslak kutusu ve Kaydet, uzun TRY/USD tutarıyla" },
  { kod: "donem-secici", ad: "Dönem ve ölçüt seçicisi — etiket kutusuna sığıyor" },
];

let govde = "";
for (const b of BOLUMLER) {
  govde += `<section><h2>${kac(b.ad)}</h2><div class="satir">`;
  for (const tema of ["light", "dark"]) {
    const src = veri(`${b.kod}-${tema}.png`);
    govde += `<figure><figcaption>${tema === "light" ? "Açık tema" : "Koyu tema"} · 390 px</figcaption>${src ? `<img src="${src}" alt="${kac(b.ad)} — ${tema}">` : `<p class="yok">kare yok</p>`}</figure>`;
  }
  govde += `</div>`;
  const o = olcumler.filter((x) => x.kare.startsWith(b.kod === "fiyat-basamaklari" ? "fiyat" : "dönem"));
  govde += `<pre>${kac(o.map((x) => JSON.stringify(x)).join("\n"))}</pre></section>`;
}

fs.writeFileSync(cikti, `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>390 px yerleşim</title>
<style>
 :root{color-scheme:light dark;--z:#fff;--y:#111827;--c:#e5e7eb;--s:#6b7280;--k:#f9fafb}
 @media (prefers-color-scheme:dark){:root{--z:#0f1115;--y:#e5e7eb;--c:#2a2f3a;--s:#9ca3af;--k:#171a21}}
 body{margin:0;padding:24px 16px 64px;background:var(--z);color:var(--y);font:15px/1.6 system-ui,sans-serif}
 h1{font-size:21px;margin:0 0 4px} .alt{color:var(--s);margin:0 0 28px;max-width:72ch}
 h2{font-size:16px;margin:32px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--c)}
 .satir{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}
 @media (max-width:760px){.satir{grid-template-columns:1fr}}
 figure{margin:0;min-width:0} figcaption{font-size:12px;font-weight:600;color:var(--s);margin-bottom:6px}
 img{display:block;width:100%;height:auto;border:1px solid var(--c);border-radius:6px;background:var(--k)}
 pre{margin:12px 0 0;padding:10px 12px;border:1px solid var(--c);border-radius:6px;background:var(--k);color:var(--s);font-size:12px;overflow-x:auto;white-space:pre-wrap;word-break:break-word}
 .yok{margin:0;padding:20px;border:1px dashed var(--c);border-radius:6px;color:var(--s);text-align:center}
</style></head><body>
<h1>390 px yerleşim düzeltmeleri</h1>
<p class="alt">İki düzeltme, açık ve koyu temada, uzun TRY/USD tutarlarıyla. Kareler bir şeyin iyi göründüğünü söyler; altlarındaki ölçümler sığıp sığmadığını. Tutar kutusu ile Kaydet önce 0×0 ölçülüyordu (telefonda fiyat hiç düzenlenemiyordu), dönem seçicisi 44 px'e sıkışıp etiketini taşırıyordu.</p>
${govde}</body></html>`);
console.log(`yazıldı: ${cikti} (${(fs.statSync(cikti).size / 1048576).toFixed(1)} MB)`);
