/*
  Sol menüde çizilecek kurum logosu adresi (03.12.2026; app/panel/os/os-yan-marka.tsx).
  Ayarlar → Kurumsal kimlik logo için yükleme ya da https adresi kabul ediyor;
  menü yalnızca https, bu sitenin kendi yolu ya da resim veri adresini çiziyor
  (önizleme tohumu gömülü SVG kullanıyor). javascript:, http: ve benzeri çizilmez.
*/
export function logoAdresiMi(adres: string | null | undefined): adres is string {
  if (!adres) return false;
  if (/^data:image\/(png|jpeg|webp|svg\+xml);base64,/i.test(adres)) return true;
  if (adres.startsWith("/") && !adres.startsWith("//")) return true;
  try { return new URL(adres).protocol === "https:"; } catch { return false; }
}
