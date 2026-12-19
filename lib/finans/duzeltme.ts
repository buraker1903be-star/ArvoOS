import type { KayitEylemi } from "../crm-kayit-eylemleri";
import { kurusOku, liraYazisi } from "../turkish-amount";
import { ODEME_YONTEMLERI, ODEME_YONTEMI_ADI } from "./odeme-yontemi";

/*
  FİNANS KAYDI DÜZELTME VE SİLME (18.12.2026, kurum sahibinin talimatı).
  Finans listelerinin dişli menüsündeki Düzenle / Sil aynı sayfanın sağ
  çekmecesini açar (?duzelt=<tür>:<kimlik> ya da ?sil=<tür>:<kimlik>);
  çekmece kaydı, etkilenen bağlantıları ve engeli veritabanından okur
  (public.finans_kayit_etkisi), yazımı public.finans_kayit_duzelt / _sil
  yapar. Kural TEK YERDE, veritabanında: rol (Kurum Sahibi ve Yönetici),
  kurum ve kaydın durumu (bağlı ödeme, yansıtma, fatura, PDF, taksit)
  yazım anında yeniden denetlenir. Bu dosya yalnızca saf parçalar: tür
  adları, form alanları, formdan gelen değerin okunması ve menü maddeleri.
  Testi tests/unit/finans-duzeltme.test.ts.

  Taksit ve sözleşme tutarı burada düzeltilmez: kaynağı sözleşmenin ödeme
  planı; o satırların menüsü sözleşmeye götürür. Rapor ve özet tabloları
  salt okunur kalır, düzeltme kaynak kaydın listesinde yapılır.
*/

export const DUZELTME_TURLERI = ["tahsilat", "iade", "ek-hizmet", "maliyet", "gider", "odeme", "fatura", "musteri"] as const;
export type DuzeltmeTuru = (typeof DUZELTME_TURLERI)[number];
export type DuzeltmeIslemi = "duzelt" | "sil";

export const DUZELTME_TURU_ADI: Record<DuzeltmeTuru, string> = {
  tahsilat: "Tahsilat",
  iade: "Müşteri iadesi",
  "ek-hizmet": "Ek hizmet",
  maliyet: "İş maliyeti",
  gider: "Genel gider",
  odeme: "Tedarikçi ödemesi",
  fatura: "Fatura",
  musteri: "Müşteri",
};

export const duzeltmeTuruMu = (v: unknown): v is DuzeltmeTuru => typeof v === "string" && (DUZELTME_TURLERI as readonly string[]).includes(v);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Adresteki değişkenin değeri: "<tür>:<kimlik>". */
export const duzeltmeDegeri = (tur: DuzeltmeTuru, id: string) => `${tur}:${id}`;

/** Adresteki ?duzelt= / ?sil= değerini çözer; bozuksa null (çekmece hiç açılmaz). */
export function duzeltmeCoz(deger: string | null | undefined): { tur: DuzeltmeTuru; id: string } | null {
  if (!deger) return null;
  const i = deger.indexOf(":");
  if (i < 0) return null;
  const tur = deger.slice(0, i);
  const id = deger.slice(i + 1);
  if (!duzeltmeTuruMu(tur) || !UUID.test(id)) return null;
  return { tur, id };
}

/** Sayfa adresinden çekmece isteği: ?duzelt= önce, sonra ?sil=. */
export function duzeltmeIstegi(q: { duzelt?: string; sil?: string }): { islem: DuzeltmeIslemi; tur: DuzeltmeTuru; id: string } | null {
  const d = duzeltmeCoz(q.duzelt);
  if (d) return { islem: "duzelt", ...d };
  const s = duzeltmeCoz(q.sil);
  if (s) return { islem: "sil", ...s };
  return null;
}

