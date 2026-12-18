import { zipYaz } from "@/lib/xlsx";
import type { AkisOgesi, Parca, SayfaAyarlari } from "./akis";

/*
  TESLİM PAKETİ WORD DOSYASI (14.12.2026).

  ArvoLab'ın Word çıktısı (lib/tiptap-docx.ts, docx paketi) yalnızca CANLI
  metni ve uzmanın oturumuyla üretiliyor; teslim paketi ise ArvoOS
  sunucusunda, seçilen sürümden üretilmeli. Bu depoda docx paketi yok ve
  kurulum kapalı; Word dosyası bir ZIP içinde birkaç XML olduğu için
  burada yazılıyor (lib/xlsx.ts aynı yolla Excel yazıyor).

  Biçimler Word'ün kendi stilleri olarak tanımlı (Başlık 1–6, Alıntı,
  Liste paragrafı): müşteri dosyayı açınca gezinti bölmesi başlıkları
  görür, içindekiler tablosu tek tıkla eklenir, stil değişikliği bütün
  belgeye uygulanır. Elle kalın/büyük yazılmış "sahte başlık" bunların
  hiçbirini sağlamaz ve erişilebilirlik denetiminden geçmez.
*/

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
  // XML 1.0'da izinsiz denetim karakterleri Word'ü "dosya bozuk" uyarısına düşürür.
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

