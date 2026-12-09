/*
  RAPORLARDA PARA BİRİMİ (09.12.2026).

  Eskiden sekiz raporun yedisi tutar toplarken para birimine hiç
  bakmıyordu: 1.000 USD'lik bir sözleşme satış tutarına "₺1.000" olarak
  giriyor, TRY toplamını sessizce şişiriyordu. Kurumda doğrulanmış bir
  kur kuralı YOK (sözleşmede/harekette kur ya da TRY karşılığı tutulmuyor),
  bu yüzden hiçbir tutar ortak para birimine ÇEVRİLMİYOR.

  Kural: her rapor modeli YALNIZCA TRY kayıtlarıyla çalışır — ekrandaki
  kutular, tablolar, grafikler, oranlar ve ortalamalar TRY işlemleridir.
  TRY dışı her para birimi için AYNI model, o para biriminin kayıtlarıyla
  ayrıca çalıştırılır ve raporun para ölçütleri "Döviz" bölümünde para
  birimi bazında ayrı satır olarak gösterilir (ekran, yazdırma ve Excel'in
  "Döviz" sekmesi aynı satırlardan). Modeli yeniden çalıştırmak dönem,
  durum ve revizyon kurallarının dövizde de AYNEN uygulanmasını sağlar;
  ikinci bir hesap yazılmaz.

  Adetler de TRY kapsamında: "ortalama sözleşme" = TRY toplamı ÷ TRY adedi.
  Adede USD sözleşme katılsaydı ortalama sessizce düşerdi.
*/
import type { Sayfa } from "./xlsx";

export const ESAS_PARA_BIRIMI = "TRY";

/** Boş/küçük harfli para birimi TRY sayılır (sütunun varsayılanı 'TRY'). */
export const paraBirimi = (pb: string | null | undefined): string => {
  const p = (pb ?? "").trim().toUpperCase();
  return p || ESAS_PARA_BIRIMI;
};

export const esasMi = (pb: string | null | undefined) => paraBirimi(pb) === ESAS_PARA_BIRIMI;

/** Kayıtlardaki TRY dışı para birimleri (alfabetik; ekran ve Excel aynı sırada). */
export function dovizBirimleri(...kumeler: readonly (readonly { pb: string | null | undefined }[])[]): string[] {
  const set = new Set<string>();
  for (const kume of kumeler) for (const k of kume) if (!esasMi(k.pb)) set.add(paraBirimi(k.pb));
  return [...set].sort((a, b) => a.localeCompare(b, "en"));
}

/** Para birimine göre süz. */
export const birimde = <T>(satirlar: readonly T[], pb: (s: T) => string | null | undefined, birim: string): T[] =>
  satirlar.filter((s) => paraBirimi(pb(s)) === birim);

export type DovizSatiri = {
  /** Ölçüt adı ekrandaki TRY kutusuyla aynı ("Satış tutarı"). */
  olcut: string;
  paraBirimi: string;
  /** Adedi olmayan ölçütte (net sonuç gibi) null. */
  adet: number | null;
  /** Ekranda ve Excel'de satırın açıklaması (varsayılan: "TRY toplamına katılmaz"). */
  not?: string;
  /** En küçük birim (kuruş/cent). Tek bir para biriminde ifade edilemeyen satırda null. */
  tutar: number | null;
};

export type DovizOlcutu = { olcut: string; adet: number | null; tutar: number };

/**
 * Her döviz için modeli kurar ve ölçütleri çıkarır. Tutarı ve adedi sıfır
 * olan ölçüt yazılmaz (o para biriminde o ölçüte giren kayıt yok).
 */
export function dovizKirilimi<M>(birimler: readonly string[], modelKur: (birim: string) => M, olcutler: (model: M) => DovizOlcutu[]): DovizSatiri[] {
  const sonuc: DovizSatiri[] = [];
  for (const birim of birimler) {
    const model = modelKur(birim);
    for (const o of olcutler(model)) {
      if (o.tutar === 0 && !o.adet) continue;
      sonuc.push({ olcut: o.olcut, paraBirimi: birim, adet: o.adet, tutar: o.tutar });
    }
  }
  return sonuc;
}

/** Döviz tutarı: "1.250,00 USD" (sembol yok; ₺ ile karışmasın). */
export const dovizYaz = (tutar: number | null, birim: string) =>
  tutar === null ? "—" : `${(tutar / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${birim}`;

/** Excel "Döviz" sekmesi; döviz yoksa sekme de yok. */
export function dovizSayfasi(satirlar: readonly DovizSatiri[]): Sayfa | null {
  if (!satirlar.length) return null;
  return {
    ad: "Döviz",
    sutunlar: [
      { baslik: "Ölçüt", genislik: 34 },
      { baslik: "Para birimi", genislik: 12 },
      { baslik: "Adet", bicim: "sayi", genislik: 8 },
      { baslik: "Tutar", bicim: "sayi", genislik: 16 },
      { baslik: "Not", genislik: 44 },
    ],
    satirlar: satirlar.map((s) => [s.olcut, s.paraBirimi, s.adet, s.tutar === null ? null : s.tutar / 100, s.not ?? "TRY toplamına katılmaz; kura çevrilmedi"]),
  };
}

/** Rapor sayfalarının sonuna Döviz sekmesini ekler (varsa). */
export const dovizSekmesiyle = (sayfalar: Sayfa[], satirlar: readonly DovizSatiri[] | undefined): Sayfa[] => {
  const s = dovizSayfasi(satirlar ?? []);
  return s ? [...sayfalar, s] : sayfalar;
};

/** Raporun TRY modeli + döviz satırları. */
export type DovizliModel<M> = M & { doviz: DovizSatiri[] };
