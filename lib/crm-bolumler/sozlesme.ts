import type { BolumTanimi } from "./ortak";

/*
  SÖZLEŞME DETAYI BÖLÜMLERİ (02.12.2026, onaylı Sözleşme Detayı).

  Alanlar sözleşmenin mevcut düzenleme yollarının zaten kabul ettikleri;
  bölüm yalnızca bir alt kümesini açıyor:
    • imza     → setContractSignDeadline (YALNIZCA imza son tarihi)
    • kapsam   → updateContract (başlık, kapsam, tutar; geri kalan alanlar
                 sunucuda veritabanındaki değerden doldurulur)
    • odeme    → updateContractPaymentPlan (plan türü, metni, taksitler)
    • plan     → updateContractWorkPlan (ara teslimler) + updateContract
                 (yalnızca teslim tarihi değiştiyse)
  Müşteri ve fatura bilgileri, sözleşme maddeleri, ek protokol ve takip
  ayarı bölüm kalemiyle düzenlenmiyor; dişli → Düzenle ve Bağlı kayıtlar'da.
*/
export const SOZLESME_BOLUMLERI = {
  imza: { baslik: "İmza son tarihi", alanlar: ["imza_son_tarihi"] },
  kapsam: { baslik: "Sözleşme kapsamı", alanlar: ["title", "scope", "amount"] },
  odeme: { baslik: "Ödeme planı", alanlar: ["payment_plan_type", "payment_plan_text", "payment_schedule"] },
  plan: { baslik: "İş planı ve termin", alanlar: ["work_plan", "due_date"] },
} as const satisfies Record<string, BolumTanimi>;

export type SozlesmeBolumu = keyof typeof SOZLESME_BOLUMLERI;

/* `in` DEĞİL: "toString" in nesne prototipten true döner. */
export const sozlesmeBolumuMu = (deger: unknown): deger is SozlesmeBolumu =>
  typeof deger === "string" && Object.hasOwn(SOZLESME_BOLUMLERI, deger);

/** İmzalı, tamamlanmış, reddedilmiş ya da iptal edilmiş sözleşme düzenlenmez (mevcut kural). */
export const SOZLESME_KILITLI_DURUMLAR = new Set(["signed", "completed", "rejected", "cancelled"]);

/*
  Kim, hangi durumda düzenler — bugünkü kurallarla AYNI:
    • İmza son tarihi: kapanmamış sözleşmede ve crm.sozlesme.yonet ile
      (setContractSignDeadline bunu istiyor; ayrıca draft/sent süzgeci).
    • Kapsam, ödeme planı, iş planı: kapanmamış sözleşmede. Yetenek
      istemiyor; sözleşme yönetimi yoksa kayıt kullanıcıya atanmış olmalı
      (updateContract → arvo_can_access_opportunity) ve RLS de bakıyor.
      İmzalı sözleşmede değişiklik yalnızca ek protokolle.
    • Tutar görünmüyorsa (okuma maskeli, null) kapsam çekmecesi tutarı
      göstermez ve sunucu tutar alanını reddeder.
*/
export function sozlesmeBolumuDuzenlenebilir(bolum: SozlesmeBolumu, sozlesme: { status: string }, izin: (anahtar: string) => boolean): boolean {
  if (SOZLESME_KILITLI_DURUMLAR.has(sozlesme.status)) return false;
  if (bolum === "imza") return izin("crm.sozlesme.yonet");
  return true;
}
