/*
  SATIŞTAN OPERASYONA DEVİR (08.12.2026, 20261208123741) — saf kurallar.

  Sözleşme imzalanınca iş artık kendiliğinden açılmıyor; satış temsilcisi
  ya da yönetici "Operasyona aktar" çekmecesinde operasyon sorumlusunu,
  önceliği, kurumun devir formu alanlarını ve devir notunu doldurup onaylıyor.
  Asıl denetim veritabanında (public.operasyona_devret: yetki, zorunlu alan,
  tek iş); buradaki kurallar formun aynı cevabı ÖNCEDEN vermesi ve devir
  kaydının ekranda okunur yazılması için. Birim testi:
  tests/unit/operasyon-devri.test.ts.
*/

export const DEVIR_ALAN_TURLERI = ["onay", "tarih_saat", "kisa_metin"] as const;
export type DevirAlanTuru = (typeof DEVIR_ALAN_TURLERI)[number];

export const DEVIR_ALAN_TURU_ADLARI: Record<DevirAlanTuru, string> = {
  onay: "Onay kutusu",
  tarih_saat: "Tarih ve saat",
  kisa_metin: "Kısa metin",
};

export const DEVIR_ETIKET_EN_KISA = 2;
export const DEVIR_ETIKET_EN_UZUN = 160;
export const DEVIR_METIN_EN_UZUN = 300;
export const DEVIR_NOTU_EN_UZUN = 4000;
export const DEVIR_ALAN_EN_COK = 30;

export type DevirAlani = { id: string; etiket: string; tur: DevirAlanTuru; zorunlu: boolean; sira: number };

/** Devir kaydındaki yanıt: alanın devir anındaki ANLIK GÖRÜNTÜSÜ + değer. */
export type DevirYaniti = { alan_id?: string; etiket: string; tur: DevirAlanTuru | string; zorunlu?: boolean; deger: boolean | string | null };

export function devirAlanTuruMu(deger: unknown): deger is DevirAlanTuru {
  return typeof deger === "string" && (DEVIR_ALAN_TURLERI as readonly string[]).includes(deger);
}

export function devirEtiketiSorunu(etiket: string): string | null {
  const t = etiket.trim();
  if (t.length < DEVIR_ETIKET_EN_KISA) return "Alan adı en az 2 karakter olmalı.";
  if (t.length > DEVIR_ETIKET_EN_UZUN) return `Alan adı en çok ${DEVIR_ETIKET_EN_UZUN} karakter olabilir.`;
  return null;
}

/** Formdaki alanın adı: `alan_<kimlik>`. */
export const devirAlanAdi = (id: string) => `alan_${id}`;

/**
 * Formdan gelen yanıtları veritabanı işlevinin beklediği nesneye çevirir
 * ({ "<alan kimliği>": değer }) ve eksik zorunlu alanların adlarını verir.
 * Onay kutusu işaretliyse tarayıcı "on" gönderir, değilse hiç göndermez.
 */
export function devirYanitlariniOku(alanlar: DevirAlani[], oku: (ad: string) => string | null): { yanitlar: Record<string, string>; eksik: string[]; sorunlar: string[] } {
  const yanitlar: Record<string, string> = {};
  const eksik: string[] = [];
  const sorunlar: string[] = [];
  for (const alan of [...alanlar].sort((a, b) => a.sira - b.sira)) {
    const ham = (oku(devirAlanAdi(alan.id)) ?? "").trim();
    if (alan.tur === "onay") {
      const isaretli = ham === "on" || ham === "true" || ham === "1";
      yanitlar[alan.id] = isaretli ? "true" : "false";
      if (alan.zorunlu && !isaretli) eksik.push(alan.etiket);
      continue;
    }
    if (alan.tur === "tarih_saat" && ham && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(ham)) sorunlar.push(`${alan.etiket}: geçerli bir tarih ve saat girin.`);
    if (alan.tur === "kisa_metin" && ham.length > DEVIR_METIN_EN_UZUN) sorunlar.push(`${alan.etiket} en çok ${DEVIR_METIN_EN_UZUN} karakter olabilir.`);
    if (ham) yanitlar[alan.id] = ham;
    else if (alan.zorunlu) eksik.push(alan.etiket);
  }
  return { yanitlar, eksik, sorunlar };
}

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

/**
 * Yanıtın ekrandaki metni. Tarih-saat Türkiye saati olarak saklanıyor
 * ("2026-12-20T14:30", dilimsiz): Date'e çevirmeden yazılır, yoksa sunucunun
 * UTC'si üç saat kaydırırdı.
 */
export function devirYanitiMetni(yanit: DevirYaniti): string {
  if (yanit.tur === "onay") return yanit.deger === true || yanit.deger === "true" ? "Evet" : "Hayır";
  if (yanit.deger === null || yanit.deger === "" || yanit.deger === false) return "Belirtilmemiş";
  const metin = String(yanit.deger);
  if (yanit.tur === "tarih_saat") {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(metin);
    if (m) return `${Number(m[3])} ${AYLAR[Number(m[2]) - 1] ?? m[2]} ${m[1]} · ${m[4]}:${m[5]}`;
  }
  return metin;
}

/** Devir kaydının yanıtları (jsonb) güvenli biçimde okunur; bozuk öğe atlanır. */
export function devirYanitlariniCoz(ham: unknown): DevirYaniti[] {
  if (!Array.isArray(ham)) return [];
  return ham.flatMap((oge) => {
    if (!oge || typeof oge !== "object") return [];
    const o = oge as Record<string, unknown>;
    if (typeof o.etiket !== "string" || typeof o.tur !== "string") return [];
    const deger = typeof o.deger === "boolean" || typeof o.deger === "string" ? o.deger : null;
    return [{ alan_id: typeof o.alan_id === "string" ? o.alan_id : undefined, etiket: o.etiket, tur: o.tur, zorunlu: o.zorunlu === true, deger }];
  });
}

/**
 * İş Detayı'ndaki "Bağlantılı kayıtlar" (talep, teklif, sözleşme) ve
 * "Sözleşmeye git" kimin için (08.12.2026, kurum sahibinin kararı): talebin
 * satış temsilcisi ve kurumun yetkili yöneticileri. Operasyon personeli işi
 * devir bilgileriyle yürütür; tutar taşıyan satış kayıtlarına geçmez.
 * Eskiden ölçüt "CRM modülü + görev atama yetkisi"ydi ve operasyon şefi de
 * görüyordu.
 */
export function satisKayitlariGorunur(k: { yonetici: boolean; benimPersonelId: string | null; satisTemsilcisiId: string | null }): boolean {
  if (k.yonetici) return true;
  return Boolean(k.benimPersonelId && k.satisTemsilcisiId && k.benimPersonelId === k.satisTemsilcisiId);
}
