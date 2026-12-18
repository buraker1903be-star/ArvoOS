import type { Metadata } from "next";
import { kurumOnizlemesi } from "@/lib/kurum-onizleme";
import { requestOrigin } from "@/app/_components/request-origin";
import Link from "next/link";
import { getLoginBrand } from "@/lib/login-branding";
import { KimlikKabugu, kimlikMarkasi } from "@/app/login/kimlik-kabugu";
import { GonderDugmesi } from "@/app/login/giris-formu";
import { kurumSimgeleri } from "@/lib/kurum-simgesi";
import { safeNextPath } from "@/lib/safe-redirect";
import { BAGLANTI_TURLERI, type BaglantiTuru } from "@/lib/kimlik-baglantisi";
import { baglantiyiDogrula } from "./actions";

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

export default async function BaglantiyiOnayla({ searchParams }: {
  searchParams: Promise<{ token_hash?: string; type?: string; next?: string; tur?: string }>;
}) {
  const { token_hash: tokenHash, type, next, tur } = await searchParams;
  const marka = await getLoginBrand();
  const gecerli = Boolean(tokenHash) && BAGLANTI_TURLERI.includes(type as BaglantiTuru);
  const metin = BASLIK[(gecerli ? type : "recovery") as BaglantiTuru];

  /* Kabuk ve logo seçimi giriş ekranıyla aynı (app/login/kimlik-kabugu.tsx). */
  const kabuk = await kimlikMarkasi(marka);

  return (
    <KimlikKabugu marka={kabuk} markaBasligi="Güvenli hesap erişimi." markaMetni="Güvenliğiniz için bağlantı ancak siz devam ettiğinizde kullanılır.">
      {gecerli ? (
        <>
          <header className="kg-baslik">
            <h1>{metin.baslik}</h1>
            <p>{metin.metin}</p>
          </header>
          <form action={baglantiyiDogrula} className="kg-formu">
            <input type="hidden" name="token_hash" value={tokenHash} />
            <input type="hidden" name="type" value={type} />
            <input type="hidden" name="next" value={safeNextPath(next)} />
            {tur === "yenile" ? <input type="hidden" name="tur" value="yenile" /> : null}
            <GonderDugmesi metin={metin.dugme} bekleyen="Doğrulanıyor…" />
          </form>
          <p className="kg-not">Bu işlemi siz başlatmadıysanız sayfayı kapatabilirsiniz; hesabınızda bir şey değişmez.</p>
        </>
      ) : (
        <>
          <header className="kg-baslik">
            <h1>Bu bağlantı eksik</h1>
            <p>E-postadaki bağlantı tam açılmamış olabilir. Bağlantıya e-postadaki düğmeden yeniden tıklayın ya da yeni bir bağlantı isteyin.</p>
          </header>
          <div className="kg-yollar">
            <Link className="kg-dugme kg-dugme--birincil kg-dugme--tam" href="/auth/forgot-password">Yeni bağlantı iste</Link>
            <Link className="kg-baglanti" href="/login">← Giriş ekranına dön</Link>
          </div>
        </>
      )}
    </KimlikKabugu>
  );
}
