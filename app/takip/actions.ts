"use server";

import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { openTrackingAccess, trackingAccessMessage } from "@/lib/tracking-access";
import { normalizeWorkPlan } from "@/lib/work-plan";
import type { TakipAsamalari } from "../durum/[slug]/status-view";
import { installmentLabel } from "@/lib/payment-schedule";
import { cevapSorunu, sorulariCoz, type MusteriSorusu } from "@/lib/musteri-sorulari";
import { araSurumMusteri, araSurumYorumla as arvolabYorumYaz } from "@/lib/arvolab-ara-surum";
import { alintiSorunu, alintiyiTemizle, YORUM_EN_COK } from "@/lib/arvolab-belge";

// DİKKAT: "use server" dosyasında `export type { X }` (yeniden dışa aktarma)
// YAZMAYIN. Next derleyicisi bunu sunucu işlemi sanıp çalışma anında var
// olmayan X'e başvuruyor; modül yüklenirken çöküyor ve buradaki TÜM işlemler
// 500 veriyordu (takip kodu hiçbir kodla açılmıyordu). Tipi doğrudan
// tanımlandığı dosyadan içe aktarın. `export type X = {...}` tanımları sorunsuz.

export type CustomerFileMessage = {
  sender_type: "customer" | "staff";
  sender_name: string;
  body: string;
  created_at: string;
  /*
    Personel kendi mesajını ilk 5 dakikada düzenleyebiliyor ya da
    silebiliyor (07.12.2026, 20261207095555). Silinen mesajın gövdesi boş
    gelir; ekranda yerinde "Bu mesaj silindi" yazar. İsteğe bağlı: iyimser
    (henüz gönderilen) mesajda yoklar.
  */
  edited?: boolean;
  deleted?: boolean;
};

export type TakipState = {
  error: string | null;
  result: {
    contract_no: string;
    contract_title: string;
    contract_status: string;
    workflow_status: string | null;
    last_update: string;
    total_amount: number;
    paid_amount: number;
    remaining_amount: number;
    progress_percentage: number;
    organization_name: string;
    organization_logo_url: string | null;
    organization_primary_color: string | null;
    tracking_code: string;
    messages: CustomerFileMessage[];
    /** İşin kendi aşamaları; null → genel beş aşama gösterilir. */
    asamalar: TakipAsamalari | null;
    /** Müşterinin erişebileceği belge bağlantıları (teklif + sözleşme). */
    documentLinks: {
      proposal_share_token: string | null;
      proposal_no: string | null;
      proposal_status: string | null;
      contract_share_token: string | null;
      contract_no: string | null;
      contract_status: string | null;
    } | null;
    /** null → bölüm gösterilmez (okunamadı ya da migration yok). */
    workPlan: TrackingWorkPlan | null;
    /** Teklif/sözleşme rozetleri ve teklif onayı; null → gösterilmez. */
    documents: TrackingDocuments | null;
    /**
     * Müşteriye gönderilen sorular (13.12.2026, 20261213191828); portalda
     * "Sizden beklenenler". null → okunamadı ya da migration yok: bölüm
     * gösterilmez, "soru yok" da denmez.
     */
    sorular?: MusteriSorusu[] | null;
    /**
     * ArvoLab ara sürümü (14.12.2026): uzmanın PAYLAŞTIĞI donmuş sürüm ve
     * müşterinin ona yazdığı yorumlar. null → paylaşım yok ya da
     * okunamadı; sekme gösterilmez.
     */
    araSurum?: TakipAraSurumu | null;
  } | null;
};

export type TakipAraSurumYorumu = { id: string; alinti: string; metin: string; yazan: string | null; created_at: string };
export type TakipAraSurumu = { paylasimId: string; paylasildi: string; kelime: number; content: unknown; yorumlar: TakipAraSurumYorumu[] };
export type AraSurumYorumState = { error: string | null; success: string | null; araSurum: TakipAraSurumu | null | undefined };

export type SoruYanitState = { error: string | null; success: string | null; sorular: MusteriSorusu[] | null };

/** arvo_tracking_documents: teklifin etkin durumu ve müşteri kararı, sözleşme imza durumu. */
export type TrackingDocuments = {
  proposal: { no: string | null; status: string; customerDecided: boolean; canAccept: boolean; canReject: boolean } | null;
  contract: { no: string | null; status: string; signed: boolean } | null;
};

