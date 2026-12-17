import { oturumKapisiniUygula, supabaseCerezleriniSil } from "@/lib/hesap-guvenligi/ara-katman";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { alanAdiKurumu } from "@/lib/alan-adi-kurumu";
import { isDevOrPreviewHost, isManagementHost, isMarketingHost, konsolaTasinanYol, managementRedirectTarget, marketingRedirectTarget, normalizeHost } from "@/lib/site/host-rules";
import { eskiIngilizceKokMu, kokDilYonlendirmesi, SITE_DIL_COOKIE } from "@/lib/site/dil-secimi";
import { resolvePath, ROUTES } from "@/lib/site/routes";
import { eskiKonsolAdresi } from "@/lib/konsol/eski-adresler";
import { eskiPanelAdresi } from "@/lib/panel-eski-adresler";
import { PANEL_YOL_BASLIGI } from "@/lib/panel-kabuk-yonlendirme";
import { supabaseAyarlari } from "./yapilandirma";
import { calismaAlaniCerezSecenekleri, ilkZiyaretCereziGerekirMi, ilkZiyaretKurumuOku, WORKSPACE_COOKIE } from "@/lib/calisma-alani-secimi";

// arvo-os.com'da oturum/kurum sorgusu gerektirmeyen yollar: pazarlama
// sayfaları (ROUTES) ve SEO dosyaları. Bunlar için Supabase'e gidilmez.
const SITE_FILE_PATHS = new Set(["/sitemap.xml", "/robots.txt", "/llms.txt", "/llms-full.txt"]);
function isStaticSitePath(pathname: string): boolean {
  return pathname === "/" || SITE_FILE_PATHS.has(pathname) || pathname.startsWith("/og/") || resolvePath(pathname) !== null;
}

const DEFAULT_APP_HOST = "app.arvo-os.com";

