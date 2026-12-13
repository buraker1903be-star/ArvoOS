import { sablonCoz, type SablonBlogu } from "@/lib/belge-sablonu";

/**
 * arvo_public_belge_sablonu sonucunu bloklara çevirir. Okunamazsa
 * (migration uygulanmadı) ya da sürüm bozuksa belge sabit düzenle açılır —
 * müşterinin imza sayfası bir şablon hatası yüzünden kapanmamalı; sebep
 * günlüğe yazılır.
 */
export function sablonCozumu(sonuc: { data: unknown; error: { code?: string; message: string } | null }): SablonBlogu[] | null {
  if (sonuc.error) {
    console.error("arvo_public_belge_sablonu failed", { code: sonuc.error.code, message: sonuc.error.message });
    return null;
  }
  if (sonuc.data == null) return null;
  const sablon = sablonCoz(sonuc.data);
  if (!sablon) console.error("arvo_public_belge_sablonu: sürüm çözülemedi; sabit düzenle çiziliyor");
  return sablon;
}
