"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Dugme, DurumEtiketi, Girdi, Kart } from "../../components/ui";
import { KopyalaDugmesi } from "../../accounts/kopyala-dugmesi";
import { useT } from "../../os/dil-baglami";
import { gizliGrupla } from "@/lib/hesap-guvenligi/totp";
import type { Metin } from "@/lib/panel-dil";
import {
  digerOturumlariKapat, ikiAdimKapat, ikiAdimKurulumBaslat, ikiAdimKurulumTamamla,
  kurtarmaKodlariniYenile, oturumuKapat, type GuvenlikSonucu,
} from "./actions";

export type OturumSatiri = { id: string; acildi: string; sonGorulme: string; tarayici: string; buOturum: boolean };

type Durum =
  | { tur: "bos" }
  | { tur: "kurulum"; gizli: string; qrSvg: string }
  | { tur: "kodlar"; kodlar: string[]; baslik: Metin };

const zaman = (iso: string, dil: "tr" | "en") =>
  new Intl.DateTimeFormat(dil === "en" ? "en-GB" : "tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/*
  Güvenlik ekranı (istemci). 2FA kurulumu tek ekranda: solda QR, sağda
  aynı anahtarın metni + Kopyala; altta tek kod kutusu. QR ve anahtar
  yalnızca bu bileşenin belleğinde, kurulum sırasında durur — sayfa
  yenilenince ya da kurulum bitince kaybolur, veritabanı bir daha vermez.
  Ekran görüntüsü kabulü bu iki öğeyi data-gizli niteliğiyle maskeler.
*/
export function GuvenlikEkrani({ durumOkunamadi, etkin, etkinAt, kurtarmaKalan, kurtarmaGirisi, oturumlarOkunamadi, oturumlar }: {
  durumOkunamadi: boolean; etkin: boolean; etkinAt: string | null; kurtarmaKalan: number; kurtarmaGirisi: number | null;
  oturumlarOkunamadi: boolean; oturumlar: OturumSatiri[];
}) {
  const { t } = useT();
  const router = useRouter();
  const [durum, setDurum] = useState<Durum>({ tur: "bos" });
  const [kod, setKod] = useState("");
  const [sonuc, setSonuc] = useState<{ ok: boolean; metin: Metin } | null>(null);
  const [bekliyor, baslat] = useTransition();
  const [islem, setIslem] = useState<"kapat" | "yenile" | null>(null);

  const yaz = (s: GuvenlikSonucu) => setSonuc(s.ok ? (s.mesaj ? { ok: true, metin: s.mesaj } : null) : { ok: false, metin: s.hata });

  const kurulumuBaslat = () => baslat(async () => {
    setSonuc(null); setKod("");
    const r = await ikiAdimKurulumBaslat();
    if (!r.ok) { setSonuc({ ok: false, metin: r.hata }); return; }
    setDurum({ tur: "kurulum", gizli: r.gizli, qrSvg: r.qrSvg });
  });
  const kurulumuTamamla = () => baslat(async () => {
    const r = await ikiAdimKurulumTamamla(kod);
    yaz(r);
    if (r.ok) { setKod(""); setDurum({ tur: "kodlar", kodlar: r.kodlar ?? [], baslik: { tr: "Kurtarma kodlarınız", en: "Your recovery codes" } }); }
  });
  const kapat = () => baslat(async () => {
    const r = await ikiAdimKapat(kod);
    yaz(r);
    if (r.ok) { setKod(""); setIslem(null); router.refresh(); }
  });
  const yenile = () => baslat(async () => {
    const r = await kurtarmaKodlariniYenile(kod);
    yaz(r);
    if (r.ok) { setKod(""); setIslem(null); setDurum({ tur: "kodlar", kodlar: r.kodlar ?? [], baslik: { tr: "Yeni kurtarma kodlarınız", en: "Your new recovery codes" } }); }
  });
  const kodlariIndir = (kodlar: string[]) => {
    const metin = `ArvoOS kurtarma kodları / recovery codes\n\n${kodlar.join("\n")}\n`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([metin], { type: "text/plain" }));
    a.download = "arvoos-kurtarma-kodlari.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const mesaj = sonuc ? <p className={sonuc.ok ? "hsp-mesaj is-ok" : "hsp-mesaj is-hata"} role="status" aria-live="polite">{t(sonuc.metin)}</p> : null;
  const kodKutusu = (etiket: Metin, aciklama: Metin, kurtarmaOlur = false) => (
    <Girdi
      etiket={t(etiket)} aciklama={t(aciklama)} name="kod" value={kod} onChange={(e) => setKod(e.target.value)}
      inputMode={kurtarmaOlur ? "text" : "numeric"} autoComplete="one-time-code" maxLength={kurtarmaOlur ? 20 : 7}
      pattern={kurtarmaOlur ? undefined : "[0-9 ]*"} data-testid="iki-adim-kod"
    />
  );

  return (
    <>
      {kurtarmaGirisi !== null ? (
        <p className="hsp-mesaj is-hata" role="status" data-testid="kurtarma-uyarisi">{t({
          tr: `Kurtarma koduyla giriş yaptınız; ${kurtarmaGirisi} kod kaldı. Doğrulama uygulamanıza erişiminiz yoksa 2FA'yı kapatıp yeniden kurun ya da yeni kurtarma kodları üretin.`,
          en: `You signed in with a recovery code; ${kurtarmaGirisi} code(s) left. If you no longer have your authenticator app, turn 2FA off and set it up again, or generate new recovery codes.`,
        })}</p>
      ) : null}

      <Kart id="hsp-2fa" baslik={t({ tr: "İki adımlı doğrulama", en: "Two-step verification" })}
        eylem={durumOkunamadi ? null : <DurumEtiketi ton={etkin ? "success" : "neutral"}>{etkin ? t({ tr: "Açık", en: "On" }) : t({ tr: "Kapalı", en: "Off" })}</DurumEtiketi>}>
        {durumOkunamadi ? (
          <p className="hsp-mesaj is-hata">{t({ tr: "İki adımlı doğrulama durumu okunamadı. Sayfayı yenileyin.", en: "Two-step verification status could not be loaded. Refresh the page." })}</p>
        ) : durum.tur === "kodlar" ? (
          <div className="hsp" data-testid="kurtarma-kodlari">
            <div className="hsp-yontem">
              <h3>{t(durum.baslik)}</h3>
              <p className="hsp-not">{t({ tr: "Her kod bir kez kullanılır. Doğrulama uygulamanıza erişemezseniz girişte bu kodlardan birini yazarsınız. Şimdi güvenli bir yere kaydedin; bu liste bir daha gösterilmez.", en: "Each code works once. If you lose access to your authenticator app, enter one of these codes when signing in. Save them somewhere safe now; this list will not be shown again." })}</p>
            </div>
            <ul className="hsp-kodlar" data-gizli="kurtarma">{durum.kodlar.map((k) => <li key={k}>{k}</li>)}</ul>
            <div className="hsp-eylem">
              {mesaj}
              <KopyalaDugmesi metin={durum.kodlar.join("\n")} />
              <Dugme tur="ikincil" onClick={() => kodlariIndir(durum.kodlar)}>{t({ tr: "İndir (.txt)", en: "Download (.txt)" })}</Dugme>
              <Dugme tur="birincil" onClick={() => { setDurum({ tur: "bos" }); setSonuc(null); router.refresh(); }}>{t({ tr: "Kaydettim", en: "I saved them" })}</Dugme>
            </div>
          </div>
        ) : durum.tur === "kurulum" ? (
          <div className="hsp" data-testid="iki-adim-kurulum">
            <p className="hsp-not">{t({ tr: "Doğrulama uygulamanızla (Google Authenticator, Microsoft Authenticator, 1Password, Authy…) aşağıdaki yöntemlerden birini kullanın. İkisi de aynı kurulumdur.", en: "Use one of the methods below with your authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Authy…). Both are the same setup." })}</p>
            <div className="hsp-kurulum">
              <div className="hsp-yontem">
                <h3>{t({ tr: "QR kodu tara", en: "Scan the QR code" })}</h3>
                {/* SVG sunucuda qrcode ile üretildi; içerik yalnızca otpauth adresi. */}
                <div className="hsp-qr" data-gizli="qr" data-testid="iki-adim-qr" role="img" aria-label={t({ tr: "Doğrulama uygulaması için QR kodu", en: "QR code for your authenticator app" })} dangerouslySetInnerHTML={{ __html: durum.qrSvg }} />
              </div>
              <div className="hsp-yontem">
                <h3>{t({ tr: "Elle kur", en: "Set up manually" })}</h3>
                <ol>
                  <li>{t({ tr: "Uygulamada “Kurulum anahtarı gir” seçeneğini açın.", en: "In the app, choose “Enter a setup key”." })}</li>
                  <li>{t({ tr: "Hesap adı olarak e-postanızı, anahtar olarak aşağıdaki metni yazın; tür: zamana dayalı.", en: "Use your email as the account name and the text below as the key; type: time-based." })}</li>
                </ol>
                <div className="hsp-anahtar">
                  <code data-gizli="anahtar" data-testid="iki-adim-anahtar">{gizliGrupla(durum.gizli)}</code>
                  <KopyalaDugmesi metin={durum.gizli} />
                </div>
              </div>
            </div>
            <div className="hsp-kod-satiri">
              <div>{kodKutusu({ tr: "6 haneli kod", en: "6-digit code" }, { tr: "Uygulamanın ürettiği güncel kod.", en: "The current code shown in your app." })}</div>
            </div>
            <div className="hsp-eylem">
              {mesaj}
              <Dugme tur="ikincil" onClick={() => { setDurum({ tur: "bos" }); setKod(""); setSonuc(null); }} disabled={bekliyor}>{t({ tr: "Vazgeç", en: "Cancel" })}</Dugme>
              <Dugme tur="birincil" onClick={kurulumuTamamla} yukleniyor={bekliyor} data-testid="iki-adim-dogrula">{t({ tr: "Doğrula ve aç", en: "Verify and turn on" })}</Dugme>
            </div>
          </div>
        ) : etkin ? (
          <div className="hsp">
            <div className="hsp-satir">
              <div>
                <b>{t({ tr: "Girişte doğrulama uygulamasındaki kod isteniyor.", en: "Sign-in asks for the code from your authenticator app." })}</b>
                <small>{etkinAt ? t({ tr: `Açılma: ${zaman(etkinAt, "tr")}`, en: `Turned on: ${zaman(etkinAt, "en")}` }) + " · " : ""}{t({ tr: `Kullanılmamış kurtarma kodu: ${kurtarmaKalan}`, en: `Unused recovery codes: ${kurtarmaKalan}` })}</small>
              </div>
              <div className="hsp-eylem">
                <Dugme tur="ikincil" onClick={() => { setIslem(islem === "yenile" ? null : "yenile"); setKod(""); setSonuc(null); }}>{t({ tr: "Kurtarma kodlarını yenile", en: "Regenerate recovery codes" })}</Dugme>
                <Dugme tur="tehlike" onClick={() => { setIslem(islem === "kapat" ? null : "kapat"); setKod(""); setSonuc(null); }} data-testid="iki-adim-kapat-ac">{t({ tr: "2FA'yı kapat", en: "Turn off 2FA" })}</Dugme>
              </div>
            </div>
            {islem ? (
              <>
                <hr className="hsp-ayrac" />
                <div className="hsp-kod-satiri">
                  <div>{islem === "kapat"
                    ? kodKutusu({ tr: "Doğrulama kodu ya da kurtarma kodu", en: "Verification code or recovery code" }, { tr: "Kapatmak için kimliğinizi yeniden doğrulayın.", en: "Verify it's you to turn it off." }, true)
                    : kodKutusu({ tr: "6 haneli kod", en: "6-digit code" }, { tr: "Eski kurtarma kodları geçersiz olur.", en: "Old recovery codes will stop working." })}</div>
                </div>
                <div className="hsp-eylem">
                  {mesaj}
                  <Dugme tur="ikincil" onClick={() => { setIslem(null); setKod(""); setSonuc(null); }} disabled={bekliyor}>{t({ tr: "Vazgeç", en: "Cancel" })}</Dugme>
                  {islem === "kapat"
                    ? <Dugme tur="tehlike" onClick={kapat} yukleniyor={bekliyor} data-testid="iki-adim-kapat">{t({ tr: "Doğrula ve kapat", en: "Verify and turn off" })}</Dugme>
                    : <Dugme tur="birincil" onClick={yenile} yukleniyor={bekliyor}>{t({ tr: "Doğrula ve yenile", en: "Verify and regenerate" })}</Dugme>}
                </div>
              </>
            ) : mesaj}
          </div>
        ) : (
          <div className="hsp-satir">
            <div>
              <b>{t({ tr: "İki adımlı doğrulama kapalı.", en: "Two-step verification is off." })}</b>
              <small>{t({ tr: "Açarsanız girişte parolanızdan sonra doğrulama uygulamasının ürettiği 6 haneli kod istenir. İsteğe bağlıdır.", en: "If you turn it on, sign-in asks for a 6-digit code from your authenticator app after your password. It's optional." })}</small>
            </div>
            <div className="hsp-eylem">
              {mesaj}
              <Dugme tur="birincil" onClick={kurulumuBaslat} yukleniyor={bekliyor} data-testid="iki-adim-kur">{t({ tr: "2FA'yı kur", en: "Set up 2FA" })}</Dugme>
            </div>
          </div>
        )}
      </Kart>

      <OturumKarti okunamadi={oturumlarOkunamadi} oturumlar={oturumlar} />

      <Kart id="hsp-kurtarma" baslik={t({ tr: "Doğrulama uygulamanıza erişemiyorsanız", en: "If you can't access your authenticator app" })}>
        <ol className="hsp-not">
          <li>{t({ tr: "Girişte “Kurtarma kodu kullan”ı seçip kaydettiğiniz kodlardan birini yazın. Her kod bir kez geçer.", en: "At sign-in choose “Use a recovery code” and enter one of the codes you saved. Each code works once." })}</li>
          <li>{t({ tr: "İçeri girince buradan 2FA'yı kapatıp yeni telefonunuzla yeniden kurun ya da yeni kurtarma kodları üretin.", en: "Once in, turn 2FA off here and set it up again with your new phone, or generate new recovery codes." })}</li>
          <li>{t({ tr: "Kurtarma kodunuz da yoksa kurum yöneticiniz aracılığıyla info@arvo-os.com adresine başvurun; kimlik doğrulamasından sonra 2FA sıfırlanır.", en: "If you have no recovery codes either, contact info@arvo-os.com through your organisation's administrator; 2FA is reset after identity verification." })}</li>
        </ol>
      </Kart>
    </>
  );
}

function OturumKarti({ okunamadi, oturumlar }: { okunamadi: boolean; oturumlar: OturumSatiri[] }) {
  const { t, dil } = useT();
  const router = useRouter();
  const [bekliyor, baslat] = useTransition();
  const [sonuc, setSonuc] = useState<{ ok: boolean; metin: Metin } | null>(null);
  const digerVar = oturumlar.some((o) => !o.buOturum);
  const calistir = (is: () => Promise<GuvenlikSonucu>) => baslat(async () => {
    const r = await is();
    setSonuc(r.ok ? (r.mesaj ? { ok: true, metin: r.mesaj } : null) : { ok: false, metin: r.hata });
    if (r.ok) router.refresh();
  });
  return (
    <Kart id="hsp-oturumlar" baslik={t({ tr: "Açık oturumlar", en: "Open sessions" })}
      eylem={digerVar ? <Dugme tur="ikincil" boyut="sik" onClick={() => calistir(digerOturumlariKapat)} disabled={bekliyor} data-testid="diger-oturumlari-kapat">{t({ tr: "Diğer tüm oturumları kapat", en: "Sign out all other sessions" })}</Dugme> : null}>
      {okunamadi ? (
        <p className="hsp-mesaj is-hata">{t({ tr: "Oturumlar okunamadı. Sayfayı yenileyin.", en: "Sessions could not be loaded. Refresh the page." })}</p>
      ) : (
        <ul className="hsp-oturumlar" data-testid="oturum-listesi">
          {oturumlar.map((o) => (
            <li key={o.id} className="hsp-satir" data-oturum={o.id} data-bu-oturum={o.buOturum || undefined}>
              <div>
                <b>{o.tarayici} {o.buOturum ? <DurumEtiketi ton="info">{t({ tr: "Bu oturum", en: "This session" })}</DurumEtiketi> : null}</b>
                <small>{t({ tr: `Açıldı ${zaman(o.acildi, "tr")} · Son etkinlik ${zaman(o.sonGorulme, "tr")}`, en: `Opened ${zaman(o.acildi, "en")} · Last active ${zaman(o.sonGorulme, "en")}` })}</small>
              </div>
              {o.buOturum ? null : <Dugme tur="ikincil" boyut="sik" onClick={() => calistir(() => oturumuKapat(o.id))} disabled={bekliyor}>{t({ tr: "Oturumu kapat", en: "Sign out" })}</Dugme>}
            </li>
          ))}
          {oturumlar.length ? null : <li className="hsp-not">{t({ tr: "Açık oturum bulunamadı.", en: "No open sessions found." })}</li>}
        </ul>
      )}
      {sonuc ? <p className={sonuc.ok ? "hsp-mesaj is-ok" : "hsp-mesaj is-hata"} role="status" aria-live="polite">{t(sonuc.metin)}</p> : null}
      <p className="hsp-not">{dil === "en" ? "A signed-out session loses access to pages, API and actions immediately." : "Kapatılan oturum sayfalara, API'ye ve işlemlere hemen erişemez."}</p>
    </Kart>
  );
}
