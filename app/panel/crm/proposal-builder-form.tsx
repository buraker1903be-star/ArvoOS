"use client";

import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { useActionState, useMemo, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { createContractDirectly } from "./contract-actions";
import { createProposal } from "./proposal-actions";
import type { CreateProposalState } from "./sales-shared";
import { parseTurkishAmount } from "@/lib/turkish-amount";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { aciklamaGoster, planSorunlari } from "@/lib/odeme-plani";
import { OdemePlaniDuzenleyici, useOdemePlani } from "./odeme-plani-duzenleyici";
// Ortak çekmece formu düzeni; bileşen stilini kendisi alıyor (AGENTS.md).
import "../components/kayit-formu.css";
// Teklif formunun kendi sınıfları (proposal-*, custom-plan-*, schedule-*): form artık teklif ve sözleşme LİSTELERİNDEN de açılıyor (dişli menüsü), CSS bileşenle gelsin.
import "./request-page.css";

type Props = {
  opportunityId: string;
  title: string;
  scope: string;
  mode?: "proposal" | "contract";
  /** Talebe atanabilecek satış temsilcileri (talepte temsilci yoksa seçim zorunlu) */
  representatives?: { id: string; full_name: string }[];
  needsRepresentative?: boolean;
  /*
    LİSTEDEN AÇILIŞ (02.12.2026): talep listesinin dişli menüsündeki
    "Teklif oluştur" / "Direkt sözleşme oluştur" Yeni talep ile aynı sağ
    çekmecede açılıyor. Üstte müşteri ve kaynak talep (`ust`), altta
    sabit Vazgeç + oluştur. Detay sayfasında ikisi de verilmiyor ve form
    eskisi gibi.
  */
  ust?: ReactNode;
  vazgec?: boolean;
};
type Tax = "excluded" | "included" | "exempt";

const initialCreateProposalState: CreateProposalState = { error: null };
const money = (value: number) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value / 100);

/* Türkiye günü: toISOString UTC'ye çeviriyor ve gece 00:00–03:00
   arasında dünü veriyordu, yani kutular geçmiş bir günü kabul ediyordu. */
const today = () => todayInIstanbul();
const shortDate = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("tr-TR");

function SubmitButton({ customPlanValid, mode, blocked = false }: { customPlanValid: boolean; mode: "proposal" | "contract"; blocked?: boolean }) {
  const { pending } = useFormStatus();
  const idleLabel = mode === "contract" ? "Sözleşmeyi Oluştur" : "Teklifi Oluştur";
  const pendingLabel = mode === "contract" ? "Sözleşme Oluşturuluyor..." : "Teklif Oluşturuluyor...";

  return (
    <button
      className="panel-primary"
      type="submit"
      disabled={pending || !customPlanValid || blocked}
      aria-disabled={pending || !customPlanValid || blocked}
    >
      {pending ? pendingLabel : idleLabel}
    </button>
  );
}

