"use client";

import { useState } from "react";

/**
 * Bir metni panoya kopyalar (ödeme bağlantısı, kurum anahtarı, takip kodu).
 *
 * KOPYALANAMADIĞINI SÖYLER. Eskiden `catch` yalnızca durumu sıfırlıyordu:
 * pano izni verilmemişse ya da sayfa güvenli bağlamda değilse düğme
 * basılıyor, hiçbir şey olmuyor ve kullanıcı metnin panosunda olduğunu
 * sanıyordu. Yapıştırdığında çıkan şey bir öncekiydi.
 */
/* `sinif` (08.12.2026): iş bilgileri çekmecesi ortak os5 düğmesini (sık boy) istiyor; varsayılan eski görünüm. */
export function KopyalaDugmesi({ metin, etiket = "Kopyala", sinif = "panel-secondary" }: { metin: string; etiket?: string; sinif?: string }) {
  const [durum, setDurum] = useState<"hazir" | "oldu" | "olmadi">("hazir");
  const kopyala = async () => {
    try {
      await navigator.clipboard.writeText(metin);
      setDurum("oldu");
    } catch {
      setDurum("olmadi");
    }
    window.setTimeout(() => setDurum("hazir"), 2500);
  };
  return (
    <button
      type="button"
      className={sinif}
      onClick={() => void kopyala()}
      /* Metin değişince ekran okuyucu da duysun. */
      aria-live="polite"
      title={durum === "olmadi" ? "Tarayıcı panoya yazmaya izin vermedi; metni elle seçin." : undefined}
    >
      {durum === "oldu" ? "Kopyalandı" : durum === "olmadi" ? "Kopyalanamadı" : etiket}
    </button>
  );
}
