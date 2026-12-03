import assert from "node:assert/strict";
import test from "node:test";
import { logoAdresiMi } from "@/lib/kurum-logo-adresi";

test("menüde çizilecek logo adresi: https, kendi yol, resim veri adresi", () => {
  assert.ok(logoAdresiMi("https://cdn.kurum.com/logo.png"));
  assert.ok(logoAdresiMi("/brand/x.png"));
  assert.ok(logoAdresiMi("data:image/svg+xml;base64,PHN2Zz4="));
  for (const kotu of [null, undefined, "", "http://kurum.com/logo.png", "javascript:alert(1)", "//kotu.com/x.png", "data:text/html;base64,PGI+", "logo.png"]) {
    assert.equal(logoAdresiMi(kotu), false, String(kotu));
  }
});
