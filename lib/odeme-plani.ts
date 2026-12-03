/*
  TEKLİF VE SÖZLEŞME ÖDEME PLANI DÜZENLEYİCİSİ (03.12.2026). Saf modül;
  testi tests/unit/odeme-plani.test.ts. Ekran (odeme-plani-duzenleyici.tsx)
  ve sunucu (teklif/sözleşme kayıt işlemleri) AYNI kuralları buradan alır.

  Kurum sahibinin kararı:
   • Tablo sırası Taksit → Açıklama → Tarih → Tutar.
   • Hazır planlar ve varsayılan açıklamaları:
       Peşin Ödeme      → "Peşin Ödeme"
       2 Taksit Ödeme   → "Ön Ödeme", "Teslim Öncesi"
       3 Taksit Ödeme   → "Ön Ödeme", "Ara Ödeme", "Teslim Öncesi"
       Özel Taksit Planı→ çalışanın belirlediği sayıda satır
     Eskiden 2'li plan "Ön Ödeme · Son Ödeme" yazıyor, satırlara
     "Sözleşme Onayıyla / Teslimden 1 İş Günü Öncesi" koşulu ekleniyordu;
     koşul tarih yerine geçtiği için taksitlerin çoğunun tarihi yoktu.
     Artık her taksidin kendi tarihi var; koşul yalnızca ESKİ kayıtlarda
     okunuyor (o satır düzenlenene kadar tarih yerine geçer).
   • Tutar, ödenecek toplamdan (kaydın brüt tutarı) kuruş hassasiyetiyle
     eşit bölünür; yuvarlama farkı SON takside yansır
     (₺1.000,00 / 3 = 333,33 + 333,33 + 333,34). Eskiden fark baştaki
     taksitlere ekleniyordu (334 + 333 + 333).
   • Satır sayısı elle değişirse plan "Özel Taksit Planı" olur.
   • Kayıt: taksitler toplamı ödenecek toplama BİREBİR eşit ve her taksidin
     tarihi (eski kayıtta koşulu) var. Eskiden sunucu toplamı tutmayan planı
     sessizce sözleşme tutarına ölçekliyordu; çalışanın girdiği tutarlar
     değişiyor ve bunu kimse görmüyordu.
*/

export type OdemeTuru = "cash" | "half" | "third" | "custom";
export const ODEME_TURLERI: readonly OdemeTuru[] = ["cash", "half", "third", "custom"];
export const odemeTuruMu = (deger: unknown): deger is OdemeTuru => typeof deger === "string" && (ODEME_TURLERI as readonly string[]).includes(deger);

export const PLAN_ADLARI: Record<OdemeTuru, string> = {
  cash: "Peşin Ödeme",
  half: "2 Taksit Ödeme",
  third: "3 Taksit Ödeme",
  custom: "Özel Taksit Planı",
};
/** Hazır planın satır sayısı (özel planın sabit sayısı yok). */
export const HAZIR_ADET: Record<Exclude<OdemeTuru, "custom">, number> = { cash: 1, half: 2, third: 3 };

/** En fazla taksit: belge tablosu ve müşteri sayfası bunun üstünü okunur göstermiyor. */
export const EN_COK_TAKSIT = 24;

export type OdemeSatiri = {
  aciklama: string;
  /** YYYY-AA-GG ya da boş. */
  tarih: string;
  /** Kuruş. */
  tutar: number;
  /** Eski kayıtların tarih yerine geçen koşulu ("Sözleşme Onayıyla Ödenecektir"); yeni satırda yok. */
  kosul?: string;
};

/** Kayıtta tutulan biçim (crm_proposals / crm_contracts.payment_schedule). Alan adları değişmedi. */
export type TakvimSatiri = {
  sequence: number;
  label: string;
  due_date: string;
  trigger?: string;
  amount: number;
  percentage: number;
};

