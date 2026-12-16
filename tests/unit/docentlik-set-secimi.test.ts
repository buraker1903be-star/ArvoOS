import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { onHesapAdaylari, puansizNedeni, type SetAdayi } from "../../lib/docentlik/set-secimi.ts";
import { pdfSayfaMetinleri } from "../../lib/pdf/sayfa-metni.ts";
import { kaynaklariDenetle } from "../../lib/docentlik/kaynak-denetimi.ts";

/*
  Ön hesaplama setinin seçimi ve "neden hesaplanamadı" (16.12.2026).
  Ortak önizlemede (aba650f6) "Puanı oluşmamış teslimleri hesapla" iki
  adayda da "ÜAK PDF'inden çıkarılmış kriter seti yok" diye düştü:
  Eğitim Bilimleri'nin hiç seti yoktu, Sağlık Bilimleri'nin seti ise Mart
  2027 dönemi için Ekim 2026 tablosundan elle girilmiş bir Deneme setiydi.
*/
const sha = "a".repeat(64);
const belge = (d: string) => ({ belge: { hazirlanan_donem: d } });
const s = (ek: Partial<SetAdayi>): SetAdayi => ({ id: "x", temel_alan: "Sağlık Bilimleri", donem: "2026-10", surum: 1, ad: "Set", durum: "taslak", tur: "resmi", kaynak_sha256: sha, kurallar: belge("2026-10"), ...ek });
// Önizleme tohumundaki Sağlık seti: Mart 2027 dönemi, Ekim 2026 tablosu, elle girilmiş.
const ELLE_DENEME = s({ id: "eski", donem: "2027-03", surum: 2, kaynak_sha256: null, kurallar: belge("2026-10") });

describe("ön hesaplama seti seçimi", () => {
  test("aynı dönemin PDF'ten çıkarılmış taslağı seçilir (uzman onayı beklemeden)", () => {
    assert.deepEqual(onHesapAdaylari([ELLE_DENEME, s({ id: "pdf" })], "Sağlık Bilimleri", "2026-10").map((x) => x.id), ["pdf"]);
  });
  test("Deneme seti (başka dönemin tablosu) PDF'ten çıkarılmış olsa da seçilmez", () => {
    const deneme = s({ id: "d", donem: "2027-03", kurallar: belge("2026-10") });
    assert.deepEqual(onHesapAdaylari([deneme], "Sağlık Bilimleri", "2026-10"), []);
    assert.deepEqual(onHesapAdaylari([deneme], "Sağlık Bilimleri", "2027-03"), []);
  });
  test("öncelik: teslimin dönemi > başka dönemin onaylı seti > en yeni dönem ve sürüm", () => {
    const r = onHesapAdaylari([
      s({ id: "eski-onayli", donem: "2026-03", durum: "dogrulandi", kurallar: belge("2026-03") }),
      s({ id: "ayni-s1", surum: 1 }), s({ id: "ayni-s2", surum: 2, kaynak_sha256: "b".repeat(64) }),
      s({ id: "yeni-taslak", donem: "2027-03", kurallar: belge("2027-03") }),
    ], "Sağlık Bilimleri", "2026-10");
    assert.deepEqual(r.map((x) => x.id), ["ayni-s2", "ayni-s1", "eski-onayli", "yeni-taslak"]);
  });
});

describe("puanı oluşmamış teslimin nedeni (aday satırı ve bildirim)", () => {
  test("alanın hiç seti yok: alan ve dönem yazılı", () => {
    assert.equal(puansizNedeni([ELLE_DENEME], "Eğitim Bilimleri", "2026-10"), "Eğitim Bilimleri · Ekim 2026 için kriter seti yok; ÜAK PDF'ini Kriter setleri sekmesinden yükleyin");
  });
  test("set var ama kullanılamıyor: hangi set, neden (önizlemedeki Sağlık seti)", () => {
    assert.equal(puansizNedeni([ELLE_DENEME], "Sağlık Bilimleri", "2026-10"),
      "Sağlık Bilimleri · Ekim 2026 için ÜAK PDF'inden hazırlanmış kriter seti yok (Mart 2027 seti (sürüm 2) Deneme: Ekim 2026 tablosundan hazırlandı)");
    assert.match(puansizNedeni([s({ kaynak_sha256: null })], "Sağlık Bilimleri", "2026-10")!, /ÜAK PDF'inden çıkarılmamış \(elle girilmiş\)/);
  });
  test("uygun set varsa neden yok; aynı dönemin onaylı seti varsa uzman puanlar", () => {
    assert.equal(puansizNedeni([ELLE_DENEME, s({})], "Sağlık Bilimleri", "2026-10"), null);
    assert.match(puansizNedeni([s({ durum: "dogrulandi" })], "Sağlık Bilimleri", "2026-10")!, /onaylı set var; uzman "Onaylı setle puanla"/);
    assert.equal(puansizNedeni([], null, "2026-10"), "Teslimde temel alan ya da dönem yok");
  });
});

describe("önizleme tohumunun Sağlık Bilimleri PDF test seti", () => {
  const oku = (ad: string) => readFileSync(new URL(`../fixtures/${ad}`, import.meta.url));
  const sayfalar = JSON.parse(oku("uak/saglik-sayfa-metinleri.json").toString("utf8")) as Record<string, string[]>;
  const kayit = JSON.parse(oku("docentlik-arvoai-kaydi.json").toString("utf8"));
  test("sayfa metni fikstürü Tablo 10 PDF'inden çıkarılanla aynı; kılavuzun 19 sayfası var", () => {
    assert.deepEqual(sayfalar[kayit.belgeler[0].url], pdfSayfaMetinleri(new Uint8Array(oku("uak/tablo10-saglik-bilimleri.pdf"))).sayfalar);
    assert.equal(sayfalar[kayit.belgeler[1].url].length, kayit.belgeler[1].sayfa_sayisi);
  });
  test("74 kuralın hepsi PDF metninde sayfasında ve sayısıyla (koşul K1, K2 kılavuzda)", () => {
    const d = kaynaklariDenetle(kayit.kurallar, Object.entries(sayfalar).map(([url, s]) => ({ url, sayfalar: s })));
    assert.equal(d.sonuclar.length, 74);
    assert.deepEqual(d.sonuclar.filter((r) => r.durum !== "tamam").map((r) => r.yer), []);
  });
});
