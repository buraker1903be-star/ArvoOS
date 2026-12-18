"use server";

import type { SonsuzSonuc } from "../tablo/sonsuz-satirlar";
import { teklifGrubu, type TeklifParametreleri } from "./teklif-listesi";

/*
  TEKLİFLER: SONRAKİ GRUP (08.12.2026, kaydırdıkça yükleme). Satırlar
  ilk grupla aynı işlevden (teklif-listesi.tsx). Yetki orada kuruluyor
  (oturum, modulGerek); satırları RLS süzüyor. Süzgeç değerleri yeniden
  ayrıştırılıyor (teklifListeParametreleri), başlangıç grupAraligi'nde
  sınırlanıyor. Hata mesaj olarak dönüyor: liste "Tekrar dene" göstersin.
*/
export async function teklifleriYukle(parametreler: TeklifParametreleri, baslangic: number): Promise<SonsuzSonuc> {
  try {
    return await teklifGrubu(parametreler, Number(baslangic));
  } catch (hata) {
    if (hata && typeof hata === "object" && "digest" in hata && String((hata as { digest: unknown }).digest).startsWith("NEXT_")) throw hata;
    return { hata: hata instanceof Error ? hata.message : "Teklifler yüklenemedi." };
  }
}
