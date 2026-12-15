import assert from "node:assert/strict";
import test from "node:test";
import { girisMarkasiKarari } from "@/lib/takip-markasi";
import { logoAdresiMi } from "@/lib/kurum-logo-adresi";

/* Takip portalı girişinin sol üstü (15.12.2026): marka yalnızca doğrulanmış özel alan adıyla açılır. */
const satir = (ek: Partial<Parameters<typeof girisMarkasiKarari>[0] & object> = {}) => ({
  name: "Kurum", logo_url: "https://cdn.kurum.com/logo.png", logo_acik_url: "https://cdn.kurum.com/logo-beyaz.png", ozel_alan_adi: true, ...ek,
});

test("doğrulanmış alan adı → kurum markası, logolar korunur", () => {
  assert.deepEqual(girisMarkasiKarari(satir(), logoAdresiMi), { tur: "kurum", ad: "Kurum", logo: "https://cdn.kurum.com/logo.png", acikLogo: "https://cdn.kurum.com/logo-beyaz.png" });
});

test("doğrulanmamış, bilinmeyen ya da okunamayan → yalnızca ArvoOS (kurum adı tek başına yetmez)", () => {
  for (const ozel of [false, null]) assert.deepEqual(girisMarkasiKarari(satir({ ozel_alan_adi: ozel }), logoAdresiMi), { tur: "arvoos" });
  assert.deepEqual(girisMarkasiKarari(null, logoAdresiMi), { tur: "arvoos" });
});

test("logo yoksa ya da adres uygun değilse kurum adı metin olarak kalır", () => {
  assert.deepEqual(girisMarkasiKarari(satir({ logo_url: null, logo_acik_url: "javascript:alert(1)" }), logoAdresiMi), { tur: "kurum", ad: "Kurum", logo: null, acikLogo: null });
});
