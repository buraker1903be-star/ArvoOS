"use client";

import { useActionState } from "react";
import { inviteTeamMember, type InviteTeamMemberState } from "./team-actions";
import { Girdi, Secim } from "../components/ui";
import { CekmeceFormEylemi } from "../components/cekmece-form-eylemi";
import { HrIcon } from "./hr-icons";
// Ortak kayıt formu düzeni; bileşen stilini kendisi alıyor (AGENTS.md).
import "../components/kayit-formu.css";

const initialState: InviteTeamMemberState = { error: null, success: false };

/*
  PANELE DAVET ET (11.12.2026, personel profili onaylı tasarımı). E-posta
  ve rol, ortak alan bileşenleriyle (Girdi, Secim); altta ortak çekmece
  eylem alanı: Vazgeç + "Daveti gönder" (bekleme etiketi, çift tıklamada
  ikinci gönderim yok — gonder-dugmesi + çekmecenin gönderim kilidi).

  Hata hâlinde girilen değerler kalıyor: işlem runFormStateAction ile
  sarılı (team-actions.ts), hata sonucu "h" çerezi yazıyor ve çekmece
  kilidi React'in sıfırladığı formu gönderim anındaki değerlerle geri
  yazıyor (d2ece32d). Başarıda çekmece kapanıyor.

  Eskiden düğme yerel `panel-primary` ve "Gönderiliyor..." etiketliydi,
  Vazgeç yoktu; "Kurum Sahibi" seçeneği herkese görünüyor, sunucu Kurum
  Sahibi olmayanın seçimini reddediyordu. Seçenek artık yalnızca Kurum
  Sahibine çizilir; sunucudaki ret yerinde kalır.
*/
export function InviteTeamForm({
  employeeId,
  fullName,
  defaultEmail,
  sahipDavetEdebilir = false,
}: {
  employeeId: string;
  fullName: string;
  defaultEmail: string;
  sahipDavetEdebilir?: boolean;
}) {
  const [state, formAction] = useActionState(inviteTeamMember, initialState);

  return (
    <form className="panel-form kayit-formu" action={formAction}>
      <input type="hidden" name="employee_id" value={employeeId} />
      <input type="hidden" name="full_name" value={fullName} />
      <div className="wide">
        <Girdi etiket="E-posta" name="email" type="email" required autoComplete="off" defaultValue={defaultEmail} placeholder="ad@kurum.com" />
      </div>
      <div className="wide">
        <Secim etiket="Rol" name="role" required defaultValue="member">
          <option value="member">Satış</option>
          <option value="operasyoncu">Operasyon</option>
          <option value="admin">Yönetici</option>
          {sahipDavetEdebilir ? <option value="owner">Kurum Sahibi</option> : null}
        </Secim>
      </div>
      {state.error ? (
        <div className="wide panel-form-error hr-form-alert is-danger" role="alert" aria-live="assertive">
          <strong>Davet gönderilemedi</strong>
          <p>{state.error}</p>
        </div>
      ) : null}
      <p className="wide kayit-formu-not">Modül ve işlem yetkileri rolden gelir; kişiye özel istisnaları hesap açıldıktan sonra Erişim ve Yetkiler sekmesinden değiştirebilirsiniz. Bağlantı 7 gün geçerli.</p>
      <CekmeceFormEylemi bekleyen="Gönderiliyor…"><HrIcon name="mail" size={16} /> Daveti gönder</CekmeceFormEylemi>
    </form>
  );
}
