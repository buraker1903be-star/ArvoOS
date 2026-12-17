import { deflateSync } from "node:zlib";
import type { AkisOgesi, AkisPara, Parca, SayfaAyarlari } from "./akis";
import type { YaziTipi } from "./ttf";
import type { PdfGorseli } from "@/lib/pdf/gorsel";

/*
  TESLİM PAKETİ PDF'İ (14.12.2026).

  Sunucuda PDF üreten bir kütüphane yok ve ArvoLab'ın PDF'i tarayıcının
  yazdırma penceresinden çıkıyor; teslim paketi ise tek tıkla, sunucuda,
  SEÇİLEN SÜRÜMDEN üretilmeli. PDF burada elle yazılıyor: metin seçilebilir
  ve aranabilir kalsın diye yazı tipi gömülü (Type0 / CIDFontType2,
  Identity-H) ve her glifin Unicode karşılığı ToUnicode tablosunda —
  ekran okuyucu ve kopyala-yapıştır Türkçe karakterleri doğru alır.
  Belge dili (tr-TR) ve başlığı katalogda. Etiketli (Tagged) PDF DEĞİL:
  yapı ağacı ayrı bir iş; erişilebilir okuma için pakette ayrıca
  anlamsal HTML ve Markdown var.

  Dizgi sade: sola yaslı paragraflar, başlıklar kalın ve büyük, maddeler
  girintili, tablolar eşit sütunlu ve çizgili, sayfa altında numara.
  İtalik için ayrı bir yazı tipi gömülmüyor; metin eğik çiziliyor.
*/

export type PdfYaziTipleri = { duz: YaziTipi; kalin: YaziTipi };

/*
  ANTET (14.12.2026, doçentlik değerlendirme raporu). Verilirse her
  sayfanın üst kenar boşluğuna logo (yoksa harf monogramı) + unvan + ince
  çizgi, alt kenar boşluğuna sol metin (rapor no · tarih) ve sağda
  "Sayfa X / Y" basılır; ortadaki düz sayfa numarası basılmaz. Teslim
  paketi antet vermez, çıktısı değişmez.
*/
export type PdfAnteti = { logo: PdfGorseli | null; harf: string; unvan: string; altUnvan?: string; altSol: string };
type Stil = { kalin: boolean; italik: boolean; alti: boolean; boy: number };
type Kutu = { metin: string; stil: Stil; en: number };
type Satir = { kutular: (Kutu & { x: number })[]; yukseklik: number };

const CM = 72 / 2.54;
const SAYFA = { A4: [595.28, 841.89], Letter: [612, 792] } as const;
const GOVDE = 10.5;
const BASLIK_BOY = [17, 14.5, 12.5, 11.5, 11, 10.5];
const SATIR_ARALIGI = 1.45;
const GIRINTI = 18;

const sayi = (n: number) => (Math.round(n * 100) / 100).toString();

class Kalem {
  /** Kullanılan glifler ve Unicode karşılıkları (ToUnicode ve W dizisi için). */
  kullanilan = new Map<number, string>();
  readonly yt: YaziTipi;
  constructor(yt: YaziTipi) { this.yt = yt; }
  glifler(metin: string): number[] {
    const sonuc: number[] = [];
    for (const ch of metin) {
      let g = this.yt.glif(ch.codePointAt(0) ?? 63);
      let karsilik = ch;
      /* Yazı tipinde olmayan karakter boş kutu yerine "?" basılır; ToUnicode da "?" der, sessiz bir kayıp olmaz. */
      if (g === 0) { g = this.yt.glif(63); karsilik = "?"; }
      if (!this.kullanilan.has(g)) this.kullanilan.set(g, karsilik);
      sonuc.push(g);
    }
    return sonuc;
  }
  en(metin: string, boy: number): number {
    let t = 0;
    for (const ch of metin) {
      const g = this.yt.glif(ch.codePointAt(0) ?? 63) || this.yt.glif(63);
      t += this.yt.genislik(g);
    }
    return (t * boy) / this.yt.birim;
  }
  hex(metin: string): string {
    return "<" + this.glifler(metin).map((g) => g.toString(16).padStart(4, "0")).join("") + ">";
  }
}

