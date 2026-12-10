import assert from "node:assert/strict";
import test from "node:test";
import { eskiIkAdresi, primMatrahiGorur, primTumunuGorur, ucretSekmeleri, ucretSekmesiCoz } from "../../lib/ik-sekmeleri";

test("her ücret sekmesi kendi yetkisiyle görünür; prim hesaplama herkese (kendi satırları)", () => {
  assert.deepEqual(ucretSekmeleri(new Set()), ["prim-hesaplama"]);
  assert.deepEqual(ucretSekmeleri(new Set(["hr.hakedis.yonet"])), ["hakedisler", "prim-hesaplama"]);
  assert.deepEqual(ucretSekmeleri(new Set(["hr.maas.yonet", "hr.hakedis.yonet", "hr.prim.kural.yonet"])), ["maaslar", "hakedisler", "prim-kurallari", "prim-hesaplama"]);
  assert.equal(primTumunuGorur(new Set()), false);
  assert.equal(primTumunuGorur(new Set(["hr.prim.gor"])), true);
});

test("prim matrahı yalnızca finansal role: dökümü görmek yetmez", () => {
  assert.equal(primMatrahiGorur(new Set(["hr.prim.gor"])), false);
  assert.equal(primMatrahiGorur(new Set()), false);
  assert.equal(primMatrahiGorur(new Set(["hr.prim.gor", "hr.prim.onayla"])), true);
  assert.equal(primMatrahiGorur(new Set(["hr.hakedis.yonet"])), true);
  assert.equal(primMatrahiGorur(new Set(["hr.maas.yonet"])), true);
});

test("yetkisiz sekme istenirse null (404), istenmezse ilk görünen", () => {
  const g = ucretSekmeleri(new Set(["hr.hakedis.yonet"]));
  assert.equal(ucretSekmesiCoz(undefined, g), "hakedisler");
  assert.equal(ucretSekmesiCoz("maaslar", g), null);
  assert.equal(ucretSekmesiCoz("prim-hesaplama", g), "prim-hesaplama");
});

test("eski adresler yeni sekmeye dönem/durumu koruyarak gider", () => {
  assert.equal(eskiIkAdresi("departmanlar", {}), "/panel/hr?sekme=departmanlar");
  assert.equal(eskiIkAdresi("maaslar", { ay: "2026-11-01" }), "/panel/hr/ucret?sekme=maaslar&ay=2026-11-01");
  assert.equal(eskiIkAdresi("hakedisler", { durum: "odendi" }), "/panel/hr/ucret?sekme=hakedisler&durum=odendi");
  assert.equal(eskiIkAdresi("hakedisler", {}), "/panel/hr/ucret?sekme=hakedisler");
});
