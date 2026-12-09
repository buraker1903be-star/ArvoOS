import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  birimde, dovizBirimleri, dovizKirilimi, dovizSayfasi, dovizSekmesiyle, dovizYaz, paraBirimi,
} from "../../lib/rapor-para-birimi";
import { finansModeli, HIZMET_MALIYETI_OZETI, type FinansHareketi, type MaliyetKalemi } from "../../lib/rapor-finans";
import { kokpitModeli } from "../../lib/rapor-kokpit";
import { TUM_YETKILER } from "../../lib/yetkiler";
import type { Donem } from "../../lib/rapor-donemi";

/*
  Raporlarda para birimi (09.12.2026). Eskiden USD sözleşme, teklif ve
  hareket tutarları ₺ toplamlarına doğrudan ekleniyordu. Kural: TRY
  toplamına yalnızca TRY girer; her döviz kendi satırında, KURA
  ÇEVRİLMEDEN (doğrulanmış bir kur kuralı yok). Bu dosya yardımcıları,
  "Hizmet maliyeti bir kez düşülür" kuralını ve cari hareket RLS'inin
  varsayılan rollerinin katalogla aynı kaldığını sabitliyor.
*/

const EKIM: Donem = { startKey: "2026-10-01", endKey: "2026-10-31", key: "bu_ay" };

describe("para birimi yardımcıları", () => {
  it("boş ve küçük harfli birimi TRY/büyük harfe indirger", () => {
    assert.equal(paraBirimi(null), "TRY");
    assert.equal(paraBirimi(""), "TRY");
    assert.equal(paraBirimi("usd"), "USD");
  });

  it("döviz listesi TRY'yi dışlar, tekilleştirir ve sıralar", () => {
    assert.deepEqual(dovizBirimleri([{ pb: "usd" }, { pb: null }, { pb: "TRY" }], [{ pb: "EUR" }, { pb: "USD" }]), ["EUR", "USD"]);
  });

  it("birimde süzgeci boş birimi TRY sayar", () => {
    const satirlar = [{ pb: null, n: 1 }, { pb: "TRY", n: 2 }, { pb: "USD", n: 3 }];
    assert.deepEqual(birimde(satirlar, (s) => s.pb, "TRY").map((s) => s.n), [1, 2]);
    assert.deepEqual(birimde(satirlar, (s) => s.pb, "USD").map((s) => s.n), [3]);
  });

  it("kırılım her dövizi kendi modeliyle kurar, boş ölçütü atar", () => {
    const tutarlar: Record<string, number> = { USD: 125_000, EUR: 0 };
    const satirlar = dovizKirilimi(["EUR", "USD"], (b) => ({ tutar: tutarlar[b] }), (m) => [
      { olcut: "Satış", adet: m.tutar ? 1 : 0, tutar: m.tutar },
    ]);
    assert.deepEqual(satirlar, [{ olcut: "Satış", paraBirimi: "USD", adet: 1, tutar: 125_000 }]);
  });

  it("ekran yazımı birimi taşır, ₺ işareti kullanmaz", () => {
    assert.equal(dovizYaz(125_000, "USD"), "1.250,00 USD");
    assert.equal(dovizYaz(null, "Karışık"), "—");
  });

  it("Excel döviz sekmesi yalnızca döviz satırı varsa eklenir ve kuruşu taşır", () => {
    assert.equal(dovizSayfasi([]), null);
    const sayfalar = dovizSekmesiyle([], [{ olcut: "Satış", paraBirimi: "USD", adet: 1, tutar: 125_050 }]);
    assert.equal(sayfalar.length, 1);
    assert.equal(sayfalar[0].ad, "Döviz");
    assert.equal(dovizSekmesiyle([], []).length, 0);
    assert.ok(JSON.stringify(sayfalar[0]).includes("1250.5"));
  });
});

const hareket = (o: Partial<FinansHareketi>): FinansHareketi => ({
  transaction_type: "expense", status: "paid", amount: 100_000, category: "Kira",
  title: "Kayıt", counterparty: null, due_date: null,
  paid_at: "2026-10-10T09:00:00Z", created_at: "2026-10-01T09:00:00Z", ...o,
});
const maliyet = (o: Partial<MaliyetKalemi> = {}): MaliyetKalemi => ({
  amount: 300_000, status: "paid", cost_date: "2026-10-12", category: "Tedarikçi", ...o,
});

