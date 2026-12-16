"use client";

import { useActionState, useEffect, useState, type CSSProperties } from "react";
import { portalDosyasiniAc, type TakipState } from "../../takip/actions";
import { portalOturumSinyali } from "./portal-oturum-actions";
import { IconAlert, IconLock } from "./status-view";
import { PortalDosya } from "./portal-dosya";
import { GonderDugmesi } from "@/app/login/giris-formu";
import type { GirisMarkasi } from "@/lib/takip-markasi";
import TemaSecici from "@/app/login/tema-secici";
import "@/app/login/login-konsol.css";
/* Dosya ekranı panelin bileşenleriyle çiziliyor: panelin CSS yığını aynı sırayla (panel-gorunumu.ts). */
import "@/app/panel/panel-gorunumu";
import "./portal.css";
import { tenantTheme } from "@/lib/tenant-theme";

/*
  MÜŞTERİ TAKİP PORTALI (13.12.2026). /durum/<kurum> ve kurumun kendi
  alan adındaki /is-durumu. Kod doğrulanınca aynı sayfada dosya detayı
  açılıyor (portal-dosya.tsx).

  GİRİŞ EKRANI ArvoLab'ın kimlik yerleşiminde (14.12.2026). İskelet ve
  bileşenler yönetim girişinin ArvoLab kopyasından alındı, yeniden
  yazılmadı: .kg-* sınıfları (app/login/login-konsol.css), gönder düğmesi
  (GonderDugmesi) ve tema seçici. Solda lacivert marka alanı, sağda
  400 px'lik tek sütun form; 40 px kontrol, 4 px köşe, Inter. Eskiden
  giriş kendi tasarımındaydı (gradyanlı marka alanı, gölgeli kart, 26 px
  kalın başlık, formun üstünde renkli logo) ve ArvoLab'la hiçbir ölçüsü
  ortak değildi.

  SOL ÜSTTEKİ MARKA (15.12.2026) kurumun özel alan adına bağlı; karar
  sunucuda (lib/takip-markasi → girisMarkasi), bu bileşen yalnızca çizer:
   • Doğrulanmış alan adı → kurumun TERS logosu (Ayarlar → Kurumsal kimlik
     → Koyu zemin için logo; logo_acik_url), yüklenmemişse kurum adı beyaz
     metin; altında küçük "Powered by" + resmî ArvoOS logosu.
   • Değilse → yalnızca resmî ArvoOS logosu (koyu zemin sürümü).
  Eskiden adresteki kurum adı tek başına yetiyordu: her kurumun girişinde
  sol üstte kurum adı yazıyordu, alan adı olsun olmasın. İlk sürümde ters
  logo yoksa renkli logo beyaz bir levhanın üstünde gösteriliyordu; levha
  lacivert alanda yabancı bir kutu gibi durduğu için kaldırıldı, renkli
  logo burada hiç kullanılmıyor. Logo yalnızca genişlik/yükseklik
  tavanıyla sınırlanır, oranı height:auto korur.
  Formun üstünde logo yok (ArvoLab'da da yok).

  HATA ALANIN ALTINDA: form `noValidate`; eksik ya da biçimsiz kodu da
  sunucu yanıtlıyor ("Lütfen size gönderilen takip kodunu eksiksiz
  girin."). Eskiden tarayıcının kendi balonu çıkıyordu (dili ve yeri
  tarayıcıya göre değişiyor), sunucu hatası ise düğmenin ALTINDA ayrı bir
  kutudaydı; ikisi artık aynı yerde, alana bağlı (aria-describedby).
*/
export type PortalMarkasi = { name: string; logo_url?: string | null; primary_color?: string | null };

const bos: TakipState = { error: null, result: null };

export function PortalGiris({ org, marka, orgSlug, prefillCode }: { org: PortalMarkasi; marka: GirisMarkasi; orgSlug: string; prefillCode?: string }) {
  // "Yeni sorgu" sayfayı yeniden yüklemeden baştan başlatır (anahtar değişince form sıfırlanır).
  const [oturum, setOturum] = useState(0);
  return <PortalOturumu key={oturum} org={org} marka={marka} orgSlug={orgSlug} prefillCode={oturum ? undefined : prefillCode} onCikis={() => setOturum((n) => n + 1)} />;
}

