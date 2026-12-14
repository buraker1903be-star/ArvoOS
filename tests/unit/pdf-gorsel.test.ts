import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";
import { pdfGorseli, satirlariCoz } from "../../lib/pdf/gorsel.ts";
import { pdfUret } from "../../lib/teslim-paketi/pdf.ts";
import { yaziTipiOku } from "../../lib/teslim-paketi/ttf.ts";
import { pdfSayfaMetinleri } from "../../lib/pdf/sayfa-metni.ts";

/* Elle kurulan PNG: IHDR + IDAT + IEND (CRC denetlenmiyor, bu yüzden 0 yazılıyor). */
function png(en: number, boy: number, tur: number, satirlar: number[][]): Buffer {
  const parca = (ad: string, govde: Buffer) => {
    const u = Buffer.alloc(4); u.writeUInt32BE(govde.length);
    return Buffer.concat([u, Buffer.from(ad, "latin1"), govde, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(en, 0); ihdr.writeUInt32BE(boy, 4); ihdr[8] = 8; ihdr[9] = tur;
  const ham = Buffer.from(satirlar.flat());
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), parca("IHDR", ihdr), parca("IDAT", deflateSync(ham)), parca("IEND", Buffer.alloc(0))]);
}

const YT = {
  duz: yaziTipiOku(readFileSync("lib/teslim-paketi/yazi-tipi/DejaVuSerif.ttf"), "DejaVuSerif"),
  kalin: yaziTipiOku(readFileSync("lib/teslim-paketi/yazi-tipi/DejaVuSerif-Bold.ttf"), "DejaVuSerif-Bold"),
};

describe("PDF görseli", () => {
  test("saydamlıksız RGB PNG öngörücüyle olduğu gibi gömülür", () => {
    const g = pdfGorseli(png(2, 1, 2, [[0, 255, 0, 0, 0, 0, 255]]))!;
    assert.equal(g.en, 2); assert.equal(g.boy, 1);
    assert.match(g.sozluk, /\/DeviceRGB/); assert.match(g.sozluk, /\/Predictor 15/);
    assert.equal(g.maske, undefined);
  });

  test("RGBA PNG: süzgeç çözülür, renk ve alfa ayrılır (saydam zemin siyah basılmaz)", () => {
    // Satır süzgeci 1 (Sub): ikinci piksel birinciye eklenerek çözülür.
    const g = pdfGorseli(png(2, 1, 6, [[1, 10, 20, 30, 255, 5, 5, 5, 0]]))!;
    assert.deepEqual([...inflateSync(g.veri)], [10, 20, 30, 15, 25, 35]);
    assert.deepEqual([...inflateSync(g.maske!.veri)], [255, 255]);
  });

  test("Paeth süzgeci", () => {
    const veri = Buffer.from([0, 1, 2, 4, 4, 1, 1, 1]);
    assert.deepEqual([...satirlariCoz(veri, 3, 2, 1)!], [1, 2, 4, 2, 3, 5]);
  });

  test("JPEG boyutu SOF'tan okunur; SVG ve bilinmeyen biçim null (monograma düşer)", () => {
    const sof = Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x20, 0x00, 0x40, 0x03, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const g = pdfGorseli(sof)!;
    assert.equal(g.en, 64); assert.equal(g.boy, 32); assert.match(g.sozluk, /DCTDecode/);
    assert.equal(pdfGorseli(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>")), null);
  });

  test("antetli PDF: her sayfada unvan, rapor no ve 'Sayfa X / Y'; logo XObject olarak bir kez", () => {
    const uzun = Array.from({ length: 120 }, (_, i) => ({ tur: "paragraf" as const, derinlik: 0, parcalar: [{ metin: `Satır ${i + 1}: değerlendirme metni` }] }));
    const logo = pdfGorseli(png(2, 1, 6, [[0, 10, 20, 30, 255, 40, 50, 60, 128]]));
    const pdf = pdfUret(uzun, { sayfa: "A4", ust: 3.2, alt: 2.2, sol: 2, sag: 2, sayfaNumarasi: false, baslikNumarasi: false }, YT,
      { baslik: "Rapor", uretici: "ArvoOS Doçentlik Raporu" }, { logo, harf: "A", unvan: "Akademik Danışmanlık Ltd.", altSol: "Rapor no DR-2026-0001 · 14 Aralık 2026" });
    const { sayfalar } = pdfSayfaMetinleri(pdf);
    assert.ok(sayfalar.length >= 2, `sayfa: ${sayfalar.length}`);
    sayfalar.forEach((s, i) => {
      assert.match(s, /Akademik Danışmanlık Ltd\./);
      assert.match(s, /DR-2026-0001/);
      assert.ok(s.includes(`Sayfa ${i + 1} / ${sayfalar.length}`), s.slice(-120));
    });
    const metin = pdf.toString("latin1");
    assert.equal((metin.match(/\/Subtype \/Image/g) ?? []).length, 2, "renk + SMask");
    assert.match(metin, /\/SMask \d+ 0 R/);
  });
});
