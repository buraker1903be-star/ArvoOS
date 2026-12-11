import assert from "node:assert/strict";
import test from "node:test";
import { dokumToplami, kuralDokumu } from "../../lib/prim-kural-dokumu";
import type { PrimSatiri } from "../../lib/prim-motoru";

/*
  Profildeki kural bazlı prim dökümü (lib/prim-kural-dokumu). Sabitlenen:
  satırlar kural başına toplanıyor, iade kendi satırında eksi kalıyor,
  toplam motorun satır toplamına birebir eşit, birimler toplanmıyor,
  onay bekleyen yalnızca onaysız satırların farkı.
*/

let sira = 0;
const satir = (ek: Partial<PrimSatiri>): PrimSatiri => ({
  anahtar: `a${++sira}`, personelId: "p1", ekip: "satis", kuralId: "k1", kuralOzeti: { ad: "Tahsilat %2" }, kaynakTuru: "tahsilat",
  kaynakId: `s${sira}`, kaynakRef: "SZL", olayTarihi: "2026-12-05", donem: "2026-12-01", matrah: 0, oran: 2, sabitTutar: null,
  tutar: 0, paraBirimi: "TRY", bilesenler: { aciklama: "" }, onayli: null, fark: 0, durum: "yeni", ...ek,
});

test("kural başına toplar; iade ayrı ve eksi; toplam satır toplamına eşit", () => {
  const satirlar = [
    satir({ matrah: 3_000_000, tutar: 60_000, fark: 60_000 }),
    satir({ matrah: 2_000_000, tutar: 40_000, fark: 40_000 }),
    satir({ kaynakTuru: "iade", matrah: -1_000_000, tutar: -20_000, fark: -20_000 }),
    satir({ kuralId: "k2", kuralOzeti: { ad: "İmzalı sözleşmeler %3" }, kaynakTuru: "sozlesme", matrah: 20_000_000, tutar: 600_000, fark: 600_000 }),
    satir({ kuralId: "k3", ekip: "operasyon", kuralOzeti: { ad: "Atama %5" }, kaynakTuru: "is", matrah: 1_000_000, tutar: 50_000, fark: 0, onayli: 50_000, durum: "onayli" }),
  ];
  const d = kuralDokumu(satirlar);
  assert.deepEqual(d.map((x) => [x.ad, x.iade, x.adet, x.matrah, x.tutar]), [
    ["İmzalı sözleşmeler %3", false, 1, 20_000_000, 600_000],
    ["Tahsilat %2", false, 2, 5_000_000, 100_000],
    ["Tahsilat %2", true, 1, -1_000_000, -20_000],
    ["Atama %5", false, 1, 1_000_000, 50_000],
  ]);
  const toplam = satirlar.reduce((t, s) => t + s.tutar, 0);
  assert.deepEqual(dokumToplami(d), [["TRY", toplam]]);
  /* Onaylı operasyon satırı onay bekleyene girmez. */
  assert.deepEqual(dokumToplami(d, "bekleyen"), [["TRY", 680_000]]);
  assert.equal(d.find((x) => x.ad === "Atama %5")?.onayli, true);
  assert.equal(d.find((x) => x.ad === "Tahsilat %2" && !x.iade)?.onayli, false);
});

test("para birimleri ayrı satır ve ayrı toplam; TRY önce", () => {
  const d = kuralDokumu([satir({ paraBirimi: "USD", tutar: 1_000 }), satir({ tutar: 2_000 })]);
  assert.equal(d.length, 2);
  assert.deepEqual(dokumToplami(d), [["TRY", 2_000], ["USD", 1_000]]);
});

test("kural adı yoksa türün adı; o da yoksa 'Kural'", () => {
  const d = kuralDokumu([satir({ kuralId: "x", kuralOzeti: { tur: "yeni_musteri" } }), satir({ kuralId: "y", kuralOzeti: {} })]);
  assert.deepEqual(d.map((x) => x.ad).sort(), ["Kural", "Yeni müşteri primi (ilk imzalı sözleşme)"].sort());
});

test("boş girdi boş döküm, boş toplam", () => {
  assert.deepEqual(kuralDokumu([]), []);
  assert.deepEqual(dokumToplami([]), []);
});
