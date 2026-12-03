import Link from "next/link";
import { logoAdresiMi } from "@/lib/kurum-logo-adresi";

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
  hep koyu zemin sürümü (-on-dark). Kurum logosu açık bir levhanın üstünde:
  çoğu kurum logosu koyu renkli ve koyu menüde kayboluyordu.
*/

const ARVOOS_KOYU = "/brand/arvoos-on-dark-160.png";
/* Genişlik tanımlı srcset: tarayıcı 144 px × ekran yoğunluğuna uyan kopyayı seçer (arvoos-markasi.tsx ile aynı). */
const ARVOOS_KOYU_GENISLIK = "/brand/arvoos-on-dark-160.png 160w, /brand/arvoos-on-dark-320.png 320w, /brand/arvoos-on-dark-480.png 480w";
const ARVOOS_KOYU_SRCSET = "/brand/arvoos-on-dark-160.png 1x, /brand/arvoos-on-dark-320.png 2x, /brand/arvoos-on-dark-480.png 3x";

export function OsYanMarka({ kurumAdi, logoUrl, ozelAlanAdi, simge }: {
  kurumAdi: string;
  logoUrl: string | null;
  /** Doğrulanmış özel alan adı var mı. */
  ozelAlanAdi: boolean;
  /** Dar menüde görünen kare simge (mevcut kurum simgesi ya da baş harf). */
  simge: React.ReactNode;
}) {
  const logo = ozelAlanAdi && logoAdresiMi(logoUrl) ? logoUrl : null;
  return (
    <Link className="os-yan-marka" href="/panel" aria-label={`${kurumAdi} ana ekran`} data-marka={ozelAlanAdi ? (logo ? "kurum-logo" : "kurum-ad") : "arvoos"}>
      {ozelAlanAdi ? (
        <>
          {logo ? <span className="os-yan-marka-logo"><img src={logo} alt={kurumAdi} /></span> : <b className="os-yan-marka-urun os-yan-marka-ad">{kurumAdi}</b>}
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
