/*
  SATIŞTAN OPERASYONA SORU-CEVAP DEVRİ (13.12.2026, 20261213191828) — saf kurallar.

  İmzalı sözleşmeden müşteriye soru gönderilir (satış; iş açıldıktan sonra
  operasyon), müşteri takip koduyla portalda cevaplar. Asıl denetim
  veritabanında (musteri_sorusu_gonder, arvo_tracking_soru_yanitla);
  buradaki kurallar formun aynı cevabı ÖNCEDEN vermesi ve ekranların
  (sözleşme, devir çekmecesi, iş detayı, portal) soruyu aynı dille
  yazması için. Birim testi: tests/unit/musteri-sorulari.test.ts.
*/

export const SORU_TURLERI = ["secenek", "tarih", "kisa_metin"] as const;
export type SoruTuru = (typeof SORU_TURLERI)[number];
export type SoruDurumu = "bekliyor" | "yanitlandi" | "belli_degil";

export const SORU_TURU_ADLARI: Record<SoruTuru, string> = {
  secenek: "Seçenek",
  tarih: "Tarih",
  kisa_metin: "Kısa metin",
};

export const SORU_EN_KISA = 3;
export const SORU_EN_UZUN = 300;
export const CEVAP_EN_UZUN = 500;
export const SECENEK_EN_AZ = 2;
export const SECENEK_EN_COK = 12;
export const GONDERIM_EN_COK = 20;
export const SABLON_EN_COK = 40;

export type SoruSablonu = { id: string; hizmet_adi: string | null; soru: string; tur: SoruTuru; secenekler: string[]; sira: number; aktif: boolean };

export type MusteriSorusu = {
  id: string;
  soru: string;
  tur: SoruTuru;
  secenekler: string[];
  durum: SoruDurumu;
  cevap: string | null;
  yanit_at: string | null;
  created_at: string;
  kaynak?: "satis" | "operasyon";
  soran_ad?: string | null;
};

/** Gönderim yükü: veritabanı işlevinin beklediği öğe. */
export type GonderilecekSoru = { soru: string; tur: SoruTuru; secenekler: string[]; sablon_id: string | null };

export function soruTuruMu(deger: unknown): deger is SoruTuru {
  return typeof deger === "string" && (SORU_TURLERI as readonly string[]).includes(deger);
}

export function soruDurumuMu(deger: unknown): deger is SoruDurumu {
  return deger === "bekliyor" || deger === "yanitlandi" || deger === "belli_degil";
}

/** Türkçe büyük/küçük harf ve boşluk farkını yok sayan karşılaştırma anahtarı. */
export const hizmetAnahtari = (ad: string | null | undefined) => (ad ?? "").trim().toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");

/**
 * Sözleşmenin hizmetine uyan etkin şablonlar: hizmeti boş olan (bütün
 * hizmetler) ve hizmeti sözleşmeninkiyle aynı olanlar, sıraya göre.
 */
export function hizmeteUyanSablonlar(sablonlar: SoruSablonu[], hizmetAdi: string | null | undefined): SoruSablonu[] {
  const anahtar = hizmetAnahtari(hizmetAdi);
  return sablonlar
    .filter((s) => s.aktif && (!s.hizmet_adi || (anahtar && hizmetAnahtari(s.hizmet_adi) === anahtar)))
    .sort((a, b) => a.sira - b.sira || a.soru.localeCompare(b.soru, "tr"));
}

/** Seçenek kutusundaki metni (her satır ya da noktalı virgül bir seçenek) diziye çevirir; tekrarları atar.
    Virgül ayırıcı DEĞİL: "Evet, hazır" gibi doğal bir seçenek ikiye bölünürdü. */
export function secenekleriAyristir(metin: string): string[] {
  const gorulen = new Set<string>();
  const sonuc: string[] = [];
  for (const parca of metin.split(/[\n;]/)) {
    const t = parca.trim().replace(/\s+/g, " ");
    const k = t.toLocaleLowerCase("tr-TR");
    if (!t || gorulen.has(k)) continue;
    gorulen.add(k);
    sonuc.push(t.slice(0, 80));
  }
  return sonuc;
}

/** Tek bir sorunun (şablon ya da serbest) sorununu Türkçe söyler; sorun yoksa null. */
export function soruSorunu(s: { soru: string; tur: string; secenekler: string[] }): string | null {
  const t = s.soru.trim();
  if (t.length < SORU_EN_KISA) return "Soru en az 3 karakter olmalı.";
  if (t.length > SORU_EN_UZUN) return `Soru en çok ${SORU_EN_UZUN} karakter olabilir.`;
  if (!soruTuruMu(s.tur)) return `"${t}": soru türünü seçin.`;
  if (s.tur === "secenek" && (s.secenekler.length < SECENEK_EN_AZ || s.secenekler.length > SECENEK_EN_COK)) return `"${t}": seçenekli soruda ${SECENEK_EN_AZ}–${SECENEK_EN_COK} seçenek olmalı.`;
  return null;
}

/**
 * Soru gönderme formunu okur. Şablonlar `sablon` adlı onay kutularıyla
 * (değer = şablon kimliği), serbest sorular `serbest_soru_<n>`,
 * `serbest_tur_<n>`, `serbest_secenek_<n>` alanlarıyla gelir. Boş serbest
 * satır atlanır; aynı metin iki kez seçildiyse bir kez gönderilir.
 */
