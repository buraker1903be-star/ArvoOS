/*
  PDF SAYFA METNİ (14.12.2026). Doçentlik kriter taslağında her kural
  ÜAK PDF'inin bir SAYFASINA ve BENDİNE bağlanıyor ve kuralın alıntısının
  o sayfada gerçekten geçtiği sunucuda denetleniyor; bunun için PDF'in
  sayfa sayfa metni gerekiyor. Saf modül; testi
  tests/unit/pdf-sayfa-metni.test.ts (gerçek ÜAK belgeleriyle).

  Neden kütüphane değil: depoda PDF okuyucu yok ve paket kurulumu bu
  ortamda kapalı. ÜAK belgeleri Word'den basılıyor ve dar bir alt küme
  kullanıyor: FlateDecode akışları, nesne akışları (ObjStm), Identity-H
  Type0 ve WinAnsi TrueType yazı tipleri, ToUnicode eşlemleri. Bu modül
  YALNIZCA metni çıkarır; düzen (sütun hizası, sözcük arası boşluğun
  kesin yeri) yaklaşıktır. Denetim bu yüzden boşlukları ve satır
  sonlarını tek boşluğa indirerek karşılaştırır (metniDuzle).

  Çapraz başvuru tablosu okunmaz: dosyadaki bütün "N 0 obj" nesneleri ve
  nesne akışlarının içindekiler taranır. Artımlı güncellemede aynı nesne
  iki kez geçerse SONUNCUSU kalır (PDF'in kendi kuralı da bu).
*/
import { inflateSync, constants as zlibSabitleri } from "node:zlib";

export const PDF_EN_BUYUK = 10 * 1024 * 1024;
export const PDF_EN_COK_SAYFA = 80;
/* Sıkıştırma bombasına karşı: tek akış açıldığında en çok 16 MB. */
const AKIS_EN_BUYUK = 16 * 1024 * 1024;

/* Sınıf alanları açıkça yazılı: birim testleri tür ayıklamayla koşuyor ve kurucu parametresi alanı (parameter property) orada desteklenmiyor. */
class Ad { readonly ad: string; constructor(ad: string) { this.ad = ad; } }
class Ref { readonly no: number; constructor(no: number) { this.no = no; } }
class Dizgi { readonly bayt: string; constructor(bayt: string) { this.bayt = bayt; } }
class Sozluk {
  readonly d: Record<string, Deger>;
  akis: { bas: number; uzunluk: Deger; veri?: string } | null = null;
  constructor(d: Record<string, Deger>) { this.d = d; }
}
type Deger = null | boolean | number | Ad | Ref | Dizgi | Sozluk | Deger[];

const BOSLUK = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const AYRAC = new Set("()<>[]{}/%".split("").map((c) => c.charCodeAt(0)));

/* Latin-1 metin üzerinde çalışan küçük ayrıştırıcı: her bayt bir karakter. */
class Okuyucu {
  readonly s: string;
  i: number;
  constructor(s: string, i = 0) { this.s = s; this.i = i; }

  bosluk() {
    const s = this.s;
    while (this.i < s.length) {
      const c = s.charCodeAt(this.i);
      if (BOSLUK.has(c)) this.i++;
      else if (c === 0x25) { // % yorum
        while (this.i < s.length && s[this.i] !== "\n" && s[this.i] !== "\r") this.i++;
      } else break;
    }
  }

  sozcuk(): string {
    const bas = this.i;
    while (this.i < this.s.length) {
      const c = this.s.charCodeAt(this.i);
      if (BOSLUK.has(c) || AYRAC.has(c)) break;
      this.i++;
    }
    return this.s.slice(bas, this.i);
  }

