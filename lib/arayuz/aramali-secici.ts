/*
  ARAMALI SEÇİCİ: SAF KARARLAR (13.12.2026). Bileşen
  app/panel/components/ui/aramali-secici.tsx; testi
  tests/unit/aramali-secici.test.ts.

  Talep Girişi'nde hizmet türü, satış temsilcisi, talep kaynağı ve künye
  listeleri yazarak süzülüyor. Eskiden yerel <select> ve <datalist>
  vardı: select'te arama yoktu (uzun hizmet kataloğunda kaydırmak
  gerekiyordu), datalist'in süzmesi ise tarayıcıya göre değişiyordu ve
  Türkçe büyük/küçük harfte şaşıyordu — Chromium "istatistik" yazınca
  "İstatistik analiz"i göstermiyor, çünkü "İ"nin küçüğünü dil bilmeden
  "i̇" (i + nokta) alıyor.

  Karşılaştırma "katlanmış" metinle: Türkçe küçük harf (tr-TR), sonra
  aksanlar düz harfe (ç→c, ğ→g, ı→i, ö→o, ş→s, ü→u). Böylece "ogrenci",
  "öğrenci"yi; "ISTATISTIK", "İstatistik"i bulur. Eşleşme kelimenin
  herhangi bir yerinde (içerir), çünkü uzun hizmet adlarında aranan çoğu
  zaman ikinci kelime ("analiz").
*/

export type AramaliSecenek = {
  deger: string;
  etiket: string;
  /** İkinci satır (personelde pozisyon). Aramaya dahil. */
  aciklama?: string | null;
  /** Süzmeden etkilenmez, listenin başında kalır ("Atanmamış"). */
  sabit?: boolean;
};

const AKSAN: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };

/** Türkçe büyük/küçük harf ve aksan farkını yok sayan karşılaştırma anahtarı. */
export function katla(metin: string): string {
  return metin
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşüâîû]/g, (h) => AKSAN[h] ?? h)
    /* tr-TR dışı bir kaynaktan gelmiş "i̇" (i + birleşik nokta) */
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    /* Tire, eğik çizgi ve noktalama boşluk sayılır: "meta analiz" yazan
       "Meta-analiz"i, "e posta" yazan "E-posta"yı bulsun. */
    .replace(/[-‐-―_/\\.,;:·()]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function eslesir(secenek: AramaliSecenek, sorgu: string): boolean {
  const s = katla(sorgu);
  if (!s) return true;
  return katla(secenek.etiket).includes(s) || (secenek.aciklama ? katla(secenek.aciklama).includes(s) : false);
}

/**
 * Listede gösterilecekler: sabitler her zaman başta, ötekiler sorguya uyanlar.
 * Sorgu boşsa liste olduğu gibi.
 */
export function suz(secenekler: readonly AramaliSecenek[], sorgu: string): AramaliSecenek[] {
  const sabit = secenekler.filter((s) => s.sabit);
  const diger = secenekler.filter((s) => !s.sabit && eslesir(s, sorgu));
  return [...sabit, ...diger];
}

/** Yazılan metin bir seçeneğin etiketiyle (katlanmış olarak) birebir aynı mı. */
export function tamEslesme(secenekler: readonly AramaliSecenek[], metin: string): AramaliSecenek | null {
  const k = katla(metin);
  if (!k) return null;
  return secenekler.find((s) => katla(s.etiket) === k) ?? null;
}

/**
 * Serbest metinli alanda "yazdığınız gibi kullan" satırı gerekli mi:
 * boş değilse ve listede birebir karşılığı yoksa.
 */
export function serbestSatiriGerekli(secenekler: readonly AramaliSecenek[], metin: string): boolean {
  return Boolean(metin.trim()) && !tamEslesme(secenekler, metin);
}

/** Etkin satırı listede tut: liste kısalınca taşan sıra son satıra iner, boş listede -1. */
export function etkinSinirla(etkin: number, adet: number): number {
  if (adet <= 0) return -1;
  return Math.min(Math.max(etkin, 0), adet - 1);
}

/*
  Serbest satırın yeri (13.12.2026 kabulünde düzeltildi). Eskiden satır
  HER ZAMAN en üstteydi ve ilk satır etkin olduğu için "doç" yazıp Enter'a
  basan kullanıcıya "Doçentlik" yerine yazdığı yarım "doç" kaydediliyordu.
  Artık listede eşleşen bir seçenek varsa satır SONDA (Enter öneriyi
  alır), hiç eşleşme yoksa başta (Enter yazılanı olduğu gibi alır).
  Serbest metin yine korunur: Tab ya da dışarı tıklamak yazılanı bırakır.
*/
export function serbestSatirYeri(secenekler: readonly AramaliSecenek[], metin: string): "yok" | "bas" | "son" {
  if (!serbestSatiriGerekli(secenekler, metin)) return "yok";
  return secenekler.some((s) => !s.sabit && eslesir(s, metin)) ? "son" : "bas";
}
