/*
  FİNANS ADRESLERİ (08.12.2026). Kartın açtığı liste, satırın açtığı
  kaynak ve "Tümünü gör" aynı adres kurucusundan gelir; iki ayrı yerde
  elle yazılan sorgu dizgisi kart ile listenin kapsamını ayırmanın en
  kolay yoluydu (Operasyon Genel Bakış'ta yaşandı).
*/
export const TAHSILATLAR = "/panel/finance/tahsilatlar";
export const MUSTERILER = "/panel/finance";
export const MALIYETLER = "/panel/finance/maliyetler";
export const ODEMELER = "/panel/finance/odemeler";
export const FATURALAR = "/panel/finance/faturalar";

export type TahsilatSekmesi = "acik" | "bekleyen" | "vadesi-gecen" | "tahsil-edildi";
export const tahsilatAdresi = (q: { sekme?: TahsilatSekmesi; vade?: string; donem?: string; musteri?: string; alacak?: string } = {}) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) s.set(k, v);
  const d = s.toString();
  return d ? `${TAHSILATLAR}?${d}` : TAHSILATLAR;
};

/** Alacak satırının kaynağı: sözleşmesi varsa alacak detayı, yoksa müşterinin cari ekstresi. */
export const alacakKaynagi = (a: { contractId: string | null; partyId: string }) =>
  a.contractId ? tahsilatAdresi({ sekme: "acik", alacak: a.contractId }) : musteriAdresi(a.partyId, "ekstre");

export const musteriAdresi = (id: string, sekme: "bilgiler" | "ekstre" | "kayitlar" = "bilgiler") =>
  `${MUSTERILER}?musteri=${encodeURIComponent(id)}${sekme === "bilgiler" ? "" : `&sekme=${sekme}`}`;

/*
  TEDARİKÇİLER (18.12.2026). Çekmece adresteki ?tedarikci=<id> ile açılır;
  sekmesi ?tsekme= (Ödemeler sayfası ?sekme='yi kendi listesi için
  kullanıyor, Giderler'den açılan aynı çekmece onu ezmesin), dönem ?bas= ?bit=.
*/
export const TEDARIKCILER = "/panel/finance/tedarikciler";
export type TedarikciSekmesi = "bilgiler" | "ekstre" | "kayitlar";
export const tedarikciAdresi = (id: string, sekme: TedarikciSekmesi = "bilgiler") =>
  `${TEDARIKCILER}?tedarikci=${encodeURIComponent(id)}${sekme === "bilgiler" ? "" : `&tsekme=${sekme}`}`;
