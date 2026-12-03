import type { BolumTanimi } from "./ortak";

/*
  TEKLİF DETAYI BÖLÜMLERİ (02.12.2026). Alanlar teklif güncelleme işleminin
  (updateProposal → update_crm_proposal) zaten kabul ettikleri; her bölüm
  yalnızca bir alt kümesini açıyor. Bölümün dışındaki alanlar sunucuda
  VERİTABANINDAKİ değerle doldurulur (teklifBolumunuKaydet), formdan gelmez.

  Ödeme planı (03.12.2026): taksitler (plan türü, açıklama, tarih, tutar)
  çekmecede düzenleniyor; plan metni (payment_plan) sözleşmedeki gibi
  plandan üretiliyor (serbest açıklama kutusu kalktı); sunucu toplamı ve tarihleri doğruluyor
  (lib/odeme-plani · gelenPlaniDogrula). Eskiden yalnızca müşteri
  belgesindeki açıklama (payment_plan) düzenleniyor, taksitler "yeni
  sürümle değişir" deniyordu; kurum sahibi taksit tarihlerinin teklifte de
  düzenlenmesini istedi. Kilitler aynı: kapanmış, yeni sürüme geçmiş,
  sözleşmesi açılmış ya da tutarı maskeli teklifte bölüm kapalı.
*/
export const TEKLIF_BOLUMLERI = {
  kapsam: { baslik: "Teklif kapsamı", alanlar: ["title", "scope"] },
  ucret: { baslik: "Hizmet ve ücret", alanlar: ["amount", "tax_status"] },
  odeme: { baslik: "Ödeme planı", alanlar: ["payment_plan_type", "payment_schedule", "payment_plan"] },
  gecerlilik: { baslik: "Geçerlilik", alanlar: ["valid_until"] },
} as const satisfies Record<string, BolumTanimi>;

export type TeklifBolumu = keyof typeof TEKLIF_BOLUMLERI;
/* Object.hasOwn: `in` prototipi de sayar ("toString" in nesne === true). */
export const teklifBolumuMu = (deger: unknown): deger is TeklifBolumu => typeof deger === "string" && Object.hasOwn(TEKLIF_BOLUMLERI, deger);

/** update_crm_proposal'ın da reddettiği kapanmış durumlar (yeni sürüme geçen teklif "archived" olur). */
export const TEKLIF_KILITLI_DURUMLAR = new Set(["accepted", "rejected", "archived"]);
const TUTARLI_BOLUMLER = new Set<TeklifBolumu>(["ucret", "odeme"]);

export type TeklifBolumDurumu = {
  status: string;
  /** Yeni sürümle değiştirildi (superseded_by dolu). */
  degisti: boolean;
  /** Bu tekliften sözleşme açılmış. */
  sozlesmeVar: boolean;
  /** Kullanıcı tutarı görebiliyor (tutar maskeli değil). */
  tutarGorunur: boolean;
};

/*
  Kim, hangi durumda düzenler. Teklif düzenlemesi bugün bir yetenek
  istemiyor (satışçı kendi teklifini düzenliyor; hangi teklifi yazabileceğini
  RLS söylüyor) — bu korunuyor. Kapanmış, yeni sürüme geçmiş ya da
  sözleşmesi açılmış teklif düzenlenmez: müşterinin onayladığı belge
  değişmemeli. Tutarı göremeyen kullanıcı tutar içeren bölümü düzenlemez —
  görmediği bir değeri yazmak, maskeyi delmenin bir yolu olurdu.
*/
export function teklifBolumuDuzenlenebilir(bolum: TeklifBolumu, teklif: TeklifBolumDurumu): boolean {
  if (TEKLIF_KILITLI_DURUMLAR.has(teklif.status) || teklif.degisti || teklif.sozlesmeVar) return false;
  if (TUTARLI_BOLUMLER.has(bolum) && !teklif.tutarGorunur) return false;
  return true;
}
