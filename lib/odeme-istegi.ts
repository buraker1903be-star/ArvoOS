/*
  ÖDEME İSTEĞİNİN BEKLENTİSİ — SAF KURAL (28.11.2026).

  "Bu kurum bu ürün için ne ödeyecek" sorusunun cevabı MÜŞTERİDEN
  gelmiyor; sunucu yayımlanmış fiyattan hesaplıyor ve isteğe yazıyor.
  Eskiden tutarı müşteri yazıyordu ve beklenen tutar yalnızca onay
  ekranında, O ANKİ fiyattan yeniden hesaplanıyordu: arada bir zam
  yayımlanırsa kurucunun karşılaştırdığı rakam müşterinin gördüğü
  rakam olmuyordu.

  Modül veri OKUMAZ: çağıran yayımlanmış fiyatı ve satılabilirlik
  durumunu veriyor, burada yalnızca karar birleşiyor. Böylece aynı
  kural hem sunucu işleminde hem birim testinde koşuyor.
*/
import { SATIS_PARA_BIRIMLERI, paraYaz, tutar, type ParaBirimi, type Tutar } from "./para";
import type { UrunParaDurumu } from "./satis-para-birimi";

export type BeklentiGirdisi = {
  /** Basamak kodu (lib/site/pricing → PLANS.code). */
  planKodu: string;
  /** Müşterinin seçtiği birim; verilmezse ürünün varsayılanı. */
  secilenBirim?: ParaBirimi;
  /** Ürünün para birimi durumu (lib/satis-para-birimi). */
  durum: UrunParaDurumu;
  /** Birim başına yayımlanmış aylık tutar; teklif usulünde null. */
  birimliTutar: (birim: ParaBirimi) => number | null;
  /** Kişi başı planda kullanıcı sayısı; değilse 1. */
  adet: number;
  /** Plan kişi başı mı (lib/site/pricing → Plan.kisiBasi). */
  kisiBasi: boolean;
};

export type Beklenti =
  | { acilabilir: true; tutar: Tutar; adet: number; yazi: string }
  | { acilabilir: false; neden: string };

/** En çok kullanıcı: kısıt veritabanında da var (1..10000). */
export const EN_COK_ADET = 10_000;

/**
 * Bir ödeme isteğinin beklenen tutarı ve para birimi.
 *
 * SESSİZ DÜŞÜŞ YOK: seçilen birimle satış yapılamıyorsa istek TRY'ye
 * çevrilmiyor, sebebiyle reddediliyor (kurum sahibinin kararı).
 * Teklif usulü basamakta da istek açılmıyor: rakamı olmayan bir
 * basamağa "beklenen tutar" yazmak uydurma olurdu.
 */
export function beklentiHesapla(girdi: BeklentiGirdisi): Beklenti {
  const birim = girdi.secilenBirim ?? girdi.durum.varsayilan;
  if (!SATIS_PARA_BIRIMLERI.includes(birim)) {
    return { acilabilir: false, neden: `${birim} satış para birimi değil.` };
  }
  const birimDurumu = girdi.durum.birimler.find((b) => b.paraBirimi === birim);
  if (!birimDurumu?.satilabilir) {
    return { acilabilir: false, neden: birimDurumu?.neden ?? `${birim} ile satış yapılamıyor.` };
  }

  const adet = Number.isInteger(girdi.adet) ? girdi.adet : NaN;
  if (!Number.isFinite(adet) || adet < 1 || adet > EN_COK_ADET) {
    return { acilabilir: false, neden: `Kullanıcı sayısı 1 ile ${EN_COK_ADET} arasında olmalı.` };
  }
  if (!girdi.kisiBasi && adet !== 1) {
    return { acilabilir: false, neden: "Bu basamak kurum başına; kullanıcı sayısı verilemez." };
  }

  const birimFiyat = girdi.birimliTutar(birim);
  if (birimFiyat === null) {
    return {
      acilabilir: false,
      neden: `${girdi.planKodu} basamağının ${birim} fiyatı yayımlanmadı; bu basamak teklif usulüdür.`,
    };
  }

  const toplam = birimFiyat * adet;
  if (!Number.isSafeInteger(toplam) || toplam <= 0) {
    return { acilabilir: false, neden: "Beklenen tutar hesaplanamadı." };
  }
  const t = tutar(toplam, birim);
  return {
    acilabilir: true,
    tutar: t,
    adet,
    /* Kurucunun rakamı doğrulayabilmesi için çarpım yazılı:
       "14.970,00 ₺ (3 × 4.990,00 ₺)". Tek kullanıcıda çarpım
       gürültü, o yüzden yalnızca çoklu alımda. */
    yazi: adet > 1
      ? `${paraYaz(t)} (${adet} × ${paraYaz(tutar(birimFiyat, birim))})`
      : paraYaz(t),
  };
}

/**
 * Dekont, AÇIK İSTEĞE bağlanırken seçilen banka hesabı uyuyor mu?
 *
 * Karşılaştırma isteğin KENDİ birimiyle, lisansınkiyle değil: istek
 * açıldığı andaki fiyatı taşıyor ve dekont o isteğin karşılığı.
 */
export function hesapIstegeUyuyorMu(
  istekBirimi: ParaBirimi | null,
  hesapBirimi: ParaBirimi | null,
): { uygun: true } | { uygun: false; neden: string } {
  if (!hesapBirimi) {
    return { uygun: false, neden: "Seçilen banka hesabının para birimi tanımlı değil; bu hesapla bildirim alınamıyor." };
  }
  /* Beklentisi olmayan eski istek: karşılaştıracak bir şey yok,
     karar onay aşamasında lisansın birimiyle veriliyor. */
  if (!istekBirimi) return { uygun: true };
  return istekBirimi === hesapBirimi
    ? { uygun: true }
    : {
        uygun: false,
        neden: `Bu ödeme isteği ${istekBirimi}; seçilen banka hesabı ${hesapBirimi}. `
          + `${istekBirimi} hesabını seçin — bildirim kaydedilmedi.`,
      };
}
