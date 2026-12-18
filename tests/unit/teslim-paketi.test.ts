import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateRawSync, inflateSync } from "node:zlib";
import { yaziTipiOku } from "../../lib/teslim-paketi/ttf";
import { teslimPaketiUret, TESLIM_DOSYALARI } from "../../lib/teslim-paketi/paket";
import { akisaCevir, ayarlariOku } from "../../lib/teslim-paketi/akis";
import { belgeyiCoz } from "../../lib/arvolab-belge";

/*
  Teslim paketi (14.12.2026): ZIP'teki her dosya SEÇİLEN sürümün metnini
  taşır; Türkçe karakter PDF'te aranabilir kalır (ToUnicode); erişilebilir
  HTML anlamsal ve kaçırılmış. Kütüphanesiz yazılan dosyalar olduğu için
  biçimleri burada açılıp okunuyor.
*/

const yt = {
  duz: yaziTipiOku(readFileSync("lib/teslim-paketi/yazi-tipi/DejaVuSerif.ttf"), "DejaVuSerif"),
  kalin: yaziTipiOku(readFileSync("lib/teslim-paketi/yazi-tipi/DejaVuSerif-Bold.ttf"), "DejaVuSerif-Bold"),
};

const t = (text: string, marks?: string[]) => ({ type: "text", text, ...(marks ? { marks: marks.map((type) => ({ type })) } : {}) });
const p = (...c: object[]) => ({ type: "paragraph", content: c });
const belge = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [t("Giriş ve Yöntem")] },
    p(t("Çalışmanın amacı "), t("ölçeğin", ["bold"]), t(" güvenirliğini sınamaktır. Şükrü ığdır İSTANBUL <script>alert(1)</script>")),
    { type: "bulletList", content: [{ type: "listItem", content: [p(t("Birinci madde"))] }, { type: "listItem", content: [p(t("İkinci madde"))] }] },
    { type: "orderedList", content: [{ type: "listItem", content: [p(t("Sıralı bir"))] }, { type: "listItem", content: [p(t("Sıralı iki"))] }] },
    { type: "table", content: [
      { type: "tableRow", content: [{ type: "tableHeader", content: [p(t("Değişken"))] }, { type: "tableHeader", content: [p(t("Ortalama"))] }] },
      { type: "tableRow", content: [{ type: "tableCell", content: [p(t("Yaş"))] }, { type: "tableCell", content: [p(t("34,2"))] }] },
    ] },
    { type: "blockquote", content: [p(t("Alıntılanan cümle *yıldızlı*."))] },
    ...Array.from({ length: 60 }, (_, i) => p(t(`Uzun paragraf ${i + 1}: ` + "Öğrencilerin çalışma alışkanlıkları üzerine yürütülen bu araştırmada veriler toplandı. ".repeat(3)))),
  ],
};

const surum = { id: "11111111-2222-4333-8444-555555555555", created_at: "2026-12-14T10:30:00Z", etiket: "Teslim için kaydedildi", kelime: 1234, baslik: "Yüksek Lisans Tezi", content: belge, settings: { margin_left_cm: 3, page_size: "A4", show_page_numbers: true } };

function zipAc(zip: Buffer): Map<string, Buffer> {
  const dosyalar = new Map<string, Buffer>();
  let o = 0;
  while (zip.readUInt32LE(o) === 0x04034b50) {
    const yontem = zip.readUInt16LE(o + 8);
    const boy = zip.readUInt32LE(o + 18);
    const adBoy = zip.readUInt16LE(o + 26);
    const ekBoy = zip.readUInt16LE(o + 28);
    const ad = zip.toString("utf8", o + 30, o + 30 + adBoy);
    const veri = zip.subarray(o + 30 + adBoy + ekBoy, o + 30 + adBoy + ekBoy + boy);
    dosyalar.set(ad, yontem === 8 ? inflateRawSync(veri) : veri);
    o += 30 + adBoy + ekBoy + boy;
  }
  return dosyalar;
}

/** PDF'teki sıkıştırılmış akışların açılmış hâlleri. */
function pdfAkislari(pdf: Buffer): string[] {
  const sonuc: string[] = [];
  const metin = pdf.toString("latin1");
  const re = /\/FlateDecode >>\nstream\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(metin))) {
    const bas = m.index + m[0].length;
    const son = metin.indexOf("\nendstream", bas);
    try { sonuc.push(inflateSync(pdf.subarray(bas, son)).toString("latin1")); } catch { /* yazı tipi dosyası değil, atla */ }
  }
  return sonuc;
}

