import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/*
  MÜŞTERİ SORGULA = crm.musteri.sorgula (30.11.2026; Talepler düğmesi için
  02.12.2026'daki değişiklik aşağıda).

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

/*
  02.12.2026: Talepler'deki "Müşteri sorgula" düğmesi Talepler
  çekmecesinin sorgulama görünümünü açıyor (talep-cekmecesi.tsx). Yetki
  iki katmanlı: düğme, çekmecedeki bağlantı ve sunucu işlemi
  crm.musteri.sorgula istiyor; arama kullanıcının kendi oturumuyla, RLS
  içinde (musteri-sorgu-sunucu.ts) — servis anahtarı ya da RLS'i atlayan
  işlev yok. Ctrl+K'daki eski sorgu da aynı aramayı kullanıyor, geçmişi
  kullanıcının okuyabildiği kayıtlarla süzülüyor.
*/
const kodu = (yol: string) => oku(yol).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

test("Talepler düğmesi ve çekmecedeki bağlantı yeteneğe bağlı; işlem de istiyor", () => {
  const sayfa = oku("app/panel/crm/talep-listesi.tsx");
  assert.match(sayfa, /const sorgulayabilir = izin\("crm\.musteri\.sorgula"\)/);
  assert.match(sayfa, /\{sorgulayabilir \? <MusteriSorgulaDugmesi \/> : null\}/);
  assert.match(sayfa, /sorgulayabilir=\{sorgulayabilir\}/);
  assert.doesNotMatch(sayfa, /<CustomerLookupButton/);
  const cekmece = kodu("app/panel/crm/talep-cekmecesi.tsx");
  assert.match(cekmece, /\{sorgulayabilir \? \(\s*<MusteriSorgu/);
  assert.match(cekmece, /sorgulayabilir && acilisDetay\?\.gorunum === "sorgu"/);
  const islem = kodu("app/panel/crm/musteri-sorgu-actions.ts");
  assert.match(islem, /assertCrmAccess\(context\);\s*assertYetki\(context\.yetkiler, "crm\.musteri\.sorgula"\);\s*return \{ ok: true, \.\.\.\(await musteriAra\(/);
});

test("arama kullanıcının oturumuyla, RLS içinde", () => {
  const sunucu = kodu("app/panel/crm/musteri-sorgu-sunucu.ts");
  assert.doesNotMatch(sunucu, /^"use server"/m);
  assert.doesNotMatch(sunucu, /createAdminClient|\.rpc\(|crm_customer_search|service_role/);
  for (const gorunum of ["crm_talep_liste", "crm_teklif_liste", "crm_sozlesme_liste"]) assert.match(sunucu, new RegExp(gorunum));
});

test("Ctrl+K araması aynı aramayı kullanıyor, geçmiş kayıt sınırıyla süzülüyor", () => {
  const eylem = kodu("app/panel/crm/customer-lookup-actions.ts");
  assert.match(eylem, /await musteriAra\(context, raw\)/);
  assert.doesNotMatch(eylem, /searchCustomers\(/);
  const gecmis = kodu("app/panel/crm/customer-history-query.ts");
  const govde = gecmis.slice(gecmis.indexOf("export async function loadCustomerHistoryByKey")).split("\nexport ")[0];
  assert.match(govde, /erisilebilirFirsatlar\(context, outcome\.items\)/);
  assert.match(govde, /summarize\(gorunen,/);
  assert.doesNotMatch(govde, /summarize\(outcome\.items/);
  const bul = gecmis.slice(gecmis.indexOf("export async function findCustomerHistory")).split("\nexport ")[0];
  assert.doesNotMatch(bul, /summarize\(outcome\.items/);
});

test("kurumun tamamında arayan pencere ve palet satırı yeteneğe bağlı", () => {
  const layout = oku("app/panel/layout.tsx");
  assert.match(layout, /izin\("crm\.musteri\.sorgula"\) \? <CustomerLookupHost \/>/);
  assert.match(layout, /musteriSorgu=\{izin\("crm\.musteri\.sorgula"\)\}/);
  assert.match(oku("app/panel/os/os-command-palette.tsx"), /const crmVar = musteriSorgu && /);
});

test("karar rol listesiyle verilmiyor", () => {
  const kaynak = oku("app/panel/crm/customer-lookup-actions.ts");
  assert.doesNotMatch(kaynak, /\[\s*"owner"|role\s*===\s*"(owner|admin|manager)"/);
});
