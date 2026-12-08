"use server";

import type { SonsuzSonuc } from "../tablo/sonsuz-satirlar";
import { sozlesmeGrubu, type SozlesmeParametreleri } from "./sozlesme-listesi";

/*
  SÖZLEŞMELER: SONRAKİ GRUP (08.12.2026, kaydırdıkça yükleme). Satırlar
  ilk grupla aynı işlevden (sozlesme-listesi.tsx). Yetki orada kuruluyor
  (oturum, modulGerek); satırları RLS süzüyor. Süzgeç değerleri yeniden
  ayrıştırılıyor (sozlesmeListeParametreleri), başlangıç grupAraligi'nde
  sınırlanıyor. Hata mesaj olarak dönüyor: liste "Tekrar dene" göstersin.
*/
export async function sozlesmeleriYukle(parametreler: SozlesmeParametreleri, baslangic: number): Promise<SonsuzSonuc> {
  try {
    return await sozlesmeGrubu(parametreler, Number(baslangic));
  } catch (hata) {
    if (hata && typeof hata === "object" && "digest" in hata && String((hata as { digest: unknown }).digest).startsWith("NEXT_")) throw hata;
    return { hata: hata instanceof Error ? hata.message : "Sözleşmeler yüklenemedi." };
  }
}
