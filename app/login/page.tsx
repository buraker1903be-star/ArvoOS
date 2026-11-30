import type { Metadata } from "next";
import type { CSSProperties } from "react";
import { Newsreader } from "next/font/google";
import { kurumOnizlemesi } from "@/lib/kurum-onizleme";
import { requestOrigin } from "@/app/_components/request-origin";
import Link from "next/link";
import { getLoginBrand, loginAccentStyle } from "@/lib/login-branding";
import "./login.css";
import "./login-konsol.css";
import { kurumSimgeleri } from "@/lib/kurum-simgesi";
import { hatirlananEposta } from "@/lib/eposta-hatirla";
import { headers } from "next/headers";
import { hostFromHeaders, isManagementHost } from "@/lib/site/host-rules";
import { aktifDil, ceviri } from "@/lib/konsol-giris/dil-sunucu";
import type { Metin } from "@/lib/konsol-giris/dil";
import DilSecici from "./dil-secici";
import TemaSecici from "./tema-secici";
import GirisFormu from "./giris-formu";
import { OkSimgesi } from "./simgeler";

const newsreader = Newsreader({
  subsets: ["latin", "latin-ext"],
  weight: "500",
  display: "swap",
  preload: false,
});

/*
  Giriş hatasının METNİ koda göre değişir. Eskiden `error` ne olursa olsun
  "E-posta adresi veya parola hatalı" yazıyordu: boş form gönderen kullanıcı
  da (error=missing) parolasının yanlış olduğunu sanıyordu. Yapılandırma
  eksikliği eklenince bu büsbütün yanıltıcı olurdu — sorun kullanıcının
  parolasında değil, sunucunun ayarında.

  Yönetim konağında aynı kodlar İKİ DİLDE (26.11.2026): giriş ekranı
  Türkçe/İngilizce ve hata metni de seçilen dilde olmalı, yoksa ekranın
  yarısı dil değiştirince geride kalırdı.
*/
const YONETIM_HATASI: Record<string, Metin> = {
  missing: { tr: "E-posta adresi ve şifre gerekli.", en: "Email address and password are required." },
  invalid: { tr: "E-posta adresi veya şifre hatalı.", en: "Incorrect email address or password." },
  cok_deneme: {
    tr: "Çok fazla giriş denemesi yapıldı. Güvenliğiniz için birkaç dakika bekleyip yeniden deneyin; şifrenizden emin değilseniz “Şifremi unuttum”u kullanın.",
    en: "Too many sign-in attempts. For your security, wait a few minutes and try again; if you are unsure of your password, use “Forgot password”.",
  },
  dogrulanmamis: {
    tr: "E-posta adresiniz henüz doğrulanmamış. Davet e-postanızdaki bağlantıyı açın ya da yöneticinizden yeni davet isteyin.",
    en: "Your email address is not verified yet. Open the link in your invitation email or ask your administrator for a new invitation.",
  },
  yapilandirma: {
    tr: "Giriş şu anda yapılandırılmamış: sunucuda Supabase bağlantı bilgileri tanımlı değil.",
    en: "Sign-in is not configured right now: the server has no Supabase connection details.",
  },
};

