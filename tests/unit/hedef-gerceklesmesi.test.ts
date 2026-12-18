import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { hedefGerceklesmesi, type HedefSozlesmesi } from "../../lib/hedef-gerceklesmesi";
import type { Donem } from "../../lib/rapor-donemi";

const ARALIK: Donem = { startKey: "2026-12-01", endKey: "2026-12-31", key: "ay" };
const s = (k: Partial<HedefSozlesmesi>): HedefSozlesmesi => ({ status: "signed", signed_at: "2026-12-05T10:00:00Z", amount: 100_00, currency: "TRY", imza_temsilcisi_id: "aylin", ...k });

describe("hedef gerçekleşmesi (imza anındaki temsilci)", () => {
  it("satış imza anındaki temsilciye yazılır", () => {
    const r = hedefGerceklesmesi([s({}), s({ amount: 50_00 }), s({ imza_temsilcisi_id: "bora" })], ARALIK);
    assert.deepEqual(r.kisi.get("aylin"), { adet: 2, tutar: 150_00 });
    assert.deepEqual(r.kisi.get("bora"), { adet: 1, tutar: 100_00 });
  });
  it("temsilcisi kayıtlı olmayan sözleşme kimseye yazılmaz, ayrıca sayılır", () => {
    const r = hedefGerceklesmesi([s({ imza_temsilcisi_id: null, amount: 70_00 })], ARALIK);
    assert.equal(r.kisi.size, 0);
    assert.deepEqual(r.dogrulanamayan, { adet: 1, tutar: 70_00 });
  });
  it("dövizli sözleşme TL hedefe sayılmaz", () => {
    const r = hedefGerceklesmesi([s({ currency: "USD" })], ARALIK);
    assert.equal(r.kisi.size, 0);
    assert.equal(r.dovizli, 1);
  });
  it("imza tarihi boş ya da dönem dışıysa sayılmaz; taslak sayılmaz", () => {
    const r = hedefGerceklesmesi([s({ signed_at: null }), s({ signed_at: "2026-11-30T12:00:00Z" }), s({ status: "draft" })], ARALIK);
    assert.equal(r.kisi.size, 0);
    assert.equal(r.dogrulanamayan.adet, 0);
  });
  it("Türkiye günüyle: 30 Kasım 21:30 UTC Aralık'a düşer", () => {
    const r = hedefGerceklesmesi([s({ signed_at: "2026-11-30T21:30:00Z" })], ARALIK);
    assert.deepEqual(r.kisi.get("aylin"), { adet: 1, tutar: 100_00 });
  });
});
