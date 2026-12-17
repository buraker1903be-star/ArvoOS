import type { NextConfig } from "next";
import { LEGACY_REDIRECTS, MARKETING_HOSTS } from "./lib/site/routes";
import { PRIVATE_PATH_PREFIXES } from "./lib/site/host-rules";

// Next, host değerini `^(?:...)$` olarak tam eşleştirir.
const MARKETING_HOST_PATTERN = MARKETING_HOSTS.map((host) => host.replace(/\./g, "\\.")).join("|");
const NOINDEX = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];

/*
  YEREL ÖNİZLEME (27.11.2026). `npm run onizleme` Supabase modüllerini
  sahte istemciyle değiştirir (scripts/onizleme/): bu depoda `.env` yok
  ve konsolun her rotası `isPlatformOwner` arkasında, yani Yönetim
  Merkezi geliştirme makinesinde hiç açılamıyordu.

  Bayrak açıkken ÜRETİM DERLEMESİ DURUR: sahte istemcinin canlıya
  çıkması her sorgunun "başarılı" görünüp hiçbir şey yazmaması demek.
*/
const ONIZLEME = process.env.ARVOOS_ONIZLEME === "1";
/*
  İZOLE ÜRETİM DENEMESİ (27.11.2026). Bazı hatalar yalnızca üretim
  derlemesinde görünüyor: geliştirme sunucusunun kendi Router'ı,
  Suspense davranışı ve ölü kod ayıklaması farklı. Yönlendirme
  hatasının üretimde de olup olmadığını görmek için önizlemeyi
  derleyip koşturmak gerekti.

  İKİ ayrı bayrak ARANIYOR ve ikincisinin adı ne işe yaradığını
  söylüyor: Vercel'de ne biri ne öteki tanımlı. Bayrak açıkken
  önizleme şeridi de ekranda duruyor, yani böyle bir derleme
  yanlışlıkla canlıya çıksa bile her sayfada "SİMÜLASYON" yazıyor.
*/
const URETIM_DENEMESI = process.env.ARVOOS_ONIZLEME_URETIM_DENEMESI === "1";
if (ONIZLEME && process.env.NODE_ENV === "production" && !URETIM_DENEMESI) {
  throw new Error(
    "ARVOOS_ONIZLEME üretim derlemesinde açık olamaz. " +
    "Yalnızca izole denemede ARVOOS_ONIZLEME_URETIM_DENEMESI=1 ile açılır.",
  );
}