/*
  Menü maddeleri. Yalnızca `duzeltir` (finance.kayit.duzelt) doğruysa
  eklenir; finansı görmek ya da kayıt eklemek tek başına yetmez. Sil
  doğrudan silmez: onay çekmecesini açar (kayıt, bağlantılar, gerekçe).
*/
const e = (anahtar: string, etiket: string, ek: Partial<KayitEylemi> = {}): KayitEylemi => ({ anahtar, etiket, ton: "normal", ...ek });
export type DuzeltmeMenuGirdisi = {
  duzeltir: boolean;
  adres: (islem: DuzeltmeIslemi) => string;
  /** Genel gider silinmez, iptal edilir (listeler ve raporlar iptali saymıyor). */
  silEtiketi?: string;
  /** Kayıt kilitliyse (elle girilmemiş hareket, iptal edilmiş gider) menüde yer almaz. */
  kilitli?: boolean;
};
export function duzeltmeEylemleri(g: DuzeltmeMenuGirdisi): KayitEylemi[] {
  if (!g.duzeltir || g.kilitli) return [];
  return [
    e("duzelt", "Düzenle", { href: g.adres("duzelt") }),
    e("sil", g.silEtiketi ?? "Sil", { ton: "tehlike", href: g.adres("sil") }),
  ];
}

/* ── Form alanları ─────────────────────────────────────────────── */
export type AlanTipi = "tutar" | "tarih" | "metin" | "uzun" | "secim" | "oran";
export type DuzeltmeAlani = {
  ad: string;
  etiket: string;
  tip: AlanTipi;
  zorunlu?: boolean;
  secenekler?: { deger: string; etiket: string }[];
  /** PDF'li faturada belge bilgileri kilitli: alan gösterilir ama gönderilmez. */
  pdfdeKilitli?: boolean;
  ipucu?: string;
};

const YONTEM_SECENEKLERI = ODEME_YONTEMLERI.map((d) => ({ deger: d, etiket: ODEME_YONTEMI_ADI[d] }));
const tutar = (etiket = "Tutar (₺)"): DuzeltmeAlani => ({ ad: "tutar", etiket, tip: "tutar", zorunlu: true });

export const DUZELTME_ALANLARI: Record<DuzeltmeTuru, DuzeltmeAlani[]> = {
  tahsilat: [tutar(), { ad: "tarih", etiket: "Tahsilat tarihi", tip: "tarih", zorunlu: true }, { ad: "odeme_yontemi", etiket: "Ödeme yöntemi", tip: "secim", secenekler: YONTEM_SECENEKLERI }, { ad: "aciklama", etiket: "Açıklama", tip: "metin" }],
  iade: [tutar("İade tutarı (₺)"), { ad: "tarih", etiket: "İade tarihi", tip: "tarih", zorunlu: true }, { ad: "aciklama", etiket: "Açıklama", tip: "metin", zorunlu: true }],
  "ek-hizmet": [{ ad: "aciklama", etiket: "Hizmet", tip: "metin", zorunlu: true }, tutar(), { ad: "tarih", etiket: "Kayıt tarihi", tip: "tarih", zorunlu: true }, { ad: "vade", etiket: "Vade", tip: "tarih" }],
  maliyet: [{ ad: "aciklama", etiket: "Açıklama", tip: "metin", zorunlu: true }, { ad: "kategori", etiket: "Kategori", tip: "metin", zorunlu: true }, tutar(), { ad: "tarih", etiket: "Maliyet tarihi", tip: "tarih", zorunlu: true }],
  gider: [{ ad: "aciklama", etiket: "Başlık", tip: "metin", zorunlu: true }, { ad: "kategori", etiket: "Kategori", tip: "metin", zorunlu: true }, tutar(), { ad: "vade", etiket: "Vade", tip: "tarih" }],
  odeme: [tutar("Ödeme tutarı (₺)"), { ad: "tarih", etiket: "Ödeme tarihi", tip: "tarih", zorunlu: true }, { ad: "odeme_yontemi", etiket: "Ödeme yöntemi", tip: "secim", secenekler: YONTEM_SECENEKLERI }, { ad: "aciklama", etiket: "Açıklama", tip: "metin" }],
  fatura: [
    { ad: "fatura_no", etiket: "Fatura no", tip: "metin", zorunlu: true, pdfdeKilitli: true },
    { ad: "belge_tarihi", etiket: "Belge tarihi", tip: "tarih", zorunlu: true, pdfdeKilitli: true },
    { ad: "vade", etiket: "Vade", tip: "tarih" },
    { ad: "ara_toplam", etiket: "Ara toplam (₺)", tip: "tutar", zorunlu: true, pdfdeKilitli: true },
    { ad: "kdv_orani", etiket: "KDV oranı (%)", tip: "oran", zorunlu: true, pdfdeKilitli: true },
    { ad: "aciklama", etiket: "Açıklama", tip: "uzun" },
  ],
  musteri: [
    { ad: "ad", etiket: "Müşteri adı", tip: "metin", zorunlu: true },
    { ad: "musteri_tipi", etiket: "Müşteri tipi", tip: "secim", secenekler: [{ deger: "bireysel", etiket: "Bireysel" }, { deger: "kurumsal", etiket: "Kurumsal" }] },
    { ad: "telefon", etiket: "Telefon", tip: "metin" },
    { ad: "eposta", etiket: "E-posta", tip: "metin" },
    { ad: "vergi_no", etiket: "Vergi / TC kimlik no", tip: "metin" },
    { ad: "vergi_dairesi", etiket: "Vergi dairesi", tip: "metin" },
    { ad: "adres", etiket: "Adres", tip: "uzun" },
  ],
};

