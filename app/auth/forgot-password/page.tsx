import type { Metadata } from "next";
import { kurumOnizlemesi } from "@/lib/kurum-onizleme";
import { requestOrigin } from "@/app/_components/request-origin";
import Link from "next/link";
import { getLoginBrand } from "@/lib/login-branding";
import { requestPasswordReset } from "./actions";
import { KimlikBildirimi, KimlikKabugu, kimlikMarkasi } from "@/app/login/kimlik-kabugu";
import { GonderDugmesi } from "@/app/login/giris-formu";
import { kurumSimgeleri } from "@/lib/kurum-simgesi";
import { hatirlananEposta } from "@/lib/eposta-hatirla";
import { HashOturumu } from "./hash-oturumu";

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

const errorMessages: Record<string, string> = {
  invalid: "Geçerli bir e-posta adresi girin.",
  failed: "Şifre yenileme e-postası gönderilemedi. Lütfen tekrar deneyin.",
  rate_limit: "Çok kısa sürede birden fazla bağlantı istendi. Birkaç dakika bekleyip yalnızca bir kez yeniden deneyin.",
  service: "E-posta servisi şu anda yanıt vermedi. Birkaç dakika sonra yeniden deneyin.",
  expired: "Bu bağlantı kullanılmış, süresi dolmuş veya daha yeni bir bağlantı tarafından geçersiz kılınmış. Lütfen yeni bağlantı isteyin.",
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; sent?: string }>;
}) {
  const { error, sent } = await searchParams;
  /* E-posta adresten değil kısa ömürlü çerezden (lib/eposta-hatirla). */
  const email = error || sent ? await hatirlananEposta() : "";
  /* Kurumun kendi alan adında giriş ekranıyla aynı kabuk ve marka (app/login/kimlik-kabugu.tsx). */
  const marka = await kimlikMarkasi(await getLoginBrand());

  return (
    <KimlikKabugu marka={marka} markaBasligi="Şifrenizi birkaç adımda güvenle yenileyin." markaMetni={marka.kurum ? `${marka.ad} panelinde kullandığınız e-posta adresine tek kullanımlık bir yenileme bağlantısı gönderilir.` : "Kurumsal e-posta adresinize tek kullanımlık bir yenileme bağlantısı gönderilir."}>
      <header className="kg-baslik">
        <h1>Şifrenizi mi unuttunuz?</h1>
        <p>E-posta adresinizi yazın. Hesabınız kayıtlıysa şifre yenileme bağlantısı bu adrese gönderilir.</p>
      </header>
      {/* Eski biçimli davet bağlantısı oturumu #… kısmında getirir; yakalayıcı onu kurar (hash-oturumu.tsx). */}
      <HashOturumu />
      {error ? (
        <div className="kg-bildirimler">
          <div className="kg-bildirim" data-ton="hata" role="alert" data-sunucu-hatasi="">{errorMessages[error] ?? "Bir hata oluştu."}</div>
        </div>
      ) : null}
      {sent === "1" ? <KimlikBildirimi ton="basari">Şifre yenileme bağlantısı {email ? `${email} adresine ` : ""}gönderildi. Gelen kutunuzu ve spam klasörünüzü kontrol edin.</KimlikBildirimi> : null}
      <form action={requestPasswordReset} className="kg-formu">
        <div className="kg-alan">
          <label className="kg-etiket" htmlFor="email">E-posta adresi<span className="kg-zorunlu" aria-hidden="true">*</span></label>
          <input id="email" name="email" type="email" className="kg-girdi" autoComplete="email" inputMode="email" required placeholder="adiniz@kurum.com" defaultValue={email ?? ""} aria-invalid={error === "invalid" ? true : undefined} />
        </div>
        <GonderDugmesi metin="Yenileme bağlantısı gönder" bekleyen="Gönderiliyor…" />
      </form>
      <div className="kg-yollar">
        <Link className="kg-baglanti" href="/login">← Giriş ekranına dön</Link>
      </div>
      <p className="kg-not">Bağlantı tek kullanımlıktır ve kısa süre geçerlidir. Birden fazla e-posta aldıysanız yalnızca en son gelen bağlantıyı açın.</p>
    </KimlikKabugu>
  );
}