/*
  TABLO SÜTUN GENİŞLİKLERİ (17.12.2026). Oranlar istenen genişliği verir;
  en uzun kelimesi sığmayan sütun bu en aza büyütülür, fark payı olan
  sütunlardan oranlarıyla alınır. Eskiden genişlik yalnızca orandan
  geliyordu ve dar sütunda tek kelime harf harf bölünüyordu: doçentlik
  raporunun "Sayılan puan" sütununda "Kriter doğrulaması bekleniyor"
  "doğrulama / sı" diye kırılıyordu. En azların toplamı sayfaya sığmıyorsa
  istenen genişlik korunur ve satırla yine harf harf böler (son çare).
*/
export function sutunEnleri(istenen: number[], enAz: number[], toplam: number): number[] {
  if (enAz.reduce((a, b) => a + b, 0) > toplam) return istenen;
  const enler = [...istenen];
  const sabit = new Set<number>();
  for (let tur = 0; tur < enler.length; tur++) {
    const dar = enler.map((e, i) => (!sabit.has(i) && e < enAz[i] - 1e-6 ? i : -1)).filter((i) => i >= 0);
    if (!dar.length) break;
    for (const i of dar) { sabit.add(i); enler[i] = enAz[i]; }
    const serbest = enler.map((_, i) => i).filter((i) => !sabit.has(i));
    const kalan = toplam - [...sabit].reduce((a, i) => a + enler[i], 0);
    const oranToplami = serbest.reduce((a, i) => a + istenen[i], 0);
    for (const i of serbest) enler[i] = oranToplami > 0 ? (kalan * istenen[i]) / oranToplami : kalan / serbest.length;
  }
  return enler;
}

