import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { metniDuzle, pdfSayfaMetinleri } from "../../lib/pdf/sayfa-metni.ts";

/*
  PDF SAYFA METNİ (14.12.2026). Gerçek ÜAK Tablo 10 belgesiyle: 5 sayfa,
  Türkçe harfler ToUnicode eşleminden doğru, metin geliştirme sırasında
  pdfjs-dist'in çıktısıyla (boşluklar dışında) birebir karşılaştırıldı
  (ÜAK kılavuzu dahil 24/24 sayfa). Çıktı tests/fixtures/uak/sayfa-metinleri.json
  ile sabitleniyor: akış testleri alıntı denetimini bu metinle kuruyor.
*/
const TABLO = "https://www.uak.gov.tr/documents/documents/6acce41f4f9a0.pdf";
const pdf = readFileSync(new URL("../fixtures/uak/tablo10-saglik-bilimleri.pdf", import.meta.url));
const fikstur = JSON.parse(readFileSync(new URL("../fixtures/uak/sayfa-metinleri.json", import.meta.url), "utf8"));

/* Elle kurulmuş en küçük PDF: q/Q içinde yazı tipi değişimi ve sıkıştırılmış akış. */
function kucukPdf(): Buffer {
  const akis = deflateSync(Buffer.from("BT /F1 12 Tf 72 700 Td (Birinci satir) Tj ET q BT /F1 12 Tf 72 680 Td [(Iki) -300 (kelime)] TJ ET Q BT 72 660 Td (Ucuncu) Tj ET", "latin1"));
  const parcalar = [
    "%PDF-1.4\n",
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /Contents 4 0 R >> endobj\n",
    `4 0 obj << /Length ${akis.length} /Filter /FlateDecode >> stream\n`,
  ];
  return Buffer.concat([Buffer.from(parcalar.join(""), "latin1"), akis, Buffer.from("\nendstream endobj\n5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n%%EOF\n", "latin1")]);
}

describe("PDF sayfa metni", () => {
  test("ÜAK Tablo 10: 5 sayfa, fikstürle aynı, Türkçe harfler ve puan satırları doğru", () => {
    const { sayfalar } = pdfSayfaMetinleri(pdf);
    assert.equal(sayfalar.length, 5);
    assert.deepEqual(sayfalar, fikstur[TABLO]);
    const s1 = metniDuzle(sayfalar[0]);
    assert.match(s1, /TABLO 10 ?\. SAĞLIK BİLİMLERİ TEMEL ALANI/);
    assert.match(s1, /Q1\* +30/);
    assert.match(metniDuzle(sayfalar[3]), /Bu maddeden en fazla 6 puan alınabilir\./);
    assert.match(sayfalar[1], /ı\) Uluslararası bilimsel toplantıda/);
  });

  test("elle kurulmuş PDF: sayfa ağacından kaynak mirası, q/Q yazı tipi yığını, TJ boşluğu, satır sonları", () => {
    const { sayfalar } = pdfSayfaMetinleri(kucukPdf());
    assert.deepEqual(sayfalar, ["Birinci satir\nIki kelime\nUcuncu"]);
  });

  test("PDF olmayan, şifreli ve metinsiz dosya açık hatayla reddedilir", () => {
    assert.throws(() => pdfSayfaMetinleri(Buffer.from("merhaba")), /PDF değil/);
    assert.throws(() => pdfSayfaMetinleri(Buffer.from("%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj")), /şifreli/);
    assert.throws(() => pdfSayfaMetinleri(Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj")), /sayfa bulunamadı/);
  });

  test("düzleştirme: tırnak, tire, yumuşak tire ve boşluk birliği", () => {
    assert.equal(metniDuzle("Tablo 10’da  –\n­x"), "Tablo 10'da - x");
  });
});
