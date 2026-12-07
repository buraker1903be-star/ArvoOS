"use client";

import { useState } from "react";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { createWorkflow } from "./actions";
/* Bileşen stilini kendisi alıyor (AGENTS.md). Talep Girişi ile ORTAK çekmece
   formu kuralları talep-kontrolleri.css'te (`.cekmece-formu`). */
import "../components/kayit-formu.css";
import "../crm/talep-kontrolleri.css";

/*
  YENİ İŞ FORMU (07.12.2026): CRM'deki Talep Girişi ile aynı ortak düzen.
  Masaüstünde sağdan açılan çekmece, telefonda tam ekran (PanelDrawer
  yerlesim="sag", çağıran sayfa veriyor); kompakt başlık, "İş bilgileri" ve
  "Plan" bölümleri, altta yapışık Vazgeç · İşi oluştur.

  Alanlar, adları, zorunlulukları ve sunucu işlemi (createWorkflow: yetki,
  doğrulama, görev planının çalışma türünden ya da standart 8 adımdan
  otomatik kurulması) DEĞİŞMEDİ; yalnızca yerleşim.

  - Boş zorunlu alanın kırmızı kenarı ancak bir gönderim denendikten sonra
    (Talep Girişi'ndeki `talep-denendi`): açılır açılmaz kırmızı form
    görmek "yanlış bir şey yaptım" hissi veriyordu.
  - Vazgeç X ile aynı yoldan kapatır (`panel-drawer-kapat`): yazılanlar
    silinmez, odak "Yeni iş" düğmesine döner, liste kaydırması geri yazılır.
  - Başarılı kayıtta React formu kendisi sıfırlar (form action), çekmece
    kapanır (arvo:action-success), liste revalidate ile güncellenir.
*/
export type YeniIsPersoneli = { id: string; full_name: string };
export type YeniIsTuru = { code: string; name: string; is_default: boolean };

export function YeniIsFormu({ employees, turler }: { employees: YeniIsPersoneli[]; turler: YeniIsTuru[] }) {
  const [denendi, setDenendi] = useState(false);
  const ontanimli = turler.find((tur) => tur.is_default) ?? null;
  return (
    <form
      className={denendi ? "panel-form kayit-formu cekmece-formu talep-denendi" : "panel-form kayit-formu cekmece-formu"}
      action={createWorkflow}
      onInvalidCapture={() => setDenendi(true)}
      onReset={() => setDenendi(false)}
    >
      <p className="wide kayit-formu-not talep-zorunlu-not"><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p>

      <fieldset className="talep-bolum" data-bolum="is">
        <legend className="kayit-formu-bolum">İş bilgileri</legend>
        <label className="wide"><span>İş başlığı<b className="req" aria-hidden="true">*</b></span><input name="title" required minLength={2} maxLength={180} autoComplete="off" placeholder="Örn. Müşteri teslimat süreci" /></label>
        <label className="wide">Müşteri / kurum<input name="customer_name" maxLength={160} autoComplete="off" placeholder="Boşsa kurum içi iş" /></label>
      </fieldset>

      <fieldset className="talep-bolum" data-bolum="plan">
        <legend className="kayit-formu-bolum">Plan</legend>
        <label>Öncelik<select name="priority" defaultValue="normal"><option value="low">Düşük</option><option value="normal">Normal</option><option value="high">Yüksek</option><option value="urgent">Acil</option></select></label>
        <label>Başlangıç durumu<select name="status" defaultValue="planned"><option value="planned">Planlandı</option><option value="in_progress">Devam ediyor</option><option value="blocked">Beklemede</option></select></label>
        <label>Termin<TarihSecici name="due_date" /></label>
        <label>Operasyon sorumlusu<select name="assigned_employee_id" defaultValue=""><option value="">Atanmamış</option>{employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.full_name}</option>)}</select></label>
        {/* Tür, işin görev listesini belirliyor. Kurum tür tanımlamadıysa seçim
            gösterilmiyor: tek seçenekli bir açılır liste karar değil, gürültü. */}
        {turler.length ? (
          <label className="wide">Çalışma türü
            <select name="step_template_set" defaultValue="">
              <option value="">Öntanımlı{ontanimli ? ` (${ontanimli.name})` : ""}</option>
              {turler.map((tur) => <option value={tur.code} key={tur.code}>{tur.name}</option>)}
            </select>
          </label>
        ) : null}
        <p className="wide kayit-formu-not">
          {turler.length
            ? "Görev listesi seçilen çalışma türünün şablonundan gelir; şablonu olmayan türde standart 8 adım kullanılır."
            : "Yeni işler standart 8 aşamalı görev planıyla otomatik oluşturulur."}
        </p>
      </fieldset>

      <div className="wide panel-form-actions kayit-formu-eylem talep-eylem">
        <button className="panel-secondary" type="button" onClick={(event) => event.currentTarget.dispatchEvent(new CustomEvent("panel-drawer-kapat", { bubbles: true }))}>Vazgeç</button>
        <button className="panel-primary" type="submit">İşi oluştur</button>
      </div>
    </form>
  );
}
