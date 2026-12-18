import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { NOT_SINIRI, RAPOR_SUTUNLARI, guncelAdim, notuTemizle, raporDosyaAdi, raporSayfasi } from "../../lib/is-raporu.ts";
import { xlsxUret } from "../../lib/xlsx.ts";

/* İŞ RAPORU (17.12.2026, Excel sürümü): güncel adım, not temizliği, üç sütun, finansal alan yok. */

function zipAc(veri: Buffer): Record<string, string> {
  const dosyalar: Record<string, string> = {};
  let i = 0;
  while (i + 30 <= veri.length && veri.readUInt32LE(i) === 0x04034b50) {
    const boy = veri.readUInt32LE(i + 18), ad = veri.readUInt16LE(i + 26), ek = veri.readUInt16LE(i + 28);
    const bas = i + 30 + ad + ek;
    dosyalar[veri.subarray(i + 30, i + 30 + ad).toString("utf8")] = inflateRawSync(veri.subarray(bas, bas + boy)).toString("utf8");
    i = bas + boy;
  }
  return dosyalar;
}
const hucreler = (xml: string) => [...xml.matchAll(/<row[^>]*>(.*?)<\/row>/gs)].map((r) => [...r[1].matchAll(/<t[^>]*>(.*?)<\/t>/gs)].map((t) => t[1]));

describe("iş raporu: güncel görev adımı", () => {
  const adimlar = [
    { title: "Kontrol", sort_order: 3, is_completed: false },
    { title: "Literatür taraması", sort_order: 1, is_completed: true },
    { title: "Yazım", sort_order: 2, is_completed: false },
  ];
  test("sıradaki tamamlanmamış ilk adım (sort_order'a göre)", () => assert.equal(guncelAdim(adimlar), "Yazım"));
  test("hepsi bittiyse ya da iş tamamlandıysa Tamamlandı", () => {
    assert.equal(guncelAdim(adimlar.map((a) => ({ ...a, is_completed: true }))), "Tamamlandı");
    assert.equal(guncelAdim(adimlar, "completed"), "Tamamlandı");
  });
  test("adımsız iş", () => assert.equal(guncelAdim([]), "Adım tanımlı değil"));
});

describe("iş raporu: not", () => {
  test("denetim karakterleri ayıklanır, satır sonu korunur, sınır uygulanır", () => {
    assert.equal(notuTemizle("  a\u0000b\r\nc\u0007  "), "ab\nc");
    assert.equal(notuTemizle(42), "");
    assert.equal(notuTemizle("x".repeat(NOT_SINIRI + 50)).length, NOT_SINIRI);
  });
});

describe("iş raporu: Excel", () => {
  const satirlar = [
    { id: "1", musteri: "Çağlar Öğütücü Şirketi", adim: "Literatür taraması", not: "Müşteri ek belge istedi; ĞÜŞİÖÇ ğüşıöç." },
    { id: "2", musteri: "Ayşe & Ortağı <Ltd>", adim: "Yazım", not: "=1+1 formül değil metin\nikinci satır" },
  ];
  const dosya = zipAc(xlsxUret([raporSayfasi(satirlar)]));
  const sayfa = dosya["xl/worksheets/sheet1.xml"];
  const tablo = hucreler(sayfa);
  test("tam olarak üç sütun: Müşteri · Görev Adımı · Not", () => {
    assert.deepEqual([...RAPOR_SUTUNLARI], ["Müşteri", "Görev Adımı", "Not"]);
    assert.deepEqual(tablo[0], ["Müşteri", "Görev Adımı", "Not"]);
    assert.equal(raporSayfasi(satirlar).sutunlar.length, 3);
  });
  test("her not kendi satırında; Türkçe karakterler ve özel işaretler korunur", () => {
    assert.deepEqual(tablo[1], ["Çağlar Öğütücü Şirketi", "Literatür taraması", "Müşteri ek belge istedi; ĞÜŞİÖÇ ğüşıöç."]);
    assert.deepEqual(tablo[2], ["Ayşe &amp; Ortağı &lt;Ltd&gt;", "Yazım", "=1+1 formül değil metin\nikinci satır"]);
  });
  test("not metin hücresi (formül çalışmaz), sayı/para biçimi yok", () => {
    assert.doesNotMatch(sayfa, /<f>/);
    assert.ok([...sayfa.matchAll(/<c [^>]*>/g)].every((c) => /t="inlineStr"/.test(c[0])));
    // styles.xml ortak para biçimini (₺) tanımlıyor; hiçbir hücre onu kullanmıyor (s="2" yok).
    assert.doesNotMatch(sayfa, /Tutar|₺|Bakiye|Fiyat|s="2"/);
  });
  test("dosya adı Türkçe", () => assert.equal(raporDosyaAdi("Kerem Usta", "2026-12-17"), "İş raporu - Kerem Usta - 2026-12-17.xlsx"));
});
