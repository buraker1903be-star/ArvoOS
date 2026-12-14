/*
  ArvoLab ara sürümünün (TipTap belgesi) takip portalında gösterimi ve
  müşterinin seçtiği alıntının denetimi (14.12.2026).

  Belge ArvoLab'dan JSON olarak geliyor; HTML'e ÇEVRİLMİYOR. Ekran bu
  modülün çıkardığı sade ağacı React düğümleriyle çiziyor: metin her zaman
  metin olarak basılır, bağlantı/görsel/gömülü içerik taşınmaz. Uzmanın
  belgesine yapıştırılmış bir "<script>" müşterinin tarayıcısında hiçbir
  koşulda çalışmamalı; dangerouslySetInnerHTML'li bir çizici bunu tek bir
  kaçış hatasına bağlardı.

  Düz metin kuralı ArvoLab'daki public.arvoos_belge_duz_metni ile AYNI:
  metin düğümleri arasına boşluk konmaz (kalın yazılmış bir hece ayrı
  düğümdür), blok düğümlerinin ardına boşluk gelir. Müşterinin seçtiği
  alıntı veritabanında bu metnin içinde aranıyor; burada önden aynı
  denetim yapılıyor ki müşteri "bulunamadı" hatasını sunucuya gitmeden,
  yazdığı yorum kaybolmadan görsün. Kesin karar veritabanında.
*/

export type BelgeMetni = { metin: string; kalin?: boolean; italik?: boolean; alti?: boolean } | { kesme: true };
export type BelgeBlogu = {
  tur: "paragraf" | "baslik" | "liste" | "sirali" | "madde" | "alinti" | "tablo" | "satir" | "hucre" | "blok";
  seviye?: number;
  /** Tablo başlık hücresi (TipTap tableHeader). Teslim paketinin erişilebilir HTML'i ve Word tablosu başlık satırını buradan bilir. */
  basHucre?: boolean;
  cocuklar: (BelgeBlogu | BelgeMetni)[];
};

const BLOK_TURU: Record<string, BelgeBlogu["tur"]> = {
  paragraph: "paragraf",
  heading: "baslik",
  bulletList: "liste",
  orderedList: "sirali",
  listItem: "madde",
  blockquote: "alinti",
  table: "tablo",
  tableRow: "satir",
  tableCell: "hucre",
  tableHeader: "hucre",
};

/** Derinlik ve düğüm sınırı: bozuk ya da kötü niyetli bir belge sayfayı kilitlemesin. */
const EN_DERIN = 24;
const EN_COK_DUGUM = 20000;

type Dugum = { type?: unknown; text?: unknown; content?: unknown; marks?: unknown; attrs?: unknown };
const dugumMu = (x: unknown): x is Dugum => typeof x === "object" && x !== null && !Array.isArray(x);

export function belgeyiCoz(belge: unknown): BelgeBlogu[] {
  let sayac = 0;
  const coz = (d: unknown, derinlik: number): BelgeBlogu | BelgeMetni | null => {
    if (!dugumMu(d) || derinlik > EN_DERIN || ++sayac > EN_COK_DUGUM) return null;
    if (d.type === "text") {
      const metin = typeof d.text === "string" ? d.text : "";
      if (!metin) return null;
      const isaretler = Array.isArray(d.marks) ? d.marks.filter(dugumMu).map((m) => m.type) : [];
      return {
        metin,
        ...(isaretler.includes("bold") ? { kalin: true } : {}),
        ...(isaretler.includes("italic") ? { italik: true } : {}),
        ...(isaretler.includes("underline") ? { alti: true } : {}),
      };
    }
    if (d.type === "hardBreak") return { kesme: true };
    const tur = BLOK_TURU[typeof d.type === "string" ? d.type : ""] ?? "blok";
    const cocuklar = Array.isArray(d.content)
      ? d.content.map((c) => coz(c, derinlik + 1)).filter((c): c is BelgeBlogu | BelgeMetni => c !== null)
      : [];
    const seviyeHam = dugumMu(d.attrs) ? Number((d.attrs as { level?: unknown }).level) : NaN;
    return { tur, ...(tur === "baslik" ? { seviye: Math.min(6, Math.max(1, Number.isFinite(seviyeHam) ? seviyeHam : 2)) } : {}), ...(d.type === "tableHeader" ? { basHucre: true } : {}), cocuklar };
  };
  const kok = coz(belge, 0);
  if (!kok || !("cocuklar" in kok)) return [];
  return kok.cocuklar.filter((c): c is BelgeBlogu => "cocuklar" in c);
}

/** ArvoLab'daki public.arvoos_belge_duz_metni'nin birebir karşılığı. */
export function belgeDuzMetni(belge: unknown): string {
  const yuru = (d: unknown, derinlik: number): string => {
    if (!dugumMu(d) || derinlik > EN_DERIN) return "";
    if (d.type === "text") return typeof d.text === "string" ? d.text : "";
    if (d.type === "hardBreak") return " ";
    const ic = Array.isArray(d.content) ? d.content.map((c) => yuru(c, derinlik + 1)).join("") : "";
    return ic + " ";
  };
  return yuru(belge, 0);
}

/** public.arvoos_metin_kalibi: küçük harf, boşluk dizileri tek boşluk. */
export const metinKalibi = (metin: string) => metin.toLowerCase().replace(/\s+/g, " ").trim();

/** Seçimin gönderilecek hâli: boşluklar tekleşir; 500 karakter sınırı veritabanıyla aynı. */
export const alintiyiTemizle = (secim: string) => secim.replace(/\s+/g, " ").trim();
export const ALINTI_EN_COK = 500;
export const YORUM_EN_COK = 2000;

export function alintiSorunu(belge: unknown, alinti: string): string | null {
  const temiz = alintiyiTemizle(alinti);
  if (!temiz) return "Yorum yazmak için metinden bir bölüm seçin.";
  if (temiz.length > ALINTI_EN_COK) return `Seçim en çok ${ALINTI_EN_COK} karakter olabilir; daha kısa bir bölüm seçin.`;
  if (!metinKalibi(belgeDuzMetni(belge)).includes(metinKalibi(temiz))) return "Seçilen metin paylaşılan sürümde bulunamadı.";
  return null;
}
