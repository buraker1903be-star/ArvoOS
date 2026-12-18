import Link from "next/link";
import { logoAdresiMi } from "@/lib/kurum-logo-adresi";
import { KurumLogosu } from "@/app/_components/kurum-logosu";

/*
  SOL MENÜ MARKA ALANI (03.12.2026, kurum sahibinin tarifi).

  Eskiden üç durumda da üstte "ArvoOS" yazısı, altında kurum simgesi ve
  adı vardı; kendi alan adıyla çalışan kurumun ekibi menünün tepesinde
  başka bir markayı görüyordu. Şimdi ölçüt kurumun ÖZEL ALAN ADI:

   • Doğrulanmış (custom_domain_status = 'verified') alan adı varsa üstte
     kurumun logosu (Ayarlar → Kurumsal kimlik, logo_url), logo yoksa
     kurum adı; altında küçük resmî ArvoOS logosuyla "katkılarıyla".
   • Yoksa üstte resmî ArvoOS logosu, altında kurum adı (simgesiyle).

  "Doğrulanmış" = alan adı kuruma yönlendiriliyor (resolve_organization_by_domain
  yalnızca verified kaydı çözüyor; bağlantılar da yalnızca onu kullanıyor,
  lib/public-host.ts). Sol menü iki temada da koyu zeminde: ArvoOS logosu
  hep koyu zemin sürümü (-on-dark).

  KURUM LOGOSU MENÜNÜN ZEMİNİNE GÖRE (18.12.2026, kurum sahibinin tarifi):
  menü açık temada da lacivert, bu yüzden her iki temada TERS logo
  (Kurumsal Kimlik → Koyu zemin için logo, logo_acik_url), levhasız.
  Ters logo yoksa normal logo açık levhanın üstünde (koyu menüde
  kaybolmasın). Eskiden ters logo hiç kullanılmıyordu: normal logo beyaz
  levhada ve tuvalinin boşluğuyla 168×32'lik kutuya sığdırılıyordu;
  AkademikMerkez'in 1920×1080'lik dosyasında yazı okunmaz kalıyordu.
  Logo artık görünür alanına göre kırpılıyor (KurumLogosu).
*/

const ARVOOS_KOYU = "/brand/arvoos-on-dark-160.png";
/* Genişlik tanımlı srcset: tarayıcı 144 px × ekran yoğunluğuna uyan kopyayı seçer (arvoos-markasi.tsx ile aynı). */
const ARVOOS_KOYU_GENISLIK = "/brand/arvoos-on-dark-160.png 160w, /brand/arvoos-on-dark-320.png 320w, /brand/arvoos-on-dark-480.png 480w";
const ARVOOS_KOYU_SRCSET = "/brand/arvoos-on-dark-160.png 1x, /brand/arvoos-on-dark-320.png 2x, /brand/arvoos-on-dark-480.png 3x";

export function OsYanMarka({ kurumAdi, logoUrl, tersLogoUrl, ozelAlanAdi, simge }: {
  kurumAdi: string;
  logoUrl: string | null;
  /** Koyu zemin için logo (logo_acik_url). */
  tersLogoUrl: string | null;
  /** Doğrulanmış özel alan adı var mı. */
  ozelAlanAdi: boolean;
  /** Dar menüde görünen kare simge (mevcut kurum simgesi ya da baş harf). */
  simge: React.ReactNode;
}) {
  const ters = ozelAlanAdi && logoAdresiMi(tersLogoUrl) ? tersLogoUrl : null;
  const logo = ozelAlanAdi && logoAdresiMi(logoUrl) ? logoUrl : null;
  return (
    <Link className="os-yan-marka" href="/panel" aria-label={`${kurumAdi} ana ekran`} data-marka={ozelAlanAdi ? (ters ? "kurum-ters-logo" : logo ? "kurum-logo" : "kurum-ad") : "arvoos"}>
      {ozelAlanAdi ? (
        <>
          {ters
            ? <span className="os-yan-marka-logo" data-zemin="koyu"><KurumLogosu src={ters} alt={kurumAdi} /></span>
            : logo
              ? <span className="os-yan-marka-logo" data-zemin="levha"><KurumLogosu src={logo} alt={kurumAdi} /></span>
              : <b className="os-yan-marka-urun os-yan-marka-ad">{kurumAdi}</b>}
          <span className="os-yan-marka-katki">
            <img src={ARVOOS_KOYU} srcSet={ARVOOS_KOYU_SRCSET} alt="ArvoOS" width={64} height={12} />
            <span>katkılarıyla</span>
          </span>
          <span className="os-yan-marka-kurum os-yan-marka-dar">{simge}</span>
        </>
      ) : (
        <>
          <img className="os-yan-marka-arvoos" src="/brand/arvoos-on-dark-320.png" srcSet={ARVOOS_KOYU_GENISLIK} sizes="144px" alt="ArvoOS" width={320} height={61} />
          <span className="os-yan-marka-kurum">{simge}<span>{kurumAdi}</span></span>
        </>
      )}
    </Link>
  );
}