function PortalOturumu({ org, marka, orgSlug, prefillCode, onCikis }: { org: PortalMarkasi; marka: GirisMarkasi; orgSlug: string; prefillCode?: string; onCikis: () => void }) {
  const [state, formAction] = useActionState(portalDosyasiniAc.bind(null, orgSlug), bos);

  // Kod adres çubuğunda bırakılmaz (tarayıcı geçmişi, Referer, erişim günlükleri); alana zaten dolduruldu.
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has("code")) return;
      url.searchParams.delete("code");
      window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    } catch {
      // Adres okunamazsa sorgulama yine de çalışır.
    }
  }, []);

  /*
    PORTAL OTURUMU SİNYALİ (16.12.2026): dosyası açılmış her sekme kendi
    kimliğiyle 20 sn'de bir sinyal verir (arka plandayken de: aynı müşterinin
    ikinci sekmesi de açık sayılsın), "Yeni sorgu"da çıkışını yazar. Panelin
    üst çubuğundaki "Müşteri · N" buradan (portal-oturum-actions.ts). Yeni
    sorgu bileşeni anahtarla yeniden kurduğu için sonraki dosyanın kimliği yeni.
  */
  const [sekme] = useState(sekmeKimligi);
  const kod = state.result?.tracking_code ?? null;
  useEffect(() => {
    if (!kod) return;
    const gonder = () => { void portalOturumSinyali(kod, sekme, "nabiz").catch(() => {}); };
    gonder();
    const z = window.setInterval(gonder, 20_000);
    return () => window.clearInterval(z);
  }, [kod, sekme]);
  const cikis = () => {
    if (kod) void portalOturumSinyali(kod, sekme, "cikis").catch(() => {});
    onCikis();
  };

  if (state.result) {
    return (
      /* Sarmalayıcı div: dosya ekranı kendi <main>'ini taşıyor (tek sayfa portal, 15.12.2026).
         Kök panelin kökü (.panel-root.os-root.os-yanli): tema, yazı ve bileşen değişkenleri panelden;
         kurum rengi panelde olduğu gibi tenantTheme ile (--tenant-accent). Çekmeceler buraya portallanır. */
      <div className="panel-root os-root os-yanli prt-kok" style={tenantTheme(org.primary_color) as CSSProperties}>
        <PortalDosya marka={marka} row={state.result} onCikis={cikis} />
      </div>
    );
  }

  const yasal = <span className="prt-kg-guvenli"><IconLock size={13} />Bilgileriniz şifreli bağlantı üzerinden korunur.</span>;

  /* DOM sırası ArvoLab'daki gibi: önce form, sonra marka alanı (CSS order ile sola/üste). */
  return (
    <div className="kg-kimlik prt-kg">
      <div className="kg-form">
        <div className="kg-arac">
          <TemaSecici dil="tr" />
        </div>
        <main className="kg-icerik">
          <div className="kg-kutu">
            <header className="kg-baslik">
              <h1>Dosyanızı görüntüleyin</h1>
              <p>Size WhatsApp ya da e-posta ile iletilen takip kodunu girin.</p>
            </header>
            <form action={formAction} className="kg-formu" noValidate>
              <div className="kg-alan">
                <label className="kg-etiket" htmlFor="prt-takip-kodu">
                  Takip kodu<span className="kg-zorunlu" aria-hidden="true">*</span>
                </label>
                <input
                  id="prt-takip-kodu"
                  className="kg-girdi prt-kod-girdi"
                  name="tracking_code"
                  inputMode="text"
                  pattern="[A-Za-z0-9]{6}"
                  maxLength={6}
                  placeholder="A7K9P2"
                  required
                  autoComplete="off"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-describedby={state.error ? "prt-kod-hata prt-kod-ipucu" : "prt-kod-ipucu"}
                  aria-invalid={state.error ? true : undefined}
                  defaultValue={prefillCode?.replace(/[^A-Za-z0-9]/g, "").slice(0, 6) ?? ""}
                />
                {state.error ? (
                  <p id="prt-kod-hata" className="prt-kod-hata" role="alert"><IconAlert size={15} />{state.error}</p>
                ) : null}
                <p id="prt-kod-ipucu" className="prt-kod-ipucu">6 karakter; büyük/küçük harf fark etmez.</p>
              </div>
              <GonderDugmesi metin="Dosyamı görüntüle" bekleyen="Dosyanız açılıyor…" />
            </form>
            <section className="kg-erisim" aria-labelledby="prt-kod-yok">
              <h2 id="prt-kod-yok">Takip kodunuz yok mu?</h2>
              <p>Kod size WhatsApp ya da e-posta ile iletilir. Ulaşmadıysa sizinle çalışan ekibe başvurun.</p>
              <small>Kodunuzu kimseyle paylaşmayın; dosyanız yalnızca bu kodla açılır.</small>
            </section>
          </div>
        </main>
        <footer className="kg-yasal kg-yasal--form">{yasal}</footer>
      </div>
      <aside className="kg-marka" aria-label={marka.tur === "kurum" ? marka.ad : "ArvoOS"}>
        <GirisMarkaAlani marka={marka} />
        <div className="kg-marka-govde">
          <p className="kg-marka-baslik">Dosyanız her an elinizin altında.</p>
          <p className="kg-marka-metin">İş planınızı, belgelerinizi, ödemelerinizi ve ekibinizle yazışmalarınızı tek ekranda görün.</p>
        </div>
        <footer className="kg-yasal kg-yasal--marka">{yasal}</footer>
      </aside>
    </div>
  );
}

/* Resmî ArvoOS logosu, koyu zemin sürümü; dosyalar mürekkep kutusuna kırpılı (app/login/page.tsx ile aynı set). */
const ARVOOS_KOYU_SRCSET = "/brand/arvoos-on-dark-160.png 160w, /brand/arvoos-on-dark-320.png 320w, /brand/arvoos-on-dark-480.png 480w";

function GirisMarkaAlani({ marka }: { marka: GirisMarkasi }) {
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

/* Sekme kimliği: randomUUID güvenli bağlam ister; yoksa aynı biçimde rastgele baytlardan. */
function sekmeKimligi(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
