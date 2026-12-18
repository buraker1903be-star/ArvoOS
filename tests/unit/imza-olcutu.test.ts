import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { imzaDonemde, imzaTarihiEksik, imzaEksikSatirlari } from "../../lib/imza-olcutu";
import { aralikYuklemi, type Donem } from "../../lib/rapor-donemi";

/*
  İMZA ÖLÇÜTÜ ORTAK KURALI (10.12.2026). Önizlemedeki demo kurumun Kasım 2026
  verisiyle aynı biçim: iki imzalı sözleşmenin imza tarihi boş (₺12.000 TRY,
  2.400 USD). Eskiden ikisi de oluşturma tarihiyle Kasım toplamına giriyordu.
*/
const KASIM: Donem = { startKey: "2026-11-01", endKey: "2026-11-30", key: "ozel" };
const ARALIK: Donem = { startKey: "2026-12-01", endKey: "2026-12-31", key: "bu_ay" };
const s = (o: Partial<{ status: string; signed_at: string | null; created_at: string; amount: number; currency: string }>) => ({
  status: "signed", signed_at: "2026-11-10T09:00:00Z", created_at: "2026-11-05T09:00:00Z", amount: 100_000, currency: "TRY", ...o,
});
const KAYITLAR = [
  s({ amount: 500_000 }),
  s({ signed_at: null, amount: 1_200_000 }),
  s({ signed_at: null, amount: 240_000, currency: "USD" }),
  s({ status: "sent", signed_at: null, amount: 9_999_000 }),
];

describe("imza ölçütü — ortak kural", () => {
  it("imza tarihi eksik sözleşme hiçbir döneme yazılmaz", () => {
    const aralikta = aralikYuklemi(KASIM);
    assert.equal(KAYITLAR.filter((c) => imzaDonemde(c, aralikta)).length, 1);
  });

  it("Kasım farkı: ayrı satırda TRY ₺12.000 ve 2.400 USD; eski toplam = yeni + eksik", () => {
    const e = imzaTarihiEksik(KAYITLAR, KASIM);
    assert.deepEqual(e, { adet: 2, satirlar: [{ paraBirimi: "TRY", adet: 1, tutar: 1_200_000 }, { paraBirimi: "USD", adet: 1, tutar: 240_000 }] });
    const aralikta = aralikYuklemi(KASIM);
    const yeniTry = KAYITLAR.filter((c) => c.currency === "TRY" && imzaDonemde(c, aralikta)).reduce((t, c) => t + c.amount, 0);
    const eskiTry = KAYITLAR.filter((c) => c.currency === "TRY" && ["signed", "completed"].includes(c.status) && aralikta(c.signed_at ?? c.created_at)).reduce((t, c) => t + c.amount, 0);
    assert.equal(yeniTry + e.satirlar[0].tutar, eskiTry);
  });

  it("oluşturma tarihi başka dönemdeyse o dönemin listesinde değil", () => {
    assert.equal(imzaTarihiEksik(KAYITLAR, ARALIK).adet, 0);
  });

  it("Excel satırları: adet her zaman, tutar para birimi başına", () => {
    const r = imzaEksikSatirlari(imzaTarihiEksik(KAYITLAR, KASIM));
    assert.equal(r.length, 3);
    assert.deepEqual(r[1], ["İmza tarihi eksik — tutar (TRY)", { deger: 12_000, bicim: "para" }]);
    assert.deepEqual(r[2], ["İmza tarihi eksik — tutar (USD)", { deger: 2_400, bicim: "sayi" }]);
    assert.equal(imzaEksikSatirlari(undefined).length, 1);
  });
});
