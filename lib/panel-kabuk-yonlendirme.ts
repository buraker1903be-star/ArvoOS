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

/*
  MODÜL KAPISI DA SINIRIN ÜSTÜNDE (13.12.2026, #310 taraması).

  Kurumda kapalı modülün sayfası ya da rolde yeteneği olmayan bölüm
  /panel/modul-kapali'ye yönleniyor (lib/modul-kapisi.ts). O yönlendirme
  sayfada (ya da alt yerleşimde) çağrılıyordu, yani Suspense sınırının
  ALTINDA: doğrudan açılışta ve yenilemede #310 ve "This page couldn't
  load". Önizlemede ölçüldü: Analitik (bütün roller; modül tohumda
  kapalı), Mesajlar, Destek, ve paketinde CRM/Operasyon/İK/Belgeler/
  Raporlama olmayan kurumların o sayfaları.

  Bu tablo sayfalardaki kapıların AYNISI — yeni ölçüt değil: aynı yol, aynı
  modül kodu, aynı koşul, aynı sıra. Sıra önemli: alt yerleşim rol
  kapısını (assertModuleAccess) sayfanın modül kapısından ÖNCE uyguluyor;
  rol kapısından geçemeyen kullanıcı bugün o kapının ekranını görüyor ve
  bu tablo onu DEĞİŞTİRMEZ (`rolOncesi` yalnızca Analitik'te: orada modül
  kapısı rol kapısından önce). Sayfadaki çağrılar panel içi geçiş için
  yerinde; bu tablo yalnızca doğrudan açılışı gerçek 307'ye çeviriyor.
  Sayfaya yeni bir modulGerek eklerken buraya da satır ekleyin; birim
  testi sayfa dosyalarındaki çağrılarla tabloyu karşılaştırıyor.
*/
const U = "[0-9a-f-]{36}";
type ModulKapisi = {
  desen: RegExp;
  /** Ekranda yazacak bölüm (modul-kapali?modul=). */
  kod: string;
  /** Rol kapısının bakacağı yol (alt yerleşimin assertModuleAccess'i); yerleşimi rol kapısı olmayan bölümde yok. */
  rolYolu?: string;
  acik: (moduller: ReadonlySet<string>) => boolean;
  yetki?: (d: ModulKapisiDurumu) => boolean;
  /** Modül kapısı rol kapısından önce mi (Analitik yerleşimi). */
  rolOncesi?: boolean;
  /** Bu kapıdan önce aşılması gereken başka bir kapı (Finans erişim kartı). */
  onKosul?: (d: ModulKapisiDurumu) => boolean;
  /** Rol/kişi kapısından geçemeyen de buradan "yetki yok" ekranına (yerleşimin fırlatmasına bırakılmaz). */
  rolEkrani?: boolean;
};
const var_ = (kod: string) => (m: ReadonlySet<string>) => m.has(kod);
export const MODUL_KAPILARI: readonly ModulKapisi[] = [
  { desen: /^\/panel\/analitik(\/.*)?$/, kod: "analitik", rolYolu: "/panel/analitik", acik: var_("analitik"), rolOncesi: true,
    yetki: (d) => d.izin("analitik.gor") || d.izin("analitik.yonet") },
  /* Ayarlar → Analitik Kurulumu (17.12.2026): Analitik yerleşiminin sırası, yetki yonet. */
  { desen: /^\/panel\/settings\/analitik-kurulumu$/, kod: "analitik", rolYolu: "/panel/analitik", acik: var_("analitik"), rolOncesi: true,
    yetki: (d) => d.izin("analitik.yonet") },
  /* Mesajlar kodu normalleştiriyor (app/panel/messages/page.tsx). */
  { desen: /^\/panel\/messages$/, kod: "messages",
    acik: (m) => [...m].some((k) => k.replaceAll("-", "_").toLowerCase() === "messages") },
  { desen: /^\/panel\/support$/, kod: "support", acik: var_("support") },
  { desen: new RegExp(`^/panel/crm(/(genel-bakis|contracts|proposals|contract-templates))?$`), kod: "crm", rolYolu: "/panel/crm", acik: var_("crm") },
  { desen: new RegExp(`^/panel/crm/(contracts|proposals|requests|musteri)/${U}$`, "i"), kod: "crm", rolYolu: "/panel/crm", acik: var_("crm") },
  { desen: new RegExp(`^/panel/crm/proposals/${U}/revisions$`, "i"), kod: "crm", rolYolu: "/panel/crm", acik: var_("crm") },
  /* Arşiv (eski Belge Merkezi, 17.12.2026) "documents YA DA crm" istiyor;
     menü de aynı kuralla (panel-navigation-config acanKodlar). pdf/önizleme
     kapısız (yükleyici kendi denetliyor). Eski /panel/documents adresleri
     ara katmanda buraya yönleniyor (lib/arsiv-adresleri.ts). */
  /* 17.12.2026 kabulü: Arşiv yetkisi kapalı kişi (rol ya da kişi düzeyinde) doğrudan
     adreste yerleşimin fırlattığı "Bir sorun oluştu" ekranını görüyordu; erişim
     kapalıydı ama ekran yanlıştı. Artık "yetki yok" ekranına 307 (rolEkrani). */
  { desen: /^\/panel\/arsiv\/(teklifler|sozlesmeler)(\/[^/]+(\/access-logs)?)?$/, kod: "documents", rolYolu: "/panel/arsiv",
    acik: (m) => m.has("documents") || m.has("crm"), rolEkrani: true },
  /* Önizleme ve PDF modül kapısız (yükleyici kendi denetliyor) ama Arşiv yerleşiminin rol kapısı altında. */
  { desen: /^\/panel\/arsiv(\/.*)?$/, kod: "documents", rolYolu: "/panel/arsiv", acik: () => true, rolEkrani: true },
  { desen: new RegExp(`^/panel/operations(/(isler|arsiv|pano|takvim|ekip|${U}))?$`, "i"), kod: "operations", rolYolu: "/panel/operations", acik: var_("operations") },
  { desen: new RegExp(`^/panel/hr(/(genel-bakis|hedefler|ucret|oturumlar|${U}|${U}/prim-yazdir))?$`, "i"), kod: "hr", rolYolu: "/panel/hr", acik: var_("hr") },
  /* Raporlar: Finans yerleşiminin erişim kartı önce (finance.gor yoksa kart
     çiziliyor, sayfa hiç çizilmiyor); sonra modül, sonra rapor yetkisi. */
  { desen: /^\/panel\/finance\/raporlar$/, kod: "reporting", rolYolu: "/panel/finance", acik: var_("reporting"),
    onKosul: (d) => d.finansGorur, yetki: (d) => d.raporGorur },
];

