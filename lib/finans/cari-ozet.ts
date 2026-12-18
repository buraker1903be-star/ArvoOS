import type { SupabaseClient } from "@supabase/supabase-js";

/*
  CARİNİN BORÇ / TAHSİLAT / İADE ÖZETİ (kuruş). Elle girilen hareketin
  düzeltilmesi ya da silinmesi cariyi tutarsız bırakıyor mu
  (lib/cari-hareket.ts → degisiklikDenetle) bu özete göre ölçülür.

  18.12.2026'ya kadar yalnızca cari penceresinin işlemlerindeydi
  (app/panel/accounts/actions.ts → getPartyLedger); Finans listelerinin
  Düzenle/Sil'i (fn/duzeltme-actions.ts) aynı ölçüyü kullanmalı, yoksa
  iki ekran aynı tahsilat için farklı karar verir. Kural aynen taşındı.

  Bilerek SINIRSIZ okuma: bakiye carinin bütün hareketlerinden çıkar,
  pencereyle daraltmak para hesabını bozar (AGENTS.md, genel bakış).
*/
export type CariOzetiSonucu = { debit: number; credit: number; refunds: number; recordedCredit: number };

export async function cariOzetiOku(supabase: SupabaseClient, organizationId: string, partyId: string): Promise<CariOzetiSonucu> {
  /*
    Hareketler gömülü ilişkiyle (account_parties → account_entries) değil
    ayrı sorguyla okunur: önizleme ortamının PostgREST taklidi gömmeyi
    tanımıyor, null dönünce toplamlar 0 çıkıyor ve "iadeler tahsilatı
    aşıyor" engeli her düzeltmede yanlışlıkla çalışıyordu (18.12.2026,
    finans kabulü). Ayrı sorgu kurum süzgecini de açıkça taşıyor.
  */
  const [{ data: party, error }, { data: rows, error: entryError }, { data: contracts, error: contractError }] = await Promise.all([
    supabase
      .from("account_parties")
      .select("id")
      .eq("id", partyId)
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("account_entries")
      .select("entry_type,amount,source_type,description")
      .eq("party_id", partyId)
      .eq("organization_id", organizationId),
    supabase
      .from("crm_contracts")
      .select("amount")
      .eq("party_id", partyId)
      .eq("organization_id", organizationId)
      .in("status", ["signed", "completed"]),
  ]);
  if (error || !party) throw new Error("Seçilen müşteri carisi bulunamadı.");
  // Engelin sorgusu hata yutmaz (AGENTS.md): okunamayan hareket "hareket yok" değildir.
  if (entryError || !rows) throw new Error("Cari hareketleri okunamadı.");
  if (contractError) throw new Error("Sözleşme bakiyesi okunamadı.");
  const entries = rows as { entry_type: string; amount: number; source_type: string | null; description: string | null }[];
  const ledgerDebit = entries.filter((e) => e.entry_type === "debit" && e.source_type !== "adjustment").reduce((t, e) => t + Number(e.amount), 0);
  const contractDebt = (contracts ?? []).reduce((t, c) => t + Number(c.amount), 0);
  const additionalServices = entries
    .filter((e) => e.entry_type === "debit" && e.source_type === "manual" && e.description?.startsWith("Ek hizmet ·"))
    .reduce((t, e) => t + Number(e.amount), 0);
  const debit = contractDebt ? contractDebt + additionalServices : ledgerDebit;
  const recordedCredit = entries.filter((e) => e.entry_type === "credit").reduce((t, e) => t + Number(e.amount), 0);
  const refunds = entries.filter((e) => e.entry_type === "debit" && e.source_type === "adjustment").reduce((t, e) => t + Number(e.amount), 0);
  const credit = Math.min(recordedCredit, debit + refunds);
  return { debit, credit, refunds, recordedCredit };
}