  deger(): Deger | undefined {
    this.bosluk();
    const s = this.s;
    if (this.i >= s.length) return undefined;
    const c = s[this.i];
    if (c === "/") {
      this.i++;
      return new Ad(this.sozcuk().replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
    }
    if (c === "(") return this.literal();
    if (c === "<" && s[this.i + 1] === "<") {
      this.i += 2;
      const d: Record<string, Deger> = {};
      for (;;) {
        this.bosluk();
        if (s[this.i] === ">" && s[this.i + 1] === ">") { this.i += 2; break; }
        if (this.i >= s.length) break;
        const anahtar = this.deger();
        if (!(anahtar instanceof Ad)) break;
        const v = this.deger();
        if (v === undefined) break;
        d[anahtar.ad] = v;
      }
      return new Sozluk(d);
    }
    if (c === "<") {
      const son = s.indexOf(">", this.i);
      const hex = s.slice(this.i + 1, son < 0 ? s.length : son).replace(/[^0-9a-fA-F]/g, "");
      this.i = son < 0 ? s.length : son + 1;
      return new Dizgi(hexBayt(hex));
    }
    if (c === "[") {
      this.i++;
      const dizi: Deger[] = [];
      for (;;) {
        this.bosluk();
        if (s[this.i] === "]") { this.i++; break; }
        const v = this.deger();
        if (v === undefined) break;
        dizi.push(v);
      }
      return dizi;
    }
    const k = this.sozcuk();
    if (!k) { this.i++; return null; }
    if (k === "true") return true;
    if (k === "false") return false;
    if (k === "null") return null;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(k)) {
      // "12 0 R": dolaylı başvuru mu?
      if (/^\d+$/.test(k)) {
        const geri = this.i;
        this.bosluk();
        const k2 = this.sozcuk();
        if (/^\d+$/.test(k2)) {
          this.bosluk();
          if (this.s[this.i] === "R" && (this.i + 1 >= this.s.length || BOSLUK.has(this.s.charCodeAt(this.i + 1)) || AYRAC.has(this.s.charCodeAt(this.i + 1)))) {
            this.i++;
            return new Ref(Number(k));
          }
        }
        this.i = geri;
      }
      return Number(k);
    }
    return null;
  }

  literal(): Dizgi {
    const s = this.s;
    this.i++; // (
    let derinlik = 1;
    let out = "";
    while (this.i < s.length) {
      const c = s[this.i++];
      if (c === "\\") {
        const n = s[this.i++];
        if (n === "n") out += "\n";
        else if (n === "r") out += "\r";
        else if (n === "t") out += "\t";
        else if (n === "b") out += "\b";
        else if (n === "f") out += "\f";
        else if (n === "\r") { if (s[this.i] === "\n") this.i++; }
        else if (n === "\n") { /* satır devamı */ }
        else if (n >= "0" && n <= "7") {
          let o = n;
          while (o.length < 3 && s[this.i] >= "0" && s[this.i] <= "7") o += s[this.i++];
          out += String.fromCharCode(parseInt(o, 8) & 0xff);
        } else out += n;
      } else if (c === "(") { derinlik++; out += c; }
      else if (c === ")") { if (--derinlik === 0) break; out += c; }
      else out += c;
    }
    return new Dizgi(out);
  }
}

function hexBayt(hex: string): string {
  const h = hex.length % 2 ? hex + "0" : hex;
  let out = "";
  for (let i = 0; i < h.length; i += 2) out += String.fromCharCode(parseInt(h.slice(i, i + 2), 16));
  return out;
}

function ac(veri: string, filtre: Deger): string {
  const filtreler = Array.isArray(filtre) ? filtre : filtre ? [filtre] : [];
  let v = veri;
  for (const f of filtreler) {
    if (!(f instanceof Ad)) continue;
    if (f.ad === "FlateDecode" || f.ad === "Fl") {
      // Kesik akışta da okunabilen kadarı alınır (Word bazen sonu eksik akış yazıyor).
      v = inflateSync(Buffer.from(v, "latin1"), { finishFlush: zlibSabitleri.Z_SYNC_FLUSH, maxOutputLength: AKIS_EN_BUYUK }).toString("latin1");
    } else {
      // Görüntü filtreleri (DCT, JPX…) metin taşımıyor; bilinmeyen filtreli akış atlanır.
      return "";
    }
  }
  return v;
}

class Belge {
  readonly nesneler = new Map<number, Deger>();
  readonly s: string;

