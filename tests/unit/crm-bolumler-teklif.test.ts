import { test } from "node:test";
import assert from "node:assert/strict";
import { TEKLIF_BOLUMLERI, teklifBolumuDuzenlenebilir, teklifBolumuMu } from "../../lib/crm-bolumler/teklif";
import { bolumGirdisi } from "../../lib/crm-bolumler/ortak";

/* Teklif detayının bölüm düzenlemesi (lib/crm-bolumler/teklif.ts). */
const acik = { status: "sent", degisti: false, sozlesmeVar: false, tutarGorunur: true };

test("bölüm alanları ayrık: tutar yalnızca ücret bölümünde", () => {
  assert.deepEqual(TEKLIF_BOLUMLERI.kapsam.alanlar, ["title", "scope"]);
  assert.deepEqual(TEKLIF_BOLUMLERI.ucret.alanlar, ["amount", "tax_status"]);
  // 03.12.2026: taksitler de ödeme planı çekmecesinde düzenleniyor (eskiden yalnızca açıklama).
  assert.deepEqual(TEKLIF_BOLUMLERI.odeme.alanlar, ["payment_plan_type", "payment_schedule", "payment_plan"]);
  assert.deepEqual(TEKLIF_BOLUMLERI.gecerlilik.alanlar, ["valid_until"]);
  const hepsi = Object.values(TEKLIF_BOLUMLERI).flatMap((b) => [...b.alanlar]);
  assert.equal(new Set(hepsi).size, hepsi.length, "bir alan iki bölümde olmamalı");
});

test("bölüm adı: yalnızca kendi anahtarları (prototip değil)", () => {
  assert.ok(teklifBolumuMu("kapsam") && teklifBolumuMu("odeme"));
  assert.ok(!teklifBolumuMu("toString") && !teklifBolumuMu("constructor") && !teklifBolumuMu("tutar") && !teklifBolumuMu(undefined));
});

test("kapsam çekmecesinden tutar gönderilirse reddedilen alan olur", () => {
  const g = bolumGirdisi(TEKLIF_BOLUMLERI.kapsam, [["kayit_id", "x"], ["bolum", "kapsam"], ["title", "T"], ["scope", "S"], ["amount", "1"], ["$ACTION_ID_abc", ""]]);
  assert.deepEqual(g.reddedilen, ["amount"]);
  assert.deepEqual([...g.alanlar.keys()], ["title", "scope"]);
});

test("kapanmış, yeni sürüme geçmiş ya da sözleşmesi olan teklif düzenlenmez", () => {
  for (const status of ["accepted", "rejected", "archived"]) assert.ok(!teklifBolumuDuzenlenebilir("kapsam", { ...acik, status }));
  assert.ok(!teklifBolumuDuzenlenebilir("gecerlilik", { ...acik, degisti: true }));
  assert.ok(!teklifBolumuDuzenlenebilir("kapsam", { ...acik, sozlesmeVar: true }));
  assert.ok(teklifBolumuDuzenlenebilir("kapsam", { ...acik, status: "draft" }));
});

test("tutarı göremeyen ücret ve ödeme bölümünü düzenlemez, kapsamı düzenler", () => {
  const maskeli = { ...acik, tutarGorunur: false };
  assert.ok(!teklifBolumuDuzenlenebilir("ucret", maskeli));
  assert.ok(!teklifBolumuDuzenlenebilir("odeme", maskeli));
  assert.ok(teklifBolumuDuzenlenebilir("kapsam", maskeli));
  assert.ok(teklifBolumuDuzenlenebilir("gecerlilik", maskeli));
});
