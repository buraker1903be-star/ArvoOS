/*
  TrueType okuyucu (14.12.2026, Teslim Paketi PDF'i).

  PDF'e yazı gömmek için yazı tipinden yalnızca dört şey gerekiyor:
  karakter → glif eşlemesi (cmap biçim 4 ya da 12), glif genişlikleri
  (hmtx), birim (head.unitsPerEm) ve dikey ölçüler (hhea, head.bbox).
  Depoda yazı tipi kütüphanesi yok ve paket kurulumu bu ortamda kapalı;
  ihtiyaç bu kadar dar olduğu için okuyucu burada yazıldı. Yazı tipinin
  kendisi PDF'e olduğu gibi gömülür (alt küme çıkarılmaz): dosya büyür
  ama bileşik glif ve ipucu tablolarını yeniden yazma riski yok.
*/

export type YaziTipi = {
  veri: Buffer;
  birim: number;
  yukari: number;
  asagi: number;
  kutu: [number, number, number, number];
  italikAci: number;
  ad: string;
  glif: (kod: number) => number;
  genislik: (glifNo: number) => number;
};

type Tablo = { konum: number; boy: number };

function tablolar(b: Buffer): Record<string, Tablo> {
  const sayi = b.readUInt16BE(4);
  const t: Record<string, Tablo> = {};
  for (let i = 0; i < sayi; i++) {
    const o = 12 + i * 16;
    t[b.toString("latin1", o, o + 4)] = { konum: b.readUInt32BE(o + 8), boy: b.readUInt32BE(o + 12) };
  }
  return t;
}

/** cmap'ten Unicode alt tablosunu seçer: önce biçim 12 (BMP dışı da), yoksa biçim 4. */
function cmapOku(b: Buffer, cmap: Tablo): (kod: number) => number {
  const c = cmap.konum;
  const sayi = b.readUInt16BE(c + 2);
  let bicim4 = -1;
  let bicim12 = -1;
  for (let i = 0; i < sayi; i++) {
    const platform = b.readUInt16BE(c + 4 + i * 8);
    const kodlama = b.readUInt16BE(c + 6 + i * 8);
    const o = c + b.readUInt32BE(c + 8 + i * 8);
    const bicim = b.readUInt16BE(o);
    const unicode = (platform === 3 && (kodlama === 1 || kodlama === 10)) || platform === 0;
    if (!unicode) continue;
    if (bicim === 12) bicim12 = o;
    if (bicim === 4) bicim4 = o;
  }
  if (bicim12 >= 0) {
    const s = bicim12;
    const grup = b.readUInt32BE(s + 12);
    const gruplar: [number, number, number][] = [];
    for (let i = 0; i < grup; i++) {
      const o = s + 16 + i * 12;
      gruplar.push([b.readUInt32BE(o), b.readUInt32BE(o + 4), b.readUInt32BE(o + 8)]);
    }
    return (kod) => {
      let alt = 0;
      let ust = gruplar.length - 1;
      while (alt <= ust) {
        const orta = (alt + ust) >> 1;
        const [bas, son, ilk] = gruplar[orta];
        if (kod < bas) ust = orta - 1;
        else if (kod > son) alt = orta + 1;
        else return ilk + (kod - bas);
      }
      return 0;
    };
  }
  if (bicim4 < 0) throw new Error("Yazı tipinde Unicode karakter tablosu yok.");
  const s = bicim4;
  const segment = b.readUInt16BE(s + 6) / 2;
  const sonlar = s + 14;
  const baslar = sonlar + segment * 2 + 2;
  const farklar = baslar + segment * 2;
  const kaymalar = farklar + segment * 2;
  return (kod) => {
    if (kod > 0xffff) return 0;
    for (let i = 0; i < segment; i++) {
      if (b.readUInt16BE(sonlar + i * 2) < kod) continue;
      const bas = b.readUInt16BE(baslar + i * 2);
      if (bas > kod) return 0;
      const fark = b.readInt16BE(farklar + i * 2);
      const kayma = b.readUInt16BE(kaymalar + i * 2);
      if (kayma === 0) return (kod + fark) & 0xffff;
      const adres = kaymalar + i * 2 + kayma + (kod - bas) * 2;
      const g = b.readUInt16BE(adres);
      return g === 0 ? 0 : (g + fark) & 0xffff;
    }
    return 0;
  };
}

export function yaziTipiOku(veri: Buffer, ad: string): YaziTipi {
  const t = tablolar(veri);
  for (const gerekli of ["head", "hhea", "hmtx", "cmap", "maxp"]) {
    if (!t[gerekli]) throw new Error(`Yazı tipinde ${gerekli} tablosu yok.`);
  }
  const birim = veri.readUInt16BE(t.head.konum + 18);
  const kutu: [number, number, number, number] = [
    veri.readInt16BE(t.head.konum + 36), veri.readInt16BE(t.head.konum + 38),
    veri.readInt16BE(t.head.konum + 40), veri.readInt16BE(t.head.konum + 42),
  ];
  const yukari = veri.readInt16BE(t.hhea.konum + 4);
  const asagi = veri.readInt16BE(t.hhea.konum + 6);
  const olcuSayisi = veri.readUInt16BE(t.hhea.konum + 34);
  const italikAci = t.post ? veri.readInt32BE(t.post.konum + 4) / 65536 : 0;
  const hmtx = t.hmtx.konum;
  const sonGenislik = veri.readUInt16BE(hmtx + (olcuSayisi - 1) * 4);
  const glif = cmapOku(veri, t.cmap);
  return {
    veri, birim, yukari, asagi, kutu, italikAci, ad, glif,
    genislik: (g) => (g < olcuSayisi ? veri.readUInt16BE(hmtx + g * 4) : sonGenislik),
  };
}
