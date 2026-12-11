import { cookies } from "next/headers";
import { ERISIM_KAPALI_ADRESI } from "@/lib/panel-context";

// Panel işlemlerinin sonucunu kullanıcıya ulaştırır.
//
// Hata: Üretimde Next.js, sunucu işleminde fırlatılan hatanın mesajını
// güvenlik gereği gizler; kullanıcı yalnızca genel hata ekranını görüyordu ve
// "Tahsilat açık cari bakiyesini aşamaz" gibi Türkçe açıklamalar hiç
// ulaşmıyordu. Bu yardımcı hatayı yakalar, mesajı kısa ömürlü bir çereze
// yazar ve kullanıcıyı bulunduğu sayfada bırakır.
//
// Başarı: successMessage verilirse işlem bitince (ya da başarılı bir
// yönlendirmeyle) "Talep sisteme girildi" gibi mesaj ayrı bir çereze yazılır.
// Panel iki mesajı da bildirim olarak gösterir (app/panel/flash-toast.tsx);
// başarıda açık giriş penceresi kendiliğinden kapanır. Mesajlar URL'ye
// yazılmadığı için dışarıdan sahte mesaj enjekte edilemez.
//
// Next'in kontrol akışı sinyalleri (redirect, notFound…) "digest" taşır;
// onlara dokunulmaz, aynen yeniden fırlatılır.

export const FLASH_COOKIE = "arvo_flash";
export const FLASH_OK_COOKIE = "arvo_flash_ok";

/*
  İŞLEM SONUCU ÇEREZİ (11.12.2026; app/panel/components/islem-sonucu.ts).
  Bildirim çerezlerinden AYRI ve her sonuçta yazılır: "b1" başarı + mesaj
  (çekmece kapanacak), "b0" mesajsız başarı (çekmece açık kalır), "h" hata.
  Bildirimi FlashToast okuyup siliyor ve göstermesi gecikebiliyor ya da
  başka bir sekmede tüketilebiliyor; çekmecenin çift kayıt kilidi eskiden
  ona bakıyordu ve 2,5 sn içinde bir şey görmezse kilidi kaldırıyordu:
  kayıt başarılı olduğu hâlde bildirim kaybolunca ya da geç gelince
  çekmece açık ve kilitsiz kalıyor, ikinci tıklama ikinci kaydı açıyordu.
  Bu çerez işlemin yanıtıyla birlikte gelir ve yalnızca kilit okur.
*/
export const ISLEM_COOKIE = "arvo_islem";

/*
  "Mesajlı başarı" parametreden değil, işlem boyunca başarı mesajı YAZILDI
  MI'dan: bazı işlemler mesajı sonucuna göre kendisi yazıyor
  (createOpportunity → flashSuccess, "hatırlatıcı eklendi mi"). İlk sürüm
  parametreye bakıyordu; bildirim kaybolunca CRM "Yeni talep" çekmecesi
  "mesajsız başarı" sanılıp açık ve kilitsiz kalıyordu (gerçek uygulamada
  ölçüldü). Sunucu işleminde cookies() yazılanı da okuyor.
*/
async function basariMesajiYazildi() {
  return Boolean((await cookies()).get(FLASH_OK_COOKIE)?.value);
}

async function islemSonucunuYaz(sonuc: "b1" | "b0" | "h") {
  (await cookies()).set(ISLEM_COOKIE, sonuc, cookieOptions());
}

const cookieOptions = () => ({
  path: "/",
  maxAge: 60,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
});

function isControlFlowSignal(error: unknown) {
  return Boolean(
    error && typeof error === "object" && "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string",
  );
}

function isRedirectSignal(error: unknown) {
  return isControlFlowSignal(error) && String((error as { digest: string }).digest).startsWith("NEXT_REDIRECT");
}

/**
 * Hata bildirimi bırakır (runPanelAction dışındaki işlemler için: route
 * handler'lar kendi yönlendirmesini yapıyor ve sarmalayıcıdan geçmiyor).
 */
export async function flashError(message: string) {
  (await cookies()).set(FLASH_COOKIE, encodeURIComponent(message.slice(0, 200)), cookieOptions());
}

/** Başarı bildirimi bırakır (runPanelAction dışındaki işlemler için). */
export async function flashSuccess(message: string) {
  (await cookies()).set(FLASH_OK_COOKIE, encodeURIComponent(message.slice(0, 200)), cookieOptions());
}

/*
  DURUM DÖNDÜREN FORM İŞLEMLERİ (useActionState) İÇİN SONUÇ ÇEREZİ
  (11.12.2026). Bu işlemler hatayı fırlatmıyor, `{ error }` döndürüyor;
  runPanelAction'dan geçmedikleri için sonuç çerezi yazılmıyordu.
  Çekmece kilidi sonucu göremeyince 2,5 sn bekleyip kilidi kaldırıyordu:
  hatada formdaki değerler geri yazılmıyor (React formu sıfırlamıştı;
  Teklif oluştur çekmecesinde başlık ve kapsam boşalıyordu), başarıda
  bildirim kaybolursa çekmece açık ve kilitsiz kalıyordu (Panele davet
  et: ikinci tıklama ikinci daveti gönderiyordu). Dönüş değeri ve
  bildirim değişmez; yalnızca sonuç çerezi yazılır.
*/
export async function runFormStateAction<S>(action: () => Promise<S>, hataMi: (durum: S) => boolean): Promise<S> {
  try {
    const durum = await action();
    await islemSonucunuYaz(hataMi(durum) ? "h" : (await basariMesajiYazildi()) ? "b1" : "b0");
    return durum;
  } catch (error) {
    if (isRedirectSignal(error)) {
      const kilit = String((error as { digest?: unknown }).digest ?? "").includes(ERISIM_KAPALI_ADRESI);
      await islemSonucunuYaz(kilit ? "h" : (await basariMesajiYazildi()) ? "b1" : "b0");
    } else if (!isControlFlowSignal(error)) {
      await islemSonucunuYaz("h");
    }
    throw error;
  }
}

export async function runPanelAction<T>(action: () => Promise<T>, successMessage?: string): Promise<T | undefined> {
  try {
    const result = await action();
    if (successMessage) await flashSuccess(successMessage);
    await islemSonucunuYaz((await basariMesajiYazildi()) ? "b1" : "b0");
    return result;
  } catch (error) {
    if (isControlFlowSignal(error)) {
      // İşlem başarıyla bitip başka sayfaya yönlendiriyorsa da başarıdır
      /* Kilit ekranına yönlendirme başarı DEĞİL: erişimi kapalı kurumda
         işlem hiç yapılmadı (lib/panel-context getPanelContext). */
      const kilit = String((error as { digest?: unknown }).digest ?? "").includes(ERISIM_KAPALI_ADRESI);
      if (successMessage && isRedirectSignal(error) && !kilit) await flashSuccess(successMessage);
      if (isRedirectSignal(error)) await islemSonucunuYaz(kilit ? "h" : (await basariMesajiYazildi()) ? "b1" : "b0");
      throw error;
    }
    console.error("[panel-action]", error);
    const message = error instanceof Error && error.message
      ? error.message
      : "İşlem tamamlanamadı. Lütfen tekrar deneyin.";
    const store = await cookies();
    store.delete(FLASH_OK_COOKIE);
    store.set(FLASH_COOKIE, encodeURIComponent(message.slice(0, 400)), cookieOptions());
    await islemSonucunuYaz("h");
    return undefined;
  }
}
