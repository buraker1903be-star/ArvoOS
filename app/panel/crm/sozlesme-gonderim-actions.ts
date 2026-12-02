"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { logActivity } from "@/lib/activity-log";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { normalizePaymentSchedule } from "@/lib/payment-schedule";
import { normalizeWorkPlan } from "@/lib/work-plan";
import { gonderilebilir, gonderimKontrolu, type GonderimKontrolu } from "@/lib/sozlesme-gonderim";
import { getPanelContext, text } from "./sales-shared";
import { belgeyiWhatsappIlet } from "./whatsapp-belge-iletimi";

/*
  SÖZLEŞME: BAĞLANTI VE GÖNDERİM (02.12.2026). Akışın gerekçesi ve
  zorunlu alanların kuralı lib/sozlesme-gonderim.ts'te.

  Eskiden ikisi tek işlemdi (contract-actions · issueContractLink →
  issue_crm_contract_link): bağlantı üretilirken durum da "Gönderildi"ye
  geçiyordu, müşteriye henüz hiçbir şey gitmemişken. Burada:
    • sozlesmeLinkiOlustur: yalnızca bağlantı (paylaşım anahtarı ve özeti).
      Durum TASLAK kalır, bildirim üretilmez. İkinci tıklama aynı
      bağlantıyı döndürür.
    • sozlesmeGonderimiTamamla: kontrolleri sunucuda YENİDEN kurar, mesaj
      gittikten sonra taslağı "İmza bekliyor"a alır. Geçiş koşullu bir
      güncelleme (`status = 'draft'` iken): çift tıklama ya da yeniden
      deneme ikinci bir gönderim kaydı üretmez, ikincisi "zaten
      gönderildi" alır.

  Bağlantı paylaşım anahtarının özetiyle (sha256) sözleşmeye bağlı;
  müşteri sayfası (/sozlesme/[token]) her açılışta sözleşmeyi bu özetle
  CANLI okuyor. Yani bağlantı oluşturulduktan sonra yapılan düzenleme,
  gönderim anında bağlantıda görünür; gönderim bağlantıyı değiştirmez.

  Yetki üç yerde (AGENTS.md): RLS (crm_contracts güncelleme politikası),
  burada crm.sozlesme.yonet, ekranda düğmeler aynı anahtarla.
*/

const YETKI_HATASI = "Sözleşmeyi göndermek için yetkiniz yok. Ayarlar → Yetkilendirme'den \"Sözleşme yönetimi\" açılmalı.";

type Kayit = {
  id: string;
  status: string;
  share_token: string | null;
  contract_no: string | null;
  opportunity_id: string | null;
  due_date: string | null;
  payment_schedule: unknown;
  imza_son_tarihi: string | null;
  crm_opportunities: { customer_name: string | null; contact_email: string | null; contact_phone: string | null } | { customer_name: string | null; contact_email: string | null; contact_phone: string | null }[] | null;
  crm_proposals: { payment_schedule: unknown } | { payment_schedule: unknown }[] | null;
};

async function sozlesmeyiOku(supabase: SupabaseClient, kurum: string, id: string) {
  const { data, error } = await supabase
    .from("crm_contracts")
    .select("id,status,share_token,contract_no,opportunity_id,due_date,payment_schedule,imza_son_tarihi,crm_opportunities!inner(customer_name,contact_email,contact_phone),crm_proposals(payment_schedule)")
    .eq("id", id)
    .eq("organization_id", kurum)
    .maybeSingle();
  if (error) throw new Error("Sözleşme okunamadı: " + error.message);
  if (!data) throw new Error("Sözleşme bulunamadı.");
  return data as unknown as Kayit;
}