/** Toplamı `adet` parçaya eşit böler; artan kuruş SON parçaya eklenir. */
export function esitBol(toplam: number, adet: number): number[] {
  const t = Math.max(0, Math.round(toplam));
  const n = Math.max(1, Math.round(adet));
  const taban = Math.floor(t / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? t - taban * (n - 1) : taban));
}

/** n satırlık planın varsayılan açıklamaları (özel plan ve yeni satır da bunları kullanır). */
export function varsayilanAciklamalar(adet: number): string[] {
  const n = Math.max(1, Math.round(adet));
  if (n === 1) return ["Peşin Ödeme"];
  if (n === 2) return ["Ön Ödeme", "Teslim Öncesi"];
  if (n === 3) return ["Ön Ödeme", "Ara Ödeme", "Teslim Öncesi"];
  return Array.from({ length: n }, (_, i) => (i === 0 ? "Ön Ödeme" : i === n - 1 ? "Teslim Öncesi" : `${i}. Ara Ödeme`));
}

/** Hazır planı (ya da `ozelAdet` satırlık özel planı) toplamdan kurar; tarihler boş. */
export function hazirPlan(tur: OdemeTuru, toplam: number, ozelAdet = 2): OdemeSatiri[] {
  const adet = tur === "custom" ? Math.min(EN_COK_TAKSIT, Math.max(1, Math.round(ozelAdet))) : HAZIR_ADET[tur];
  const tutarlar = esitBol(toplam, adet);
  const aciklamalar = varsayilanAciklamalar(adet);
  return tutarlar.map((tutar, i) => ({ aciklama: aciklamalar[i], tarih: "", tutar }));
}

/**
 * Plan türü değişince: yeni planın satırları kurulur; AYNI SIRADAKİ satırın
 * girilmiş tarihi korunur (açıklama ve tutar yeni planın).
 */
export function planDegistir(onceki: readonly OdemeSatiri[], tur: OdemeTuru, toplam: number, ozelAdet?: number): OdemeSatiri[] {
  const yeni = hazirPlan(tur, toplam, ozelAdet ?? Math.max(2, onceki.length));
  return yeni.map((s, i) => ({ ...s, tarih: onceki[i]?.tarih ?? "" }));
}

/** Tutarları eşit dağıtır; açıklama, tarih ve koşul korunur. */
export function esitDagit(satirlar: readonly OdemeSatiri[], toplam: number): OdemeSatiri[] {
  if (!satirlar.length) return [];
  const tutarlar = esitBol(toplam, satirlar.length);
  return satirlar.map((s, i) => ({ ...s, tutar: tutarlar[i] }));
}

/** Sona boş tutarlı, tarihsiz bir satır ekler; öteki satırların tutarı DEĞİŞMEZ. */
export function satirEkle(satirlar: readonly OdemeSatiri[]): OdemeSatiri[] {
  if (satirlar.length >= EN_COK_TAKSIT) return [...satirlar];
  return [...satirlar, { aciklama: `${satirlar.length + 1}. Taksit`, tarih: "", tutar: 0 }];
}

/** Satırı siler; öteki satırların tutarı DEĞİŞMEZ (fark özetle görünür). Son satır silinmez. */
export function satirSil(satirlar: readonly OdemeSatiri[], sira: number): OdemeSatiri[] {
  if (satirlar.length <= 1) return [...satirlar];
  return satirlar.filter((_, i) => i !== sira);
}

/** Satır sayısı hazır planınkinden farklıysa plan özel olur. */
export function turuDuzelt(tur: OdemeTuru, adet: number): OdemeTuru {
  return tur !== "custom" && HAZIR_ADET[tur] !== adet ? "custom" : tur;
}

export const planToplami = (satirlar: readonly OdemeSatiri[]) => satirlar.reduce((t, s) => t + (Number.isFinite(s.tutar) ? Math.round(s.tutar) : 0), 0);

