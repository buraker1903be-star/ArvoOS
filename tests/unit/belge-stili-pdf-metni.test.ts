import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { documentCss } from "../../app/_components/legal/document-styles";

/*
  Belge PDF'inde metin çıkarma (13.12.2026). Eskiden belge stilinde
  font-variant-numeric:tabular-nums vardı ve Chromium'un bastığı PDF'te
  Inter'in tablo genişlikli rakam, boşluk, nokta, virgül ve tire glifleri
  metin karşılığı olmadan çıkıyordu: tutar, tarih ve belge numarası
  aranamıyor, kopyalanamıyor, metin çıkarmada U+0000 geliyordu. Şablonlu
  ve şablonsuz akış aynı stili kullandığı için ikisi de etkileniyordu.
  Aynısı Inter'in bağlamsal alternatiflerinde (calt) de vardı: "TKF-2026"
  tiresi, "(KDV" parantezi, "EFT:" iki noktası. Bu test tnum'un ve
  calt'ın belge stiline (ve belgeyi çizen bileşenlere) geri dönmesini
  yakalar; PDF'in kendisi kabul betiğinde ölçülüyor
  (~/kanit/arvoos-346/pdf-metin).
*/

const TNUM = /tabular-nums|["']tnum["']/;

test("belge stili tablo rakamı ve bağlamsal alternatif açmaz, kökte açıkça kapatır", () => {
  const css = documentCss({ footerLeft: "TKF-2026-000001 · Hizmet Teklifi" });
  assert.equal(TNUM.test(css), false, "documentCss içinde tabular-nums / tnum var");
  const kok = css.slice(css.indexOf(".doc-root{"), css.indexOf("}", css.indexOf(".doc-root{")));
  assert.match(kok, /font-variant-numeric:normal/);
  // calt: büyük harf/rakam yanındaki tire, parantez ve iki nokta da metinsiz basılıyordu.
  assert.match(kok, /font-variant-ligatures:no-contextual/);
  assert.equal(/["']calt["']\s*1|font-variant-ligatures:(normal|contextual)/.test(css), false);
});

test("belgeyi çizen bileşenler ve tasarımcı CSS'i tnum yazmaz", () => {
  const dizinler = ["app/_components", "app/_components/legal", "app/panel/settings/belge-sablonlari/[id]"];
  const bulunan: string[] = [];
  for (const d of dizinler) {
    for (const ad of readdirSync(d)) {
      if (!/\.(tsx?|css)$/.test(ad)) continue;
      const metin = readFileSync(join(d, ad), "utf8");
      if (TNUM.test(metin.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, ""))) bulunan.push(join(d, ad));
    }
  }
  assert.deepEqual(bulunan, []);
});