  constructor(s: string) {
    this.s = s;
    const re = /(\d+)\s+(\d+)\s+obj\b/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const ok = new Okuyucu(s, m.index + m[0].length);
      const v = ok.deger();
      if (v === undefined) continue;
      if (v instanceof Sozluk) {
        ok.bosluk();
        if (s.startsWith("stream", ok.i)) {
          let bas = ok.i + 6;
          if (s[bas] === "\r") bas++;
          if (s[bas] === "\n") bas++;
          v.akis = { bas, uzunluk: v.d.Length ?? null };
        }
      }
      this.nesneler.set(Number(m[1]), v);
      re.lastIndex = ok.i;
    }
    // Nesne akışlarındaki sıkıştırılmış nesneler (PDF 1.5).
    for (const v of [...this.nesneler.values()]) {
      if (!(v instanceof Sozluk) || !v.akis || !(v.d.Type instanceof Ad) || v.d.Type.ad !== "ObjStm") continue;
      const veri = this.akis(v);
      const n = Number(this.coz(v.d.N)) || 0;
      const ilk = Number(this.coz(v.d.First)) || 0;
      const bas = new Okuyucu(veri);
      const ciftler: [number, number][] = [];
      for (let i = 0; i < n; i++) {
        const no = bas.deger();
        const konum = bas.deger();
        if (typeof no !== "number" || typeof konum !== "number") break;
        ciftler.push([no, konum]);
      }
      for (const [no, konum] of ciftler) {
        if (this.nesneler.has(no) && !(this.nesneler.get(no) instanceof Sozluk && (this.nesneler.get(no) as Sozluk).d.Type instanceof Ad && ((this.nesneler.get(no) as Sozluk).d.Type as Ad).ad === "ObjStm")) {
          // Düz nesne olarak da yazılmışsa (artımlı güncelleme) düz olan kalır.
          continue;
        }
        const d = new Okuyucu(veri, ilk + konum).deger();
        if (d !== undefined) this.nesneler.set(no, d);
      }
    }
  }

  coz(v: Deger | undefined): Deger | undefined {
    let x = v;
    for (let i = 0; i < 16 && x instanceof Ref; i++) x = this.nesneler.get(x.no);
    return x;
  }

  sozluk(v: Deger | undefined): Sozluk | null {
    const x = this.coz(v);
    return x instanceof Sozluk ? x : null;
  }

  akis(sz: Sozluk): string {
    if (!sz.akis) return "";
    if (sz.akis.veri !== undefined) return sz.akis.veri;
    const { bas } = sz.akis;
    let uzunluk = this.coz(sz.akis.uzunluk);
    const son = this.s.indexOf("endstream", bas);
    if (typeof uzunluk !== "number" || uzunluk < 0 || bas + uzunluk > this.s.length || (son >= 0 && bas + uzunluk > son)) {
      uzunluk = Math.max(0, (son < 0 ? this.s.length : son) - bas);
    }
    let veri = "";
    try {
      veri = ac(this.s.slice(bas, bas + uzunluk), this.coz(sz.d.Filter) ?? null);
    } catch {
      // hata-tamam: bozuk tek bir akış (çoğu kez görüntü ya da yazı tipi) metni okunabilen öteki sayfaları düşürmesin; o akış boş sayılır.
      veri = "";
    }
    sz.akis.veri = veri;
    return veri;
  }

  sayfalar(): Sozluk[] {
    const katalog = [...this.nesneler.values()].find((v): v is Sozluk => v instanceof Sozluk && v.d.Type instanceof Ad && v.d.Type.ad === "Catalog");
    const out: Sozluk[] = [];
    const gez = (dugum: Sozluk | null, miras: Record<string, Deger>, derinlik: number) => {
      if (!dugum || derinlik > 32 || out.length > PDF_EN_COK_SAYFA) return;
      const tur = dugum.d.Type instanceof Ad ? dugum.d.Type.ad : "";
      const yeniMiras = { ...miras };
      if (dugum.d.Resources !== undefined) yeniMiras.Resources = dugum.d.Resources;
      if (tur === "Pages" || Array.isArray(this.coz(dugum.d.Kids))) {
        for (const k of (this.coz(dugum.d.Kids) as Deger[]) ?? []) gez(this.sozluk(k), yeniMiras, derinlik + 1);
      } else {
        if (dugum.d.Resources === undefined && miras.Resources !== undefined) dugum.d.Resources = miras.Resources;
        out.push(dugum);
      }
    };
    gez(katalog ? this.sozluk(katalog.d.Pages) : null, {}, 0);
    return out;
  }
}

/* --- Yazı tipi: kod → Unicode -------------------------------------------------- */

