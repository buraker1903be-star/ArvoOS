"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Dugme, Girdi } from "../../components/ui";
import { useT } from "../../os/dil-baglami";
import { parolaDegistir, profilKaydet, type HesapSonucu } from "./actions";

/*
  Hesabım formları. Sonuç değer olarak döner (useActionState): hata
  alanın altında, başarı formun eylem satırında yazılır. Parola formu
  başarıdan sonra kutuları boşaltır; React 19 form eylemi zaten
  sıfırlıyor (aday formu dersi), profil formu ise değerleri defaultValue
  ile taşıdığı için kaydedilen değer sunucu yenilemesiyle geri gelir.
*/
function Mesaj({ sonuc }: { sonuc: HesapSonucu | null }) {
  const { t } = useT();
  if (!sonuc) return <p className="hsp-mesaj" role="status" aria-live="polite" />;
  return <p className={sonuc.ok ? "hsp-mesaj is-ok" : "hsp-mesaj is-hata"} role="status" aria-live="polite">{t(sonuc.ok ? sonuc.mesaj : sonuc.hata)}</p>;
}

const alanHatasi = (s: HesapSonucu | null, alan: string, t: (m: { tr: string; en: string }) => string) => (s && !s.ok && s.alan === alan ? t(s.hata) : undefined);

export function ProfilFormu({ ad, telefon, email, unvan, kurumKaydi, okunamadi }: {
  ad: string; telefon: string; email: string; unvan: string;
  kurumKaydi: { ad: string; duzenler: boolean } | null;
  okunamadi: boolean;
}) {
  const { t } = useT();
  const [sonuc, eylem, bekliyor] = useActionState(profilKaydet, null);
  return (
    <form action={eylem} className="hsp" noValidate>
      {okunamadi ? <p className="hsp-mesaj is-hata">{t({ tr: "Profil bilgileriniz okunamadı; kaydetmeden önce sayfayı yenileyin.", en: "Your profile could not be loaded; refresh the page before saving." })}</p> : null}
      <div className="hsp-form">
        <Girdi etiket={t({ tr: "Ad soyad", en: "Full name" })} name="full_name" defaultValue={ad} required minLength={2} maxLength={180} autoComplete="name" hata={alanHatasi(sonuc, "full_name", t)} />
        <Girdi etiket={t({ tr: "Telefon", en: "Phone" })} name="phone" defaultValue={telefon} maxLength={80} inputMode="tel" autoComplete="tel" hata={alanHatasi(sonuc, "phone", t)} />
        <Girdi etiket={t({ tr: "E-posta", en: "Email" })} value={email} readOnly aciklama={t({ tr: "Giriş adresiniz; değiştirmek için destekle iletişime geçin.", en: "Your sign-in address; contact support to change it." })} />
        {unvan ? <Girdi etiket={t({ tr: "Unvan", en: "Job title" })} value={unvan} readOnly aciklama={t({ tr: "Kurumun personel kaydından; İK yetkilisi değiştirir.", en: "From the organisation's staff record; changed by HR." })} /> : null}
      </div>
      {kurumKaydi && !kurumKaydi.duzenler ? (
        <p className="hsp-not">{t({
          tr: `Panelde görünen adınız kurumun personel kaydından gelir (${kurumKaydi.ad || "—"}); onu İK yetkilisi değiştirir. Burada kaydettiğiniz ad hesabınızda saklanır.`,
          en: `The name shown in the panel comes from the organisation's staff record (${kurumKaydi.ad || "—"}); HR changes it. The name you save here is stored on your account.`,
        })}</p>
      ) : null}
      <div className="hsp-eylem">
        <Mesaj sonuc={sonuc && !sonuc.ok && sonuc.alan ? null : sonuc} />
        <Dugme tur="birincil" type="submit" yukleniyor={bekliyor}>{t({ tr: "Kaydet", en: "Save" })}</Dugme>
      </div>
    </form>
  );
}

export function ParolaFormu() {
  const { t } = useT();
  const [sonuc, eylem, bekliyor] = useActionState(parolaDegistir, null);
  return (
    <form action={eylem} className="hsp" noValidate data-testid="parola-formu">
      <div className="hsp-form">
        <Girdi etiket={t({ tr: "Mevcut parola", en: "Current password" })} name="current_password" type="password" autoComplete="current-password" required hata={alanHatasi(sonuc, "current_password", t)} />
        <Girdi etiket={t({ tr: "Yeni parola", en: "New password" })} name="password" type="password" autoComplete="new-password" required minLength={8} aciklama={t({ tr: "En az 8 karakter.", en: "At least 8 characters." })} hata={alanHatasi(sonuc, "password", t)} />
        <Girdi etiket={t({ tr: "Yeni parola (tekrar)", en: "Confirm new password" })} name="confirm_password" type="password" autoComplete="new-password" required hata={alanHatasi(sonuc, "confirm_password", t)} />
      </div>
      <p className="hsp-not">
        {t({ tr: "Mevcut parolanızı hatırlamıyorsanız ", en: "If you don't remember your current password, " })}
        <Link href="/auth/forgot-password">{t({ tr: "parola yenileme bağlantısı isteyin", en: "request a password reset link" })}</Link>.
      </p>
      <div className="hsp-eylem">
        <Mesaj sonuc={sonuc && !sonuc.ok && sonuc.alan ? null : sonuc} />
        <Dugme tur="birincil" type="submit" yukleniyor={bekliyor}>{t({ tr: "Parolayı değiştir", en: "Change password" })}</Dugme>
      </div>
    </form>
  );
}
