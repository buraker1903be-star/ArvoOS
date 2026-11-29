/*
  SUNUCUNUN ÇAĞIRACAĞI ADRES GENEL Mİ — SAF VE TEK YERDE.

  Kuralı posta imzasının logo adresi getirdi (lib/posta-imza.ts,
  10.10.2026): adres kurum ayarlarından geliyor, SUNUCU onu indiriyor
  ve indirdiğini postaya gömüyordu. Yani kurumu yöneten birine,
  sunucunun ağından bir şey çekip kendi postasına koyma yolu açıktı
  (bulut üst verisi 169.254.169.254, iç ağdaki bir servis).

  29.11.2026'da ikinci bir çağıran çıktı: panelden tanımlanan ürünün
  köprü adresi (lib/urun-koprusu.ts). Aynı kural, aynı sebep — bu
  yüzden mantık buraya alındı; posta tarafı `logoAdresiUygunMu` adını
  koruyarak buradan okuyor. Kuralı ikinci kez yazmak, birini düzeltip
  ötekini unutmanın en kısa yoluydu (AGENTS.md: kopya mantık yazılmaz).

  Veritabanı tarafında aynı kural düzenli ifadeyle duruyor
  (platform_urunleri_kopru_adresi_check); ikisinin ayrışmasını
  tests/unit/genel-adres.test.ts yakalıyor.

  Saf: ağ yok, Next yok.
*/

/* Genel DNS'te karşılığı olmayan son ekler: ağ içinde çözülüyorlar. */
const OZEL_ADLAR = /(^|\.)(localhost|local|internal|intranet|home|lan)$/i;

/**
 * Yalnızca https ve genel alan adı: IP yazılamıyor, localhost ve iç
 * alan adları reddediliyor.
 *
 * "Genel" burada "DNS'te herkesin çözebildiği bir ad" demek; adresin
 * ARKASINDA ne olduğunu söylemiyor. Sunucudan çağrılacak bir adres
 * için gereken en alçak kapı bu.
 */
export function genelHttpsAdresMi(ham: string | null | undefined): boolean {
  const sade = (ham ?? "").trim();
  if (!sade) return false;
  let adres: URL;
  try {
    adres = new URL(sade);
  } catch {
    return false;
  }
  if (adres.protocol !== "https:") return false;
  const makine = adres.hostname.replace(/^\[|\]$/g, "");
  if (!makine.includes(".") || OZEL_ADLAR.test(makine)) return false;
  /* IP yazılmış: 169.254.169.254 ve 10.x gibi iç adresler bu kapıdan
     geçmesin diye sayısal ve altıgen gösterimlerin tamamı reddediliyor. */
  if (/^[0-9.]+$/.test(makine) || makine.includes(":")) return false;
  return true;
}
