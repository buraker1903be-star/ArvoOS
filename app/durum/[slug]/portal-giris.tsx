"use client";

import { useActionState, useEffect, useState, type CSSProperties } from "react";
import { portalDosyasiniAc, type TakipState } from "../../takip/actions";
import { IconAlert, IconLock } from "./status-view";
import { PortalDosya } from "./portal-dosya";
import { GonderDugmesi } from "@/app/login/giris-formu";
import TemaSecici from "@/app/login/tema-secici";
import "@/app/login/login-konsol.css";
import "./portal.css";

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

  KURUM ADI METİN: kurumların yalnızca tek (renkli) logosu var
  (organizations.logo_url); beyaz varyant için alan yok. Renkli logo koyu
  zeminde okunmuyor, beyaza boyamak (filter) kurumun logosunu değiştirmek
  olur. Orijinal beyaz logo gelene kadar marka alanında kurum ADI beyaz
  metin olarak yazılıyor; formun üstündeki renkli logo kaldırıldı
  (ArvoLab'da formun üstünde logo yok).

  HATA ALANIN ALTINDA: form `noValidate`; eksik ya da biçimsiz kodu da
  sunucu yanıtlıyor ("Lütfen size gönderilen takip kodunu eksiksiz
  girin."). Eskiden tarayıcının kendi balonu çıkıyordu (dili ve yeri
  tarayıcıya göre değişiyor), sunucu hatası ise düğmenin ALTINDA ayrı bir
  kutudaydı; ikisi artık aynı yerde, alana bağlı (aria-describedby).
*/
export type PortalMarkasi = { name: string; logo_url?: string | null; primary_color?: string | null };

const bos: TakipState = { error: null, result: null };

export function PortalGiris({ org, orgSlug, prefillCode }: { org: PortalMarkasi; orgSlug: string; prefillCode?: string }) {
  // "Yeni sorgu" sayfayı yeniden yüklemeden baştan başlatır (anahtar değişince form sıfırlanır).
  const [oturum, setOturum] = useState(0);
  return <PortalOturumu key={oturum} org={org} orgSlug={orgSlug} prefillCode={oturum ? undefined : prefillCode} onCikis={() => setOturum((n) => n + 1)} />;
}

function PortalOturumu({ org, orgSlug, prefillCode, onCikis }: { org: PortalMarkasi; orgSlug: string; prefillCode?: string; onCikis: () => void }) {
  const [state, formAction] = useActionState(portalDosyasiniAc.bind(null, orgSlug), bos);
  const stil = org.primary_color ? ({ "--status-accent": org.primary_color } as CSSProperties) : undefined;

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

  if (state.result) {
    return (
      <main className="status-lookup-shell prt-kabuk" style={stil}>
        <PortalDosya org={org} row={state.result} onCikis={onCikis} />
      </main>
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
      <aside className="kg-marka" aria-label={org.name}>
        <p className="prt-kg-kurum">{org.name}</p>
        <div className="kg-marka-govde">
          <p className="kg-marka-baslik">Dosyanız her an elinizin altında.</p>
          <p className="kg-marka-metin">İş planınızı, belgelerinizi, ödemelerinizi ve ekibinizle yazışmalarınızı tek ekranda görün.</p>
        </div>
        <footer className="kg-yasal kg-yasal--marka">{yasal}</footer>
      </aside>
    </div>
  );
}
