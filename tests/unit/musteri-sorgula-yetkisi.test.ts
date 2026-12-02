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
  02.12.2026: Talepler'deki "Müşteri sorgula" düğmesi artık kurumun
  tamamında arayan pencereyi DEĞİL, Talepler çekmecesinin sorgulama
  görünümünü açıyor (talep-cekmecesi.tsx). O sorgu kullanıcının kendi
  oturumuyla, RLS içinde çalışıyor (musteri-sorgu-actions.ts): listede
  göremediği bir kaydı orada da görmüyor, sayılar da aynı sınırdan. Bu
  yüzden düğme Talepler'i gören herkese açık; kurumun tamamında arayan
  pencere (Ctrl+K) yeteneğe bağlı kalıyor. Aşağıdaki iki test bu sınırı
  sabitliyor: yeni işlem servis anahtarı ya da RLS'i atlayan işlev
  kullanmıyor, eski pencere hâlâ yetenek istiyor.
*/
test("Talepler düğmesi RLS içindeki çekmeceyi açıyor; işlem kullanıcının oturumuyla", () => {
  const sayfa = oku("app/panel/crm/page.tsx");
  assert.match(sayfa, /<MusteriSorgulaDugmesi \/>/);
  assert.doesNotMatch(sayfa, /<CustomerLookupButton/);
  // Yorumlar ayıklanıyor: dosyanın açıklaması eski pencereyi (crm_customer_search) anlatıyor.
  const islem = oku("app/panel/crm/musteri-sorgu-actions.ts").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  assert.match(islem, /assertCrmAccess\(context\)/);
  assert.doesNotMatch(islem, /createAdminClient|\.rpc\(|crm_customer_search|service_role/);
  for (const gorunum of ["crm_talep_liste", "crm_teklif_liste", "crm_sozlesme_liste"]) assert.match(islem, new RegExp(gorunum));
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
