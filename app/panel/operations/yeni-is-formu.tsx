"use client";

import { useState } from "react";
import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { createWorkflow } from "./actions";
import type { HizmetAlani } from "@/lib/is-akisi";
import { OnayKutusu } from "@/app/panel/components/ui/onay-kutusu";
import "./yeni-is-formu.css";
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
/** Hizmet kataloğu (20261212235711): hizmetin varsayılan akışı ve özel alanları. */
export type YeniIsHizmeti = { ad: string; akis: string | null; alanlar: HizmetAlani[] };

export function YeniIsFormu({ employees, turler, hizmetler = [] }: { employees: YeniIsPersoneli[]; turler: YeniIsTuru[]; hizmetler?: YeniIsHizmeti[] }) {
  const [denendi, setDenendi] = useState(false);
  const ontanimli = turler.find((tur) => tur.is_default) ?? null;
  /*
    Hizmet seçilince iş akışı hizmetin varsayılan akışına geçer ve hizmetin
    özel alanları "Hizmet bilgileri" bölümünde sorulur. Akış yine elle
    değiştirilebilir; sunucu boş akışı hizmetten yeniden çözer.
  */
  const [hizmetAdi, setHizmetAdi] = useState("");
  const [akis, setAkis] = useState("");
  const hizmet = hizmetler.find((h) => h.ad === hizmetAdi) ?? null;
  return (
    <form
      className={denendi ? "panel-form kayit-formu cekmece-formu talep-denendi" : "panel-form kayit-formu cekmece-formu"}
      action={createWorkflow}
      onInvalidCapture={() => setDenendi(true)}
      onReset={() => { setDenendi(false); setHizmetAdi(""); setAkis(""); }}
    >
      <p className="wide kayit-formu-not talep-zorunlu-not"><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p>

      <fieldset className="talep-bolum" data-bolum="is">
        <legend className="kayit-formu-bolum">İş bilgileri</legend>
        <label className="wide"><span>İş başlığı<b className="req" aria-hidden="true">*</b></span><input name="title" required minLength={2} maxLength={180} autoComplete="off" placeholder="Örn. Müşteri teslimat süreci" /></label>
        <label className="wide">Müşteri / kurum<input name="customer_name" maxLength={160} autoComplete="off" placeholder="Boşsa kurum içi iş" /></label>
        {hizmetler.length ? (
          <label className="wide">Hizmet
            <select name="hizmet_turu" value={hizmetAdi} onChange={(event) => {
              const secilen = hizmetler.find((h) => h.ad === event.target.value) ?? null;
              setHizmetAdi(event.target.value);
              setAkis(secilen?.akis ?? "");
            }}>
              <option value="">Hizmet seçilmedi</option>
              {hizmetler.map((h) => <option key={h.ad} value={h.ad}>{h.ad}</option>)}
            </select>
          </label>
        ) : null}
      </fieldset>

      {hizmet && hizmet.alanlar.length ? (
        <fieldset className="talep-bolum" data-bolum="hizmet">
          <legend className="kayit-formu-bolum">Hizmet bilgileri</legend>
          {hizmet.alanlar.map((alan) => <HizmetAlaniGirdisi key={alan.id} alan={alan} />)}
        </fieldset>
      ) : null}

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
            <select name="step_template_set" value={akis} onChange={(event) => setAkis(event.target.value)}>
              <option value="">Öntanımlı{ontanimli ? ` (${ontanimli.name})` : ""}</option>
              {turler.map((tur) => <option value={tur.code} key={tur.code}>{tur.name}</option>)}
            </select>
          </label>
        ) : null}
        <p className="wide kayit-formu-not">
          {turler.length
            ? hizmet?.akis && akis === hizmet.akis
              ? `Görevler “${hizmet.ad}” hizmetinin varsayılan akışından, son yayımlanan sürümüyle oluşturulur.`
              : "Görev listesi seçilen çalışma türünün son yayımlanan akışından gelir; şablonu olmayan türde standart 8 adım kullanılır."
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

/* Hizmete özel alan: adı "alan_<kimlik>"; tür ve zorunluluk sunucuda yeniden denetlenir (alanYanitlariniOku). */
function HizmetAlaniGirdisi({ alan }: { alan: HizmetAlani }) {
  const ad = `alan_${alan.id}`;
  const etiket = <span>{alan.etiket}{alan.zorunlu ? <b className="req" aria-hidden="true">*</b> : null}</span>;
  if (alan.tur === "onay") return <label className="wide yeni-is-onay"><OnayKutusu name={ad} value="on" required={alan.zorunlu} />{etiket}</label>;
  if (alan.tur === "tarih") return <label>{etiket}<TarihSecici name={ad} required={alan.zorunlu} /></label>;
  if (alan.tur === "secim") return <label>{etiket}<select name={ad} required={alan.zorunlu} defaultValue=""><option value="">Seçin</option>{alan.secenekler.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>;
  if (alan.tur === "sayi") return <label>{etiket}<input name={ad} inputMode="decimal" required={alan.zorunlu} autoComplete="off" /></label>;
  return <label className="wide">{etiket}<input name={ad} maxLength={300} required={alan.zorunlu} autoComplete="off" /></label>;
}
