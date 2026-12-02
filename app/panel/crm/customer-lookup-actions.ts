"use server";

import { getPanelContext } from "@/lib/panel-context";
import { assertYetki } from "@/lib/yetkiler";
import { isCustomerKey, nameKey, parseLookupQuery, phoneKey } from "./customer-history-keys";
import { assertCrmAccess, formatHistoryDate, loadCustomerHistoryByKey, type CustomerHistoryResult } from "./customer-history-query";
import type { CustomerLookupSummary, LookupMatch } from "./customer-lookup-query";
import { musteriAra } from "./musteri-sorgu-sunucu";
import { sorguTuru } from "./musteri-sorgu";

/**
 * "Müşteri sorgula" penceresinin sunucu işlemleri. Arama metni POST
 * gövdesinde gider (URL'ye kişisel veri yazılmaz).
 *
 * Yetki: CRM modülü + crm.musteri.sorgula yeteneği (30.11.2026). Eskiden
 * CRM'e erişen herkes (satış personeli dahil) arayabiliyordu; yeteneği
 * olmayan kişi kendi atandığı kayıtlarla sınırlı bir geçmiş görüyordu
 * (fullHistory=false). Düğme de herkese çiziliyordu, yeteneğin
 * varsayılanı ise yönetici ve şef. Artık düğme, Ctrl+K satırı ve bu iki
 * işlem aynı yeteneğe bağlı; kim alacağı Ayarlar → Yetkilendirme'de.
 * Yalnızca sayfada gizlemek işlemi açıkta bırakırdı (AGENTS.md: yetki
 * üç yerde). Veritabanı işlevleri kendi kuralını ayrıca uygular.
 *
 * KAYIT SINIRI (02.12.2026): arama artık kurumun tamamında arayan
 * crm_customer_search (SECURITY DEFINER) değil, Talepler çekmecesiyle
 * AYNI arama (musteri-sorgu-sunucu.ts: kullanıcının oturumu, RLS). Geçmiş
 * de kullanıcının okuyabildiği kayıtlarla süzülüyor
 * (loadCustomerHistoryByKey). Eskiden yeteneği olan ama kayıt erişimi
 * kısıtlı biri burada başkalarının müşterilerini, sayılarını ve teklif
 * tutarlarını görüyordu; yetenek `rlsBagli` olduğu hâlde.
 */

export type CustomerLookupSearchResponse =
  | { ok: true; customers: CustomerLookupSummary[]; fullHistory: boolean }
  | { ok: false; message: string };

export type CustomerLookupHistoryResponse =
  | { ok: true; result: CustomerHistoryResult | null }
  | { ok: false; message: string };

const isControlFlowSignal = (error: unknown) =>
  Boolean(error && typeof error === "object" && "digest" in error && typeof (error as { digest?: unknown }).digest === "string");

const errorMessage = (error: unknown) =>
  error instanceof Error && /erişim|yetki/i.test(error.message) ? error.message : "Arama şu an yapılamadı. Lütfen tekrar deneyin.";

export async function searchCustomerLookup(input: string): Promise<CustomerLookupSearchResponse> {
  const raw = typeof input === "string" ? input.slice(0, 120) : "";
  const query = parseLookupQuery(raw);
  if (!query || query.mode === "short") return { ok: true, customers: [], fullHistory: true };
  try {
    const context = await getPanelContext();
    assertCrmAccess(context);
    assertYetki(context.yetkiler, "crm.musteri.sorgula");
    const { musteriler } = await musteriAra(context, raw);
    return { ok: true, customers: musteriler.map((m) => lookupOzeti(m, raw)).filter((m): m is CustomerLookupSummary => m !== null), fullHistory: true };
  } catch (error) {
    if (isControlFlowSignal(error)) throw error; // oturum düştüyse girişe yönlendirme
    console.error("[customer-lookup.search]", error);
    return { ok: false, message: errorMessage(error) };
  }
}

export async function loadCustomerLookupHistory(customerKey: string): Promise<CustomerLookupHistoryResponse> {
  if (!isCustomerKey(customerKey)) return { ok: false, message: "Müşteri bulunamadı." };
  try {
    const context = await getPanelContext();
    assertCrmAccess(context);
    assertYetki(context.yetkiler, "crm.musteri.sorgula");
    return { ok: true, result: await loadCustomerHistoryByKey(context, customerKey) };
  } catch (error) {
    if (isControlFlowSignal(error)) throw error;
    console.error("[customer-lookup.history]", error);
    return { ok: false, message: errorMessage(error).replace("Arama", "Geçmiş") };
  }
}

/*
  Çekmece aramasının müşterisi → eski pencerenin özeti. Geçmiş "p:telefon"
  ya da "n:ad" anahtarıyla yükleniyor: yalnızca e-postayla tanınan müşteri
  ("e:…") adıyla geçmişe bağlanıyor. Teklif/sözleşme tutarı ve iş sayısı bu
  aramada yok (alanlar boş; pencere boşları zaten yazmıyor), sayılar ve
  son temas kullanıcının kendi kayıtlarından.
*/
function lookupOzeti(m: Awaited<ReturnType<typeof musteriAra>>["musteriler"][number], raw: string): CustomerLookupSummary | null {
  const key = m.anahtar.startsWith("e:") ? (nameKey(m.ad) ? `n:${nameKey(m.ad)}` : null) : m.anahtar;
  if (!key || !isCustomerKey(key)) return null;
  const sorgu = sorguTuru(raw);
  const match: LookupMatch = sorgu?.tur === "telefon" ? (phoneKey(m.telefon).endsWith(sorgu.rakam) && sorgu.rakam.length >= 10 ? "phone" : "phone_partial")
    : sorgu?.tur === "eposta" ? "email"
    : nameKey(m.ad) === nameKey(raw) ? "name" : "name_partial";
  return {
    key,
    name: m.ad,
    phone: m.telefonGorunen,
    email: m.eposta,
    match,
    counts: { requests: m.sayilar.talep, proposals: m.sayilar.teklif, contracts: m.sayilar.sozlesme, jobs: null, archivedJobs: null },
    proposedLabel: null,
    contractedLabel: null,
    lastContactLabel: formatHistoryDate(m.sonTarih) || null,
    reps: [],
  };
}