/** Formun alanları; PDF'li faturada kilitli olanlar düşer (gönderilmez, yalnızca bilgi olarak gösterilir). */
export const duzenlenebilirAlanlar = (tur: DuzeltmeTuru, pdfVar = false) => DUZELTME_ALANLARI[tur].filter((a) => !(pdfVar && a.pdfdeKilitli));

/*
  Alış faturasından açılan giderin tutarı ve vadesi FATURADAN gelir
  (19.12.2026, 20261219121401): fatura düzeltilince aynı işlemde
  eşitlenir; gider çekmecesinden değiştirilirse fatura ile gider ayrışır
  ve veritabanı bunu reddeder. Çekmece bu iki alanı hiç çizmez (formdan
  gelmeyen alan gönderilmez), başlık ve kategori düzenlenebilir kalır.
*/
export const FATURADAN_KILITLI_ALANLAR = ["tutar", "vade"] as const;
export function faturadanKilitliMi(tur: DuzeltmeTuru, degerler: Record<string, unknown> | null | undefined): boolean {
  return tur === "gider" && degerler?.faturadan === true;
}
export function faturadanDuzenlenebilir(tur: DuzeltmeTuru, degerler: Record<string, unknown> | null | undefined, pdfVar = false): DuzeltmeAlani[] {
  const alanlar = duzenlenebilirAlanlar(tur, pdfVar);
  return faturadanKilitliMi(tur, degerler) ? alanlar.filter((a) => !(FATURADAN_KILITLI_ALANLAR as readonly string[]).includes(a.ad)) : alanlar;
}

/*
  Fatura ile bağlı gideri arasındaki tutar farkı (kuruş, fatura − gider).
  Faturadan açılan giderde fark olamaz (eşitlenir); ELLE bağlanan mevcut
  gider ise kendiliğinden değişmez — fark kullanıcıya gösterilir, kapatmak
  bilinçli bir düzeltmedir. Para birimi farklıysa karşılaştırılmaz.
*/
export function faturaGiderFarki(fatura: { toplam: number; para_birimi?: string | null }, gider: { amount: number; currency?: string | null } | null | undefined): number | null {
  if (!gider) return null;
  if ((fatura.para_birimi ?? "TRY") !== (gider.currency ?? "TRY")) return null;
  const fark = Number(fatura.toplam) - Number(gider.amount);
  return Number.isFinite(fark) && fark !== 0 ? fark : null;
}

/** Veritabanındaki değeri form kutusunun başlangıç metnine çevirir (para Türkçe yazımla: "30.000,00"). */
export function baslangicDegeri(alan: DuzeltmeAlani, deger: unknown): string {
  if (deger === null || deger === undefined) return "";
  if (alan.tip === "tutar") return liraYazisi(Number(deger));
  if (alan.tip === "oran") return String(deger).replace(".", ",");
  if (alan.tip === "tarih") return String(deger).slice(0, 10);
  return String(deger);
}