/*
  Kontrol, ekrandakiyle AYNI girdiden kuruluyor (contracts/[id]/page.tsx).
  İş planı ayrı okunuyor: sütun eski bir migration'la geldi ve sayfa da
  onu ayrı okuyor. Okunamazsa ara teslim yok sayılır — ama teslim tarihi
  yine sorulur.
*/
async function kontrolKur(supabase: SupabaseClient, kurum: string, kayit: Kayit): Promise<GonderimKontrolu> {
  const musteri = Array.isArray(kayit.crm_opportunities) ? kayit.crm_opportunities[0] : kayit.crm_opportunities;
  const teklif = Array.isArray(kayit.crm_proposals) ? kayit.crm_proposals[0] : kayit.crm_proposals;
  // hata-tamam: iş planı sütunu yoksa ara teslim yok sayılır; teslim tarihi ayrıca soruluyor.
  const { data: plan } = await supabase.from("crm_contracts").select("work_plan").eq("id", kayit.id).eq("organization_id", kurum).maybeSingle();
  const taksitler = normalizePaymentSchedule(kayit.payment_schedule ?? teklif?.payment_schedule ?? []);
  const asamalar = normalizeWorkPlan((plan as { work_plan?: unknown } | null)?.work_plan);
  return gonderimKontrolu({
    musteri: { ad: musteri?.customer_name ?? null, telefon: musteri?.contact_phone ?? null, eposta: musteri?.contact_email ?? null },
    taksitler: taksitler.map((t) => ({ tutar: t.amount, vade: t.due_date || null, kosul: t.trigger || null })),
    teslimTarihi: kayit.due_date,
    asamalar: asamalar.map((a) => ({ baslik: a.title, tarih: a.due_date })),
  });
}

function yenile(id: string) {
  revalidatePath("/panel/crm/contracts");
  revalidatePath(`/panel/crm/contracts/${id}`);
  revalidatePath("/panel/crm");
}

/* ── Sözleşme linki oluştur ───────────────────────────────────────── */

async function sozlesmeLinkiOlustur__impl(formData: FormData) {
  const { supabase, membership, userId, yetkiler } = await getPanelContext();
  if (!yetkiler.has("crm.sozlesme.yonet")) throw new Error(YETKI_HATASI);
  const id = text(formData, "contract_id", 80);
  if (!id) throw new Error("Sözleşme seçilmedi.");
  const kayit = await sozlesmeyiOku(supabase, membership.organization_id, id);
  if (kayit.status !== "draft") throw new Error("Bağlantı yalnızca taslak sözleşme için oluşturulur.");
  /* Zaten varsa aynısı kalır: çift tıklama müşteriye gitmiş olabilecek bağlantıyı geçersiz kılmasın. */
  if (kayit.share_token) return;

  const anahtar = randomBytes(24).toString("hex");
  const { data: yazilan, error } = await supabase
    .from("crm_contracts")
    .update({ share_token: anahtar, access_token_hash: createHash("sha256").update(anahtar).digest("hex") })
    .eq("id", id)
    .eq("organization_id", membership.organization_id)
    .eq("status", "draft")
    .is("share_token", null)
    .select("id");
  if (error) throw new Error("Sözleşme bağlantısı oluşturulamadı: " + error.message);
  if (!yazilan?.length) {
    /* Aynı anda gelen ikinci istek: ilki yazdıysa bağlantı hazır, yeniden üretilmez. */
    const simdi = await sozlesmeyiOku(supabase, membership.organization_id, id);
    if (simdi.share_token) return;
    throw new Error("Sözleşme bağlantısı oluşturulamadı; sayfayı yenileyip tekrar deneyin.");
  }

  /*
    İmza son tarihi varsayılanı eskiden "İmzaya gönder"de yazılıyordu
    (20261103142231): bağlantı imzalanabilir olduğu an 30 gün. Personel
    "İmza durumu" bölümünden değiştirir ya da kaldırır.
  */
  if (!kayit.imza_son_tarihi) {
    const otuzGunSonra = new Date(`${todayInIstanbul()}T00:00:00Z`);
    otuzGunSonra.setUTCDate(otuzGunSonra.getUTCDate() + 30);
    const { error: sonTarihHatasi } = await supabase
      .from("crm_contracts")
      .update({ imza_son_tarihi: otuzGunSonra.toISOString().slice(0, 10) })
      .eq("id", id)
      .eq("organization_id", membership.organization_id)
      .is("imza_son_tarihi", null);
    if (sonTarihHatasi) console.error("[sözleşme] imza son tarihi yazılamadı", id, sonTarihHatasi.message);
  }

  await logActivity(supabase, {
    organizationId: membership.organization_id,
    actorUserId: userId,
    action: "update",
    entityType: "crm_contract",
    entityId: id,
    opportunityId: String(kayit.opportunity_id ?? ""),
    note: "İmza bağlantısı oluşturuldu (müşteriye gönderilmedi)",
  });
  yenile(id);
}

