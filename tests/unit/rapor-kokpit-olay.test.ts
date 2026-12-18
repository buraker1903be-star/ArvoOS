import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { kokpitModeli, type KokpitSozlesmesi, type KokpitTalebi } from "../../lib/rapor-kokpit";
import { kayipTarihleri } from "../../lib/rapor-crm";
import type { Donem } from "../../lib/rapor-donemi";

/* RPR-00 kazanım ve kayıp OLAY TARİHİYLE (10.12.2026, son kabul turu; RPR-02 ile aynı kural). */
const ARALIK: Donem = { startKey: "2026-12-01", endKey: "2026-12-31", key: "bu_ay" };
const KASIM: Donem = { startKey: "2026-11-01", endKey: "2026-11-30", key: "ozel" };
const talep = (o: Partial<KokpitTalebi>): KokpitTalebi => ({
  id: "t1", stage: "won", estimated_value: 0, source: null, lost_reason: null,
  created_at: "2026-10-05T09:00:00Z", updated_at: "2026-10-05T09:00:00Z", ...o,
});
const sozlesme = (o: Partial<KokpitSozlesmesi>): KokpitSozlesmesi => ({
  id: "s1", opportunity_id: "t1", amount: 100_000, status: "signed", signed_at: "2026-11-10T09:00:00Z", created_at: "2026-11-09T09:00:00Z", ...o,
});
const kur = (donem: Donem, opportunities: KokpitTalebi[], contracts: KokpitSozlesmesi[], kayipAni?: Map<string, string>) => kokpitModeli({
  donem, opportunities, proposals: [], contracts, transactions: [], costItems: [], accountEntries: [], sozlesmeMaliyetleri: [], kayipAni,
});

describe("RPR-00 kazanım ve kayıp olay tarihiyle", () => {
  it("kazanım ilk imza ayında; talep sonradan düzenlenince ay KAYMAZ", () => {
    const s = [sozlesme({})];
    const once = kur(KASIM, [talep({})], s);
    const duzenlendi = kur(KASIM, [talep({ updated_at: "2026-12-08T09:00:00Z" })], s);
    assert.equal(once.sales, 1);
    assert.equal(duzenlendi.sales, 1, "Kasım kazanımı Kasım'da kalır");
    assert.equal(kur(ARALIK, [talep({ updated_at: "2026-12-08T09:00:00Z" })], s).sales, 0, "düzenleme ayına (Aralık) taşınmaz");
    const kasimSerisi = (m: ReturnType<typeof kur>) => m.months.find((a) => a.key === "2026-11")?.sales;
    assert.equal(kasimSerisi(kur(ARALIK, [talep({ updated_at: "2026-12-08T09:00:00Z" })], s)), 1);
  });

  it("dönemsel müşterinin tekrar sözleşmesi kazanım değil, ayrıca sayılır; satış tutarında var", () => {
    const s = [sozlesme({ id: "a", signed_at: "2025-04-03T09:00:00Z" }), sozlesme({ id: "b", signed_at: "2026-12-03T09:00:00Z", amount: 50_000 })];
    const m = kur(ARALIK, [talep({ created_at: "2025-01-01T09:00:00Z" })], s);
    assert.deepEqual([m.sales, m.tekrarImzaTalep, m.salesValue], [0, 1, 50_000]);
  });

  it("imza tarihli sözleşmesi olmayan kazanılmış talep hiçbir döneme yazılmaz, tarihsiz sayılır", () => {
    const m = kur(ARALIK, [talep({ created_at: "2026-11-20T09:00:00Z", updated_at: "2026-12-04T09:00:00Z" })], []);
    assert.deepEqual([m.sales, m.kazanimTarihsiz], [0, 1]);
  });

  it("kayıp müşterinin son reddi tarihinde; düzenleme kaymaz; tarihsiz kayıp ayrı", () => {
    const kayipAni = kayipTarihleri([{ opportunity_id: "k", status: "archived", archive_reason: "rejected", customer_responded_at: "2026-11-15T09:00:00Z", created_at: "2026-11-01T09:00:00Z" }]);
    const kayip = talep({ id: "k", stage: "lost", updated_at: "2026-12-09T09:00:00Z" });
    assert.equal(kur(KASIM, [kayip], [], kayipAni).lost.length, 1);
    assert.equal(kur(ARALIK, [kayip], [], kayipAni).lost.length, 0);
    const elle = talep({ id: "e", stage: "lost", created_at: "2026-11-20T09:00:00Z", updated_at: "2026-12-09T09:00:00Z" });
    const m = kur(ARALIK, [elle], [], kayipAni);
    assert.deepEqual([m.lost.length, m.kayipTarihsiz], [0, 1]);
  });

  it("huni talebin açılışına göre: önceki ay açılıp bu ay kazanılan talep hunide yok, dönem kazanımında var", () => {
    const m = kur(ARALIK, [talep({ created_at: "2026-11-14T09:00:00Z" })], [sozlesme({ signed_at: "2026-12-04T09:00:00Z" })]);
    assert.deepEqual([m.huniSatis.length, m.sales], [0, 1]);
  });
});
