import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAccrualRows, type AccrualRow } from "@/lib/commission-accruals";
import type { RateHistoryRow } from "@/lib/commission-allocation";
import type { CommissionPayment } from "@/lib/commission-ledger";
import type { BeklenenGirdi, PrimDagitimi } from "@/lib/prim-is-dagilimi";

/*
  PRİM VERİSİ (2026-10): personel detayındaki prim penceresi ve personel
  listesinin "Prim bakiyesi" sütunu aynı tahakkuku okuyor. Eskiden Prim
  Hesaplama ve Prim Hesabı sayfaları sorguları ayrı ayrı yazıyordu; ikisi
  personel detayına taşınınca tek yere toplandı.

  Tahakkuk kurumun TÜM geçmişinden hesaplanıyor (tahsilatlar sözleşmelere
  en eski vadeden dağıtılıyor, lib/commission-accruals.ts); tek personel
  için bile sorgular kurum geneli. Sınırlı (.limit) sorgu yok: bakiye bir
  toplam ve sınırlı listeden toplam almak yanlış rakam verir.
*/

export type PrimPersoneli = { id: string; full_name: string; job_title: string | null; employment_status: string; commission_rate: number; operation_commission_rate: number };

/*
  OKUMALAR BİLEREK TÜM ZAMANLARI KAPSIYOR.

  Prim, tahsilat gerçekleştikçe hak ediliyor ve ödendikçe düşüyor;
  bakiye ömür boyu birikiyor. Pencereyle daraltmak (ör. "son altı ay")
  eski bir tahsilatın hak ettiği ama henüz ödenmemiş primi
  görünmezden gelmek, yani personele eksik ödeme demek. Liste
  sayfalarındaki sunucuda-süzme kuralı buraya UYGULANMAZ; sınırsız
  okuma burada hesabın gereği.
*/
export async function primVerisi(supabase: SupabaseClient, orgId: string) {
  const [employeeResult, opportunityResult, contractResult, operationResult, collectionResult, rateResult, paymentResult, dagitimResult, acikIsResult] = await Promise.all([
    supabase.from("hr_employees").select("id,full_name,job_title,employment_status,commission_rate,operation_commission_rate").eq("organization_id", orgId).order("full_name"),
    supabase.from("crm_opportunities").select("id,customer_name,assigned_employee_id").eq("organization_id", orgId),
    supabase.from("crm_contracts").select("id,contract_no,opportunity_id,party_id,amount,signed_at,created_at").eq("organization_id", orgId).in("status", ["signed", "completed"]),
    supabase.from("hr_operation_commissions").select("id,employee_id,workflow_id,contract_id,base_amount,commission_rate,commission_amount,status,accrued_at").eq("organization_id", orgId).neq("status", "cancelled"),
    /* Yalnızca gerçek ödemeler (payment) ve iadeler (adjustment borç kaydı) prim matrahıdır.
       09.12.2026: tablodan değil prim_tahsilat_hareketleri'nden (yalnız hr.prim.gor; 20261209035723).
       Eskiden İK modülü açık her üye cari hareketleri tümüyle okuyabiliyordu; yetkisizde işlev
       HATA verir, boş liste değil — "tahsilat yok" sanılıp prim sıfır görünmesin. */
    supabase.rpc("prim_tahsilat_hareketleri", { p_org: orgId }),
    // Oran geçmişi okunamazsa bugünkü oranla devam edilir.
    supabase.from("hr_employee_commission_rates").select("employee_id,commission_rate,valid_from").eq("organization_id", orgId),
    supabase.from("hr_commission_payments").select("id,employee_id,amount,paid_on,method,note").eq("organization_id", orgId).order("paid_on", { ascending: false }),
    // Ödemenin işlere dağılımı (20261012115936); ödemeler gibi tüm zamanlar — iş başına açık prim bir toplam.
    supabase.from("hr_commission_payment_allocations").select("payment_id,contract_id,amount").eq("organization_id", orgId),
    /* Erken (avans) prim ödemesi için personelin AÇIK işleri: tamamlanınca
       operasyon primi doğacak işler (lib/prim-is-dagilimi beklenenPrimler).
       Okunamazsa yalnızca "beklenen" boş kalır; bakiye ona bağlı değil. */
    supabase.from("operation_workflows").select("contract_id,assigned_employee_id").eq("organization_id", orgId)
      .in("status", ["planned", "in_progress", "blocked"]).not("assigned_employee_id", "is", null).not("contract_id", "is", null),
  ]);
  if (employeeResult.error) throw new Error("Personeller okunamadı: " + employeeResult.error.message);
  if (contractResult.error) throw new Error("Sözleşmeler okunamadı: " + contractResult.error.message);
  if (operationResult.error) throw new Error("Operasyon primleri okunamadı: " + operationResult.error.message);
  if (collectionResult.error) throw new Error("Tahsilatlar okunamadı: " + collectionResult.error.message);
  if (paymentResult.error) throw new Error("Prim ödemeleri okunamadı: " + paymentResult.error.message);

  const employees = (employeeResult.data ?? []) as PrimPersoneli[];
  const accruals: AccrualRow[] = buildAccrualRows({
    employees,
    opportunities: opportunityResult.data ?? [],
    contracts: contractResult.data ?? [],
    operations: operationResult.data ?? [],
    collections: collectionResult.data ?? [],
    rateHistory: (rateResult.data ?? []) as RateHistoryRow[],
  });
  const payments: CommissionPayment[] = (paymentResult.data ?? []).map((row) => ({
    id: row.id as string,
    employeeId: row.employee_id as string,
    amount: Number(row.amount),
    paidOn: row.paid_on as string,
    method: row.method as string,
    note: (row.note as string | null) ?? null,
  }));
  /* Dağılım okunamazsa (ör. migration henüz uygulanmadı) özellik kapalı
     gösterilir; bakiye ona bağlı değil. "Okunamadı"yı "dağıtım yok" saymıyoruz:
     dagitimAcik=false iken ekran dağıtım düzenlemeyi de kapatıyor, yoksa
     düzenleme formu var olan dağıtımı boş sanıp silerdi. */
  const dagitimAcik = !dagitimResult.error;
  const dagitimlar: PrimDagitimi[] = dagitimAcik ? (dagitimResult.data ?? []).map((row) => ({
    paymentId: row.payment_id as string,
    contractId: (row.contract_id as string | null) ?? null,
    amount: Number(row.amount),
  })) : [];
  /** Personelin henüz hak edilmemiş primi için girdi (avans ödemesi). */
  const beklenenGirdisi = (employeeId: string): BeklenenGirdi | null => {
    const e = employees.find((x) => x.id === employeeId);
    if (!e) return null;
    return {
      employeeId,
      satisOrani: Number(e.commission_rate),
      operasyonOrani: Number(e.operation_commission_rate),
      sozlesmeler: (contractResult.data ?? []) as BeklenenGirdi["sozlesmeler"],
      firsatlar: (opportunityResult.data ?? []) as BeklenenGirdi["firsatlar"],
      acikIsler: (acikIsResult.error ? [] : acikIsResult.data ?? []) as BeklenenGirdi["acikIsler"],
    };
  };
  return { employees, accruals, payments, dagitimlar, dagitimAcik, beklenenGirdisi };
}
