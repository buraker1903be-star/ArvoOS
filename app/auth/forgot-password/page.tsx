import type { Metadata } from "next";
import { kurumOnizlemesi } from "@/lib/kurum-onizleme";
import { requestOrigin } from "@/app/_components/request-origin";
import Link from "next/link";
import { getLoginBrand, loginAccentStyle } from "@/lib/login-branding";
import { requestPasswordReset } from "./actions";
import "../../login/login.css";
import { kurumSimgeleri } from "@/lib/kurum-simgesi";
import { hatirlananEposta } from "@/lib/eposta-hatirla";
import { HashOturumu } from "./hash-oturumu";
import { headers } from "next/headers";
import { hostFromHeaders, isManagementHost } from "@/lib/site/host-rules";
import { ceviriciKur, MUSTERI_EKRAN_DILI, type Metin } from "@/lib/konsol-giris/dil";
import KurumKimlikYerlesimi from "../../login/kurum-kimlik-yerlesimi";
import GonderDugmesi from "../../login/gonder-dugmesi";

/*
  Sekme başlığı ve simgesi kurumun: kendi alan adında açılan bu ekran
  kurumun logosunu ve rengini zaten gösteriyordu ama sekmede hâlâ genel
  bir başlık vardı. Paylaşılan adreste genel başlık kalıyor.
*/
export async function generateMetadata(): Promise<Metadata> {
  const marka = await getLoginBrand();
  if (!marka) return { title: "Şifremi Unuttum", description: "Şifrenizi sıfırlamak için e-posta adresinizi girin." };
  return {
    title: `${marka.name} | Şifremi Unuttum`,
    description: `${marka.name} hesabınızın şifresini sıfırlayın.`,
    // Bağlantı önizlemesi de kurumun (lib/kurum-onizleme): yoksa kökteki ArvoOS logosu çıkıyordu.
    ...kurumOnizlemesi({ kurumAdi: marka.name, logoUrl: marka.logo_url, baslik: `${marka.name} | Şifremi Unuttum`, aciklama: `${marka.name} hesabınızın şifresini sıfırlayın.`, koken: await requestOrigin(), yol: "/auth/forgot-password" }),
    // Sekme simgesi logo değil: yatay logo 16×16 kareye sıkışıyordu (lib/kurum-simgesi).
    icons: kurumSimgeleri(marka),
  };
}

/*
  Hata metinleri İKİ DİLDE (30.11.2026): müşteri ekranı giriş ekranıyla
  aynı dil seçicisini taşıyor. Yönetim konağının eski kartı Türkçe
  kaldı ve aynı tablonun tr alanını okuyor — metin tek yerde.
*/
const errorMessages: Record<string, Metin> = {
  invalid: { tr: "Geçerli bir e-posta adresi girin.", en: "Enter a valid email address." },
  failed: { tr: "Şifre yenileme e-postası gönderilemedi. Lütfen tekrar deneyin.", en: "The password reset email could not be sent. Please try again." },
  rate_limit: {
    tr: "Çok kısa sürede birden fazla bağlantı istendi. Birkaç dakika bekleyip yalnızca bir kez yeniden deneyin.",
    en: "Several links were requested in a short time. Wait a few minutes and try again only once.",
  },
  service: { tr: "E-posta servisi şu anda yanıt vermedi. Birkaç dakika sonra yeniden deneyin.", en: "The email service did not respond. Try again in a few minutes." },
  expired: {
    tr: "Bu bağlantı kullanılmış, süresi dolmuş veya daha yeni bir bağlantı tarafından geçersiz kılınmış. Lütfen yeni bağlantı isteyin.",
    en: "This link has been used, has expired or was replaced by a newer link. Please request a new link.",
  },
};
const BILINMEYEN_HATA: Metin = { tr: "Bir hata oluştu.", en: "Something went wrong." };

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string }>;
}) {
  const { error, sent } = await searchParams;
  /* E-posta adresten değil kısa ömürlü çerezden (lib/eposta-hatirla). */
  const email = error || sent ? await hatirlananEposta() : "";
  // Kurumun kendi alan adında giriş ekranıyla aynı marka görünür.
  const orgBrand = await getLoginBrand();

  /*
    Müşteri alanı yeni kimlik düzeninde (30.11.2026); yönetim konağı bu
    teslimde eski kartında kaldı — kapsam müşteri alanı. İki görünüm de
    aynı server action'a (requestPasswordReset) ve aynı alan adına
    (email) gönderir.
  */
  if (!isManagementHost(hostFromHeaders(await headers()))) {
    return <MusteriGorunumu error={error} sent={sent} email={email} marka={orgBrand} />;
  }

  return (
    <main className="login-shell" style={loginAccentStyle(orgBrand?.primary_color)}>
      <section className="login-brand">
        {orgBrand ? (
          orgBrand.logo_url ? <img src={orgBrand.logo_url} alt={orgBrand.name} /> : <span className="login-brand-name">{orgBrand.name}</span>
        ) : (
          <Link href="https://arvo-os.com" aria-label="ArvoOS ana sayfa">
            <img src="/arvoos-logo.png" alt="ArvoOS" />
          </Link>
        )}
        <div>
          <span>GÜVENLİ HESAP ERİŞİMİ</span>
          <h1>Şifrenizi birkaç adımda güvenle yenileyin.</h1>
          <p>{orgBrand ? `${orgBrand.name} panelinde kullandığınız e-posta adresine tek kullanımlık bir yenileme bağlantısı gönderilecektir.` : "Kurumsal e-posta adresinize tek kullanımlık bir yenileme bağlantısı gönderilecektir."}</p>
        </div>
        {!orgBrand ? <small>ARVOCULTURE GROUP TEKNOLOJİ SANAYİ VE TİCARET LTD. ŞTİ.</small> : null}
      </section>
      <section className="login-form-wrap">
        <form action={requestPasswordReset} className="login-card">
          <div className="login-card-brand">
            {orgBrand?.logo_url ? <img src={orgBrand.logo_url} alt={orgBrand.name} className="login-card-logo" /> : <small>{orgBrand ? orgBrand.name : "ARVOOS"}</small>}
          </div>
          <span>ŞİFRE YENİLEME</span>
          <h2>E-posta adresinizi girin</h2>
          <p>Hesabınız sistemde kayıtlıysa şifre oluşturma bağlantısı e-posta adresinize gönderilecektir.</p>
          {/* Eski biçimli davet bağlantısı oturumu #… kısmında getirir; yakalayıcı onu kurar (hash-oturumu.tsx). */}
          <HashOturumu />
          {error && <div className="login-error" role="alert" data-sunucu-hatasi="">{(errorMessages[error] ?? BILINMEYEN_HATA).tr}</div>}
          {sent === "1" && <div className="login-success" role="status">Şifre yenileme bağlantısı {email ? `${email} adresine ` : ""}gönderildi. Gelen kutunuzu ve spam klasörünüzü kontrol edin.</div>}
          <label>E-posta adresi<input name="email" type="email" autoComplete="email" required placeholder="adiniz@kurum.com" defaultValue={email ?? ""} /></label>
          <button type="submit">Yenileme Bağlantısı Gönder <b>→</b></button>
          <Link href="/login">← Giriş ekranına dön</Link>
          <small>Bağlantı tek kullanımlıktır. Birden fazla e-posta aldıysanız yalnızca en son gelen bağlantıyı açın.</small>
        </form>
      </section>
    </main>
  );
}