const nextConfig: NextConfig = {
  ...(ONIZLEME
    ? {
        /*
          TELEFONDAN ÖNİZLEME (01.12.2026). Geliştirme sunucusu
          localhost dışındaki bir adresten gelen _next isteklerini
          engelliyor: sayfa sunucudan geliyor ama istemci paketi
          bağlanmıyor, "Yeni talep" formu hiç açılmıyor
          (scripts/onizleme/host-rules.ts'teki ölçüm). Erişim korumalı
          HTTPS önizleme adresi (Caddy → 127.0.0.1) yalnızca açıkça
          verildiğinde izinli; değişken yoksa davranış değişmiyor.
        */
        /* Tarayıcı istemcisi veritabanı kipinde köprüye bağlanır
           (scripts/onizleme/client.ts); bayrak istemci paketine
           yalnızca bu yolla geçer. */
        env: { ARVOOS_ONIZLEME_DB_ISTEMCI: process.env.ARVOOS_ONIZLEME_DB === "1" ? "1" : "" },
        ...(process.env.ARVOOS_ONIZLEME_DIS_ADRES
          ? { allowedDevOrigins: [process.env.ARVOOS_ONIZLEME_DIS_ADRES] }
          : {}),
        turbopack: {
          resolveAlias: {
            "@/lib/supabase/server": "./scripts/onizleme/server.ts",
            "@/lib/supabase/client": "./scripts/onizleme/client.ts",
            "@/lib/supabase/admin": "./scripts/onizleme/admin.ts",
            /* Ara katman oturumu çerezden çözüyor; önizlemede her panel
               isteği /login'e inerdi. */
            "@/lib/supabase/proxy": "./scripts/onizleme/proxy.ts",
            /* Hesabım → mevcut parola (17.12.2026): önizlemede auth.users'ta pgcrypto ile. */
            "@/lib/hesap-guvenligi/parola-dogrula": "./scripts/onizleme/parola-dogrula.ts",
            /* Konsol kabuğu yönetim host'una bağlı; önizlemede
               localhost da yönetim host'u sayılıyor. */
            "@/lib/site/host-rules": "./scripts/onizleme/host-rules.ts",
            /* ArvoLab ara paylaşımı (14.12.2026): ARVOOS_ONIZLEME_ARVOLAB_DIZIN
               verilirse ArvoLab şemasını kuran ikinci PGlite'a bağlanır. */
            "@/lib/arvolab-ara-istemci": "./scripts/onizleme/arvolab-ara-istemci.ts",
            /* ArvoAI kriter taslağı (14.12.2026): önizlemede model çağrılmaz,
               kayıtlı yanıt döner (yalnızca kayıtlı ÜAK belgesi için).
               GERÇEK KABUL (15.12.2026): ARVOOS_ONIZLEME_GERCEK_ARVOAI=1 ile
               derlenen ayrı bir yuvada gerçek modül kalır; anahtar yalnızca o
               sürecin ortamına verilir. Eskiden önizlemede gerçek çıkarımı
               sınamanın hiçbir yolu yoktu, bütün kabuller kayıtla koşuyordu. */
            ...(process.env.ARVOOS_ONIZLEME_GERCEK_ARVOAI === "1"
              ? {}
              : { "@/lib/docentlik/arvoai": "./scripts/onizleme/docentlik-arvoai.ts" }),
          },
        },
      }
    : {}),
  /*
    TESLİM PAKETİ YAZI TİPİ (14.12.2026). PDF'e gömülen yazı tipi rota
    çalışırken diskten okunuyor (lib/teslim-paketi/yazi-tipi-yukle.ts); dosya
    hiçbir modülde import edilmediği için izleyici onu dağıtıma koymaz ve
    rota canlıda "dosya yok" ile düşerdi. Yolu açıkça ekliyoruz.
  */
  outputFileTracingIncludes: {
    "/panel/operations/\\[id\\]/teslim-paketi": ["./lib/teslim-paketi/yazi-tipi/*.ttf"],
    // Doçentlik antetli raporu aynı yazı tiplerini kullanır (14.12.2026).
    "/panel/docentlik/\\[id\\]/rapor/pdf": ["./lib/teslim-paketi/yazi-tipi/*.ttf"],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "6mb",
    },
  },
  // Eski ArvoOS kurumsal sayfaları → yeni ürün sayfaları (kalıcı).
  // Eski sayfaların İngilizcesi yoktu; yalnızca TR yolları yönlendirilir.
  async redirects() {
    return [
      ...LEGACY_REDIRECTS.map(({ from, to }) => ({ source: from, destination: to, permanent: true })),
      /*
        Eski CRM takvimi (02.12.2026): Takvim CRM'den çıktı, takipler
        Genel Bakış'ta. Yönlendirme BURADA, sayfada değil: panel bir
        Suspense sınırının (app/panel/loading.tsx) içinde ve sayfadaki
        redirect() akış başladıktan sonra çalışıyor — HTTP 200 dönüp
        tarayıcıda geç yönlendiriyordu, önizlemede bir de "Rendered more
        hooks" hatası bırakıyordu. Kalıcı DEĞİL (307): tarayıcı önbelleğe
        yazmasın, karar değişirse adres geri açılabilsin. Sayfadaki
        redirect yedek olarak duruyor.
      */
      { source: "/panel/crm/takvim", destination: "/panel/crm/genel-bakis", permanent: false },
      /* Eski İK ve finans adresleri (13.12.2026, React #310). Personel
         hareketleri, ekip listesi ve gizlilik sözleşmeleri İK Genel
         Bakış'ta; banka hesapları Finans'ta. Sayfadaki redirect() doğrudan
         açılışta akışın içinde gidiyor ve Next'in Router'ı #310 atıyordu
         ("This page couldn't load", ~1,4 sn sonra meta yenileme). Burada
         render'dan önce gerçek 307. Sayfalardaki yönlendirme yedek.
         Gerekçe: lib/panel-kabuk-yonlendirme.ts. */
      /* Analitik Kurulumu (17.12.2026): Analitik → Kurulum, Ayarlar →
         Analitik Kurulumu'na taşındı. Aynı sebeple burada (307). Yetki
         hedefte denetlenir: yetkisiz kişi oradan modül kapısına düşer. */
      /* Arşiv (17.12.2026): kökün kendi ekranı yok; menü kişinin erişebildiği
         ilk alt sayfayı açıyor. Elle yazılan kök Teklifler'e iner (307). Eski
         /panel/documents adresleri sorguya bağlı: lib/panel-eski-adresler.ts. */
      { source: "/panel/arsiv", destination: "/panel/arsiv/teklifler", permanent: false },
      { source: "/panel/analitik/kurulum", destination: "/panel/settings/analitik-kurulumu", permanent: false },
      /* Pano (17.12.2026): Operasyon menüsünden kaldırıldı; aşama ve durum takibi
         İşler listesinde. Kayıtlı bağlantılar ve yer imleri İşler'e iner (307). */
      { source: "/panel/operations/pano", destination: "/panel/operations/isler", permanent: false },
      { source: "/panel/hr/activity", destination: "/panel/hr", permanent: false },
      { source: "/panel/ekip", destination: "/panel/hr", permanent: false },
      { source: "/panel/hr/confidentiality", destination: "/panel/hr", permanent: false },
      { source: "/panel/banking", destination: "/panel/finance", permanent: false },
      /* Eski finans adresleri (13.12.2026, aynı #310 taraması): sayfadaki
         redirect() doğrudan açılışta ve yenilemede hata ekranı bırakıyordu.
         Sorguya bağlı eski adresler (maliyet detayı, ?gorunum=maliyet,
         operasyonun ?arama/?durum'u) ara katmanda: lib/panel-eski-adresler.ts. */
      { source: "/panel/accounts", destination: "/panel/finance?tab=cari", permanent: false },
      { source: "/panel/finance/accounts", destination: "/panel/finance", permanent: false },
      { source: "/panel/finance/invoices", destination: "/panel/finance/faturalar", permanent: false },
      { source: "/panel/finance/payment-plans", destination: "/panel/finance/tahsilatlar", permanent: false },
      /* Adım şablonu (06.12.2026): Operasyon menüsünden Ayarlar → Operasyon →
         Adım şablonları'na taşındı. Aynı sebeple burada (307); ?tur= sorgusu
         Next tarafından hedefe ekleniyor. Sayfadaki redirect yedek. */
      { source: "/panel/operations/sablon", destination: "/panel/settings?bolum=adim-sablonlari", permanent: false },
      /* Finans müşteri sayfası (09.12.2026): müşteri detayı Finans →
         Müşteriler'in geniş çekmecesinde (fn/musteri-cekmecesi.tsx). Eski
         adresler doğru kaydın çekmecesini açar; eski cari adresi
         (?pencere=cari ve /panel/accounts/[id]) Cari ekstre sekmesini.
         Aynı sebeple burada (307); sayfalardaki yönlendirme yedek. */
      { source: "/panel/finance/musteri/:id", has: [{ type: "query", key: "pencere", value: "cari" }], destination: "/panel/finance?musteri=:id&sekme=ekstre", permanent: false },
      { source: "/panel/finance/musteri/:id", destination: "/panel/finance?musteri=:id", permanent: false },
      { source: "/panel/accounts/:id", destination: "/panel/finance?musteri=:id&sekme=ekstre", permanent: false },
    ];
  },
  async headers() {
    return [
      // Panel hostu, kurum alan adları ve önizlemeler hiçbir zaman dizine girmez.
      { source: "/:path*", missing: [{ type: "host", value: MARKETING_HOST_PATTERN }], headers: NOINDEX },
      // Panel, müşteri belgeleri ve oturum yolları her hostta noindex.
      ...PRIVATE_PATH_PREFIXES.map((prefix) => ({ source: `${prefix}/:path*`, headers: NOINDEX })),
    ];
  },
};

export default nextConfig;
