import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";

/*
  MÜŞTERİ PANELİNİN SEKME STANDARDI (10.12.2026) — kaynak düzeyinde sabitleme.

  Görsel referans CRM → Genel Bakış → "Bugün ve geciken takipler"in
  Tümü / Geciken / Bugün sekmeleri. Eskiden panelde ~20 ayrı sekme stili
  vardı (alt çizgili, hap, gölgeli segment; 30–44 px arası boylar). Artık
  hepsi ortak sınıflardan (components/ui/os5-bilesenler.css):
  os5-sekme-listesi · os5-sekme · os5-sekme-sayi; bileşenler Sekmeler,
  SekmeBaglantilari ve TalepAkis `standart`.

  Bu test (1) standardın kendisini, (2) müşteri panelinde eski sekme
  sınıflarına dönüşü yakalar. Platform/konsol kapsam dışı.
*/

const kok = path.resolve(import.meta.dirname, "../..");
const oku = (g: string) => fs.readFileSync(path.join(kok, g), "utf8");

test("standart: kenarlıklı kapsayıcı, dolu seçili sekme, sayaç, dar ekranda kayma, dokunma boyu", () => {
  const css = oku("app/panel/components/ui/os5-bilesenler.css");
  const kap = css.match(/\.os5-sekme-listesi \{([^}]*)\}/)?.[1] ?? "";
  assert.match(kap, /padding: 2px/);
  assert.match(kap, /border: 1px solid var\(--line\)/);
  assert.match(kap, /border-radius: 10px/);
  assert.match(kap, /overflow-x: auto/);
  assert.match(css, /\.os5-sekme-listesi \.os5-sekme:is\(\[aria-selected="true"\], \[aria-current="page"\][^{]*\{\s*background: var\(--os5-dugme-birincil\); color: var\(--os5-dugme-birincil-yazi\)/);
  assert.match(css, /\.os5-sekme-listesi \.os5-sekme \{[^}]*min-height: 32px[^}]*border-radius: 8px/);
  assert.match(css, /\.os5-sekme-listesi \.os5-sekme-sayi \{/);
  assert.match(css, /@media \(pointer: coarse\) \{ \.os5-sekme-listesi \.os5-sekme \{ min-height: var\(--os5-kontrol-h-dokunma/);
  // Alt çizgi işareti kalmadı.
  assert.doesNotMatch(css, /\.os5-sekme\[aria-(selected|current)[^\]]*\]::after \{ content: "";/);
});

/* Eski sekme sınıfları (className içinde). Biri geri gelirse sekme yeniden kendi stiline döner. */
const ESKI = [
  /className="bugun-takip-sekmeler"/,
  /className="ek-segment/,
  /className="(os5-sekme-listesi )?rpt-segment/,
  /className="pp-segment"/,
  /className="phr-aralik"/,
  /className="ana-oncelik-sekmeler"/,
  /className="ogb-sekme"/,
  /className="ogb-sekmeler"/,
  /className="crm-lookup-tabs"/,
  /className=\{`ntd-chip\$\{/,
  /className=\{`pano-tur\$\{/,
  /className=\{`sablon-tur\$\{/,
  /<Link[^>]*className="an-hap"/, // harita araç düğmeleri (aria-pressed açma/kapama) sekme değil, kapsam dışı
  /className="msg-segment"/,
  /<div className="wa-sekme">/,
];

function tsxDosyalari(dizin: string): string[] {
  const sonuc: string[] = [];
  for (const g of fs.readdirSync(path.join(kok, dizin), { withFileTypes: true })) {
    const yol = path.join(dizin, g.name);
    if (g.isDirectory()) { if (g.name !== "platform") sonuc.push(...tsxDosyalari(yol)); }
    else if (g.name.endsWith(".tsx")) sonuc.push(yol);
  }
  return sonuc;
}

test("müşteri panelinde eski sekme sınıfları yok", () => {
  const bulunan: string[] = [];
  for (const f of tsxDosyalari("app/panel")) {
    if (/konsol/.test(f)) continue;
    const s = oku(f);
    for (const d of ESKI) if (d.test(s)) bulunan.push(`${f}: ${d}`);
  }
  assert.deepEqual(bulunan, []);
});

test("liste süzgeci ve referans ortak bileşenden; TalepAkis müşteri panelinde standart kipte", () => {
  assert.match(oku("app/panel/crm/liste-suzgeci.tsx"), /<SekmeBaglantilari /);
  assert.match(oku("app/panel/crm/takip/bugun-takip-tablosu.tsx"), /<SekmeBaglantilari/);
  assert.match(oku("app/panel/billing/page.tsx"), /<TalepAkis [^>]*\bstandart\b/);
  /* Personel listesi 10.12.2026'da (İK mockup'ı) sağ sekmeli kartı bıraktı; TalepAkis geri gelirse yine standart kipte olmalı. */
  const ik = oku("app/panel/hr/page.tsx");
  for (const m of ik.match(/<TalepAkis [^>]*>/g) ?? []) assert.match(m, /\bstandart\b/, "app/panel/hr/page.tsx");
});
