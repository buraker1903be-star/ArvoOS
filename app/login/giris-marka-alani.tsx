import type { GirisMarkasi } from "@/lib/takip-markasi";
import "./giris-marka-alani.css";

/*
  KİMLİK YERLEŞİMİNİN SOL ÜST MARKASI — iki girişte ortak (18.12.2026).

  Müşteri takip portalının girişi (app/durum/[slug]/portal-giris.tsx) ve
  kurumun kendi alan adındaki panel girişi (app/login/page.tsx) aynı
  lacivert marka alanını çiziyor. Karar sunucuda (lib/takip-markasi →
  girisMarkasi), bu bileşen yalnızca çizer:
   • Doğrulanmış alan adı → kurumun TERS logosu (Ayarlar → Kurumsal kimlik
     → Koyu zemin için logo; logo_acik_url), yüklenmemişse kurum adı beyaz
     metin; altında küçük "Powered by" + resmî ArvoOS logosu.
   • Değilse → yalnızca resmî ArvoOS logosu (koyu zemin sürümü).
  Renkli (normal) logo burada kullanılmaz: lacivert zeminde okunmuyor
  (kurum sahibinin 15.12.2026 kararı, beyaz levha kaldırıldı). Eskiden
  bileşen portal-giris.tsx'in içindeydi; panel girişi de aynı kuralı
  kullansın diye buraya alındı, işaretleme ve sınıf adları değişmedi.
*/

/* Resmî ArvoOS logosu, koyu zemin sürümü; dosyalar mürekkep kutusuna kırpılı (app/login/page.tsx ile aynı set). */
const ARVOOS_KOYU_SRCSET = "/brand/arvoos-on-dark-160.png 160w, /brand/arvoos-on-dark-320.png 320w, /brand/arvoos-on-dark-480.png 480w";

export function GirisMarkaAlani({ marka }: { marka: GirisMarkasi }) {
  if (marka.tur === "arvoos") {
    return (
      <img className="kg-logo" src="/brand/arvoos-on-dark-320.png" srcSet={ARVOOS_KOYU_SRCSET}
        sizes="(max-width: 900px) 128px, 160px" alt="ArvoOS" width={320} height={61} data-marka="arvoos" />
    );
  }
  return (
    <div className="prt-kg-marka" data-marka={marka.tersLogo ? "kurum-ters-logo" : "kurum-ad"}>
      {marka.tersLogo ? <img className="prt-kg-logo" src={marka.tersLogo} alt={marka.ad} /> : <p className="prt-kg-kurum">{marka.ad}</p>}
      <p className="prt-kg-imza">
        <span>Powered by</span>
        <img src="/brand/arvoos-on-dark-160.png" srcSet="/brand/arvoos-on-dark-160.png 1x, /brand/arvoos-on-dark-320.png 2x, /brand/arvoos-on-dark-480.png 3x"
          alt="ArvoOS" width={63} height={12} />
      </p>
    </div>
  );
}
