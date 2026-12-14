"use server";

import { revalidatePath } from "next/cache";
import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { getPanelContextErisimdenBagimsiz as getPanelContext } from "@/lib/panel-context";
import { assertModuleAccess } from "@/lib/role-permissions";
import { paketAdi } from "@/lib/paket-adlari";
import { formatPersonName } from "@/lib/format-name";
import { PAKET_ADI } from "@/lib/abonelik/usd-katalog";
import { USD_ODEME, mevcutUsdPaketi, paketEylemi, satinAlmaGirdisiniDogrula, satinAlmaKonusu, satinAlmaMesaji, satinAlmaNo } from "@/lib/abonelik/satin-alma-talebi";

/*
  SATIN ALMA TALEBİ OLUŞTUR (14.12.2026, Abonelik ve Paketler kartı).
  USD ödemesi kapalıyken paket düğmesinin yaptığı iş: destek kuyruğuna
  "Satın alma talebi · Ürün · Paket · Dönem" kaydı ve numarası
  (lib/abonelik/satin-alma-talebi). Yetki üç yerde: sayfa düğmeyi yalnızca
  finance.lisans.yonet'e çiziyor, burada aynı yetenek ve modül kuralı
  yeniden soruluyor, RLS (members_create_support_tickets) yalnızca kurumun
  etkin üyesine yazdırıyor.

  Kurum, mevcut paket ve iletişim FORMDAN OKUNMAZ, oturumdan gelir; tutar
  katalogdan. Mevcut paketle aynı paket için talep açılmaz. Gönderim
  lisansa, ücrete ya da aboneliğe dokunmaz.
*/
async function satinAlmaTalebiOlustur__impl(formData: FormData) {
  const { supabase, userId, membership, organization, hiddenModuleKeys, izin } = await getPanelContext();
  assertModuleAccess(membership.role, "/panel/billing", hiddenModuleKeys);
  if (!izin("finance.lisans.yonet")) throw new Error("Satın alma talebini kurum sahibi ya da abonelik yönetme yetkisi olan kişi oluşturabilir.");
  if (USD_ODEME.acik) throw new Error("Ödeme açık: paketi ödeme adımından satın alın.");
  const girdi = satinAlmaGirdisiniDogrula({
    urun: String(formData.get("urun") ?? ""),
    paket: String(formData.get("paket") ?? ""),
    donem: String(formData.get("donem") ?? ""),
  });

  const [{ data: lisans, error: lisansHatasi }, { data: urunLisansi, error: urunHatasi }, { data: kisi, error: kisiHatasi }] = await Promise.all([
    supabase.from("organization_licenses").select("plan_code").eq("organization_id", organization.id).maybeSingle(),
    girdi.urun === "arvoos"
      ? Promise.resolve({ data: null, error: null })
      : supabase.from("organization_product_licenses").select("status").eq("organization_id", organization.id).eq("product", girdi.urun).maybeSingle(),
    supabase.from("hr_employees").select("full_name,email,phone").eq("organization_id", organization.id).eq("user_id", userId).maybeSingle(),
  ]);
  /* Bağlam okunamazsa talep eksik bilgiyle gitmesin: ekip "abonelik yok" sanıp yanlış bağlantı hazırlar. */
  const hata = lisansHatasi ?? urunHatasi ?? kisiHatasi;
  if (hata) throw new Error("Kurum bilgileri okunamadı: " + hata.message);
  const planKodu = (lisans as { plan_code?: string | null } | null)?.plan_code ?? organization.plan_code;
  const abone = girdi.urun === "arvoos" ? Boolean(lisans) : Boolean(urunLisansi);
  const mevcut = abone ? mevcutUsdPaketi(girdi.urun, planKodu) : null;
  const eylem = paketEylemi(abone, mevcut, girdi.paket);
  if (eylem === "mevcut") throw new Error(`${PAKET_ADI[girdi.paket]} zaten mevcut paketiniz.`);
  const mevcutPaket = !abone ? "Abonelik yok"
    : girdi.urun === "arvoos" ? `${paketAdi(planKodu)} (TL abonelik${mevcut ? `, ${PAKET_ADI[mevcut]} karşılığı` : ""})`
    : `Abonelik var (${(urunLisansi as { status: string }).status}), paket karşılığı belirsiz`;
  const k = kisi as { full_name?: string | null; email?: string | null; phone?: string | null } | null;

  const { data: kayit, error } = await supabase.from("support_tickets").insert({
    organization_id: membership.organization_id, created_by: userId,
    subject: satinAlmaKonusu(girdi), category: "billing", priority: "normal",
  }).select("id").single();
  if (error || !kayit) throw new Error("Satın alma talebi kaydedilemedi: " + (error?.message ?? "bilinmeyen hata"));
  const { error: mesajHatasi } = await supabase.from("support_messages").insert({
    ticket_id: kayit.id, organization_id: membership.organization_id, author_id: userId, is_staff: false,
    body: satinAlmaMesaji(girdi, eylem, { kurum: organization.display_name || organization.name, mevcutPaket, kisi: formatPersonName(k?.full_name) || "Kurum kullanıcısı", eposta: k?.email ?? null, telefon: k?.phone ?? null }),
  });
  if (mesajHatasi) throw new Error("Talep açıldı ama ayrıntılar eklenemedi: " + mesajHatasi.message);

  /* Numara bildirimde ve "Taleplerim"de; adrese yazılmaz (sahte bildirim enjekte edilemesin). */
  await flashSuccess(`Satın alma talebiniz alındı · ${satinAlmaNo(kayit.id)}`);
  revalidatePath("/panel/billing");
  revalidatePath("/panel/support");
  revalidatePath("/panel/platform/destek", "layout");
}

export async function satinAlmaTalebiOlustur(...args: Parameters<typeof satinAlmaTalebiOlustur__impl>) {
  return runPanelAction(() => satinAlmaTalebiOlustur__impl(...args));
}
