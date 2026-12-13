/*
  TEKLİF VE SÖZLEŞME ŞABLONU: SAF KURALLAR (13.12.2026, 20261213131748).

  Şablon, A4 belgenin SIRALI blok listesidir. Bloklar yerleşimi belirler;
  yasal metin (koşullar) ve imza kaydı mevcut belge bileşenlerinden gelir —
  şablon onları değiştirmez, yalnızca yerini belirler. Bu yüzden zorunlu
  maddeler (contract-clauses ZORUNLU_MADDELER, teklifte ödeme ve kabul
  bölümleri) ve imza akışı şablonlu belgede de aynıdır.

  Veritabanı ikizi public.belge_sablonu_sorunu: aynı blok türleri, aynı
  tekil/zorunlu listeleri. Biri değişirse öteki de değişmeli; birim testi
  (tests/unit/belge-sablonu.test.ts) bu listeleri migration metniyle
  karşılaştırıyor.
*/

export type SablonTuru = "proposal" | "contract";
export type BlokTuru = "logo" | "baslik" | "metin" | "taraflar" | "ozet" | "kalemler" | "odeme_plani" | "kosullar" | "imza";
export type Hizalama = "sol" | "orta" | "sag";

export type SablonBlogu = {
  id: string;
  tur: BlokTuru;
  /** Başlık ve metin bloklarında; {yer_tutucu} içerebilir. */
  metin?: string;
  /** Logo ve başlıkta yerleşim. */
  hizalama?: Hizalama;
};

export const BLOK_SINIRI = 30;
export const BLOK_METIN_SINIRI = 4000;
export const SABLON_AD_SINIRI = 80;

export const BLOK_TURLERI: { tur: BlokTuru; ad: string; aciklama: string; tekil: boolean; metinli: boolean; hizalamali: boolean }[] = [
  { tur: "logo", ad: "Logo", aciklama: "Kurumsal kimlikteki logo (yoksa kurum adı)", tekil: false, metinli: false, hizalamali: true },
  { tur: "baslik", ad: "Başlık", aciklama: "Büyük başlık satırı", tekil: false, metinli: true, hizalamali: true },
  { tur: "metin", ad: "Metin", aciklama: "Paragraf ve madde işaretli liste", tekil: false, metinli: true, hizalamali: false },
  { tur: "taraflar", ad: "Taraflar", aciklama: "Kurum ve müşteri kartları", tekil: true, metinli: false, hizalamali: false },
  { tur: "ozet", ad: "Özet kutuları", aciklama: "Tutar, tarih ve ödeme modeli", tekil: true, metinli: false, hizalamali: false },
  { tur: "kalemler", ad: "Hizmet kalemleri", aciklama: "Kapsam ve fiyat tablosu, vergi toplamı", tekil: true, metinli: false, hizalamali: false },
  { tur: "odeme_plani", ad: "Ödeme planı", aciklama: "Taksit tablosu", tekil: true, metinli: false, hizalamali: false },
  { tur: "kosullar", ad: "Koşullar", aciklama: "Belge metinlerindeki maddeler (zorunlu maddeler dahil)", tekil: true, metinli: false, hizalamali: false },
  { tur: "imza", ad: "İmza", aciklama: "İmza ve elektronik onay kaydı (teklifte karar)", tekil: true, metinli: false, hizalamali: false },
];

export const ZORUNLU_BLOKLAR: Record<SablonTuru, readonly BlokTuru[]> = {
  proposal: ["kalemler", "kosullar", "imza"],
  contract: ["kosullar", "imza"],
};

export const blokTanimi = (tur: string) => BLOK_TURLERI.find((b) => b.tur === tur) ?? null;
export const blokAdi = (tur: string) => blokTanimi(tur)?.ad ?? tur;
export const sablonTuruAdi = (tur: SablonTuru) => (tur === "proposal" ? "Teklif" : "Sözleşme");

