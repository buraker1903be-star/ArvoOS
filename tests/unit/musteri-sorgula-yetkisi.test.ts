import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/*
  MÜŞTERİ SORGULA = crm.musteri.sorgula (30.11.2026).

  Eskiden düğme ve Ctrl+K satırı CRM'i gören herkese çiziliyordu, sunucu
  işlemleri de yalnızca CRM modülüne bakıyordu; yeteneğin varsayılanı
  ise yönetici ve şef. Yetki üç yerde (AGENTS.md): burada iki sunucu
  işleminin, sayfadaki düğmenin, kabuktaki pencerenin ve paletin aynı
  yeteneği sorduğu sabitleniyor. Rol listesi YAZILMIYOR — karar
  izin()/assertYetki'de, kurum değiştirebilir.
*/
const oku = (yol: string) => readFileSync(yol, "utf8");

test("iki sunucu işlemi de yeteneği istiyor", () => {
  const kaynak = oku("app/panel/crm/customer-lookup-actions.ts");
  for (const islem of ["searchCustomerLookup", "loadCustomerLookupHistory"]) {
    const govde = kaynak.slice(kaynak.indexOf(`export async function ${islem}`)).split("\nexport ")[0];
    assert.match(govde, /assertYetki\(context\.yetkiler, "crm\.musteri\.sorgula"\)/, islem);
  }
});

test("düğme, kabuktaki pencere ve palet satırı yeteneğe bağlı", () => {
  assert.match(oku("app/panel/crm/page.tsx"), /izin\("crm\.musteri\.sorgula"\) \? <CustomerLookupButton \/>/);
  const layout = oku("app/panel/layout.tsx");
  assert.match(layout, /izin\("crm\.musteri\.sorgula"\) \? <CustomerLookupHost \/>/);
  assert.match(layout, /musteriSorgu=\{izin\("crm\.musteri\.sorgula"\)\}/);
  assert.match(oku("app/panel/os/os-command-palette.tsx"), /const crmVar = musteriSorgu && /);
});

test("karar rol listesiyle verilmiyor", () => {
  const kaynak = oku("app/panel/crm/customer-lookup-actions.ts");
  assert.doesNotMatch(kaynak, /\[\s*"owner"|role\s*===\s*"(owner|admin|manager)"/);
});