const gecerliTarih = (deger: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deger)) return false;
  const d = new Date(`${deger}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === deger;
};

export type PlanSorunu = { satir: number | null; alan: "tarih" | "tutar" | "aciklama" | "toplam" | "plan"; mesaj: string };

const etiket = (s: OdemeSatiri, i: number) => `${i + 1}. taksit${s.aciklama.trim() ? ` (${s.aciklama.trim()})` : ""}`;

/** Kaydı engelleyen sorunlar; boşsa kayıt yapılabilir. Ekran ve sunucu aynı listeyi kullanır. */
export function planSorunlari(satirlar: readonly OdemeSatiri[], toplam: number): PlanSorunu[] {
  const sorunlar: PlanSorunu[] = [];
  if (!satirlar.length) return [{ satir: null, alan: "plan", mesaj: "En az bir taksit girin." }];
  if (satirlar.length > EN_COK_TAKSIT) sorunlar.push({ satir: null, alan: "plan", mesaj: `En fazla ${EN_COK_TAKSIT} taksit girilebilir.` });
  satirlar.forEach((s, i) => {
    if (s.aciklama.length > 80) sorunlar.push({ satir: i, alan: "aciklama", mesaj: `${etiket(s, i)}: açıklama en fazla 80 karakter olabilir.` });
    if (s.tarih && !gecerliTarih(s.tarih)) sorunlar.push({ satir: i, alan: "tarih", mesaj: `${etiket(s, i)}: geçerli bir tarih seçin.` });
    else if (!s.tarih && !s.kosul?.trim()) sorunlar.push({ satir: i, alan: "tarih", mesaj: `${etiket(s, i)}: tarih girin.` });
    /* Tutarı sıfır kayıtta (ücretsiz iş) taksit de sıfır olabilir; aksi halde her taksit sıfırdan büyük. */
    if (!Number.isInteger(s.tutar) || s.tutar < 0 || (s.tutar === 0 && toplam > 0)) sorunlar.push({ satir: i, alan: "tutar", mesaj: `${etiket(s, i)}: tutar sıfırdan büyük olmalı.` });
  });
  const fark = Math.max(0, Math.round(toplam)) - planToplami(satirlar);
  if (fark !== 0) sorunlar.push({ satir: null, alan: "toplam", mesaj: fark > 0 ? "Taksitler toplamı ödenecek toplamdan az; kalan farkı dağıtın." : "Taksitler toplamı ödenecek toplamı aşıyor." });
  return sorunlar;
}

const yuzde = (tutar: number, toplam: number) => (toplam > 0 ? Number(((tutar / toplam) * 100).toFixed(2)) : 0);

/** Ekran satırlarını kayıt biçimine çevirir. */
export function takvimeCevir(satirlar: readonly OdemeSatiri[], toplam: number): TakvimSatiri[] {
  return satirlar.map((s, i) => ({
    sequence: i + 1,
    label: s.aciklama.trim(),
    due_date: s.tarih,
    ...(s.kosul && !s.tarih ? { trigger: s.kosul } : {}),
    amount: Math.round(s.tutar),
    percentage: yuzde(Math.round(s.tutar), toplam),
  }));
}

/** Kayıtlı takvimi ekran satırlarına çevirir (bozuk girdide boş liste). Açıklama olduğu gibi korunur. */
export function takvimdenSatirlar(deger: unknown): OdemeSatiri[] {
  if (!Array.isArray(deger)) return [];
  return deger.map((ham) => {
    const r = (ham ?? {}) as Partial<TakvimSatiri>;
    const tarih = String(r.due_date ?? "").trim();
    const kosul = String(r.trigger ?? "").trim();
    return {
      aciklama: String(r.label ?? ""),
      tarih: gecerliTarih(tarih) ? tarih : "",
      tutar: Math.max(0, Math.round(Number(r.amount ?? 0)) || 0),
      ...(kosul ? { kosul } : {}),
    };
  });
}

/** Kayıtlı plan türü; bilinmiyorsa satır sayısından çıkarılır. */
export function kayitliTur(tur: unknown, adet: number): OdemeTuru {
  if (odemeTuruMu(tur)) return turuDuzelt(tur, adet);
  if (adet === 1) return "cash";
  return "custom";
}

/** Planın tek satırlık metni (payment_plan / payment_plan_text). */
export function planMetni(tur: OdemeTuru, satirlar: readonly OdemeSatiri[]): string {
  const parcalar = satirlar.map((s, i) => s.aciklama.trim() || `${i + 1}. taksit`);
  return `${PLAN_ADLARI[tur]}: ${parcalar.join(" · ")}`.slice(0, 500);
}

/** Detay tablosundaki açıklama: boşsa "—"; eski kayıtlarda bütün plan metnini taşıyan uzun ad kısaltılır. */
export function aciklamaGoster(deger: unknown): string {
  const metin = String(deger ?? "").trim().replace(/\s+/g, " ");
  if (!metin) return "—";
  return metin.length <= 60 ? metin : `${metin.slice(0, 57)}…`;
}

/**
 * Sunucu girişi: formdan gelen JSON'u okur, kayıt biçimine çevirir ve
 * kuralları uygular. Hata metni ya da kaydedilecek takvim döner.
 * Ölçekleme YOK: toplamı tutmayan plan reddedilir.
 */
export function gelenPlaniDogrula(hamTur: unknown, hamTakvim: string, toplam: number): { hata: string } | { tur: OdemeTuru; takvim: TakvimSatiri[]; metin: string } {
  let ham: unknown;
  try { ham = JSON.parse(hamTakvim || "[]"); } catch { return { hata: "Ödeme planı okunamadı. Sayfayı yenileyip yeniden deneyin." }; }
  if (!Array.isArray(ham)) return { hata: "Ödeme planı okunamadı. Sayfayı yenileyip yeniden deneyin." };
  const satirlar = takvimdenSatirlar(ham);
  /* Tarih alanı dolu ama geçersizse takvimdenSatirlar onu boşaltıyor; sunucu bunu "tarih eksik" diye değil "geçersiz" diye söylesin. */
  const gecersiz = ham.findIndex((r) => { const d = String((r as Partial<TakvimSatiri>)?.due_date ?? "").trim(); return d && !gecerliTarih(d); });
  if (gecersiz >= 0) return { hata: `${gecersiz + 1}. taksit: geçerli bir tarih seçin.` };
  const sorun = planSorunlari(satirlar, toplam)[0];
  if (sorun) return { hata: sorun.mesaj };
  const tur = odemeTuruMu(hamTur) ? turuDuzelt(hamTur, satirlar.length) : kayitliTur(null, satirlar.length);
  return { tur, takvim: takvimeCevir(satirlar, toplam), metin: planMetni(tur, satirlar) };
}

/**
 * Kaydın TUTARI değişince plan yeni toplama taşınır: açıklama, tarih ve
 * koşul korunur. Hazır planda (satır sayısı planınkiyle aynıysa) tutarlar
 * yeniden eşit dağıtılır; özel planda eski oranlar korunur, artan kuruş
 * son takside.
 */
export function yeniToplamaTasi(satirlar: readonly OdemeSatiri[], tur: OdemeTuru, toplam: number): OdemeSatiri[] {
  if (!satirlar.length) return hazirPlan(tur === "custom" ? "cash" : tur, toplam);
  if (tur !== "custom" && HAZIR_ADET[tur] === satirlar.length) return esitDagit(satirlar, toplam);
  const eski = planToplami(satirlar);
  if (eski <= 0) return esitDagit(satirlar, toplam);
  const t = Math.max(0, Math.round(toplam));
  const tutarlar = satirlar.map((s) => Math.floor((t * Math.max(0, s.tutar)) / eski));
  tutarlar[tutarlar.length - 1] += t - tutarlar.reduce((a, b) => a + b, 0);
  return satirlar.map((s, i) => ({ ...s, tutar: tutarlar[i] }));
}
