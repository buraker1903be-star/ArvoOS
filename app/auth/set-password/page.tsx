import type { Metadata } from "next";
import { kurumOnizlemesi } from "@/lib/kurum-onizleme";
import { requestOrigin } from "@/app/_components/request-origin";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { WORKSPACE_COOKIE } from "@/lib/panel-context";
import { supabaseAyarlari } from "@/lib/supabase/yapilandirma";
import { getLoginBrand, loginAccentStyle } from "@/lib/login-branding";
import { setInitialPassword } from "./actions";
import "../../login/login.css";
import { kurumSimgeleri } from "@/lib/kurum-simgesi";
import { hostFromHeaders, isManagementHost } from "@/lib/site/host-rules";
import { ceviriciKur, MUSTERI_EKRAN_DILI, type Metin } from "@/lib/konsol-giris/dil";
import KurumKimlikYerlesimi from "../../login/kurum-kimlik-yerlesimi";
import GonderDugmesi from "../../login/gonder-dugmesi";
import SifreAlani from "../../login/sifre-alani";

/*
  Sekme başlığı ve simgesi kurumun: kendi alan adında açılan bu ekran
  kurumun logosunu ve rengini zaten gösteriyordu ama sekmede hâlâ genel
  bir başlık vardı. Paylaşılan adreste genel başlık kalıyor.
*/
export async function generateMetadata(): Promise<Metadata> {
  const marka = await getLoginBrand();
  if (!marka) return { title: "Şifre Oluştur", description: "Hesabınız için yeni bir şifre belirleyin." };
  return {
    title: `${marka.name} | Şifre Oluştur`,
    description: `${marka.name} hesabınız için şifre belirleyin.`,
    // Bağlantı önizlemesi de kurumun (lib/kurum-onizleme): yoksa kökteki ArvoOS logosu çıkıyordu.
    ...kurumOnizlemesi({ kurumAdi: marka.name, logoUrl: marka.logo_url, baslik: `${marka.name} | Şifre Oluştur`, aciklama: `${marka.name} hesabınız için şifre belirleyin.`, koken: await requestOrigin(), yol: "/auth/set-password" }),
    // Sekme simgesi logo değil: yatay logo 16×16 kareye sıkışıyordu (lib/kurum-simgesi).
    icons: kurumSimgeleri(marka),
  };
}

/* İki dilde (30.11.2026): müşteri ekranı dil seçicisini taşıyor; yönetim konağının eski kartı tr alanını okur. */
const errorMessages: Record<string, Metin> = {
  short: { tr: "Şifre en az 8 karakter olmalı.", en: "The password must be at least 8 characters." },
  mismatch: { tr: "Girdiğiniz şifreler birbiriyle uyuşmuyor.", en: "The passwords you entered do not match." },
  failed: { tr: "Şifre kaydedilemedi, lütfen tekrar deneyin.", en: "The password could not be saved, please try again." },
  ayni: { tr: "Yeni şifreniz eskisiyle aynı olamaz. Farklı bir şifre belirleyin.", en: "Your new password cannot be the same as the old one. Choose a different password." },
  zayif: {
    tr: "Bu şifre çok zayıf ya da sızdırılmış şifreler listesinde. Harf, rakam ve işaret karıştırarak daha uzun bir şifre seçin.",
    en: "This password is too weak or appears in a list of leaked passwords. Choose a longer password mixing letters, numbers and symbols.",
  },
  cok_deneme: { tr: "Çok fazla deneme yapıldı. Birkaç dakika bekleyip yeniden deneyin.", en: "Too many attempts. Wait a few minutes and try again." },
  oturum: { tr: "Bağlantınızın oturumu sona erdi. “Şifremi unuttum” ile yeni bir bağlantı isteyin.", en: "Your link's session has expired. Request a new link with “Forgot password”." },
};
const BILINMEYEN_HATA: Metin = { tr: "Bir hata oluştu, lütfen tekrar deneyin.", en: "Something went wrong, please try again." };

type WorkspaceRow = { name: string; display_name: string | null; logo_url: string | null; brand_color?: string | null };

