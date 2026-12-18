import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/*
  Ortak toplam satırı (17.12.2026, app/panel/crm/tablo/toplam-satiri.tsx).
  Eskiden sağdaki boş işlem hücresi display:flex alıp tablo hücresi
  olmaktan çıkıyor ve dişli sütunuyla aynı katmanda (z-index 1) kalıyordu:
  sağ alt köşede arkadaki satırın dişlisi görünüyordu. Burada kuralın
  yerinde olduğu ve ekranların kendi <tfoot>'unu yeniden yazmadığı sabit.
*/
const kok = process.cwd();
const oku = (d: string) => fs.readFileSync(path.join(kok, d), "utf8");

test("toplam satırı: işlem hücresi tablo hücresi, sağa yapışık, en üst katman; satır dişlinin üstünde", () => {
  const css = oku("app/panel/crm/tablo/tablo-sutunlari.css");
  const blok = css.slice(css.indexOf("TOPLAM SATIRI"));
  assert.match(blok, /tfoot\.tablo-toplam-satiri > tr > td \{[^}]*position: sticky;[^}]*bottom: 0;[^}]*z-index: 2;[^}]*background-color: var\(--surface-2\)/);
  assert.match(blok, /td\.tablo-toplam-islem \{[^}]*display: table-cell;[^}]*right: 0;[^}]*z-index: 4;/);
  const disli = css.match(/td\.crm-table-actions \{[^}]*z-index: (\d+);/);
  assert.ok(disli && Number(disli[1]) < 2, "dişli hücresi toplam satırının altında kalmalı");
  assert.doesNotMatch(oku("app/panel/finance/fn/liste/fn-liste.css"), /tfoot\.fn-toplam-satiri td \{[^}]*z-index/, "Finans kendi katmanını yazmaz");
});

test("toplam satırı: panel tabloları kendi <tfoot>'unu yazmaz, ortak bileşeni kullanır", () => {
  for (const d of ["app/panel/finance/fn/liste/finans-tablosu.tsx", "app/panel/hr/[id]/page.tsx", "app/panel/hr/ucret/prim-hesaplama-bolumu.tsx"]) {
    const s = oku(d);
    assert.ok(!/<tfoot\b/.test(s), `${d}: <tfoot> yerine ToplamSatiri`);
    assert.ok(/<ToplamSatiri\b/.test(s), `${d}: ToplamSatiri`);
  }
});
