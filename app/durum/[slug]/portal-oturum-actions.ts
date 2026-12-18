"use server";

import { openTrackingAccess } from "@/lib/tracking-access";

/*
  PORTAL SEKMESİNİN SİNYALİ (16.12.2026). Doğrulanmış (kodu geçerli,
  dosyası açılmış) her portal sekmesi kendi uuid'iyle 20 sn'de bir
  "buradayım" der, "Yeni sorgu"da "çıktım" der. Kayıt
  crm_portal_oturumlari'nda; panelin üst çubuğundaki Müşteri sayacı
  oradan okunur (lib/portal-cevrimici.ts).

  Her çağrı kapıdan geçer (openTrackingAccess): kod geçersizse deneme
  sayacına yazılır ve hiçbir satır açılmaz; sekme kimliği tek başına bir
  şey açmaz. Satır yalnızca kodun KENDİ sözleşmesine bağlanır; başka bir
  sözleşmeye bağlı bir sekme kimliği gönderilirse güncelleme hiçbir satıra
  dokunmaz. Bitmiş (Yeni sorgu) oturum sinyalle yeniden açılmaz: aynı
  sekme yeni sorguda yeni kimlik üretiyor (portal-giris.tsx).

  Sessiz: müşteriye hiçbir hata gösterilmez (sinyal arka plan işi), ama
  sunucu günlüğüne yazılır.
*/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function portalOturumSinyali(kod: string, oturum: string, tur: "nabiz" | "cikis"): Promise<void> {
  const code = String(kod ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6 || !UUID.test(String(oturum ?? "")) || (tur !== "nabiz" && tur !== "cikis")) return;
  const access = await openTrackingAccess(code);
  if (!access.ok || !access.codeExists) return;
  const { supabase } = access;
  const { data: sozlesme, error: okumaHatasi } = await supabase
    .from("crm_contracts").select("id,organization_id").eq("tracking_code", code).maybeSingle();
  if (okumaHatasi || !sozlesme) {
    if (okumaHatasi) console.error("[portal-oturum] sözleşme okunamadı", okumaHatasi.message);
    return;
  }
  const simdi = new Date().toISOString();
  if (tur === "cikis") {
    const { error } = await supabase.from("crm_portal_oturumlari")
      .update({ ended_at: simdi, last_seen_at: simdi, bitis_nedeni: "yeni_sorgu" })
      .eq("id", oturum).eq("contract_id", sozlesme.id).is("ended_at", null);
    if (error) console.error("[portal-oturum] çıkış yazılamadı", error.message);
    return;
  }
  /* Önce yoksa aç (varsa dokunma), sonra yalnızca açık ve aynı sözleşmeninse yenile. */
  const { error: acmaHatasi } = await supabase.from("crm_portal_oturumlari")
    .upsert({ id: oturum, organization_id: sozlesme.organization_id, contract_id: sozlesme.id, started_at: simdi, last_seen_at: simdi }, { onConflict: "id", ignoreDuplicates: true });
  if (acmaHatasi) { console.error("[portal-oturum] oturum açılamadı", acmaHatasi.message); return; }
  const { error } = await supabase.from("crm_portal_oturumlari")
    .update({ last_seen_at: simdi })
    .eq("id", oturum).eq("contract_id", sozlesme.id).is("ended_at", null);
  if (error) console.error("[portal-oturum] sinyal yazılamadı", error.message);
}
