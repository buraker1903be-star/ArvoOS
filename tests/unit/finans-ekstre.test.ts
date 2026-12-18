/*
  Cari ekstre: açılış = başlangıçtan önceki hareketler, kapanış = dönem
  sonuna kadarki hareketler; sözleşme borcu bir kez (imzadaki crm_contract
  defter borcu ikinci kez sayılmaz); ek hizmet ve iade borç, tahsilat alacak.
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import { cariHareketleri, ekstreKur } from "../../lib/finans/ekstre";

const sozlesmeler = [{ id: "s1", contract_no: "SZL-1", title: "İş", amount: 10000, status: "signed", tarih: "2026-11-20" }];
const kayitlar = [
  { id: "d1", entry_type: "debit", source_type: "crm_contract", amount: 10000, description: "İş", transaction_date: "2026-11-20" },
  { id: "e1", entry_type: "debit", source_type: "manual", amount: 3000, description: "Ek hizmet · Grafik", transaction_date: "2026-12-04", contract_id: "s1" },
  { id: "c1", entry_type: "credit", source_type: "payment", amount: 7000, description: "Tahsilat", transaction_date: "2026-12-07" },
  { id: "c0", entry_type: "credit", source_type: "payment", amount: 1000, description: "Tahsilat", transaction_date: "2026-11-25" },
];

test("sözleşme borcu bir kez sayılır", () => {
  const h = cariHareketleri({ sozlesmeler, kayitlar });
  assert.equal(h.filter((x) => x.kaynak.tur === "sozlesme").length, 1);
  assert.equal(h.reduce((t, x) => t + x.borc, 0), 13000);
});

test("açılış ve kapanış bakiyesi", () => {
  const e = ekstreKur(cariHareketleri({ sozlesmeler, kayitlar }), "2026-12-01", "2026-12-08");
  assert.equal(e.acilis, 9000);
  assert.deepEqual(e.satirlar.map((s) => s.bakiye), [12000, 5000]);
  assert.equal(e.kapanis, 5000);
  // Dönem sonu bitişten önceyse sonraki hareketler kapanışa girmez.
  assert.equal(ekstreKur(cariHareketleri({ sozlesmeler, kayitlar }), "2026-12-01", "2026-12-05").kapanis, 12000);
});

test("sözleşmesiz müşteride defter borcu kullanılır, iade borç tarafında", () => {
  const h = cariHareketleri({ sozlesmeler: [], kayitlar: [
    { id: "m1", entry_type: "debit", source_type: "manual", amount: 500, description: "Danışmanlık", transaction_date: "2026-01-01" },
    { id: "c1", entry_type: "credit", source_type: "payment", amount: 700, description: "Tahsilat", transaction_date: "2026-01-02" },
    { id: "r1", entry_type: "debit", source_type: "adjustment", amount: 200, description: "İade", transaction_date: "2026-01-03" },
  ] });
  assert.equal(ekstreKur(h, "2026-01-01", "2026-01-31").kapanis, 0);
});