export function pdfUret(akis: AkisOgesi[], ayar: SayfaAyarlari, yt: PdfYaziTipleri, bilgi: { baslik: string; yazar?: string; uretici?: string }, antet?: PdfAnteti): Buffer {
  const kalemler = { duz: new Kalem(yt.duz), kalin: new Kalem(yt.kalin) };
  const kalem = (s: Stil) => (s.kalin ? kalemler.kalin : kalemler.duz);
  const [EN, BOY] = SAYFA[ayar.sayfa];
  const sol = ayar.sol * CM;
  const sag = EN - ayar.sag * CM;
  const ust = BOY - ayar.ust * CM;
  const alt = ayar.alt * CM;

  const sayfalar: string[][] = [];
  let sayfa: string[] = [];
  let y = ust;
  const yeniSayfa = () => { sayfalar.push(sayfa); sayfa = []; y = ust; };

  /* Parçaları kelime kutularına böler: kelime içinde stil değişebilir (kalın hece), boşluk ayrı kutu. */
  const kutula = (parcalar: Parca[], temel: Partial<Stil> & { boy: number }): (Kutu | "kesme")[][] => {
    const kelimeler: (Kutu | "kesme")[][] = [];
    let kelime: (Kutu | "kesme")[] = [];
    const bitir = () => { if (kelime.length) kelimeler.push(kelime); kelime = []; };
    for (const p of parcalar) {
      if ("kesme" in p) { bitir(); kelimeler.push(["kesme"]); continue; }
      const stil: Stil = { kalin: Boolean(temel.kalin || p.kalin), italik: Boolean(temel.italik || p.italik), alti: Boolean(p.alti), boy: temel.boy };
      for (const parca of p.metin.split(/(\s+)/)) {
        if (!parca) continue;
        if (/^\s+$/.test(parca)) { bitir(); kelimeler.push([{ metin: " ", stil, en: kalem(stil).en(" ", stil.boy) }]); continue; }
        kelime.push({ metin: parca, stil, en: kalem(stil).en(parca, stil.boy) });
      }
    }
    bitir();
    return kelimeler;
  };

  /* Açgözlü satır kırma; sığmayan tek kelime harf harf bölünür. */
  const satirla = (kelimeler: (Kutu | "kesme")[][], genislik: number, boy: number): Satir[] => {
    const satirlar: Satir[] = [];
    let satir: (Kutu & { x: number })[] = [];
    let x = 0;
    const yukseklik = boy * SATIR_ARALIGI;
    const kapat = () => {
      while (satir.length && satir[satir.length - 1].metin === " ") satir.pop();
      satirlar.push({ kutular: satir, yukseklik });
      satir = []; x = 0;
    };
    for (const kelime of kelimeler) {
      if (kelime[0] === "kesme") { kapat(); continue; }
      const kutular = kelime as Kutu[];
      const toplam = kutular.reduce((t, k) => t + k.en, 0);
      if (kutular.length === 1 && kutular[0].metin === " ") {
        if (x > 0) { satir.push({ ...kutular[0], x }); x += kutular[0].en; }
        continue;
      }
      if (x + toplam > genislik && x > 0) kapat();
      if (toplam > genislik) {
        for (const k of kutular) {
          let parca = "";
          for (const ch of k.metin) {
            const en = kalem(k.stil).en(parca + ch, k.stil.boy);
            if (x + en > genislik && (parca || x > 0)) {
              if (parca) satir.push({ ...k, metin: parca, en: kalem(k.stil).en(parca, k.stil.boy), x });
              kapat(); parca = ch;
            } else parca += ch;
          }
          if (parca) { const en = kalem(k.stil).en(parca, k.stil.boy); satir.push({ ...k, metin: parca, en, x }); x += en; }
        }
        continue;
      }
      for (const k of kutular) { satir.push({ ...k, x }); x += k.en; }
    }
    if (satir.length || !satirlar.length) kapat();
    return satirlar;
  };

  const metinCiz = (k: Kutu, x: number, taban: number, hedef: string[]) => {
    const ad = k.stil.kalin ? "/F2" : "/F1";
    /* Eğik yazı: metin matrisinde ~12° yatık (c = 0,21). */
    const egim = k.stil.italik ? 0.21 : 0;
    hedef.push(`BT ${ad} ${sayi(k.stil.boy)} Tf 1 0 ${egim} 1 ${sayi(x)} ${sayi(taban)} Tm ${kalem(k.stil).hex(k.metin)} Tj ET`);
    if (k.stil.alti) hedef.push(`${sayi(Math.max(0.5, k.stil.boy / 18))} w ${sayi(x)} ${sayi(taban - k.stil.boy * 0.12)} m ${sayi(x + k.en)} ${sayi(taban - k.stil.boy * 0.12)} l S`);
  };

  const paragrafCiz = (p: AkisPara) => {
    const baslik = p.tur === "baslik";
    const boy = baslik ? BASLIK_BOY[(p.seviye ?? 2) - 1] : GOVDE;
    const girinti = p.tur === "alinti" ? GIRINTI * 1.5 + p.derinlik * GIRINTI : p.derinlik * GIRINTI;
    const parcalar: Parca[] = baslik && p.numara ? [{ metin: `${p.numara} ` }, ...p.parcalar] : p.parcalar;
    const kelimeler = kutula(parcalar, { boy, kalin: baslik, italik: p.tur === "alinti" });
    const genislik = sag - sol - girinti - (p.tur === "alinti" ? GIRINTI : 0);
    const satirlar = satirla(kelimeler, genislik, boy);
    const once = baslik ? boy * 1.1 : 0;
    const sonra = baslik ? boy * 0.45 : boy * 0.55;
    /* Başlık sayfanın dibinde yalnız kalmasın: başlık + iki gövde satırı sığmıyorsa yeni sayfa. */
    const gereken = once + satirlar[0].yukseklik + (baslik ? GOVDE * SATIR_ARALIGI * 2 : 0);
    if (y - gereken < alt && y < ust) yeniSayfa();
    if (y < ust) y -= once;
    satirlar.forEach((s, i) => {
      if (y - s.yukseklik < alt) yeniSayfa();
      const taban = y - boy * 1.05;
      if (i === 0 && p.isaret) {
        const stil: Stil = { kalin: false, italik: false, alti: false, boy };
        const en = kalem(stil).en(p.isaret, boy);
        metinCiz({ metin: p.isaret, stil, en }, sol + girinti - en - 5, taban, sayfa);
      }
      s.kutular.forEach((k) => metinCiz(k, sol + girinti + k.x, taban, sayfa));
      y -= s.yukseklik;
    });
    y -= sonra;
  };

  const tabloCiz = (t: Extract<AkisOgesi, { tur: "tablo" }>) => {
    const sutun = Math.max(...t.satirlar.map((s) => s.hucreler.length));
    const toplam = sag - sol;
    const oranlar = t.oranlar && t.oranlar.length === sutun ? t.oranlar : Array.from({ length: sutun }, () => 1);
    const oranToplami = oranlar.reduce((a, b) => a + b, 0);
    const bosluk = 4;
    const boy = t.boy ?? GOVDE - 1;
    const kutulu = t.satirlar.map((satir) => satir.hucreler.map((h) => kutula(h, { boy, kalin: satir.bas })));
    /* Sütun en uzun KELİMESİNİ taşıyacak kadar geniş (17.12.2026): bkz. sutunEnleri. */
    const enAz = Array.from({ length: sutun }, (_, i) => Math.max(0, ...kutulu.flatMap((hs) => (hs[i] ?? []).map((kel) =>
      kel[0] === "kesme" ? 0 : (kel as Kutu[]).reduce((tt, k) => tt + k.en, 0)))) + bosluk * 2 + 0.5);
    const enler = sutunEnleri(oranlar.map((o) => (toplam * o) / oranToplami), enAz, toplam);
    const xler = enler.map((_, i) => sol + enler.slice(0, i).reduce((a, b) => a + b, 0));
    /*
      BAŞLIK TEKRARI (17.12.2026, iş raporu). Çok sayfalı tabloda ikinci
      sayfadan sonra sütunların ne olduğu görünmüyordu. basTekrar verilirse
      tablonun başındaki başlık satırları her yeni sayfada önce basılır.
      Başlık satırı da kendi başına sayfa sonuna düşmez: başlık + ilk veri
      satırı sığmıyorsa ikisi birlikte yeni sayfaya geçer.
    */
    const basSayisi = t.basTekrar ? t.satirlar.findIndex((s) => !s.bas) : 0;
    const olcu = t.satirlar.map((_, sira) => {
      const hucreSatirlari = kutulu[sira].map((kel, i) => satirla(kel, enler[i] - bosluk * 2, boy));
      return { hucreSatirlari, yukseklik: Math.max(...hucreSatirlari.map((ss) => ss.reduce((tt, s) => tt + s.yukseklik, 0))) + bosluk * 2 };
    });
    const basYuksekligi = basSayisi > 0 ? olcu.slice(0, basSayisi).reduce((a, o) => a + o.yukseklik, 0) : 0;
    const satirCiz = (sira: number) => {
      const satir = t.satirlar[sira];
      const { hucreSatirlari, yukseklik } = olcu[sira];
      hucreSatirlari.forEach((ss, i) => {
        const x0 = xler[i];
        sayfa.push(`0.6 w ${satir.bas ? "0.94 g " : ""}${sayi(x0)} ${sayi(y - yukseklik)} ${sayi(enler[i])} ${sayi(yukseklik)} re ${satir.bas ? "B 0 g" : "S"}`);
        let yy = y - bosluk;
        for (const s of ss) {
          const taban = yy - boy * 1.05;
          s.kutular.forEach((k) => metinCiz(k, x0 + bosluk + k.x, taban, sayfa));
          yy -= s.yukseklik;
        }
      });
      y -= yukseklik;
    };
    for (let sira = 0; sira < t.satirlar.length; sira++) {
      const { yukseklik } = olcu[sira];
      const basta = sira < basSayisi;
      /* Tekrarlanan başlığın altına en az bir veri satırı sığmalı. */
      const gereken = basta && sira === basSayisi - 1 && olcu[sira + 1] ? yukseklik + olcu[sira + 1].yukseklik : yukseklik;
      if (y - gereken < alt && y < ust) {
        yeniSayfa();
        if (basSayisi > 0 && !basta && y - basYuksekligi - yukseklik >= alt) for (let b = 0; b < basSayisi; b++) satirCiz(b);
      }
      satirCiz(sira);
    }
    y -= GOVDE * 0.8;
  };

  for (const oge of akis) {
    if (oge.tur === "tablo") tabloCiz(oge);
    else paragrafCiz(oge);
  }
  sayfalar.push(sayfa);

  if (antet) {
    const toplamSayfa = sayfalar.length;
    const dz = (metin: string, boy: number, kalin = false): Kutu => {
      const stil: Stil = { kalin, italik: false, alti: false, boy };
      return { metin, stil, en: kalem(stil).en(metin, boy) };
    };
    const ustTaban = BOY - Math.max(18, ayar.ust * CM * 0.35);
    const logoBoy = 30;
    sayfalar.forEach((s, i) => {
      // Üst: logo (ya da monogram) solda, unvan yanında; altında ince çizgi.
      let x = sol;
      if (antet.logo) {
        const en = Math.min(120, (antet.logo.en / antet.logo.boy) * logoBoy);
        const boy = (antet.logo.boy / antet.logo.en) * en;
        s.unshift(`q ${sayi(en)} 0 0 ${sayi(boy)} ${sayi(sol)} ${sayi(ustTaban - boy + 6)} cm /Im1 Do Q`);
        x = sol + en + 10;
      } else {
        s.unshift(`q 0.12 0.24 0.43 rg ${sayi(sol)} ${sayi(ustTaban - logoBoy + 6)} ${logoBoy} ${logoBoy} re f Q`);
        const h = dz(antet.harf.slice(0, 2).toLocaleUpperCase("tr-TR"), 14, true);
        s.push(`1 g`);
        metinCiz(h, sol + (logoBoy - h.en) / 2, ustTaban - logoBoy + 6 + (logoBoy - 14 * 0.72) / 2, s);
        s.push(`0 g`);
        x = sol + logoBoy + 10;
      }
      metinCiz(dz(antet.unvan, 11, true), x, ustTaban - 10, s);
      if (antet.altUnvan) metinCiz(dz(antet.altUnvan, 8.5), x, ustTaban - 22, s);
      const cizgiY = ustTaban - logoBoy - 2;
      s.push(`0.5 w 0.6 G ${sayi(sol)} ${sayi(cizgiY)} m ${sayi(sag)} ${sayi(cizgiY)} l S 0 G`);
      // Alt: sol metin ve "Sayfa X / Y".
      const altY = alt / 2;
      s.push(`0.5 w 0.6 G ${sayi(sol)} ${sayi(altY + 12)} m ${sayi(sag)} ${sayi(altY + 12)} l S 0 G`);
      metinCiz(dz(antet.altSol, 8.5), sol, altY, s);
      const sayfaYazisi = dz(`Sayfa ${i + 1} / ${toplamSayfa}`, 8.5);
      metinCiz(sayfaYazisi, sag - sayfaYazisi.en, altY, s);
    });
  } else if (ayar.sayfaNumarasi) {
  /* Sayfa numarası: her sayfanın altında ortada, alt kenar boşluğunun yarısında. */
    sayfalar.forEach((s, i) => {
      const stil: Stil = { kalin: false, italik: false, alti: false, boy: 9 };
      const metin = String(i + 1);
      const en = kalemler.duz.en(metin, 9);
      metinCiz({ metin, stil, en }, (EN - en) / 2, alt / 2, s);
    });
  }

  return pdfYaz(sayfalar.map((s) => s.join("\n")), [EN, BOY], kalemler, bilgi, antet?.logo ?? null);
}

