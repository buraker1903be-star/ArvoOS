import { test } from "node:test";
import assert from "node:assert/strict";
import { ARVOOS_GIZLILIK_ADRESI, gizlilikBaglantisi } from "../../lib/konsol-giris/kurum-gizlilik";

test("paylaşılan ArvoOS alanında ArvoOS'un gizlilik metni kalır", () => {
  assert.equal(gizlilikBaglantisi({ ozelAlan: false }), ARVOOS_GIZLILIK_ADRESI);
  assert.equal(gizlilikBaglantisi({ ozelAlan: false, kurumAdresi: "https://kurum.com/gizlilik" }), ARVOOS_GIZLILIK_ADRESI);
});

test("kurum alanında doğrulanmış adres yoksa bağlantı gizlenir (ArvoOS metnine düşmez)", () => {
  assert.equal(gizlilikBaglantisi({ ozelAlan: true }), null);
  assert.equal(gizlilikBaglantisi({ ozelAlan: true, kurumAdresi: null }), null);
  assert.equal(gizlilikBaglantisi({ ozelAlan: true, kurumAdresi: "   " }), null);
});

test("kurum alanında doğrulanmış https adres gösterilir; https olmayan ya da bozuk adres gösterilmez", () => {
  assert.equal(gizlilikBaglantisi({ ozelAlan: true, kurumAdresi: "https://kurum.com/kvkk" }), "https://kurum.com/kvkk");
  assert.equal(gizlilikBaglantisi({ ozelAlan: true, kurumAdresi: "http://kurum.com/kvkk" }), null);
  assert.equal(gizlilikBaglantisi({ ozelAlan: true, kurumAdresi: "javascript:alert(1)" }), null);
  assert.equal(gizlilikBaglantisi({ ozelAlan: true, kurumAdresi: "kurum.com/kvkk" }), null);
});
