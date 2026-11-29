/*
  2. TUR KANIT SAYFASI (29.11.2026).

  kontrol-durum-kareleri.mjs'in ürettiği kareleri tema ve genişliğe göre
  yan yana diziyor; her senaryo bir satır, dört sütun
  (açık/koyu × masaüstü/telefon). Görseller data URI: tek dosya.

  Kullanım: node scripts/tur2-kanit.mjs <durum-dizini> <cikti.html> [envanter.md]
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const fs = req("fs"), path = req("path");

const [dizin, cikti, envanterYolu] = process.argv.slice(2);
if (!dizin || !cikti) { console.error("Kullanım: node scripts/tur2-kanit.mjs <durum-dizini> <cikti.html> [envanter.md]"); process.exit(1); }

const rapor = JSON.parse(fs.readFileSync(path.join(dizin, "durum-raporu.json"), "utf8"));
const senaryolar = [];
for (const r of rapor) if (!senaryolar.some((s) => s.ad === r.ad)) senaryolar.push({ ad: r.ad, kod: r.dosya?.replace(/-(light|dark)-(masaustu|telefon)\.png$/, "") });

const veri = (d) => { const y = path.join(dizin, d); return fs.existsSync(y) ? `data:image/png;base64,${fs.readFileSync(y).toString("base64")}` : null; };
const kac = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const SUTUNLAR = [["light", "masaustu", "Açık · masaüstü"], ["dark", "masaustu", "Koyu · masaüstü"], ["light", "telefon", "Açık · telefon"], ["dark", "telefon", "Koyu · telefon"]];
let govde = "";
for (const s of senaryolar) {
  if (!s.kod) continue;
  govde += `<section><h2>${kac(s.ad)}</h2><div class="satir">`;
  for (const [tema, olcu, ad] of SUTUNLAR) {
    const src = veri(`${s.kod}-${tema}-${olcu}.png`);
    govde += `<figure><figcaption>${kac(ad)}</figcaption>${src ? `<img src="${src}" alt="${kac(s.ad)} — ${kac(ad)}">` : `<p class="yok">kare yok</p>`}</figure>`;
  }
  govde += `</div></section>`;
}

let envanter = "";
if (envanterYolu && fs.existsSync(envanterYolu)) {
  const md = fs.readFileSync(envanterYolu, "utf8");
  const satirlar = md.split("\n").filter((l) => l.startsWith("|"));
  if (satirlar.length > 2) {
    const hucre = (l) => l.split("|").slice(1, -1).map((c) => c.trim());
    const bas = hucre(satirlar[0]);
    const govdeSatir = satirlar.slice(2).map(hucre);
    envanter = `<section><h2>Rota başına ortak kontrol kaydı</h2><table><thead><tr>${bas.map((b) => `<th>${b}</th>`).join("")}</tr></thead><tbody>${
      govdeSatir.map((r) => `<tr>${r.map((c) => `<td>${c.replace(/<br>|<\/?small>/g, " ").replace(/`/g, "")}</td>`).join("")}</tr>`).join("")
    }</tbody></table><p class="alt">${kac(md.split("\n").filter((l) => l.includes("rota ·"))[0] ?? "")}</p></section>`;
  }
}

const html = `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>İkinci tur — kontrol durumları</title>
<style>
  :root{color-scheme:light dark;--z:#fff;--y:#111827;--c:#e5e7eb;--s:#6b7280;--k:#f9fafb}
  @media (prefers-color-scheme:dark){:root{--z:#0f1115;--y:#e5e7eb;--c:#2a2f3a;--s:#9ca3af;--k:#171a21}}
  body{margin:0;padding:24px 16px 64px;background:var(--z);color:var(--y);font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
  h1{font-size:22px;margin:0 0 4px}
  .alt{color:var(--s);margin:0 0 28px;max-width:74ch}
  h2{font-size:16px;margin:34px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--c)}
  .satir{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;align-items:start}
  @media (max-width:1000px){.satir{grid-template-columns:repeat(2,1fr)}}
  @media (max-width:560px){.satir{grid-template-columns:1fr}}
  figure{margin:0;min-width:0}
  figcaption{font-size:12px;font-weight:600;color:var(--s);margin-bottom:6px}
  img{display:block;width:100%;height:auto;border:1px solid var(--c);border-radius:6px;background:var(--k)}
  .yok{margin:0;padding:20px;border:1px dashed var(--c);border-radius:6px;color:var(--s);font-size:13px;text-align:center}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{text-align:left;padding:7px 9px;border-bottom:1px solid var(--c);vertical-align:top}
  th{color:var(--s);font-size:12px;text-transform:uppercase;letter-spacing:.04em}
</style></head>
<body>
<h1>İkinci tur — ortak kontroller bütün Yönetim Merkezi'nde</h1>
<p class="alt">Dört durum gerçek rotalarda KURULARAK yakalandı: seçici tıklanıp açıldı, alana odaklanıldı, kayıtlı bir kısa ad yazılarak doğrulama hatası çıkarıldı, kurumsuz bir seçimle toplu eylem devre dışı bırakıldı. Her senaryo açık ve koyu temada, masaüstü (1440 px) ve telefonda (390 px). Giriş sayfası kapsam dışı.</p>
${govde}
${envanter}
</body></html>`;
fs.writeFileSync(cikti, html);
console.log(`yazıldı: ${cikti} (${(fs.statSync(cikti).size / 1048576).toFixed(1)} MB)`);
