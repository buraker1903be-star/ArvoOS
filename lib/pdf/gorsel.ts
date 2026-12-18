import { deflateSync, inflateSync } from "node:zlib";

/*
  PDF'E GÖMÜLECEK RASTER GÖRSEL (14.12.2026, doçentlik raporunun antedi).

  Elle yazılan PDF üreticisi (lib/teslim-paketi/pdf.ts) görsel bilmiyordu;
  antetli raporun kurum logosu için iki biçim yeter:
    - JPEG: veri olduğu gibi DCTDecode ile gömülür (çözmeye gerek yok).
    - PNG (8 bit, taramasız): IDAT verisi zaten zlib; saydamlık yoksa
      PNG öngörücüsüyle (/Predictor 15) olduğu gibi gömülür. Saydamlık
      (tür 4/6) varsa satır süzgeçleri çözülüp renk ve alfa ayrılır;
      alfa SMask olur — yoksa saydam logonun zemini siyah basılırdı.
  SVG, GIF, WEBP, 16 bit ve taramalı (interlaced) PNG desteklenmez: null
  döner ve çağıran harf monogramına düşer. Sessiz bir bozuk görsel yerine
  bilinen bir yedek.

  Saf modül: tests/unit/pdf-gorsel.test.ts.
*/

export type PdfGorseli = {
  en: number;
  boy: number;
  /** /XObject /Image sözlüğünün /Length dışındaki girdileri. */
  sozluk: string;
  veri: Buffer;
  /** Saydamlık maskesi (DeviceGray, FlateDecode). */
  maske?: { sozluk: string; veri: Buffer };
};