const WIN_ANSI_80: Record<number, string> = {
  0x80: "€", 0x82: "‚", 0x83: "ƒ", 0x84: "„", 0x85: "…", 0x86: "†", 0x87: "‡", 0x88: "ˆ", 0x89: "‰", 0x8a: "Š", 0x8b: "‹", 0x8c: "Œ", 0x8e: "Ž",
  0x91: "‘", 0x92: "’", 0x93: "“", 0x94: "”", 0x95: "•", 0x96: "–", 0x97: "—", 0x98: "˜", 0x99: "™", 0x9a: "š", 0x9b: "›", 0x9c: "œ", 0x9e: "ž", 0x9f: "Ÿ",
};

type YaziTipi = { ikiBayt: boolean; harita: Map<number, string>; yedek: (kod: number) => string };

function utf16(bayt: string): string {
  let out = "";
  for (let i = 0; i + 1 < bayt.length; i += 2) out += String.fromCharCode((bayt.charCodeAt(i) << 8) | bayt.charCodeAt(i + 1));
  return out;
}

const sayiOku = (b: string) => { let n = 0; for (let i = 0; i < b.length; i++) n = n * 256 + b.charCodeAt(i); return n; };

function toUnicodeOku(metin: string): Map<number, string> {
  const harita = new Map<number, string>();
  const ok = new Okuyucu(metin);
  const belirtecler: Deger[] = [];
  const isaret: string[] = [];
  // Basit akış: belirteçleri sırayla oku, bfchar/bfrange bloklarını işle.
  for (;;) {
    ok.bosluk();
    if (ok.i >= metin.length) break;
    const c = metin[ok.i];
    if (c === "<" || c === "[" || c === "(" || c === "/" || /[0-9+\-.]/.test(c)) {
      const v = ok.deger();
      if (v === undefined) break;
      belirtecler.push(v);
      continue;
    }
    const k = ok.sozcuk();
    if (!k) { ok.i++; continue; }
    if (k === "beginbfchar" || k === "beginbfrange") { belirtecler.length = 0; isaret.push(k); continue; }
    if (k === "endbfchar") {
      for (let i = 0; i + 1 < belirtecler.length; i += 2) {
        const a = belirtecler[i], b = belirtecler[i + 1];
        if (a instanceof Dizgi && b instanceof Dizgi) harita.set(sayiOku(a.bayt), utf16(b.bayt));
      }
      belirtecler.length = 0;
      continue;
    }
    if (k === "endbfrange") {
      for (let i = 0; i + 2 < belirtecler.length; i += 3) {
        const a = belirtecler[i], b = belirtecler[i + 1], h = belirtecler[i + 2];
        if (!(a instanceof Dizgi) || !(b instanceof Dizgi)) continue;
        const lo = sayiOku(a.bayt), hi = sayiOku(b.bayt);
        if (hi - lo > 65535) continue;
        if (h instanceof Dizgi) {
          const taban = utf16(h.bayt);
          const son = taban.charCodeAt(taban.length - 1);
          for (let kod = lo; kod <= hi; kod++) harita.set(kod, taban.slice(0, -1) + String.fromCharCode(son + (kod - lo)));
        } else if (Array.isArray(h)) {
          h.forEach((x, j) => { if (x instanceof Dizgi) harita.set(lo + j, utf16(x.bayt)); });
        }
      }
      belirtecler.length = 0;
      continue;
    }
    belirtecler.length = 0;
  }
  return harita;
}

function yaziTipiOku(belge: Belge, f: Sozluk | null): YaziTipi {
  const harita = new Map<number, string>();
  if (!f) return { ikiBayt: false, harita, yedek: (k) => String.fromCharCode(k) };
  const tu = belge.sozluk(f.d.ToUnicode);
  if (tu) for (const [k, v] of toUnicodeOku(belge.akis(tu))) harita.set(k, v);
  const alt = f.d.Subtype instanceof Ad ? f.d.Subtype.ad : "";
  const ikiBayt = alt === "Type0";
  // Basit yazı tipinde Differences dizisindeki ad → harf (Word'de nadir; yaygın Türkçe adlar).
  const kodlama = belge.coz(f.d.Encoding);
  if (!ikiBayt && kodlama instanceof Sozluk && Array.isArray(belge.coz(kodlama.d.Differences))) {
    let kod = 0;
    for (const x of belge.coz(kodlama.d.Differences) as Deger[]) {
      if (typeof x === "number") kod = x;
      else if (x instanceof Ad) {
        const h = GLIF_ADLARI[x.ad];
        if (h && !harita.has(kod)) harita.set(kod, h);
        kod++;
      }
    }
  }
  const yedek = ikiBayt ? () => "" : (k: number) => WIN_ANSI_80[k] ?? String.fromCharCode(k);
  return { ikiBayt, harita, yedek };
}

