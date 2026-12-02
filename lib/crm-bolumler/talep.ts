import type { BolumTanimi } from "./ortak";

/*
  TALEP DETAYI BÖLÜMLERİ. Alanlar talep düzenleme formunun (updateOpportunity)
  zaten kabul ettikleri; bölüm yalnızca bir alt kümesini açıyor. Müşteri
  iletişimi, iç not ve temsilci bu bölümlerde YOK: iletişim ve not dişli
  menüsündeki "Düzenle"de, temsilci "Temsilci ata"da (crm.kayit.ata).
*/
export const TALEP_BOLUMLERI = {
  kapsam: { baslik: "Kapsam ve beklenen teslimler", alanlar: ["scope"] },
  bilgiler: { baslik: "Talep bilgileri", alanlar: ["title", "service_type", "step_template_set", "source", "expected_close_date"] },
  kunye: { baslik: "Akademik künye", alanlar: ["university", "department", "academic_level", "language"] },
} as const satisfies Record<string, BolumTanimi>;

export type TalepBolumu = keyof typeof TALEP_BOLUMLERI;
/* Object.hasOwn: `in` prototipe de bakıyor ve "toString" bir bölüm sayılıyordu (birim testi yakaladı). */
export const talepBolumuMu = (deger: unknown): deger is TalepBolumu => typeof deger === "string" && Object.hasOwn(TALEP_BOLUMLERI, deger);

/*
  Kim düzenler: talep düzenlemesi bir yetenek istemiyor (satışçı kendi
  talebini düzenliyor), kaydı yazıp yazamayacağını RLS söylüyor —
  bu bilinçli olarak mevcut "Düzenle" kuralıyla aynı. Arşivdeki talep de
  bugün düzenlenebiliyor; o davranış korunuyor. Bu işlev bir gün bir
  durum kuralı gelirse sayfa ve sunucunun ikisinin de buradan okuması için.
*/
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- imza sayfa ve sunucunun ortak çağrısı için sabit
export function talepBolumuDuzenlenebilir(bolum: TalepBolumu, talep: { stage: string }): boolean {
  return true;
}
