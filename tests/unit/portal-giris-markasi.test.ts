import assert from "node:assert/strict";
import test from "node:test";
import { girisMarkasiKarari } from "@/lib/takip-markasi";
import { logoAdresiMi } from "@/lib/kurum-logo-adresi";

/* Takip portalı girişinin sol üstü (15.12.2026): marka yalnızca doğrulanmış özel alan adıyla açılır. */
const satir = (ek: Partial<Parameters<typeof girisMarkasiKarari>[0] & object> = {}) => ({
  name: "Kurum", logo_acik_url: "https://cdn.kurum.com/logo-beyaz.png", ozel_alan_adi: true, ...ek,
});

test("doğrulanmış alan adı → kurumun ters logosu", () => {
  assert.deepEqual(girisMarkasiKarari(satir(), logoAdresiMi), { tur: "kurum", ad: "Kurum", tersLogo: "https://cdn.kurum.com/logo-beyaz.png" });
});

test("doğrulanmamış, bilinmeyen ya da okunamayan → yalnızca ArvoOS (kurum adı tek başına yetmez)", () => {
  for (const ozel of [false, null]) assert.deepEqual(girisMarkasiKarari(satir({ ozel_alan_adi: ozel }), logoAdresiMi), { tur: "arvoos" });
  assert.deepEqual(girisMarkasiKarari(null, logoAdresiMi), { tur: "arvoos" });
});

test("ters logo yoksa ya da adresi uygun değilse kurum adı metin olarak kalır (renkli logo kullanılmaz)", () => {
  for (const ters of [null, "javascript:alert(1)"]) {
    assert.deepEqual(girisMarkasiKarari(satir({ logo_acik_url: ters }), logoAdresiMi), { tur: "kurum", ad: "Kurum", tersLogo: null });
  }
});
