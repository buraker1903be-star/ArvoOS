import { test } from "node:test";
import assert from "node:assert/strict";
import { aciklamaBaglantisi, alanKimlikleri, dugmeSinifi, sayacDurumu } from "../../lib/arayuz/os5-bilesen";

test("düğme sınıfı: varsayılan birincil/normal, ek sınıf sonda", () => {
  assert.equal(dugmeSinifi(), "os5-dugme os5-dugme--birincil");
  assert.equal(dugmeSinifi({ tur: "ikincil", boyut: "sik", tamGenislik: true, ek: "x" }), "os5-dugme os5-dugme--ikincil os5-dugme--sik os5-dugme--tam x");
  for (const tur of ["birincil", "ikincil", "sessiz", "tehlike"] as const) assert.match(dugmeSinifi({ tur }), new RegExp(`os5-dugme--${tur}`));
});

test("alan kimlikleri aynı kökten", () => {
  assert.deepEqual(alanKimlikleri("k"), { aciklama: "k-aciklama", hata: "k-hata" });
});

test("aria-describedby: önce hata, sonra açıklama; hiçbiri yoksa öznitelik yok", () => {
  assert.equal(aciklamaBaglantisi("k", { aciklama: true, hata: true }), "k-hata k-aciklama");
  assert.equal(aciklamaBaglantisi("k", { aciklama: true }), "k-aciklama");
  assert.equal(aciklamaBaglantisi("k", {}), undefined);
});

test("sayaç: sınır yoksa yok, %90'da yakın", () => {
  assert.equal(sayacDurumu(5), null);
  assert.equal(sayacDurumu(5, 0), null);
  assert.deepEqual(sayacDurumu(89, 100), { metin: "89 / 100", yakin: false });
  assert.deepEqual(sayacDurumu(90, 100), { metin: "90 / 100", yakin: true });
});
