import assert from "node:assert/strict";
import test from "node:test";
import { EK_SORUMLU_SINIRI, ekSorumluFarki, sorumluDagilimi } from "@/lib/is-sorumlulari";

test("boş seçim: asıl yok, ek yok (Atanmamış)", () => {
  assert.deepEqual(sorumluDagilimi([], "a"), { asil: null, ekler: [] });
  assert.deepEqual(sorumluDagilimi(["", " "], null), { asil: null, ekler: [] });
});

test("mevcut asıl hâlâ seçiliyse asıl o kalıyor, sıra fark etmiyor", () => {
  assert.deepEqual(sorumluDagilimi(["b", "a", "c"], "a"), { asil: "a", ekler: ["b", "c"] });
});

test("mevcut asıl çıkarılınca seçimdeki ilk kişi asıl oluyor", () => {
  assert.deepEqual(sorumluDagilimi(["c", "b"], "a"), { asil: "c", ekler: ["b"] });
});

test("eski tek sorumlulu kayıt: asılsız işte ilk seçilen asıl", () => {
  assert.deepEqual(sorumluDagilimi(["x"], null), { asil: "x", ekler: [] });
});

test("yinelenen kimlik bir kez sayılıyor", () => {
  assert.deepEqual(sorumluDagilimi(["a", "a", "b"], null), { asil: "a", ekler: ["b"] });
});

test("ek sorumlu sınırı aşılınca sessizce kırpılmıyor, hata", () => {
  const sinirda = Array.from({ length: EK_SORUMLU_SINIRI + 1 }, (_, i) => `k${i}`);
  assert.equal(sorumluDagilimi(sinirda, null).ekler.length, EK_SORUMLU_SINIRI);
  assert.throws(() => sorumluDagilimi([...sinirda, "fazla"], null), /en çok/);
});

test("ek sorumlu farkı: yerinde kalana dokunulmuyor", () => {
  assert.deepEqual(ekSorumluFarki(["a", "b"], ["b", "c"]), { cikacak: ["a"], girecek: ["c"] });
  assert.deepEqual(ekSorumluFarki([], []), { cikacak: [], girecek: [] });
});
