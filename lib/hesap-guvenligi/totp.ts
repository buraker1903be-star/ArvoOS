/*
  İKİ ADIMLI DOĞRULAMA · saf yardımcılar (17.12.2026).

  Anahtar veritabanında üretilir ve kod orada doğrulanır
  (20261217120000_hesap_guvenligi.sql); uygulama anahtarı yalnızca
  kurulum sırasında, kişiye göstermek için tutar: QR ve elle kurulum
  AYNI anahtardan (aynı kurulum kaydı). Doğrulama uygulamaları anahtarı
  base32 bekler (RFC 4648, dolgu yok) ve otpauth:// adresinden okur.

  Bu dosya hiçbir şey günlüğe yazmaz; çağıranlar da anahtarı günlüğe,
  hata metnine ya da analitik olayına koymaz.

  Birim testi: tests/unit/hesap-guvenligi.test.ts.
*/
import { createHmac } from "node:crypto";

const ALFABE = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Veritabanının döndürdüğü hex anahtar → bayt. Biçimsizse null. */
export function hexBayt(hex: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) return null;
  const b = new Uint8Array(hex.length / 2);
  for (let i = 0; i < b.length; i++) b[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return b;
}

export function base32Kodla(bayt: Uint8Array): string {
  let bit = 0, deger = 0, cikti = "";
  for (const b of bayt) {
    deger = (deger << 8) | b;
    bit += 8;
    while (bit >= 5) {
      cikti += ALFABE[(deger >>> (bit - 5)) & 31];
      bit -= 5;
    }
  }
  if (bit > 0) cikti += ALFABE[(deger << (5 - bit)) & 31];
  return cikti;
}

export function base32Coz(metin: string): Uint8Array {
  const temiz = metin.toUpperCase().replace(/[\s=-]/g, "");
  const cikti: number[] = [];
  let bit = 0, deger = 0;
  for (const h of temiz) {
    const i = ALFABE.indexOf(h);
    if (i < 0) throw new Error("base32 değil");
    deger = (deger << 5) | i;
    bit += 5;
    if (bit >= 8) {
      cikti.push((deger >>> (bit - 8)) & 255);
      bit -= 8;
    }
  }
  return Uint8Array.from(cikti);
}

/** Elle kurulumda okunaklı olsun: dörtlü gruplar ("ABCD EFGH …"). Uygulamalar boşluğu yok sayar. */
export const gizliGrupla = (base32: string) => base32.replace(/(.{4})(?=.)/g, "$1 ");

/*
  otpauth adresi (Google Authenticator anahtar biçimi). Etiket
  "Yayıncı:hesap"; yayıncı parametresi de yazılır (eski uygulamalar
  etiketten, yenileri parametreden okur).
*/
export function otpauthAdresi({ gizli, hesap, yayinci = "ArvoOS" }: { gizli: string; hesap: string; yayinci?: string }): string {
  const etiket = encodeURIComponent(`${yayinci}:${hesap}`);
  const p = new URLSearchParams({ secret: gizli, issuer: yayinci, algorithm: "SHA1", digits: "6", period: "30" });
  return `otpauth://totp/${etiket}?${p.toString()}`;
}

/** RFC 6238 kodu (test ve kabul betiği için; ürün kodu doğrulamayı veritabanında yapar). */
export function totpKodu(gizli: Uint8Array, zamanMs = Date.now(), adim = 0): string {
  const sayac = BigInt(Math.floor(zamanMs / 1000 / 30) + adim);
  const tampon = Buffer.alloc(8);
  tampon.writeBigUInt64BE(sayac);
  const ozet = createHmac("sha1", Buffer.from(gizli)).update(tampon).digest();
  const k = ozet[19] & 15;
  const sayi = ((ozet[k] & 127) << 24) | (ozet[k + 1] << 16) | (ozet[k + 2] << 8) | ozet[k + 3];
  return String(sayi % 1_000_000).padStart(6, "0");
}

/** Kişinin yazdığı kodu sadeleştirir: boşluk/tire atılır. 6 rakam değilse kurtarma kodu sayılır. */
export function kodSadelestir(ham: unknown): { tur: "uygulama" | "kurtarma" | "bos"; kod: string } {
  const s = String(ham ?? "").trim();
  if (!s) return { tur: "bos", kod: "" };
  const rakam = s.replace(/\s/g, "");
  if (/^\d{6}$/.test(rakam)) return { tur: "uygulama", kod: rakam };
  return { tur: "kurtarma", kod: s.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 20) };
}

/*
  Tarayıcı ve işletim sistemi (oturum listesinde "Chrome · macOS").
  Tam bir user-agent çözümleyicisi değil: kişinin oturumlarını birbirinden
  ayırması için yeterli kaba ad.
*/
export function tarayiciAdi(ua: string | null | undefined): string {
  const s = ua ?? "";
  if (!s) return "Bilinmeyen tarayıcı";
  const tarayici = /Edg\//.test(s) ? "Edge" : /OPR\//.test(s) ? "Opera" : /Firefox\//.test(s) ? "Firefox"
    : /Chrome\/|CriOS\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : "Tarayıcı";
  const sistem = /iPhone|iPad/.test(s) ? "iOS" : /Android/.test(s) ? "Android" : /Mac OS X|Macintosh/.test(s) ? "macOS"
    : /Windows/.test(s) ? "Windows" : /Linux/.test(s) ? "Linux" : "";
  return sistem ? `${tarayici} · ${sistem}` : tarayici;
}
