import assert from "node:assert/strict";
import test from "node:test";
import { kopru } from "../../scripts/onizleme/client";

/*
  Önizleme tarayıcı köprüsü (scripts/onizleme/client.ts). 14.12.2026:
  WebKit/https kabulünde "Unhandled Promise Rejection: TypeError: Load
  failed" — sayfa geçişinde yanıt başlığı gelip gövde iptal edilince
  yanit.json() fırlatıyordu ve mesaj yoklaması bunu yakalamıyordu. Gerçek
  Supabase istemcisi gibi ağ hatası FIRLATILMAZ, `error` alanına yazılır.
*/
const asil = globalThis.fetch;

test("gövde okuması düşerse köprü fırlatmaz, error döner", async (t) => {
  t.after(() => { globalThis.fetch = asil; });
  globalThis.fetch = (async () => ({ ok: true, status: 200, json: async () => { throw new TypeError("Load failed"); } })) as unknown as typeof fetch;
  const r = await kopru({ tur: "from" });
  assert.deepEqual(r, { data: null, error: { message: "Load failed", code: "" }, count: null });
});

test("fetch düşerse ve 502 dönerse de error döner", async (t) => {
  t.after(() => { globalThis.fetch = asil; });
  globalThis.fetch = (async () => { throw new TypeError("Load failed"); }) as unknown as typeof fetch;
  assert.equal((await kopru({})).error.message, "Load failed");
  globalThis.fetch = (async () => ({ ok: false, status: 502, json: async () => ({}) })) as unknown as typeof fetch;
  assert.equal((await kopru({})).error.code, "502");
});
