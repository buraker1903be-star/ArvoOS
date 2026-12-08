/*
  Alacak dağıtımı: hedefli tahsilat önce kendi kalemine, kalan havuz vade
  sırasıyla; kısmi tahsilat kalanı düşürür; ek hizmet ayrı kalem; iade
  havuzu azaltır. Eskiden ek hizmet dağıtıma girmiyor, hedef yoktu.
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import { alacaklariDagit, buHaftaninSonu, type AlacakKalemi } from "../../lib/finans/alacak";

const k = (id: string, vade: string | null, tutar: number, tur: AlacakKalemi["tur"] = "taksit"): AlacakKalemi => ({ id, tur, partyId: "p", contractId: "c", vade, tutar, aciklama: id });

test("hedefsiz tahsilat vade sırasıyla, kısmi kalan", () => {
  const r = alacaklariDagit([k("t2", "2026-02-01", 1000), k("t1", "2026-01-01", 1000)], [{ id: "a", tutar: 1500, tarih: "2026-01-05", tur: "tahsilat" }], "2026-01-10");
  const m = Object.fromEntries(r.map((x) => [x.id, x]));
  assert.equal(m.t1.kalan, 0); assert.equal(m.t1.durum, "tahsil_edildi");
  assert.equal(m.t2.odenen, 500); assert.equal(m.t2.kalan, 500); assert.equal(m.t2.durum, "kismi");
});

test("hedefli tahsilat önce hedef kaleme, fazlası havuza", () => {
  const r = alacaklariDagit([k("t1", "2026-01-01", 1000), k("t3", "2026-03-01", 1000)], [{ id: "a", tutar: 1200, tarih: "2026-01-05", tur: "tahsilat", hedefKalemId: "t3" }], "2026-01-10");
  const m = Object.fromEntries(r.map((x) => [x.id, x]));
  assert.equal(m.t3.kalan, 0);
  assert.equal(m.t1.odenen, 200); assert.equal(m.t1.durum, "vadesi_gecen");
});

test("ek hizmet ayrı kalem; toplam açık alacak artar, taksitler değişmez", () => {
  const r = alacaklariDagit([k("t1", "2026-01-01", 1000), k("e1", "2026-01-20", 300, "ek_hizmet")], [], "2026-01-10");
  assert.equal(r.reduce((t, x) => t + x.kalan, 0), 1300);
  assert.equal(r.find((x) => x.id === "t1")!.tutar, 1000);
});

test("iade havuzu azaltır; hedefli ödemeden geri alınabilir", () => {
  const r = alacaklariDagit([k("t1", "2026-01-01", 1000)], [
    { id: "a", tutar: 1000, tarih: "2026-01-02", tur: "tahsilat", hedefKalemId: "t1" },
    { id: "b", tutar: 400, tarih: "2026-01-03", tur: "iade" },
  ], "2026-01-10");
  assert.equal(r[0].kalan, 400);
});

test("iptal taksit dağıtıma girmez", () => {
  const r = alacaklariDagit([{ ...k("t1", "2026-01-01", 1000), iptal: true }, k("t2", "2026-02-01", 1000)], [{ id: "a", tutar: 1000, tarih: "2026-01-02", tur: "tahsilat" }], "2026-01-10");
  assert.equal(r.find((x) => x.id === "t2")!.kalan, 0);
  assert.equal(r.find((x) => x.id === "t1")!.odenen, 0);
});

test("hafta sonu pazar", () => {
  assert.equal(buHaftaninSonu("2026-12-08"), "2026-12-13");
  assert.equal(buHaftaninSonu("2026-12-13"), "2026-12-13");
});