describe("hizmet maliyeti net sonuçtan bir kez düşülür", () => {
  /* Sözleşmenin maliyet kalemleri (300.000 kuruş, ödenmiş) finans
     hareketlerine "Hizmet maliyeti" kategorili tek bir özet satırıyla da
     yansıyor (syncContractCostSummary). Aynı para iki kez düşülürse net
     sonuç 600.000 eksik çıkardı. */
  const hareketler = [
    hareket({ transaction_type: "income", category: "Danışmanlık", amount: 1_000_000 }),
    hareket({ amount: 100_000 }),
    hareket({ category: HIZMET_MALIYETI_OZETI, amount: 300_000 }),
  ];

  it("finansal performans: özet genel gidere girmez, iş maliyetinde bir kez", () => {
    const m = finansModeli({ donem: EKIM, bugun: "2026-10-24", hareketler, maliyetler: [maliyet()] });
    assert.equal(m.gider, 100_000);
    assert.equal(m.isMaliyeti, 300_000);
    assert.equal(m.toplamCikis, 400_000);
    assert.equal(m.netSonuc, 600_000);
  });

  it("aylık karşılaştırmanın genel gider satırı da özeti dışlar", () => {
    const m = finansModeli({ donem: EKIM, bugun: "2026-10-24", hareketler, maliyetler: [maliyet()], gorunum: "aylik" });
    const gider = m.karsilastirma.satirlar.find((s) => s.anahtar === "genelGider");
    const isMaliyeti = m.karsilastirma.satirlar.find((s) => s.anahtar === "isMaliyeti");
    assert.ok(gider && "bu" in gider && isMaliyeti && "bu" in isMaliyeti);
    assert.equal(gider.bu, 100_000);
    assert.equal(isMaliyeti.bu, 300_000);
  });

  it("kokpit: net nakit hareketi = tahsilat − ödenmiş iş maliyeti − genel gider (özet hariç)", () => {
    const m = kokpitModeli({
      donem: EKIM, opportunities: [], proposals: [], contracts: [],
      transactions: [
        { transaction_type: "expense", status: "paid", amount: 100_000, category: "Kira", paid_at: "2026-10-10T09:00:00Z", created_at: "2026-10-01T09:00:00Z" },
        { transaction_type: "expense", status: "paid", amount: 300_000, category: HIZMET_MALIYETI_OZETI, paid_at: "2026-10-10T09:00:00Z", created_at: "2026-10-01T09:00:00Z" },
      ],
      costItems: [{ contract_id: "s1", amount: 300_000, status: "paid", cost_date: "2026-10-12" }],
      accountEntries: [{ entry_type: "credit", source_type: "payment", amount: 1_000_000, transaction_date: "2026-10-15" }],
      sozlesmeMaliyetleri: [],
    });
    assert.equal(m.paidJobCost, 300_000);
    assert.equal(m.operatingExpense, 100_000);
    assert.equal(m.realizedProfit, 600_000);
  });
});

describe("finans modeli para birimine göre süzer", () => {
  it("satış faturası yalnızca kendi biriminin modeline girer", () => {
    const faturalar = [
      { belge_tarihi: "2026-10-05", toplam: 500_000, para_birimi: "TRY" },
      { belge_tarihi: "2026-10-06", toplam: 70_000, para_birimi: "usd" },
    ];
    const tl = finansModeli({ donem: EKIM, bugun: "2026-10-24", hareketler: [], maliyetler: [], faturalar, gorunum: "aylik" });
    const usd = finansModeli({ donem: EKIM, bugun: "2026-10-24", hareketler: [], maliyetler: [], faturalar, gorunum: "aylik", paraBirimi: "USD" });
    const fatura = (m: typeof tl) => m.karsilastirma.satirlar.find((s) => s.anahtar === "satisFaturasi");
    const a = fatura(tl); const b = fatura(usd);
    assert.ok(a && "bu" in a && b && "bu" in b);
    assert.equal(a.bu, 500_000);
    assert.equal(b.bu, 70_000);
  });
});

describe("cari hareket RLS'i katalogla aynı varsayılanı kullanır", () => {
  /* 20261209035723 cari hareket okumasını finance.gor / finance.rapor.gor
     yeteneğine, prim RPC'sini hr.prim.gor'a bağlıyor. SQL tarafı
     yeteneklerin varsayılan rollerini dizi olarak taşıyor; katalogda
     (lib/yetkiler.ts) varsayılan değişip migration değişmezse ekran ile
     RLS ayrışır — ekran "görebilirsin" der, tablo boş döner. */
  const sql = readFileSync(new URL("../../supabase/migrations/20261209035723_cari_hareket_okuma_yetkisi.sql", import.meta.url), "utf8")
    .replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const cagri = [...sql.matchAll(/arvo_yetenek_acik\(p_org,\s*'([^']+)',\s*'([^']+)',\s*array\[([^\]]*)\]\)/g)]
    .map((m) => ({ key: m[1], modul: m[2], roller: m[3].split(",").map((r) => r.trim().replace(/'/g, "")).sort() }));

  it("üç yetenek de SQL'de geçiyor", () => {
    assert.deepEqual(cagri.map((c) => c.key).sort(), ["finance.gor", "finance.rapor.gor", "hr.prim.gor"]);
  });

  for (const key of ["finance.gor", "finance.rapor.gor", "hr.prim.gor"]) {
    it(`${key}: varsayılan roller ve modül katalogla aynı`, () => {
      const tanim = TUM_YETKILER.find((y) => y.key === key);
      const c = cagri.find((x) => x.key === key);
      assert.ok(tanim && c);
      assert.deepEqual(c.roller, [...tanim.varsayilan].sort());
      assert.equal(c.modul, tanim.modul);
    });
  }
});
