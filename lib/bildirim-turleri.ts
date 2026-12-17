/*
  ANLIK BİLDİRİM TÜRLERİ (17.12.2026, Ayarlar → Tercihler → Bildirimler).

  Kişi hangi tür bildirimin telefonuna/masaüstüne GİTMEYECEĞİNİ seçer.
  Türler bildirim sayfasının başlıkları (app/panel/notifications/filters.ts,
  tek kaynak) + ekip mesajları; "Diğer" seçilemez (bilinmeyen yeni bir
  kategori sessizce kapanmasın). Posta başlığı bu listede DEĞİL: gelen
  postanın anlık bildirimi zaten ayrı bir isteğe bağlı kanal
  (push_tercihleri.posta, varsayılan kapalı), Tercihler onu kanal olarak
  gösterir.

  Saklama: push_tercihleri.kapali_kategoriler — türün kategorileri AÇILMIŞ
  olarak. Gönderen uç (app/api/push/gonder) yalnızca "bu kategori listede
  mi" diye bakar; tür ↔ kategori eşlemesi SQL'e ya da gönderene
  kopyalanmaz. Panel içi bildirim (zil, Bildirimler sayfası) hiçbir türde
  kapanmaz: kayıt kurumun kaydı.

  Saf modül; testi tests/unit/bildirim-turleri.test.ts.
*/
import { notificationFilters } from "@/app/panel/notifications/filters";
import type { Metin } from "./konsol-giris/dil";

/** Ekip mesajları notifications tablosundan değil internal_messages'tan gelir; kategorisi yok, bu ad onun yerine. */
export const EKIP_MESAJI_KATEGORISI = "ekip_mesaji";

const EN: Record<string, string> = {
  sales: "Requests", operations: "Operations", musteri: "Customer", yorumlar: "Comments",
  duyurular: "Announcements", odemeler: "Payments", destek: "Support",
};

export type BildirimTuru = { key: string; ad: Metin; kategoriler: readonly string[] };

export const BILDIRIM_TURLERI: readonly BildirimTuru[] = [
  ...notificationFilters
    .filter((f) => f.key !== "diger" && f.key !== "posta")
    .map((f) => ({ key: f.key, ad: { tr: f.label, en: EN[f.key] ?? f.label }, kategoriler: [...f.categories] as readonly string[] })),
  { key: "mesajlar", ad: { tr: "Ekip mesajları", en: "Team messages" }, kategoriler: [EKIP_MESAJI_KATEGORISI] },
];

/** Kapalı tür anahtarları → saklanacak kategori listesi (bilinmeyen anahtar yok sayılır). */
export function kapaliKategoriler(kapaliTurler: readonly string[]): string[] {
  const set = new Set(kapaliTurler);
  return BILDIRIM_TURLERI.filter((t) => set.has(t.key)).flatMap((t) => [...t.kategoriler]).sort();
}

/** Saklanan kategoriler → kapalı tür anahtarları. Bir türün kategorilerinden biri listedeyse tür kapalı sayılır. */
export function kapaliTurler(kategoriler: readonly string[] | null | undefined): string[] {
  const set = new Set(kategoriler ?? []);
  return BILDIRIM_TURLERI.filter((t) => t.kategoriler.some((k) => set.has(k))).map((t) => t.key);
}