const GLIF_ADLARI: Record<string, string> = {
  gbreve: "ğ", Gbreve: "Ğ", scedilla: "ş", Scedilla: "Ş", dotlessi: "ı", Idotaccent: "İ", Idot: "İ", ccedilla: "ç", Ccedilla: "Ç",
  odieresis: "ö", Odieresis: "Ö", udieresis: "ü", Udieresis: "Ü", space: " ", quoteright: "’", quoteleft: "‘", endash: "–", emdash: "—",
};

function dizgiCoz(yt: YaziTipi, bayt: string): string {
  let out = "";
  if (yt.ikiBayt) {
    for (let i = 0; i + 1 < bayt.length; i += 2) {
      const kod = (bayt.charCodeAt(i) << 8) | bayt.charCodeAt(i + 1);
      out += yt.harita.get(kod) ?? yt.yedek(kod);
    }
  } else {
    for (let i = 0; i < bayt.length; i++) {
      const kod = bayt.charCodeAt(i);
      out += yt.harita.get(kod) ?? yt.yedek(kod);
    }
  }
  return out;
}

/* --- İçerik akışı: metin işleçleri ------------------------------------------------ */

function sayfaMetni(belge: Belge, sayfa: Sozluk, yaziTipleri: Map<number | string, YaziTipi>, derinlik = 0): string {
  const kaynaklar = belge.sozluk(sayfa.d.Resources);
  const fontlar = kaynaklar ? belge.sozluk(kaynaklar.d.Font) : null;
  const xnesneler = kaynaklar ? belge.sozluk(kaynaklar.d.XObject) : null;
  const icerik = belge.coz(sayfa.d.Contents);
  const parcalar = Array.isArray(icerik) ? icerik : icerik ? [icerik] : [];
  let akis = "";
  for (const p of parcalar) {
    const sz = belge.sozluk(p);
    if (sz) akis += belge.akis(sz) + "\n";
  }
  if (sayfa.akis && !parcalar.length) akis = belge.akis(sayfa); // Form XObject'in kendi akışı

  const ytAl = (ad: string): YaziTipi => {
    const ref = fontlar?.d[ad];
    const anahtar = ref instanceof Ref ? ref.no : `${derinlik}:${ad}`;
    let yt = yaziTipleri.get(anahtar);
    if (!yt) { yt = yaziTipiOku(belge, belge.sozluk(ref)); yaziTipleri.set(anahtar, yt); }
    return yt;
  };

  const ok = new Okuyucu(akis);
  const yigin: Deger[] = [];
  let yt: YaziTipi = { ikiBayt: false, harita: new Map(), yedek: (k) => String.fromCharCode(k) };
  // q/Q yazı tipini de saklar/geri yükler: Word her hücreyi q…Q içinde yazıyor ve Q'dan sonra önceki yazı tipine dönülüyor.
  const durumYigini: YaziTipi[] = [];
  let out = "";
  let y: number | null = null;
  const satirBasi = () => { if (out && !out.endsWith("\n")) out += "\n"; };
  const bosluk = () => { if (out && !/\s$/.test(out)) out += " "; };
  const yeniY = (ny: number) => {
    if (y !== null && Math.abs(ny - y) > 1) satirBasi();
    else bosluk();
    y = ny;
  };

  for (;;) {
    ok.bosluk();
    if (ok.i >= akis.length) break;
    const c = akis[ok.i];
    if (c === "/" || c === "(" || c === "<" || c === "[" || /[0-9+\-.]/.test(c)) {
      const v = ok.deger();
      if (v === undefined) break;
      yigin.push(v);
      continue;
    }
    const op = ok.sozcuk();
    if (!op) { ok.i++; continue; }
    switch (op) {
      case "BI": {
        // Satır içi görüntü: "ID" ile "EI" arası ham bayt; metin değil.
        const son = akis.indexOf("EI", ok.i);
        ok.i = son < 0 ? akis.length : son + 2;
        break;
      }
      case "q": durumYigini.push(yt); break;
      case "Q": yt = durumYigini.pop() ?? yt; break;
      case "Tf": { const ad = yigin[yigin.length - 2]; if (ad instanceof Ad) yt = ytAl(ad.ad); break; }
      case "Td": case "TD": { const ty = yigin[yigin.length - 1]; if (typeof ty === "number") yeniY((y ?? 0) + ty); break; }
      case "Tm": { const f = yigin[yigin.length - 1]; if (typeof f === "number") yeniY(f); break; }
      case "T*": satirBasi(); y = (y ?? 0) - 1000; break;
      case "Tj": { const d = yigin[yigin.length - 1]; if (d instanceof Dizgi) out += dizgiCoz(yt, d.bayt); break; }
      case "'": case "\"": { satirBasi(); const d = yigin[yigin.length - 1]; if (d instanceof Dizgi) out += dizgiCoz(yt, d.bayt); break; }
      case "TJ": {
        const dizi = yigin[yigin.length - 1];
        if (Array.isArray(dizi)) for (const x of dizi) {
          if (x instanceof Dizgi) out += dizgiCoz(yt, x.bayt);
          else if (typeof x === "number" && x < -200) bosluk();
        }
        break;
      }
      case "Do": {
        const ad = yigin[yigin.length - 1];
        const x = ad instanceof Ad && xnesneler ? belge.sozluk(xnesneler.d[ad.ad]) : null;
        if (x && x.d.Subtype instanceof Ad && x.d.Subtype.ad === "Form" && derinlik < 4) {
          if (x.d.Resources === undefined) x.d.Resources = sayfa.d.Resources ?? null;
          const ic = sayfaMetni(belge, x, yaziTipleri, derinlik + 1);
          if (ic.trim()) { satirBasi(); out += ic; satirBasi(); }
        }
        break;
      }
      default: break;
    }
    yigin.length = 0;
  }
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{2,}/g, "\n").trim();
}

