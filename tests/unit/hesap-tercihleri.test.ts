import assert from "node:assert/strict";
import test from "node:test";
import { tasimaliCoz, tercihDegisikligi, VARSAYILAN_HESAP_TERCIHLERI } from "@/lib/hesap-tercihleri";

test("hesap tercihleri: satır önce, yoksa eski Panelim değeri, o da yoksa varsayılan", () => {
  assert.deepEqual(tasimaliCoz(null, null), VARSAYILAN_HESAP_TERCIHLERI);
  // Eski "Sıkı" Kompakt oldu; eski "Rahat"/"Standart" Rahat.
  assert.deepEqual(tasimaliCoz(null, { tema: "dark", yogunluk: "siki" }), { tema: "dark", dil: "tr", tablo: "kompakt" });
  assert.equal(tasimaliCoz(null, { yogunluk: "rahat" }).tablo, "rahat");
  assert.deepEqual(tasimaliCoz({ tema: "light", dil: "en", tablo: "rahat" }, { tema: "dark", yogunluk: "siki" }), { tema: "light", dil: "en", tablo: "rahat" });
  // Bozuk değer okunmaz.
  assert.deepEqual(tasimaliCoz({ tema: "mor", dil: "de", tablo: "x" }, null), { dil: "tr", tablo: "rahat" });
});

test("hesap tercihleri: formdan yalnızca geçerli alanlar yazılır", () => {
  assert.deepEqual(tercihDegisikligi({ tema: "system", dil: "en", tablo: "kompakt" }), { tema: "system", dil: "en", tablo: "kompakt" });
  assert.deepEqual(tercihDegisikligi({ tema: "mor", dil: 1, tablo: "siki" }), {});
});
