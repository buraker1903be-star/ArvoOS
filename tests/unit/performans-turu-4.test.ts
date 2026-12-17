/*
  PERFORMANS TURU 4 (17.12.2026): kaldırılan tekrarlı okumaların geri
  gelmemesi. Her madde ölçülmüş bir maliyetin karşılığı; kaynak metninde
  aranıyor çünkü sorgular Supabase'e dokunuyor (birim testi koşturamaz).
*/
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const oku = (dosya: string) => fs.readFileSync(path.join(process.cwd(), dosya), "utf8");

describe("İşler listesi", () => {
  test("liste sorgusu görev sayılarını görünümden İSTEMEZ (yan sorgu her süzülen işte koşuyordu)", () => {
    const kaynak = oku("app/panel/operations/isler/is-listesi.tsx");
    const sutunlar = /const IS_SATIRI_SUTUNLARI = "([^"]+)"/.exec(kaynak)?.[1] ?? "";
    assert.ok(sutunlar.includes("okunmamis_mesaj"), "sütun listesi bulunamadı");
    assert.ok(!/adim_toplam|adim_tamam|ilerleme_yuzdesi|asama_sirasi|sorumlu_adlari/.test(sutunlar), sutunlar);
  });
});
