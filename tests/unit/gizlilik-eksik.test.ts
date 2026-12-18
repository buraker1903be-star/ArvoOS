import assert from "node:assert/strict";
import test from "node:test";
import { gizlilikDurumu, gosterilenNotu, sayiIyelikEki } from "@/lib/gizlilik-eksik";

const d = gizlilikDurumu([
  { employee_id: "a", status: "signed" },
  { employee_id: "b", status: "sent" },
  { employee_id: "c", status: "revoked" },
]);

test("gizlilik: imzalı olan eksik değil; bekleyen ve iptal edilen eksik (kart, liste ve süzgeç aynı ölçüt)", () => {
  assert.equal(d.eksikMi({ id: "a", employment_status: "active" }), false);
  assert.equal(d.eksikMi({ id: "b", employment_status: "active" }), true);
  assert.equal(d.eksikMi({ id: "c", employment_status: "on_leave" }), true);
  assert.equal(d.bekleyen.has("b"), true);
  assert.equal(d.bekleyen.has("c"), false);
});

test("gizlilik: ayrılan ya da pasif personel eksik sayılmaz", () => {
  assert.equal(d.eksikMi({ id: "x", employment_status: "terminated" }), false);
  assert.equal(d.eksikMi({ id: "x", employment_status: "inactive" }), false);
  assert.equal(d.eksikMi({ id: "x", employment_status: "active" }), true);
});

test("sayı iyelik eki ve 'N kayıttan M’si gösteriliyor' notu", () => {
  const beklenen: [number, string][] = [[1, "i"], [2, "si"], [3, "ü"], [4, "ü"], [5, "i"], [6, "sı"], [7, "si"], [8, "i"], [9, "u"], [10, "u"], [20, "si"], [30, "u"], [40, "ı"], [50, "si"], [60, "ı"], [70, "i"], [80, "i"], [90, "ı"], [100, "ü"], [1000, "i"], [12, "si"], [106, "sı"]];
  for (const [n, ek] of beklenen) assert.equal(sayiIyelikEki(n), ek, String(n));
  assert.equal(gosterilenNotu(8, 6), "8 kayıttan 6’sı gösteriliyor");
});