export type ProposalDecisionState = { error: string | null; success: string | null; documents: TrackingDocuments | null };

export type TrackingPayment = {
  sequence: number;
  label: string;
  amount: number;
  due_date: string | null;
  trigger: string | null;
  status: string | null;
};

/** İş planı (ara teslimler) ve ödeme takvimi — arvo_tracking_work_plan. */
export type TrackingWorkPlan = {
  items: { sequence: number; title: string; due_date: string }[];
  source: "contract" | "addendum";
  payments: TrackingPayment[];
  pendingAddendum: boolean;
};

export type CustomerMessageState = {
  error: string | null;
  success: string | null;
  messages: CustomerFileMessage[] | null;
};

function readWorkPlan(value: unknown): TrackingWorkPlan | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { work_plan?: unknown; source?: unknown; payments?: unknown; pending_addendum?: unknown };
  const rows = (Array.isArray(raw.payments) ? raw.payments : []).map((item, index) => {
    const row = (item ?? {}) as Record<string, unknown>;
    const sequence = Number(row.sequence) || index + 1;
    return {
      sequence,
      label: installmentLabel(row.label, sequence),
      amount: Number(row.amount) || 0,
      due_date: typeof row.due_date === "string" && row.due_date ? row.due_date : null,
      trigger: typeof row.trigger === "string" && row.trigger ? row.trigger : null,
      status: typeof row.status === "string" && row.status ? row.status : null,
    };
  });
  // Tek satırlık (peşin ya da eski biçimli) plan takvim bilgisi taşımaz ve
  // kısmi ödemelerde "Ödeme özeti" ile çelişir (tek taksit ödenmemiş görünür);
  // ödeme takvimi yalnızca gerçek taksitli planda gösterilir.
  const payments = rows.length >= 2 ? rows : [];
  return {
    items: normalizeWorkPlan(raw.work_plan),
    source: raw.source === "addendum" ? "addendum" : "contract",
    payments,
    pendingAddendum: raw.pending_addendum === true,
  };
}

function readDocuments(value: unknown): TrackingDocuments | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { proposal?: Record<string, unknown> | null; contract?: Record<string, unknown> | null };
  const proposal = raw.proposal;
  const contract = raw.contract;
  return {
    proposal: proposal
      ? {
          no: typeof proposal.no === "string" ? proposal.no : null,
          status: String(proposal.status ?? ""),
          customerDecided: proposal.customer_decided === true,
          canAccept: proposal.can_accept === true,
          canReject: proposal.can_reject === true,
        }
      : null,
    contract: contract
      ? { no: typeof contract.no === "string" ? contract.no : null, status: String(contract.status ?? ""), signed: contract.signed === true }
      : null,
  };
}

// Takip RPC'leri artık yalnızca service_role ile çağrılabiliyor (bkz.
// lib/tracking-access.ts). İstemci, sınır kapısından geçen çağrı yerinden
// aşağı aktarılır; her yardımcı kendi istemcisini kurmaz, yoksa tek bir
// müşteri işlemi sınır sayacını birden çok kez tüketirdi.
async function fetchDocuments(supabase: SupabaseClient, code: string): Promise<TrackingDocuments | null> {
  const { data, error } = await supabase.rpc("arvo_tracking_documents", { p_tracking_code: code });
  if (error) {
    console.error("[takip] belge durumu okunamadı", { code: error.code, message: error.message });
    return null;
  }
  return readDocuments(data);
}

const firstForwardedIp = (value: string | null) => value?.split(",")[0]?.trim() || null;

/**
 * Müşteri teklifi takip ekranından onaylar ya da (sözleşme imzalanmadıysa)
 * reddeder. Karar tarih-saat, IP ve cihaz bilgisiyle kaydedilir.
 */
