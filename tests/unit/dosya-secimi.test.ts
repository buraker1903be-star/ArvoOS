import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { boyutYazisi, dosyaSecimiDenetle } from "../../lib/arayuz/dosya-secimi";

const MB = 1024 * 1024;
const pdf = (ad: string, boyut: number) => ({ ad, boyut, tur: "application/pdf" });
const KURAL = { tur: "pdf" as const, enCokAdet: 6, toplamSinir: 5 * MB };

describe("dosyaSecimiDenetle", () => {
  it("geçerli seçimde toplamı verir, hata yok", () => {
    assert.deepEqual(dosyaSecimiDenetle([pdf("a.pdf", 2 * MB), pdf("b.pdf", MB)], KURAL), { toplam: 3 * MB, hata: null });
  });
  it("boş seçim hata değildir (düğmeyi required kapatır)", () => {
    assert.deepEqual(dosyaSecimiDenetle([], KURAL), { toplam: 0, hata: null });
  });
  it("PDF olmayan dosyayı adıyla bildirir; türü boş ama adı .pdf olan geçer", () => {
    assert.equal(dosyaSecimiDenetle([{ ad: "tablo.docx", boyut: 10, tur: "application/msword" }], KURAL).hata, "Yalnızca PDF yüklenir: tablo.docx");
    assert.equal(dosyaSecimiDenetle([{ ad: "TABLO.PDF", boyut: 10, tur: "" }], KURAL).hata, null);
  });
  it("adet sınırı", () => {
    const yedi = Array.from({ length: 7 }, (_, i) => pdf(`${i}.pdf`, 10));
    assert.equal(dosyaSecimiDenetle(yedi, KURAL).hata, "Bir seferde en çok 6 dosya seçilir (7 seçildi).");
  });
  it("toplam boyut sınırı (5 MB tam sınırda geçer, bir bayt fazlası geçmez)", () => {
    assert.equal(dosyaSecimiDenetle([pdf("a.pdf", 5 * MB)], KURAL).hata, null);
    assert.equal(dosyaSecimiDenetle([pdf("a.pdf", 4 * MB), pdf("b.pdf", MB + 1)], KURAL).hata, "Dosyaların toplamı 5 MB'ı geçmemeli (seçilen 5 MB).");
    assert.equal(dosyaSecimiDenetle([pdf("a.pdf", 6 * MB)], KURAL).hata, "Dosyaların toplamı 5 MB'ı geçmemeli (seçilen 6 MB).");
  });
  it("boş dosya", () => {
    assert.equal(dosyaSecimiDenetle([pdf("a.pdf", 0)], KURAL).hata, "Boş dosya: a.pdf");
  });
});

describe("boyutYazisi", () => {
  it("Türkçe ondalık, 1024 tabanı", () => {
    assert.equal(boyutYazisi(812), "812 B");
    assert.equal(boyutYazisi(64 * 1024), "64 KB");
    assert.equal(boyutYazisi(Math.round(2.4 * MB)), "2,4 MB");
    assert.equal(boyutYazisi(5 * MB), "5 MB");
  });
});
