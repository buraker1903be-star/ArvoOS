"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePanelCekmece } from "./cekmece-baglami";
import { islemCereziniAl, islemCereziniSil, type IslemSonucu } from "./islem-sonucu";

/*
  KENDİ GÖNDERİMİNİ YAPAN FORMLARDA ÇİFT KAYIT KİLİDİ (11.12.2026).

  Çekmecenin kilidi (cekmece-gonderim-kilidi.ts) yalnızca React işlem
  formlarını görüyor. onSubmit + preventDefault + geçişle gönderen formlar
  (CRM detayın bölüm çekmeceleri: "Değişiklikleri kaydet") onun dışında.
  Onlar kapanmak için yalnızca başarı BİLDİRİMİNE ("arvo:action-success")
  bakıyordu: bildirim kaybolunca ya da geç gelince kayıt yapılmış olduğu
  hâlde çekmece açık, düğme yeniden etkin kalıyordu; ikinci tıklama aynı
  kaydı yeniden gönderiyordu. Düğmenin `disabled`'ı da bir sonraki çizimde
  geliyor, aynı karede gelen ikinci Enter'ı durdurmuyordu.

  Bu kanca:
    - gönderim sürerken ikinci gönderimi EŞZAMANLI reddeder (ref);
    - işlem bitince sonucu sunucunun sonuç çerezinden okur (bildirimden
      bağımsız, lib/panel-action.ts → ISLEM_COOKIE);
    - mesajlı başarıda çekmeceyi kendisi kapatır ve kilit çekmece yeniden
      açılana kadar kalır;
    - hata ya da mesajsız başarıda kilit hemen kalkar (form kendi
      gönderimini yaptığı için alanlar zaten sıfırlanmıyor).
*/
type Durum = "bos" | "isleniyor" | "kapaniyor";

export type KendiGonderimSonucu<T> = { gecti: false } | { gecti: true; deger: T; sonuc: IslemSonucu };

export function useKendiGonderimi() {
  const cekmece = usePanelCekmece();
  const durum = useRef<Durum>("bos");
  const cekmeceRef = useRef(cekmece);
  useEffect(() => { cekmeceRef.current = cekmece; });
  const sira = cekmece?.acilis.sira;
  /* Çekmece yeniden açıldı: önceki açılışın "kapanıyor" kilidi kalkar. */
  useEffect(() => { if (durum.current === "kapaniyor") durum.current = "bos"; }, [sira]);

  const gonder = useCallback(async <T,>(is: () => Promise<T>): Promise<KendiGonderimSonucu<T>> => {
    if (durum.current !== "bos") return { gecti: false };
    durum.current = "isleniyor";
    /* Önceki işlemin kalıntısı bu gönderime yazılmasın. */
    islemCereziniSil();
    let deger: T;
    try {
      deger = await is();
    } catch (hata) {
      durum.current = "bos";
      throw hata;
    }
    const cerez = islemCereziniAl();
    const kapandi = cerez?.sonuc === "basari" && cerez.kapanir && Boolean(cekmeceRef.current?.basariylaKapat?.());
    durum.current = kapandi ? "kapaniyor" : "bos";
    return { gecti: true, deger, sonuc: cerez?.sonuc ?? null };
  }, []);

  const kilitli = useCallback(() => durum.current !== "bos", []);
  return { gonder, kilitli };
}