export default async function SetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string; tur?: string }>;
}) {
  const { error, next, tur } = await searchParams;
  const yenileme = tur === "yenile";

  // Davet ya da şifre bağlantısı açıldıysa oturum vardır. Yoksa bağlantının
  // süresi dolmuş veya kullanılmıştır; form doldurtmadan baştan söylenir.
  /*
    Supabase ayarlı değilse oturum SORULAMAZ; sayfa "bağlantı geçersiz"
    hâliyle ayakta kalır (15.10.2026). Bu ekran /panel altında değil, davet
    postasındaki bağlantıdan açılıyor — yani ara katmanın /login'e indirdiği
    yollardan biri değil, kendi başına ayakta kalması gerekiyor.
  */
  const supabase = supabaseAyarlari() ? await createClient() : null;
  const auth = supabase ? (await supabase.auth.getClaims()).data : null;
  const signedIn = Boolean(auth?.claims?.sub);
  const email = typeof auth?.claims?.email === "string" ? auth.claims.email : null;

  // Katılınan kurum: davet edilen kişi hangi ekibe girdiğini görsün.
  /*
    HANGİ KURUM (16.10.2026). Eskiden kişinin kurum listesinin İLKİ
    alınıyordu: birden çok kurumdaki biri, seçili kurumu başka olsa da
    "AkademikMerkez ekibine hoş geldiniz" görüyordu. Sıra: kurumun kendi
    alan adı → seçili çalışma alanı (çerez) → tek kurumu varsa o. Birden
    çok kurumu olup hangisi olduğu belli değilse kurum adı YAZILMAZ —
    yanlış kurumu söylemektense genel karşılama.
  */
  let organization: { name: string; logo_url: string | null; color: string | null } | null = null;
  const hostBrand = await getLoginBrand();
  if (hostBrand) organization = { name: hostBrand.name, logo_url: hostBrand.logo_url, color: hostBrand.primary_color };
  if (!organization && signedIn && supabase) {
    const { data: rows } = await supabase.rpc("get_my_workspaces");
    const satirlar = (Array.isArray(rows) ? rows : []) as (WorkspaceRow & { organization_id?: string })[];
    const secili = (await cookies()).get(WORKSPACE_COOKIE)?.value;
    const row = satirlar.find((satir) => secili && satir.organization_id === secili) ?? (satirlar.length === 1 ? satirlar[0] : undefined);
    if (row) organization = { name: row.display_name || row.name, logo_url: row.logo_url ?? null, color: row.brand_color ?? null };
  }

  /*
    Müşteri alanı yeni kimlik düzeninde (30.11.2026); yönetim konağı bu
    teslimde eski kartında kaldı. Davet edilen kişi kurum markasını
    burada ilk kez görüyor: marka yukarıdaki sırayla bulunan kurumdan.
    Form alanları, gizli alanlar ve server action iki görünümde aynı.
  */
  if (!isManagementHost(hostFromHeaders(await headers()))) {
    return (
      <MusteriGorunumu
        error={error}
        next={next}
        yenileme={yenileme}
        signedIn={signedIn}
        email={email}
        marka={organization ? { name: organization.name, logo_url: organization.logo_url, primary_color: organization.color } : null}
      />
    );
  }

  return (
    <main className="login-shell" style={loginAccentStyle(organization?.color)}>
      <section className="login-brand">
        {organization ? (
          organization.logo_url ? <img src={organization.logo_url} alt={organization.name} /> : <span className="login-brand-name">{organization.name}</span>
        ) : (
          <img src="/arvoos-logo.png" alt="ArvoOS" />
        )}
        <div>
          <span>{organization ? "KURUM PANELİ" : "ARVOOS KURUM PANELİ"}</span>
          <h1>{!signedIn ? "Bağlantınızı yenileyelim." : yenileme ? "Yeni şifrenizi belirleyin." : organization ? `${organization.name} ekibine hoş geldiniz.` : "Hesabınıza hoş geldiniz."}</h1>
          <p>{signedIn
            ? yenileme
              ? "Eski şifreniz bu adımla geçersiz olur; sonraki girişlerinizde e-posta adresiniz ve yeni şifrenizi kullanırsınız."
              : "Panelinize girmeden önce kendi şifrenizi belirleyin. Bu adım yalnızca bir kez yapılır; sonraki girişlerinizde e-posta adresiniz ve bu şifreyi kullanırsınız."
            : "Güvenliğiniz için davet ve şifre bağlantıları tek kullanımlıktır ve kısa süre içinde geçerliliğini yitirir."}</p>
        </div>
      </section>
      <section className="login-form-wrap">
        {signedIn ? (
          <form action={setInitialPassword} className="login-card">
            <div className="login-card-brand">
              {organization?.logo_url ? <img src={organization.logo_url} alt={organization.name} className="login-card-logo" /> : <small>{organization ? organization.name : "ARVOOS"}</small>}
            </div>
            <span>{yenileme ? "ŞİFRE YENİLE" : "ŞİFRE OLUŞTUR"}</span>
            <h2>{yenileme ? "Yeni şifrenizi belirleyin" : "Kendi şifrenizi belirleyin"}</h2>
            <p>En az 8 karakterli bir şifre girin, panelinize hemen geçeceksiniz.</p>
            {email ? (
              <div className="login-account">
                <small>Giriş e-postanız</small>
                <b>{email}</b>
              </div>
            ) : null}
            {error && <div className="login-error" role="alert">{(errorMessages[error] ?? BILINMEYEN_HATA).tr}</div>}
            <input type="hidden" name="next" value={next ?? "/panel"} />
            {yenileme ? <input type="hidden" name="tur" value="yenile" /> : null}
            {/* Parola yöneticileri şifreyi doğru hesapla eşleştirsin diye */}
            {email ? <input type="hidden" name="username" autoComplete="username" value={email} /> : null}
            <label>Yeni şifre<input name="password" type="password" autoComplete="new-password" required minLength={8} placeholder="En az 8 karakter" /></label>
            <label>Şifreyi doğrula<input name="confirm_password" type="password" autoComplete="new-password" required minLength={8} placeholder="Şifreyi tekrar girin" /></label>
            <button type="submit">{yenileme ? "Yeni Şifreyi Kaydet" : "Şifreyi Kaydet ve Panele Gir"} <b>→</b></button>
          </form>
        ) : (
          <div className="login-card">
            <div className="login-card-brand">
              {organization?.logo_url ? <img src={organization.logo_url} alt={organization.name} className="login-card-logo" /> : <small>{organization ? organization.name : "ARVOOS"}</small>}
            </div>
            <span>BAĞLANTI GEÇERSİZ</span>
            <h2>Bu bağlantı artık kullanılamıyor</h2>
            <p>Davet veya şifre bağlantınızın süresi dolmuş ya da daha önce kullanılmış olabilir. E-posta adresinizle yeni bir bağlantı isteyebilir veya sizi davet eden yöneticiden yeni bir giriş bağlantısı gönderilmesini isteyebilirsiniz.</p>
            <Link href="/auth/forgot-password">Yeni bağlantı iste</Link>
            <Link href="/login">Giriş ekranına dön</Link>
          </div>
        )}
      </section>
    </main>
  );
}

