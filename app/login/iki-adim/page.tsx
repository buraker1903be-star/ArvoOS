import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { guvenliDevam } from "@/lib/hesap-guvenligi/oturum-kapisi";
import { ikinciAdimiDogrula, ikinciAdimdanCik } from "./actions";
import "../login.css";
import "./iki-adim.css";

export const metadata: Metadata = { title: "İki adımlı doğrulama", robots: { index: false } };

const HATA: Record<string, string> = {
  bos: "Kodu yazın.",
  bicim: "Doğrulama uygulamasındaki 6 haneli kodu yazın.",
  hatali: "Kod doğrulanamadı. Uygulamadaki güncel kodu yazın; saatinizin doğru olduğundan emin olun.",
  kilitli: "Çok fazla hatalı deneme yapıldı. 5 dakika bekleyip yeniden deneyin.",
  sunucu: "Kod şu anda doğrulanamadı. Biraz sonra yeniden deneyin.",
};

/*
  İKİNCİ ADIM EKRANI. Ara katman, 2FA'sı etkin ve bu oturumda kodu henüz
  girilmemiş kişiyi buraya getirir; panel, API ve sunucu işlemleri kod
  girilene kadar kapalı (lib/hesap-guvenligi/oturum-kapisi.ts). Oturumu
  olmayan kişi girişe döner.

  Kurtarma kodu aynı ekranda ikinci bir yöntem: doğrulama uygulamasına
  erişimini kaybeden kişi 2FA'yı kurarken aldığı kodlardan birini yazar.
*/
export default async function IkiAdimSayfasi({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const p = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  const kurtarma = p.yontem === "kurtarma";
  const devam = guvenliDevam(p.devam);
  const hata = p.hata ? HATA[p.hata] ?? HATA.hatali : null;

  return (
    <main className="login-shell iki-adim-kabuk">
      <section className="login-form-wrap">
        <form action={ikinciAdimiDogrula} className="login-card iki-adim-kart">
          <span>İKİ ADIMLI DOĞRULAMA</span>
          <h2>{kurtarma ? "Kurtarma koduyla giriş" : "Doğrulama kodunu girin"}</h2>
          <p>
            {kurtarma
              ? "2FA'yı kurarken kaydettiğiniz kurtarma kodlarından birini yazın. Her kod bir kez kullanılır."
              : "Doğrulama uygulamanızın (Google Authenticator, Microsoft Authenticator, 1Password…) ArvoOS için ürettiği 6 haneli kodu yazın."}
          </p>
          {hata ? <div className="login-error" role="alert">{hata}</div> : null}
          <input type="hidden" name="devam" value={devam} />
          <input type="hidden" name="yontem" value={kurtarma ? "kurtarma" : "uygulama"} />
          {kurtarma ? (
            <label>Kurtarma kodu<input name="kod" autoComplete="off" autoCapitalize="characters" spellCheck={false} required placeholder="XXXXX-XXXXX" maxLength={20} autoFocus /></label>
          ) : (
            <label>6 haneli kod<input name="kod" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required placeholder="123456" maxLength={7} autoFocus /></label>
          )}
          <button type="submit">Doğrula <b>→</b></button>
          {kurtarma
            ? <a href={`/login/iki-adim${devam !== "/panel" ? `?devam=${encodeURIComponent(devam)}` : ""}`}>Doğrulama uygulamasındaki kodu kullan</a>
            : <a href={`/login/iki-adim?yontem=kurtarma${devam !== "/panel" ? `&devam=${encodeURIComponent(devam)}` : ""}`}>Doğrulama uygulamama erişemiyorum</a>}
          <small>Kurtarma kodunuz da yoksa info@arvo-os.com adresine başvurun.</small>
        </form>
        <form action={ikinciAdimdanCik} className="iki-adim-cikis">
          <button type="submit" className="iki-adim-cikis-dugme">Farklı hesapla giriş yap</button>
        </form>
      </section>
    </main>
  );
}
