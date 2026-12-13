import assert from "node:assert/strict";
import test from "node:test";
import { bildirimSayfasiAdresi, BILDIRIM_SAYFASI } from "@/app/panel/notifications/filters";
import { groupFeedByDay } from "@/app/panel/notifications/feed";
import { kayitErisilemez, KAYIT_ANAHTARI } from "@/app/panel/notifications/describe";

/*
  Bildirim merkezi (13.12.2026): çekmeceden tam sayfaya geçişte süzgecin
  korunması, Bugün / Dün / Daha önce gruplaması ve erişilemeyen kayıt kararı.
*/

test("sayfa adresi: çekmecenin Okunmamış sekmesi tam sayfaya taşınır", () => {
  assert.equal(bildirimSayfasiAdresi(), BILDIRIM_SAYFASI);
  assert.equal(bildirimSayfasiAdresi({ okunmamis: false }), BILDIRIM_SAYFASI);
  assert.equal(bildirimSayfasiAdresi({ okunmamis: true }), `${BILDIRIM_SAYFASI}?durum=okunmamis`);
});

test("sayfa adresi: modül, arama ve sayfa birlikte; bilinmeyen modül ve sayfa 1 yazılmaz", () => {
  assert.equal(
    bildirimSayfasiAdresi({ okunmamis: true, kategori: "operations", ara: " Kemal ", sayfa: 2 }),
    `${BILDIRIM_SAYFASI}?durum=okunmamis&kategori=operations&ara=Kemal&sayfa=2`,
  );
  assert.equal(bildirimSayfasiAdresi({ kategori: "yok-boyle" }), BILDIRIM_SAYFASI);
  assert.equal(bildirimSayfasiAdresi({ sayfa: 1 }), BILDIRIM_SAYFASI);
  assert.equal(bildirimSayfasiAdresi({ ara: "   " }), BILDIRIM_SAYFASI);
  // Türkçe karakterler adreste kodlanır, geri okununca aynı.
  const adres = bildirimSayfasiAdresi({ ara: "Öztürk" });
  assert.equal(new URL(adres, "https://x.test").searchParams.get("ara"), "Öztürk");
});

test("gruplar: Bugün / Dün / Daha önce, İstanbul gününe göre ve sıra korunarak", () => {
  // 13.12.2026 15:00 İstanbul = 12:00 UTC
  const simdi = Date.parse("2026-12-13T12:00:00Z");
  const ogeler = [
    { id: "a", createdAt: "2026-12-13T11:50:00Z" },
    { id: "b", createdAt: "2026-12-12T21:30:00Z" }, // İstanbul 13.12 00:30 → bugün (UTC'de dün)
    { id: "c", createdAt: "2026-12-12T20:30:00Z" }, // İstanbul 12.12 23:30 → dün
    { id: "d", createdAt: "2026-12-11T09:00:00Z" },
    { id: "e", createdAt: "2026-11-01T09:00:00Z" },
  ];
  const gruplar = groupFeedByDay(ogeler, simdi);
  assert.deepEqual(gruplar.map((g) => [g.label, g.items.map((i) => i.id)]), [
    ["Bugün", ["a", "b"]],
    ["Dün", ["c"]],
    ["Daha önce", ["d", "e"]],
  ]);
});

test("erişilemeyen kayıt: okunan kümede yoksa erişilemez", () => {
  const okunan = { opportunity_id: new Set(["t1"]), workflow_id: new Set(["w1"]), comment_id: new Set<string>(), contract_id: new Set<string>() };
  assert.equal(kayitErisilemez({ category: "sales_assignment", metadata: { opportunity_id: "t1" } }, okunan), false);
  assert.equal(kayitErisilemez({ category: "sales_assignment", metadata: { opportunity_id: "silinmis" } }, okunan), true);
  assert.equal(kayitErisilemez({ category: "operation_assignment", metadata: { workflow_id: "w2" } }, okunan), true);
  assert.equal(kayitErisilemez({ category: "internal_comment", metadata: { comment_id: "k1", opportunity_id: "t1" } }, okunan), true);
});

test("erişilemeyen kayıt: bilinmiyorsa (okuma düştü, kimlik yok, kayıtsız tür) erişilemez denmez", () => {
  // Okuma hata verdi: küme null.
  assert.equal(kayitErisilemez({ category: "sales_assignment", metadata: { opportunity_id: "x" } }, { opportunity_id: null }), false);
  // Kimlik metadata'da yok.
  assert.equal(kayitErisilemez({ category: "sales_assignment", metadata: {} }, { opportunity_id: new Set() }), false);
  assert.equal(kayitErisilemez({ category: "sales_assignment", metadata: null }, { opportunity_id: new Set() }), false);
  // Kayıt göstermeyen tür (duyuru, ödeme).
  assert.equal(kayitErisilemez({ category: "management_announcement", metadata: { opportunity_id: "x" } }, { opportunity_id: new Set() }), false);
  assert.equal(KAYIT_ANAHTARI.payment_submitted, undefined);
});
