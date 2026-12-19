"use server";

import type { ReactNode } from "react";
import { musteriListesiBaglami, musteriParametreleri, musteriSatirlari, type MusteriListeParametreleri } from "./musteri-listesi";
import { faturaListesiBaglami, faturaParametreleri, faturaSatirlari, type FaturaListeParametreleri } from "./fatura-listesi";
import { maliyetListesiBaglami, maliyetParametreleri, maliyetSatirlari, odemeListesiBaglami, odemeParametreleri, odemeSatirlari, type MaliyetListeParametreleri, type OdemeListeParametreleri } from "./maliyet-listesi";
import { tedarikciListesiBaglami, tedarikciParametreleri, tedarikciSatirlari, type TedarikciListeParametreleri } from "./tedarikci-listesi";
import { tahsilatListesiBaglami, tahsilatParametreleri, tahsilatSatirlari, type TahsilatListeParametreleri } from "./tahsilat-listesi";

/*
  FİNANS LİSTELERİ: SONRAKİ GRUP (09.12.2026, kaydırdıkça yükleme).
  İşler'deki liste-actions.tsx ile aynı sözleşme: liste sonuna yaklaşınca
  istemci (crm/tablo/sonsuz-satirlar.tsx) bunu çağırıyor; satırlar ilk
  grupla AYNI modülden çizilip dönüyor.

  Yetki: bağlam burada yeniden kuruluyor (finansBaglami: oturum, Finans
  modülü, finance.gor); istemciden gelen tek şey süzgeç değerleri ve
  başlangıç sırası, ikisi de sayfadakiyle aynı ayrıştırmadan geçiyor.

  Hata fırlatılmıyor, mesaj olarak dönüyor: üretimde Next fırlatılan
  hatanın metnini gizliyor ve liste "Tekrar dene" yerine hata sınırına
  düşerdi. Yönlendirme (NEXT_REDIRECT) yutulmuyor.
*/
type Sonuc = Promise<{ satirlar: [string, ReactNode][]; devam: boolean } | { hata: string }>;

function nextHatasiMi(hata: unknown) {
  return Boolean(hata && typeof hata === "object" && "digest" in hata && String((hata as { digest: unknown }).digest).startsWith("NEXT_"));
}

async function guvenli(ad: string, f: () => Promise<{ satirlar: [string, ReactNode][]; devam: boolean }>): Sonuc {
  try { return await f(); }
  catch (hata) {
    if (nextHatasiMi(hata)) throw hata;
    return { hata: hata instanceof Error ? hata.message : `${ad} yüklenemedi.` };
  }
}

export async function musterileriYukle(parametreler: MusteriListeParametreleri, baslangic: number): Sonuc {
  return guvenli("Müşteriler", async () => {
    const b = await musteriListesiBaglami(musteriParametreleri(parametreler as Record<string, string | undefined>));
    if (!b.v) throw new Error("Müşteri verisi okunamadı.");
    return musteriSatirlari(b, Number(baslangic));
  });
}

export async function tahsilatlariYukle(parametreler: TahsilatListeParametreleri, baslangic: number): Sonuc {
  return guvenli("Tahsilatlar", async () => {
    const b = await tahsilatListesiBaglami(tahsilatParametreleri(parametreler as Record<string, string | undefined>));
    if (!b.v) throw new Error("Tahsilat verisi okunamadı.");
    return tahsilatSatirlari(b, Number(baslangic));
  });
}

export async function maliyetleriYukle(parametreler: MaliyetListeParametreleri, baslangic: number): Sonuc {
  return guvenli("Maliyetler", async () => {
    const b = await maliyetListesiBaglami(maliyetParametreleri(parametreler as Record<string, string | undefined>));
    if (!b.yetkili) throw new Error("Bu liste için maliyet yetkisi gerekli.");
    if (!b.v) throw new Error("Maliyet verisi okunamadı.");
    return maliyetSatirlari(b, Number(baslangic));
  });
}

export async function odemeleriYukle(parametreler: OdemeListeParametreleri, baslangic: number): Sonuc {
  return guvenli("Ödemeler", async () => {
    const b = await odemeListesiBaglami(odemeParametreleri(parametreler as Record<string, string | undefined>));
    if (!b.yetkili) throw new Error("Bu liste için maliyet yetkisi gerekli.");
    if (!b.v) throw new Error("Ödeme verisi okunamadı.");
    return odemeSatirlari(b, Number(baslangic));
  });
}

export async function faturalariYukle(parametreler: FaturaListeParametreleri, baslangic: number): Sonuc {
  return guvenli("Faturalar", async () => {
    const b = await faturaListesiBaglami(faturaParametreleri(parametreler as Record<string, string | undefined>));
    if (!b.v) throw new Error("Fatura verisi okunamadı.");
    return faturaSatirlari(b, Number(baslangic));
  });
}

export async function tedarikcileriYukle(parametreler: TedarikciListeParametreleri, baslangic: number): Sonuc {
  return guvenli("Tedarikçiler", async () => {
    const b = await tedarikciListesiBaglami(tedarikciParametreleri(parametreler as Record<string, string | undefined>));
    if (!b.yetkili) throw new Error("Bu liste için maliyet yetkisi gerekli.");
    if (!b.v) throw new Error("Tedarikçi verisi okunamadı.");
    return tedarikciSatirlari(b, Number(baslangic));
  });
}
