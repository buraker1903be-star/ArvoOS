import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { kabukYonlendirmesi, kurulumGerekli, panelYolu } from "../../lib/panel-kabuk-yonlendirme";

/*
  React #310 düzeltmesi (13.12.2026): koşullu yönlendirmeler panel
  yerleşiminde (Suspense sınırının üstünde) veriliyor. Kuralın kendisi ve
  koşulsuz eski adreslerin next.config'te durduğu burada sabit.
*/
describe("panel kabuğu yönlendirmesi", () => {
  test("yol başlığı: panel dışı ve boş değer karar dışı", () => {
    assert.equal(panelYolu(null), null);
    assert.equal(panelYolu("/login"), null);
    assert.equal(panelYolu("/panelx"), null);
    assert.equal(panelYolu("/panel/onboarding/"), "/panel/onboarding");
    assert.equal(kabukYonlendirmesi({ yol: null, erisimKapali: true }), null);
  });

  test("kilitli kurum: her sayfa kilit ekranına, kilit/abonelik/sözleşmelerim açık", () => {
    for (const yol of ["/panel", "/panel/crm", "/panel/onboarding", "/panel/hr/activity", "/panel/billingx"]) {
      assert.equal(kabukYonlendirmesi({ yol, erisimKapali: true }), "/panel/erisim-kapali", yol);
    }
    for (const yol of ["/panel/erisim-kapali", "/panel/billing", "/panel/billing/kart/abc", "/panel/sozlesmelerim"]) {
      assert.equal(kabukYonlendirmesi({ yol, erisimKapali: true }), null, yol);
    }
  });

  test("açık kurum: kilit ekranı panele döner, öteki sayfalar yerinde", () => {
    assert.equal(kabukYonlendirmesi({ yol: "/panel/erisim-kapali", erisimKapali: false }), "/panel");
    assert.equal(kabukYonlendirmesi({ yol: "/panel/crm", erisimKapali: false }), null);
  });

  test("kurulum ekranı: yetkisiz ya da tamamlanmışsa panele", () => {
    const yol = "/panel/onboarding";
    assert.equal(kabukYonlendirmesi({ yol, erisimKapali: false, kurulum: { yetkili: false, tamamlandi: false } }), "/panel");
    assert.equal(kabukYonlendirmesi({ yol, erisimKapali: false, kurulum: { yetkili: true, tamamlandi: true } }), "/panel");
    assert.equal(kabukYonlendirmesi({ yol, erisimKapali: false, kurulum: { yetkili: true, tamamlandi: false } }), null);
    // Durum okunmadıysa karar sayfaya kalır.
    assert.equal(kabukYonlendirmesi({ yol, erisimKapali: false }), null);
  });

  test("kurulum durumu yalnızca kurulum ekranında ve kurum açıkken okunur", () => {
    assert.equal(kurulumGerekli("/panel/onboarding", false), true);
    assert.equal(kurulumGerekli("/panel/onboarding", true), false);
    assert.equal(kurulumGerekli("/panel/crm", false), false);
  });

  test("koşulsuz eski adresler next.config redirects()'te (307, kalıcı değil)", () => {
    const yapi = readFileSync("next.config.ts", "utf8");
    for (const [kaynak, hedef] of [
      ["/panel/hr/activity", "/panel/hr"], ["/panel/ekip", "/panel/hr"],
      ["/panel/hr/confidentiality", "/panel/hr"], ["/panel/banking", "/panel/finance"],
    ]) {
      assert.ok(
        yapi.includes(`{ source: "${kaynak}", destination: "${hedef}", permanent: false }`),
        `${kaynak} → ${hedef} next.config'te yok`,
      );
    }
  });
});
