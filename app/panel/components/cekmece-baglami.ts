"use client";

import { createContext, useContext } from "react";

/*
  ÇEKMECENİN İÇERİKLE KONUŞMA BAĞLAMI (panel-drawer.tsx'ten ayrıldı,
  11.12.2026). Ortak gönder düğmesi (gonder-dugmesi.tsx) de okuyor: düğme,
  pencere bileşenini (CSS'i, portalı, adres yönetimi) içe almadan
  "çekmecenin içindeyim, kayıt başarılı olunca bu çekmece kapanıyor mu"
  sorusunu sorabilsin; tarayıcı sınaması (scripts/gonder-dugmesi-tarayici.mjs)
  bağlamı kendisi kurabilsin.

  Başlık ve açıklamayı içerik değiştirebilir (aynı çekmece "Müşteri
  sorgula" ↔ "Talep Girişi" görünümleri), kapatabilir ve hangi yoldan
  açıldığını öğrenir. Bağlamı kullanmayan pencerelerde hiçbir şey değişmez.
*/
export type PanelCekmeceBaglami = {
  /** Her açılışta artar; içerik kapalıyken de çizili kaldığı için açılışı ayırt eden tek işaret. */
  acilis: { sira: number; detay: unknown };
  baslikAyarla: (baslik: { title: string; description?: string } | null) => void;
  kapat: () => void;
  /**
   * Bu açılışta gelen bir başarı bildirimi çekmeceyi kapatmaya karar verdi mi.
   * Karar "arvo:action-success" dinleyicisinde EŞZAMANLI veriliyor; kapanış
   * (setOpen) ise bir sonraki çizimde. Gönder düğmesi aradaki süre için sorar.
   */
  basaridaKapaniyor: () => boolean;
  /**
   * Mesajlı başarıda çekmeceyi bildirimi beklemeden kapatır (aynı kurallarla:
   * `basaridaAcikKal`, başka gönderimin geç başarısı). Kapandıysa ya da zaten
   * kapanıyorsa true. Kendi gönderimini yapan formlar (kendi-gonderimi.ts) kullanır.
   */
  basariylaKapat?: () => boolean;
};

export const CekmeceBaglami = createContext<PanelCekmeceBaglami | null>(null);

export function usePanelCekmece() {
  return useContext(CekmeceBaglami);
}
