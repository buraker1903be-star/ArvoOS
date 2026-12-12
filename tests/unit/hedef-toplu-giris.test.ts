import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { topluDegisiklikler } from "../../lib/personel-hedefi";
import { kapsamDisiSozlesmeler, hedefGerceklesmesi, type HedefSozlesmesi } from "../../lib/hedef-gerceklesmesi";
import type { Donem } from "../../lib/rapor-donemi";

describe("toplu hedef girişi: yalnızca değişen satırlar", () => {
  const mevcut = new Map([["aylin", 150_000_00], ["kerem", 90_000_00]]);
  it("boş kutu mevcut hedefi korur, aynı tutar değişiklik sayılmaz", () => {
    const r = topluDegisiklikler(mevcut, [["aylin", ""], ["kerem", "90.000"], ["bora", "   "]]);
    assert.deepEqual(r, { degisen: [], gecersiz: [] });
  });
  it("değişen ve yeni hedefler önceki değeriyle döner (Türkçe yazım)", () => {
    const r = topluDegisiklikler(mevcut, [["aylin", "200.000"], ["bora", "150.000,00"], ["kerem", "90.000,00"]]);
    assert.deepEqual(r.degisen, [
      { employeeId: "aylin", onceki: 150_000_00, tutar: 200_000_00 },
      { employeeId: "bora", onceki: null, tutar: 150_000_00 },
    ]);
    assert.deepEqual(r.gecersiz, []);
  });
  it("sıfır geçerli bir hedeftir, geçersiz yazım ayrı döner", () => {
    const r = topluDegisiklikler(mevcut, [["bora", "0"], ["aylin", "abc"], ["kerem", "-5"]]);
    assert.deepEqual(r.degisen, [{ employeeId: "bora", onceki: null, tutar: 0 }]);
    assert.deepEqual(r.gecersiz, ["aylin", "kerem"]);
  });
});

describe("hesaplama kapsamı dışındaki sözleşmeler", () => {
  const ARALIK: Donem = { startKey: "2026-12-01", endKey: "2026-12-31", key: "ay" };
  const s = (id: string, k: Partial<HedefSozlesmesi>) => ({ id, status: "signed", signed_at: "2026-12-05T10:00:00Z", amount: 100_00, currency: "TRY", imza_temsilcisi_id: "aylin", ...k });
  const liste = [
    s("tl", {}),
    s("dogrulanamayan", { imza_temsilcisi_id: null }),
    s("usd", { currency: "USD" }),
    s("usd-temsilcisiz", { currency: "EUR", imza_temsilcisi_id: null }),
    s("kasim", { imza_temsilcisi_id: null, signed_at: "2026-11-20T10:00:00Z" }),
  ];
  it("liste, sayımla aynı ölçütten çıkar", () => {
    const r = kapsamDisiSozlesmeler(liste, ARALIK);
    assert.deepEqual(r.dogrulanamayan.map((c) => c.id), ["dogrulanamayan"]);
    assert.deepEqual(r.dovizli.map((c) => c.id), ["usd", "usd-temsilcisiz"]);
    const sayim = hedefGerceklesmesi(liste, ARALIK);
    assert.equal(sayim.dogrulanamayan.adet, r.dogrulanamayan.length);
    assert.equal(sayim.dovizli, r.dovizli.length);
  });
});
