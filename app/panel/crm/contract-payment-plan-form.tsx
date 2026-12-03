"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { updateContractPaymentPlan, type UpdateContractPlanState } from "./contract-actions";
import { OdemePlaniAlani } from "./odeme-plani-duzenleyici";
// Ortak çekmece formu düzeni; bileşen stilini kendisi alıyor (AGENTS.md).
import "../components/kayit-formu.css";

const initialState: UpdateContractPlanState = { error: null, success: false };

function SubmitButton() {
  const { pending } = useFormStatus();
  return <button className="panel-primary" type="submit" disabled={pending} aria-busy={pending || undefined}>{pending ? "Kaydediliyor..." : "Ödeme Planını Kaydet"}</button>;
}

/*
  SÖZLEŞME ÖDEME PLANI (03.12.2026): alanlar ortak düzenleyicide
  (odeme-plani-duzenleyici.tsx) — Taksit · Açıklama · Tarih · Tutar, satır
  ekle/sil, eşit dağıt, anlık toplam ve kalan fark. Eskiden özel planda
  yüzde giriliyor, vade tarihleri ayrı kutuda toplanıyor ve sunucu toplamı
  sözleşme tutarına ölçekliyordu; artık toplamı tutmayan plan reddediliyor.

  DETAY BÖLÜM ÇEKMECESİNDE (bolumIcinde): yalnızca alanlar çizilir; form,
  Vazgeç · Değişiklikleri kaydet BolumCekmecesi'nde, kayıt
  sozlesmeBolumunuKaydet → updateContractPaymentPlan.
*/
export function ContractPaymentPlanForm({
  contractId,
  amountCents,
  currentPlanType,
  currentSchedule,
  bolumIcinde = false,
}: {
  contractId: string;
  amountCents: number;
  currentPlanType: string | null;
  currentSchedule?: unknown;
  bolumIcinde?: boolean;
}) {
  const [state, formAction] = useActionState(updateContractPaymentPlan, initialState);
  const alanlar = <OdemePlaniAlani tur={currentPlanType} takvim={currentSchedule} toplam={amountCents} />;
  if (bolumIcinde) return alanlar;

  return (
    <form className="panel-form kayit-formu" action={formAction}>
      <input type="hidden" name="contract_id" value={contractId} />
      {alanlar}
      {state.error ? <div className="wide panel-form-error kayit-formu-hata" role="alert"><strong>Kaydedilemedi</strong><p>{state.error}</p></div> : null}
      {state.success ? <div className="wide panel-form-success kayit-formu-basari" role="status">Ödeme planı güncellendi.</div> : null}
      <div className="wide panel-form-actions kayit-formu-eylem"><SubmitButton /></div>
    </form>
  );
}
