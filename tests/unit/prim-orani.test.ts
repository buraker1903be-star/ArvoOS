import { strict as assert } from "node:assert";
import { it } from "node:test";
import { primOraniOku } from "../../lib/prim-orani";

it("prim oranı sıkı okunur: geçersiz yazı 0 değil null", () => {
  assert.equal(primOraniOku("2,5"), 2.5);
  assert.equal(primOraniOku("5"), 5);
  assert.equal(primOraniOku("100"), 100);
  assert.equal(primOraniOku("0"), 0);
  for (const kotu of ["abc", "", "101", "-1", "2,555", "1.000", null]) assert.equal(primOraniOku(kotu), null, String(kotu));
});