/** Kaynak kayıttan dolan alanlar. Ad lib/belge-metni ile aynı söz diziminde: {ad}. */
export const SABLON_YER_TUTUCULARI: { ad: string; aciklama: string; turler: readonly SablonTuru[] }[] = [
  { ad: "kurum_adi", aciklama: "Kurumun unvanı", turler: ["proposal", "contract"] },
  { ad: "musteri_adi", aciklama: "Müşteri adı", turler: ["proposal", "contract"] },
  { ad: "belge_no", aciklama: "Teklif / sözleşme numarası", turler: ["proposal", "contract"] },
  { ad: "belge_basligi", aciklama: "Belgenin konusu (hizmet başlığı)", turler: ["proposal", "contract"] },
  { ad: "tarih", aciklama: "Düzenleme tarihi", turler: ["proposal", "contract"] },
  { ad: "tutar", aciklama: "Vergiler dahil toplam tutar", turler: ["proposal", "contract"] },
  { ad: "tutar_yazi", aciklama: "Toplam tutarın yazıyla", turler: ["proposal", "contract"] },
  { ad: "gecerlilik_tarihi", aciklama: "Teklifin geçerlilik tarihi", turler: ["proposal"] },
  { ad: "teslim_tarihi", aciklama: "Tahmini / sözleşmedeki teslim tarihi", turler: ["proposal", "contract"] },
];
export const yerTutuculari = (tur: SablonTuru) => SABLON_YER_TUTUCULARI.filter((y) => y.turler.includes(tur)).map((y) => y.ad);

const YER_TUTUCU = /\{([a-z_]+)\}/g;

/** Bloklarda geçen ama bu türde tanımlı olmayan yer tutucular. */
export function bilinmeyenYerTutucular(tur: SablonTuru, bloklar: readonly SablonBlogu[]): string[] {
  const izinli = new Set(yerTutuculari(tur));
  const bulunan = new Set<string>();
  for (const b of bloklar) for (const [, ad] of (b.metin ?? "").matchAll(YER_TUTUCU)) if (!izinli.has(ad)) bulunan.add(`{${ad}}`);
  return [...bulunan];
}

/** {ad} yer tutucularını doldurur; bilinmeyen olduğu gibi kalır (yazım hatası görünsün). */
export function sablonMetniDoldur(metin: string, degerler: Record<string, string>): string {
  return metin.replace(YER_TUTUCU, (tamami, ad: string) => (Object.prototype.hasOwnProperty.call(degerler, ad) ? degerler[ad] : tamami));
}

const HIZALAMALAR: readonly Hizalama[] = ["sol", "orta", "sag"];

/**
 * Veritabanından ya da formdan gelen değeri bloklara çevirir; biçimi bozuk
 * öğe ATILMAZ, null döner — çizerken sessizce eksik belge göstermektense
 * eski düzene düşmek doğru (çağıran karar verir).
 */
export function sablonCoz(deger: unknown): SablonBlogu[] | null {
  if (!Array.isArray(deger)) return null;
  const sonuc: SablonBlogu[] = [];
  for (const oge of deger) {
    if (!oge || typeof oge !== "object") return null;
    const { id, tur, metin, hizalama } = oge as Record<string, unknown>;
    if (typeof id !== "string" || !id || typeof tur !== "string" || !blokTanimi(tur)) return null;
    const blok: SablonBlogu = { id, tur: tur as BlokTuru };
    if (typeof metin === "string") blok.metin = metin;
    if (typeof hizalama === "string" && (HIZALAMALAR as readonly string[]).includes(hizalama)) blok.hizalama = hizalama as Hizalama;
    sonuc.push(blok);
  }
  return sonuc;
}

/**
 * public.belge_sablonu_sorunu'nun ikizi + yer tutucu denetimi. Taslakta
 * yalnızca yapı; yayında zorunlu bloklar ve boş metin de. İlk sorunu döner.
 */
