import { TUR_ADI, type PrimEkip, type PrimSatiri, type PrimTur } from "./prim-motoru";

/*
  PERSONEL PROFİLİNDE KURAL BAZLI PRİM DÖKÜMÜ (11.12.2026, personel
  profili onaylı tasarımı → Ücret ve Prim).

  Prim Hesaplama ekranı bir dönemin dökümünü KAYNAK satırı başına
  gösteriyor (sözleşme, tahsilat, iş). Profilde aynı motor sonucunun
  (lib/prim-motoru → primHesapla) yalnızca bu kişiye ait satırları KURAL
  başına toplanır: "Tahsilat %2 · matrah · prim". Hesap yeniden
  yapılmaz, yalnızca toplanır; rakam Prim Hesaplama'dakiyle aynı kalır.

  İADE AYRI SATIR: tahsilat iadesi aynı kuraldan negatif prim doğurur.
  Ödemeyle iadeyi tek satırda toplamak "₺50.000 matrah, ₺800 prim"
  gibi okunamayan net bir rakam veriyor; onaylı tasarımda iade kendi
  satırında eksi tutarla görünür.

  Eskiden profilde iki ayrı döküm vardı: bu ayın kaynak satırları
  (önizleme) ve dönem başına onaylanan primler; üstüne eski oranlı prim
  penceresi. Profil artık tek döküm alanı kullanıyor; kaynak ayrıntısı
  Prim Hesaplama'da.
*/

export type KuralDokumSatiri = {
  anahtar: string;
  ad: string;
  ekip: PrimEkip;
  iade: boolean;
  paraBirimi: string;
  /** Kaynak satırı sayısı. */
  adet: number;
  /** Matrah toplamı (kuruş). Sabit tutarlı kurallarda motor 0 yazar. */
  matrah: number;
  /** Hedef prim toplamı (kuruş). */
  tutar: number;
  /** Onay bekleyen fark toplamı (kuruş): yeni ve düzeltme satırları. */
  bekleyen: number;
  /** Satırların hepsi onaylı mı. */
  onayli: boolean;
};

const kuralAdi = (s: PrimSatiri) => {
  const ad = s.kuralOzeti.ad;
  if (typeof ad === "string" && ad.trim()) return ad.trim();
  const tur = s.kuralOzeti.tur as PrimTur | undefined;
  return (tur && TUR_ADI[tur]) || "Kural";
};

/** Kişinin satırlarını kural (+ iade) ve para birimine göre toplar; satış önce, sonra operasyon, kendi içinde ada göre. */
export function kuralDokumu(satirlar: readonly PrimSatiri[]): KuralDokumSatiri[] {
  const m = new Map<string, KuralDokumSatiri>();
  for (const s of satirlar) {
    const iade = s.kaynakTuru === "iade";
    const anahtar = `${s.kuralId ?? kuralAdi(s)}|${iade ? "iade" : "esas"}|${s.paraBirimi}`;
    const g = m.get(anahtar) ?? { anahtar, ad: kuralAdi(s), ekip: s.ekip, iade, paraBirimi: s.paraBirimi, adet: 0, matrah: 0, tutar: 0, bekleyen: 0, onayli: true };
    g.adet += 1;
    g.matrah += s.matrah;
    g.tutar += s.tutar;
    if (s.durum !== "onayli") { g.bekleyen += s.fark; g.onayli = false; }
    m.set(anahtar, g);
  }
  return [...m.values()].sort((a, b) =>
    a.ekip !== b.ekip ? (a.ekip === "satis" ? -1 : 1)
      : a.ad !== b.ad ? a.ad.localeCompare(b.ad, "tr")
        : a.iade !== b.iade ? (a.iade ? 1 : -1)
          : a.paraBirimi.localeCompare(b.paraBirimi));
}

/** Dökümün para birimi başına toplamı (TRY önce); birimler toplanmaz. */
export function dokumToplami(dokum: readonly KuralDokumSatiri[], alan: "tutar" | "matrah" | "bekleyen" = "tutar"): [string, number][] {
  const m = new Map<string, number>();
  for (const d of dokum) m.set(d.paraBirimi, (m.get(d.paraBirimi) ?? 0) + d[alan]);
  return [...m].sort(([a], [b]) => (a === "TRY" ? -1 : b === "TRY" ? 1 : a.localeCompare(b)));
}
