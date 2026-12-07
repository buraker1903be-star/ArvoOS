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
  const kalan = new Date(createdAt).getTime() + DEGISTIRME_SURESI_MS - simdi;
  if (!(kalan > 0)) return null;
  const sn = Math.ceil(kalan / 1000);
  return `${Math.floor(sn / 60)}:${String(sn % 60).padStart(2, "0")}`;
}
