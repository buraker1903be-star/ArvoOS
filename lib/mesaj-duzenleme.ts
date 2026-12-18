/*
  MÜŞTERİ MESAJINI DÜZENLEME PENCERESİ (07.12.2026).

  Personel kendi mesajını İLK gönderimden itibaren 5 dakika içinde
  düzenleyebilir ya da silebilir. Asıl karar veritabanında
  (edit_/delete_customer_file_message, veritabanının saatiyle; düzenleme
  süreyi sıfırlamaz). Buradaki hesap yalnızca ekranın ⋯ menüsünü ne zaman
  göstereceğini ve kalan süreyi söylüyor; iki tarafın süresi aynı sabitten.
*/
export const DEGISTIRME_SURESI_MS = 5 * 60 * 1000;

/** Kalan süre "4:07" biçiminde; süre dolduysa ya da damga okunamıyorsa null. */
export function kalanSure(createdAt: string, simdi: number): string | null {
  /* Tarayıcının saati veritabanınınkinden geri olabiliyor: aday ölçümünde
     yeni mesaj "5:01 kaldı" gösterdi (07.12.2026). Pencereden uzun süre
     yazılmaz; üst sınır 5:00. */
  const kalan = Math.min(new Date(createdAt).getTime() + DEGISTIRME_SURESI_MS - simdi, DEGISTIRME_SURESI_MS);
  if (!(kalan > 0)) return null;
  const sn = Math.ceil(kalan / 1000);
  return `${Math.floor(sn / 60)}:${String(sn % 60).padStart(2, "0")}`;
}
