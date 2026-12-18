/* Adım şablonlarının yeni yeri (06.12.2026): Ayarlar → Operasyon → Adım şablonları.
   Ayrı dosyada, çünkü yönlendirme ve pano bağlantıları sayfanın CSS'ini çekmesin. */
export const ADIM_SABLONLARI = "/panel/settings?bolum=adim-sablonlari";

export function adimSablonlariAdresi(tur?: string | null): string {
  return tur ? `${ADIM_SABLONLARI}&tur=${encodeURIComponent(tur)}` : ADIM_SABLONLARI;
}
