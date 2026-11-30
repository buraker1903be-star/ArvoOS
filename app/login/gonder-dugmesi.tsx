"use client";

import { useFormStatus } from "react-dom";
import { OkSimgesi } from "./simgeler";

/*
  GÖNDER DÜĞMESİ (30.11.2026'da giris-formu.tsx'ten ayrıldı).

  Eskiden yalnızca yönetim girişinin formunda duruyordu. Müşteri
  girişi ve onun kardeş ekranları (şifremi unuttum, şifre belirleme,
  bağlantı onayı) aynı davranışı istiyor: gönderim sürerken düğme
  kilitlenir, yazı yerinde kalır, önünde dönen halka çıkar. Eski kart
  düzeninde düğmeye iki kez basan kullanıcı iki istek gönderiyordu ve
  yavaş bağlantıda sayfa hiçbir şey olmuyormuş gibi duruyordu.

  İşaretleme yönetim girişindekiyle BİREBİR aynı; o ekranın görünümü
  bu ayrılmayla değişmedi.
*/
export default function GonderDugmesi({ metin, bekleyen, ok = true }: { metin: string; bekleyen: string; ok?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="kg-dugme kg-dugme--birincil kg-dugme--tam" disabled={pending} aria-busy={pending || undefined}>
      {pending ? <span className="kg-donen" aria-hidden="true" /> : null}
      {pending ? bekleyen : metin}
      {pending || !ok ? null : <OkSimgesi size={18} strokeWidth={2} />}
    </button>
  );
}
