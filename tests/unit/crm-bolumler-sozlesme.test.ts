import { test } from "node:test";
import assert from "node:assert/strict";
import { bolumGirdisi } from "../../lib/crm-bolumler/ortak";
import { SOZLESME_BOLUMLERI, sozlesmeBolumuDuzenlenebilir, sozlesmeBolumuMu } from "../../lib/crm-bolumler/sozlesme";

/*
  Sözleşme detayının bölüm düzenlemesi (lib/crm-bolumler/sozlesme.ts):
  sayfa kalemi ve sunucu (sozlesmeBolumunuKaydet) aynı kurala bakıyor.
*/
const izinler = (...a: string[]) => (k: string) => a.includes(k);
const YONETICI = izinler("crm.sozlesme.yonet");
const SATISCI = izinler();

test("bölüm listesi ve alanları", () => {
  assert.deepEqual(Object.keys(SOZLESME_BOLUMLERI), ["imza", "kapsam", "odeme", "plan"]);
  assert.deepEqual(SOZLESME_BOLUMLERI.imza.alanlar, ["imza_son_tarihi"]);
  assert.deepEqual(SOZLESME_BOLUMLERI.kapsam.alanlar, ["title", "scope", "amount"]);
  assert.deepEqual(SOZLESME_BOLUMLERI.plan.alanlar, ["work_plan", "due_date"]);
});

test("tür koruması prototip adlarını bölüm saymaz", () => {
  assert.ok(sozlesmeBolumuMu("imza") && sozlesmeBolumuMu("plan"));
  for (const ad of ["toString", "constructor", "__proto__", "hasOwnProperty", "", "musteri"]) assert.ok(!sozlesmeBolumuMu(ad), ad);
  assert.ok(!sozlesmeBolumuMu(undefined) && !sozlesmeBolumuMu(3));
});

test("imza son tarihi çekmecesi YALNIZCA tarihi taşır: tutar ya da başlık gelirse reddedilir", () => {
  const sadece = bolumGirdisi(SOZLESME_BOLUMLERI.imza, [["kayit_id", "x"], ["bolum", "imza"], ["imza_son_tarihi", "2026-12-20"]]);
  assert.deepEqual([...sadece.alanlar], [["imza_son_tarihi", "2026-12-20"]]);
  assert.deepEqual(sadece.reddedilen, []);
  const fazla = bolumGirdisi(SOZLESME_BOLUMLERI.imza, [["imza_son_tarihi", "2026-12-20"], ["amount", "1"], ["title", "x"]]);
  assert.deepEqual(fazla.reddedilen, ["amount", "title"]);
  /* Kapsam çekmecesinden ödeme planı ya da fırsat alanı yazılamaz. */
  assert.deepEqual(bolumGirdisi(SOZLESME_BOLUMLERI.kapsam, [["title", "a"], ["payment_schedule", "[]"], ["customer_name", "x"]]).reddedilen, ["payment_schedule", "customer_name"]);
});

test("kilitli sözleşmede hiçbir bölüm düzenlenmez (imzalı değişiklik ek protokolle)", () => {
  for (const status of ["signed", "completed", "rejected", "cancelled"]) {
    for (const bolum of ["imza", "kapsam", "odeme", "plan"] as const) assert.equal(sozlesmeBolumuDuzenlenebilir(bolum, { status }, YONETICI), false, `${status}/${bolum}`);
  }
});

test("açık sözleşmede: imza son tarihi crm.sozlesme.yonet ister, öteki bölümler bugünkü gibi yetenek istemez", () => {
  for (const status of ["draft", "sent"]) {
    assert.equal(sozlesmeBolumuDuzenlenebilir("imza", { status }, YONETICI), true);
    assert.equal(sozlesmeBolumuDuzenlenebilir("imza", { status }, SATISCI), false);
    for (const bolum of ["kapsam", "odeme", "plan"] as const) assert.equal(sozlesmeBolumuDuzenlenebilir(bolum, { status }, SATISCI), true);
  }
});
