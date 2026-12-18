import assert from "node:assert/strict";
import test from "node:test";
import { buHaftaAraligi } from "@/lib/operasyon-termin";

test("bu hafta: bugünden pazara (hafta pazartesi başlar)", () => {
  assert.deepEqual(buHaftaAraligi("2026-12-03"), { bas: "2026-12-03", son: "2026-12-06" }); // perşembe
  assert.deepEqual(buHaftaAraligi("2026-11-30"), { bas: "2026-11-30", son: "2026-12-06" }); // pazartesi
  assert.deepEqual(buHaftaAraligi("2026-12-06"), { bas: "2026-12-06", son: "2026-12-06" }); // pazar: yalnızca bugün
  assert.deepEqual(buHaftaAraligi("2026-12-31"), { bas: "2026-12-31", son: "2027-01-03" }); // yıl dönümü
});

test("kısa termin: '5 Ara 2026'", async () => {
  const { kisaTermin } = await import("../../lib/operasyon-termin");
  assert.equal(kisaTermin("2026-12-05"), "5 Ara 2026");
  assert.equal(kisaTermin("2027-01-01"), "1 Oca 2027");
});
