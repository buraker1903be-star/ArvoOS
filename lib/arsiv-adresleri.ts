/*
  ARŞİV ADRESLERİ — TEK YERDE VE SAF (17.12.2026).

  "Dokümanlar" (Belge Merkezi, /panel/documents?tab=…) ana navigasyonda
  "Arşiv" adıyla iki alt menüye ayrıldı: Teklifler ve Sözleşmeler. Liste
  ve belgenin yaşam döngüsü, önizleme, PDF ve erişim geçmişi artık
  /panel/arsiv/<tür>/… altında. Adreslerdeki tür Türkçe ve çoğul
  (teklifler / sozlesmeler); veritabanındaki belge türü ise değişmedi
  (proposal / contract: log_document_access, document_access_logs ve
  belge şablonları onu kullanıyor). Eşleme burada, iki yönde.

  Eski adresler kayıtlı bağlantılarda, yer imlerinde ve müşteriye giden
  eski bildirimlerde duruyor: ara katman (lib/panel-eski-adresler.ts)
  onları render'dan önce 307 ile buraya çeviriyor. Sorgu değerleri
  (durum, arama, sayfa, erişim türü) korunur; "tab" türün kendisi olduğu
  için yola girer.

  Saf modül: birim testi tests/unit/arsiv-adresleri.test.ts.
*/

export type BelgeTuru = "proposal" | "contract";
export type ArsivTuru = "teklifler" | "sozlesmeler";
export type ArsivAltSayfa = "preview" | "pdf" | "access-logs";

const TURDEN: Record<ArsivTuru, BelgeTuru> = { teklifler: "proposal", sozlesmeler: "contract" };
const TURE: Record<BelgeTuru, ArsivTuru> = { proposal: "teklifler", contract: "sozlesmeler" };
const ALT_SAYFALAR: readonly ArsivAltSayfa[] = ["preview", "pdf", "access-logs"];

export const ARSIV_KOKU = "/panel/arsiv";

/** Adres parçası → veritabanı belge türü; tanınmıyorsa null (sayfa notFound verir). */
export function belgeTuru(tur: string | null | undefined): BelgeTuru | null {
  return tur && Object.hasOwn(TURDEN, tur) ? TURDEN[tur as ArsivTuru] : null;
}

/** Veritabanı belge türü → adres parçası. */
export function arsivTuru(tur: BelgeTuru): ArsivTuru {
  return TURE[tur];
}

/** Arşiv listesi (Teklifler ya da Sözleşmeler). */
export function arsivListeAdresi(tur: BelgeTuru): string {
  return `${ARSIV_KOKU}/${TURE[tur]}`;
}

/** Belgenin yaşam döngüsü ya da alt sayfası. */
export function arsivBelgeAdresi(tur: BelgeTuru, id: string, alt?: ArsivAltSayfa): string {
  return `${ARSIV_KOKU}/${TURE[tur]}/${encodeURIComponent(id)}${alt ? `/${alt}` : ""}`;
}

/**
 * Eski Dokümanlar adresinin Arşiv karşılığı; eşleşme yoksa null.
 * /panel/documents[?tab=sozlesmeler&…] → liste;
 * /panel/documents/<proposal|contract>/<id>[/preview|/pdf|/access-logs] → belge.
 * Tanınmayan tür ya da alt sayfa listeye iner: kırık bir eski bağlantı
 * 404 yerine arşivin kendisini açsın.
 */
export function eskiBelgeAdresi(girdi: { pathname: string; search?: string }): string | null {
  const yol = girdi.pathname.replace(/\/+$/, "") || "/";
  if (yol !== "/panel/documents" && !yol.startsWith("/panel/documents/")) return null;
  const p = new URLSearchParams(girdi.search ?? "");
  const parcalar = yol.split("/").slice(3); // ["", "panel", "documents", …]

  if (parcalar.length === 0) {
    const tur: BelgeTuru = p.get("tab") === "sozlesmeler" ? "contract" : "proposal";
    p.delete("tab");
    const q = p.toString();
    return `${arsivListeAdresi(tur)}${q ? `?${q}` : ""}`;
  }

  const [ham, idHam, altHam, ...fazla] = parcalar;
  const tur: BelgeTuru | null = ham === "proposal" || ham === "contract" ? ham : null;
  if (!tur || !idHam || fazla.length) return tur ? arsivListeAdresi(tur) : arsivListeAdresi("proposal");
  /* Bozuk yüzde kodlaması ara katmanı düşürmesin: çözülemezse ham değer gider. */
  let id = idHam;
  try { id = decodeURIComponent(idHam); } catch { /* ham değer kalır */ }
  if (altHam && !ALT_SAYFALAR.includes(altHam as ArsivAltSayfa)) return arsivListeAdresi(tur);
  const q = p.toString();
  return `${arsivBelgeAdresi(tur, id, altHam as ArsivAltSayfa | undefined)}${q ? `?${q}` : ""}`;
}