export function pdfGorseli(veri: Buffer): PdfGorseli | null {
  if (veri.length > 4 && veri[0] === 0xff && veri[1] === 0xd8) return jpeg(veri);
  if (veri.length > 8 && veri.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return png(veri);
  return null;
}

function jpeg(veri: Buffer): PdfGorseli | null {
  let i = 2;
  while (i + 9 < veri.length) {
    if (veri[i] !== 0xff) return null;
    const isaret = veri[i + 1];
    const uzunluk = veri.readUInt16BE(i + 2);
    // SOF0..SOF15 (DHT=C4, JPG=C8, DAC=CC hariç): boyut ve bileşen sayısı burada.
    if (isaret >= 0xc0 && isaret <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(isaret)) {
      const boy = veri.readUInt16BE(i + 5);
      const en = veri.readUInt16BE(i + 7);
      const bilesen = veri[i + 9];
      const renk = bilesen === 1 ? "/DeviceGray" : bilesen === 3 ? "/DeviceRGB" : bilesen === 4 ? "/DeviceCMYK" : null;
      if (!renk || !en || !boy) return null;
      // CMYK JPEG'lerin çoğu (Adobe) ters kodlu; Decode dizisi onu düzeltir.
      const decode = bilesen === 4 ? " /Decode [1 0 1 0 1 0 1 0]" : "";
      return { en, boy, sozluk: `/Type /XObject /Subtype /Image /Width ${en} /Height ${boy} /ColorSpace ${renk} /BitsPerComponent 8 /Filter /DCTDecode${decode}`, veri };
    }
    i += 2 + uzunluk;
  }
  return null;
}

function png(veri: Buffer): PdfGorseli | null {
  let i = 8;
  let en = 0, boy = 0, derinlik = 0, tur = -1, tarama = 0;
  let palet: Buffer | null = null;
  let trns: Buffer | null = null;
  const idat: Buffer[] = [];
  while (i + 8 <= veri.length) {
    const uzunluk = veri.readUInt32BE(i);
    const ad = veri.toString("latin1", i + 4, i + 8);
    const govde = veri.subarray(i + 8, i + 8 + uzunluk);
    if (ad === "IHDR") { en = govde.readUInt32BE(0); boy = govde.readUInt32BE(4); derinlik = govde[8]; tur = govde[9]; tarama = govde[12]; }
    else if (ad === "PLTE") palet = Buffer.from(govde);
    else if (ad === "tRNS") trns = Buffer.from(govde);
    else if (ad === "IDAT") idat.push(govde);
    else if (ad === "IEND") break;
    i += 12 + uzunluk;
  }
  if (!en || !boy || derinlik !== 8 || tarama !== 0 || !idat.length) return null;
  const sikisik = Buffer.concat(idat);
  const kanal = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[tur];
  if (!kanal) return null;

  if (tur === 0 || tur === 2 || (tur === 3 && palet && !trns)) {
    const renk = tur === 0 ? "/DeviceGray" : tur === 2 ? "/DeviceRGB"
      : `[/Indexed /DeviceRGB ${palet!.length / 3 - 1} <${palet!.toString("hex")}>]`;
    return {
      en, boy, veri: sikisik,
      sozluk: `/Type /XObject /Subtype /Image /Width ${en} /Height ${boy} /ColorSpace ${renk} /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors ${kanal} /BitsPerComponent 8 /Columns ${en} >>`,
    };
  }
  if (tur === 3) {
    // Paletli + tRNS: palet RGB'ye açılır, tRNS alfası maske olur.
    const ham = satirlariCoz(inflateSync(sikisik), en, boy, 1);
    if (!ham) return null;
    const rgb = Buffer.alloc(en * boy * 3);
    const alfa = Buffer.alloc(en * boy);
    for (let p = 0; p < en * boy; p++) {
      const k = ham[p];
      rgb[p * 3] = palet![k * 3] ?? 0; rgb[p * 3 + 1] = palet![k * 3 + 1] ?? 0; rgb[p * 3 + 2] = palet![k * 3 + 2] ?? 0;
      alfa[p] = k < trns!.length ? trns![k] : 255;
    }
    return maskeli(en, boy, rgb, 3, alfa);
  }
  // Tür 4 (gri + alfa) ya da 6 (RGB + alfa).
  const ham = satirlariCoz(inflateSync(sikisik), en, boy, kanal);
  if (!ham) return null;
  const renkKanali = kanal - 1;
  const renk = Buffer.alloc(en * boy * renkKanali);
  const alfa = Buffer.alloc(en * boy);
  for (let p = 0; p < en * boy; p++) {
    for (let c = 0; c < renkKanali; c++) renk[p * renkKanali + c] = ham[p * kanal + c];
    alfa[p] = ham[p * kanal + renkKanali];
  }
  return maskeli(en, boy, renk, renkKanali, alfa);
}

function maskeli(en: number, boy: number, renk: Buffer, kanal: number, alfa: Buffer): PdfGorseli {
  return {
    en, boy, veri: deflateSync(renk),
    sozluk: `/Type /XObject /Subtype /Image /Width ${en} /Height ${boy} /ColorSpace ${kanal === 1 ? "/DeviceGray" : "/DeviceRGB"} /BitsPerComponent 8 /Filter /FlateDecode`,
    maske: { veri: deflateSync(alfa), sozluk: `/Type /XObject /Subtype /Image /Width ${en} /Height ${boy} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode` },
  };
}

/* PNG satır süzgeçlerini (None, Sub, Up, Average, Paeth) çözer; bpp = bayt/piksel. */
export function satirlariCoz(veri: Buffer, en: number, boy: number, bpp: number): Buffer | null {
  const satir = en * bpp;
  if (veri.length < (satir + 1) * boy) return null;
  const cikti = Buffer.alloc(satir * boy);
  for (let y = 0; y < boy; y++) {
    const suzgec = veri[y * (satir + 1)];
    const kaynak = y * (satir + 1) + 1;
    const hedef = y * satir;
    for (let x = 0; x < satir; x++) {
      const a = x >= bpp ? cikti[hedef + x - bpp] : 0;
      const b = y > 0 ? cikti[hedef - satir + x] : 0;
      const c = x >= bpp && y > 0 ? cikti[hedef - satir + x - bpp] : 0;
      const ham = veri[kaynak + x];
      let deger: number;
      if (suzgec === 0) deger = ham;
      else if (suzgec === 1) deger = ham + a;
      else if (suzgec === 2) deger = ham + b;
      else if (suzgec === 3) deger = ham + ((a + b) >> 1);
      else if (suzgec === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        deger = ham + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      } else return null;
      cikti[hedef + x] = deger & 0xff;
    }
  }
  return cikti;
}
