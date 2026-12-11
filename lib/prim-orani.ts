/*
  PRİM ORANI OKUMA (11.12.2026). Personelin satış/operasyon primi oranı
  (%) formdan sıkı okunur: 0–100, en fazla iki ondalık, Türkçe virgül
  kabul. Eskiden `Number(...) || 0` kullanılıyordu ve "abc" ya da boş
  yazı oranı sessizce 0 yapıyordu — operasyon primi tetikleyicisi ve
  eski prim kütüğü bu oranları kullanıyor. Geçersizse null; çağıran
  Türkçe hatayla reddeder.
*/
export function primOraniOku(deger: unknown): number | null {
  const ham = String(deger ?? "").trim().replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(ham)) return null;
  const n = Number(ham);
  return n >= 0 && n <= 100 ? n : null;
}