export async function respondToProposalFromTracking(
  previous: ProposalDecisionState,
  formData: FormData,
): Promise<ProposalDecisionState> {
  const code = String(formData.get("tracking_code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const decision = String(formData.get("decision") ?? "");
  if (code.length < 6 || !["accept", "reject"].includes(decision)) {
    return { ...previous, error: "İşlem tamamlanamadı, lütfen tekrar deneyin.", success: null };
  }
  // Teklifi REDDETME yetkisi de bu kodla geliyor; sınır kapısı burada da şart.
  const access = await openTrackingAccess(code);
  if (!access.ok) return { ...previous, error: trackingAccessMessage(access.reason), success: null };
  const { supabase } = access;

  const before = await fetchDocuments(supabase, code);
  const requestHeaders = await headers();
  const ip = firstForwardedIp(requestHeaders.get("x-forwarded-for")) || requestHeaders.get("x-real-ip") || requestHeaders.get("cf-connecting-ip") || null;
  const userAgent = requestHeaders.get("user-agent")?.slice(0, 1000) || null;

  const { data, error } = await supabase.rpc("arvo_tracking_confirm_proposal", {
    p_tracking_code: code,
    p_decision: decision,
    p_ip: ip,
    p_user_agent: userAgent,
  });
  if (error) {
    console.error("[takip] teklif kararı kaydedilemedi", { code: error.code, message: error.message });
    return { ...previous, error: "Kararınız kaydedilemedi, lütfen tekrar deneyin.", success: null };
  }
  const result = (Array.isArray(data) ? data[0] : data) as { result_status?: string; contract_status?: string | null } | null;
  const outcome = result?.result_status ?? "";

  // Ret sonrası sözleşme iptal olduğu için takip sorgusu artık onu bulmaz;
  // ekrandaki rozetler önceki durumdan güncellenir.
  let documents = await fetchDocuments(supabase, code);
  if (!documents && before) {
    documents = {
      proposal: before.proposal ? { ...before.proposal, status: outcome === "rejected" ? "rejected" : before.proposal.status, customerDecided: true, canAccept: false, canReject: false } : null,
      contract: before.contract ? { ...before.contract, status: result?.contract_status ?? before.contract.status } : null,
    };
  }

  if (outcome === "accepted") {
    return {
      error: null,
      documents,
      success: documents?.contract && !documents.contract.signed
        ? "Teklifi kabul ettiniz. Sıradaki adım: sözleşmenizi inceleyip imzalamak."
        : "Teklif onayınız kaydedildi. Teşekkür ederiz.",
    };
  }
  if (outcome === "rejected") {
    return { error: null, documents, success: "Teklifi reddettiniz; ekibimiz bilgilendirildi. Sorunuz varsa mesaj alanından yazabilirsiniz." };
  }
  if (outcome === "contract_signed") return { error: "Sözleşmeniz imzalandığı için teklif reddedilemez.", success: null, documents };
  return { error: "Bu teklif artık karara açık değil.", success: null, documents };
}

async function listMessages(supabase: SupabaseClient, code: string) {
  const { data, error } = await supabase.rpc("list_customer_file_messages", {
    p_tracking_code: code,
  });
  if (error) throw error;
  return (data ?? []) as CustomerFileMessage[];
}

export async function refreshCustomerFileMessages(code: string): Promise<CustomerFileMessage[]> {
  const normalizedCode = String(code ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (normalizedCode.length < 6) return [];
  const access = await openTrackingAccess(normalizedCode);
  if (!access.ok) return [];
  try {
    return await listMessages(access.supabase, normalizedCode);
  } catch (error) {
    /* Arka plan tazelemesi: müşteriye hata gösterilmiyor, önceki liste
       ekranda kalıyor. Ama sessiz de kalmıyor — sürekli başarısız olan
       bir tazeleme aksi hâlde hiçbir yerde görünmez. */
    console.error("[takip] mesajlar tazelenemedi", error);
    return [];
  }
}

async function sorulariOku(supabase: SupabaseClient, code: string): Promise<MusteriSorusu[] | null> {
  const { data, error } = await supabase.rpc("arvo_tracking_sorular", { p_tracking_code: code });
  if (error) {
    console.error("[takip] müşteri soruları okunamadı", { code: error.code, message: error.message });
    return null;
  }
  return sorulariCoz(data ?? []);
}

/**
 * Takip kodunun işi ve o işin ArvoLab ara sürümü. İş kimliği istemciden
 * alınmaz, koddan türetilir (arvo_tracking_is). İş yoksa, ArvoLab
 * yapılandırılmamışsa ya da paylaşım yoksa null; okuma hatası günlüğe yazılır ve sekme gösterilmez
 * (dosyanın geri kalanı açılmaya devam eder).
 */
async function takipIsi(supabase: SupabaseClient, code: string): Promise<{ workflowId: string; organizationId: string } | null> {
  const { data, error } = await supabase.rpc("arvo_tracking_is", { p_tracking_code: code });
  if (error) {
    console.error("[takip] işe çözülemedi", { code: error.code, message: error.message });
    return null;
  }
  const satir = (Array.isArray(data) ? data[0] : data) as { workflow_id: string; organization_id: string } | undefined;
  return satir?.workflow_id ? { workflowId: satir.workflow_id, organizationId: satir.organization_id } : null;
}

async function araSurumuOku(supabase: SupabaseClient, code: string): Promise<TakipAraSurumu | null> {
  /* ArvoLab yapılandırılmamışsa araSurumMusteri "kapalı" döner; ayrıca env'e bakılmıyor (önizlemede istemci başka yoldan kurulur). */
  const is = await takipIsi(supabase, code);
  if (!is) return null;
  const sonuc = await araSurumMusteri(is.organizationId, is.workflowId);
  if (!sonuc.ok || !sonuc.veri?.paylasim) return null;
  const p = sonuc.veri.paylasim;
  return {
    paylasimId: p.id,
    paylasildi: p.created_at,
    kelime: p.kelime,
    content: p.content,
    yorumlar: sonuc.veri.yorumlar.map(({ id, alinti, metin, yazan, created_at }) => ({ id, alinti, metin, yazan, created_at })),
  };
}

/**
 * Kapıdan geçmiş bir kodla dosyanın bütün parçalarını okur. /takip ve
 * kurum portalı (/durum/<kurum>, /is-durumu) aynı okumayı kullanır;
 * eskiden kurum portalı yalnızca durum ve ödeme özetini okuyordu.
 */
async function takipSonucuOku(supabase: SupabaseClient, code: string): Promise<TakipState> {
  const { data, error } = await supabase.rpc("lookup_contract_by_tracking_code_global", {
    p_tracking_code: code,
  });

  if (error) {
    return { error: "Sorgulama yapılamadı, lütfen tekrar deneyin.", result: null };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return { error: "Girdiğiniz takip koduyla eşleşen bir sözleşme bulunamadı.", result: null };
  }

  // Müşteri, onayladığı teklife ve sözleşmeye buradan da ulaşabilmeli.
  // Okunamazsa "Belgeleriniz" bölümü sessizce kaybolmasın; komşu çağrılar
  // (iş planı, belgeler) hatayı zaten günlüğe yazıyor.
  const { data: linkRows, error: linkError } = await supabase.rpc("arvo_tracking_document_links", {
    p_tracking_code: code,
  });
  if (linkError) console.error("[takip] belge bağlantıları okunamadı", { code: linkError.code, message: linkError.message });
  const documentLinks = (Array.isArray(linkRows) ? linkRows[0] : linkRows) ?? null;

  /*
    İşin kendi aşamaları — kurum açtıysa (organizations.tracking_show_phases).
    Okunamazsa sayfa genel beş aşamayla çalışmaya devam ediyor.
  */
  const { data: asamaData, error: asamaError } = await supabase.rpc("arvo_tracking_asamalar", {
    p_tracking_code: code,
  });
  if (asamaError) console.error("[takip] aşamalar okunamadı", { code: asamaError.code, message: asamaError.message });
  const asamalar = (asamaError ? null : (asamaData ?? null)) as TakipAsamalari | null;

  // İş planı ve ödeme takvimi; okunamazsa bölüm gösterilmez.
  const { data: planData, error: planError } = await supabase.rpc("arvo_tracking_work_plan", {
    p_tracking_code: code,
  });
  if (planError) console.error("[takip] iş planı okunamadı", { code: planError.code, message: planError.message });
  const workPlan = planError ? null : readWorkPlan(planData);
  const [documents, sorular, araSurum] = await Promise.all([fetchDocuments(supabase, code), sorulariOku(supabase, code), araSurumuOku(supabase, code)]);

  let messages: CustomerFileMessage[] = [];
  try {
    messages = await listMessages(supabase, code);
  } catch {
    messages = [];
  }

  /* 07.12.2026: "Dosyalarınız" (evrak teslimi) kalktı; eskiden burada
     müşteri portalı dosyaları da okunup sonuca ekleniyordu. */
  return { error: null, result: { ...row, tracking_code: code, messages, documentLinks, workPlan, documents, asamalar, sorular, araSurum } };
}

export async function lookupTracking(
  _previousState: TakipState,
  formData: FormData,
): Promise<TakipState> {
  const code = String(formData.get("tracking_code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length < 6) {
    return { error: "Lütfen size gönderilen takip kodunu eksiksiz girin.", result: null };
  }

  // Sorgu ekranından giriş: portal ziyaretinde "son giriş" olarak yazılır.
  const access = await openTrackingAccess(code, "giris");
  if (!access.ok) return { error: trackingAccessMessage(access.reason), result: null };
  return takipSonucuOku(access.supabase, code);
}

/**
 * KURUM PORTALI GİRİŞİ (13.12.2026): /durum/<kurum> ve kurumun kendi alan
 * adındaki /is-durumu. Kod KURUMA göre doğrulanır (başka kurumun kodu bu
 * markalı sayfada açılmaz), sonra /takip ile aynı dosya okuması yapılır.
 * Eskiden bu sayfa yalnızca durum, ilerleme ve ödeme özetini gösteriyordu;
 * belgeler, iş planı ve mesajlar yalnızca /takip'teydi.
 */
export async function portalDosyasiniAc(orgSlug: string, _previousState: TakipState, formData: FormData): Promise<TakipState> {
  const code = String(formData.get("tracking_code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 6) return { error: "Lütfen size gönderilen 6 haneli takip kodunu girin.", result: null };
  const access = await openTrackingAccess(code, "giris");
  if (!access.ok) return { error: trackingAccessMessage(access.reason), result: null };
  const { supabase } = access;
  const { data, error } = await supabase.rpc("lookup_contract_by_tracking_code", { p_org_slug: orgSlug, p_tracking_code: code });
  if (error) {
    console.error("[portal] kurum doğrulaması yapılamadı", { code: error.code, message: error.message });
    return { error: "Sorgulama yapılamadı, lütfen tekrar deneyin.", result: null };
  }
  if (!Array.isArray(data) || !data.length) return { error: "Bu takip koduyla eşleşen bir dosya bulunamadı. Kodu kontrol edip tekrar deneyin.", result: null };
  return takipSonucuOku(supabase, code);
}

/**
 * Müşterinin soruya cevabı. Kapıdan geçer (sınır sayacı), denetim iki
 * kez: burada Türkçe ve önceden, veritabanında (arvo_tracking_soru_yanitla)
 * kesin. Başarıda güncel soru listesi döner.
 */
export async function soruYanitla(_previous: SoruYanitState, formData: FormData): Promise<SoruYanitState> {
  const code = String(formData.get("tracking_code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const soruId = String(formData.get("soru_id") ?? "");
  const belliDegil = formData.get("belli_degil") === "1";
  const cevap = String(formData.get("cevap") ?? "").trim();
  if (code.length < 6 || !/^[0-9a-f-]{36}$/i.test(soruId)) return { error: "İşlem tamamlanamadı, lütfen sayfayı yenileyin.", success: null, sorular: null };
  const access = await openTrackingAccess(code);
  if (!access.ok) return { error: trackingAccessMessage(access.reason), success: null, sorular: null };
  const { supabase } = access;
  if (!belliDegil) {
    const mevcut = await sorulariOku(supabase, code);
    const soru = mevcut?.find((s) => s.id === soruId);
    if (!soru) return { error: "Soru bulunamadı; sayfayı yenileyin.", success: null, sorular: mevcut };
    const sorun = cevapSorunu(soru, cevap);
    if (sorun) return { error: sorun, success: null, sorular: null };
  }
  const { error } = await supabase.rpc("arvo_tracking_soru_yanitla", { p_tracking_code: code, p_soru: soruId, p_cevap: belliDegil ? null : cevap, p_belli_degil: belliDegil });
  if (error) {
    console.error("[takip] soru cevabı kaydedilemedi", { code: error.code, message: error.message });
    const bilinen = ["zaten yanıtlandı", "Geçerli bir tarih", "Seçeneklerden", "Cevap boş", "en çok 500"].some((m) => error.message.includes(m));
    return { error: bilinen ? error.message : "Cevabınız kaydedilemedi, lütfen tekrar deneyin.", success: null, sorular: await sorulariOku(supabase, code) };
  }
  return {
    error: null,
    success: belliDegil ? "“Henüz belli değil” olarak kaydedildi; netleşince buradan cevaplayabilirsiniz." : "Cevabınız ekibimize iletildi.",
    sorular: await sorulariOku(supabase, code),
  };
}

/**
 * Müşterinin ara sürümde SEÇTİĞİ metne yorumu (14.12.2026). Kapıdan geçer
 * (hız sınırı); iş koddan türetilir; alıntı burada önden, ArvoLab'da kesin
 * denetlenir (paylaşılan sürümde geçmeli). Arada uzman yeniden paylaştıysa
 * yorum yazılmaz ve güncel sürüm döner: müşteri eski metne yorum yazdığını
 * sanmasın. Başarıda işin operasyon sorumlusuna panel bildirimi gider.
 */
export async function araSurumYorumla(_previous: AraSurumYorumState, formData: FormData): Promise<AraSurumYorumState> {
  const code = String(formData.get("tracking_code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const paylasimId = String(formData.get("paylasim_id") ?? "");
  const alinti = alintiyiTemizle(String(formData.get("alinti") ?? ""));
  const metin = String(formData.get("metin") ?? "").trim();
  const yazan = String(formData.get("yazan") ?? "").trim().slice(0, 120) || null;
  if (code.length < 6 || !/^[0-9a-f-]{36}$/i.test(paylasimId)) return { error: "İşlem tamamlanamadı, lütfen sayfayı yenileyin.", success: null, araSurum: undefined };
  if (!metin || metin.length > YORUM_EN_COK) return { error: `Yorumunuzu 1–${YORUM_EN_COK} karakter arasında yazın.`, success: null, araSurum: undefined };
  const access = await openTrackingAccess(code);
  if (!access.ok) return { error: trackingAccessMessage(access.reason), success: null, araSurum: undefined };
  const { supabase } = access;
  const mevcut = await araSurumuOku(supabase, code);
  if (!mevcut) return { error: "Paylaşılan sürüm artık yok; sayfayı yenileyin.", success: null, araSurum: null };
  if (mevcut.paylasimId !== paylasimId) return { error: "Ekibiniz metnin daha yeni bir sürümünü paylaştı; yorumunuzu güncel metin üzerinden yazın.", success: null, araSurum: mevcut };
  const sorun = alintiSorunu(mevcut.content, alinti);
  if (sorun) return { error: sorun, success: null, araSurum: undefined };
  const is = await takipIsi(supabase, code);
  if (!is) return { error: "Yorumunuz kaydedilemedi, lütfen tekrar deneyin.", success: null, araSurum: undefined };
  const sonuc = await arvolabYorumYaz(is.organizationId, is.workflowId, paylasimId, alinti, metin, yazan);
  if (!sonuc.ok) return { error: sonuc.hata, success: null, araSurum: await araSurumuOku(supabase, code) };
  const { error: bildirimHatasi } = await supabase.rpc("arvo_tracking_ara_surum_yorumu_bildir", { p_tracking_code: code, p_alinti: alinti });
  // Yorum ArvoLab'da kayıtlı ve iş sayfasında görünüyor; bildirim düşemezse müşteriye hata gösterilmez ama sessiz de kalmaz.
  if (bildirimHatasi) console.error("[takip] ara sürüm yorumu bildirilemedi", { code: bildirimHatasi.code, message: bildirimHatasi.message });
  return { error: null, success: "Yorumunuz ekibinize iletildi.", araSurum: await araSurumuOku(supabase, code) };
}

export async function sendCustomerFileMessage(
  _previousState: CustomerMessageState,
  formData: FormData,
): Promise<CustomerMessageState> {
  const code = String(formData.get("tracking_code") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = String(formData.get("body") ?? "").trim();
  if (code.length < 6 || body.length < 2 || body.length > 2000) {
    return { error: "Mesajınızı 2–2000 karakter arasında yazın.", success: null, messages: null };
  }
  const access = await openTrackingAccess(code);
  if (!access.ok) return { error: trackingAccessMessage(access.reason), success: null, messages: null };
  const { supabase } = access;

  const { error } = await supabase.rpc("send_customer_file_message", {
    p_tracking_code: code,
    p_body: body,
  });
  if (error) {
    return { error: error.message.includes("kısa bir süre") ? "Yeni bir mesaj göndermeden önce kısa bir süre bekleyin." : "Mesaj gönderilemedi, lütfen tekrar deneyin.", success: null, messages: null };
  }
  try {
    const messages = await listMessages(supabase, code);
    return { error: null, success: "Mesajınız operasyon ekibine iletildi.", messages };
  } catch {
    return { error: null, success: "Mesajınız operasyon ekibine iletildi.", messages: null };
  }
}