/*
  Sekme başlığı ve simgesi kurumun: kendi alan adında açılan bu ekran
  kurumun logosunu ve rengini zaten gösteriyordu ama sekmede hâlâ genel
  bir başlık vardı. Paylaşılan adreste genel başlık kalıyor.
*/
export async function generateMetadata(): Promise<Metadata> {
  const marka = await getLoginBrand();
  if (!marka) return { title: "Giriş", description: "ArvoOS güvenli kurum paneli girişi." };
  return {
    title: `${marka.name} | Giriş`,
    description: `${marka.name} çalışma alanına giriş.`,
    // Bağlantı önizlemesi de kurumun (lib/kurum-onizleme): yoksa kökteki ArvoOS logosu çıkıyordu.
    ...kurumOnizlemesi({ kurumAdi: marka.name, logoUrl: marka.logo_url, baslik: `${marka.name} | Giriş`, aciklama: `${marka.name} çalışma alanına giriş.`, koken: await requestOrigin(), yol: "/login" }),
    // Sekme simgesi logo değil: yatay logo 16×16 kareye sıkışıyordu (lib/kurum-simgesi).
    icons: kurumSimgeleri(marka),
  };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  /*
    /login aynı rota olsa da alan adı iki ayrı ekran seçer.
    Kurum markası yalnızca müşteri görünümünde uygulanır.
  */
  const yonetim = isManagementHost(hostFromHeaders(await headers()));
  /* Hata dönüşünde e-posta yeniden yazdırılmıyor (çerezden, adresten değil). */
  const eposta = error ? await hatirlananEposta() : "";

  if (yonetim) return <YonetimGirisi error={error} eposta={eposta} />;

  const marka = await getLoginBrand();
  const dil = await aktifDil();
  const t = await ceviri();
  const ad = marka?.name ?? "ArvoOS";
  const hata = error ? (YONETIM_HATASI[error] ?? YONETIM_HATASI.invalid) : undefined;
  const vurgu = loginAccentStyle(marka?.primary_color);
  const stil = vurgu ? {
    ...vurgu,
    "--kg-birincil": "var(--login-accent)",
    "--kg-birincil-yazi": "var(--login-accent-on)",
    "--kg-birincil-hover": "color-mix(in srgb, var(--login-accent) 92%, var(--kg-zemin))",
    "--kg-odak": "var(--login-accent)",
  } as CSSProperties : undefined;

  const logo = marka ? (
    marka.logo_url ? (
      <img className="kg-logo" src={marka.logo_url} alt={ad} style={{ background: "#fff", borderRadius: 4, padding: 8, height: 48, objectFit: "contain" }} />
    ) : <strong>{ad}</strong>
  ) : (
    <img
      className="kg-logo"
      src="/brand/arvoos-on-dark-320.png"
      srcSet="/brand/arvoos-on-dark-160.png 160w, /brand/arvoos-on-dark-320.png 320w, /brand/arvoos-on-dark-480.png 480w"
      sizes="(max-width: 900px) 128px, 160px"
      alt="ArvoOS"
      fetchPriority="high"
    />
  );
  const yasal = (
    <>
      <span>© {new Date().getFullYear()} {marka ? ad : "ArvoCulture Group"}</span>
      <a href="https://arvo-os.com/gizlilik" target="_blank" rel="noreferrer">
        {t({ tr: "Gizlilik ve KVKK", en: "Privacy" })}
      </a>
      {!marka && <a href="https://arvo-os.com">arvo-os.com</a>}
    </>
  );

  return (
    <div className="kg-kimlik" style={stil}>
      <div className="kg-form">
        <div className="kg-arac">
          <DilSecici dil={dil} />
          <TemaSecici dil={dil} />
        </div>
        <main className="kg-icerik">
          <div className="kg-kutu">
            <header className="kg-baslik">
              <h1 className={newsreader.className}>
                {t({ tr: `${ad} paneline giriş yapın`, en: `Sign in to ${ad}` })}
              </h1>
              <p>{t({ tr: "Kurumsal e-posta adresiniz ve şifrenizle devam edin.", en: "Continue with your work email and password." })}</p>
            </header>

            {hata && (
              <div className="kg-bildirimler">
                <div className="kg-bildirim" data-ton="hata" role="alert">{t(hata)}</div>
              </div>
            )}

            <GirisFormu dil={dil} hataVar={Boolean(error)} eposta={eposta} kurumGirisi />

            <section className="kg-erisim" aria-labelledby="kurum-giris-erisim">
              <h2 id="kurum-giris-erisim">{t({ tr: "Erişiminiz mi yok?", en: "No access yet?" })}</h2>
              <p>{t({ tr: "Hesabınızı kurum yöneticiniz oluşturur.", en: "Your organization administrator creates your account." })}</p>
              <a className="kg-dugme kg-dugme--ikincil kg-dugme--tam" href="mailto:info@arvo-os.com?subject=ArvoOS%20erişim%20desteği">
                {t({ tr: "Erişim desteği alın", en: "Get access support" })}
                <OkSimgesi size={16} strokeWidth={2} />
              </a>
            </section>
          </div>
        </main>
        <footer className="kg-yasal kg-yasal--form">{yasal}</footer>
      </div>
      <aside className="kg-marka" aria-label={ad}>
        {marka?.website_url ? <Link href={marka.website_url} aria-label={ad}>{logo}</Link> : logo}
        <div className="kg-marka-govde">
          <p className={`kg-marka-baslik ${newsreader.className}`}>
            {t({ tr: "Ekibinizin çalışma alanı.", en: "Your team's workspace." })}
          </p>
          <p className="kg-marka-metin">
            {t({ tr: "Müşteriler, operasyon ve finans tek bir yerde.", en: "Customers, operations and finance in one place." })}
          </p>
        </div>
        <footer className="kg-yasal kg-yasal--marka">{yasal}</footer>
      </aside>
    </div>
  );
}