export async function sozlesmeLinkiOlustur(formData: FormData) {
  return runPanelAction(() => sozlesmeLinkiOlustur__impl(formData), "Sözleşme linki oluşturuldu");
}

/* ── Müşteriye gönder: son onay ───────────────────────────────────── */

/*
  Kanal:
    • "whatsapp-panel": mesaj kurumun numarasından buradan gider; durum
      ancak gateway "gönderildi" dedikten sonra değişir.
    • "eposta" / "whatsapp-web": mesaj personelin kendi uygulamasında
      açılıyor ve gidip gitmediğini sunucu göremiyor. Ekran bağlantıyı
      açtıktan sonra "Gönderdim" onayını istiyor; bu işlem o onayla
      çağrılır.
*/
export type GonderimSonucu = { sonuc: "gonderildi" | "zaten" | "hata"; mesaj?: string };
const KANAL_ADI = { eposta: "e-posta", "whatsapp-web": "WhatsApp Web", "whatsapp-panel": "WhatsApp (kurum numarası)" } as const;
type Kanal = keyof typeof KANAL_ADI;

export async function sozlesmeGonderimiTamamla(contractId: string, kanal: Kanal): Promise<GonderimSonucu> {
  try {
    const { supabase, membership, userId, yetkiler } = await getPanelContext();
    if (!yetkiler.has("crm.sozlesme.yonet")) return { sonuc: "hata", mesaj: YETKI_HATASI };
    if (!(kanal in KANAL_ADI)) return { sonuc: "hata", mesaj: "Gönderim yolu seçilmedi." };
    const id = String(contractId ?? "").slice(0, 80);
    const kayit = await sozlesmeyiOku(supabase, membership.organization_id, id);
    if (kayit.status === "sent") return { sonuc: "zaten", mesaj: "Sözleşme zaten gönderilmiş; durum İmza bekliyor." };
    if (kayit.status !== "draft") return { sonuc: "hata", mesaj: "Yalnızca taslak sözleşme gönderilir." };
    if (!kayit.share_token) return { sonuc: "hata", mesaj: "Önce “Sözleşme linki oluştur” ile imza bağlantısını oluşturun." };

    const kontrol = await kontrolKur(supabase, membership.organization_id, kayit);
    if (!gonderilebilir(kontrol)) {
      const eksik = [...kontrol.musteri, ...kontrol.odeme, ...kontrol.plan];
      return { sonuc: "hata", mesaj: `Gönderilemedi, eksik: ${eksik.join(", ")}.` };
    }

    if (kanal === "whatsapp-panel") {
      try {
        await belgeyiWhatsappIlet("contract", kayit.share_token);
      } catch (hata) {
        unstable_rethrow(hata);
        return { sonuc: "hata", mesaj: hata instanceof Error && hata.message ? hata.message : "Mesaj gönderilemedi." };
      }
    }

    const { data: gecen, error } = await supabase
      .from("crm_contracts")
      .update({ status: "sent", sent_at: new Date().toISOString() })
      .eq("id", id)
      .eq("organization_id", membership.organization_id)
      .eq("status", "draft")
      .select("id");
    if (error) return { sonuc: "hata", mesaj: "Durum güncellenemedi: " + error.message };
    /* Koşullu güncelleme kimseyi bulamadıysa başka bir istek az önce geçirdi. */
    if (!gecen?.length) return { sonuc: "zaten", mesaj: "Sözleşme zaten gönderilmiş; durum İmza bekliyor." };

    await logActivity(supabase, {
      organizationId: membership.organization_id,
      actorUserId: userId,
      action: "send",
      entityType: "crm_contract",
      entityId: id,
      opportunityId: String(kayit.opportunity_id ?? ""),
      note: `Sözleşme müşteriye gönderildi (${KANAL_ADI[kanal]})`,
    });
    await flashSuccess(`${kayit.contract_no ?? "Sözleşme"} gönderildi · İmza bekliyor`);
    yenile(id);
    return { sonuc: "gonderildi" };
  } catch (hata) {
    /* Oturum düştüyse getPanelContext girişe yönlendiriyor: o sinyal sonuç değil, geçmeli. */
    unstable_rethrow(hata);
    console.error("[sözleşme gönderimi]", hata);
    return { sonuc: "hata", mesaj: hata instanceof Error && hata.message ? hata.message : "Gönderim tamamlanamadı." };
  }
}
