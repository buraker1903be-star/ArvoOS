import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { contractVerificationHash, type DocumentRow } from "@/app/_components/legal/format";
import type { ContractAudit } from "@/app/_components/contract-document";
import { organizationLegalFields } from "@/app/_components/legal/organization";
import { sablonCozumu } from "@/lib/belge-sablonu-okuma";
import { normalizeAddenda } from "@/lib/work-plan";

const first = <T,>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? value[0] ?? null : value ?? null);

/**
 * Herkese açık sözleşme verisi. Sayfa, PDF sayfası ve metadata aynı
 * token yetkilendirmesini (get_public_crm_contract) paylaşır; istek başına
 * bir kez çalışır (React cache).
 */
export const loadPublicContract = cache(async (token: string) => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_crm_contract", { public_token: token });
  const base = first(data as DocumentRow | DocumentRow[] | null);
  if (error || !base) return null;
  const [auditResult, linkResult, legalResult, planResult, metinResult, sablonResult, sonTarihResult] = await Promise.all([
    supabase.rpc("arvo_public_contract_audit", { public_token: token }),
    supabase.rpc("arvo_public_contract_links", { public_token: token }),
    supabase.rpc("arvo_public_organization_legal", { public_token: token, document_type: "contract" }),
    supabase.rpc("arvo_public_contract_plan", { public_token: token }),
    supabase.rpc("arvo_public_document_text", { public_token: token, document_type: "contract" }),
    /* Belgenin bağlı şablon sürümü (20261213131748): panel ve PDF ile aynı düzen. */
    supabase.rpc("arvo_public_belge_sablonu", { public_token: token, document_type: "contract" }),
    /* İmza son tarihi (20261103142231). Okunamazsa (migration yok) süresiz sayılır; asıl kural imza işlevinde. */
    supabase.rpc("arvo_public_contract_deadline", { public_token: token }),
  ]);
  if (sonTarihResult.error) console.error("arvo_public_contract_deadline failed", { code: sonTarihResult.error.code, message: sonTarihResult.error.message });
  const imzaSonTarihi = !sonTarihResult.error && typeof sonTarihResult.data === "string" ? sonTarihResult.data : null;
  // Kurumun metni okunamazsa (migration yok) belge Arvo'nun metniyle açılır.
  if (metinResult.error) console.error("arvo_public_document_text failed", { code: metinResult.error.code, message: metinResult.error.message });
  // İş planı / ek protokoller okunamazsa (migration uygulanmadıysa) belge onlarsız açılır.
  if (planResult.error) console.error("arvo_public_contract_plan failed", { code: planResult.error.code, message: planResult.error.message });
  const plan = planResult.error ? null : (planResult.data as { work_plan?: unknown; addenda?: unknown; tracking_code?: unknown } | null);
  // Resmi/banka bilgisi okunamazsa belge alt bilgi metniyle çizilir (eski davranış).
  if (legalResult.error) console.error("arvo_public_organization_legal failed", { code: legalResult.error.code, message: legalResult.error.message });
  const row: DocumentRow = { ...base, ...organizationLegalFields(legalResult.error ? null : first(legalResult.data as DocumentRow | DocumentRow[] | null)) };
  if (auditResult.error) console.error("arvo_public_contract_audit failed", { code: auditResult.error.code, message: auditResult.error.message });
  const audit = auditResult.error ? null : (first(auditResult.data as DocumentRow | DocumentRow[] | null) as ContractAudit | null);
  const links = linkResult.error ? null : (first(linkResult.data as DocumentRow | DocumentRow[] | null) as { proposal_share_token: string | null; proposal_no: string | null } | null);
  const verificationHash = await contractVerificationHash(row);
  return { supabase, row, audit, auditAvailable: !auditResult.error, links, verificationHash, workPlan: plan?.work_plan ?? null, addenda: normalizeAddenda(plan?.addenda), trackingCode: typeof plan?.tracking_code === "string" && plan.tracking_code ? plan.tracking_code : null, kurum: metinResult.error ? null : (metinResult.data as unknown), sablon: sablonCozumu(sablonResult), imzaSonTarihi };
});