/*
  YÖNETİM GİRİŞİ — ArvoLab'ın kimlik yerleşimi (canlı commit b3fab7a4,
  app/_components/kimlik/kimlik-yerlesimi.tsx). Solda lacivert marka
  alanı, sağda tek sütun form; kart, gölge, süs yok.

  DOM sırası: önce form, sonra marka alanı; marka alanı CSS'le (order)
  sola/üste alınır. Marka alanının tek etkileşimli öğesi yasal
  bağlantılar; DOM'da önde olsalar klavye kullanıcısı forma ulaşmadan
  önce onlardan geçerdi.

  Yasal satır iki kez çizilir (marka alanının dibi ve formun altı);
  yalnızca biri görünür, gizli olan `display: none` olduğu için ekran
  okuyucu tek kez okur.
*/
async function YonetimGirisi({ error, eposta }: { error?: string; eposta: string }) {
  const t = await ceviri();
  const dil = await aktifDil();
  const hata = error ? (YONETIM_HATASI[error] ?? YONETIM_HATASI.invalid) : undefined;

  const yasal = (
    <>
      <span>© {new Date().getFullYear()} ArvoCulture Group</span>
      <a href="https://arvo-os.com/gizlilik" target="_blank" rel="noreferrer">
        {t({ tr: "Gizlilik ve KVKK", en: "Privacy" })}
      </a>
      <a href="https://arvo-os.com" target="_blank" rel="noreferrer">
        arvo-os.com
      </a>
    </>
  );

  return (
    <div className="kg-kimlik">
      <div className="kg-form">
        <div className="kg-arac">
          <DilSecici dil={dil} />
          <TemaSecici dil={dil} />
        </div>
        <main className="kg-icerik">
          <div className="kg-kutu">
            <header className="kg-baslik">
              <h1>{t({ tr: "ArvoOS Yönetim'e giriş yapın", en: "Sign in to ArvoOS Management" })}</h1>
              <p>{t({ tr: "E-posta adresiniz ve şifrenizle devam edin.", en: "Continue with your email address and password." })}</p>
            </header>

            {hata ? (
              <div className="kg-bildirimler">
                <div className="kg-bildirim" data-ton="hata" role="alert">
                  {t(hata)}
                </div>
              </div>
            ) : null}

            <GirisFormu dil={dil} hataVar={Boolean(error)} eposta={eposta} />

            {/*
              Erişim desteği, ArvoLab'daki kayıt alanının GÖRSEL düzeninde:
              ince ayırıcı, başlık, tek cümle, tam genişlikte ikincil düğme
              ve altında not. ArvoOS Yönetim'de açık üyelik YOK — düğme
              kayıt değil, destek yolu.
            */}
            <section className="kg-erisim" aria-labelledby="giris-erisim-baslik">
              <h2 id="giris-erisim-baslik">{t({ tr: "Erişiminiz mi yok?", en: "No access yet?" })}</h2>
              <p>{t({ tr: "Yönetim hesapları Arvo tarafından açılır.", en: "Management accounts are created by Arvo." })}</p>
              <a className="kg-dugme kg-dugme--ikincil kg-dugme--tam" href="mailto:info@arvo-os.com?subject=ArvoOS%20Y%C3%B6netim%20eri%C5%9Fim%20deste%C4%9Fi">
                {t({ tr: "Erişim desteği alın", en: "Get access support" })}
                <OkSimgesi size={16} strokeWidth={2} />
              </a>
              <small>
                {t({
                  tr: "Açık üyelik bulunmaz. Hesabınız varsa yukarıdan giriş yapın, şifrenizi unuttuysanız sıfırlama bağlantısı isteyin.",
                  en: "There is no open sign-up. If you have an account, sign in above; if you forgot your password, request a reset link.",
                })}
              </small>
            </section>
          </div>
        </main>
        <footer className="kg-yasal kg-yasal--form">{yasal}</footer>
      </div>
      <aside className="kg-marka" aria-label="ArvoOS Yönetim">
        {/*
          RESMÎ koyu zemin varyantı (public/brand/arvoos-on-dark.png):
          ARVO beyaz, OS marka yeşilinde, saydam zemin. Vektör kaynak
          yok; bu dosya markanın kendi deposundan geliyor, yeniden
          çizilmedi.

          Çizilen dosyalar ondan TÜRETİLDİ (scripts/logo-goruntu-boyutlari.py):
          mürekkep kutusuna kırpılıp Lanczos ile 160/320/480 px'e
          indirildi. Eskiden 1859 px'lik çizim tarayıcıda ~11 kat
          küçültülüyordu ve dosyanın kenar yumuşatma bandı sınır başına
          yalnızca 1,06 piksel olduğu için eğriler TIRTIKLI çıkıyordu;
          ayrıca 1920×1080'lik tuval object-fit: cover ile kırpılıyor,
          tarayıcı çizimden üç kat büyük bir tuvali ölçekliyordu.
          srcset ile tarayıcı kendi yoğunluğuna uyanı seçip 1:1 çiziyor.

          Genişlik CSS'te (masaüstü 160 px): dosyalar mürekkep kutusuna
          kırpılı olduğu için CSS genişliği = GÖRÜNEN logo genişliği.
        */}
        <img
          className="kg-logo"
          src="/brand/arvoos-on-dark-320.png"
          srcSet="/brand/arvoos-on-dark-160.png 160w, /brand/arvoos-on-dark-320.png 320w, /brand/arvoos-on-dark-480.png 480w"
          sizes="(max-width: 900px) 128px, 160px"
          alt="ArvoOS"
          width={320}
          height={61}
        />
        <div className="kg-marka-govde">
          <p className="kg-marka-baslik">{t({ tr: "Arvo ürünlerini tek yerden yönetin.", en: "Manage every Arvo product from one place." })}</p>
          <p className="kg-marka-metin">
            {t({
              tr: "Lisans, abonelik, tahsilat ve destek dört üründe tek konsolda.",
              en: "Licences, subscriptions, collections and support for four products in one console.",
            })}
          </p>
        </div>
        <footer className="kg-yasal kg-yasal--marka">{yasal}</footer>
      </aside>
    </div>
  );
}
