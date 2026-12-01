"use client";

import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { Dugme, Girdi, MetinAlani, Secim } from "@/app/panel/components/ui";
import { createAppointment } from "./actions";
// Ortak kayıt formu düzeni; bileşen stilini kendisi alıyor (AGENTS.md).
import "../../components/kayit-formu.css";
import "./randevu-formu.css";

type Employee = { id: string; full_name: string; job_title: string | null };

/*
  YENİ RANDEVU (01.12.2026, CRM uyarlaması; docs/musteri-paneli-tasarim.md).
  Talep Girişi'yle aynı düzen: masaüstünde sağdan açılan işlem çekmecesi,
  telefonda alttan gelen sayfa (PanelDrawer yerlesim="sag"); iki bölüm
  (Görüşme, Zaman) ince ayırıcılı başlıklarla; altta Vazgeç · Randevuyu
  kaydet. Alanlar müşteri panelinin ortak bileşenlerinde
  (app/panel/components/ui).

  DEĞİŞMEYENLER: alan adları (createAppointment aynı), zorunlu alanlar ve
  sınırlar (temsilci yalnızca yöneticide ve zorunlu, konu 2–160, tarih ve
  başlangıç saati zorunlu, varsayılan 09:00 ve seçili gün), return_to
  (kaydedince seçili ay, gün ve ekip süzgeciyle takvime dönülüyor).
  Eskiden ortada 760 px'lik pencere, "YENİ KAYIT" etiketi ve yalnızca
  "Randevuyu kaydet" vardı.

  Vazgeç: X ile aynı kapanış (panel-drawer.tsx, `panel-drawer-kapat`).
  Formu sıfırlamıyor; adres değişmediği için ay ve ekip süzgeci yerinde,
  odak "Yeni randevu" düğmesine dönüyor (odak-tuzagi).
*/
export function AppointmentForm({
  isManager,
  employees,
  defaultDate,
  returnTo,
}: {
  isManager: boolean;
  employees: Employee[];
  defaultDate: string;
  returnTo: string;
}) {
  return (
    <form className="panel-form appointment-form kayit-formu randevu-formu" action={createAppointment}>
      <input type="hidden" name="return_to" value={returnTo} />
      <p className="wide randevu-zorunlu-not"><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p>

      <fieldset className="randevu-bolum">
        <legend>Görüşme</legend>
        {isManager ? (
          <Secim etiket="Satış temsilcisi" name="employee_id" required defaultValue="">
            <option value="" disabled>Seçin</option>
            {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name}{employee.job_title ? ` · ${employee.job_title}` : ""}</option>)}
          </Secim>
        ) : null}
        <Girdi etiket="Konu" name="title" required minLength={2} maxLength={160} placeholder="Örn. Tanıtım görüşmesi" />
        <Girdi etiket="Kiminle" name="contact_name" placeholder="Müşteri / kişi adı" />
        <Girdi etiket="Telefon" name="contact_phone" type="tel" inputMode="tel" placeholder="05xx xxx xx xx" />
      </fieldset>

      <fieldset className="randevu-bolum">
        <legend>Zaman</legend>
        {/* Tarih seçici kendi denetimini çiziyor (tarih-secici.tsx); etiket onu sarıyor ki tıklama ve ekran okuyucu alanı bulsun. */}
        <label className="os5-alan">
          <span className="os5-etiket">Tarih<span className="os5-zorunlu" aria-hidden="true">*</span></span>
          <TarihSecici name="starts_date" required defaultValue={defaultDate} />
        </label>
        <Girdi etiket="Başlangıç saati" name="starts_time" type="time" required defaultValue="09:00" />
        <Girdi etiket="Bitiş saati (isteğe bağlı)" name="ends_time" type="time" />
        <MetinAlani etiket="Not" name="note" placeholder="Görüşme konusu, hazırlık notu…" />
      </fieldset>

      <div className="wide panel-form-actions kayit-formu-eylem randevu-eylem">
        <Dugme tur="ikincil" onClick={(olay) => olay.currentTarget.dispatchEvent(new CustomEvent("panel-drawer-kapat", { bubbles: true }))}>Vazgeç</Dugme>
        <Dugme type="submit">Randevuyu kaydet</Dugme>
      </div>
    </form>
  );
}