function utf16(metin: string): string {
  let h = "FEFF";
  for (let i = 0; i < metin.length; i++) h += metin.charCodeAt(i).toString(16).padStart(4, "0");
  return `<${h}>`;
}

function pdfYaz(icerikler: string[], [EN, BOY]: readonly [number, number], kalemler: { duz: Kalem; kalin: Kalem }, bilgi: { baslik: string; yazar?: string; uretici?: string }, logo: PdfGorseli | null): Buffer {
  const nesneler: (Buffer | string)[] = [];
  const ekle = (govde: Buffer | string) => { nesneler.push(govde); return nesneler.length; };
  const akisNesnesi = (sozluk: string, veri: Buffer) => {
    const sikisik = deflateSync(veri);
    return Buffer.concat([Buffer.from(`<< ${sozluk} /Length ${sikisik.length} /Filter /FlateDecode >>\nstream\n`, "latin1"), sikisik, Buffer.from("\nendstream", "latin1")]);
  };

  const yaziTipi = (k: Kalem, adi: string) => {
    const yt = k.yt;
    const olcek = 1000 / yt.birim;
    const dosya = ekle(akisNesnesi(`/Length1 ${yt.veri.length}`, yt.veri));
    const tanim = ekle(`<< /Type /FontDescriptor /FontName /${adi} /Flags 34 /FontBBox [${yt.kutu.map((v) => Math.round(v * olcek)).join(" ")}] /ItalicAngle ${yt.italikAci} /Ascent ${Math.round(yt.yukari * olcek)} /Descent ${Math.round(yt.asagi * olcek)} /CapHeight ${Math.round(yt.yukari * olcek * 0.9)} /StemV ${adi.includes("Bold") ? 140 : 80} /FontFile2 ${dosya} 0 R >>`);
    const glifler = [...k.kullanilan.keys()].sort((a, b) => a - b);
    const w = glifler.map((g) => `${g} [${Math.round(yt.genislik(g) * olcek)}]`).join(" ");
    const cid = ekle(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /${adi} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${tanim} 0 R /CIDToGIDMap /Identity /DW 1000 /W [${w}] >>`);
    const satirlar: string[] = [];
    for (let i = 0; i < glifler.length; i += 100) {
      const parca = glifler.slice(i, i + 100);
      satirlar.push(`${parca.length} beginbfchar`);
      for (const g of parca) {
        const u = k.kullanilan.get(g) ?? "?";
        let hex = "";
        for (let j = 0; j < u.length; j++) hex += u.charCodeAt(j).toString(16).padStart(4, "0");
        satirlar.push(`<${g.toString(16).padStart(4, "0")}> <${hex}>`);
      }
      satirlar.push("endbfchar");
    }
    const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${satirlar.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
    const unicode = ekle(akisNesnesi("", Buffer.from(cmap, "latin1")));
    return ekle(`<< /Type /Font /Subtype /Type0 /BaseFont /${adi} /Encoding /Identity-H /DescendantFonts [${cid} 0 R] /ToUnicode ${unicode} 0 R >>`);
  };

  /* Sıra: önce yazı tipleri (kullanılan glifler içerik üretilirken toplandı), sonra sayfalar. */
  const f1 = yaziTipi(kalemler.duz, "DejaVuSerif");
  const f2 = yaziTipi(kalemler.kalin, "DejaVuSerif-Bold");
  /* Logo bir kez gömülür, her sayfa aynı nesneye başvurur. */
  let gorsel = 0;
  if (logo) {
    const maske = logo.maske ? ekle(Buffer.concat([Buffer.from(`<< ${logo.maske.sozluk} /Length ${logo.maske.veri.length} >>\nstream\n`, "latin1"), logo.maske.veri, Buffer.from("\nendstream", "latin1")])) : 0;
    gorsel = ekle(Buffer.concat([Buffer.from(`<< ${logo.sozluk}${maske ? ` /SMask ${maske} 0 R` : ""} /Length ${logo.veri.length} >>\nstream\n`, "latin1"), logo.veri, Buffer.from("\nendstream", "latin1")]));
  }
  const sayfalarNo = nesneler.length + 1 + icerikler.length * 2;
  const sayfaNolari: number[] = [];
  for (const icerik of icerikler) {
    const akis = ekle(akisNesnesi("", Buffer.from(icerik, "latin1")));
    sayfaNolari.push(ekle(`<< /Type /Page /Parent ${sayfalarNo} 0 R /MediaBox [0 0 ${sayi(EN)} ${sayi(BOY)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${gorsel ? ` /XObject << /Im1 ${gorsel} 0 R >>` : ""} >> /Contents ${akis} 0 R >>`));
  }
  const kokSayfalar = ekle(`<< /Type /Pages /Kids [${sayfaNolari.map((n) => `${n} 0 R`).join(" ")}] /Count ${sayfaNolari.length} >>`);
  if (kokSayfalar !== sayfalarNo) throw new Error("PDF nesne sırası bozuk.");
  const katalog = ekle(`<< /Type /Catalog /Pages ${kokSayfalar} 0 R /Lang (tr-TR) /ViewerPreferences << /DisplayDocTitle true >> >>`);
  const bilgiNo = ekle(`<< /Title ${utf16(bilgi.baslik)}${bilgi.yazar ? ` /Author ${utf16(bilgi.yazar)}` : ""} /Producer ${utf16(bilgi.uretici ?? "ArvoOS Teslim Paketi")} >>`);

  const parcalar: Buffer[] = [Buffer.from("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n", "latin1")];
  let konum = parcalar[0].length;
  const konumlar: number[] = [];
  nesneler.forEach((n, i) => {
    konumlar.push(konum);
    const govde = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, "latin1"), typeof n === "string" ? Buffer.from(n, "latin1") : n, Buffer.from("\nendobj\n", "latin1")]);
    parcalar.push(govde);
    konum += govde.length;
  });
  const xref = [`xref\n0 ${nesneler.length + 1}\n0000000000 65535 f \n`, ...konumlar.map((k) => `${String(k).padStart(10, "0")} 00000 n \n`)].join("");
  parcalar.push(Buffer.from(`${xref}trailer\n<< /Size ${nesneler.length + 1} /Root ${katalog} 0 R /Info ${bilgiNo} 0 R >>\nstartxref\n${konum}\n%%EOF\n`, "latin1"));
  return Buffer.concat(parcalar);
}
