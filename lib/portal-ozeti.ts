/*
  MÜŞTERİ PORTALI ÜST ŞERİDİ (13.12.2026) — saf kurallar.

  Dosya detayının en üstünde üç kutu: Şu an / Sıradaki adım / Sizden
  beklenen. "Sizden beklenen" müşteriden gerçekten bir şey bekleyen her
  durumu tek listede toplar: açık sorular (20261213191828), imzalanmamış
  sözleşme, onay bekleyen teklif ve ek protokol. Liste boşsa bunu açıkça
  söyler; boş kutu "bir şey mi kaçırdım?" sorusunu doğurur.
  15.12.2026 (tek sayfa portal): ekibin paylaştığı ArvoLab ara sürümüne
  müşteri henüz yorum yazmadıysa "1 paylaşım incelemenizi bekliyor" da
  burada; düğmesi ara sürüm çekmecesini açar.
  Birim testi: tests/unit/portal-ozeti.test.ts.
*/

export type BeklenenTuru = "soru" | "imza" | "teklif" | "ek_protokol" | "paylasim";
export type Beklenen = { tur: BeklenenTuru; baslik: string; ayrinti: string };

export function sizdenBeklenenler(g: {
  bekleyenSoru: number;
  belliDegilSoru: number;
  imzaBekliyor: boolean;
  teklifOnayBekliyor: boolean;
  ekProtokolBekliyor: boolean;
  /** İncelenmemiş (yorumsuz) ArvoLab ara sürümü; isteğe bağlı, eski çağıranlar için yok sayılır. */
  paylasimBekliyor?: boolean;
}): Beklenen[] {
  const liste: Beklenen[] = [];
  if (g.teklifOnayBekliyor) liste.push({ tur: "teklif", baslik: "Teklifinizi onaylayın", ayrinti: "Teklifi inceleyip kabul ettiğinizi bildirin." });
  if (g.imzaBekliyor) liste.push({ tur: "imza", baslik: "Sözleşmenizi imzalayın", ayrinti: "İmzaladığınızda çalışma planlanır ve başlar." });
  if (g.bekleyenSoru > 0) liste.push({ tur: "soru", baslik: g.bekleyenSoru === 1 ? "1 soru yanıtınızı bekliyor" : `${g.bekleyenSoru} soru yanıtınızı bekliyor`, ayrinti: "Cevaplarınız çalışmanın planlanmasına yardımcı olur." });
  if (g.belliDegilSoru > 0) liste.push({ tur: "soru", baslik: g.belliDegilSoru === 1 ? "1 soru netleşince" : `${g.belliDegilSoru} soru netleşince`, ayrinti: "“Henüz belli değil” dediğiniz soruları netleşince cevaplayabilirsiniz." });
  if (g.ekProtokolBekliyor) liste.push({ tur: "ek_protokol", baslik: "Ek protokolü onaylayın", ayrinti: "Güncellenen takvimi inceleyip onaylayın." });
  if (g.paylasimBekliyor) liste.push({ tur: "paylasim", baslik: "1 paylaşım incelemenizi bekliyor", ayrinti: "Ekibinizin paylaştığı ara sürümü okuyup yorum yazın." });
  return liste;
}

/** Şeritteki tek satırlık özet. */
export function beklenenOzeti(liste: Beklenen[]): string {
  if (!liste.length) return "Şu an sizden beklenen bir şey yok";
  /* "Netleşince" satırı tek başına aciliyet taşımaz; varsa öncekiler öne çıkar. */
  const acil = liste.filter((b) => !(b.tur === "soru" && b.baslik.includes("netleşince")));
  return (acil[0] ?? liste[0]).baslik + (acil.length > 1 ? ` · +${acil.length - 1}` : "");
}

/**
 * Sıradaki adım: kurumun kendi aşamaları açıksa güncelden sonraki aşama;
 * değilse genel beş aşamanın sıradakisi. İmza öncesi ve tamamlanmış
 * dosyada sabit cümle.
 */
export function siradakiAdim(g: {
  tamamlandi: boolean;
  iptal: boolean;
  imzaBekliyor: boolean;
  isVar: boolean;
  asamalar: { ad: string; durum: "done" | "current" | "upcoming" }[] | null;
  genelSiradaki: string | null;
}): string {
  if (g.iptal) return "—";
  if (g.tamamlandi) return "Dosyanız tamamlandı";
  if (g.imzaBekliyor) return "Sözleşme imzası";
  if (!g.isVar) return "İş planınız hazırlanıyor";
  if (g.asamalar?.length) {
    const i = g.asamalar.findIndex((a) => a.durum === "current");
    const sonraki = i >= 0 ? g.asamalar[i + 1] : g.asamalar.find((a) => a.durum === "upcoming");
    return sonraki ? sonraki.ad : "Teslim";
  }
  return g.genelSiradaki ?? "Teslim";
}

