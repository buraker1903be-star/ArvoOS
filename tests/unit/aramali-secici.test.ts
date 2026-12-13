import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { etkinSinirla, katla, serbestSatirYeri, serbestSatiriGerekli, suz, tamEslesme, type AramaliSecenek } from "../../lib/arayuz/aramali-secici";

/*
  Talep Girişi aramalı seçicileri (13.12.2026). Eskiden datalist'in
  süzmesi tarayıcıya kalıyordu ve Chromium "istatistik" yazınca
  "İstatistik analiz"i göstermiyordu ("İ"nin dil bilmeden küçüğü "i̇").
*/

const hizmetler: AramaliSecenek[] = [
  { deger: "İstatistik analiz", etiket: "İstatistik analiz" },
  { deger: "Öğrenci tez danışmanlığı ve akademik yazım desteği (lisansüstü)", etiket: "Öğrenci tez danışmanlığı ve akademik yazım desteği (lisansüstü)" },
  { deger: "Çeviri", etiket: "Çeviri" },
  { deger: "Diğer", etiket: "Diğer" },
];

describe("katla", () => {
  test("Türkçe büyük/küçük harf ve aksan", () => {
    assert.equal(katla("İSTATİSTİK"), "istatistik");
    assert.equal(katla("ISIK"), "isik"); // tr-TR: I → ı → i
    assert.equal(katla("Öğrenci Şube Çağrı Ülkü"), "ogrenci sube cagri ulku");
    assert.equal(katla("  çok   boşluk "), "cok bosluk");
    assert.equal(katla("i̇stanbul"), "istanbul"); // birleşik noktalı i
    assert.equal(katla("Meta-analiz / raporlama"), "meta analiz raporlama");
    assert.equal(katla("E-posta"), katla("e posta"));
  });
});

describe("suz", () => {
  test("Türkçe karakterle ve karaktersiz arama aynı sonucu verir", () => {
    assert.deepEqual(suz(hizmetler, "istatistik").map((s) => s.deger), ["İstatistik analiz"]);
    assert.deepEqual(suz(hizmetler, "İSTATİSTİK").map((s) => s.deger), ["İstatistik analiz"]);
    assert.deepEqual(suz(hizmetler, "ogrenci").map((s) => s.etiket.slice(0, 7)), ["Öğrenci"]);
    assert.deepEqual(suz(hizmetler, "ceviri").map((s) => s.deger), ["Çeviri"]);
  });
  test("uzun adın ortasındaki kelime de bulunur", () => {
    assert.equal(suz(hizmetler, "lisansüstü").length, 1);
    assert.equal(suz(hizmetler, "analiz")[0].deger, "İstatistik analiz");
  });
  test("sorgu boşsa liste aynen; eşleşme yoksa boş", () => {
    assert.equal(suz(hizmetler, "").length, 4);
    assert.equal(suz(hizmetler, "zzz").length, 0);
  });
  test("sabit seçenek başta kalır, açıklama da aranır", () => {
    const kisiler: AramaliSecenek[] = [
      { deger: "", etiket: "Atanmamış", sabit: true },
      { deger: "1", etiket: "Merve Arslan", aciklama: "Satış uzmanı" },
      { deger: "2", etiket: "Selin Kaya", aciklama: null },
    ];
    assert.deepEqual(suz(kisiler, "selin").map((s) => s.deger), ["", "2"]);
    assert.deepEqual(suz(kisiler, "satis").map((s) => s.deger), ["", "1"]);
    assert.deepEqual(suz(kisiler, "yok").map((s) => s.deger), [""]);
  });
});

describe("tam eşleşme ve serbest satır", () => {
  const kaynaklar: AramaliSecenek[] = ["WhatsApp", "Telefon", "Web sitesi"].map((x) => ({ deger: x, etiket: x }));
  test("büyük/küçük harf farkı tam eşleşmeyi bozmaz", () => {
    assert.equal(tamEslesme(kaynaklar, "whatsapp")?.deger, "WhatsApp");
    assert.equal(tamEslesme(kaynaklar, "web  sitesi ")?.deger, "Web sitesi");
    assert.equal(tamEslesme(kaynaklar, "Web"), null);
  });
  test("listede olmayan metin için 'yazdığınız gibi kullan' satırı", () => {
    assert.equal(serbestSatiriGerekli(kaynaklar, "Fuar"), true);
    assert.equal(serbestSatiriGerekli(kaynaklar, "telefon"), false);
    assert.equal(serbestSatiriGerekli(kaynaklar, "   "), false);
  });
});

test("etkin satır listede kalır", () => {
  assert.equal(etkinSinirla(5, 3), 2);
  assert.equal(etkinSinirla(-1, 3), 0);
  assert.equal(etkinSinirla(0, 0), -1);
});

describe("serbest satırın yeri", () => {
  const kaynaklar: AramaliSecenek[] = ["WhatsApp", "Telefon", "Web sitesi"].map((d) => ({ deger: d, etiket: d }));
  test("eşleşme varsa sonda (Enter öneriyi alır), yoksa başta, birebirse hiç", () => {
    assert.equal(serbestSatirYeri(kaynaklar, "we"), "son");
    assert.equal(serbestSatirYeri(kaynaklar, "Fuar standı"), "bas");
    assert.equal(serbestSatirYeri(kaynaklar, "TELEFON"), "yok");
  });
  test("yalnızca sabit satır eşleşiyorsa (Atanmamış) başta", () => {
    assert.equal(serbestSatirYeri([{ deger: "", etiket: "Atanmamış", sabit: true }], "x"), "bas");
  });
});
