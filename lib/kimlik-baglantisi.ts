/*
  KİMLİK E-POSTASI BAĞLANTISI (16.10.2026) — saf modül.

  Davet ve şifre yenileme e-postalarındaki bağlantı. Eskiden düğme önce
  Supabase'in /auth/v1/verify adresine gidiyordu; davet (implicit akış)
  oturumu adresin #… kısmına koyup dönüyor, sunucuda çalışan
  /auth/callback o kısmı göremiyor ve davetli "bağlantı süresi dolmuş"
  ekranına düşüyordu. Şifre yenilemede (PKCE) ise bağlantı yalnızca
  isteği yapan tarayıcıda açılabiliyordu: bilgisayarda istenip telefonda
  açılan e-posta çalışmıyordu.

  Supabase'in sunucu taraflı uygulamalar için önerdiği yol: e-posta
  doğrudan uygulamanın /auth/callback adresine token_hash ve type ile
  gelir, doğrulamayı sunucu yapar (verifyOtp) — cihaz ve akış türünden
  bağımsız. Kanca (supabase/functions/send-auth-email) bu modülün
  kuralıyla bağlantı kurar; Deno ile Node arasında kod paylaşılmadığı
  için orada bir kopyası var ve birim testi ikisini aynı örneklerle
  sınıyor (tests/unit/kimlik-baglantisi.test.ts).
*/

/** verifyOtp'nin token_hash ile kabul ettiği türler. */
export const BAGLANTI_TURLERI = ["invite", "recovery", "magiclink", "signup", "email"] as const;
export type BaglantiTuru = (typeof BAGLANTI_TURLERI)[number];

/**
 * E-postadaki bağlantı. redirect_to uygulamanın /auth/callback adresi
 * değilse (ya da çözülemiyorsa) null döner: çağıran Supabase'in kendi
 * doğrulama adresine geri düşer. redirect_to'nun izinli adres olduğunu
 * Supabase kancayı çağırmadan önce denetliyor.
 */
export function dogrudanBaglanti(redirectTo: string | undefined | null, tokenHash: string | undefined | null, tur: string): string | null {
  if (!redirectTo || !tokenHash || !(BAGLANTI_TURLERI as readonly string[]).includes(tur)) return null;
  let hedef: URL;
  try { hedef = new URL(redirectTo); } catch { return null; }
  if (hedef.protocol !== "https:" || hedef.pathname !== "/auth/callback") return null;
  hedef.searchParams.set("token_hash", tokenHash);
  hedef.searchParams.set("type", tur);
  return hedef.toString();
}

/*
  BAĞLANTI KURUMUN ALAN ADINA (18.12.2026, kurum sahibinin tarifi:
  "Parola sıfırlama bağlantısı kullanıcıyı kendi kurum alan adına
  döndürsün").

  Supabase, istenen dönüş adresini (redirect_to) izinli adres listesine
  göre denetliyor; listede olmayan bir adres sessizce site_url'e
  (app.arvo-os.com) düşüyor. Kurumun alan adından "Şifremi unuttum"
  diyen kişi bu yüzden e-postadaki bağlantıyla paylaşılan adrese
  iniyor, kurumunun markası yerine ArvoOS'u görüyor ve yeni şifreyle
  oraya giriş yapıyordu; paylaşılan adresten isteyen kişi de kurumunun
  adresine hiç dönmüyordu.

  Kural: dönüş adresi bir PLATFORM konağıysa ve kişinin kurumunun
  doğrulanmış alan adı varsa, konak kurumun alan adıyla değiştirilir
  (yol ve sorgu korunur). Dönüş adresi zaten bir kurumun alan adıysa
  dokunulmaz — birden çok kurumdaki biri hangi kurumun adresinden
  istediyse oraya döner. Bağlantı doğrudan uygulamaya gittiği için
  (dogrudanBaglanti) Supabase'in izin listesi bu adımda devrede değil;
  jeton yine yalnızca "Devam et"te ve sunucuda harcanır.

  Kancada (supabase/functions/send-auth-email) bir kopyası var; birim
  testi ikisini aynı örneklerle sınıyor.
*/
export const PLATFORM_KIMLIK_KONAKLARI: readonly string[] = ["app.arvo-os.com"];

const ALAN_ADI = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

export function kurumAlanAdinaYonelt(redirectTo: string | undefined | null, alanAdi: string | undefined | null, platformKonaklari: readonly string[] = PLATFORM_KIMLIK_KONAKLARI): string | undefined | null {
  const alan = (alanAdi ?? "").trim().toLowerCase();
  if (!redirectTo || !ALAN_ADI.test(alan)) return redirectTo;
  let hedef: URL;
  try { hedef = new URL(redirectTo); } catch { return redirectTo; }
  if (!platformKonaklari.includes(hedef.hostname.toLowerCase())) return redirectTo;
  hedef.hostname = alan;
  return hedef.toString();
}