/*
  GENEL BAKIŞ KARTLARI (14.12.2026, onaylı portal tasarımı). Mockup'ta İş
  planı kartı yalnızca ÜÇ aşama satırı gösteriyor: en son biten, şu anki ve
  sıradaki. Bütün listeyi basmak 12 aşamalı bir kurumda kartı ödeme
  özetinin iki katı boya çıkarıyordu; tam liste İş Planı bölümünde.
*/
export type PlanSatiri = { ad: string; durum: "done" | "current" | "upcoming" };

export function planPenceresi(asamalar: PlanSatiri[]): PlanSatiri[] {
  if (asamalar.length <= 3) return asamalar;
  const i = asamalar.findIndex((a) => a.durum === "current");
  if (i >= 0) {
    const bas = Math.max(0, Math.min(i - 1, asamalar.length - 3));
    return asamalar.slice(bas, bas + 3);
  }
  // Şu anki yoksa: hiç başlamadıysa ilk üç, hepsi bittiyse son üç.
  const ilkBekleyen = asamalar.findIndex((a) => a.durum === "upcoming");
  if (ilkBekleyen < 0) return asamalar.slice(-3);
  const bas = Math.max(0, Math.min(ilkBekleyen - 1, asamalar.length - 3));
  return asamalar.slice(bas, bas + 3);
}

/** Kurum görev tanımlarını açtıysa görev, açmadıysa aşama sayılır; ikisi de yoksa null (sayaç gösterilmez). */
export function ilerlemeSayaci(a: { toplam?: number; tamamlanan?: number; gorevToplam?: number; gorevTamamlanan?: number } | null): { tamamlanan: number; toplam: number; birim: "görev" | "aşama" } | null {
  if (!a) return null;
  if (a.gorevToplam && a.gorevToplam > 0) return { tamamlanan: a.gorevTamamlanan ?? 0, toplam: a.gorevToplam, birim: "görev" };
  if (a.toplam && a.toplam > 0) return { tamamlanan: a.tamamlanan ?? 0, toplam: a.toplam, birim: "aşama" };
  return null;
}

/**
 * Sonraki ödeme: ödenmemiş ilk taksit (sıra numarasına göre). Tarihi yoksa
 * tetikleyicisi ("Teslimde" gibi) yazılır. Hepsi ödendiyse "tamam".
 */
export function sonrakiOdeme(odemeler: { sequence: number; due_date: string | null; trigger: string | null; status: string | null; amount: number }[]):
  { tur: "tarih"; gun: string; tutar: number } | { tur: "tetik"; metin: string; tutar: number } | { tur: "tamam" } | { tur: "yok" } {
  if (!odemeler.length) return { tur: "yok" };
  const acik = [...odemeler].sort((a, b) => a.sequence - b.sequence).find((o) => o.status !== "paid");
  if (!acik) return { tur: "tamam" };
  if (acik.due_date) return { tur: "tarih", gun: acik.due_date, tutar: acik.amount };
  return { tur: "tetik", metin: acik.trigger ?? "Tarih bildirilecek", tutar: acik.amount };
}

/** "Sizden beklenen" şeridinin düğmesi: en acil beklenenin eylemi. */
export function beklenenEylemi(liste: Beklenen[]): string | null {
  const acil = liste.filter((b) => !(b.tur === "soru" && b.baslik.includes("netleşince")));
  const ilk = acil[0] ?? liste[0];
  if (!ilk) return null;
  return BEKLENEN_EYLEMI[ilk.tur];
}

/** Her beklenenin düğme metni (tek sayfa portalda şeridin her satırı kendi düğmesini taşır). */
export const BEKLENEN_EYLEMI: Record<BeklenenTuru, string> = {
  soru: "Soruları yanıtla", imza: "Sözleşmeyi imzala", teklif: "Teklifi incele", ek_protokol: "Ek protokolü incele", paylasim: "İncele",
};

/** Şeritte gösterilecek satırlar: "netleşince" soruları acil olanların ardından. */
export function beklenenSatirlari(liste: Beklenen[]): Beklenen[] {
  const netlesince = (b: Beklenen) => b.tur === "soru" && b.baslik.includes("netleşince");
  return [...liste.filter((b) => !netlesince(b)), ...liste.filter(netlesince)];
}
