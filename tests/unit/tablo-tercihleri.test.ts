import { test } from "node:test";
import assert from "node:assert/strict";
import { EN_DAR, EN_GENIS, TABLO_SUTUNLARI, kullaniciKatalogu, tabloMu, tercihTemizle, type Sutun } from "../../lib/tablo-tercihleri";

/* Tablo sütun tercihi (lib/tablo-tercihleri.ts): tercih yalnızca görülebilen sütunu gizleyebilir. */

test("katalog: çizilen sütunlar ∩ yetki", () => {
  const cizilen = ["no", "konu", "musteri", "temsilci", "durum", "teslim", "takip"];
  const k = kullaniciKatalogu("crm_talepler", cizilen, () => true);
  assert.deepEqual(k.map((s) => s.anahtar), cizilen);
  assert.ok(!k.some((s) => s.anahtar === "hizmet"), "çizilmeyen sütun katalogda yok");
});

test("yetki isteyen sütun yetkisizde katalogda yok, kayıtlı tercih onu açamaz", () => {
  const katalog: Sutun[] = [{ anahtar: "no", ad: "No", sabit: true }, { anahtar: "tutar", ad: "Tutar", yetki: "x.tutar" }, { anahtar: "durum", ad: "Durum" }];
  const yetkisiz = katalog.filter((s) => !s.yetki);
  const t = tercihTemizle({ gizli: ["tutar", "durum"], genislik: { tutar: 200 } }, yetkisiz);
  assert.deepEqual(t.gizli, ["durum"]);
  assert.deepEqual(t.genislik, {});
});

test("sabit sütun gizlenemez; bilinmeyen anahtar ve bozuk değerler düşer; genişlik sınırda", () => {
  const katalog = TABLO_SUTUNLARI.crm_teklifler;
  const t = tercihTemizle({ gizli: ["no", "musteri", "tutar", "tutar", "yok", 5], genislik: { tutar: 10, musteri: 9999, durum: "abc", yok: 200 } }, katalog);
  assert.deepEqual(t.gizli, ["tutar"]);
  assert.deepEqual(t.genislik, { tutar: EN_DAR, musteri: EN_GENIS });
});

test("boş/bozuk girdi boş tercih; tablo anahtarı sabit listeden", () => {
  assert.deepEqual(tercihTemizle(null, TABLO_SUTUNLARI.crm_talepler), { gizli: [], genislik: {} });
  assert.deepEqual(tercihTemizle({ gizli: "durum", genislik: [] }, TABLO_SUTUNLARI.crm_talepler), { gizli: [], genislik: {} });
  assert.ok(tabloMu("crm_talepler") && !tabloMu("users") && !tabloMu(undefined));
});
