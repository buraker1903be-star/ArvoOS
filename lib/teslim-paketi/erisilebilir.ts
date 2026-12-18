import type { AkisOgesi, AkisPara, Parca } from "./akis";

/*
  TESLİM PAKETİNİN ERİŞİLEBİLİR KAYNAKLARI (14.12.2026).

  PDF etiketsiz (pdf.ts başındaki not); ekran okuyucu, büyütme ve yeniden
  akış için pakette metnin anlamsal iki kaynağı daha var:

    HTML  lang="tr", tek h1 (çalışmanın adı), belge başlıkları bir düzey
          aşağıda (h2…h6), gerçek listeler (ul/ol), tablo başlık hücreleri
          th scope="col", alıntı blockquote. Dış kaynak, betik, görsel yok;
          dosya tek başına açılır.
    MD    Markdown: düz metin düzenleyicide okunur, başka biçime çevrilir.

  Metin her iki çıktıda da kaçırılır; uzmanın belgesine yapıştırılmış bir
  "<script>" paketi açan kişinin tarayıcısında çalışmamalı.
*/

const kac = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function satirIci(parcalar: Parca[]): string {
  return parcalar.map((p) => {
    if ("kesme" in p) return "<br>";
    let m = kac(p.metin);
    if (p.alti) m = `<u>${m}</u>`;
    if (p.italik) m = `<em>${m}</em>`;
    if (p.kalin) m = `<strong>${m}</strong>`;
    return m;
  }).join("");
}

export function htmlUret(akis: AkisOgesi[], bilgi: { baslik: string; altBaslik: string }): string {
  const govde: string[] = [];
  /* Açık liste yığını: her düzeyde ul ya da ol. */
  const yigin: ("ul" | "ol")[] = [];
  let acikMadde = false;
  const listeKapat = (derinlik: number) => {
    while (yigin.length > derinlik) {
      if (acikMadde) { govde.push("</li>"); }
      govde.push(`</${yigin.pop()}>`);
      acikMadde = yigin.length > 0;
    }
  };

  for (const oge of akis) {
    if (oge.tur !== "madde") listeKapat(0);
    if (oge.tur === "tablo") {
      const [ilk, ...kalan] = oge.satirlar;
      const bas = ilk?.bas ? ilk : null;
      const satirlar = bas ? kalan : oge.satirlar;
      govde.push("<table>");
      if (bas) govde.push(`<thead><tr>${bas.hucreler.map((h) => `<th scope="col">${satirIci(h)}</th>`).join("")}</tr></thead>`);
      govde.push(`<tbody>${satirlar.map((s) => `<tr>${s.hucreler.map((h) => (s.bas ? `<th scope="col">${satirIci(h)}</th>` : `<td>${satirIci(h)}</td>`)).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    const p = oge as AkisPara;
    if (p.tur === "baslik") {
      const d = Math.min(6, (p.seviye ?? 2) + 1);
      govde.push(`<h${d}>${p.numara ? `${kac(p.numara)} ` : ""}${satirIci(p.parcalar)}</h${d}>`);
      continue;
    }
    if (p.tur === "alinti") { govde.push(`<blockquote><p>${satirIci(p.parcalar)}</p></blockquote>`); continue; }
    if (p.tur === "madde") {
      const etiket = p.sirali ? "ol" : "ul";
      if (yigin.length > p.derinlik) listeKapat(p.derinlik);
      if (p.isaret) {
        if (yigin.length === p.derinlik && yigin[p.derinlik - 1] !== etiket) listeKapat(p.derinlik - 1);
        while (yigin.length < p.derinlik) { govde.push(`<${etiket}>`); yigin.push(etiket); acikMadde = false; }
        if (acikMadde) govde.push("</li>");
        govde.push(`<li><p>${satirIci(p.parcalar)}</p>`);
        acikMadde = true;
      } else {
        govde.push(`<p>${satirIci(p.parcalar)}</p>`);
      }
      continue;
    }
    govde.push(`<p>${satirIci(p.parcalar)}</p>`);
  }
  listeKapat(0);

  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${kac(bilgi.baslik)}</title>
<style>
body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:1.125rem/1.7 Georgia,"Times New Roman",serif;color:#1a1a1a;background:#fff}
h1,h2,h3,h4,h5,h6{line-height:1.3;margin:1.6em 0 .5em}
p.alt{color:#4a4a4a;font-size:1rem}
blockquote{margin:1em 0;padding-left:1em;border-left:4px solid #6b6b6b;font-style:italic}
table{border-collapse:collapse;width:100%;margin:1em 0}
th,td{border:1px solid #6b6b6b;padding:.4em .6em;text-align:left;vertical-align:top}
th{background:#eee}
@media (prefers-color-scheme:dark){body{background:#121212;color:#ececec}p.alt{color:#c4c4c4}th{background:#2a2a2a}th,td,blockquote{border-color:#9a9a9a}}
</style>
</head>
<body>
<main>
<article>
<header><h1>${kac(bilgi.baslik)}</h1><p class="alt">${kac(bilgi.altBaslik)}</p></header>
${govde.join("\n")}
</article>
</main>
</body>
</html>
`;
}

function mdSatirIci(parcalar: Parca[]): string {
  return parcalar.map((p) => {
    if ("kesme" in p) return "  \n";
    /* Markdown'ın kendi işaretleri metinde kaçırılır; yoksa "*önemli*" yazan cümle italiğe döner. */
    let m = p.metin.replace(/([\\`*_[\]#|<>])/g, "\\$1");
    if (p.italik) m = `_${m}_`;
    if (p.kalin) m = `**${m}**`;
    return m;
  }).join("");
}

export function markdownUret(akis: AkisOgesi[], bilgi: { baslik: string; altBaslik: string }): string {
  const satirlar: string[] = [`# ${bilgi.baslik}`, "", bilgi.altBaslik, ""];
  for (const oge of akis) {
    if (oge.tur === "tablo") {
      const sutun = Math.max(...oge.satirlar.map((s) => s.hucreler.length));
      const satir = (h: Parca[][]) => `| ${Array.from({ length: sutun }, (_, i) => mdSatirIci(h[i] ?? []).replace(/\n/g, " ")).join(" | ")} |`;
      const [ilk, ...kalan] = oge.satirlar;
      satirlar.push(satir(ilk.hucreler), `|${Array.from({ length: sutun }, () => " --- |").join("")}`, ...kalan.map((s) => satir(s.hucreler)), "");
      continue;
    }
    if (oge.tur === "baslik") { satirlar.push(`${"#".repeat(Math.min(6, (oge.seviye ?? 2) + 1))} ${oge.numara ? `${oge.numara} ` : ""}${mdSatirIci(oge.parcalar)}`, ""); continue; }
    if (oge.tur === "alinti") { satirlar.push(`> ${mdSatirIci(oge.parcalar)}`, ""); continue; }
    if (oge.tur === "madde") {
      const girinti = "   ".repeat(Math.max(0, oge.derinlik - 1));
      satirlar.push(oge.isaret ? `${girinti}${oge.sirali ? oge.isaret : "-"} ${mdSatirIci(oge.parcalar)}` : `${girinti}   ${mdSatirIci(oge.parcalar)}`);
      continue;
    }
    if (satirlar[satirlar.length - 1] !== "") satirlar.push("");
    satirlar.push(mdSatirIci(oge.parcalar), "");
  }
  return satirlar.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}
