import assert from "node:assert/strict";
import test from "node:test";
import { goreliYonlendirme } from "../../lib/goreli-yonlendirme";

test("goreliYonlendirme: Location göreli, isteğin geldiği ad korunur (eskiden localhost:<port> mutlak adresi yazılıyordu)", () => {
  const r = goreliYonlendirme(new URL("http://localhost:3131/panel/hr/ucret?sekme=maaslar&ay=2026-11"));
  assert.equal(r.status, 307);
  assert.equal(r.headers.get("location"), "/panel/hr/ucret?sekme=maaslar&ay=2026-11");
  assert.equal(goreliYonlendirme("/panel/hr?sekme=departmanlar").headers.get("location"), "/panel/hr?sekme=departmanlar");
});

test("goreliYonlendirme: site dışına yönlendirmez", () => {
  for (const kotu of ["//kotu.site/x", "https://kotu.site", "/\\kotu.site", "panel"]) assert.throws(() => goreliYonlendirme(kotu));
});