function kosular(parcalar: Parca[], temel: { kalin?: boolean; italik?: boolean } = {}): string {
  return parcalar.map((p) => {
    if ("kesme" in p) return "<w:r><w:br/></w:r>";
    const ozellik = [
      temel.kalin || p.kalin ? "<w:b/>" : "",
      temel.italik || p.italik ? "<w:i/>" : "",
      p.alti ? '<w:u w:val="single"/>' : "",
    ].join("");
    return `<w:r>${ozellik ? `<w:rPr>${ozellik}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(p.metin)}</w:t></w:r>`;
  }).join("");
}

export function docxUret(akis: AkisOgesi[], ayar: SayfaAyarlari, bilgi: { baslik: string }): Buffer {
  /* Her sıralı liste kendi numarasından başlasın: Word'de numara örneği (w:num) liste başına bir tane. */
  const numaralar: { id: number; soyut: number }[] = [];
  let siraliListe = 0;
  let oncekiSirali = false;
  const govde: string[] = [];

  for (const oge of akis) {
    if (oge.tur === "tablo") {
      oncekiSirali = false;
      const sutun = Math.max(...oge.satirlar.map((s) => s.hucreler.length));
      const satirlar = oge.satirlar.map((s) => {
        const hucreler = Array.from({ length: sutun }, (_, i) => s.hucreler[i] ?? []);
        return `<w:tr>${s.bas ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${hucreler.map((h) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr><w:p><w:pPr><w:spacing w:after="0" w:line="276" w:lineRule="auto"/></w:pPr>${kosular(h, { kalin: s.bas })}</w:p></w:tc>`).join("")}</w:tr>`;
      }).join("");
      govde.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TabloIzgara"/><w:tblW w:w="5000" w:type="pct"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${Array.from({ length: sutun }, () => "<w:gridCol/>").join("")}</w:tblGrid>${satirlar}</w:tbl><w:p/>`);
      continue;
    }
    if (oge.tur === "baslik") {
      oncekiSirali = false;
      const numara = oge.numara ? `<w:r><w:t xml:space="preserve">${xml(oge.numara)} </w:t></w:r>` : "";
      govde.push(`<w:p><w:pPr><w:pStyle w:val="Baslik${oge.seviye ?? 2}"/></w:pPr>${numara}${kosular(oge.parcalar)}</w:p>`);
      continue;
    }
    if (oge.tur === "alinti") {
      oncekiSirali = false;
      govde.push(`<w:p><w:pPr><w:pStyle w:val="Alinti"/></w:pPr>${kosular(oge.parcalar)}</w:p>`);
      continue;
    }
    if (oge.tur === "madde") {
      const seviye = Math.min(8, Math.max(0, oge.derinlik - 1));
      if (oge.isaret) {
        let numId = 1;
        if (oge.sirali) {
          /* Yeni sıralı liste: "1." ile başlayan ilk madde ya da önceki öğe sıralı liste değilse. */
          if ((oge.isaret === "1." && seviye === 0) || !oncekiSirali) {
            siraliListe += 1;
            numaralar.push({ id: 1 + siraliListe, soyut: 2 });
          }
          numId = 1 + siraliListe;
        }
        oncekiSirali = Boolean(oge.sirali) || (oncekiSirali && seviye > 0);
        govde.push(`<w:p><w:pPr><w:pStyle w:val="ListeParagrafi"/><w:numPr><w:ilvl w:val="${seviye}"/><w:numId w:val="${numId}"/></w:numPr></w:pPr>${kosular(oge.parcalar)}</w:p>`);
      } else {
        govde.push(`<w:p><w:pPr><w:pStyle w:val="ListeParagrafi"/><w:ind w:left="${720 * (seviye + 1)}"/></w:pPr>${kosular(oge.parcalar)}</w:p>`);
      }
      continue;
    }
    oncekiSirali = false;
    govde.push(`<w:p>${kosular(oge.parcalar)}</w:p>`);
  }

  const twip = (cm: number) => Math.round(cm * 567);
  const [en, boy] = ayar.sayfa === "Letter" ? [12240, 15840] : [11906, 16838];
  const altBilgi = ayar.sayfaNumarasi ? '<w:footerReference w:type="default" r:id="rIdAltBilgi"/>' : "";
  const belge = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${govde.join("")}<w:sectPr>${altBilgi}<w:pgSz w:w="${en}" w:h="${boy}"/><w:pgMar w:top="${twip(ayar.ust)}" w:right="${twip(ayar.sag)}" w:bottom="${twip(ayar.alt)}" w:left="${twip(ayar.sol)}" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const stil = (id: string, ad: string, ozellik: string, temel = "Normal", sonraki = "Normal") =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${ad}"/><w:basedOn w:val="${temel}"/><w:next w:val="${sonraki}"/><w:qFormat/>${ozellik}</w:style>`;
  const baslikBoy = [36, 30, 26, 24, 22, 22];
  const stiller = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="tr-TR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${baslikBoy.map((b, i) => stil(`Baslik${i + 1}`, `heading ${i + 1}`, `<w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${i === 0 ? 360 : 240}" w:after="120"/><w:outlineLvl w:val="${i}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${b}"/><w:szCs w:val="${b}"/></w:rPr>`)).join("")}${stil("Alinti", "Quote", '<w:pPr><w:ind w:left="720" w:right="720"/></w:pPr><w:rPr><w:i/></w:rPr>')}${stil("ListeParagrafi", "List Paragraph", '<w:pPr><w:spacing w:after="80"/><w:contextualSpacing/></w:pPr>')}<w:style w:type="table" w:styleId="TabloIzgara"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:left w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:right w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="808080"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="808080"/></w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="paragraph" w:styleId="AltBilgi"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:jc w:val="center"/><w:spacing w:after="0"/></w:pPr><w:rPr><w:sz w:val="20"/></w:rPr></w:style></w:styles>`;

  const seviyeler = (bicim: "bullet" | "decimal") => Array.from({ length: 9 }, (_, i) =>
    `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${bicim}"/><w:lvlText w:val="${bicim === "bullet" ? ["•", "◦", "▪"][i % 3] : `%${i + 1}.`}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`).join("");
  const numaralama = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${seviyeler("bullet")}</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>${seviyeler("decimal")}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>${numaralar.map((n) => `<w:num w:numId="${n.id}"><w:abstractNumId w:val="${n.soyut}"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>`).join("")}</w:numbering>`;

  const altBilgiXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:pPr><w:pStyle w:val="AltBilgi"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;

  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const girdiler = [
    { ad: "[Content_Types].xml", icerik: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { ad: "_rels/.rels", icerik: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { ad: "docProps/core.xml", icerik: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(bilgi.baslik)}</dc:title><dc:language>tr-TR</dc:language></cp:coreProperties>` },
    { ad: "word/document.xml", icerik: belge },
    { ad: "word/styles.xml", icerik: stiller },
    { ad: "word/numbering.xml", icerik: numaralama },
    { ad: "word/footer1.xml", icerik: altBilgiXml },
    { ad: "word/_rels/document.xml.rels", icerik: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStil" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rIdNumara" Type="${R}/numbering" Target="numbering.xml"/><Relationship Id="rIdAltBilgi" Type="${R}/footer" Target="footer1.xml"/></Relationships>` },
  ];
  return zipYaz(girdiler.map((g) => ({ ad: g.ad, icerik: Buffer.from(g.icerik, "utf8") })));
}
