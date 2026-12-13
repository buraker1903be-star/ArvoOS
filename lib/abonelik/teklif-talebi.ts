/*
  TEKLİF TALEBİ (13.12.2026, Abonelik ve Faturalama → "Teklif al").
  Kurum ek özellik ya da özel uyarlama için teklif istiyor. Talep YENİ BİR
  TABLOYA değil, mevcut destek kuyruğuna (support_tickets, kategori
  "feature") yazılıyor: kurucunun Destek ekranı zaten bu kuyruğu kurum
  adıyla gösteriyor, yanıt ve durum akışı orada. İkinci bir iç iş akışı
  kurmak hem migration hem iki ayrı kuyruk demekti.

  Teklif talebini sıradan destek kaydından ayıran KONU ÖNEKİ: kategori
  CHECK kısıtı (general/technical/billing/feature) yeni bir değer kabul
  etmiyor, "feature" da müşterinin kendi açtığı özellik talepleri için
  kullanılıyor. Öneki tek yerden üretip tek yerden tanıyoruz.

  Durum eşlemesi destek kaydının mevcut durumlarından:
    open → Talep alındı · in_progress → İnceleniyor ·
    waiting_customer / resolved → Teklif hazır · closed → Kapandı.
  "Teklif hazır" = kurucu teklifi yazışmaya ekledi ve müşterinin yanıtını
  bekliyor (waiting_customer) ya da işi kapattı (resolved).

  Gönderim ücret, abonelik ya da lisans DEĞİŞTİRMEZ: yalnızca bir kayıt.
*/

export const TEKLIF_URUNLERI = [
  { kod: "arvoos", ad: "ArvoOS" },
  { kod: "arvolab", ad: "ArvoLab" },
  { kod: "randevu", ad: "ArvoCal" },
] as const;
export type TeklifUrunu = (typeof TEKLIF_URUNLERI)[number]["kod"];

export const IHTIYAC_TURLERI = [
  { kod: "ek-ozellik", ad: "Ek özellik" },
  { kod: "entegrasyon", ad: "Özel entegrasyon" },
  { kod: "veri-tasima", ad: "Veri taşıma" },
  { kod: "rapor-akis", ad: "Özel rapor veya iş akışı" },
] as const;
export type IhtiyacTuru = (typeof IHTIYAC_TURLERI)[number]["kod"];

export const TEKLIF_ONEKI = "Teklif talebi · ";
export const ACIKLAMA_SINIRI = 3000;

export const teklifTalebiMi = (konu: string) => konu.startsWith(TEKLIF_ONEKI);

/** "TT-1A2B3C4D": destek kaydının kimliğinden; ayrı sayaç yok, çakışmaz ve kurucu kuyrukta aynı kaydı bulur. */
export const teklifNo = (id: string) => "TT-" + id.replace(/-/g, "").slice(0, 8).toLocaleUpperCase("en-US");

export type TeklifDurumu = "alindi" | "inceleniyor" | "hazir" | "kapandi";
export const TEKLIF_DURUM_ADI: Record<TeklifDurumu, string> = { alindi: "Talep alındı", inceleniyor: "İnceleniyor", hazir: "Teklif hazır", kapandi: "Kapandı" };
/** İzlenen üç adım (kapandı adım değil, son durum). */
export const TEKLIF_ADIMLARI: readonly TeklifDurumu[] = ["alindi", "inceleniyor", "hazir"];

export function teklifDurumu(destekDurumu: string): TeklifDurumu {
  switch (destekDurumu) {
    case "in_progress": return "inceleniyor";
    case "waiting_customer":
    case "resolved": return "hazir";
    case "closed": return "kapandi";
    default: return "alindi";
  }
}

export type TeklifGirdisi = { urun: string; ihtiyac: string; aciklama: string; istenenTarih?: string | null };
export type TeklifBaglami = { kurum: string; mevcutPaket: string; kisi: string; eposta: string | null; telefon: string | null };

/** Formu doğrular; hata metni kullanıcıya gider. */
export function teklifGirdisiniDogrula(g: TeklifGirdisi): { urun: TeklifUrunu; ihtiyac: IhtiyacTuru; aciklama: string; istenenTarih: string | null } {
  const urun = TEKLIF_URUNLERI.find((u) => u.kod === g.urun);
  if (!urun) throw new Error("Ürün seçin.");
  const ihtiyac = IHTIYAC_TURLERI.find((i) => i.kod === g.ihtiyac);
  if (!ihtiyac) throw new Error("İhtiyaç türünü seçin.");
  const aciklama = g.aciklama.trim();
  if (aciklama.length < 10) throw new Error("Açıklama en az 10 karakter olmalı: neye ihtiyaç duyduğunuzu kısaca yazın.");
  if (aciklama.length > ACIKLAMA_SINIRI) throw new Error(`Açıklama en fazla ${ACIKLAMA_SINIRI} karakter olabilir.`);
  const tarih = (g.istenenTarih ?? "").trim();
  if (tarih && !/^\d{4}-\d{2}-\d{2}$/.test(tarih)) throw new Error("İstenen tarih geçersiz.");
  return { urun: urun.kod, ihtiyac: ihtiyac.kod, aciklama, istenenTarih: tarih || null };
}

export function teklifKonusu(urun: TeklifUrunu, ihtiyac: IhtiyacTuru): string {
  const u = TEKLIF_URUNLERI.find((x) => x.kod === urun)!.ad;
  const i = IHTIYAC_TURLERI.find((x) => x.kod === ihtiyac)!.ad;
  return `${TEKLIF_ONEKI}${u} · ${i}`;
}

/** Kuyruktaki ilk mesaj: kurucu teklifi hazırlarken başka ekrana bakmasın. Kurum ve iletişim OTURUMDAN, formdan değil. */
export function teklifMesaji(g: ReturnType<typeof teklifGirdisiniDogrula>, b: TeklifBaglami): string {
  const tarih = g.istenenTarih ? g.istenenTarih.split("-").reverse().join(".") : "Belirtilmedi";
  return [
    `Kurum: ${b.kurum}`,
    `Ürün: ${TEKLIF_URUNLERI.find((u) => u.kod === g.urun)!.ad}`,
    `Mevcut paket: ${b.mevcutPaket}`,
    `İhtiyaç türü: ${IHTIYAC_TURLERI.find((i) => i.kod === g.ihtiyac)!.ad}`,
    `İstenen tarih: ${tarih}`,
    `İletişim: ${[b.kisi, b.eposta, b.telefon].filter(Boolean).join(" · ")}`,
    "",
    g.aciklama,
    "",
    "Bu talep ücret, abonelik ya da lisans değişikliği yapmaz; teklif ayrıca onaylanır.",
  ].join("\n");
}

/** Kuyruk mesajından ürün ve ihtiyaç adını geri okur (Teklif taleplerim listesi). */
export function konudanOku(konu: string): { urun: string; ihtiyac: string } | null {
  if (!teklifTalebiMi(konu)) return null;
  const [urun, ihtiyac] = konu.slice(TEKLIF_ONEKI.length).split(" · ");
  return urun && ihtiyac ? { urun, ihtiyac } : null;
}
