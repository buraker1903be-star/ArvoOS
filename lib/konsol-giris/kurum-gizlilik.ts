/*
  GİRİŞ EKRANLARINDA GİZLİLİK BAĞLANTISI (30.11.2026, kurum sahibinin kararı).

  Saf modül; testi tests/unit/kurum-gizlilik.test.ts.

  - Paylaşılan ArvoOS alanında (app.arvo-os.com): ArvoOS'un gizlilik ve
    KVKK metni, eskisi gibi.
  - Kurumun kendi alan adında: YALNIZCA kurum için doğrulanmış bir
    gizlilik adresi varsa o. Yoksa bağlantı GİZLENİR.

  Neden gizleniyor: kurumun alanında açılan ekran kurumun ekranı;
  "Gizlilik ve KVKK" yazıp ArvoOS'un metnine götürmek kullanıcıya veri
  sorumlusunun ArvoOS olduğunu söylüyor, oysa sorumlu kurum. Bugün
  organizations tablosunda doğrulanmış bir gizlilik adresi YOK (website_url
  var ama gizlilik metni değil ve doğrulanmıyor); bunun için yeni bir ayar
  alanı da bilerek açılmadı. Bir gün böyle bir kaynak gelirse çağıran onu
  `kurumAdresi` olarak verir, karar burada değişmez.

  Doğrulanmış adres bile https değilse gösterilmez: giriş ekranından
  şifresiz bir adrese bağlantı vermek istemiyoruz.
*/
export const ARVOOS_GIZLILIK_ADRESI = "https://arvo-os.com/gizlilik";

export function gizlilikBaglantisi(girdi: { ozelAlan: boolean; kurumAdresi?: string | null }): string | null {
  if (!girdi.ozelAlan) return ARVOOS_GIZLILIK_ADRESI;
  const adres = girdi.kurumAdresi?.trim();
  if (!adres) return null;
  try {
    return new URL(adres).protocol === "https:" ? adres : null;
  } catch {
    return null;
  }
}