export function ProposalBuilderForm({
  opportunityId,
  title,
  scope,
  mode = "proposal",
  representatives = [],
  needsRepresentative = false,
  ust,
  vazgec = false,
}: Props) {
  const [state, formAction] = useActionState(
    mode === "contract" ? createContractDirectly : createProposal,
    initialCreateProposalState,
  );
  const [amount, setAmount] = useState(0);
  const [tax, setTax] = useState<Tax>("excluded");

  const calculation = useMemo(() => {
    const amountCents = Math.max(0, Math.round(amount * 100));
    if (tax === "included") {
      const gross = amountCents;
      const net = Math.round(gross / 1.2);
      return { net, vat: gross - net, gross };
    }
    if (tax === "excluded") {
      const net = amountCents;
      const vat = Math.round(net * 0.2);
      return { net, vat, gross: net + vat };
    }
    return { net: amountCents, vat: 0, gross: amountCents };
  }, [amount, tax]);

  /* Ödeme planı (03.12.2026): ortak düzenleyici; tutar yazıldıkça plan
     yeni brüt toplama taşınır, açıklama ve tarihler korunur. Eskiden
     özel planda yüzde giriliyor, hazır planlar sabit metinle kuruluyordu. */
  const { durum: planDurumu, setDurum: setPlanDurumu } = useOdemePlani("cash", null, calculation.gross);
  const customPlanValid = planSorunlari(planDurumu.satirlar, calculation.gross).length === 0;

  const belge = mode === "contract" ? "Sözleşme" : "Teklif";

  /*
    DÜZEN (2026-10): talep girişiyle aynı ortak form (components/kayit-formu.css)
    ve dört bölüm — ${belge}, Tutar ve ödeme, Tarihler, özet. Eskiden alanlar
    tek parça sıralanıyor, girilen metin kalın görünüyor ve formun üstünde
    çekmece başlığını tekrar eden gri bir bant duruyordu; müşteri adı artık
    çekmece başlığında (requests/[id]/page.tsx). Alan adları aynı.
  */
  return (
    <div className="proposal-drawer-content">
      <form className="panel-form proposal-builder kayit-formu" action={formAction}>
        <input type="hidden" name="opportunity_id" value={opportunityId} />
        {ust ? <div className="wide">{ust}</div> : null}

        {state.error ? (
          <div className="wide panel-form-error kayit-formu-hata" role="alert" aria-live="assertive">
            <strong>{belge} oluşturulamadı</strong>
            <p>{state.error}</p>
          </div>
        ) : null}

        {needsRepresentative ? (
          <>
            <div className="wide proposal-rep-required" role="note">
              <span aria-hidden="true">!</span>
              <div>
                <strong>Satış temsilcisi atanmamış</strong>
                <p>
                  {representatives.length
                    ? `Bu talebe henüz satış temsilcisi atanmadı. ${belge} oluşturmak için bir temsilci seçin; seçtiğiniz kişi talebe atanır ve bilgilendirilir.`
                    : "Satış talebi alabilen aktif personel yok. Önce İnsan Kaynakları'ndan bir personeli satış temsilcisi olarak işaretleyin."}
                </p>
              </div>
            </div>
            {representatives.length ? (
              <label className="wide proposal-rep-select"><span>Satış temsilcisi<b className="req" aria-hidden="true">*</b></span>
                <select name="assigned_employee_id" required defaultValue="">
                  <option value="" disabled>Temsilci seçin</option>
                  {representatives.map((employee) => <option value={employee.id} key={employee.id}>{employee.full_name}</option>)}
                </select>
              </label>
            ) : null}
          </>
        ) : null}

        <p className="wide kayit-formu-bolum">{belge}</p>
        <label className="wide"><span>{belge} başlığı<b className="req" aria-hidden="true">*</b></span><input name="title" required defaultValue={title} /></label>
        <label className="wide"><span>Hizmet kapsamı<b className="req" aria-hidden="true">*</b></span><textarea name="scope" required minLength={2} defaultValue={scope} placeholder="Verilecek hizmetler ve teslimler" /></label>
        {/* OS-01: kutu yalnızca talepteki müşteri kapsamıyla dolar; iç not aktarılmaz. */}
        <p className="wide kayit-formu-not">Müşteriye gösterilir: {belge.toLocaleLowerCase("tr")} belgesinde, PDF&apos;te ve müşteri sayfasında yer alır. Talepteki iç notlar buraya aktarılmaz.</p>

        <p className="wide kayit-formu-bolum">Tutar ve ödeme</p>
        <label><span>{belge} tutarı (₺)<b className="req" aria-hidden="true">*</b></span><input name="amount" inputMode="decimal" autoComplete="off" required placeholder="0,00" onChange={(event) => setAmount(parseTurkishAmount(event.target.value) || 0)} /></label>
        <label>KDV durumu<select name="tax_status" value={tax} onChange={(event) => setTax(event.target.value as Tax)}><option value="excluded">KDV Hariç</option><option value="included">KDV Dahil</option><option value="exempt">KDV İstisna</option></select></label>
        <OdemePlaniDuzenleyici
          durum={planDurumu}
          setDurum={setPlanDurumu}
          toplam={calculation.gross}
          adlar={{ tur: "payment_plan_type", metin: "payment_plan", takvim: "payment_schedule" }}
        />

        <p className="wide kayit-formu-bolum">Tarihler</p>
        <label><span>Tahmini teslim tarihi<b className="req" aria-hidden="true">*</b></span><TarihSecici name="estimated_delivery_date" min={today()} required /></label>
        <label>{mode === "contract" ? "Son geçerlilik tarihi" : "Teklifin geçerlilik tarihi"}<TarihSecici name="valid_until" min={today()} /></label>

        <section className="proposal-live-summary wide" aria-live="polite">
          <header><span>{mode === "contract" ? "SÖZLEŞME ÖZETİ" : "TEKLİF ÖZETİ"}</span><strong>{money(calculation.gross)}</strong></header>
          <div><span>Ara toplam</span><b>{money(calculation.net)}</b></div>
          <div><span>KDV</span><b>{money(calculation.vat)}</b></div>
          <div className="proposal-summary-total"><span>Genel toplam</span><strong>{money(calculation.gross)}</strong></div>
          <section className="proposal-payment-breakdown">
            <small>ÖDEME PLANI</small>
            {planDurumu.satirlar.map((item, i) => <div key={item._k}><span>{i + 1}. {aciklamaGoster(item.aciklama)}{item.tarih ? ` · ${shortDate(item.tarih)}` : ""}</span><b>{money(item.tutar)}</b></div>)}
          </section>
        </section>

        <div className="wide panel-form-actions kayit-formu-eylem">
          {vazgec ? (
            <button className="panel-secondary" type="button" onClick={(olay) => olay.currentTarget.dispatchEvent(new CustomEvent("panel-drawer-kapat", { bubbles: true }))}>Vazgeç</button>
          ) : <p><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p>}
          <SubmitButton customPlanValid={customPlanValid} mode={mode} blocked={needsRepresentative && !representatives.length} />
        </div>
      </form>
    </div>
  );
}