export type ModulKapisiDurumu = {
  acikModuller: ReadonlySet<string>;
  izin: (anahtar: string) => boolean;
  /** Alt yerleşimin rol kapısı bu yolda geçer mi (assertModuleAccess fırlatmaz mı). */
  rolGecer: (rolYolu: string) => boolean;
  finansGorur: boolean;
  raporGorur: boolean;
};

/** Modül kapısının hedefi (modul-kapali adresi); kapı yoksa ya da geçiliyorsa null. */
export function modulKapisiYonlendirmesi(hamYol: string | null | undefined, d: ModulKapisiDurumu): string | null {
  const yol = panelYolu(hamYol);
  if (!yol) return null;
  const kapi = MODUL_KAPILARI.find((k) => k.desen.test(yol));
  if (!kapi) return null;
  const kapali = `/panel/modul-kapali?modul=${encodeURIComponent(kapi.kod)}`;
  if (kapi.rolOncesi && !kapi.acik(d.acikModuller)) return kapali;
  if (kapi.rolYolu && !d.rolGecer(kapi.rolYolu)) return kapi.rolEkrani ? `${kapali}&sebep=yetki` : null;
  if (kapi.onKosul && !kapi.onKosul(d)) return null;
  if (!kapi.acik(d.acikModuller)) return kapali;
  if (kapi.yetki && !kapi.yetki(d)) return `${kapali}&sebep=yetki`;
  return null;
}
