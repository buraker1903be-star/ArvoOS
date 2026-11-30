import type { Metadata } from "next";
import { kurumOnizlemesi } from "@/lib/kurum-onizleme";
import { requestOrigin } from "@/app/_components/request-origin";
import Link from "next/link";
import { getLoginBrand, loginAccentStyle } from "@/lib/login-branding";
import { kurumSimgeleri } from "@/lib/kurum-simgesi";
import { safeNextPath } from "@/lib/safe-redirect";
import { BAGLANTI_TURLERI, type BaglantiTuru } from "@/lib/kimlik-baglantisi";
import { baglantiyiDogrula } from "./actions";
import "../../login/login.css";
import { headers } from "next/headers";
import { hostFromHeaders, isManagementHost } from "@/lib/site/host-rules";
import { ceviriciKur, MUSTERI_EKRAN_DILI, type Metin } from "@/lib/konsol-giris/dil";
import KurumKimlikYerlesimi from "../../login/kurum-kimlik-yerlesimi";
import GonderDugmesi from "../../login/gonder-dugmesi";

/*
  BAĞLANTIYI ONAYLA (16.10.2026).

  Davet ve şifre bağlantıları buraya iner; tek kullanımlık jeton ANCAK
  "Devam et"e basılınca harcanır (./actions). Eskiden /auth/callback onu
  sayfa açılır açılmaz harcıyordu ve kurumsal posta tarayıcıları
  bağlantıyı kullanıcıdan önce açtığında kişi tıkladığında "süresi
  dolmuş" görüyordu. Bir düğme fazlası, kaybolan davetten ucuz.
*/

export async function generateMetadata(): Promise<Metadata> {
  const marka = await getLoginBrand();
  if (!marka) return { title: "Devam et", description: "Bağlantınızı onaylayın." };
  const baslik = `${marka.name} | Devam et`;
  const aciklama = `${marka.name} hesabınız için bağlantıyı onaylayın.`;
  // Davet ve şifre bağlantısı e-postayla gidiyor; önizlemede kurumun adı ve logosu görünsün (lib/kurum-onizleme).
  return { title: baslik, description: aciklama, icons: kurumSimgeleri(marka), ...kurumOnizlemesi({ kurumAdi: marka.name, logoUrl: marka.logo_url, baslik, aciklama, koken: await requestOrigin() }) };
}

const BASLIK: Record<BaglantiTuru, { ust: string; baslik: string; metin: string; dugme: string }> = {
  invite: { ust: "DAVET", baslik: "Davetinizi kabul edin", metin: "Devam ettiğinizde hesabınız etkinleşir ve kendi şifrenizi belirlersiniz.", dugme: "Daveti Kabul Et" },
  recovery: { ust: "ŞİFRE YENİLEME", baslik: "Şifrenizi yenileyin", metin: "Devam ettiğinizde yeni şifrenizi belirleyeceğiniz ekran açılır.", dugme: "Devam Et" },
  magiclink: { ust: "GÜVENLİ GİRİŞ", baslik: "Giriş bağlantınız", metin: "Devam ettiğinizde hesabınıza giriş yapılır.", dugme: "Giriş Yap" },
  signup: { ust: "E-POSTA DOĞRULAMA", baslik: "E-postanızı doğrulayın", metin: "Devam ettiğinizde e-posta adresiniz doğrulanır.", dugme: "Doğrula" },
  email: { ust: "E-POSTA DOĞRULAMA", baslik: "E-postanızı doğrulayın", metin: "Devam ettiğinizde e-posta adresiniz doğrulanır.", dugme: "Doğrula" },
};

/* Müşteri ekranının iki dilli metinleri (30.11.2026). Yönetim konağının eski kartı yukarıdaki BASLIK'ı okumaya devam eder. */
const MUSTERI_METNI: Record<BaglantiTuru, { baslik: Metin; metin: Metin; dugme: Metin }> = {
  invite: {
    baslik: { tr: "Davetinizi kabul edin", en: "Accept your invitation" },
    metin: { tr: "Devam ettiğinizde hesabınız etkinleşir ve kendi şifrenizi belirlersiniz.", en: "When you continue, your account is activated and you set your own password." },
    dugme: { tr: "Daveti kabul et", en: "Accept invitation" },
  },
  recovery: {
    baslik: { tr: "Şifrenizi yenileyin", en: "Reset your password" },
    metin: { tr: "Devam ettiğinizde yeni şifrenizi belirleyeceğiniz ekran açılır.", en: "When you continue, the screen for your new password opens." },
    dugme: { tr: "Devam et", en: "Continue" },
  },
  magiclink: {
    baslik: { tr: "Giriş bağlantınız", en: "Your sign-in link" },
    metin: { tr: "Devam ettiğinizde hesabınıza giriş yapılır.", en: "When you continue, you are signed in to your account." },
    dugme: { tr: "Giriş yap", en: "Sign in" },
  },
  signup: {
    baslik: { tr: "E-postanızı doğrulayın", en: "Verify your email" },
    metin: { tr: "Devam ettiğinizde e-posta adresiniz doğrulanır.", en: "When you continue, your email address is verified." },
    dugme: { tr: "Doğrula", en: "Verify" },
  },
  email: {
    baslik: { tr: "E-postanızı doğrulayın", en: "Verify your email" },
    metin: { tr: "Devam ettiğinizde e-posta adresiniz doğrulanır.", en: "When you continue, your email address is verified." },
    dugme: { tr: "Doğrula", en: "Verify" },
  },
};

