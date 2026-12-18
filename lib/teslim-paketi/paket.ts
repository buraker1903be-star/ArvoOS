import { createHash } from "node:crypto";
import { belgeyiCoz } from "@/lib/arvolab-belge";
import { zipYaz } from "@/lib/xlsx";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { akisaCevir, ayarlariOku } from "./akis";
import { docxUret } from "./docx";
import { htmlUret, markdownUret } from "./erisilebilir";
import { pdfUret, type PdfYaziTipleri } from "./pdf";

/*
  TESLİM PAKETİ (14.12.2026, iş detayı → ArvoLab ile yaz ▾ → Teslim Paketi).

  Tek ZIP, tek sürüm: Word, PDF ve iki erişilebilir kaynak (HTML, Markdown)
  AYNI sürüm içeriğinden (arvoos_surum_icerigi) üretilir, canlı metinden
  değil. "Teslim bilgisi.txt" hangi sürümün paketlendiğini (kimlik, saat,
  kelime) ve her dosyanın SHA-256 özetini yazar: müşteriye giden dosyanın
  hangi sürüm olduğu sonradan tartışılmasın.

  Paket hazırlamak ya da indirmek hiçbir şey göndermez ve işi
  tamamlamaz: yalnızca bir dosya üretir. Müşteriye iletmek uzmanın
  ayrı, bilinçli işi.
*/

export type TeslimSurumu = {
  id: string;
  created_at: string;
  etiket: string | null;
  kelime: number;
  baslik: string;
  content: unknown;
  settings: unknown;
};

export { TESLIM_DOSYALARI } from "./dosyalar";

const zaman = (d: string) => istanbulDateTime(d, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Dosya adında kullanılamayan karakterler; Windows'ta da açılsın. */
export const dosyaAdi = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Çalışma";

export function teslimPaketiUret(surum: TeslimSurumu, yt: PdfYaziTipleri, is: { baslik: string }): { zip: Buffer; dosyalar: { ad: string; boy: number; ozet: string }[] } {
  const ayar = ayarlariOku(surum.settings);
  const akis = akisaCevir(belgeyiCoz(surum.content), ayar);
  const baslik = surum.baslik?.trim() || is.baslik;
  const altBaslik = `${zaman(surum.created_at)} sürümü${surum.etiket ? ` · ${surum.etiket}` : ""} · ${surum.kelime.toLocaleString("tr-TR")} kelime`;

  const icerik: [string, Buffer][] = [
    ["Metin.docx", docxUret(akis, ayar, { baslik })],
    ["Metin.pdf", pdfUret(akis, ayar, yt, { baslik })],
    ["Metin (erişilebilir).html", Buffer.from(htmlUret(akis, { baslik, altBaslik }), "utf8")],
    ["Metin.md", Buffer.from(markdownUret(akis, { baslik, altBaslik }), "utf8")],
  ];
  const dosyalar = icerik.map(([ad, veri]) => ({ ad, boy: veri.length, ozet: createHash("sha256").update(veri).digest("hex") }));
  const bilgi = [
    "TESLİM PAKETİ",
    "",
    `İş: ${is.baslik}`,
    `Çalışma: ${baslik}`,
    `Sürüm: ${surum.id}`,
    `Sürüm zamanı: ${zaman(surum.created_at)}`,
    ...(surum.etiket ? [`Sürüm notu: ${surum.etiket}`] : []),
    `Kelime: ${surum.kelime.toLocaleString("tr-TR")}`,
    `Sayfa: ${ayar.sayfa}, kenar boşlukları üst ${ayar.ust} / alt ${ayar.alt} / sol ${ayar.sol} / sağ ${ayar.sag} cm`,
    "",
    "Dosyalar (SHA-256):",
    ...dosyalar.map((d) => `  ${d.ad}  ${d.ozet}`),
    "",
    "Bu paket ArvoOS'ta hazırlandı; müşteriye kendiliğinden gönderilmedi.",
    "",
  ].join("\r\n");
  const girdiler = [...icerik, ["Teslim bilgisi.txt", Buffer.from(bilgi, "utf8")] as [string, Buffer]];
  return { zip: zipYaz(girdiler.map(([ad, veri]) => ({ ad, icerik: veri }))), dosyalar };
}