export function soruFormunuOku(
  sablonlar: SoruSablonu[],
  secilenler: string[],
  oku: (ad: string) => string | null,
): { sorular: GonderilecekSoru[]; sorunlar: string[] } {
  const sorunlar: string[] = [];
  const sorular: GonderilecekSoru[] = [];
  const gorulen = new Set<string>();
  const ekle = (s: GonderilecekSoru) => {
    const k = s.soru.trim().toLocaleLowerCase("tr-TR");
    if (gorulen.has(k)) return;
    gorulen.add(k);
    sorular.push({ ...s, soru: s.soru.trim() });
  };
  const sablonHaritasi = new Map(sablonlar.map((s) => [s.id, s]));
  for (const id of secilenler) {
    const s = sablonHaritasi.get(id);
    if (!s) { sorunlar.push("Seçilen şablon bulunamadı; sayfayı yenileyip tekrar deneyin."); continue; }
    ekle({ soru: s.soru, tur: s.tur, secenekler: s.tur === "secenek" ? s.secenekler : [], sablon_id: s.id });
  }
  for (let n = 0; n < GONDERIM_EN_COK; n += 1) {
    const soru = (oku(`serbest_soru_${n}`) ?? "").trim();
    if (!soru) continue;
    const tur = oku(`serbest_tur_${n}`) ?? "kisa_metin";
    const secenekler = tur === "secenek" ? secenekleriAyristir(oku(`serbest_secenek_${n}`) ?? "") : [];
    const sorun = soruSorunu({ soru, tur, secenekler });
    if (sorun) { sorunlar.push(sorun); continue; }
    ekle({ soru, tur: tur as SoruTuru, secenekler, sablon_id: null });
  }
  if (!sorunlar.length && !sorular.length) sorunlar.push("En az bir soru seçin ya da yazın.");
  if (sorular.length > GONDERIM_EN_COK) sorunlar.push(`Tek seferde en çok ${GONDERIM_EN_COK} soru gönderilebilir.`);
  return { sorular, sorunlar };
}

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

/** "2027-01-15" → "15 Ocak 2027". Date'e çevrilmez: gün anahtarı saat diliminden bağımsız kalsın. */
export function gunYazisi(gun: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(gun);
  if (!m) return gun;
  return `${Number(m[3])} ${AYLAR[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/**
 * Cevabın ekrandaki metni. "Henüz belli değil" ve "Yanıt bekleniyor" ayrı
 * yazılır: ikisi aynı görünürse satışçı müşterinin soruyu görüp
 * bilmediğini söylediğini, soruyu hiç açmamış olmasından ayıramaz.
 */
export function cevapYazisi(s: Pick<MusteriSorusu, "durum" | "cevap" | "tur">): string {
  if (s.durum === "belli_degil") return "Henüz belli değil";
  if (s.durum === "bekliyor" || !s.cevap) return "Yanıt bekleniyor";
  return s.tur === "tarih" ? gunYazisi(s.cevap) : s.cevap;
}

export const SORU_DURUMU_ADLARI: Record<SoruDurumu, string> = {
  bekliyor: "Yanıt bekleniyor",
  yanitlandi: "Yanıtlandı",
  belli_degil: "Henüz belli değil",
};

/** Satışçının ve operasyonun "bekleyen yanıt" sayısı: belli değil de beklenen sayılır (gerçek cevap gelmedi). */
export function bekleyenYanitSayisi(sorular: Pick<MusteriSorusu, "durum">[]): number {
  return sorular.filter((s) => s.durum !== "yanitlandi").length;
}

/** Müşterinin "Sizden beklenenler" listesi: yanıtlanmamış sorular (belli değil dahil, sonra cevaplanabilir). */
export function acikSorular<T extends Pick<MusteriSorusu, "durum">>(sorular: T[]): T[] {
  return sorular.filter((s) => s.durum !== "yanitlandi");
}

/** Veritabanından gelen satırı güvenle okur; bozuk satır atlanır. */
export function sorulariCoz(ham: unknown): MusteriSorusu[] {
  if (!Array.isArray(ham)) return [];
  return ham.flatMap((oge) => {
    if (!oge || typeof oge !== "object") return [];
    const o = oge as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.soru !== "string" || !soruTuruMu(o.tur) || !soruDurumuMu(o.durum)) return [];
    return [{
      id: o.id,
      soru: o.soru,
      tur: o.tur,
      secenekler: Array.isArray(o.secenekler) ? o.secenekler.filter((x): x is string => typeof x === "string") : [],
      durum: o.durum,
      cevap: typeof o.cevap === "string" ? o.cevap : null,
      yanit_at: typeof o.yanit_at === "string" ? o.yanit_at : null,
      created_at: typeof o.created_at === "string" ? o.created_at : "",
      kaynak: o.kaynak === "operasyon" ? "operasyon" : o.kaynak === "satis" ? "satis" : undefined,
      soran_ad: typeof o.soran_ad === "string" ? o.soran_ad : null,
    }];
  });
}

/**
 * Portaldan gelen cevabın sunucu öncesi denetimi (veritabanı aynısını
 * ikinci kez uygular). Dönen metin müşteriye gösterilir.
 */
export function cevapSorunu(s: Pick<MusteriSorusu, "tur" | "secenekler">, cevap: string): string | null {
  const t = cevap.trim();
  if (!t) return "Bir cevap yazın ya da “Henüz belli değil”i seçin.";
  if (t.length > CEVAP_EN_UZUN) return `Cevap en çok ${CEVAP_EN_UZUN} karakter olabilir.`;
  if (s.tur === "tarih") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    if (!m) return "Geçerli bir tarih seçin.";
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    if (d.getUTCFullYear() !== Number(m[1]) || d.getUTCMonth() !== Number(m[2]) - 1 || d.getUTCDate() !== Number(m[3])) return "Geçerli bir tarih seçin.";
  }
  if (s.tur === "secenek" && !s.secenekler.includes(t)) return "Seçeneklerden birini işaretleyin.";
  return null;
}
