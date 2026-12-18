import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { girisMarkasi } from "@/lib/takip-markasi";
import { logoAdresiMi } from "@/lib/kurum-logo-adresi";
import { loginAccentStyle, type LoginBrand } from "@/lib/login-branding";
import { KurumLogosu } from "@/app/_components/kurum-logosu";
import { GirisMarkaAlani } from "./giris-marka-alani";
import TemaSecici from "./tema-secici";
import "./login.css";
import "./login-konsol.css";
import "./kurum-girisi.css";
import "./giris-marka-alani.css";

/*
  PANEL GİRİŞ AKIŞININ ORTAK KABUĞU (18.12.2026).

  Giriş, Şifremi unuttum, bağlantıyı onayla, Yeni parola belirle ve İki
  adımlı doğrulama aynı ArvoLab kimlik yerleşimini (.kg-*) kullanıyor.
  Eskiden yalnızca /login yeni yerleşimdeydi (e60cf469); kişi "Şifremi
  unuttum"a basınca eski kart düzenine (login-shell) düşüyor, iki adımlı
  doğrulama ekranında kurumun logosu hiç yoktu. Kabuk tek yerde: logo
  seçimi, marka alanı ve yasal satır her ekranda aynı kuralla çiziliyor.

  LOGO KURALI (kurum sahibinin 18.12.2026 tarifi):
   • Sol (lacivert) marka alanı: Kurumsal Kimlik'teki TERS logo; yoksa
     normal logo. Logo hiç yoksa kurum adı. Altında "Powered by ArvoOS".
   • Sağda başlığın üstü: açık temada normal logo, koyu temada ters logo;
     ters yoksa koyu temada da normal logo. İkisi de görünür alanına
     göre kırpılıp okunur boyda çiziliyor (KurumLogosu) ve formun sol
     kenarıyla aynı hizada başlıyor.
  Kurum yoksa (paylaşılan adres, yönetim konağı) marka alanında resmî
  ArvoOS logosu; formun üstünde logo yok.
*/

export type KimlikMarkasi = {
  ad: string;
  kurum: LoginBrand | null;
  tersLogo: string | null;
  normalLogo: string | null;
};

/** Ekranın markası: kurumun alan adındaysa kurum (ters logo alan adı doğrulamasına bağlı, lib/takip-markasi), değilse ArvoOS. */
export async function kimlikMarkasi(kurum: LoginBrand | null): Promise<KimlikMarkasi> {
  if (!kurum) return { ad: "ArvoOS", kurum: null, tersLogo: null, normalLogo: null };
  const supabase = await createClient();
  const marka = await girisMarkasi(supabase, { organizationId: kurum.id }, logoAdresiMi);
  return {
    ad: marka.tur === "kurum" ? marka.ad : kurum.name,
    kurum,
    tersLogo: marka.tur === "kurum" ? marka.tersLogo : null,
    normalLogo: logoAdresiMi(kurum.logo_url) ? kurum.logo_url : null,
  };
}

export function KimlikKabugu({ marka, children, markaBasligi, markaMetni }: {
  marka: KimlikMarkasi;
  children: ReactNode;
  markaBasligi?: string;
  markaMetni?: string;
}) {
  const { kurum, ad, tersLogo, normalLogo } = marka;
  const yasal = kurum ? (
    <>
      <span>© {new Date().getFullYear()} {ad}</span>
      <a href="https://arvo-os.com/gizlilik" target="_blank" rel="noreferrer">Gizlilik ve KVKK</a>
      {kurum.website_url ? <a href={kurum.website_url} target="_blank" rel="noreferrer">{alanAdiYazisi(kurum.website_url)}</a> : null}
    </>
  ) : (
    <>
      <span>© {new Date().getFullYear()} ArvoCulture Group</span>
      <a href="https://arvo-os.com/gizlilik" target="_blank" rel="noreferrer">Gizlilik ve KVKK</a>
      <a href="https://arvo-os.com" target="_blank" rel="noreferrer">arvo-os.com</a>
    </>
  );
  const markaLogosu = tersLogo ?? normalLogo;

  return (
    <div className={kurum ? "kg-kimlik kg-kurum" : "kg-kimlik"} style={kurum ? loginAccentStyle(kurum.primary_color) : undefined}>
      <div className="kg-form">
        <div className="kg-arac">
          <TemaSecici dil="tr" />
        </div>
        <main className="kg-icerik">
          <div className="kg-kutu">
            {normalLogo || tersLogo ? (
              <div className="kg-kurum-logolari" data-ters={tersLogo ? "var" : "yok"}>
                {normalLogo ? <KurumLogosu className="kg-kurum-logo" zemin="acik" src={normalLogo} alt={ad} /> : null}
                {tersLogo ? <KurumLogosu className="kg-kurum-logo" zemin="koyu" src={tersLogo} alt={ad} /> : null}
              </div>
            ) : null}
            {children}
          </div>
        </main>
        <footer className="kg-yasal kg-yasal--form">{yasal}</footer>
      </div>
      <aside className="kg-marka" aria-label={ad}>
        {kurum ? (
          <div className="prt-kg-marka" data-marka={tersLogo ? "kurum-ters-logo" : normalLogo ? "kurum-normal-logo" : "kurum-ad"}>
            {markaLogosu ? <KurumLogosu className="kg-marka-logo" src={markaLogosu} alt={ad} /> : <p className="prt-kg-kurum">{ad}</p>}
            <p className="prt-kg-imza">
              <span>Powered by</span>
              <img src="/brand/arvoos-on-dark-160.png" srcSet="/brand/arvoos-on-dark-160.png 1x, /brand/arvoos-on-dark-320.png 2x, /brand/arvoos-on-dark-480.png 3x"
                alt="ArvoOS" width={63} height={12} />
            </p>
          </div>
        ) : (
          <GirisMarkaAlani marka={{ tur: "arvoos" }} />
        )}
        <div className="kg-marka-govde">
          <p className="kg-marka-baslik">{markaBasligi ?? (kurum ? "Ekibinizin tüm işleri tek panelde." : "Ekibinizin tüm süreçleri, tek ve güvenli çalışma alanında.")}</p>
          <p className="kg-marka-metin">{markaMetni ?? (kurum ? "Talepler, teklifler, operasyon ve finans; size tanımlanan yetkilerle." : "Kurumunuza tanımlanan modüllere ve yetkilerinize göre ArvoOS paneline erişin.")}</p>
        </div>
        <footer className="kg-yasal kg-yasal--marka">{yasal}</footer>
      </aside>
    </div>
  );
}

/* "https://www.akademikmerkez.com/" → "akademikmerkez.com"; ayrıştırılamazsa adres olduğu gibi. */
function alanAdiYazisi(adres: string): string {
  try { return new URL(adres).hostname.replace(/^www\./, ""); } catch { return adres; }
}

/** Bildirim kutusu: hata kırmızı, bilgi/başarı ayrı tonda (kurum-girisi.css). */
export function KimlikBildirimi({ ton, children }: { ton: "hata" | "bilgi" | "basari"; children: ReactNode }) {
  return (
    <div className="kg-bildirimler">
      <div className="kg-bildirim" data-ton={ton} role={ton === "hata" ? "alert" : "status"}>{children}</div>
    </div>
  );
}