export default async function BaglantiyiOnayla({ searchParams }: {
  searchParams: Promise<{ token_hash?: string; type?: string; next?: string; tur?: string }>;
}) {
  const { token_hash: tokenHash, type, next, tur } = await searchParams;
  const marka = await getLoginBrand();
  const gecerli = Boolean(tokenHash) && BAGLANTI_TURLERI.includes(type as BaglantiTuru);
  const metin = BASLIK[(gecerli ? type : "recovery") as BaglantiTuru];

  /*
    Müşteri alanı yeni kimlik düzeninde (30.11.2026); yönetim konağı eski
    kartında kaldı. Jeton yine YALNIZCA düğmeye basılınca harcanır: gizli
    alanlar ve server action iki görünümde aynı.
  */
  if (!isManagementHost(hostFromHeaders(await headers()))) {
    /* Dil SABİT Türkçe (MUSTERI_EKRAN_DILI). */
    const t = ceviriciKur(MUSTERI_EKRAN_DILI);
    const m = MUSTERI_METNI[(gecerli ? type : "recovery") as BaglantiTuru];
    return (
      <KurumKimlikYerlesimi marka={marka}>
        {gecerli ? (
          <>
            <header className="kg-baslik">
              <h1>{t(m.baslik)}</h1>
              <p>{t(m.metin)}</p>
            </header>
            <form className="kg-formu" action={baglantiyiDogrula}>
              <input type="hidden" name="token_hash" value={tokenHash} />
              <input type="hidden" name="type" value={type} />
              <input type="hidden" name="next" value={safeNextPath(next)} />
              {tur === "yenile" ? <input type="hidden" name="tur" value="yenile" /> : null}
              <GonderDugmesi metin={t(m.dugme)} bekleyen={t({ tr: "Doğrulanıyor…", en: "Verifying…" })} />
            </form>
            <div className="kg-alt">
              <small>
                {t({
                  tr: "Güvenliğiniz için bağlantı ancak siz devam ettiğinizde kullanılır. Bu işlemi siz başlatmadıysanız sayfayı kapatabilirsiniz; hesabınızda bir şey değişmez.",
                  en: "For your security the link is used only when you continue. If you did not start this, you can close the page; nothing changes in your account.",
                })}
              </small>
            </div>
          </>
        ) : (
          <>
            <header className="kg-baslik">
              <h1>{t({ tr: "Bu bağlantı eksik", en: "This link is incomplete" })}</h1>
              <p>
                {t({
                  tr: "E-postadaki bağlantı tam açılmamış olabilir. Bağlantıya e-postadaki düğmeden yeniden tıklayın ya da yeni bir bağlantı isteyin.",
                  en: "The link in the email may not have opened completely. Click the button in the email again or request a new link.",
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
          </>
        )}
      </KurumKimlikYerlesimi>
    );
  }

  return (
    <main className="login-shell" style={loginAccentStyle(marka?.primary_color)}>
      <section className="login-brand">
        {marka ? (marka.logo_url ? <img src={marka.logo_url} alt={marka.name} /> : <span className="login-brand-name">{marka.name}</span>) : <img src="/arvoos-logo.png" alt="ArvoOS" />}
        <div>
          <span>GÜVENLİ HESAP ERİŞİMİ</span>
          <h1>{metin.baslik}.</h1>
          <p>Güvenliğiniz için bağlantı ancak siz devam ettiğinizde kullanılır.</p>
        </div>
      </section>
      <section className="login-form-wrap">
        {gecerli ? (
          <form action={baglantiyiDogrula} className="login-card">
            <div className="login-card-brand">
              {marka?.logo_url ? <img src={marka.logo_url} alt={marka.name} className="login-card-logo" /> : <small>{marka ? marka.name : "ARVOOS"}</small>}
            </div>
            <span>{metin.ust}</span>
            <h2>{metin.baslik}</h2>
            <p>{metin.metin}</p>
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="type" value={type} />
            <input type="hidden" name="next" value={safeNextPath(next)} />
            {tur === "yenile" ? <input type="hidden" name="tur" value="yenile" /> : null}
            <button type="submit">{metin.dugme} <b>→</b></button>
            <small>Bu işlemi siz başlatmadıysanız sayfayı kapatabilirsiniz; hesabınızda bir şey değişmez.</small>
          </form>
        ) : (
          <div className="login-card">
            <span>BAĞLANTI GEÇERSİZ</span>
            <h2>Bu bağlantı eksik</h2>
            <p>E-postadaki bağlantı tam açılmamış olabilir. Bağlantıya e-postadaki düğmeden yeniden tıklayın ya da yeni bir bağlantı isteyin.</p>
            <Link href="/auth/forgot-password">Yeni bağlantı iste</Link>
            <Link href="/login">Giriş ekranına dön</Link>
          </div>
        )}
      </section>
    </main>
  );
}
