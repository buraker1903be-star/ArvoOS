/*
  TABLO SÜTUN TERCİHLERİ (02.12.2026). Saf modül; testi
  tests/unit/tablo-tercihleri.test.ts. Saklama: panel_tablo_tercihleri
  (migration 20261202144931), çalışan + kurum + tablo başına bir satır.

  İki kural burada sabit:
   1. Kullanıcı yalnızca GÖRMEYE YETKİLİ OLDUĞU sütunları seçebilir.
      Katalog sayfada kullanıcıya göre kuruluyor (yetki isteyen sütun
      yetkisizde katalogda hiç yok); kayıtlı tercih okunurken bu katalogla
      KESİŞTİRİLİYOR. Tercih satırına yazılmış bir anahtar bir sütunu
      açamaz, yalnızca görüneni gizleyebilir.
   2. Kimliği taşıyan sütunlar (kayıt no, müşteri) gizlenemez: satırın
      hangi kayda ait olduğunu söyleyen şeyi kaldırmak listeyi okunmaz
      yapar ve satır tıklaması kayıt no hücresindeki bağlantıya dayanıyor
      (satir-tiklama.tsx).
*/

export type TabloAnahtari = "crm_talepler" | "crm_teklifler" | "crm_sozlesmeler";
export const TABLOLAR: readonly TabloAnahtari[] = ["crm_talepler", "crm_teklifler", "crm_sozlesmeler"];

export type Sutun = {
  anahtar: string;
  ad: string;
  /** Gizlenemez (kayıt no, müşteri). */
  sabit?: boolean;
  /** Bu sütunu görmek için gereken yetenek (yoksa katalogda yer almaz).
   *  Böyle bir sütun eklenirse sayfa HÜCRESİNİ de aynı koşulla çizmeli:
   *  görünüm kuralı sütunu katalogdaki sırasıyla (nth-child) buluyor. */
  yetki?: string;
};

export type Tercih = { gizli: string[]; genislik: Record<string, number> };
export const BOS_TERCIH: Tercih = { gizli: [], genislik: {} };

export const EN_DAR = 72;
export const EN_GENIS = 560;

/** Tablonun bütün sütunları (sunucu işlemi yazarken buna göre ayıklar). */
export const TABLO_SUTUNLARI: Record<TabloAnahtari, Sutun[]> = {
  crm_talepler: [
    { anahtar: "no", ad: "No", sabit: true },
    { anahtar: "konu", ad: "Talep konusu" },
    { anahtar: "musteri", ad: "Müşteri", sabit: true },
    { anahtar: "hizmet", ad: "Hizmet türü" },
    { anahtar: "temsilci", ad: "Temsilci" },
    { anahtar: "durum", ad: "Durum" },
    { anahtar: "teslim", ad: "Teslim" },
    { anahtar: "takip", ad: "Sonraki takip" },
  ],
  crm_teklifler: [
    { anahtar: "no", ad: "No", sabit: true },
    { anahtar: "musteri", ad: "Müşteri", sabit: true },
    { anahtar: "hizmet", ad: "Hizmet türü" },
    { anahtar: "temsilci", ad: "Temsilci" },
    { anahtar: "tutar", ad: "Tutar" },
    { anahtar: "durum", ad: "Durum" },
    { anahtar: "gecerlilik", ad: "Geçerlilik" },
    { anahtar: "takip", ad: "Sonraki takip" },
  ],
  crm_sozlesmeler: [
    { anahtar: "no", ad: "No", sabit: true },
    { anahtar: "musteri", ad: "Müşteri", sabit: true },
    { anahtar: "hizmet", ad: "Hizmet türü" },
    { anahtar: "temsilci", ad: "Temsilci" },
    { anahtar: "tutar", ad: "Tutar" },
    { anahtar: "durum", ad: "Durum" },
    { anahtar: "teslim", ad: "Teslim" },
    { anahtar: "takip", ad: "Sonraki takip" },
  ],
};

export const tabloMu = (deger: unknown): deger is TabloAnahtari => typeof deger === "string" && (TABLOLAR as readonly string[]).includes(deger);

/**
 * Kullanıcının bu sayfada görebildiği sütunlar: sayfanın çizdiği
 * anahtarlar (ör. konu sütunu yalnızca müşteri panelinde) ∩ yetki.
 */
export function kullaniciKatalogu(tablo: TabloAnahtari, cizilen: readonly string[], izin: (anahtar: string) => boolean): Sutun[] {
  const cizilenler = new Set(cizilen);
  return TABLO_SUTUNLARI[tablo].filter((s) => cizilenler.has(s.anahtar) && (!s.yetki || izin(s.yetki)));
}

const genislikSiniri = (n: unknown): number | null => {
  const sayi = typeof n === "number" ? n : Number(n);
  if (!Number.isFinite(sayi)) return null;
  return Math.min(EN_GENIS, Math.max(EN_DAR, Math.round(sayi)));
};

/**
 * Ham tercihi (veritabanından ya da istemciden) katalogla kesiştirir:
 * katalogda olmayan ya da sabit sütun gizlenemez, genişlik sınırlar
 * içine çekilir, bilinmeyen anahtarlar düşer. HER sütunu gizleyen bir
 * tercih de kabul edilmez — sabit sütunlar zaten kalıyor.
 */
export function tercihTemizle(ham: unknown, katalog: readonly Sutun[]): Tercih {
  const nesne = (ham && typeof ham === "object" ? ham : {}) as { gizli?: unknown; genislik?: unknown };
  const gizlenebilir = new Set(katalog.filter((s) => !s.sabit).map((s) => s.anahtar));
  const bilinen = new Set(katalog.map((s) => s.anahtar));
  const gizli = Array.isArray(nesne.gizli)
    ? [...new Set(nesne.gizli.filter((x): x is string => typeof x === "string" && gizlenebilir.has(x)))]
    : [];
  const genislik: Record<string, number> = {};
  if (nesne.genislik && typeof nesne.genislik === "object" && !Array.isArray(nesne.genislik)) {
    for (const [anahtar, deger] of Object.entries(nesne.genislik as Record<string, unknown>)) {
      const g = genislikSiniri(deger);
      if (bilinen.has(anahtar) && g !== null) genislik[anahtar] = g;
    }
  }
  return { gizli, genislik };
}

export const tercihBosMu = (t: Tercih) => !t.gizli.length && !Object.keys(t.genislik).length;
