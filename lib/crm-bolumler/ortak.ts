/*
  DETAY SAYFALARININ BÖLÜM DÜZENLEMESİ (02.12.2026). Saf modül; testi
  tests/unit/crm-bolumler.test.ts.

  Talep, teklif ve sözleşme detayında her bölümün başlığında tek bir
  kalem var; kalem yalnızca o bölümün alanlarını taşıyan bir çekmece
  açıyor. SUNUCU da aynı listeye bakıyor: bölümün izinli alanları dışında
  bir alan gönderilirse istek REDDEDİLİR (sessizce atlanmaz) — oturum
  jetonu tarayıcıda, formu elle değiştiren biri "kapsam" çekmecesinden
  tutarı ya da temsilciyi yazmaya çalışabilir (AGENTS.md: RLS kimin
  yazabileceğini söyler, neyi yazabileceğini söylemez).

  Bölüm tanımları kayıt türü başına ayrı dosyada (talep.ts, teklif.ts,
  sozlesme.ts); sayfa kalemi gösterip göstermeyeceğine ve sunucu isteği
  kabul edip etmeyeceğine AYNI işlevle karar veriyor.
*/

export type BolumTanimi = {
  /** Çekmece başlığı ve bölüm kartının başlığı. */
  baslik: string;
  /** Bu bölümün çekmecesinden gelebilecek form alanları. */
  alanlar: readonly string[];
};

/** Formun çerçeve alanları: hangi kayıt, hangi bölüm. Bölüm alanı sayılmaz. */
export const CERCEVE_ALANLARI = new Set(["kayit_id", "bolum"]);

/** React/Next'in kendi gizli alanları ($ACTION_ID_…, $ACTION_REF_… gibi). */
const cerceveMi = (ad: string) => CERCEVE_ALANLARI.has(ad) || ad.startsWith("$ACTION");

export type BolumGirdisi = { alanlar: Map<string, string>; reddedilen: string[] };

/**
 * Formdan yalnızca bölümün izinli alanlarını çıkarır. İzinsiz alan
 * gönderildiyse `reddedilen` dolu döner; çağıran isteği reddeder.
 * Değerler metin; dosya alanı kabul edilmez.
 */
export function bolumGirdisi(tanim: BolumTanimi, girdiler: Iterable<[string, FormDataEntryValue | string]>): BolumGirdisi {
  const izinli = new Set(tanim.alanlar);
  const alanlar = new Map<string, string>();
  const reddedilen: string[] = [];
  for (const [ad, deger] of girdiler) {
    if (cerceveMi(ad)) continue;
    if (!izinli.has(ad) || typeof deger !== "string") { reddedilen.push(ad); continue; }
    alanlar.set(ad, deger);
  }
  return { alanlar, reddedilen: [...new Set(reddedilen)] };
}

export function bolumHatasi(baslik: string, reddedilen: string[]): string {
  return `“${baslik}” bölümünde değiştirilemeyen alan gönderildi (${reddedilen.join(", ")}). Sayfayı yenileyip yeniden deneyin.`;
}
