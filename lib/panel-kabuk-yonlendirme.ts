/*
  PANEL KABUĞUNUN YÖNLENDİRME KARARI — TEK YERDE VE SAF (13.12.2026).

  React #310 ("Rendered more hooks than during the previous render").
  `app/panel/loading.tsx` bütün panel sayfalarını tek bir Suspense
  sınırına alıyor. Sayfa `redirect()` çağırdığında yanıt iskeletle akmaya
  çoktan başlamış oluyor; yönlendirme HTTP 307 değil, akışın içinde bir
  işaret olarak gidiyor. DOĞRUDAN AÇILIŞTA (adres çubuğu, yenileme) Next
  16.2.6'nın AppRouter'ı hidrasyon sırasında bu işareti alıp #310 atıyordu:
  kullanıcı ~1,4 sn "This page couldn't load" görüyor, sonra meta yenileme
  tam sayfa yükleyip hedefe geçiyordu. Panel içinden geçişte (router.push)
  sorun yoktu. Ölçüm: ~/kanit/arvoos-346/react-310 (r1–r6).

  Etkilenen koşullu yönlendirmeler:
    /panel/onboarding    → kurulum yetkisi yoksa ya da kurulum bittiyse /panel
    /panel/erisim-kapali → kurum kilitli değilse /panel
    her panel sayfası    → kurum kilitliyse /panel/erisim-kapali
                           (lib/panel-context getPanelContext; kilitli
                           kurumun HER sayfası aynı hatayı veriyordu)

  Karar artık panel YERLEŞİMİNDE de veriliyor: `app/panel/layout.tsx`
  sınırın ÜSTÜNDE, yani oradaki `redirect()` gerçek 307 üretiyor. Yerleşim
  bulunulan yolu ara katmanın yazdığı `x-arvo-yol` başlığından okuyor
  (lib/supabase/proxy.ts). Sayfalardaki denetimler SİLİNMEDİ: panel içi
  geçişte yerleşim yeniden çizilmiyor, karar orada sayfadan geliyor (ve o
  yol temiz çalışıyor); başlık bir sebeple gelmezse de sayfa yine doğru
  yere gönderiyor — yalnızca yumuşak.

  Koşulsuz eski adresler (/panel/hr/activity, /panel/ekip, /panel/banking,
  /panel/hr/confidentiality) next.config.ts → redirects()'te; orası
  render'dan önce çalışıyor.
*/

/** Ara katmanın bulunulan yolu yerleşime taşıdığı istek başlığı. */
export const PANEL_YOL_BASLIGI = "x-arvo-yol";

export const KURULUM_ADRESI = "/panel/onboarding";
const KILIT_ADRESI = "/panel/erisim-kapali";

/*
  Kurum kilitliyken de açık kalan yollar: kilit ekranının kendisi ve
  kurum sahibinin ödeyip erişimi geri açtırabileceği abonelik ekranları
  (bu sayfalar getPanelContextErisimdenBagimsiz kullanıyor). Sözleşmelerim:
  kullanıcının imzaladığı belgeleri kilitliyken de görebilmesi için.
*/
const KILITLIYKEN_ACIK = [KILIT_ADRESI, "/panel/billing", "/panel/sozlesmelerim"];

function altindaMi(yol: string, kok: string) {
  return yol === kok || yol.startsWith(`${kok}/`);
}

/** Sondaki eğik çizgiyi atar; başlık yoksa ya da panel dışıysa null. */
export function panelYolu(ham: string | null | undefined): string | null {
  if (!ham) return null;
  const yol = ham.replace(/\/+$/, "") || "/";
  return altindaMi(yol, "/panel") ? yol : null;
}

export type KabukDurumu = {
  yol: string | null;
  erisimKapali: boolean;
  /** Kurulum ekranı için; yalnızca yol KURULUM_ADRESI iken sorulur. */
  kurulum?: { yetkili: boolean; tamamlandi: boolean };
};

/**
 * Yerleşimin yönlendireceği adres; yönlendirme yoksa null. Kurulum
 * durumu yalnızca kurulum ekranında gerekir (yerleşim onu yalnızca o
 * zaman okur): `kurulumGerekli` ile sorulur.
 */
export function kabukYonlendirmesi(d: KabukDurumu): string | null {
  const yol = panelYolu(d.yol);
  if (!yol) return null;
  if (d.erisimKapali) {
    return KILITLIYKEN_ACIK.some((k) => altindaMi(yol, k)) ? null : KILIT_ADRESI;
  }
  if (yol === KILIT_ADRESI) return "/panel";
  if (yol === KURULUM_ADRESI && d.kurulum && (!d.kurulum.yetkili || d.kurulum.tamamlandi)) return "/panel";
  return null;
}

/** Yerleşim kurulum durumunu okumalı mı (fazladan sorgu yalnızca orada). */
export function kurulumGerekli(hamYol: string | null | undefined, erisimKapali: boolean): boolean {
  return !erisimKapali && panelYolu(hamYol) === KURULUM_ADRESI;
}
