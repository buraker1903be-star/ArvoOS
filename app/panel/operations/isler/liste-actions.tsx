"use server";

import type { ReactNode } from "react";
import { isListesiBaglami, isSatirlariGetir, listeParametreleri, type IsListeParametreleri } from "./is-listesi";

/*
  İŞLER: SONRAKİ GRUP (08.12.2026, kaydırdıkça yükleme). Liste sonuna
  yaklaşınca istemci (crm/tablo/sonsuz-satirlar.tsx) bunu çağırıyor;
  satırlar ilk grupla AYNI modülden (is-listesi.tsx) çizilip döner.

  Yetki: bağlam burada yeniden kuruluyor (oturum, operasyon modülü,
  modulGerek); satırları RLS süzüyor. İstemciden gelen süzgeç değerleri
  sayfadakiyle aynı ayrıştırmadan geçiyor (listeParametreleri), başlangıç
  sırası grupAraligi'nde sınırlanıyor.

  Hata fırlatılmıyor, mesaj olarak dönüyor: üretimde Next fırlatılan
  hatanın metnini gizliyor ve liste "Tekrar dene" yerine hata sınırına
  düşerdi.
*/
export async function isleriYukle(parametreler: IsListeParametreleri, baslangic: number): Promise<{ satirlar: [string, ReactNode][]; devam: boolean } | { hata: string }> {
  try {
    const baglam = await isListesiBaglami(listeParametreleri(parametreler as Record<string, string | undefined>));
    const grup = await isSatirlariGetir(baglam, Number(baslangic));
    return { satirlar: grup.satirlar.map((s) => [s.id, s.satir]), devam: grup.devam };
  } catch (hata) {
    /* modulGerek/oturum yönlendirmesi (NEXT_REDIRECT) yutulmamalı. */
    if (hata && typeof hata === "object" && "digest" in hata && String((hata as { digest: unknown }).digest).startsWith("NEXT_")) throw hata;
    return { hata: hata instanceof Error ? hata.message : "İşler yüklenemedi." };
  }
}
