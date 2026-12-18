/*
  İşler listesinde açılan iş detayı çekmecelerinin adres değişkenleri
  (is-cekmecesi.tsx sunucuda çiziyor, cekmece-yonlendirici.tsx istemcide
  açıp kapatıyor). Ayrı dosya: istemci bileşeni sunucu modülünü import
  edemez.
*/
export const IS_PENCERELERI = ["gorevler", "mesajlar", "yorumlar"] as const;
export type IsPenceresi = (typeof IS_PENCERELERI)[number];
/** PanelDrawer acmaOlayi: kapanış olayında hangi çekmecenin kapandığını ayırmak için. */
export const IS_PENCERE_OLAYI = "isler-is-penceresi";

/** Satır menüsündeki işlem → açılacak çekmece. */
export const MENU_PENCERELERI: Record<string, IsPenceresi> = { asama: "gorevler", gorusmeler: "mesajlar", yorumlar: "yorumlar" };

export function isPenceresiMi(deger: string | undefined): deger is IsPenceresi {
  return (IS_PENCERELERI as readonly string[]).includes(deger ?? "");
}