/*
  ÜST ÇUBUK MARKASI — tablet ve telefon (03.12.2026, kurum sahibinin tarifi).

  Eskiden 1200 px'in altında üst çubukta yalnızca kare kurum simgesi ve
  kurum adı vardı (telefonda 520 px'in altında ad da gizleniyordu); sol
  menüdeki özel alan adı kuralı burada uygulanmıyordu, yani kendi alan
  adıyla çalışan kurumun ekibi masaüstünde kendi logosunu, telefonda ise
  yalnızca bir baş harf görüyordu. Kural sol menüyle AYNI (OsYanMarka):

   • Doğrulanmış alan adı + logo: kurum logosu, altında küçük ArvoOS + "katkılarıyla".
   • Doğrulanmış alan adı, logo yok: kurum adı, altında aynı satır.
   • Alan adı yok ya da doğrulama bekliyor: ArvoOS logosu, altında kurum simgesi ve adı.

  Fark zeminde: sol menü iki temada da koyu, üst çubuk ise temayı izliyor
  (var(--surface)). Bu yüzden ArvoOS logosunun iki sürümü birden çizilir,
  tema CSS ile birini gizler (arvoos-markasi.tsx ile aynı yöntem); tek
  sürüm açık temada ya da koyu temada okunmaz kalıyordu.
*/
function ArvoOsTemali({ sinif }: { sinif: string }) {
  /* Yoğunluk (1x/2x/3x) tanımlı srcset: genişlik tanımlıda (160w/320w + sizes)
     Chromium 2x ekranda 100 px için 160'lık kopyayı seçti (1,6x; ölçüldü) ve
     logo bulanık kaldı. Çizim boyutunu CSS veriyor (genişlik ya da yükseklik,
     öteki auto), oran seçilen dosyanınki. İki sürümün de alt'ı var: gizli
     olan display:none ile erişilebilirlik ağacından zaten çıkıyor. */
  return (
    <>
      <img className={`${sinif} marka-acik`} src="/brand/arvoos-320.png" srcSet={ARVOOS_ACIK_SRCSET} alt="ArvoOS" width={320} height={61} />
      <img className={`${sinif} marka-koyu`} src="/brand/arvoos-on-dark-320.png" srcSet={ARVOOS_KOYU_SRCSET} alt="ArvoOS" width={320} height={61} />
    </>
  );
}

const ARVOOS_ACIK_SRCSET = "/brand/arvoos-160.png 1x, /brand/arvoos-320.png 2x, /brand/arvoos-480.png 3x";
/*
  Üst çubuk temayı izlediği için logo da (18.12.2026): açık temada normal
  logo, koyu temada ters logo — levhasız. Biri eksikse öteki iki temada da
  çizilir; normal logo koyu temada levhayla (eskiden her zaman öyleydi).
*/
export function OsUstMarka({ kurumAdi, logoUrl, tersLogoUrl, ozelAlanAdi, simge }: {
  kurumAdi: string;
  logoUrl: string | null;
  tersLogoUrl: string | null;
  ozelAlanAdi: boolean;
  simge: React.ReactNode;
}) {
  const normal = ozelAlanAdi && logoAdresiMi(logoUrl) ? logoUrl : null;
  const ters = ozelAlanAdi && logoAdresiMi(tersLogoUrl) ? tersLogoUrl : null;
  const logo = normal ?? ters;
  /* Kutular <div>: os-shell.css 520 px'in altında `.os-brand>span`'ı gizliyor
     (eski düzende adı saklamak için); yeni düzende ad markanın kendisi. */
  return (
    <Link className="os-brand os-ust-marka" href="/panel" aria-label={`${kurumAdi} ana ekran`} data-marka={ozelAlanAdi ? (logo ? "kurum-logo" : "kurum-ad") : "arvoos"}>
      {ozelAlanAdi ? (
        <>
          {logo ? (
            <div className="os-ust-marka-logo" data-ters={ters ? (normal ? "var" : "yalniz") : "yok"}>
              {normal ? <KurumLogosu className="os-ust-marka-normal" src={normal} alt={kurumAdi} /> : null}
              {ters ? <KurumLogosu className="os-ust-marka-ters" src={ters} alt={kurumAdi} /> : null}
            </div>
          ) : <b className="os-ust-marka-ad">{kurumAdi}</b>}
          <div className="os-ust-marka-katki">
            <ArvoOsTemali sinif="os-ust-marka-katki-logo" />
            <span>katkılarıyla</span>
          </div>
        </>
      ) : (
        <>
          <ArvoOsTemali sinif="os-ust-marka-arvoos" />
          <div className="os-ust-marka-kurum">{simge}<span>{kurumAdi}</span></div>
        </>
      )}
    </Link>
  );
}
