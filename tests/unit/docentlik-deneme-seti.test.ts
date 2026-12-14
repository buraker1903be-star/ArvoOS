import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { denemeSetiAciklamasi, denemeSetiMi, tabloDonemi } from "../../lib/docentlik/deneme-seti.ts";

/* 14.12.2026: başka dönemin tablosundan hazırlanan resmî set Deneme'dir; gerçek adayı puanlayamaz. */
describe("deneme kriter seti", () => {
  const kurallar = (d?: string) => ({ belge: d ? { ad: "Tablo 10", tablo_url: "https://www.uak.gov.tr/x.pdf", hazirlanan_donem: d } : undefined });

  test("Mart 2027 seti Ekim 2026 tablosundan → Deneme", () => {
    const s = { tur: "resmi", donem: "2027-03", kurallar: kurallar("2026-10") };
    assert.equal(denemeSetiMi(s), true);
    assert.match(denemeSetiAciklamasi(s)!, /Ekim 2026 belgesiyle hazırlandı; Mart 2027 adaylarının gerçek puanında kullanılmaz/);
  });

  test("kendi döneminin tablosu ya da dönemi yazılmamış belge → Deneme değil", () => {
    assert.equal(denemeSetiMi({ tur: "resmi", donem: "2026-10", kurallar: kurallar("2026-10") }), false);
    assert.equal(denemeSetiMi({ tur: "resmi", donem: "2027-03", kurallar: kurallar() }), false);
    assert.equal(denemeSetiAciklamasi({ tur: "resmi", donem: "2026-10", kurallar: kurallar("2026-10") }), null);
  });

  test("demo set ayrı tür; bozuk dönem yazısı yok sayılır", () => {
    assert.equal(denemeSetiMi({ tur: "demo", donem: "2027-03", kurallar: kurallar("2026-10") }), false);
    assert.equal(tabloDonemi({ belge: { hazirlanan_donem: "Ekim 2026" } }), null);
    assert.equal(tabloDonemi(null), null);
  });
});

/* Kriter seti dönemleri: değerlendirmesi süren önceki dönem ve tablonun geçmiş dönemi de seçilebilsin. */
import { kriterDonemSecenekleri } from "../../lib/docentlik/beyan.ts";
describe("kriter seti dönemleri", () => {
  test("Aralık 2026: önceki iki dönem + gelecek dönemler", () => {
    assert.deepEqual(kriterDonemSecenekleri("2026-12-14"), ["2026-03", "2026-10", "2027-03", "2027-10", "2028-03", "2028-10"]);
  });
  test("Şubat: Ekim ve Mart önceki; tekrar yok", () => {
    const l = kriterDonemSecenekleri("2027-02-01");
    assert.deepEqual(l.slice(0, 3), ["2026-03", "2026-10", "2027-03"]);
    assert.equal(new Set(l).size, l.length);
  });
});
