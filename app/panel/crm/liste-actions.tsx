"use server";

import type { SonsuzSonuc } from "./tablo/sonsuz-satirlar";
import { talepGrubu, type TalepParametreleri } from "./talep-listesi";

/*
  TALEPLER: SONRAKİ GRUP (08.12.2026, kaydırdıkça yükleme). Satırlar
  ilk grupla aynı işlevden (talep-listesi.tsx). Yetki orada kuruluyor
  (oturum, modulGerek); satırları RLS süzüyor. Süzgeç değerleri yeniden
  ayrıştırılıyor (talepListeParametreleri), başlangıç grupAraligi'nde
  sınırlanıyor. Hata mesaj olarak dönüyor: liste "Tekrar dene" göstersin.
*/
export async function talepleriYukle(parametreler: TalepParametreleri, baslangic: number): Promise<SonsuzSonuc> {
  try {
    return await talepGrubu(parametreler, Number(baslangic));
  } catch (hata) {
    if (hata && typeof hata === "object" && "digest" in hata && String((hata as { digest: unknown }).digest).startsWith("NEXT_")) throw hata;
    return { hata: hata instanceof Error ? hata.message : "Talepler yüklenemedi." };
  }
}