test("paket beş dosya taşır ve hepsi seçilen sürümün metnini içerir", () => {
  const { zip, dosyalar } = teslimPaketiUret(surum, yt, { baslik: "İŞ-1006 Tez danışmanlığı" });
  const ac = zipAc(zip);
  assert.deepEqual([...ac.keys()], TESLIM_DOSYALARI.map((d) => d.ad));
  assert.equal(dosyalar.length, 4);

  const docx = zipAc(ac.get("Metin.docx")!);
  const govde = docx.get("word/document.xml")!.toString("utf8");
  assert.match(govde, /Giriş ve Yöntem/);
  assert.match(govde, /<w:pStyle w:val="Baslik1"\/>/);
  assert.match(govde, /&lt;script&gt;/);
  assert.match(govde, /w:left="1701"/, "sol kenar 3 cm = 1701 twip");
  assert.ok(docx.has("word/styles.xml") && docx.has("word/numbering.xml") && docx.has("[Content_Types].xml"));

  const bilgi = ac.get("Teslim bilgisi.txt")!.toString("utf8");
  assert.match(bilgi, new RegExp(`Sürüm: ${surum.id}`));
  for (const d of dosyalar) assert.match(bilgi, new RegExp(`${d.ad.replace(/[().]/g, "\\$&")}  ${d.ozet}`));
});

test("PDF: Türkçe karakterler ToUnicode'da, birden çok sayfa, dil ve başlık katalogda", () => {
  const { zip } = teslimPaketiUret(surum, yt, { baslik: "İş" });
  const pdf = zipAc(zip).get("Metin.pdf")!;
  const metin = pdf.toString("latin1");
  assert.ok(metin.startsWith("%PDF-1.7"));
  assert.match(metin, /\/Lang \(tr-TR\)/);
  assert.match(metin, /%%EOF\n$/);
  const sayfa = Number(/\/Type \/Pages \/Kids \[[^\]]*\] \/Count (\d+)/.exec(metin)?.[1]);
  assert.ok(sayfa >= 3, `uzun metin birden çok sayfa olmalı (${sayfa})`);
  const akislar = pdfAkislari(pdf).join("\n");
  for (const kod of ["011f", "0131", "0130", "015f", "00fc", "00e7"]) assert.match(akislar, new RegExp(`<${kod}>`, "i"), `ToUnicode ${kod}`);
  assert.match(akislar, /\/F2 [\d.]+ Tf/, "başlık kalın yazı tipiyle");
  // xref konumları gerçekten nesnelerin başını gösterir.
  const xref = metin.slice(metin.lastIndexOf("xref\n"));
  const konumlar = [...xref.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  konumlar.forEach((k, i) => assert.ok(metin.startsWith(`${i + 1} 0 obj`, k), `nesne ${i + 1}`));
});

test("erişilebilir HTML: lang, tek h1, th scope, kaçırılmış metin; Markdown işaretleri kaçırılır", () => {
  const ac = zipAc(teslimPaketiUret(surum, yt, { baslik: "İş" }).zip);
  const html = ac.get("Metin (erişilebilir).html")!.toString("utf8");
  assert.match(html, /<html lang="tr">/);
  assert.equal(html.match(/<h1>/g)?.length, 1);
  assert.match(html, /<h2>Giriş ve Yöntem<\/h2>/);
  assert.match(html, /<th scope="col">Değişken<\/th>/);
  assert.match(html.replace(/\n/g, ""), /<ul><li><p>Birinci madde<\/p><\/li><li><p>İkinci madde<\/p><\/li><\/ul><ol><li><p>Sıralı bir<\/p>/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  const md = ac.get("Metin.md")!.toString("utf8");
  assert.match(md, /^# Yüksek Lisans Tezi/);
  assert.match(md, /\\\*yıldızlı\\\*/);
  assert.match(md, /\| Değişken \| Ortalama \|/);
  assert.match(md, /^1\. Sıralı bir$/m);
  assert.match(md, /^- Birinci madde$/m);
});

test("akış: liste işaretleri, sıralı numaralar ve başlık numaralandırma", () => {
  const akis = akisaCevir(belgeyiCoz(belge), { baslikNumarasi: true });
  const baslik = akis.find((a) => a.tur === "baslik");
  assert.equal(baslik && "numara" in baslik ? baslik.numara : null, "1");
  const maddeler = akis.filter((a) => a.tur === "madde").map((a) => ("isaret" in a ? a.isaret : null));
  assert.deepEqual(maddeler, ["•", "•", "1.", "2."]);
  assert.deepEqual(ayarlariOku(null), { sayfa: "A4", ust: 2.5, alt: 2.5, sol: 2.5, sag: 2.5, sayfaNumarasi: true, baslikNumarasi: false });
});
