/*
  KİŞİSEL TERCİHLER · hesap düzeyinde (17.12.2026, Ayarlar → Tercihler).

  public.hesap_tercihleri: kişi başına TEK satır, kurumdan bağımsız —
  aynı kişi iki kurumda aynı dili ve temayı görür, yeni oturumda ve
  başka cihazda da. Panelim'in kurum başına tercihleri (menü, başlangıç,
  vurgu, ana ekran kartları) panel_kullanici_tercihleri'nde kalıyor.

  Eskiden tema Panelim'de (kurum + kişi) ve tablo yoğunluğu üç değerliydi
  (Rahat / Standart / Sıkı). Tablo görünümü artık iki değer: Rahat
  (panelin olağan ölçüleri, eski "Standart") ve Kompakt (eski "Sıkı").
  Kayıt yoksa eski Panelim değeri okunur (tasimaliCoz), böylece seçimini
  önceden yapmış kişi bir şey kaybetmez.

  Saf modül; birim testi tests/unit/hesap-tercihleri.test.ts.
*/
import { TEMA_TERCIHLERI, type TemaTercihi } from "./konsol-giris/tema";
import { dilMi, type Dil } from "./konsol-giris/dil";

export const TABLO_GORUNUMLERI = [
  { kod: "rahat", ad: { tr: "Rahat", en: "Comfortable" }, aciklama: { tr: "Satırlar arasında olağan boşluk.", en: "Regular spacing between rows." } },
  { kod: "kompakt", ad: { tr: "Kompakt", en: "Compact" }, aciklama: { tr: "Daha sık satırlar; aynı ekranda daha çok kayıt.", en: "Denser rows; more records on one screen." } },
] as const;
export type TabloGorunumu = (typeof TABLO_GORUNUMLERI)[number]["kod"];

export type HesapTercihleri = {
  /** Kayıtlı değilse undefined: cihazın kendi seçimi (localStorage) korunur. */
  tema?: TemaTercihi;
  dil: Dil;
  tablo: TabloGorunumu;
};

export const VARSAYILAN_HESAP_TERCIHLERI: HesapTercihleri = { dil: "tr", tablo: "rahat" };

const temaMi = (x: unknown): x is TemaTercihi => (TEMA_TERCIHLERI as readonly unknown[]).includes(x);
const tabloMu = (x: unknown): x is TabloGorunumu => x === "rahat" || x === "kompakt";

/**
 * Satır (hesap_tercihleri) + eski Panelim değerleri → geçerli tercih.
 * Satırda olmayan alan eskisinden, o da yoksa varsayılandan.
 */
export function tasimaliCoz(satir: unknown, eski?: { tema?: unknown; yogunluk?: unknown } | null): HesapTercihleri {
  const n = (satir && typeof satir === "object" ? satir : {}) as Record<string, unknown>;
  const tema = temaMi(n.tema) ? n.tema : temaMi(eski?.tema) ? eski.tema : undefined;
  const dil = dilMi(n.dil) ? n.dil : VARSAYILAN_HESAP_TERCIHLERI.dil;
  const tablo = tabloMu(n.tablo) ? n.tablo : eski?.yogunluk === "siki" ? "kompakt" : VARSAYILAN_HESAP_TERCIHLERI.tablo;
  return { ...(tema ? { tema } : {}), dil, tablo };
}

/** Formdan gelen değişiklik → doğrulanmış satır alanları (bilinmeyen değer yazılmaz). */
export function tercihDegisikligi(ham: { tema?: unknown; dil?: unknown; tablo?: unknown }): Partial<{ tema: TemaTercihi; dil: Dil; tablo: TabloGorunumu }> {
  const d: Partial<{ tema: TemaTercihi; dil: Dil; tablo: TabloGorunumu }> = {};
  if (temaMi(ham.tema)) d.tema = ham.tema;
  if (dilMi(ham.dil)) d.dil = ham.dil;
  if (tabloMu(ham.tablo)) d.tablo = ham.tablo;
  return d;
}