/*
  Formdan gelen değerleri RPC'ye gidecek nesneye çevirir. Para kuruş
  tamsayı (kurusOku: "1.500" bin ayırıcılıdır). Boş isteğe bağlı alan ""
  gider (alanı temizler); zorunlu alan boşsa ya da tutar geçersizse hata.
  Sınırın asıl sahibi veritabanı; buradaki denetim yalnızca kullanıcıya
  erken ve alan adıyla söylemek için.
*/
export function formDegerleri(tur: DuzeltmeTuru, al: (ad: string) => FormDataEntryValue | null, pdfVar = false): { degerler: Record<string, string | number>; hata: string | null } {
  const degerler: Record<string, string | number> = {};
  for (const alan of duzenlenebilirAlanlar(tur, pdfVar)) {
    const ham = al(alan.ad);
    if (ham === null) continue;
    const metin = String(ham).trim();
    if (!metin) {
      if (alan.zorunlu) return { degerler: {}, hata: `${alan.etiket} boş bırakılamaz.` };
      degerler[alan.ad] = "";
      continue;
    }
    if (alan.tip === "tutar") {
      const kurus = kurusOku(metin);
      const sifirOlur = alan.ad === "ara_toplam";
      if (!Number.isFinite(kurus) || kurus < 0 || (!sifirOlur && kurus === 0)) return { degerler: {}, hata: `${alan.etiket} geçersiz.` };
      degerler[alan.ad] = kurus;
    } else if (alan.tip === "oran") {
      const oran = Number(metin.replace(",", "."));
      if (!Number.isFinite(oran) || oran < 0 || oran > 100) return { degerler: {}, hata: `${alan.etiket} 0 ile 100 arasında olmalı.` };
      degerler[alan.ad] = oran;
    } else if (alan.tip === "tarih") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(metin)) return { degerler: {}, hata: `${alan.etiket} geçersiz.` };
      degerler[alan.ad] = metin;
    } else if (alan.tip === "secim") {
      if (alan.secenekler && !alan.secenekler.some((s) => s.deger === metin)) return { degerler: {}, hata: `${alan.etiket} geçersiz.` };
      degerler[alan.ad] = metin;
    } else {
      degerler[alan.ad] = metin;
    }
  }
  return { degerler, hata: null };
}

/** Gerekçe 5–500 karakter (veritabanı da aynı sınırı uyguluyor: private.arvo_finans_gerekce). */
export function gerekceDenetle(ham: FormDataEntryValue | null): { gerekce: string; hata: string | null } {
  const gerekce = String(ham ?? "").trim();
  if (gerekce.length < 5 || gerekce.length > 500) return { gerekce, hata: "İşlem gerekçesi 5–500 karakter olmalı." };
  return { gerekce, hata: null };
}

/* ── Onay ekranının bağlantıları ───────────────────────────────── */
export type DuzeltmeBaglantisi = { tur: string; kimlik: string | null; etiket: string; etki: string };
export type DuzeltmeEtkisi = {
  tur: DuzeltmeTuru;
  id: string;
  organization_id: string;
  baslik: string;
  degerler: Record<string, unknown>;
  baglantilar: DuzeltmeBaglantisi[];
  duzenleme_engeli: string | null;
  silme_engeli: string | null;
  sil_etiketi: string;
};

/** Bağlantının panel adresi (onay ekranında kaynağa gitmek için); adresi olmayan (PDF, hareket sayısı) null. */
export function baglantiAdresi(b: DuzeltmeBaglantisi): string | null {
  if (!b.kimlik) return null;
  switch (b.tur) {
    case "musteri": return `/panel/finance?musteri=${b.kimlik}`;
    case "sozlesme": return `/panel/crm/contracts/${b.kimlik}`;
    case "maliyet": return `/panel/finance/maliyetler?maliyet=kalem:${b.kimlik}`;
    case "gider": return `/panel/finance/maliyetler?maliyet=gider:${b.kimlik}`;
    case "tedarikci": return `/panel/finance/tedarikciler?tedarikci=${b.kimlik}`;
    case "fatura": return `/panel/finance/faturalar?fatura=${b.kimlik}`;
    default: return null;
  }
}
