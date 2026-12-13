"use client";

import { useActionState, useEffect, useState, type CSSProperties } from "react";
import { portalDosyasiniAc, type TakipState } from "../../takip/actions";
import { LookupSubmitButton } from "./lookup-controls";
import { IconLock, IconShield, LookupAlert } from "./status-view";
import { PortalDosya } from "./portal-dosya";
import "./portal.css";

/*
  MÜŞTERİ TAKİP PORTALI (13.12.2026). /durum/<kurum> ve kurumun kendi
  alan adındaki /is-durumu. ArvoOS girişiyle aynı iki sütun: solda koyu
  zeminde kurum markası, sağda takip kodu ve "Dosyamı aç".

  KOYU ZEMİNDE LOGO: kurumların yalnızca tek (renkli) logosu var
  (organizations.logo_url); beyaz varyant için alan yok. Renkli logo koyu
  zeminde okunmuyor, beyaza boyamak (filter) da kurumun logosunu
  değiştirmek olur. Bu yüzden koyu tarafta kurum ADI metin olarak
  yazılıyor; renkli logo açık zeminde, formun üstünde.

  Eskiden bu ekran yalnızca durum, ilerleme ve ödeme özetini gösteriyordu;
  belge, iş planı ve mesajlar yalnızca genel /takip'teydi. Artık kod
  doğrulanınca aynı sayfada dosya detayı açılıyor (portal-dosya.tsx).
*/
export type PortalMarkasi = { name: string; logo_url?: string | null; primary_color?: string | null };

const bos: TakipState = { error: null, result: null };

export function PortalGiris({ org, orgSlug, prefillCode }: { org: PortalMarkasi; orgSlug: string; prefillCode?: string }) {
  // "Kodu değiştir" sayfayı yeniden yüklemeden baştan başlatır (anahtar değişince form sıfırlanır).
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

  return (
    <main className="status-lookup-shell prt-kabuk prt-giris" style={stil}>
      <section className="prt-marka" aria-label={org.name}>
        <p className="prt-marka-ad">{org.name}</p>
        <div className="prt-marka-metin">
          <h1>Dosyanız her an elinizin altında.</h1>
          <p>Takip kodunuzla dosyanızın güncel aşamasını, sıradaki adımı, belgelerinizi ve ödemelerinizi görün; ekibimize buradan yazın.</p>
        </div>
        <p className="prt-marka-alt"><IconShield size={15} />Bilgileriniz şifreli bağlantı üzerinden korunur.</p>
      </section>

      <section className="prt-form-alani">
        <form action={formAction} className="prt-kart prt-giris-kart">
          <div className="prt-giris-ust">
            {org.logo_url ? (
              // Kurum logosu harici, boyutu bilinmeyen bir URL (bkz. eslint.config.mjs).
              <img src={org.logo_url} alt={org.name} className="prt-logo" />
            ) : <span className="prt-logo-ad">{org.name}</span>}
            <span className="trk-secure"><IconLock size={14} />Güvenli bağlantı</span>
          </div>
          <h2>Dosya takibi</h2>
          <p className="prt-giris-not">Size WhatsApp ya da e-posta ile iletilen 6 haneli takip kodunu girin.</p>
          <label className="trk-field">
            <span className="trk-field-label">Takip kodu</span>
            <input
              className="trk-code-input"
              name="tracking_code"
              inputMode="text"
              pattern="[A-Za-z0-9]{6}"
              minLength={6}
              maxLength={6}
              placeholder="A7K9P2"
              required
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              aria-describedby="prt-kod-ipucu"
              aria-invalid={state.error ? true : undefined}
              defaultValue={prefillCode?.replace(/[^A-Za-z0-9]/g, "").slice(0, 6) ?? ""}
            />
          </label>
          <p id="prt-kod-ipucu" className="trk-field-hint">6 karakter; büyük/küçük harf fark etmez.</p>
          <LookupSubmitButton label="Dosyamı aç" pendingLabel="Dosyanız açılıyor…" />
          {state.error ? <LookupAlert>{state.error}</LookupAlert> : null}
          <p className="trk-privacy"><IconShield />Kodunuzu kimseyle paylaşmayın; dosyanız yalnızca bu kodla açılır.</p>
        </form>
      </section>
    </main>
  );
}
