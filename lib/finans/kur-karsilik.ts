/*
  GİDERİN TL VE USD KARŞILIĞI — TEK HESAP (17.12.2026).

  Finans → Giderler listesi, listenin alt toplamı, Finans → Raporlar'daki
  gider dökümü ve kategori toplamları, raporun Excel dosyası AYNI işlevi
  kullanır; iki ayrı yerde yazılan çevrim, listede bir rakam raporda başka
  bir rakam demekti.

  Standart (lib/finans/tcmb-kur.ts, 15.12.2026 kurum kararı): TCMB
  gösterge kurlarının DÖVİZ ALIŞ kuru, kaydın KENDİ günü. Gider günü
  listedeki "Tarih": iş maliyetinde gerçekleşme günü (cost_date), genel
  giderde vade (due_date), yoksa ödeme günü, o da yoksa kayıt günü.

  Kurallar:
   - O gün bülten varsa o günün kuru ("gunluk").
   - O gün bülten yoksa (hafta sonu, tatil, bugün 15:30 öncesi) daha önce
     yayımlanan en yakın bülten ("onceki"); kullanılan kur tarihi yazılır.
   - İleri tarihli gider son yayımlanan kurla, "tahmini" işaretli.
   - Bülten okunamadıysa ya da birim bültende yoksa "yok" (Kur bulunamadı);
     toplamın yanında çevrilemeyen kayıt sayısı yazılır.
   - TRY tutarın TL karşılığı kendisi, USD tutarın USD karşılığı kendisi:
     kur gerekmez, kur bulunamasa da yazılır (TL'ye gidip dönmek sentlik
     yuvarlama farkı çıkarıyordu — tcmb-kur.ts'teki kural).
   - Her kayıt KENDİ kuruyla çevrilir ve kuruşa/sente yuvarlanır; toplam
     yuvarlanmış satırların toplamıdır. Böylece listedeki satırları elle
     toplayan aynı rakamı bulur.

  Yeni bülten geçmişi değiştirmez: bir günün bülteni bir kez yayımlanınca
  sabittir (önbellek: tcmb_kur_gunleri). Değişen tek şey "tahmini"
  satırlar ve bugünün 15:30 öncesi "onceki" satırları — ikisi de işaretli.

  Saf modül: ağa ve veritabanına çıkmaz. Birim testi
  tests/unit/kur-karsilik.test.ts.
*/
import type { TcmbBulteni } from "./tcmb-kur";

export type KarsilikDurumu = "gunluk" | "onceki" | "tahmini" | "yok";

export type SatirKarsiligi = {
  durum: KarsilikDurumu;
  /** TL karşılığı (kuruş); çevrilemediyse null. */
  tl: number | null;
  /** USD karşılığı (sent); çevrilemediyse null. */
  usd: number | null;
  /** Kullanılan bültenin günü (YYYY-MM-DD); kur kullanılmadıysa ya da bulunamadıysa null. */
  kurGunu: string | null;
  /** 1 USD için TL (döviz alış). */
  usdKuru: number | null;
};

export type KarsilikGirdisi = { gun: string | null; birim: string | null | undefined; tutar: number };

const BOS: SatirKarsiligi = { durum: "yok", tl: null, usd: null, kurGunu: null, usdKuru: null };

/**
 * Tek giderin karşılığı. `eslesme`: gün → o gün için kullanılacak bülten
 * (tcmb-kur-oku gunlerinBultenleri; hafta sonu → önceki iş günü). `son`:
 * bugün için kullanılacak bülten (ileri tarihli giderin tahmini kuru).
 */
export function satirKarsiligi(k: KarsilikGirdisi, eslesme: Readonly<Record<string, TcmbBulteni>>, bugun: string, son: TcmbBulteni | null): SatirKarsiligi {
  const pb = (k.birim || "TRY").toUpperCase();
  const tutar = Math.round(Number(k.tutar) || 0);
  const ileri = Boolean(k.gun && k.gun > bugun);
  const b = !k.gun ? null : ileri ? son : eslesme[k.gun] ?? null;
  /* Kursuz da bilinen taraf yazılır: TRY'nin TL'si, USD'nin USD'si. */
  const kursuz: SatirKarsiligi = { ...BOS, tl: pb === "TRY" ? tutar : null, usd: pb === "USD" ? tutar : null };
  if (!b || !b.kur.USD) return kursuz;
  const durum: KarsilikDurumu = ileri ? "tahmini" : b.gun === k.gun ? "gunluk" : "onceki";
  const usdKuru = b.kur.USD;
  if (pb === "TRY") return { durum, tl: tutar, usd: Math.round(tutar / usdKuru), kurGunu: b.gun, usdKuru };
  if (pb === "USD") return { durum, tl: Math.round(tutar * usdKuru), usd: tutar, kurGunu: b.gun, usdKuru };
  const oran = b.kur[pb];
  if (!oran) return kursuz;
  const tl = tutar * oran;
  return { durum, tl: Math.round(tl), usd: Math.round(tl / usdKuru), kurGunu: b.gun, usdKuru };
}

