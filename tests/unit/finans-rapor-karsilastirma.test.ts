import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { finansModeli, finansSayfalari, type FinansHareketi } from "../../lib/rapor-finans";
import type { Donem } from "../../lib/rapor-donemi";

/*
  RPR-04 Finansal Performans eklentileri (08.12.2026):
  - "Hizmet maliyeti" özeti genel gidere girmez (iş maliyetiyle çift sayım),
  - satış faturası, gerçekleşen iş maliyeti ve tedarikçi ödemesi ayrı
    ölçüt; ciroya ve net sonuca eklenmez,
  - Aylık/Yıllık karşılaştırma ve Excel'deki karşılaştırma sekmesi
    ekranla aynı modelden.
*/
const ARALIK: Donem = { startKey: "2026-12-01", endKey: "2026-12-31", key: "bu_ay" };
const YIL: Donem = { startKey: "2026-01-01", endKey: "2026-12-31", key: "bu_yil" };
const BUGUN = "2026-12-08";
const h = (o: Partial<FinansHareketi>): FinansHareketi => ({
  transaction_type: "income", status: "paid", amount: 0, category: null, title: "K", counterparty: null,
  due_date: null, paid_at: null, created_at: "2026-12-02T09:00:00Z", ...o,
});
const girdi = {
  bugun: BUGUN,
  hareketler: [
    h({ amount: 100000, paid_at: "2026-12-03T09:00:00Z" }),
    h({ amount: 70000, paid_at: "2026-11-03T09:00:00Z" }),
    h({ amount: 40000, paid_at: "2025-12-05T09:00:00Z" }),
    h({ amount: 99999, paid_at: "2025-12-20T09:00:00Z" }), // eşdeğer günden (8 Ara) sonra: aylık karşılaştırmaya girmez
    h({ transaction_type: "expense", amount: 20000, category: "Kira", paid_at: "2026-12-04T09:00:00Z" }),
    h({ transaction_type: "expense", amount: 30000, category: "Hizmet maliyeti", paid_at: "2026-12-04T09:00:00Z" }),
  ],
  maliyetler: [
    { amount: 30000, status: "paid", cost_date: "2026-12-04", category: "Dış hizmet" },
    { amount: 15000, status: "planned", cost_date: "2026-12-05", category: "Baskı" },
  ],
  kasaHareketleri: [
    { entry_type: "credit", source_type: "payment", amount: 50000, transaction_date: "2026-12-06" },
    { entry_type: "debit", source_type: "adjustment", amount: 5000, transaction_date: "2026-12-07" },
  ],
  faturalar: [
    { belge_tarihi: "2026-12-01", toplam: 120000, para_birimi: "TRY" },
    { belge_tarihi: "2026-12-02", toplam: 999, para_birimi: "USD" },
  ],
  tedarikciOdemeleri: [{ odeme_tarihi: "2026-12-05", tutar: 10000 }],
};

describe("RPR-04 ayrı ölçütler", () => {
  const m = finansModeli({ donem: ARALIK, ...girdi });
  it("Hizmet maliyeti özeti genel gidere girmez", () => {
    assert.equal(m.gider, 20000);
    assert.equal(m.isMaliyeti, 30000);
    assert.equal(m.netSonuc, 100000 - 20000 - 30000);
  });
  it("satış faturası, gerçekleşen maliyet ve tedarikçi ödemesi ayrı; TRY dışı fatura toplanmaz", () => {
    assert.equal(m.satisFaturasi, 120000);
    assert.equal(m.satisFaturasiAdet, 1);
    assert.equal(m.isMaliyetiGerceklesen, 45000);
    assert.equal(m.tedarikciOdemesi, 10000);
    assert.equal(m.tahsilatReferansi, 45000);
    assert.equal(m.gelir, 100000, "ciro mevcut tanımında");
  });
  it("aylık: önceki ay ve geçen yıl aynı ay, devam eden ayda eşdeğer güne kadar", () => {
    assert.equal(m.karsilastirma.gorunum, "aylik");
    if (m.karsilastirma.gorunum !== "aylik") return;
    const ciro = m.karsilastirma.satirlar.find((s) => s.anahtar === "ciro")!;
    assert.deepEqual([ciro.bu, ciro.oncekiAy, ciro.gecenYil], [100000, 70000, 40000]);
    const tahsilat = m.karsilastirma.satirlar.find((s) => s.anahtar === "tahsilat")!;
    assert.equal(tahsilat.bu, 45000);
    const genel = m.karsilastirma.satirlar.find((s) => s.anahtar === "genelGider")!;
    assert.equal(genel.bu, 20000);
  });
  it("Excel karşılaştırma sekmesi ekranla aynı sayılar (lira)", () => {
    const s = finansSayfalari({ model: m, donemEtiket: "Bu ay" });
    const k = s[s.length - 1];
    assert.equal(k.ad, "Aylık Aralık 2026");
    const ciro = k.satirlar.find((r) => r[0] === "Dönem geliri (ödenmiş gelir)")!;
    assert.deepEqual(ciro.slice(1, 3).concat([ciro[4]]), [1000, 700, 400]);
  });
});

describe("RPR-04 yıllık görünüm", () => {
  const m = finansModeli({ donem: YIL, ...girdi });
  it("bu yıl seçilince yıllık; önceki yıl eşdeğer güne kadar", () => {
    assert.equal(m.karsilastirma.gorunum, "yillik");
    if (m.karsilastirma.gorunum !== "yillik") return;
    assert.equal(m.karsilastirma.oncekiBitis, "2025-12-08");
    const ciro = m.karsilastirma.satirlar.find((s) => s.anahtar === "ciro")!;
    assert.equal(ciro.aylar.length, 12);
    assert.equal(ciro.toplam, 170000);
    assert.equal(ciro.oncekiToplam, 40000);
    assert.equal(ciro.aylar[11].bu, 100000);
  });
  it("görünüm adresten zorlanabilir (bu ay + yıllık)", () => {
    const y = finansModeli({ donem: ARALIK, ...girdi, gorunum: "yillik" });
    assert.equal(y.karsilastirma.gorunum, "yillik");
    const s = finansSayfalari({ model: y, donemEtiket: "Bu ay" });
    assert.equal(s[s.length - 1].ad, "Yıllık 2026");
  });
});
