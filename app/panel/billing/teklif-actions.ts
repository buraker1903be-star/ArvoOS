"use server";

import { revalidatePath } from "next/cache";
import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { getPanelContextErisimdenBagimsiz as getPanelContext } from "@/lib/panel-context";
import { assertModuleAccess } from "@/lib/role-permissions";
import { paketAdi } from "@/lib/paket-adlari";
import { formatPersonName } from "@/lib/format-name";
import { teklifGirdisiniDogrula, teklifKonusu, teklifMesaji, teklifNo } from "@/lib/abonelik/teklif-talebi";

/*
  TEKLİF TALEBİ GÖNDER (13.12.2026, Abonelik ve Faturalama → Teklif al).
  Kayıt mevcut destek kuyruğuna gidiyor (lib/abonelik/teklif-talebi.ts:
  neden yeni tablo değil). Yetki üç yerde: sayfa düğmeyi yalnızca
  finance.lisans.yonet'e çiziyor, burada aynı yetenek ve sayfanın modül
  kuralı yeniden soruluyor, RLS de (members_create_support_tickets)
  yalnızca kurumun etkin üyesine yazdırıyor.

  Kurum, mevcut paket ve iletişim FORMDAN OKUNMAZ, oturumdan gelir:
  formdan gelseydi başka bir kurum adına talep yazılabilirdi. Gönderim
  lisansa, ücrete ya da aboneliğe dokunmaz.
*/
async function teklifTalebiGonder__impl(formData: FormData) {
  const { supabase, userId, membership, organization, hiddenModuleKeys, izin } = await getPanelContext();
  assertModuleAccess(membership.role, "/panel/billing", hiddenModuleKeys);
  if (!izin("finance.lisans.yonet")) throw new Error("Teklif talebini kurum sahibi ya da abonelik yönetme yetkisi olan kişi gönderebilir.");
  const girdi = teklifGirdisiniDogrula({
    urun: String(formData.get("urun") ?? ""),
    ihtiyac: String(formData.get("ihtiyac") ?? ""),
    aciklama: String(formData.get("aciklama") ?? ""),
    istenenTarih: String(formData.get("istenen_tarih") ?? ""),
  });

  const [{ data: lisans, error: lisansHatasi }, { data: urunLisansi, error: urunHatasi }, { data: kisi, error: kisiHatasi }] = await Promise.all([
    supabase.from("organization_licenses").select("plan_code").eq("organization_id", organization.id).maybeSingle(),
    girdi.urun === "arvoos"
      ? Promise.resolve({ data: null, error: null })
      : supabase.from("organization_product_licenses").select("status").eq("organization_id", organization.id).eq("product", girdi.urun).maybeSingle(),
    supabase.from("hr_employees").select("full_name,email,phone").eq("organization_id", organization.id).eq("user_id", userId).maybeSingle(),
  ]);
  /* Bağlam okunamazsa talep eksik bilgiyle gitmesin: kurucu "mevcut paket yok" sanıp yanlış teklif hazırlar. */
  const hata = lisansHatasi ?? urunHatasi ?? kisiHatasi;
  if (hata) throw new Error("Kurum bilgileri okunamadı: " + hata.message);
  const mevcutPaket = girdi.urun === "arvoos"
    ? `${paketAdi(lisans?.plan_code ?? organization.plan_code)} (TL abonelik)`
    : urunLisansi ? `Abonelik var (${urunLisansi.status})` : "Abonelik yok";
  const k = kisi as { full_name?: string | null; email?: string | null; phone?: string | null } | null;

  const { data: kayit, error } = await supabase.from("support_tickets").insert({
    organization_id: membership.organization_id, created_by: userId,
    subject: teklifKonusu(girdi.urun, girdi.ihtiyac), category: "feature", priority: "normal",
  }).select("id").single();
  if (error || !kayit) throw new Error("Teklif talebi kaydedilemedi: " + (error?.message ?? "bilinmeyen hata"));
  const { error: mesajHatasi } = await supabase.from("support_messages").insert({
    ticket_id: kayit.id, organization_id: membership.organization_id, author_id: userId, is_staff: false,
    body: teklifMesaji(girdi, { kurum: organization.display_name || organization.name, mevcutPaket, kisi: formatPersonName(k?.full_name) || "Kurum kullanıcısı", eposta: k?.email ?? null, telefon: k?.phone ?? null }),
  });
  if (mesajHatasi) throw new Error("Talep açıldı ama ayrıntılar eklenemedi: " + mesajHatasi.message);

  /* Numara bildirimde ve "Teklif taleplerim"de; adrese yazılmaz (sahte bildirim enjekte edilemesin). */
  await flashSuccess(`Teklif talebiniz alındı · ${teklifNo(kayit.id)}`);
  revalidatePath("/panel/billing");
  revalidatePath("/panel/support");
  revalidatePath("/panel/platform/destek", "layout");
}

export async function teklifTalebiGonder(...args: Parameters<typeof teklifTalebiGonder__impl>) {
  return runPanelAction(() => teklifTalebiGonder__impl(...args));
}
