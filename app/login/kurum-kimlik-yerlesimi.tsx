import type { CSSProperties, ReactNode } from "react";
import { getLoginBrand } from "@/lib/login-branding";
import { ceviriciKur, MUSTERI_EKRAN_DILI } from "@/lib/konsol-giris/dil";
import { kurumVurgusu } from "@/lib/konsol-giris/kurum-vurgusu";
import { gizlilikBaglantisi } from "@/lib/konsol-giris/kurum-gizlilik";
import TemaSecici from "./tema-secici";
import "./login-konsol.css";
import "./login-kurum.css";

/*
  MÜŞTERİ KİMLİK YERLEŞİMİ (30.11.2026).

  Giriş, şifremi unuttum, şifre belirleme ve bağlantı onayı MÜŞTERİ
  alanında (app.arvo-os.com ve kurumların kendi alan adları) bu iskeleti
  kullanır. Kaynak ArvoLab'ın kimlik yerleşimi
  (app/_components/kimlik/kimlik-yerlesimi.tsx, commit b3fab7a4):
  solda marka alanı, sağda ~400 px'lik kartsız tek sütun form, telefonda
  marka alanı ince bir şeride iner.

  Eskiden dört ekran lacivert-şampanya zemin üstünde ortada bir karttı
  (login.css) ve yazı tipi Manrope/Cormorant zincirindeydi; panelin
  Inter'iyle ayrışıyordu. Yönetim girişi 26.11.2026'da ArvoLab düzenine
  geçmişti (app/login/page.tsx → YonetimGirisi); müşteri tarafı aynı
  .kg- sınıflarını kullanır, YALNIZCA kurum markasını ve vurgu rengini
  login-kurum.css'te kendi .kg-kimlik--kurum sınıfı altında ekler.
  Yönetim ekranının kuralları değişmedi.

  Yönetim konağı bu bileşeni KULLANMAZ: çağıran sayfa host'a bakıp eski
  görünümü ya da YonetimGirisi'ni seçer. Kurucunun şifre sıfırlama
  ekranları bu teslimde bilerek eski kart düzeninde kaldı (kapsam
  müşteri alanı).

  Marka: özel alan adında kurumun kayıtlı logosu (beyaz bir plaka
  üstünde — kurum logoları çoğunlukla açık zemin için çizilmiş, koyu
  marka alanında kayboluyordu) ya da logo yoksa kurum adı; paylaşılan
  alanda resmî ArvoOS logosu. Vurgu rengi kurumun primary_color'ı;
  türetilen tonlar kontrastı ölçülerek seçilir (lib/konsol-giris/
  kurum-vurgusu.ts), geçersiz renkte ArvoOS laciverti kalır.

  Dil SABİT Türkçe ve dil seçicisi YOK (MUSTERI_EKRAN_DILI): panel
  Türkçe olduğu sürece kimlik ekranları İngilizce açılmaz. Tema seçicisi
  kalıyor; tema panelle ortak anahtarda.

  DOM sırası ArvoLab'daki gibi: önce form, sonra marka alanı (CSS order
  ile sola/üste alınır). Marka alanının etkileşimli öğeleri (kurum
  sitesi bağlantısı, yasal bağlantılar) DOM'da önde olsa klavye
  kullanıcısı forma ulaşmadan onlardan geçerdi.
*/
export type KurumMarkasi = {
  name: string;
  logo_url: string | null;
  primary_color: string | null;
  website_url?: string | null;
} | null;

export default async function KurumKimlikYerlesimi({ marka, children }: { marka: KurumMarkasi; children: ReactNode }) {
  const t = ceviriciKur(MUSTERI_EKRAN_DILI);
  const vurgu = kurumVurgusu(marka?.primary_color);
  /*
    Özel alan mı: getLoginBrand yalnızca DOĞRULANMIŞ bir kurum alan
    adında marka döndürür (resolve_organization_by_domain). Bilerek
    `marka`ya bakılmıyor: şifre belirleme paylaşılan alanda da davetlinin
    kurumunu marka olarak gösterebiliyor, ama orası hâlâ ArvoOS'un alanı.
  */
  const ozelAlan = Boolean(await getLoginBrand());
  const gizlilik = gizlilikBaglantisi({ ozelAlan });

  /*
    Yasal satır iki kez çizilir (marka alanının dibi ve formun altı);
    yalnızca biri görünür, gizli olan display:none olduğu için ekran
    okuyucu tek kez okur. Kurum markasıyla arvo-os.com bağlantısı yok:
    ekran kurumun ekranı. Gizlilik bağlantısının kuralı
    lib/konsol-giris/kurum-gizlilik.ts'te.
  */
  const yasal = (
    <>
      <span>© {new Date().getFullYear()} {marka ? marka.name : "ArvoCulture Group"}</span>
      {gizlilik ? (
        <a href={gizlilik} target="_blank" rel="noreferrer">
          {t({ tr: "Gizlilik ve KVKK", en: "Privacy" })}
        </a>
      ) : null}
      {marka ? null : (
        <a href="https://arvo-os.com" target="_blank" rel="noreferrer">
          arvo-os.com
        </a>
      )}
    </>
  );

  const kimlik = marka ? (
    <span className="kg-kurum">
      {marka.logo_url ? (
        <span className="kg-kurum-plaka">
          {/* Kurum logosu dış adresten; next/image alan adı listesi gerektirirdi. */}
          <img src={marka.logo_url} alt={marka.name} />
        </span>
      ) : (
        <span className="kg-kurum-ad">{marka.name}</span>
      )}
      <span className="kg-kurum-alt">{t({ tr: "ArvoOS altyapısıyla", en: "Powered by ArvoOS" })}</span>
    </span>
  ) : (
    /* Resmî koyu zemin varyantı, yönetim girişindekiyle aynı dosyalar ve ölçü. */
    <img
      className="kg-logo"
      src="/brand/arvoos-on-dark-320.png"
      srcSet="/brand/arvoos-on-dark-160.png 160w, /brand/arvoos-on-dark-320.png 320w, /brand/arvoos-on-dark-480.png 480w"
      sizes="(max-width: 900px) 128px, 160px"
      alt="ArvoOS"
      width={320}
      height={61}
    />
  );

  return (
    <div className="kg-kimlik kg-kimlik--kurum" data-vurgu={vurgu?.ton} style={vurgu?.degiskenler as CSSProperties | undefined}>
      <div className="kg-form">
        <div className="kg-arac">
          <TemaSecici dil={MUSTERI_EKRAN_DILI} />
        </div>
        <main className="kg-icerik">
          <div className="kg-kutu">{children}</div>
        </main>
        <footer className="kg-yasal kg-yasal--form">{yasal}</footer>
      </div>
      <aside className="kg-marka" aria-label={marka?.name ?? "ArvoOS"}>
        {marka?.website_url ? (
          <a className="kg-kurum-site" href={marka.website_url} target="_blank" rel="noreferrer" aria-label={marka.name}>
            {kimlik}
          </a>
        ) : (
          kimlik
        )}
        <div className="kg-marka-govde">
          <p className="kg-marka-baslik">{t({ tr: "Ekibinizin çalışma alanı.", en: "Your team's workspace." })}</p>
          <p className="kg-marka-metin">
            {t({ tr: "Talepler, teklifler ve operasyon tek bir yerde.", en: "Requests, proposals and operations in one place." })}
          </p>
        </div>
        <footer className="kg-yasal kg-yasal--marka">{yasal}</footer>
      </aside>
    </div>
  );
}
