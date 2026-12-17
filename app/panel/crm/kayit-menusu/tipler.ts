import type { KayitEylemi } from "@/lib/crm-kayit-eylemleri";

/*
  Satırın menüsüne giden ÖZET: menü ve çekmeceler yalnızca bunu görür.
  Liste sayfası kaydın bütün satırını istemciye taşımıyor; çekmecenin
  başlığında ve formunda gerekenler (müşterinin tam adı, kayıt no, konu,
  mevcut temsilci, teklif varsayılanı) burada.
*/
/** "is": Operasyon → İşler (03.12.2026); menü ve çekmeceler aynı kalıpla (operations/isler/is-islemleri.tsx). */
/** "finans": Finans listeleri (09.12.2026); işlemler adres ya da sunucu işlemi taşıyor (lib/finans/satir-eylemleri.ts). */
/** "docentlik": Doçentlik aday formları, kriter setleri ve kurallar (17.12.2026); işlemler adres ya da olay taşıyor. */
export type KayitTuru = "talep" | "teklif" | "sozlesme" | "is" | "finans" | "docentlik";

export type KayitOzeti = {
  tur: KayitTuru;
  id: string;
  /** Ekrandaki kayıt numarası: TLP-…, TKL-…, SZL-… */
  no: string;
  /** Müşterinin tam adı (formatPersonName). */
  musteri: string;
  /** Talep konusu ya da teklif/sözleşme başlığı. */
  konu: string;
  detay: string;
  /** Kaynak talep (fırsat) kimliği. */
  talepId: string;
  temsilciId?: string | null;
  temsilciAdi?: string | null;
  isId?: string | null;
  /** Talep: teklif çekmecesinin varsayılan kapsamı (lib/teklif-kapsami). */
  kapsam?: string;
  /** Talep: satışçı listesinden kaldırırken yazdığı sebep (arşivde hazır gelir). */
  birakmaSebebi?: string | null;
  /** İş: düzenleme ve aşama çekmecelerinin varsayılanları. */
  durum?: string;
  termin?: string | null;
  baslangic?: string | null;
  asamalar?: string[];
  asama?: string | null;
  /*
    İş: kompakt düzenleme formu ve çoklu sorumlu çekmecesi (08.12.2026).
    `no` biçimlenmiş başlık (formatSubject), `baslik` ham hâli — form ham
    değeri düzenler. `ekipIdleri` asıl + ek sorumlular (asıl başta).
  */
  baslik?: string;
  aciklama?: string | null;
  oncelik?: string;
  musteriHam?: string | null;
  sozlesmeli?: boolean;
  ekipIdleri?: string[];
  /** İşler: "Top kimde?" (waiting_party: us | customer | third_party). */
  bekleyen?: string | null;
  /** İşler: tamamlanan işin ödemesi kapandı mı (arşiv onayında bilgi; arşivi engellemez). */
  odemeKapandi?: boolean;
};

export type SatirMenusu = { kayit: KayitOzeti; eylemler: KayitEylemi[] };

/** Satır menüsünün liste çekmecesini açtığı olay; detay = KayitOzeti. */
export const kayitIslemOlayi = (eylem: string) => `crm-kayit-islemi:${eylem}`;

/** Sözleşme detayındaki gönderim kontrollerini açan olay (gonderim-kontrolleri.tsx). */
export const SOZLESME_GONDER_OLAYI = "crm-sozlesme-gonder";
