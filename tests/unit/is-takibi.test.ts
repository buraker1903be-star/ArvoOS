import { test } from "node:test";
import assert from "node:assert/strict";
import { erisimKipleriHaritasi } from "@/lib/is-takibi";

test("erişim kipleri haritası: tam ve takip okunur", () => {
  const harita = erisimKipleriHaritasi([{ workflow_id: "a", kip: "tam" }, { workflow_id: "b", kip: "takip" }]);
  assert.equal(harita.get("a"), "tam");
  assert.equal(harita.get("b"), "takip");
  assert.equal(harita.size, 2);
});

test("erişim kipleri haritası: tanımsız kip ve bozuk satır yazma hakkı vermez", () => {
  const harita = erisimKipleriHaritasi([{ workflow_id: "a", kip: "yonetici" }, null, { kip: "tam" }, { workflow_id: 5, kip: "tam" }]);
  assert.equal(harita.size, 0);
  assert.equal(erisimKipleriHaritasi(null).size, 0);
  assert.equal(erisimKipleriHaritasi({ workflow_id: "a", kip: "tam" }).size, 0);
});