async function MusteriGorunumu({ error, sent, email, marka }: {
  error?: string;
  sent?: string;
  email: string;
  marka: Awaited<ReturnType<typeof getLoginBrand>>;
}) {
  /* Dil SABİT Türkçe (MUSTERI_EKRAN_DILI). */
  const dil = MUSTERI_EKRAN_DILI;
  const t = ceviriciKur(dil);
  return (
    <KurumKimlikYerlesimi marka={marka}>
      <header className="kg-baslik">
        <h1>{t({ tr: "Şifrenizi yenileyin", en: "Reset your password" })}</h1>
        <p>
          {t({
            tr: "Hesabınız kayıtlıysa e-posta adresinize tek kullanımlık bir şifre bağlantısı göndeririz.",
            en: "If your account exists, we will send a single-use password link to your email address.",
          })}
        </p>
      </header>

      <div className="kg-bildirimler">
        {/* Eski biçimli davet bağlantısı oturumu #… kısmında getirir; yakalayıcı onu kurar (hash-oturumu.tsx). */}
        <HashOturumu kimlik dil={dil} />
        {error ? (
          <div className="kg-bildirim" data-ton="hata" role="alert" data-sunucu-hatasi="">
            {t(errorMessages[error] ?? BILINMEYEN_HATA)}
          </div>
        ) : null}
        {sent === "1" ? (
          <div className="kg-bildirim" data-ton="basari" role="status">
            {email
              ? t({
                  tr: `Şifre yenileme bağlantısı ${email} adresine gönderildi. Gelen kutunuzu ve spam klasörünüzü kontrol edin.`,
                  en: `A password reset link was sent to ${email}. Check your inbox and spam folder.`,
                })
              : t({
                  tr: "Şifre yenileme bağlantısı gönderildi. Gelen kutunuzu ve spam klasörünüzü kontrol edin.",
                  en: "A password reset link was sent. Check your inbox and spam folder.",
                })}
          </div>
        ) : null}
      </div>

      <form className="kg-formu" action={requestPasswordReset}>
        <div className="kg-alan">
          <label className="kg-etiket" htmlFor="email">
            {t({ tr: "E-posta adresi", en: "Email address" })}
            <span className="kg-zorunlu" aria-hidden="true">*</span>
          </label>
          <input
            id="email"
            name="email"
            type="email"
            className="kg-girdi"
            autoComplete="email"
            inputMode="email"
            placeholder={t({ tr: "adiniz@kurum.com", en: "name@company.com" })}
            defaultValue={email}
            aria-invalid={error === "invalid" ? true : undefined}
            required
          />
        </div>
        <GonderDugmesi
          metin={t({ tr: "Yenileme bağlantısı gönder", en: "Send reset link" })}
          bekleyen={t({ tr: "Gönderiliyor…", en: "Sending…" })}
        />
      </form>

      <div className="kg-alt">
        <Link className="kg-baglanti" href="/login">
          {t({ tr: "← Giriş ekranına dön", en: "← Back to sign in" })}
        </Link>
        <small>
          {t({
            tr: "Bağlantı tek kullanımlıktır. Birden fazla e-posta aldıysanız yalnızca en son gelen bağlantıyı açın.",
            en: "The link works once. If you received several emails, open only the most recent link.",
          })}
        </small>
      </div>
    </KurumKimlikYerlesimi>
  );
}
