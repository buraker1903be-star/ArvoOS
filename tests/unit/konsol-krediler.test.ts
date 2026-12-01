import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { krediSatirlari } from "../../lib/konsol/krediler";

/*
  ArvoLab kredi listesinin birleştirme kuralı. Canlı bakiye burada YOK
  (o ArvoLab'ın kendi projesinden okunuyor); bu modül paket hakkını,
  yüklenen ve BEKLEYEN krediyi ayırıyor.
*/
const kurumlar = [
  { id: "k1", ad: "Alfa Üniversitesi", paket: "professional" },
  { id: "k2", ad: "Beta Kolej", paket: "starter" },
  { id: "k3", ad: "Bilinmeyen Paket", paket: "ozel" },
];
const paketHakki = (paket: string | null) =>
  paket === "professional" ? 2500 : paket === "starter" ? 500 : null;

describe("ArvoLab kredi satırları", () => {
  test("yüklenen ve bekleyen kredi AYRI toplanıyor", () => {
    const satirlar = krediSatirlari({
      lisanslar: [{ kurumId: "k1", durum: "active" }],
      kurumlar,
      siparisler: [
        { kurumId: "k1", kredi: 500, yuklendi: "2026-11-01T10:00:00Z" },
        { kurumId: "k1", kredi: 2500, yuklendi: "2026-11-20T10:00:00Z" },
        /* Ödemesi alındı, ArvoLab'a geçmedi: müşterinin elinde YOK. */
        { kurumId: "k1", kredi: 1000, yuklendi: null },
      ],
      paketHakki,
    });
    assert.equal(satirlar.length, 1);
    assert.equal(satirlar[0].yuklenenKredi, 3000);
    assert.equal(satirlar[0].bekleyenKredi, 1000);
    assert.equal(satirlar[0].sonYukleme, "2026-11-20T10:00:00Z");
    assert.equal(satirlar[0].paketHakki, 2500);
  });

  test("tanınmayan paketin aylık hakkı null, sıfır değil", () => {
    const satirlar = krediSatirlari({
      lisanslar: [{ kurumId: "k3", durum: "active" }],
      kurumlar, siparisler: [], paketHakki,
    });
    /* "0 kredi" yazmak, hakkı bilinmeyen kurumu hakkı olmayan kurumla
       aynı gösterirdi. */
    assert.equal(satirlar[0].paketHakki, null);
  });

  test("yüklenmeyen kredisi olan müşteri önce, sonra ada göre", () => {
    const satirlar = krediSatirlari({
      lisanslar: [{ kurumId: "k1", durum: "active" }, { kurumId: "k2", durum: "trialing" }],
      kurumlar,
      siparisler: [{ kurumId: "k2", kredi: 500, yuklendi: null }],
      paketHakki,
    });
    assert.deepEqual(satirlar.map((s) => s.ad), ["Beta Kolej", "Alfa Üniversitesi"]);
    assert.equal(satirlar[0].durum, "trialing");
  });

  test("aynı kuruma iki lisans satırı krediyi ikiye katlamıyor", () => {
    const satirlar = krediSatirlari({
      lisanslar: [{ kurumId: "k1", durum: "active" }, { kurumId: "k1", durum: "trialing" }],
      kurumlar,
      siparisler: [{ kurumId: "k1", kredi: 500, yuklendi: "2026-11-01T10:00:00Z" }],
      paketHakki,
    });
    assert.equal(satirlar.length, 1);
    assert.equal(satirlar[0].yuklenenKredi, 500);
  });

  test("kuruma bağlı olmayan sipariş (bireysel) kurum satırına yazılmıyor", () => {
    const satirlar = krediSatirlari({
      lisanslar: [{ kurumId: "k1", durum: "active" }],
      kurumlar,
      siparisler: [{ kurumId: null, kredi: 1000, yuklendi: null }],
      paketHakki,
    });
    assert.equal(satirlar[0].yuklenenKredi, 0);
    assert.equal(satirlar[0].bekleyenKredi, 0);
  });
});
