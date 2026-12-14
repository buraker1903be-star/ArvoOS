/*
  ADAY FORMU ÜST ÇUBUĞU: "Bağlantı 28 Aralık 2026’ya kadar geçerli"
  (onaylı tasarım, 14.12.2026). Yönelme eki yılın OKUNUŞUNUN son
  kelimesine göre seçilir: 2026 "altı"→’ya, 2027 "yedi"→’ye, 2029
  "dokuz"→’a, 2030 "otuz"→’a, 2000 "bin"→’e. Ek yanlış seçilince cümle
  kurumun adına yazım hatası gibi okunur.
*/
const BIRLER: Record<number, string> = { 1: "e", 2: "ye", 3: "e", 4: "e", 5: "e", 6: "ya", 7: "ye", 8: "e", 9: "a" };
const ONLAR: Record<number, string> = { 1: "a", 2: "ye", 3: "a", 4: "a", 5: "ye", 6: "a", 7: "e", 8: "e", 9: "a" };

/** Sayının yönelme eki (kesme işaretsiz): 2026 → "ya", 2030 → "a", 2100 → "e" (yüz), 2000 → "e" (bin). */
export function yonelmeEki(sayi: number): string {
  const n = Math.abs(Math.trunc(sayi));
  if (n === 0) return "a"; // sıfır
  if (n % 10) return BIRLER[n % 10];
  if (n % 100) return ONLAR[(n % 100) / 10];
  if (n % 1000) return "e"; // yüz
  return n % 1_000_000 ? "e" : "a"; // bin / milyon
}

const GUN = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric" });

/** "28 Aralık 2026’ya kadar geçerli" — gün Türkiye saatine göre. */
export function gecerlilikSatiri(an: string | Date): string {
  const gun = GUN.format(new Date(an));
  const yil = Number(gun.match(/(\d{4})$/)?.[1] ?? 0);
  return `${gun}’${yonelmeEki(yil)} kadar geçerli`;
}