export type PdfSayfalari = { sayfalar: string[] };

/**
 * PDF'in sayfa sayfa metni. PDF değilse, şifreliyse ya da hiç sayfa
 * bulunamazsa açıklayıcı bir hata fırlatır (sessizce boş metin dönmez:
 * boş sayfa "alıntı bulunamadı" diye yanlış bir denetim sonucu üretirdi).
 */
export function pdfSayfaMetinleri(veri: Uint8Array): PdfSayfalari {
  if (veri.byteLength > PDF_EN_BUYUK) throw new Error("PDF en çok 10 MB olabilir.");
  const s = Buffer.from(veri.buffer, veri.byteOffset, veri.byteLength).toString("latin1");
  if (!s.startsWith("%PDF-")) throw new Error("Dosya bir PDF değil.");
  if (/\/Encrypt\s/.test(s)) throw new Error("PDF şifreli; şifresiz bir kopya yükleyin.");
  const belge = new Belge(s);
  const sayfalar = belge.sayfalar();
  if (!sayfalar.length) throw new Error("PDF'te sayfa bulunamadı.");
  if (sayfalar.length > PDF_EN_COK_SAYFA) throw new Error(`PDF en çok ${PDF_EN_COK_SAYFA} sayfa olabilir.`);
  const yaziTipleri = new Map<number | string, YaziTipi>();
  const metinler = sayfalar.map((p) => sayfaMetni(belge, p, yaziTipleri));
  if (!metinler.some((m) => m.trim().length > 20)) throw new Error("PDF'ten metin okunamadı (taranmış görüntü olabilir); metin içeren bir PDF yükleyin.");
  return { sayfalar: metinler };
}

/**
 * Karşılaştırma biçimi: Unicode NFC, tırnak/tire birliği, bütün boşluklar
 * tek boşluk. PDF'in satır sonu ve sözcük arası boşluğu yaklaşık olduğu
 * için alıntı ile sayfa metni bu biçimde karşılaştırılır.
 */
export function metniDuzle(m: string): string {
  return m.normalize("NFC")
    .replace(/[’‘`´]/g, "'")
    .replace(/[“”„]/g, "\"")
    .replace(/[–—−]/g, "-")
    .replace(/­/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
