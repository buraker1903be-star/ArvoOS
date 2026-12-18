"use server";

import type { ReactNode } from "react";
import { personelGrubu, personelListesiBaglami, personelParametreleri, type PersonelParametreleri } from "./personel-listesi";

/*
  PERSONEL: SONRAKİ GRUP (10.12.2026, kaydırdıkça yükleme). İşler'deki
  isleriYukle'nin ikizi: bağlam burada yeniden kuruluyor (oturum, İK
  modülü, ekip yetkisi), satırları RLS süzüyor, istemciden gelen süzgeç
  sayfadakiyle aynı ayrıştırmadan geçiyor. Hata mesaj olarak dönüyor;
  liste "Tekrar dene" gösteriyor.
*/
export async function personelleriYukle(parametreler: PersonelParametreleri, baslangic: number): Promise<{ satirlar: [string, ReactNode][]; devam: boolean } | { hata: string }> {
  try {
    const baglam = await personelListesiBaglami(personelParametreleri(parametreler as Record<string, string | undefined>));
    const grup = personelGrubu(baglam, Number(baslangic));
    return { satirlar: grup.satirlar.map((s) => [s.id, s.satir]), devam: grup.devam };
  } catch (hata) {
    if (hata && typeof hata === "object" && "digest" in hata && String((hata as { digest: unknown }).digest).startsWith("NEXT_")) throw hata;
    return { hata: hata instanceof Error ? hata.message : "Personel listesi yüklenemedi." };
  }
}