export type KarsilikToplami = {
  /** Çevrilen kayıtların TL karşılığı toplamı (kuruş). */
  tl: number;
  usd: number;
  adet: number;
  /** TL karşılığı bulunamayan kayıt sayısı (toplama girmedi). */
  tlEksik: number;
  usdEksik: number;
  /** Tahmini karşılıklı (ileri tarihli) kayıt sayısı (toplama girdi, işaretli). */
  tahmini: number;
};

/** Yuvarlanmış satırların toplamı; çevrilemeyen kayıt toplama girmez, sayılır. */
export function karsilikToplami(satirlar: readonly SatirKarsiligi[]): KarsilikToplami {
  const t: KarsilikToplami = { tl: 0, usd: 0, adet: satirlar.length, tlEksik: 0, usdEksik: 0, tahmini: 0 };
  for (const s of satirlar) {
    if (s.tl === null) t.tlEksik++; else t.tl += s.tl;
    if (s.usd === null) t.usdEksik++; else t.usd += s.usd;
    if (s.durum === "tahmini") t.tahmini++;
  }
  return t;
}

export type KategoriToplami = KarsilikToplami & {
  kategori: string;
  /** Orijinal tutarlar para birimi başına (kuruş/sent), TRY başta. */
  orijinal: { birim: string; tutar: number }[];
};

/**
 * Kategori bazında toplamlar (rapor ve dışa aktarım). Sıra: TL karşılığı
 * büyükten küçüğe, eşitlikte ad. Kategorisi boş kayıt "Kategorisiz".
 */
export function kategoriToplamlari<T extends { kategori: string | null | undefined; birim: string | null | undefined; tutar: number; karsilik: SatirKarsiligi }>(kayitlar: readonly T[]): KategoriToplami[] {
  const gruplar = new Map<string, T[]>();
  for (const k of kayitlar) {
    const ad = (k.kategori ?? "").trim() || "Kategorisiz";
    const l = gruplar.get(ad) ?? [];
    l.push(k);
    gruplar.set(ad, l);
  }
  return [...gruplar.entries()].map(([kategori, l]) => {
    const birimler = new Map<string, number>();
    for (const k of l) {
      const pb = (k.birim || "TRY").toUpperCase();
      birimler.set(pb, (birimler.get(pb) ?? 0) + Math.round(Number(k.tutar) || 0));
    }
    const orijinal = [...birimler.entries()].map(([birim, tutar]) => ({ birim, tutar }))
      .sort((a, b) => (a.birim === "TRY" ? -1 : b.birim === "TRY" ? 1 : a.birim.localeCompare(b.birim)));
    return { kategori, orijinal, ...karsilikToplami(l.map((k) => k.karsilik)) };
  }).sort((a, b) => b.tl - a.tl || a.kategori.localeCompare(b.kategori, "tr"));
}

/** Kategori süzgecinin seçenekleri: kayıtlardaki kategoriler, Türkçe sırayla. */
export function kategoriSecenekleri(kategoriler: readonly (string | null | undefined)[]): string[] {
  return [...new Set(kategoriler.map((k) => (k ?? "").trim() || "Kategorisiz"))].sort((a, b) => a.localeCompare(b, "tr"));
}

/** Kaydın kategorisi süzgece uyuyor mu (boş süzgeç: hepsi). */
export const kategoriyeUyar = (kategori: string | null | undefined, suzgec: string | null | undefined) =>
  !suzgec || ((kategori ?? "").trim() || "Kategorisiz") === suzgec;

/** Ekranda kur notu: "Kur 16.12.2026", önceki yayında "Kur 12.12.2026 · o gün yayımlanmadı". */
export function kurNotu(k: SatirKarsiligi): string {
  if (!k.kurGunu) return "Kur bulunamadı";
  const gun = k.kurGunu.split("-").reverse().join(".");
  if (k.durum === "tahmini") return `Tahmini karşılık · kur ${gun}`;
  if (k.durum === "onceki") return `Kur ${gun} · gider günü yayımlanmadı`;
  return `Kur ${gun}`;
}
