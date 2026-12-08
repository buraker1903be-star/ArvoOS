/*
  DÖNEM KARŞILAŞTIRMASI (08.12.2026, Finansal Performans Aylık / Yıllık).

  Yıllık: Ocak–Aralık, yıl toplamı ve önceki yılla karşılaştırma. DEVAM
  EDEN YILDA karşılaştırma eşdeğer tarihe kadar: bugün 8 Aralık ise önceki
  yılın 1 Ocak–8 Aralık'ı ile; yıl sonuna kadarki önceki yıl toplamıyla
  karşılaştırmak yarım yılı tam yılla kıyaslamak olurdu.
  Aylık: seçilen ay, önceki ay ve geçen yılın aynı ayı. Devam eden ayda
  ikisi de aynı gün sayısına kadar (8 Aralık → 1–8 Kasım ve 1–8 Aralık
  geçen yıl). Kısa ayda gün kırpılır (31 → 30/28).

  Kayıtlar { tarih: "YYYY-AA-GG", tutar: kuruş }. Tarihler Türkiye günü.
  Saf modül: birim testi tests/unit/finans-donem.test.ts.
*/

export type DonemKaydi = { tarih: string; tutar: number };

const ayGunu = (yil: number, ay: number) => new Date(Date.UTC(yil, ay, 0)).getUTCDate(); // ay 1–12
const iki = (n: number) => String(n).padStart(2, "0");
export const gunYaz = (yil: number, ay: number, gun: number) => `${yil}-${iki(ay)}-${iki(Math.min(gun, ayGunu(yil, ay)))}`;

export function aralikToplami(kayitlar: DonemKaydi[], bas: string, bit: string): number {
  let t = 0;
  for (const k of kayitlar) if (k.tarih >= bas && k.tarih <= bit) t += Number(k.tutar);
  return t;
}

export type YillikSatir = { ay: number; bu: number; onceki: number };
export type YillikKarsilastirma = {
  yil: number;
  aylar: YillikSatir[];
  toplam: number;
  oncekiToplam: number;
  /** Önceki yılın karşılaştırıldığı son gün (devam eden yılda bugünün eşdeğeri). */
  oncekiBitis: string;
  devamEden: boolean;
};

export function yillikKarsilastirma(kayitlar: DonemKaydi[], yil: number, bugun: string): YillikKarsilastirma {
  const [by, bm, bd] = bugun.split("-").map(Number);
  const devamEden = by === yil;
  const aylar: YillikSatir[] = [];
  for (let ay = 1; ay <= 12; ay++) {
    const bu = aralikToplami(kayitlar, gunYaz(yil, ay, 1), gunYaz(yil, ay, 31));
    // Devam eden yılda: geçmiş aylar tam, bu ay eşdeğer güne kadar, gelecek aylar karşılaştırılmaz (0).
    const sonGun = !devamEden || ay < bm ? 31 : ay === bm ? bd : 0;
    const onceki = sonGun ? aralikToplami(kayitlar, gunYaz(yil - 1, ay, 1), gunYaz(yil - 1, ay, sonGun)) : 0;
    aylar.push({ ay, bu, onceki });
  }
  const oncekiBitis = devamEden ? gunYaz(yil - 1, bm, bd) : gunYaz(yil - 1, 12, 31);
  return {
    yil,
    aylar,
    toplam: aralikToplami(kayitlar, gunYaz(yil, 1, 1), devamEden ? bugun : gunYaz(yil, 12, 31)),
    oncekiToplam: aralikToplami(kayitlar, gunYaz(yil - 1, 1, 1), oncekiBitis),
    oncekiBitis,
    devamEden,
  };
}

export type AylikKarsilastirma = {
  yil: number; ay: number; bas: string; bit: string;
  bu: number; oncekiAy: number; gecenYil: number;
  oncekiAyAraligi: [string, string]; gecenYilAraligi: [string, string];
  devamEden: boolean;
};

export function aylikKarsilastirma(kayitlar: DonemKaydi[], yil: number, ay: number, bugun: string): AylikKarsilastirma {
  const [by, bm, bd] = bugun.split("-").map(Number);
  const devamEden = by === yil && bm === ay;
  const sonGun = devamEden ? bd : 31;
  const bas = gunYaz(yil, ay, 1);
  const bit = gunYaz(yil, ay, sonGun);
  const oy = ay === 1 ? yil - 1 : yil;
  const oa = ay === 1 ? 12 : ay - 1;
  const oncekiAyAraligi: [string, string] = [gunYaz(oy, oa, 1), gunYaz(oy, oa, sonGun)];
  const gecenYilAraligi: [string, string] = [gunYaz(yil - 1, ay, 1), gunYaz(yil - 1, ay, sonGun)];
  return {
    yil, ay, bas, bit, devamEden,
    bu: aralikToplami(kayitlar, bas, bit),
    oncekiAy: aralikToplami(kayitlar, ...oncekiAyAraligi),
    gecenYil: aralikToplami(kayitlar, ...gecenYilAraligi),
    oncekiAyAraligi, gecenYilAraligi,
  };
}

/** Değişim yüzdesi; önceki 0 ise null ("—"). */
export const degisim = (bu: number, onceki: number): number | null => (onceki === 0 ? null : (bu - onceki) / Math.abs(onceki));

export const AY_ADLARI = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
