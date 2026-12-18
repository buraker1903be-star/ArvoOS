import { test } from "node:test";
import assert from "node:assert/strict";
import { acikMi, cevrimiciMusteriler, musteriAnahtari, type PortalDosyasi } from "../../lib/portal-cevrimici";

/* Çevrimiçi müşteriler (lib/portal-cevrimici.ts). */
const SIMDI = Date.parse("2026-12-16T18:00:00Z");
const once = (sn: number) => new Date(SIMDI - sn * 1000).toISOString();
const dosya = (id: string, musteri: string, telefon: string | null, eposta: string | null = null): PortalDosyasi => ({ id, no: `SZL-${id}`, baslik: `Dosya ${id}`, musteri, telefon, eposta });
const DOSYALAR = new Map([
  ["a1", dosya("a1", "Ayşe Çelik", "0535 444 55 66")],
  ["a2", dosya("a2", "Ayşe ÇELİK", "+90 535 444 55 66")], // aynı müşterinin ikinci dosyası
  ["h1", dosya("h1", "Hakan Öztürk", "0532 111 22 33")],
]);

test("iki sekme, iki cihaz, iki dosya: müşteri bir kez sayılır", () => {
  const l = cevrimiciMusteriler([
    { id: "s1", contract_id: "a1", last_seen_at: once(5), ended_at: null },
    { id: "s2", contract_id: "a1", last_seen_at: once(30), ended_at: null },
    { id: "s3", contract_id: "a2", last_seen_at: once(10), ended_at: null },
  ], DOSYALAR, SIMDI);
  assert.equal(l.length, 1);
  assert.equal(l[0].sekmeSayisi, 3);
  assert.deepEqual(l[0].dosyalar.map((d) => [d.id, d.sekme]), [["a1", 2], ["a2", 1]]);
  assert.equal(l[0].sonGorulme, once(5));
});

test("Yeni sorgu (ended_at) ve 90 sn'yi aşan sessizlik açık sayılmaz; son açık sekme kapanınca müşteri düşer", () => {
  assert.equal(acikMi({ last_seen_at: once(89), ended_at: null }, SIMDI), true);
  assert.equal(acikMi({ last_seen_at: once(91), ended_at: null }, SIMDI), false);
  assert.equal(acikMi({ last_seen_at: once(1), ended_at: once(0) }, SIMDI), false);
  const ikiSekme = [
    { id: "s1", contract_id: "a1", last_seen_at: once(5), ended_at: once(1) }, // Yeni sorgu
    { id: "s2", contract_id: "a1", last_seen_at: once(8), ended_at: null },     // öteki sekme hâlâ açık
  ];
  assert.equal(cevrimiciMusteriler(ikiSekme, DOSYALAR, SIMDI).length, 1);
  assert.equal(cevrimiciMusteriler(ikiSekme.map((o) => ({ ...o, ended_at: once(0) })), DOSYALAR, SIMDI).length, 0);
  assert.equal(cevrimiciMusteriler([{ id: "s3", contract_id: "h1", last_seen_at: once(120), ended_at: null }], DOSYALAR, SIMDI).length, 0);
});

test("sözleşmesi okunamayan (personelin göremediği) oturum sayılmaz; sıralama son görülmeye göre", () => {
  const l = cevrimiciMusteriler([
    { id: "s1", contract_id: "a1", last_seen_at: once(40), ended_at: null },
    { id: "s2", contract_id: "h1", last_seen_at: once(2), ended_at: null },
    { id: "s3", contract_id: "baskasinin", last_seen_at: once(1), ended_at: null },
  ], DOSYALAR, SIMDI);
  assert.deepEqual(l.map((m) => m.ad), ["Hakan Öztürk", "Ayşe Çelik"]);
});

test("müşteri anahtarı: telefon son 10 hane, yoksa e-posta, yoksa ad", () => {
  assert.equal(musteriAnahtari({ id: "x", telefon: "0 (535) 444-55-66", eposta: null, musteri: "A" }), "tel:5354445566");
  assert.equal(musteriAnahtari({ id: "x", telefon: null, eposta: " Ayse@Ornek.com ", musteri: "A" }), "eposta:ayse@ornek.com");
  assert.equal(musteriAnahtari({ id: "x", telefon: "12", eposta: null, musteri: "  Marmara   Akademi " }), "ad:marmara akademi");
  assert.equal(musteriAnahtari({ id: "x", telefon: null, eposta: null, musteri: null }), "dosya:x");
});
