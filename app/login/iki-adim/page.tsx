import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { guvenliDevam } from "@/lib/hesap-guvenligi/oturum-kapisi";
import { ikinciAdimiDogrula, ikinciAdimdanCik } from "./actions";
import { getLoginBrand } from "@/lib/login-branding";
import { KimlikBildirimi, KimlikKabugu, kimlikMarkasi } from "../kimlik-kabugu";
import { GonderDugmesi } from "../giris-formu";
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

  /* Kurumun alan adında giriş ekranıyla aynı kabuk ve logo (app/login/kimlik-kabugu.tsx); eskiden logosuz tek kart. */
  const marka = await kimlikMarkasi(await getLoginBrand());
  const devamEki = devam !== "/panel" ? `devam=${encodeURIComponent(devam)}` : "";

  return (
    <KimlikKabugu marka={marka} markaBasligi="Hesabınız iki adımlı doğrulamayla korunuyor." markaMetni="Şifrenizden sonra doğrulama uygulamanızdaki kodu girdiğinizde panel açılır.">
      <header className="kg-baslik">
        <h1>{kurtarma ? "Kurtarma koduyla giriş" : "Doğrulama kodunu girin"}</h1>
        <p>
          {kurtarma
            ? "2FA'yı kurarken kaydettiğiniz kurtarma kodlarından birini yazın. Her kod bir kez kullanılır."
            : "Doğrulama uygulamanızın (Google Authenticator, Microsoft Authenticator, 1Password…) ArvoOS için ürettiği 6 haneli kodu yazın."}
        </p>
      </header>
      {hata ? <KimlikBildirimi ton="hata">{hata}</KimlikBildirimi> : null}
      <form action={ikinciAdimiDogrula} className="kg-formu" data-testid="iki-adim-formu">
        <input type="hidden" name="devam" value={devam} />
        <input type="hidden" name="yontem" value={kurtarma ? "kurtarma" : "uygulama"} />
        <div className="kg-alan">
          {kurtarma ? (
            <>
              <label className="kg-etiket" htmlFor="kod">Kurtarma kodu<span className="kg-zorunlu" aria-hidden="true">*</span></label>
              <input id="kod" name="kod" className="kg-girdi" autoComplete="off" autoCapitalize="characters" spellCheck={false} required placeholder="XXXXX-XXXXX" maxLength={20} autoFocus aria-invalid={hata ? true : undefined} />
            </>
          ) : (
            <>
              <label className="kg-etiket" htmlFor="kod">6 haneli kod<span className="kg-zorunlu" aria-hidden="true">*</span></label>
              <input id="kod" name="kod" className="kg-girdi iki-adim-kod" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required placeholder="123456" maxLength={7} autoFocus aria-invalid={hata ? true : undefined} />
            </>
          )}
        </div>
        <GonderDugmesi metin="Doğrula" bekleyen="Doğrulanıyor…" />
      </form>
      <div className="kg-yollar">
        {kurtarma
          ? <a className="kg-baglanti" href={`/login/iki-adim${devamEki ? `?${devamEki}` : ""}`}>Doğrulama uygulamasındaki kodu kullan</a>
          : <a className="kg-baglanti" href={`/login/iki-adim?yontem=kurtarma${devamEki ? `&${devamEki}` : ""}`}>Doğrulama uygulamama erişemiyorum</a>}
        <form action={ikinciAdimdanCik} className="iki-adim-cikis">
          <button type="submit" className="kg-baglanti kg-duz-dugme">Farklı hesapla giriş yap</button>
        </form>
      </div>
      <p className="kg-not">Kurtarma kodunuz da yoksa info@arvo-os.com adresine başvurun.</p>
    </KimlikKabugu>
  );
}
