import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/*
  Liste satırı ve işlem sütunu standardı (17.12.2026). Kaynak taraması:
  bileşenler Next/React'e bağlı olduğu için birim testinde çizilemiyor,
  ama gerilemeyi doğuran tek satırlar metinden okunuyor.
*/
const oku = (yol: string) => readFileSync(new URL(`../../${yol}`, import.meta.url), "utf8");

describe("CRM satırı detay sayfasını açar", () => {
  test("müşteri adının kayıt bağlantısı tam sayfa işaretli (kayıt yakalayıcı çekmeceye çevirmesin)", () => {
    const kaynak = oku("app/panel/crm/table-cells.tsx");
    // Eskiden işaret yoktu ve components/kayit-gezinme.tsx tıklamayı ?kayit_ac= ile sağ çekmeceye çeviriyordu.
    assert.match(kaynak, /crm-musteri-link"[^>]*data-tam-sayfa=\{baglanti === "kayit" \? "" : undefined\}/);
  });
  test("üç CRM listesi müşteri adını kayda bağlıyor", () => {
    for (const yol of ["app/panel/crm/talep-listesi.tsx", "app/panel/crm/proposals/teklif-listesi.tsx", "app/panel/crm/contracts/sozlesme-listesi.tsx"]) {
      assert.match(oku(yol), /<CustomerCell[^>]*baglanti="kayit"/, yol);
    }
  });
});

describe("işlem (dişli) sütunu sağa yapışık", () => {
  test("ortak başlık son hücreyi işaretler ve CSS'ini kendisi alır", () => {
    const baslik = oku("app/panel/crm/tablo/tablo-basligi.tsx");
    assert.match(baslik, /className="crm-col-islem"/);
    assert.match(baslik, /import "\.\/tablo-sutunlari\.css"/);
  });
  test("başlık ve satır hücresi sticky, sağ 0, opak zemin; yalnız dişlili tablolarda ve 761 px üstünde", () => {
    const css = oku("app/panel/crm/tablo/tablo-sutunlari.css");
    const blok = css.slice(css.indexOf("DİŞLİ SÜTUNU SAĞDA SABİT"));
    assert.match(blok, /@media \(min-width: 761px\)/);
    assert.match(blok, /\.crm-data-table:has\(\.kayit-disli\) > thead > tr > th\.crm-col-islem/);
    assert.match(blok, /\.crm-data-table:has\(\.kayit-disli\) > tbody > tr > td\.crm-table-actions \{[^}]*position: sticky;[^}]*right: 0;[^}]*background-color: var\(--surface\);/);
    assert.match(blok, /tr:hover > td\.crm-table-actions \{ background-color: var\(--surface-2\); \}/);
  });

  test("işlem hücresi tablo hücresi kalır (crm.css flex'i başlıktan dar bir anonim hücre üretiyordu)", () => {
    const css = oku("app/panel/crm/tablo/tablo-sutunlari.css");
    const blok = css.slice(css.indexOf("DİŞLİ SÜTUNU SAĞDA SABİT"));
    assert.match(blok, /> tbody > tr > td\.crm-table-actions \{[^}]*display: table-cell;[^}]*text-align: right;/);
  });
});

describe("Mesajlar yazma alanı", () => {
  test("telefonda 16 px yazı kutuyu 40 px'in üstüne çıkarmaz", () => {
    const css = oku("app/panel/messages/messages.css");
    assert.match(css, /\.msg-input textarea\{font-size:16px;padding-block:7px\}/);
  });
});

describe("Doçentlik tabloları CRM standardında", () => {
  test("aday ve set tabloları ortak başlık + dişli; aday satırı tam sayfa", () => {
    const aday = oku("app/panel/docentlik/page.tsx");
    assert.match(aday, /<TabloBasligi sutunlar=\{ADAY_SUTUNLARI\} \/>/);
    assert.match(aday, /crm-row-link" data-tam-sayfa=""/);
    assert.match(aday, /<SatirTiklama tamSayfa \/>/);
    const set = oku("app/panel/docentlik/kriter-setleri.tsx");
    assert.match(set, /<TabloBasligi sutunlar=\{SET_SUTUNLARI\} \/>/);
    assert.match(set, /<TabloBasligi sutunlar=\{KURAL_SUTUNLARI\} \/>/);
    // Kural düzeltme ortak sağ çekmeceyi olayla açar.
    assert.match(set, /etiket: "Kuralı düzelt", ton: "normal", olay: kuralDuzeltOlayi\(setId\)/);
  });
});
