"use client";

import { login } from "./actions";
import { ceviriciKur, type Dil } from "@/lib/konsol-giris/dil";
import GonderDugmesi from "./gonder-dugmesi";
import SifreAlani from "./sifre-alani";

/*
  YÖNETİM GİRİŞ FORMU (26.11.2026).

  İşaretleme ve davranış ArvoLab'ın çalışan giriş formundan alındı
  (app/_components/giris-formu.tsx + ui/sifre-girdisi.tsx +
  kimlik/gonder-dugmesi.tsx, canlı commit b3fab7a4): etiket üstte,
  zorunluluk yıldızı, şifre alanının içinde göster/gizle, "Şifremi
  unuttum" şifrenin ALTINDA sağda, tam genişlikte gönder düğmesi.

  İstemci bileşeni yalnızca iki şey için: şifreyi göster/gizle ve
  gönderim sürerken düğmenin kilitlenmesi. Doğrulama ve yönlendirme
  sunucuda (app/login/actions.ts → login); form JavaScript yüklenmeden
  de çalışır.

  ALAN ADLARI VE autocomplete DEĞİŞMEDİ (email, password): tarayıcının
  kayıtlı şifre doldurması onlara bakıyor ve server action aynı.
  Sekme sırası e-posta → şifre → göster/gizle → şifremi unuttum → giriş.

  30.11.2026: müşteri girişi de bu formu kullanıyor (kurumGirisi). Tek
  fark yer tutucu: yönetim hesapları arvo-os.com adresli, müşterininki
  kurumun kendi adresi. Gönder düğmesi ve şifre alanı ayrı dosyalara
  alındı (gonder-dugmesi.tsx, sifre-alani.tsx); işaretleme aynı kaldı.
*/
/* Dil KODU alınır, çevirici burada kurulur: sunucudan istemciye
   fonksiyon geçirilemez (bkz. tema-secici.tsx). */
export default function GirisFormu({ dil, hataVar, eposta, kurumGirisi = false }: { dil: Dil; hataVar: boolean; eposta: string; kurumGirisi?: boolean }) {
  const t = ceviriciKur(dil);
  return (
    <form className="kg-formu" action={login}>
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
          placeholder={kurumGirisi ? t({ tr: "adiniz@kurum.com", en: "name@company.com" }) : t({ tr: "adiniz@arvo-os.com", en: "name@arvo-os.com" })}
          defaultValue={eposta}
          aria-invalid={hataVar ? true : undefined}
          required
        />
      </div>

      <div className="kg-sifre">
        <SifreAlani
          dil={dil}
          name="password"
          etiket={t({ tr: "Şifre", en: "Password" })}
          autoComplete="current-password"
          yerTutucu={t({ tr: "Şifrenizi girin", en: "Enter your password" })}
          hataVar={hataVar}
        />
        <div className="kg-satir">
          <a className="kg-baglanti" href="/auth/forgot-password">
            {t({ tr: "Şifremi unuttum", en: "Forgot password" })}
          </a>
        </div>
      </div>

      <GonderDugmesi metin={t({ tr: "Giriş yap", en: "Sign in" })} bekleyen={t({ tr: "Giriş yapılıyor…", en: "Signing in…" })} />
    </form>
  );
}