async function MusteriGorunumu({ error, next, yenileme, signedIn, email, marka }: {
  error?: string;
  next?: string;
  yenileme: boolean;
  signedIn: boolean;
  email: string | null;
  marka: { name: string; logo_url: string | null; primary_color: string | null } | null;
}) {
  /* Dil SABİT Türkçe (MUSTERI_EKRAN_DILI). */
  const dil = MUSTERI_EKRAN_DILI;
  const t = ceviriciKur(dil);

  if (!signedIn) {
    return (
      <KurumKimlikYerlesimi marka={marka}>
        <header className="kg-baslik">
          <h1>{t({ tr: "Bu bağlantı artık kullanılamıyor", en: "This link can no longer be used" })}</h1>
          <p>
            {t({
              tr: "Davet veya şifre bağlantınızın süresi dolmuş ya da daha önce kullanılmış olabilir. Güvenliğiniz için bu bağlantılar tek kullanımlıktır. E-posta adresinizle yeni bir bağlantı isteyin ya da sizi davet eden yöneticiden yeni davet gönderilmesini isteyin.",
              en: "Your invitation or password link may have expired or already been used. For your security these links work only once. Request a new link with your email address, or ask the administrator who invited you to send a new invitation.",
            })}
          </p>
        </header>
        <div className="kg-eylemler">
          <Link className="kg-dugme kg-dugme--birincil kg-dugme--tam" href="/auth/forgot-password">
            {t({ tr: "Yeni bağlantı iste", en: "Request a new link" })}
          </Link>
          <Link className="kg-dugme kg-dugme--ikincil kg-dugme--tam" href="/login">
            {t({ tr: "Giriş ekranına dön", en: "Back to sign in" })}
          </Link>
        </div>
      </KurumKimlikYerlesimi>
    );
  }

  const baslik = yenileme
    ? t({ tr: "Yeni şifrenizi belirleyin", en: "Set your new password" })
    : marka
      ? t({ tr: `${marka.name} ekibine hoş geldiniz`, en: `Welcome to the ${marka.name} team` })
      : t({ tr: "Kendi şifrenizi belirleyin", en: "Set your own password" });
  const aciklama = yenileme
    ? t({
        tr: "Eski şifreniz bu adımla geçersiz olur. En az 8 karakterli bir şifre girin.",
        en: "Your old password stops working with this step. Enter a password of at least 8 characters.",
      })
    : t({
        tr: "Panelinize girmeden önce en az 8 karakterli bir şifre belirleyin. Bu adım yalnızca bir kez yapılır.",
        en: "Before entering your panel, set a password of at least 8 characters. You only do this once.",
      });

  return (
    <KurumKimlikYerlesimi marka={marka}>
      <header className="kg-baslik">
        <h1>{baslik}</h1>
        <p>{aciklama}</p>
      </header>

      {email ? (
        <div className="kg-hesap">
          <small>{t({ tr: "Giriş e-postanız", en: "Your sign-in email" })}</small>
          <b>{email}</b>
        </div>
      ) : null}

      {error ? (
        <div className="kg-bildirimler">
          <div className="kg-bildirim" data-ton="hata" role="alert">
            {t(errorMessages[error] ?? BILINMEYEN_HATA)}
          </div>
        </div>
      ) : null}

      <form className="kg-formu" action={setInitialPassword}>
        <input type="hidden" name="next" value={next ?? "/panel"} />
        {yenileme ? <input type="hidden" name="tur" value="yenile" /> : null}
        {/* Parola yöneticileri şifreyi doğru hesapla eşleştirsin diye */}
        {email ? <input type="hidden" name="username" autoComplete="username" value={email} /> : null}
        <SifreAlani
          dil={dil}
          name="password"
          etiket={t({ tr: "Yeni şifre", en: "New password" })}
          autoComplete="new-password"
          yerTutucu={t({ tr: "En az 8 karakter", en: "At least 8 characters" })}
          minLength={8}
          hataVar={error === "short" || error === "zayif" || error === "ayni"}
        />
        <SifreAlani
          dil={dil}
          name="confirm_password"
          etiket={t({ tr: "Şifreyi doğrula", en: "Confirm password" })}
          autoComplete="new-password"
          yerTutucu={t({ tr: "Şifreyi tekrar girin", en: "Enter the password again" })}
          minLength={8}
          hataVar={error === "mismatch"}
        />
        <GonderDugmesi
          metin={yenileme ? t({ tr: "Yeni şifreyi kaydet", en: "Save new password" }) : t({ tr: "Şifreyi kaydet ve panele gir", en: "Save password and continue" })}
          bekleyen={t({ tr: "Kaydediliyor…", en: "Saving…" })}
        />
      </form>
    </KurumKimlikYerlesimi>
  );
}