export async function updateSession(request: NextRequest) {
  // SEO: Arvo pazarlama sayfaları (lib/site/routes.ts ROUTES) yalnızca
  // arvo-os.com'da yayınlanır. app.arvo-os.com veya bir kurum alan adından
  // (ör. app.akademikmerkez.com/urunler/arvoos) istenirse yinelenen içerik
  // olmasın diye kanonik adrese 308 ile yönlendirilir. Kök yol (/), panel,
  // belge, giriş ve API yolları, GET/HEAD dışı istekler, localhost ve
  // *.vercel.app etkilenmez. Karar: lib/site/host-rules.ts (birim testli).
  const marketingTarget = marketingRedirectTarget({
    host: request.headers.get("host") ?? "",
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    method: request.method,
  });
  if (marketingTarget) return NextResponse.redirect(marketingTarget, 308);

  /*
    Kök adreste dil seçimi (28.10.2026): / İngilizce; Türkçe tarayıcı ya da
    dil değiştiriciden seçilmiş Türkçe /tr'ye gider. Yalnızca pazarlama
    alan adında (ve önizleme/yerel hostta, denemek için) — panel ve kurum
    alan adlarında kök yol giriş akışıdır. Kural ve gerekçesi
    lib/site/dil-secimi.ts'te (birim testli).
  */
  const siteHostu = normalizeHost(request.headers.get("host"));
  if (isMarketingHost(siteHostu) || isDevOrPreviewHost(siteHostu)) {
    if (eskiIngilizceKokMu(request.nextUrl.pathname)) {
      const yanit = NextResponse.redirect(new URL(ROUTES.home.en + request.nextUrl.search, request.url), 308);
      yanit.cookies.set(SITE_DIL_COOKIE, "en", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
      return yanit;
    }
    const dilHedefi = kokDilYonlendirmesi({
      pathname: request.nextUrl.pathname,
      method: request.method,
      acceptLanguage: request.headers.get("accept-language"),
      cookie: request.cookies.get(SITE_DIL_COOKIE)?.value,
      userAgent: request.headers.get("user-agent"),
      rsc: request.headers.has("rsc") || request.headers.has("next-router-prefetch"),
    });
    if (dilHedefi) {
      const yanit = NextResponse.redirect(new URL(dilHedefi + request.nextUrl.search, request.url), 307);
      // Karar isteği yapanın dilinden: paylaşılan önbellek bunu saklamamalı.
      yanit.headers.set("Cache-Control", "private, no-store");
      yanit.headers.set("Vary", "Accept-Language, Cookie");
      return yanit;
    }
  }

  // Hız: arvo-os.com pazarlama sayfalarında oturum ve kurum alan adı
  // sorgusu hiçbir şeyi değiştirmez (bu alan adı bir kuruma ait değil,
  // sayfalar korumalı değil, panel çerezleri buraya gelmez). Her ziyarette
  // iki Supabase çağrısı yapmak yerine doğrudan geçilir. Aynı alan adındaki
  // /login, /panel ve belge yolları aşağıdaki tam akıştan geçmeye devam eder.
  if (isMarketingHost(normalizeHost(request.headers.get("host"))) && isStaticSitePath(request.nextUrl.pathname)) {
    return NextResponse.next({ request });
  }

  /*
    Kurucu yönetim alan adı (yonetim.arvo-os.com): konsolun ana sayfası
    ve platform yönetimi servis ediliyor, kök yol ana sayfaya iniyor ve
    geri kalan panel yolları uygulama alan adına geri gönderiliyor.
    Karar lib/site/host-rules.ts içinde (birim testli).
  */
  const managementTarget = managementRedirectTarget({
    host: request.headers.get("host") ?? "",
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    appHost: DEFAULT_APP_HOST,
  });
  if (managementTarget) return NextResponse.redirect(managementTarget, 307);

  // Platform yönetimi uygulama panelinden kaldırıldı; eski bağlantılar
  // 404 vermek yerine konsola taşınıyor.
  const konsolAdresi = konsolaTasinanYol({
    host: request.headers.get("host") ?? "",
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
  });
  if (konsolAdresi) return NextResponse.redirect(konsolAdresi, 307);

  /*
    KONSOLUN ESKİ ADRESLERİ BURADA YÖNLENDİRİLİYOR (27.11.2026).
    Sayfadan yönlendirildiğinde `app/panel/loading.tsx` Suspense
    sınırının altında kalıyor, HTTP 307 yerine 200 + istemci geçişi
    oluyor ve o geçişte Next'in Router'ı "Rendered more hooks"
    atıyordu. Kural ve ölçüm: lib/konsol/eski-adresler.ts.

    Host kurallarından SONRA: yönetim/pazarlama alan adı kararları
    önce verilmeli, yoksa yanlış host'ta doğru yola yönlendirirdik.
  */
  const eskiKonsol = eskiKonsolAdresi({
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
  });
  if (eskiKonsol) return NextResponse.redirect(new URL(eskiKonsol, request.url), 308);

  /* Müşteri panelinin sorguya bağlı eski adresleri (13.12.2026, React #310):
     sayfadan yönlendirildiğinde Suspense sınırının altında kalıp #310
     bırakıyordu. Kural: lib/panel-eski-adresler.ts. Kalıcı değil (307). */
  const eskiPanel = eskiPanelAdresi({ pathname: request.nextUrl.pathname, search: request.nextUrl.search });
  if (eskiPanel) return NextResponse.redirect(new URL(eskiPanel, request.url), 307);

  /*
    SUPABASE AYARLI DEĞİLSE ARA KATMAN DÜŞMEZ (15.10.2026). Gerekçe
    lib/supabase/yapilandirma.ts içinde.

    Oturum çözülemediğinde doğru davranış "oturum yok"tur — aşağıdaki
    akışın kendisi bunu zaten doğru işliyor: korumalı yollar /login'e
    iniyor, geri kalan her şey açılıyor. Bu yüzden karar mantığı
    kopyalanmadı, yalnızca istemci ve onu kullanan iki çağrı koşullu
    hale geldi.
  */
  const ayar = supabaseAyarlari();

  /*
    BULUNULAN YOL PANEL YERLEŞİMİNE (13.12.2026, React #310). Yerleşim
    yolunu bilmiyor; kilitli kurum / kilit ekranı / kurulum ekranı
    yönlendirmesini Suspense sınırının ÜSTÜNDE verebilmesi için yolu bu
    başlıktan okuyor (lib/panel-kabuk-yonlendirme.ts). Her istekte
    ÜZERİNE yazılıyor: istemcinin gönderdiği aynı adlı başlık geçmez.
    Sahte bir değer en kötü ihtimalle yanlış bir yönlendirme kararı
    verdirir — erişim yine sayfa, sunucu işlemi ve RLS'te denetleniyor.
  */
  request.headers.set(PANEL_YOL_BASLIGI, request.nextUrl.pathname);
  let response = NextResponse.next({ request });
  const supabase = ayar ? createServerClient(
    ayar.adres,
    ayar.anahtar,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  ) : null;

  const data = supabase ? (await supabase.auth.getClaims()).data : null;
  const pathname = request.nextUrl.pathname;
  const host = request.headers.get("host")?.split(":")[0] ?? "";
  const isAppHost = host === DEFAULT_APP_HOST;
  const isLogin = pathname === "/login";

  // Kendi alan adından (özel domain) gelen istekler: hangi kuruma ait
  // olduğunu bulup kullanıcının o kurumun paneline düşmesini sağla. Giriş
  // yapmamış ziyaretçiler için de kurumu çözüyoruz ki kök yol (/) genel
  // ArvoOS tanıtım sayfasına değil, o kurumun markalı giriş ekranına gitsin.
  /*
    Yönetim alan adı bir kuruma ait değil; alan adı çözümlemesi her
    istekte boşuna bir RPC olurdu.
  */
  const yonetimHostu = isManagementHost(host);
  let customDomainOrgId: string | null = null;
  if (supabase && !isAppHost && !yonetimHostu && host) {
    // 60 sn önbellekli (lib/alan-adi-kurumu): her istekte ayrı RPC gidiyordu.
    customDomainOrgId = await alanAdiKurumu(supabase, host);
  }

  /*
    İLK ZİYARET ÇEREZİ (17.12.2026, performans turu 3). Panel bağlamı
    çerezdeki kurum belliyse modülleri, yetkileri ve lisansı tek çağrıda
    okuyor (arvo_panel_baglami); çerez yoksa önce çalışma alanlarını, sonra
    modül, lisans ve (sahip değilse) dört yetki tablosunu ayrı ayrı okuyor.
    App alan adında çerezi yalnızca /api/varlik yazıyordu, o da ilk sayfa
    çizildikten SONRA çağrılıyor. Eskiden ilk açılışta belge ve üst
    çubuğun aynı anda giden iki sunucu işlemi üçü birden yavaş yoldan
    geçiyordu (önizlemede ölçüldü: get_my_workspaces, organization_modules
    ve organization_licenses üçer kez; sahip olmayan kullanıcıda yetki
    tabloları da üçer kez). Burada kurum bir kez okunup çerez hem bu
    isteğe (bağlam hızlı yoldan geçsin) hem yanıta (ardından gelen
    istekler de) yazılıyor. Seçim kuralı bağlamınkiyle AYNI işlev
    (lib/calisma-alani-secimi.ts). Çerez yetki vermez: bağlam her istekte
    üyelikle doğruluyor. Okuma düşerse çerez yazılmaz, bağlam eski yoldan
    seçer.
  */
  if (supabase && ilkZiyaretCereziGerekirMi({
    yol: pathname,
    oturumVar: Boolean(data?.claims),
    cerezVar: Boolean(request.cookies.get(WORKSPACE_COOKIE)?.value),
    yonetimHostu,
    kurumAlanAdi: Boolean(customDomainOrgId),
  })) {
    const kurum = await ilkZiyaretKurumuOku(() => supabase.rpc("get_my_workspaces"));
    if (kurum) {
      request.cookies.set(WORKSPACE_COOKIE, kurum);
      const onceki = response;
      response = NextResponse.next({ request });
      for (const cerez of onceki.cookies.getAll()) response.cookies.set(cerez);
      response.cookies.set(WORKSPACE_COOKIE, kurum, calismaAlaniCerezSecenekleri(process.env.NODE_ENV === "production"));
    }
  }

  // Çalışma alanı çerezi yalnızca alan adına giriş anında (kök yol) veya
  // hiç seçim yokken ayarlanır. Eskiden HER istekte alan adının kurumuna
  // sıfırlanıyordu: kullanıcı başka kuruma geçse bile bir sonraki istekte
  // seçim geri dönüyor, form gönderimleri yanlış kuruma kaydedilebiliyordu.
  // Kök yol çoğunlukla /panel'e yönlendirildiği için çerez, dönen yanıt
  // hangisi olursa olsun ona eklenir.
  const shouldSetWorkspace = Boolean(customDomainOrgId && data?.claims)
    && (pathname === "/" || !request.cookies.get(WORKSPACE_COOKIE)?.value);
  const withWorkspace = (result: NextResponse) => {
    if (shouldSetWorkspace && customDomainOrgId) {
      result.cookies.set(WORKSPACE_COOKIE, customDomainOrgId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
      });
    }
    return result;
  };

  const isCustomDomainRoot = Boolean(customDomainOrgId) && pathname === "/";
  const isProtected = pathname.startsWith("/panel") || (isAppHost && pathname === "/") || isCustomDomainRoot;

  if (!data?.claims && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  /*
    OTURUM KAPISI (17.12.2026, Ayarlar → Güvenlik). Kapatılan oturum ve
    2FA'nın ikinci adımını tamamlamamış giriş burada durur: sayfa girişe
    ya da ikinci adım ekranına, API ve sunucu işlemi 401
    (lib/hesap-guvenligi/oturum-kapisi.ts). Yalnızca panel, API, ikinci
    adım ekranı ve sunucu işlemlerinde sorulur.
  */
  if (supabase && data?.claims) {
    const kapi = await oturumKapisiniUygula(
      request,
      async () => await supabase.rpc("hesap_oturum_denetle", { p_tarayici: request.headers.get("user-agent") }),
      supabaseCerezleriniSil(request),
    );
    if (kapi) return withWorkspace(kapi);
  }

  if (data?.claims && isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/panel";
    return withWorkspace(NextResponse.redirect(url));
  }

  if (data?.claims && (isAppHost || customDomainOrgId) && pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = "/panel";
    return withWorkspace(NextResponse.redirect(url));
  }

  return withWorkspace(response);
}
