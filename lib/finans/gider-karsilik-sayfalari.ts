/*
  GİDERLER · TCMB KARŞILIĞI — EXCEL SEKMELERİ (17.12.2026).

  Finansal Performans dosyasına iki sekme: "Gider karşılıkları" (her gider:
  Gider, Kategori, Tarih, Orijinal Tutar, Para birimi, TL Karşılığı, USD
  Karşılığı, Kur tarihi, Kur durumu) ve "Gider kategorileri TL-USD"
  (kategori başına iki para biriminde toplam). Ekrandaki bölümle aynı
  modelden (gider-karsilik-raporu.ts): dosya ekranda görülen rakamı yazar.

  Orijinal tutar, para biriminin kendi biçimiyle: TRY "para" (₺), USD
  "usd" ($), diğerleri sayı (birim yanındaki sütunda). Çevrilemeyen
  karşılık BOŞ değil "Kur bulunamadı" metni: boş hücre sıfır sanılırdı.

  Saf modül; birim testi tests/unit/gider-karsilik-sayfalari.test.ts.
*/
import type { Hucre, Sayfa } from "@/lib/xlsx";
import type { KarsilikDurumu, KarsilikToplami, KategoriToplami, SatirKarsiligi } from "./kur-karsilik";

export type SayfaGirdisi = {
  satirlar: readonly { aciklama: string; kategori: string; gun: string; birim: string; tutar: number; karsilik: SatirKarsiligi }[];
  kategoriler: readonly KategoriToplami[];
  toplam: KarsilikToplami;
  kategori: string;
};

const DURUM_ADI: Record<KarsilikDurumu, string> = {
  gunluk: "Gider günü kuru",
  onceki: "Önceki yayımlanan kur",
  tahmini: "Tahmini karşılık",
  yok: "Kur bulunamadı",
};

const tlHucre = (kurus: number | null): Hucre => (kurus === null ? "Kur bulunamadı" : { deger: kurus / 100, bicim: "para" });
const usdHucre = (sent: number | null): Hucre => (sent === null ? "Kur bulunamadı" : { deger: sent / 100, bicim: "usd" });
const orijinal = (tutar: number, birim: string): Hucre =>
  birim === "TRY" ? { deger: tutar / 100, bicim: "para" } : birim === "USD" ? { deger: tutar / 100, bicim: "usd" } : { deger: tutar / 100, bicim: "sayi" };
const eksikNotu = (t: KarsilikToplami) =>
  [t.tlEksik ? `${t.tlEksik} kayıt TL'ye çevrilemedi` : "", t.usdEksik ? `${t.usdEksik} kayıt USD'ye çevrilemedi` : "", t.tahmini ? `${t.tahmini} tahmini karşılık dahil` : ""].filter(Boolean).join(" · ");

export function giderKarsilikSayfalari(m: SayfaGirdisi): Sayfa[] {
  const suzgec = m.kategori ? `Kategori: ${m.kategori}` : "Tüm kategoriler";
  const dokum: Sayfa = {
    ad: "Gider karşılıkları",
    sutunlar: [
      { baslik: "Gider", genislik: 36 }, { baslik: "Kategori", genislik: 18 }, { baslik: "Tarih", bicim: "tarih" },
      { baslik: "Orijinal Tutar", genislik: 16 }, { baslik: "Para birimi", genislik: 10 },
      { baslik: "TL Karşılığı", genislik: 16 }, { baslik: "USD Karşılığı", genislik: 16 },
      { baslik: "Kur tarihi", bicim: "tarih" }, { baslik: "Kur durumu", genislik: 22 },
    ],
    satirlar: [
      ...m.satirlar.map((s): Hucre[] => [
        s.aciklama, s.kategori, s.gun, orijinal(s.tutar, s.birim), s.birim,
        tlHucre(s.karsilik.tl), usdHucre(s.karsilik.usd), s.karsilik.kurGunu, DURUM_ADI[s.karsilik.durum],
      ]),
      ["Toplam", suzgec, null, null, null, { deger: m.toplam.tl / 100, bicim: "para" }, { deger: m.toplam.usd / 100, bicim: "usd" }, null, eksikNotu(m.toplam) || null],
    ],
  };
  const kategoriler: Sayfa = {
    ad: "Gider kategorileri TL-USD",
    sutunlar: [
      { baslik: "Kategori", genislik: 22 }, { baslik: "Kayıt", bicim: "sayi" }, { baslik: "Orijinal tutarlar", genislik: 28 },
      { baslik: "TL Karşılığı", genislik: 16 }, { baslik: "USD Karşılığı", genislik: 16 }, { baslik: "Not", genislik: 34 },
    ],
    satirlar: [
      ...m.kategoriler.map((k): Hucre[] => [
        k.kategori, k.adet, k.orijinal.map((o) => `${(o.tutar / 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${o.birim}`).join(" + "),
        { deger: k.tl / 100, bicim: "para" }, { deger: k.usd / 100, bicim: "usd" }, eksikNotu(k) || null,
      ]),
      ["Toplam", m.toplam.adet, suzgec, { deger: m.toplam.tl / 100, bicim: "para" }, { deger: m.toplam.usd / 100, bicim: "usd" }, eksikNotu(m.toplam) || null],
    ],
  };
  return [dokum, kategoriler];
}