export function bloklariDenetle(tur: SablonTuru, bloklar: readonly SablonBlogu[], yayin = false): string | null {
  if (bloklar.length > BLOK_SINIRI) return `Bir şablonda en çok ${BLOK_SINIRI} blok olabilir.`;
  const gorulen = new Set<BlokTuru>();
  for (const b of bloklar) {
    const tanim = blokTanimi(b.tur);
    if (!tanim) return `Bilinmeyen blok türü: ${b.tur}.`;
    if ((b.metin ?? "").length > BLOK_METIN_SINIRI) return `Bir bloğun metni en çok ${BLOK_METIN_SINIRI} karakter olabilir.`;
    if (tanim.tekil && gorulen.has(b.tur)) return `${tanim.ad} bloğu şablonda bir kez yer alabilir.`;
    gorulen.add(b.tur);
  }
  const bilinmeyen = bilinmeyenYerTutucular(tur, bloklar);
  if (bilinmeyen.length) return `Tanınmayan yer tutucu: ${bilinmeyen.join(", ")}.`;
  if (yayin) {
    for (const z of ZORUNLU_BLOKLAR[tur]) if (!gorulen.has(z)) return `Zorunlu blok eksik: ${blokAdi(z)}.`;
    const bos = bloklar.find((b) => (b.tur === "baslik" || b.tur === "metin") && !(b.metin ?? "").trim());
    if (bos) return `${blokAdi(bos.tur)} bloğunun metni boş; yazın ya da bloğu kaldırın.`;
  }
  return null;
}

/** Yeni şablonun başlangıç düzeni: bugünkü belgenin yerleşimi, yayımlanabilir hâlde. */
export function varsayilanBloklar(tur: SablonTuru): SablonBlogu[] {
  if (tur === "proposal") return [
    { id: "logo", tur: "logo", hizalama: "sol" },
    { id: "baslik", tur: "baslik", metin: "{belge_basligi}", hizalama: "sol" },
    { id: "giris", tur: "metin", metin: "Sayın {musteri_adi}, talebiniz doğrultusunda hazırlanan {belge_no} numaralı teklifimiz aşağıda bilgilerinize sunulmuştur." },
    { id: "taraflar", tur: "taraflar" },
    { id: "ozet", tur: "ozet" },
    { id: "kalemler", tur: "kalemler" },
    { id: "kosullar", tur: "kosullar" },
    { id: "imza", tur: "imza" },
  ];
  return [
    { id: "logo", tur: "logo", hizalama: "sol" },
    { id: "baslik", tur: "baslik", metin: "{belge_basligi}", hizalama: "sol" },
    { id: "giris", tur: "metin", metin: "{musteri_adi} ile {kurum_adi} arasında, aşağıdaki hüküm ve koşullarla elektronik ortamda düzenlenmiştir." },
    { id: "ozet", tur: "ozet" },
    { id: "kosullar", tur: "kosullar" },
    { id: "imza", tur: "imza" },
  ];
}

/* ---- Düzenleyici işlemleri (istemci bileşeni kullanır; saf) ---- */

export function yeniBlokKimligi(var_olanlar: readonly SablonBlogu[], rastgele: () => number = Math.random): string {
  const kimlikler = new Set(var_olanlar.map((b) => b.id));
  for (;;) {
    const aday = `b${Math.floor(rastgele() * 36 ** 6).toString(36).padStart(6, "0")}`;
    if (!kimlikler.has(aday)) return aday;
  }
}

/** Tekil blok zaten varsa ekleme yapılmaz (aynı dizi döner). */
export function blokEkle(bloklar: readonly SablonBlogu[], tur: BlokTuru, rastgele?: () => number): SablonBlogu[] {
  const tanim = blokTanimi(tur);
  if (!tanim || (tanim.tekil && bloklar.some((b) => b.tur === tur))) return [...bloklar];
  const blok: SablonBlogu = { id: yeniBlokKimligi(bloklar, rastgele), tur };
  if (tanim.metinli) blok.metin = tur === "baslik" ? "{belge_basligi}" : "";
  if (tanim.hizalamali) blok.hizalama = "sol";
  return [...bloklar, blok];
}

export function blokTasi(bloklar: readonly SablonBlogu[], id: string, yon: "yukari" | "asagi"): SablonBlogu[] {
  const i = bloklar.findIndex((b) => b.id === id);
  const j = yon === "yukari" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= bloklar.length) return [...bloklar];
  const kopya = [...bloklar];
  [kopya[i], kopya[j]] = [kopya[j], kopya[i]];
  return kopya;
}

export const blokSil = (bloklar: readonly SablonBlogu[], id: string) => bloklar.filter((b) => b.id !== id);

export function blokGuncelle(bloklar: readonly SablonBlogu[], id: string, degisim: Partial<Pick<SablonBlogu, "metin" | "hizalama">>): SablonBlogu[] {
  return bloklar.map((b) => (b.id === id ? { ...b, ...degisim } : b));
}
