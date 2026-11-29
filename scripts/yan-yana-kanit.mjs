/*
  ÜÇ SÜTUNLU KANIT SAYFASI (29.11.2026).

  kontrol-gorselleri.mjs (mevcut/yeni konsol) ve
  arvolab-kontrol-referansi.mjs (ArvoLab) aynı dizine yazıyor; bu betik
  onları AYNI TEMA ve AYNI GENİŞLİKTE yan yana diziyor. Her kare üç
  sütun: ArvoLab referansı · mevcut konsol · yeni konsol.

  Görseller data URI olarak gömülüyor: çıktı tek dosya, hiçbir yolu
  takip etmeden açılıyor.

  Kullanım: node scripts/yan-yana-kanit.mjs <gorsel-dizini> <cikti.html>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const fs = req("fs"), path = req("path");

const [dizin, cikti] = process.argv.slice(2);
if (!dizin || !cikti) { console.error("Kullanım: node scripts/yan-yana-kanit.mjs <gorsel-dizini> <cikti.html>"); process.exit(1); }

const KARELER = [
  { kod: "1-arac", lab: "1-arac", baslik: "Araç çubuğu — arama · Filtreler · birincil eylem" },
  { kod: "2-filtre", lab: "2-secici", baslik: "Açık filtre seçicisi" },
  { kod: "3-form-odak", lab: "3-form-odak", baslik: "Form — klavye odağı" },
  { kod: "4-form-hata", lab: "4-form-hata", baslik: "Form — doğrulama hatası" },
];
const TEMALAR = [["light", "Açık tema"], ["dark", "Koyu tema"]];
const OLCULER = [["masaustu", "Masaüstü · 1440 px"], ["telefon", "Telefon · 390 px"]];

const veri = (dosya) => {
  const y = path.join(dizin, dosya);
  if (!fs.existsSync(y)) return null;
  return `data:image/png;base64,${fs.readFileSync(y).toString("base64")}`;
};
const kac = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

let eksik = 0;
let govde = "";
for (const [tema, temaAd] of TEMALAR) {
  for (const [olcu, olcuAd] of OLCULER) {
    govde += `<h2>${kac(temaAd)} · ${kac(olcuAd)}</h2>`;
    for (const kare of KARELER) {
      const sutunlar = [
        ["ArvoLab referansı", veri(`${kare.lab}-arvolab-${tema}-${olcu}.png`)],
        ["Mevcut konsol (main)", veri(`${kare.kod}-mevcut-${tema}-${olcu}.png`)],
        ["Yeni konsol (bu dal)", veri(`${kare.kod}-yeni-${tema}-${olcu}.png`)],
      ];
      govde += `<section><h3>${kac(kare.baslik)}</h3><div class="satir">`;
      for (const [ad, src] of sutunlar) {
        if (!src) eksik++;
        govde += `<figure><figcaption>${kac(ad)}</figcaption>${src ? `<img src="${src}" alt="${kac(ad)} — ${kac(kare.baslik)}">` : `<p class="yok">kare alınamadı</p>`}</figure>`;
      }
      govde += `</div></section>`;
    }
  }
}

const html = `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kontrol hizalaması — üç sütun</title>
<style>
  :root{color-scheme:light dark;--z:#ffffff;--y:#111827;--c:#e5e7eb;--s:#6b7280;--k:#f9fafb}
  @media (prefers-color-scheme:dark){:root{--z:#0f1115;--y:#e5e7eb;--c:#2a2f3a;--s:#9ca3af;--k:#171a21}}
  body{margin:0;padding:24px 16px 64px;background:var(--z);color:var(--y);font:15px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
  h1{font-size:22px;margin:0 0 4px}
  .alt{color:var(--s);margin:0 0 28px;max-width:70ch}
  h2{font-size:17px;margin:36px 0 10px;padding-bottom:6px;border-bottom:1px solid var(--c)}
  h3{font-size:14px;font-weight:600;color:var(--s);margin:18px 0 8px}
  .satir{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;align-items:start}
  @media (max-width:900px){.satir{grid-template-columns:1fr}}
  figure{margin:0;min-width:0}
  figcaption{font-size:12px;font-weight:600;color:var(--s);margin-bottom:6px}
  img{display:block;width:100%;height:auto;border:1px solid var(--c);border-radius:6px;background:var(--k)}
  .yok{margin:0;padding:24px;border:1px dashed var(--c);border-radius:6px;color:var(--s);font-size:13px;text-align:center}
</style></head>
<body>
<h1>Kontrol hizalaması — ArvoLab referansı · mevcut konsol · yeni konsol</h1>
<p class="alt">Üç sütun da aynı temada ve aynı ekran genişliğinde. İki konsol sütunu aynı önizleme verisiyle çiziliyor
(main worktree'si 3127, bu dal 3126); fark yalnızca koddan geliyor. ArvoLab sütunu ArvoLab'ın kendi CSS'i ve kendi
kaynak dosyalarındaki markup'la çiziliyor.
<strong>Mevcut konsolun "açık filtre seçicisi" karesinde seçici kapalı görünüyor:</strong> orada süzgeçler yerel
&lt;select&gt;, açılır listesini işletim sistemi çiziyor ve tarayıcı ekran görüntüsüne girmiyor — ArvoLab'ın yerel
seçiciyi bırakma gerekçesi de buydu.</p>
${govde}
</body></html>`;

fs.writeFileSync(cikti, html);
console.log(`yazıldı: ${cikti} (${(fs.statSync(cikti).size / 1048576).toFixed(1)} MB)${eksik ? ` · ${eksik} kare eksik` : ""}`);
