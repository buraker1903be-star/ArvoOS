import type { Sayfa } from "@/lib/xlsx";

/*
  İŞ RAPORU (17.12.2026, ikinci sürüm). İşler → Rapor Hazırla çekmecesi
  personelin seçtiği işleri yöneticiye iletmek için TEK BİR Excel'e döker:
  Müşteri · Görev Adımı · Not. Önceki sürüm (PDF + yönetici seçimi +
  e-posta) kurum sahibinin isteğiyle kaldırıldı; rapor artık yalnızca
  indirilir.

  Bu modül saf: güncel adım kuralı, girdinin temizlenmesi ve Excel sayfası.
  Sunucu tarafı (kapsam, kurum ve erişim denetimi):
  app/panel/operations/isler/rapor/veri.ts.

  FİNANSAL ALAN YOK. Raporun satır tipi bilerek yalnızca üç metin taşır;
  tutar, fiyat ya da bakiye ne okunur ne yazılır. Sütun eklemek bu tipi
  değiştirmeyi gerektirir ve birim testi sütun listesini sabitliyor.

  NOTLAR RAPORA ÖZEL. Personelin yazdığı açıklama hiçbir tabloya yazılmaz;
  yalnızca bu Excel'e girer. İş kaydının kendi notları değişmez.
*/

/** Bir raporda en çok kaç iş (liste süzgeci daha genişse daraltılması istenir). */
export const EN_COK_IS = 300;
/** Satır notunun üst sınırı (karakter). */
export const NOT_SINIRI = 1000;

export const RAPOR_SUTUNLARI = ["Müşteri", "Görev Adımı", "Not"] as const;

/** Güncel adım hesabının okuduğu alanlar (operasyon_is_asamalari ile aynı). */
export type AdimSatiri = { title: string; sort_order: number; is_completed: boolean };

/**
 * İşin Operasyon'daki güncel görev adımı: sıradaki tamamlanmamış İLK adımın
 * başlığı. Tüm adımlar bittiyse ya da iş tamamlandıysa "Tamamlandı"; adımı
 * olmayan işte "Adım tanımlı değil". İş detayındaki "sıradaki adım" ile aynı
 * kural (sort_order sırası).
 */
export function guncelAdim(adimlar: readonly AdimSatiri[], durum?: string | null): string {
  if (durum === "completed") return "Tamamlandı";
  if (!adimlar.length) return "Adım tanımlı değil";
  const ilkAcik = [...adimlar].sort((a, b) => a.sort_order - b.sort_order).find((a) => !a.is_completed);
  return ilkAcik ? ilkAcik.title.trim() || "Adsız adım" : "Tamamlandı";
}

/** Rapor satırı: yalnızca üç sütunun metni (+ işi tanımak için kimlik). */
export type RaporSatiri = { id: string; musteri: string; adim: string; not: string };

/*
  Not temizliği: XML'de geçersiz denetim karakterleri (sekme ve satır sonu
  dışında) Excel'i "dosya bozuk" uyarısıyla açtırır; ayıklanır. Satır sonu
  korunur (personel madde madde yazabilir). Uzunluk NOT_SINIRI ile kesilir.
*/
export function notuTemizle(ham: unknown): string {
  if (typeof ham !== "string") return "";
  return ham
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F￾￿]/g, "")
    .trim()
    .slice(0, NOT_SINIRI);
}

/** Excel'in tek sekmesi: üç sütun, istemcinin seçtiği sırayla. */
export function raporSayfasi(satirlar: readonly RaporSatiri[]): Sayfa {
  return {
    ad: "İş raporu",
    sutunlar: [
      { baslik: RAPOR_SUTUNLARI[0], bicim: "metin", genislik: 34 },
      { baslik: RAPOR_SUTUNLARI[1], bicim: "metin", genislik: 30 },
      { baslik: RAPOR_SUTUNLARI[2], bicim: "metin", genislik: 70 },
    ],
    satirlar: satirlar.map((s) => [s.musteri, s.adim, s.not]),
  };
}

/** "İş raporu - Kerem Usta - 2026-12-17.xlsx" (Türkçe ad; ASCII yedeği xlsxBasliklari'nda). */
export function raporDosyaAdi(hazirlayan: string, gun: string): string {
  const temiz = hazirlayan.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "Personel";
  return `İş raporu - ${temiz} - ${gun}.xlsx`;
}
