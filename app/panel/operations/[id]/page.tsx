import { TarihSecici } from "@/app/panel/components/tarih-secici";
import Link from "next/link";
import { kimlikMi } from "@/lib/kimlik";
import { Suspense, type CSSProperties } from "react";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { reportActionFailure } from "@/lib/action-diagnostics";
import { InternalComments } from "../../crm/internal-comments";
import { RecordHistory } from "../../crm/record-history";
import { tarihleriDagit } from "@/lib/tarih-dagitimi";
import { setWorkflowAssistants, archiveWorkflow, changeWorkType, assignWorkflow, deleteWorkflow, distributeStepDates, setWaitingParty, setWorkflowDueDate, setWorkflowStatus, unarchiveWorkflow } from "../actions";
import { asamalaraBol, gorevRozeti, ozetPenceresi, type StepStatus } from "@/lib/is-adimlari";
// Öncelik adları ve tonları ops-shared'da: burada ikinci bir kopyası vardı.
import { dueBadge, priorityNames, priorityTones, todayIstanbul } from "../ops-shared";
import { DurumSecici } from "../../components/durum-secici";
import { PanelDrawer } from "../../components/panel-drawer";
import { PanelModal } from "../../components/panel-modal";
import { MusteriKunyesi } from "./musteri-kunyesi";
import type { Kunye } from "@/lib/musteri-kunyesi";
import { BEKLEYEN_TARAFLAR, BEKLEYEN_TARAF_ADLARI, BEKLEYEN_TARAF_TONLARI, beklemeOzeti, bekleyenTarafMi } from "@/lib/bekleyen-taraf";
import { ConfirmDeleteButton } from "../../accounts/confirm-delete-button";
import { KopyalaDugmesi } from "../../accounts/kopyala-dugmesi";
import { formatPersonName } from "@/lib/format-name";
import { kisiAdlari } from "@/lib/kisi-adlari";
import { resolvePublicHost } from "@/lib/public-host";
import { formatPhone } from "@/lib/format-phone";
import { formatSubject, initials } from "@/lib/table-format";
import { statusTone } from "@/lib/status-tone";
import { contractStatusLabel, proposalStatusLabel } from "../../crm/status-labels";
import { requestStageNames } from "../../crm/request-status";
import { MarkCustomerMessagesRead } from "./mark-messages-read";
import { KanalDugmesi } from "../../crm/kayit-detay/kanal-dugmesi";
import { ozetZamani } from "../../crm/kayit-detay/akis-kanallari";
import { MusteriSohbeti } from "./musteri-sohbet";
import { PostaAkisi, WhatsappAkisi, musteriPostalari, musteriWhatsapp } from "../../crm/musteri-yazismalari";
import { getWhatsappStatus } from "@/lib/whatsapp-status";
import { AnindaForm, AnindaYedek } from "./aninda";
import { PortalFilesCard, type StaffPortalFile, type StaffPortalPayment } from "./portal-files";
import { SahaDosyalari, type EkipDosyasi } from "./saha-dosyalari";
import { TEAM_BUCKET } from "../team-files-shared";
import type { PortalAccessRule } from "../portal-files-shared";
import "../operations.css";
import "../../crm/request-page.css";
import "./detail.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../components/kayit-formu.css";
import { PortalZiyareti } from "../../crm/portal-ziyareti";
import { GorevListesi, GorevleriGoster, type GorevSatiri } from "./gorev-listesi";
import { SimgeBalon, SimgeBelge, SimgeGenislet, SimgeGorevler, SimgeGoz, SimgeKalem, SimgeKatman, SimgeKilit, SimgeTakvim } from "../../components/konsol-simgeler";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "../../components/ui/os5-bilesenler.css";
import { modulGerek } from "@/lib/modul-kapisi";

type Step = { id: string; title: string; is_completed: boolean; sort_order: number; completed_at: string | null; completed_by: string | null; due_date: string | null; status: StepStatus; assigned_employee_id: string | null; phase_title: string | null };
type Workflow = { id: string; step_template_set: string | null; waiting_party: string; waiting_note: string | null; waiting_since: string | null; revision_days: number | null; delivered_at: string | null; revision_until: string | null; title: string; assigned_employee_id: string | null; customer_name: string | null; description: string | null; status: string; priority: string; start_date: string | null; due_date: string | null; created_at: string; updated_at: string; archived_at: string | null; archived_by: string | null; operation_steps: Step[] };
type Contract = { id: string; contract_no: string; proposal_id: string | null; opportunity_id: string; status: string; tracking_code: string | null; share_token: string | null };
type Opportunity = { customer_name: string; contact_email: string | null; contact_phone: string | null; title: string | null; stage: string | null; kunye: Kunye | null; assigned_employee_id: string | null };
type Proposal = { id: string; proposal_no: string; status: string };
type Comment = { id: string; body: string; created_at: string; created_by: string; context_type: "request" | "proposal" | "contract" | "operation" };
type CustomerMessage = { id: string; sender_type: "customer" | "staff"; sender_user_id: string | null; sender_name: string; body: string; created_at: string; read_at: string | null; edited_at: string | null; deleted_at: string | null };

/*
  Sohbetin ⋯ menüsü ilk çizimde sunucunun saatiyle hesaplanıyor (sunucu ve
  tarayıcı aynı menüleri bassın). Bileşen gövdesinde Date.now() okunamıyor
  (react-hooks/purity); istek başına bir kez burada okunuyor.
*/
function sunucuAni() {
  return Date.now();
}
type Activity = { id: string; title: string; detail: string; at: string; kind: "created" | "step" | "comment" };

const TZ = "Europe/Istanbul";
const statusOptions = [
  ["planned", "Planlandı"],
  ["in_progress", "Devam ediyor"],
  ["blocked", "Beklemede"],
  ["completed", "Tamamlandı"],
  ["cancelled", "İptal"],
] as const;
const moneyFormat = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", maximumFractionDigits: 0 });

const formatDate = (value?: string | null, withTime = false) =>
  value
    ? new Intl.DateTimeFormat("tr-TR", withTime ? { timeZone: TZ, dateStyle: "medium", timeStyle: "short" } : { timeZone: TZ, dateStyle: "long" }).format(
        new Date(value.includes("T") ? value : `${value}T12:00:00`),
      )
    : "—";

const CheckIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);

export default async function OperationDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sekme?: string; pencere?: string }>;
}) {
  const { id } = await params;
  /* Bozuk/kırpılmış kimlik "kayıt yok"tur (lib/kimlik). Bu sayfa eskiden
     HER okuma hatasını notFound'a çeviriyordu, yani bozuk kimlik
     tesadüfen doğru davranıyordu; hata yutmayı kaldırırken (231ac64)
     biçim denetimi onun yerine konmamıştı ve sayfa çökmeye başladı. */
  if (!kimlikMi(id)) notFound();
  const { sekme: istenenSekme, pencere: istenenPencere } = await searchParams;
  const { supabase, membership, modules, userId, izin } = await getPanelContext();
  modulGerek(modules, "operations");
  const organizationId = membership.organization_id;
  /*
    SIRALI ADIMLAR AZALTILDI (13.10.2026, hızlandırma). Sayfa veritabanına
    yedi SIRALI adımda gidiyordu; her adım canlıda ~0,2 sn. Birbirine bağlı
    olmayan okumalar aynı adımda: çalışma türleri işle birlikte; dosya
    önizleme adresleri, yükleyen adları ve WhatsApp/posta yazışmaları
    birlikte (aşağıda).
  */
  /*
    İLK TURDA İŞİN KİMLİĞİNE BAĞLI HER ŞEY (22.10.2026, hız çalışması).
    Sözleşme, müşteri mesajları, ek sorumlular, portal dosyaları, ödeme
    durumu, indirmeler ve ekip dosyaları yalnızca işin kimliğine bakıyor;
    kimlik de adreste. Eskiden iş kaydı okunup bitince ikinci, o bitince
    üçüncü turda soruluyorlardı (canlıda tur başına ~170 ms). Sorumlu
    personel işin kendi sorgusuna gömülü. İş görünmüyorsa (RLS) bunlar boş
    döner ve aşağıda 404 çizilir — sızan bir şey yok.
  */
  const [
    { data: workflowData, error: workflowError }, { data: turSatirlari }, { data: turGorevleri },
    { data: contractData, error: contractError }, { data: customerMessagesData, error: customerMessagesError },
    { data: me }, { data: employeeData }, { data: ekSorumluData, error: ekSorumluError },
    portalFilesResult, portalPaymentResult, portalDownloadsResult, ekipDosyaSonucu,
  ] = await Promise.all([
    supabase
    .from("operation_workflows")
    .select("id,title,assigned_employee_id,customer_name,description,status,priority,start_date,due_date,created_at,updated_at,archived_at,archived_by,step_template_set,waiting_party,waiting_note,waiting_since,revision_days,delivered_at,revision_until,operation_steps(id,title,is_completed,sort_order,completed_at,completed_by,due_date,status,assigned_employee_id,phase_title),sorumlu:hr_employees!operation_workflows_assigned_employee_id_fkey(id,full_name,job_title)")
    .eq("id", id)
    .eq("organization_id", organizationId)
    /* maybeSingle (02.11.2026): single() satır yokken (silinmiş ya da
       görünmeyen iş) HATA döndürüyordu, sayfa aşağıdaki notFound()'a hiç
       ulaşmadan "İş akışı okunamadı: Cannot coerce the result to a single
       JSON object" ile çöküyordu — canlıda 16.10–01.11 arasında üç kez. */
    .maybeSingle(),
    supabase.from("organization_step_template_sets").select("code,name,sort_order").eq("organization_id", organizationId).eq("is_active", true).order("sort_order"),
    supabase.from("organization_step_templates").select("set_code").eq("organization_id", organizationId).eq("is_active", true),
    supabase.from("ops_contracts").select("id,contract_no,proposal_id,opportunity_id,status,tracking_code,share_token").eq("workflow_id", id).eq("organization_id", organizationId).maybeSingle(),
    supabase.from("customer_file_messages").select("id,sender_type,sender_user_id,sender_name,body,created_at,read_at,edited_at,deleted_at").eq("workflow_id", id).eq("organization_id", organizationId).order("created_at", { ascending: true }),
    supabase.from("hr_employees").select("id").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle(),
    /*
      Personel listesi artık YÖNETİCİ OLMAYANA da okunuyor: adımın
      sorumlusunu göstermek için ada ihtiyaç var ve eskiden liste yalnızca
      atama yetkisi olana geliyordu. Atama kutusu yine yalnızca yöneticiye
      çiziliyor (canAssign).
    */
    supabase.from("hr_employees").select("id,full_name").eq("organization_id", organizationId).eq("employment_status", "active").order("full_name"),
    /* Ek sorumlular (20261022081123): işi asıl sorumluyla birlikte takip edenler. */
    supabase.from("operation_workflow_assignees").select("employee_id").eq("workflow_id", id),
    supabase.from("operation_customer_files").select("id,file_name,mime_type,size_bytes,note,access_rule,created_at,uploaded_by").eq("workflow_id", id).eq("organization_id", organizationId).is("deleted_at", null).order("created_at", { ascending: false }),
    supabase.rpc("portal_workflow_payment_status", { p_workflow_id: id }),
    supabase.from("operation_customer_file_downloads").select("file_id").eq("workflow_id", id).eq("outcome", "granted").limit(5000),
    // Ekip içi dosyalar (20261013065421): sahadan fotoğraf/belge, müşteri görmez.
    supabase.from("operation_team_files").select("id,file_name,mime_type,size_bytes,note,created_at,uploaded_by,storage_path").eq("workflow_id", id).eq("organization_id", organizationId).is("deleted_at", null).order("created_at", { ascending: false }),
  ]);
  /* Hata 404'e çevriliyordu: okuma düşünce ekran "kayıt bulunamadı"
     diyor, kullanıcı da kaydın silindiğini sanıyordu. Hatanın
     okunamaması "kayıt yok" demek değil. */
  if (workflowError) throw new Error("İş akışı okunamadı: " + workflowError.message);
  if (!workflowData) notFound();
  const workflow = workflowData as Workflow;
  const steps = [...(workflow.operation_steps ?? [])].sort((a, b) => a.sort_order - b.sort_order);
  /* Sıradaki görev: listede tamamlanmamış ilk görev (sıra çalışma türünün sırası). */
  const siradakiGorev = steps.find((step) => !step.is_completed) ?? null;
  const completedCount = steps.filter((step) => step.is_completed).length;
  const progress = steps.length ? Math.round((completedCount / steps.length) * 100) : 0;
  /*
    ÇALIŞMA TÜRÜ VE DEĞİŞTİRME (20261013110047): iş yanlış türle açıldıysa
    işi görebilen herkes "Türü değiştir"le düzeltir. Türlerin görev sayısı
    pencerede yazıyor (boş türe çevirmek reddediliyor). Kurum başına en çok
    12 tür × 40 görev: tümü okunuyor (sınırsız okuma bilerek, küçük).
  */
  const turGorevSayisi = new Map<string, number>();
  for (const satir of (turGorevleri ?? []) as { set_code: string }[]) turGorevSayisi.set(satir.set_code, (turGorevSayisi.get(satir.set_code) ?? 0) + 1);
  const calismaTurleri = ((turSatirlari ?? []) as { code: string; name: string }[]).map((t) => ({ ...t, gorev: turGorevSayisi.get(t.code) ?? 0 }));
  const mevcutTur = calismaTurleri.find((t) => t.code === workflow.step_template_set) ?? null;
  /*
    "Tarihleri dağıt" ÖNİZLEMESİ. Aynı saf fonksiyon sunucu işleminde de
    çalışıyor, yani düğmenin üstünde yazan sayı ile yapılacak iş birebir
    aynı. Tahmini ayrı hesaplamak ikisinin ayrışmasına açık kapı olurdu.
  */
  const dagitim = tarihleriDagit(steps, { baslangic: workflow.start_date, termin: workflow.due_date });
  /*
    AŞAMA BAŞLIKLARI. Müşterinin (AkademikMerkez) operasyon tablosu iki
    seviyeli: aşama ve altındaki görevler. Liste yine DÜZ basılıyor, başlık
    grubun ilk görevinin üstüne giriyor — görevlerin tek bir sırası var ve
    her biri kendi satırında duruyor; iç içe kutular tarih, sorumlu ve durum
    denetimlerini dar ekranda iyice sıkıştırırdı.
  */

  const bekleyenTaraf = bekleyenTarafMi(workflow.waiting_party) ? workflow.waiting_party : "us";

  const grupBaslari = new Map<string, { no: number | null; baslik: string; biten: number; toplam: number }>();
  for (const grup of asamalaraBol(steps)) {
    if (!grup.baslik) continue;
    grupBaslari.set(grup.adimlar[0].id, {
      no: grup.no,
      baslik: grup.baslik,
      biten: grup.adimlar.filter((adim) => adim.is_completed).length,
      toplam: grup.adimlar.length,
    });
  }
  const canAssign = izin("operations.gorev.ata");
  const crmVar = modules.some((module) => module.code === "crm");
  const canDelete = izin("operations.is.sil");

  const isArchived = workflow.status === "archived";
  /* Okunamazsa "ek sorumlu yok" demek yanlış olur: ikinci operasyoncu
     yetkisini görmez, yönetici de listeyi boş sanıp yeniden atar. */
  if (ekSorumluError) throw new Error("Ek sorumlular okunamadı: " + ekSorumluError.message);
  const ekSorumluIdleri = ((ekSorumluData ?? []) as { employee_id: string }[]).map((satir) => satir.employee_id);
  if (customerMessagesError) throw new Error("Müşteri mesajları okunamadı: " + customerMessagesError.message);
  const customerMessages = (customerMessagesData ?? []) as CustomerMessage[];
  const unreadCustomerMessages = customerMessages.filter((message) => message.sender_type === "customer" && !message.read_at).length;

  /*
    DERİN BAĞLANTI. Sekmeler kalktı; yerlerine ortada açılan pencereler
    geldi. Adres yine hangi pencerenin açılacağını söyleyebiliyor:
    genel bakıştaki "müşteri mesajı var" satırı buraya bağlanıyor.
    Eski ?sekme=musteri bağlantıları çalışmaya devam ediyor.
  */
  const acilacakPencere =
    istenenPencere === "evrak" || istenenPencere === "mesajlar" || istenenPencere === "kayitlar"
      ? istenenPencere
      : istenenSekme === "musteri"
        ? "mesajlar"
        : istenenSekme === "kayitlar"
          ? "kayitlar"
          : null;
  /*
    Bu okumanın hatası YUTULUYORDU: ops_contracts okunamazsa contract null
    kalıyor, sayfa sessizce sözleşmesiz çiziliyor (kurum içi yorumlar ve
    müşteri künyesi hiç görünmüyor) ve sunucuda tek satır iz kalmıyordu.
    Sayfayı kırmıyoruz — eksik sözleşme meşru bir durum — ama hata varsa
    artık günlüğe düşüyor.
  */
  if (contractError)
    reportActionFailure("operasyonIsDetayi.sozlesmeOkumasi", contractError, {
      organizationId,
      role: membership.role,
      workflowId: workflow.id,
      kaynak: "ops_contracts",
    });
  const contract = contractData as Contract | null;
  const employees = (employeeData ?? []) as { id: string; full_name: string }[];
  const employeeNames = new Map(employees.map((employee) => [employee.id, employee.full_name]));
  // Saat bileşen gövdesinde okunmaz (react-hooks/purity); yardımcı ops-shared'da.
  const bugunIstanbul = todayIstanbul();
  const simdiMs = sunucuAni();
  /* Revizyon alanı 03.11.2026'da iş detayından kaldırıldı (kurum sahibinin isteği); kurum varsayılanı geçerli, veritabanı revizyon penceresini yine kendisi hesaplıyor. */
  /* PostgREST gömülü ilişkiyi nesne ya da tek elemanlı dizi döndürebiliyor. */
  const sorumluHam = (workflowData as { sorumlu?: unknown }).sorumlu as { id: string; full_name: string; job_title: string | null } | { id: string; full_name: string; job_title: string | null }[] | null | undefined;
  const assigneeRow = (Array.isArray(sorumluHam) ? sorumluHam[0] : sorumluHam) ?? null;
  // Termini yöneticiler, işin sorumlusu ve ek sorumluları girebilir (actions.ts isManagerOrAssignee ile aynı kural)
  const benimPersonelId = (me as { id?: string } | null)?.id ?? null;
  const canEditDue = canAssign || Boolean(benimPersonelId && (benimPersonelId === workflow.assigned_employee_id || ekSorumluIdleri.includes(benimPersonelId)));
  // Arşivleme de aynı kural (actions.ts isManagerOrAssignee)
  const canArchive = canEditDue;

  /* Yalnızca sözleşmeye bağlı okumalar ikinci turda. */
  const [opportunityResult, proposalResult, commentsResult] = await Promise.all([
    contract?.opportunity_id
      ? supabase.from("ops_opportunities").select("customer_name,contact_email,contact_phone,title,stage,kunye,assigned_employee_id").eq("id", contract.opportunity_id).eq("organization_id", organizationId).maybeSingle()
      : Promise.resolve({ data: null }),
    contract?.proposal_id
      ? supabase.from("ops_proposals").select("id,proposal_no,status").eq("id", contract.proposal_id).eq("organization_id", organizationId).maybeSingle()
      : Promise.resolve({ data: null }),
    contract?.opportunity_id
      ? supabase.from("crm_internal_comments").select("id,body,created_at,created_by,context_type").eq("organization_id", organizationId).eq("opportunity_id", contract.opportunity_id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if ("error" in commentsResult && commentsResult.error) throw new Error("Kurum içi yorumlar okunamadı: " + commentsResult.error.message);

  // Müşteri portalı dosyaları. Migration (20260912203000) henüz çalışmadıysa
  // sayfa kırılmaz; kart kurulum uyarısı gösterir.
  const isMissingSchema = (error: { code?: string; message?: string } | null) =>
    Boolean(error && (["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code ?? "") || /does not exist|schema cache/i.test(error.message ?? "")));
  const portalSetupMissing = isMissingSchema(portalFilesResult.error) || isMissingSchema(portalPaymentResult.error);
  if (!portalSetupMissing && portalFilesResult.error) throw new Error("Müşteri portalı dosyaları okunamadı: " + portalFilesResult.error.message);
  if (!portalSetupMissing && portalPaymentResult.error) throw new Error("Ödeme durumu okunamadı: " + portalPaymentResult.error.message);
  type PortalFileRow = { id: string; file_name: string; mime_type: string; size_bytes: number; note: string | null; access_rule: PortalAccessRule; created_at: string; uploaded_by: string | null };
  const portalFileRows = (portalSetupMissing ? [] : portalFilesResult.data ?? []) as PortalFileRow[];
  /* Ekip içi dosyalar: migration (20261013065421) uygulanmadıysa bölüm
     kurulum notu gösterir, sayfa kırılmaz. Önizleme için kısa ömürlü
     imzalı adres (1 saat; kova özel). */
  const ekipKurulumEksik = isMissingSchema(ekipDosyaSonucu.error);
  if (!ekipKurulumEksik && ekipDosyaSonucu.error) throw new Error("Ekip dosyaları okunamadı: " + ekipDosyaSonucu.error.message);
  type EkipDosyaSatiri = { id: string; file_name: string; mime_type: string; size_bytes: number; note: string | null; created_at: string; uploaded_by: string | null; storage_path: string };
  const ekipDosyaSatirlari = (ekipKurulumEksik ? [] : ekipDosyaSonucu.data ?? []) as EkipDosyaSatiri[];
  /*
    WhatsApp ve Postalar (2026-10): müşteri sayfası, talep ve sözleşme
    detayıyla aynı kural (crm/musteri-yazismalari.tsx). Yalnızca işin bir
    sözleşmesi varsa: müşterinin numarası ve adresi oradan geliyor.
    WhatsApp'ı CRM modülü olan görür (WhatsApp ekranının kuralı), posta
    yazışmalarını ortak kutuyu görebilen (posta.gor). Okuma burada
    BAŞLATILIYOR, aşağıda bekleniyor: önizleme adresleri ve adlarla aynı anda.
  */
  const yazismaFirsati = opportunityResult.data as Opportunity | null;
  const whatsappGorur = Boolean(contract?.opportunity_id) && crmVar;
  const postaGorur = Boolean(contract?.opportunity_id) && izin("posta.gor");
  const yazismaSozu = Promise.all([
    whatsappGorur ? musteriWhatsapp(organizationId, yazismaFirsati?.contact_phone) : Promise.resolve({ numara: null, mesajlar: [] }),
    /*
      WHATSAPP DÜĞMESİ YALNIZCA KURUM BAĞLIYSA (03.11.2026, kurum sahibinin
      isteği). Kendi numarası bağlı olmayan kurumda düğme hep boş bir
      pencere açıyordu. Kural teklif ve sözleşme detayındakiyle aynı:
      hesap bağlı ve kapatılmamış.
    */
    whatsappGorur ? getWhatsappStatus(organizationId).then((durum) => durum.connected && durum.status !== "disabled") : Promise.resolve(false),
    postaGorur && contract?.opportunity_id
      ? musteriPostalari(supabase, organizationId, { talepIdleri: [contract.opportunity_id], eposta: yazismaFirsati?.contact_email })
      : Promise.resolve([]),
  ]);
  /* Dosyayı yükleyen ve görevi tamamlayan kişilerin adları tek yerden
     (görevi kimin tiklediği satırın altında yazıyor, 13.10.2026).
     Kaynağın neden iki tablo olduğu lib/kisi-adlari.ts'te. */
  const uploaderIds = [
    ...[...portalFileRows, ...ekipDosyaSatirlari].map((file) => file.uploaded_by),
    ...steps.map((step) => (step.is_completed ? step.completed_by : null)),
    isArchived ? workflow.archived_by : null,
    /* Yorum yazarları: Kurum içi yorumlar kartının önizlemesinde ad yazıyor (07.12.2026). */
    ...((commentsResult.data ?? []) as Comment[]).slice(0, 3).map((yorum) => yorum.created_by),
  ];
  const [{ data: imzaliAdresler }, uploaderNames, takipSunucusu] = await Promise.all([
    ekipDosyaSatirlari.length
      ? supabase.storage.from(TEAM_BUCKET).createSignedUrls(ekipDosyaSatirlari.map((d) => d.storage_path), 3600)
      : Promise.resolve({ data: [] as { path: string | null; signedUrl: string }[] }),
    kisiAdlari(supabase, organizationId, uploaderIds),
    /* Takip ekranının adresi: kurum kendi alan adını doğrulattıysa onu
       kullanıyor (lib/public-host). Yalnızca kod varken soruluyor. */
    contract?.tracking_code ? resolvePublicHost(supabase, organizationId) : Promise.resolve(null),
  ]);
  const imzaliAdres = new Map((imzaliAdresler ?? []).filter((a) => a.path && a.signedUrl).map((a) => [a.path as string, a.signedUrl]));
  const takipAdresi = takipSunucusu ? `https://${takipSunucusu}/takip` : null;
  const archiverName = isArchived
    ? (workflow.archived_by ? uploaderNames.get(workflow.archived_by) ?? "Ekip üyesi" : "Otomatik (ödeme kapandı)")
    : null;
  const downloadCounts = new Map<string, number>();
  for (const row of (portalDownloadsResult.data ?? []) as { file_id: string | null }[]) {
    if (row.file_id) downloadCounts.set(row.file_id, (downloadCounts.get(row.file_id) ?? 0) + 1);
  }
  const portalFiles: StaffPortalFile[] = portalFileRows.map((file) => ({
    id: file.id,
    fileName: file.file_name,
    mimeType: file.mime_type,
    sizeBytes: Number(file.size_bytes),
    note: file.note,
    accessRule: file.access_rule,
    createdLabel: formatDate(file.created_at, true),
    uploaderName: (file.uploaded_by && uploaderNames.get(file.uploaded_by)) || "Ekip üyesi",
    downloads: downloadCounts.get(file.id) ?? 0,
  }));
  const ekipDosyalari: EkipDosyasi[] = ekipDosyaSatirlari.map((d) => ({
    id: d.id,
    fileName: d.file_name,
    mimeType: d.mime_type,
    sizeBytes: Number(d.size_bytes),
    note: d.note,
    createdLabel: formatDate(d.created_at, true),
    uploaderName: (d.uploaded_by && uploaderNames.get(d.uploaded_by)) || "Ekip üyesi",
    url: imzaliAdres.get(d.storage_path) ?? null,
  }));
  const paymentRow = (Array.isArray(portalPaymentResult.data) ? portalPaymentResult.data[0] : portalPaymentResult.data) as
    { has_contract: boolean; settled: boolean; total_amount: number | null; paid_amount: number | null; remaining_amount: number | null } | undefined;
  const portalPayment: StaffPortalPayment = {
    hasContract: Boolean(paymentRow?.has_contract ?? contract),
    settled: Boolean(paymentRow?.settled),
    // Tutarlar yalnızca yöneticilere döner (SQL de aynı kuralı uygular).
    remainingLabel: paymentRow?.remaining_amount != null ? moneyFormat.format(Number(paymentRow.remaining_amount) / 100) : null,
    paidPercent: paymentRow?.total_amount ? Math.min(100, Math.max(0, Math.round((Number(paymentRow.paid_amount ?? 0) / Number(paymentRow.total_amount)) * 100))) : null,
  };
  const portalDownloadsConfigured = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
  const opportunity = opportunityResult.data as Opportunity | null;
  const proposal = proposalResult.data as Proposal | null;
  const teklifDurumu = proposal ? (proposal.status === "archived" && contract ? "Kabul edildi" : proposalStatusLabel(proposal.status)) : "";
  const comments = (commentsResult.data ?? []) as Comment[];
  const customerName = formatPersonName(opportunity?.customer_name || workflow.customer_name) || "Kurum içi iş";
  /*
    Termin ops-shared/dueBadge'den. Burada dördüncü bir kopya duruyordu
    ("İş tamamlandı", "Teslim tarihi girilmemiş", uzak termin yeşil) ve
    pano, işler, genel bakış hep başka cümle kuruyordu. Tek kaynak.
  */
  const due = dueBadge(workflow.due_date, bugunIstanbul, workflow.status);
  const activities: Activity[] = [
    { id: `created-${workflow.id}`, title: "İş akışı oluşturuldu", detail: customerName, at: workflow.created_at, kind: "created" as const },
    ...steps.filter((step) => step.completed_at).map((step) => ({ id: `step-${step.id}`, title: "Görev tamamlandı", detail: step.completed_by ? `${step.title} · ${uploaderNames.get(step.completed_by) ?? "Ekip üyesi"}` : step.title, at: step.completed_at!, kind: "step" as const })),
    ...comments.map((comment) => ({ id: `comment-${comment.id}`, title: "Yorum eklendi", detail: comment.body.length > 90 ? `${comment.body.slice(0, 90)}…` : comment.body, at: comment.created_at, kind: "comment" as const })),
  ]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, 10);

  /*
    YAZIŞMALAR (03.11.2026). Kanal başına bir düğme (İletişim kartı),
    yazışma ortada açılan pencerede. Önce sütunun içinde sekmeliydi, sonra
    sağdan açılan bir çekmecedeydi; kurum sahibinin çiziminde pencere.
    Okunmamış mesaj pencereyi KENDİLİĞİNDEN açmıyor: rozet düğmede,
    okundu işareti pencere açılınca gidiyor. ?pencere=mesajlar pencereyi açar.
  */
  const [{ numara: whatsappNumarasi, mesajlar: whatsappMesajlari }, whatsappEntegre, postalar] = await yazismaSozu;
  /*
    BİLDİRİM ROZETLERİ. Mesajlar: müşterinin okunmamış mesajı. Postalar:
    okunmamış konuşma. Yorumlar okunma kaydı tutmuyor; rozet, görüntüleyenin
    SON YORUMUNDAN sonra başkalarının yazdığı yorum sayısı — "yanıtlamadığım
    yorum var mı" sorusunun cevabı. Hiç yazmadıysa başkalarının bütün yorumları.
    Pencere açılınca rozetler tarayıcıda "görüldü" sayılıp söner (kanal-dugmesi.tsx).
  */
  const sonYorumum = comments.filter((c) => c.created_by === userId).map((c) => c.created_at).sort().at(-1) ?? "";
  const baskalarininYorumlari = comments.filter((c) => c.created_by !== userId).map((c) => c.created_at);
  const okunmamisMesajZamanlari = customerMessages.filter((m) => m.sender_type === "customer" && !m.read_at).map((m) => m.created_at);
  const okunmamisPostaZamanlari = postalar.filter((posta) => posta.okunmamis).map((posta) => posta.son_mesaj_at ?? "").filter(Boolean);
  const musteriAdi = customerName === "Kurum içi iş" ? null : customerName;

  /*
    GÖREV SATIRLARI (07.12.2026, iş detayı çizimi). Kart ve çekmece aynı
    satırı çiziyor (gorev-listesi.tsx); tarih ve ad biçimi burada, sunucuda.
  */
  const kisaGun = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, day: "numeric", month: "short" });
  const siradakiIndeks = siradakiGorev ? steps.indexOf(siradakiGorev) : -1;
  const gorevSatirlari: GorevSatiri[] = steps.map((step, sira) => {
    const sorumluAdi = step.assigned_employee_id ? employeeNames.get(step.assigned_employee_id) ?? null : null;
    const rozet = gorevRozeti(step, bugunIstanbul);
    return {
      id: step.id,
      no: sira + 1,
      baslik: step.title,
      tamam: step.is_completed,
      tamamBilgi: step.is_completed
        ? `Tamamlandı · ${formatDate(step.completed_at, true)}${step.completed_by ? ` · ${uploaderNames.get(step.completed_by) ?? "Ekip üyesi"}` : ""}`
        : null,
      sorumluId: step.assigned_employee_id,
      sorumluAd: sorumluAdi ? formatPersonName(sorumluAdi) : null,
      sorumluBas: sorumluAdi ? initials(sorumluAdi) : null,
      termin: step.due_date,
      terminKisa: step.due_date ? kisaGun.format(new Date(`${step.due_date}T12:00:00`)) : null,
      terminUzun: step.due_date ? formatDate(step.due_date) : null,
      rozet: { etiket: rozet.etiket, ton: rozet.ton },
      siradaki: step.id === siradakiGorev?.id,
      asama: grupBaslari.get(step.id) ?? null,
    };
  });
  const ozetAraligi = ozetPenceresi(steps.length, siradakiIndeks);
  const ozetSatirlari = gorevSatirlari.slice(ozetAraligi.bas, ozetAraligi.son);
  const GOREV_CEKMECESI_OLAYI = "opd-gorevler-ac";
  /*
    MESAJ VE YORUM ÇEKMECELERİ (07.12.2026). Görev kartındaki gibi her
    kartın sağ üstünde kare genişletme simgesi kendi çekmecesini açıyor;
    kartın altındaki "Mesajları aç · n" / "Yorumları aç · n" düğmeleri
    aynı çekmeceyi açıyor (rozet orada kalıyor). Eskiden ikisi de ortada
    açılan bir pencereydi (KanalDugmesi → PanelModal). Geçmiş çekmecenin
    içinde kayıyor, yazma alanı altta sabit (detail.css .opd-cekmece-*).
  */
  const MESAJ_CEKMECESI_OLAYI = "opd-mesajlar-ac";
  const YORUM_CEKMECESI_OLAYI = "opd-yorumlar-ac";
  const isDurumu = statusOptions.find(([deger]) => deger === workflow.status)?.[1] ?? workflow.status;
  /* Önizleme: son üç mesaj ve son üç yorum, salt okunur. Okundu işareti
     yine yalnızca yazışma penceresi açılınca düşüyor (eski davranış). */
  const sonMesajlar = customerMessages.slice(-3);
  const sonYorumlar = comments.slice(0, 3).reverse();
  const yazarAdi = (kullanici: string) => (kullanici === userId ? "Siz" : formatPersonName(uploaderNames.get(kullanici) ?? "Ekip üyesi"));

  return (
    <main className="crm-page-stack talep opd opd-v3">
      <AnindaYedek />

      {/*
        BAŞLIK (07.12.2026, iş detayı çizimi). Başlığın altında işin durumu,
        ana termini ve varsa gecikmesi tek satırda; sağda ana terminin kendi
        işlemi ("Yeni termin tarihi belirle") ve ⋯. Eskiden termin metin
        olarak sağdaki işlem grubundaydı ve durum yalnızca alttaki kartta
        görünüyordu. Görevlerin terminleri burada değil, görev çekmecesinde.
      */}
      <header className="talep-bas opd-bas5">
        <div className="talep-bas-metin">
          {contract?.contract_no ? <small className="panel-kicker">{contract.contract_no} · İŞ</small> : null}
          <h1>{formatSubject(workflow.title)}</h1>
          <p className="opd-bas-meta" id="termin">
            <span className="status-pill" data-tone={statusTone(workflow.status)}>{isDurumu}</span>
            <span className="opd-bas-tarih">
              <SimgeTakvim boyut={14} />
              {workflow.due_date ? formatDate(workflow.due_date) : "Termin belirlenmedi"}
            </span>
            {workflow.due_date && !isArchived && workflow.status !== "completed" ? (
              <span className="status-pill" data-tone={due.tone}>{due.label}</span>
            ) : null}
          </p>
        </div>
        <div className="talep-bas-eylem">
          {canEditDue ? (
            <PanelModal
              triggerClassName={dugmeSinifi({ ek: "opd-bas-termin-dugme" })}
              triggerLabel={workflow.due_date ? "Yeni termin tarihi belirle" : "Termin belirle"}
              title="Termin tarihi"
              description="İşin müşteriye teslim edileceği gün."
              kicker={`İŞ · ${formatSubject(workflow.title)}`}
              boy="dar"
              basaridaKapan
            >
              <form className="opd-due-form" action={setWorkflowDueDate}>
                <input type="hidden" name="workflow_id" value={workflow.id} />
                <TarihSecici className="tsc-kucuk" key={workflow.due_date ?? "yok"} name="due_date" defaultValue={workflow.due_date ?? ""} min={workflow.start_date ?? undefined} required aria-label="Termin tarihi" />
                <button className="panel-primary" type="submit">Kaydet</button>
              </form>
            </PanelModal>
          ) : null}
          {canArchive && workflow.status === "completed" ? (
            <form action={archiveWorkflow}>
              <input type="hidden" name="workflow_id" value={workflow.id} />
              <button type="submit" className="panel-primary">Arşivle</button>
            </form>
          ) : null}
          <details className="os-menu talep-menu">
            <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
            <div className="os-menu-list" role="menu">
              {canAssign ? (
                <PanelDrawer triggerLabel="Sorumluları ata" kicker={`İŞ · ${formatSubject(workflow.title)}`} title="Operasyon sorumluları" description="İşi yürütecek asıl sorumluyu ve onunla birlikte takip edecek ek sorumluları seçin; eklenen herkes bilgilendirilir." triggerClassName="os-menu-item">
                  {/* Ortak form düzeni (components/kayit-formu.css), talep ve sözleşme çekmeceleriyle aynı. */}
                  <form className="panel-form kayit-formu" action={assignWorkflow}>
                    <input type="hidden" name="workflow_id" value={workflow.id} />
                    <label className="wide">Operasyon sorumlusu
                      <select name="assigned_employee_id" defaultValue={workflow.assigned_employee_id ?? ""}>
                        <option value="">Atanmamış</option>
                        {employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.full_name}</option>)}
                      </select>
                    </label>
                    <div className="wide panel-form-actions kayit-formu-eylem">
                      <p>İş bu kişinin listesine düşer.</p>
                      <button className="panel-primary">Atamayı kaydet</button>
                    </div>
                  </form>
                  {/*
                    EK SORUMLULAR (22.10.2026, AkademikMerkez'in talebi). Ek
                    sorumlu işi görür, takip eder ve sorumluya açık işlemleri
                    yapar; asıl sorumluyu değiştiremez. Prim ve "sorumluya
                    göre" sayılar asıl sorumluda kalıyor. Ayrı form: asıl
                    sorumluyu değiştirmeden ek eklemek tek tıkla olsun.
                  */}
                  <form className="panel-form kayit-formu ek-sorumlu-formu" action={setWorkflowAssistants}>
                    <input type="hidden" name="workflow_id" value={workflow.id} />
                    <fieldset className="wide ek-sorumlu-secimi">
                      <legend>Ek sorumlular <small>işi birlikte takip edenler</small></legend>
                      {employees.filter((employee) => employee.id !== workflow.assigned_employee_id).map((employee) => (
                        <label key={employee.id}>
                          <input type="checkbox" name="ek_sorumlu" value={employee.id} defaultChecked={ekSorumluIdleri.includes(employee.id)} />
                          <span>{formatPersonName(employee.full_name)}</span>
                        </label>
                      ))}
                    </fieldset>
                    <div className="wide panel-form-actions kayit-formu-eylem">
                      <p>Ek sorumlu işi görür ve takip eder; asıl sorumluyu değiştiremez.</p>
                      <button className="panel-primary">Ek sorumluları kaydet</button>
                    </div>
                  </form>
                </PanelDrawer>
              ) : null}
              {/* Sahadan fotoğraf ve dosya (13.10.2026, saha-dosyalari.tsx): çizimde kart yok, menüden; telefonda alt çubukta da var. */}
              <PanelModal
                triggerClassName="os-menu-item"
                triggerLabel={ekipKurulumEksik ? "Fotoğraflar ve dosyalar" : `Fotoğraflar ve dosyalar · ${ekipDosyalari.length}`}
                title="Fotoğraflar ve dosyalar"
                description="Sahadan çekilen fotoğrafı ya da belgeyi işe (yalnızca ekip) ya da müşteriye ekleyin."
                kicker="OPERASYON"
                boy="buyuk"
                baslangicAcik={istenenPencere === "dosya"}
              >
                {ekipKurulumEksik ? (
                  <p className="opd-pf-banner" data-tone="warning" role="status"><b>Kurulum bekleniyor</b><span>Veritabanı güncellemesi (20261013065421_is_ekip_dosyalari) henüz çalıştırılmadı. Çalıştırıldığında fotoğraf ve dosya ekleme burada açılır.</span></p>
                ) : (
                  <SahaDosyalari workflowId={workflow.id} organizationId={organizationId} portalAcik={portalPayment.hasContract && !portalSetupMissing} dosyalar={ekipDosyalari} />
                )}
              </PanelModal>
              <PanelModal
                triggerClassName="os-menu-item"
                triggerLabel="Kayıt geçmişi"
                title="Kayıt geçmişi"
                description="Son hareketler ve alan değişiklikleri."
                kicker={`İŞ · ${formatSubject(workflow.title)}`}
                boy="buyuk"
                baslangicAcik={acilacakPencere === "kayitlar"}
              >
            <div className="opd-kayit">
              <h3 className="opd-kayit-baslik">Son hareketler <small>{activities.length}</small></h3>
              <ul className="opd-activity">
                {activities.map((activity) => (
                  <li key={activity.id} data-kind={activity.kind}>
                    <i aria-hidden="true">{activity.kind === "created" ? "+" : activity.kind === "step" ? <CheckIcon /> : "•"}</i>
                    <span><b>{activity.title}</b><small>{activity.detail}</small><time>{formatDate(activity.at, true)}</time></span>
                  </li>
                ))}
              </ul>
              <h3 className="opd-kayit-baslik">Alan değişiklikleri</h3>
              <Suspense fallback={<p className="opd-empty">Yükleniyor…</p>}>
                <RecordHistory workflowId={workflow.id} baslik={false} />
              </Suspense>
            </div>
              </PanelModal>
              {/* Sözleşme tutar taşıyor; operasyon personeli göremiyor. */}
              {contract && canAssign ? <Link className="os-menu-item" href={`/panel/crm/contracts/${contract.id}`}>Sözleşmeye git</Link> : null}
              {canArchive && isArchived ? (
                <form action={unarchiveWorkflow}>
                  <input type="hidden" name="workflow_id" value={workflow.id} />
                  <button type="submit" className="os-menu-item">Arşivden çıkar</button>
                </form>
              ) : null}
              <Link className="os-menu-item" href={isArchived ? "/panel/operations/arsiv" : "/panel/operations/isler"}>{isArchived ? "Arşive dön" : "İşlere dön"}</Link>
              {canDelete ? (
                <PanelDrawer triggerLabel="İşi sil" kicker={`İŞ · ${formatSubject(workflow.title)}`} title="İşi sil" description="Silme geri alınamaz." triggerClassName="os-menu-item is-danger">
                  <div className="panel-danger-zone">
                    <small className="panel-kicker">KALICI İŞLEM</small>
                    <p>İş, görevleri ve kayıtlarıyla birlikte silinir. Tamamlanan işi silmek yerine arşivleyin.</p>
                    <form action={deleteWorkflow}>
                      <input type="hidden" name="workflow_id" value={workflow.id} />
                      <ConfirmDeleteButton label="Sil" confirmMessage={`${workflow.title} işini kalıcı olarak silmek istediğinize emin misiniz?`} />
                    </form>
                  </div>
                </PanelDrawer>
              ) : null}
            </div>
          </details>
        </div>
      </header>

      {isArchived ? (
        <p className="talep-arsiv">
          <span className="status-pill" data-tone="neutral">Arşivde</span>
          <span>{formatDate(workflow.archived_at, true)} · {archiverName} · Aktif işler tablosunda görünmez.</span>
        </p>
      ) : null}

      {/*
        TELEFON ÇUBUĞU (13.10.2026; yalnızca telefonda, detail.css).
        Telefonda sayfa tek sütuna iniyor ve müşteri sohbeti en altta
        kalıyordu (390 piksel genişlikte ~6700 piksel aşağıda): sahadaki
        personelin en sık iki işi, mesaja yanıt ve fotoğraf, en uzaktaydı.
        Çubuk ikisini en üste alır; pencereler alttan açılan sayfa.
      */}
      <nav className="opd-telefon" aria-label="Hızlı işlemler">
        <PanelModal
          triggerClassName="opd-telefon-btn"
          triggerLabel="Mesajlar"
          triggerBadge={unreadCustomerMessages ? String(unreadCustomerMessages) : null}
          title={musteriAdi ?? "Müşteri mesajları"}
          kicker="MÜŞTERİ MESAJLARI"
          boy="sohbet"
          yalnizcaTelefonda
        >
          <MarkCustomerMessagesRead workflowId={workflow.id} unread={unreadCustomerMessages} />
          <MusteriSohbeti workflowId={workflow.id} messages={customerMessages} customerName={customerName} canReply={Boolean(contract)} bugun={bugunIstanbul} currentUserId={userId} simdi={simdiMs} />
        </PanelModal>
        <PanelModal
          triggerClassName="opd-telefon-btn"
          triggerLabel="Fotoğraf"
          title="Fotoğraflar ve dosyalar"
          description="Sahadan çekilen fotoğrafı ya da belgeyi işe (yalnızca ekip) ya da müşteriye ekleyin."
          kicker="OPERASYON"
          boy="genis"
        >
          {ekipKurulumEksik ? (
            <p className="opd-pf-banner" data-tone="warning" role="status"><b>Kurulum bekleniyor</b><span>Veritabanı güncellemesi (20261013065421_is_ekip_dosyalari) henüz çalıştırılmadı.</span></p>
          ) : (
            <SahaDosyalari workflowId={workflow.id} organizationId={organizationId} portalAcik={portalPayment.hasContract && !portalSetupMissing} dosyalar={ekipDosyalari} />
          )}
        </PanelModal>
        {opportunity?.contact_phone ? (
          <a className="opd-telefon-btn" href={`tel:${opportunity.contact_phone.replace(/[^\d+]/g, "")}`}>Ara</a>
        ) : null}
      </nav>

      {/*
        İŞ DETAYI DÜZENİ v5 (07.12.2026, kurum sahibinin çizimi). Üst sıra:
        solda Görevler (özet + çekmece), sağda İş bilgileri (müşteri,
        sorumlular, durum, top kimde, evrak teslimi). Alt sıra: Müşteri
        mesajları ve Kurum içi yorumlar ayrı kartlar. Eskiden (v4, 03.11)
        solda müşteri/iletişim/evrak/durum dört küçük kart, sağda boydan
        boya görev listesi vardı ve her görev satırında üç denetim
        duruyordu; "Sıradaki görev" kutusu da ayrı bir karttı — şimdi o
        görev özet tablosunda vurgulu satır.
      */}
      <div className="opd-duzen-v5">
        <section className="panel-card opd-kart5 opd-gorevler5" aria-labelledby="opd-gorevler-baslik">
          <header className="opd-kart5-bas">
            <span className="opd-kart5-simge" aria-hidden="true"><SimgeGorevler boyut={16} /></span>
            <h2 id="opd-gorevler-baslik">Görevler</h2>
            <div className="opd-kart5-eylem">
              {!isArchived && calismaTurleri.length > 1 ? (
                <PanelDrawer
                  triggerLabel="Türü değiştir"
                  triggerClassName={dugmeSinifi({ tur: "ikincil", boyut: "sik" })}
                  kicker={`İŞ · ${formatSubject(workflow.title)}`}
                  title="Çalışma türünü değiştir"
                  description={`Şu anki tür: ${mevcutTur?.name ?? "Öntanımlı"}. İş yanlış türle açıldıysa görev listesini doğru türün listesine çevirin.`}
                >
                  <form className="panel-form kayit-formu" action={changeWorkType}>
                    <input type="hidden" name="workflow_id" value={workflow.id} />
                    <label className="wide"><span>Yeni çalışma türü<b className="req" aria-hidden="true">*</b></span>
                      <select name="step_template_set" required defaultValue="">
                        <option value="" disabled>Seçin</option>
                        {calismaTurleri.map((t) => (
                          <option key={t.code} value={t.code} disabled={t.code === workflow.step_template_set || !t.gorev}>
                            {t.name} · {t.gorev ? `${t.gorev} görev` : "listesi boş"}{t.code === workflow.step_template_set ? " (şu anki)" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <ul className="wide opd-tur-bilgi">
                      <li><b>{completedCount}</b> tamamlanmış görev olduğu gibi kalır (kimin tiklediği dahil).</li>
                      <li><b>{steps.length - completedCount}</b> tamamlanmamış görev kaldırılır, yerine yeni türün görevleri gelir; bu görevlerdeki tarih ve sorumlu atamaları da kalkar.</li>
                      <li>Değişiklik işin kayıt geçmişine yazılır.</li>
                    </ul>
                    <div className="wide panel-form-actions kayit-formu-eylem">
                      <p>Geri almak için türü yeniden değiştirebilirsiniz.</p>
                      <button className="panel-primary" type="submit">Türü değiştir</button>
                    </div>
                  </form>
                </PanelDrawer>
              ) : null}
              {/*
                GÖREV ÇEKMECESİ. İki giriş, TEK çekmece: sağ üstteki kare
                genişletme simgesi (tetik) ve kartın altındaki "Tüm
                görevleri göster" (acmaOlayi). Masaüstünde sağdan, telefonda
                tam ekran (PanelDrawer yerlesim="sag"). Tamamlama ve termin
                kaydı çekmeceyi kapatmaz (basaridaAcikKal): liste üzerinde
                art arda çalışılıyor.
              */}
              <PanelDrawer
                triggerLabel="Görevleri genişlet"
                triggerClassName="os5-kalem"
                tetik={<SimgeGenislet boyut={16} />}
                yerlesim="sag"
                acmaOlayi={GOREV_CEKMECESI_OLAYI}
                basaridaAcikKal
                kicker={mevcutTur ? `ÇALIŞMA TÜRÜ · ${mevcutTur.name}` : undefined}
                title="Görevler"
              >
                <div className="opd-gc">
                  <div className="opd-ilerleme">
                    <span><b>{completedCount} / {steps.length}</b> tamamlandı</span>
                    <strong>%{progress}</strong>
                    <div className="opd-bar" aria-hidden="true"><i style={{ "--p": `${progress}%` } as CSSProperties} /></div>
                  </div>
                  {/*
                    TARİHLERİ DAĞIT. Canlıda işlerin hiçbirinde aşama tarihi
                    yoktu; tek tek girmek iş başına sekiz giriş demek ve kimse
                    yapmıyordu. Elle girilmiş tarihler çapa olarak korunuyor.
                    Dağıtılacak ya da atlanan aşama yoksa kutu çizilmez.
                  */}
                  {canEditDue && !isArchived && steps.length && (dagitim.atamalar.length || dagitim.atlanan) ? (
                    <div className="opd-dagit">
                      {dagitim.atamalar.length ? (
                        <>
                          <p>
                            Tarihsiz {dagitim.atamalar.length} aşama, işin{" "}
                            {workflow.start_date ? `${formatDate(workflow.start_date)} – ` : ""}
                            {formatDate(workflow.due_date)} takvimine dağıtılacak. Girilmiş tarihler korunuyor.
                            {dagitim.atlanan ? ` ${dagitim.atlanan} aşama için aralık tanımlı değil, tarihsiz kalacak.` : ""}
                          </p>
                          <form action={distributeStepDates}>
                            <input type="hidden" name="workflow_id" value={workflow.id} />
                            <button type="submit">Tarihleri dağıt</button>
                          </form>
                        </>
                      ) : (
                        <p>
                          {dagitim.atlanan} aşama tarihsiz.{" "}
                          {workflow.due_date
                            ? "Dağıtmak için aşamaların arasında bir aralık gerekiyor; işin başlangıç tarihini girin."
                            : "Dağıtmak için önce işin teslim tarihini girin."}
                        </p>
                      )}
                    </div>
                  ) : null}
                  {steps.length ? (
                    <GorevListesi
                      gorunum="cekmece"
                      satirlar={gorevSatirlari}
                      workflowId={workflow.id}
                      terminDuzenler={canEditDue && !isArchived}
                      atayabilir={canAssign && !isArchived}
                      calisanlar={employees.map((e) => ({ id: e.id, ad: formatPersonName(e.full_name) }))}
                    />
                  ) : (
                    <p className="opd-empty">Henüz görev yok. Görevler çalışma türünün listesinden gelir; “Türü değiştir” ile seçilir.</p>
                  )}
                </div>
              </PanelDrawer>
            </div>
          </header>
          <div className="opd-ilerleme">
            <span><b>{completedCount} / {steps.length}</b> tamamlandı</span>
            <strong>%{progress}</strong>
            <div className="opd-bar" aria-hidden="true"><i style={{ "--p": `${progress}%` } as CSSProperties} /></div>
          </div>
          {steps.length ? (
            <GorevListesi gorunum="ozet" satirlar={ozetSatirlari} workflowId={workflow.id} />
          ) : (
            <p className="opd-empty">Henüz görev yok. Görevler çalışma türünün listesinden gelir; “Türü değiştir” ile seçilir.</p>
          )}
          {steps.length ? <GorevleriGoster olay={GOREV_CEKMECESI_OLAYI} toplam={steps.length} /> : null}
        </section>

        <section className="panel-card opd-kart5 opd-bilgi5" aria-labelledby="opd-bilgi-baslik">
          <header className="opd-kart5-bas">
            <span className="opd-kart5-simge" aria-hidden="true"><SimgeKatman boyut={16} /></span>
            <h2 id="opd-bilgi-baslik">İş bilgileri</h2>
            <div className="opd-kart5-eylem">
              {/* Kalem: müşteri ayrıntıları penceresi (iletişim, iş, takip, bağlantılar, künye) — eskiden kartın altında "Müşteri ayrıntıları" düğmesi. */}
              <PanelModal
                triggerClassName="os5-kalem"
                triggerLabel="Müşteri ayrıntıları"
                tetik={<SimgeKalem boyut={16} />}
                title={musteriAdi ?? "Kurum içi iş"}
                description="İletişim bilgileri, takip kodu, bağlantılı kayıtlar ve müşteri künyesi."
                kicker={`İŞ · ${formatSubject(workflow.title)}`}
                boy="buyuk"
              >
                {/* .opd-v3 ve .talep-musteri: künyenin ve listelerin kuralları bu sınıflara bağlı; pencere sayfanın dışında (panel kökünde) çiziliyor. */}
                <div className="opd-v3"><div className="talep-musteri opd-ayrinti">
                  <section className="opd-ayrinti-bolum">
                    <h3>İletişim</h3>
                    <dl className="talep-liste">
                      <div><dt>Telefon</dt><dd>{formatPhone(opportunity?.contact_phone) || <em>Yok</em>}</dd></div>
                      <div><dt>E-posta</dt><dd>{opportunity?.contact_email || <em>Yok</em>}</dd></div>
                    </dl>
                  </section>
                  <section className="opd-ayrinti-bolum">
                    <h3>İş</h3>
                    <dl className="talep-liste">
                      <div><dt>Başlangıç</dt><dd>{workflow.start_date ? formatDate(workflow.start_date) : <em>Belirtilmedi</em>}</dd></div>
                      <div><dt>Öncelik</dt><dd><span className="status-pill" data-tone={priorityTones[workflow.priority] ?? "neutral"}>{priorityNames[workflow.priority] ?? workflow.priority}</span></dd></div>
                      <div><dt>Çalışma türü</dt><dd>{mevcutTur?.name ?? "Öntanımlı"}</dd></div>
                      <div><dt>Oluşturuldu</dt><dd>{formatDate(workflow.created_at, true)}</dd></div>
                      <div><dt>Güncellendi</dt><dd>{formatDate(workflow.updated_at, true)}</dd></div>
                    </dl>
                  </section>
                  <section className="opd-ayrinti-bolum">
                    <h3>Takip ekranı</h3>
                    {contract?.tracking_code ? (
                      <>
                        <p className="opd-takip-kod"><code>{contract.tracking_code}</code></p>
                        {/* Müşteriye telefonda söylemek ve müşterinin ne gördüğüne bakmak: günlük iki iş, aç ve kopyala. */}
                        <div className="talep-iletisim">
                          {takipAdresi ? <a className="panel-secondary" target="_blank" rel="noreferrer" href={`${takipAdresi}?code=${encodeURIComponent(contract.tracking_code)}`}>Takip ekranını aç</a> : null}
                          <KopyalaDugmesi metin={contract.tracking_code} etiket="Kodu kopyala" />
                        </div>
                      </>
                    ) : <p className="talep-bos">Takip kodu yok (sözleşmeye bağlı değil).</p>}
                  </section>
                  <section className="opd-ayrinti-bolum">
                  {/*
                    BAĞLANTILAR: talep, teklif ve sözleşme. Sözleşme ve teklif
                    tutar taşıyor: bağlantı yalnızca atama yetkisi olana;
                    operasyon personeli numarayı ve durumu görür. İşi olan
                    teklif imzalı sözleşmeden geldiği için arşivdeyse
                    "Kabul edildi" yazılır.
                  */}
                  <div className="talep-gecmis">
                    <h3>Bağlantılar</h3>
                    <ul>
                      {contract?.opportunity_id ? (
                        <li>
                          {crmVar && canAssign ? (
                            <Link href={`/panel/crm/requests/${contract.opportunity_id}`}>
                              <span className="talep-gecmis-metin"><b>Talep</b><small>{opportunity?.stage ? (requestStageNames[opportunity.stage] ?? opportunity.stage) : formatSubject(opportunity?.title) || "Talep"}</small></span>
                            </Link>
                          ) : (
                            <div><span className="talep-gecmis-metin"><b>Talep</b><small>{opportunity?.stage ? (requestStageNames[opportunity.stage] ?? opportunity.stage) : "—"}</small></span></div>
                          )}
                        </li>
                      ) : null}
                      {proposal ? (
                        <li>
                          {crmVar && canAssign ? (
                            <Link href={`/panel/crm/proposals/${proposal.id}`}>
                              <span className="talep-gecmis-metin"><b>Teklif {proposal.proposal_no}</b><small>{teklifDurumu}</small></span>
                            </Link>
                          ) : (
                            <div><span className="talep-gecmis-metin"><b>Teklif {proposal.proposal_no}</b><small>{teklifDurumu}</small></span></div>
                          )}
                        </li>
                      ) : null}
                      {contract ? (
                        <li>
                          {crmVar && canAssign ? (
                            <Link href={`/panel/crm/contracts/${contract.id}`}>
                              <span className="talep-gecmis-metin"><b>Sözleşme {contract.contract_no}</b><small>{contractStatusLabel(contract.status)}</small></span>
                            </Link>
                          ) : (
                            <div><span className="talep-gecmis-metin"><b>Sözleşme {contract.contract_no}</b><small>{contractStatusLabel(contract.status)}</small></span></div>
                          )}
                        </li>
                      ) : (
                        <li><div><span className="talep-gecmis-metin"><b>Sözleşme</b><small>Bağlı değil (kurum içi iş)</small></span></div></li>
                      )}
                    </ul>
                  </div>
                  </section>
                  <section className="opd-ayrinti-bolum is-genis">
                  {/* Operasyon sözleşmeyi ve teklifi göremiyor; müşteri hakkında bildikleri bu künye. */}
                  <MusteriKunyesi
                    kunye={(opportunity?.kunye ?? null) as Kunye | null}
                    iletisim={opportunity ?? null}
                    /* İmzalı sözleşmede ad ve e-posta belgede de değişiyor. */
                    sozlesmeImzali={contract?.status === "signed"}
                    opportunityId={contract?.opportunity_id ?? null}
                    workflowId={workflow.id}
                    duzenlenebilir={canEditDue}
                    /* Ad, e-posta ve telefon bu pencerenin üstünde, İletişim bölümünde. */
                    iletisimGoster={false}
                  />
                  </section>
                </div></div>
              </PanelModal>
            </div>
          </header>
          <div className="opd-bilgi5-musteri">
            <span className="opd-avatar5" aria-hidden="true">{initials(musteriAdi ?? workflow.title)}</span>
            <div>
              <b>{musteriAdi ?? "Kurum içi iş"}</b>
              <small>{musteriAdi ? "Müşteri" : "Sözleşmeye bağlı değil"}</small>
            </div>
            {opportunity?.contact_phone || opportunity?.contact_email || (contract?.tracking_code && takipAdresi) ? (
              <div className="opd-bilgi5-iletisim">
                {opportunity?.contact_phone ? <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} href={`tel:${opportunity.contact_phone}`}>Ara</a> : null}
                {opportunity?.contact_email ? <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} href={`mailto:${opportunity.contact_email}`}>E-posta</a> : null}
                {contract?.tracking_code && takipAdresi ? (
                  <a className={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} target="_blank" rel="noreferrer" href={`${takipAdresi}?code=${encodeURIComponent(contract.tracking_code)}`}>Takip</a>
                ) : null}
              </div>
            ) : null}
          </div>
          <dl className="opd-bilgi5-liste">
            <div>
              <dt>Operasyon sorumlusu</dt>
              <dd>{assigneeRow ? <><i className="opd-gt-avatar" aria-hidden="true">{initials(assigneeRow.full_name)}</i>{formatPersonName(assigneeRow.full_name)}</> : <em>Atanmamış</em>}</dd>
            </div>
            {ekSorumluIdleri.length ? (
              <div><dt>Ek sorumlu</dt><dd>{ekSorumluIdleri.map((id) => formatPersonName(employeeNames.get(id) ?? "Pasif personel")).join(", ")}</dd></div>
            ) : null}
            {opportunity ? (
              <div><dt>Satış temsilcisi</dt><dd>{opportunity.assigned_employee_id ? formatPersonName(employeeNames.get(opportunity.assigned_employee_id) ?? "Pasif personel") : <em>Atanmamış</em>}</dd></div>
            ) : null}
            <div>
              <dt>Durum</dt>
              <dd>
                <AnindaForm action={setWorkflowStatus} className="opd-ff">
                  <input type="hidden" name="workflow_id" value={workflow.id} />
                  {/* Ortak durum seçici (components/durum-secici): hap düğme + liste. */}
                  <DurumSecici name="status" etiket="İş durumu" deger={workflow.status} disabled={isArchived}
                    secenekler={statusOptions.map(([value, label]) => ({ deger: value, etiket: label, ton: statusTone(value) }))} />
                </AnindaForm>
              </dd>
            </div>
            <div>
              <dt>Top kimde?</dt>
              <dd>
                <AnindaForm action={setWaitingParty} className="opd-ff">
                  <input type="hidden" name="workflow_id" value={workflow.id} />
                  <DurumSecici name="waiting_party" etiket="Top kimde" deger={bekleyenTaraf} disabled={isArchived}
                    secenekler={BEKLEYEN_TARAFLAR.map((taraf) => ({ deger: taraf, etiket: BEKLEYEN_TARAF_ADLARI[taraf], ton: BEKLEYEN_TARAF_TONLARI[taraf] }))} />
                  <span className="opd-ff-not">{beklemeOzeti(bekleyenTaraf, workflow.waiting_since, bugunIstanbul)}</span>
                </AnindaForm>
              </dd>
            </div>
            {/* Müşteri takip portalına girdi mi, kaç kez (20261012131639). */}
            {contract?.tracking_code ? <div><dt>Müşteri portalı</dt><dd><PortalZiyareti contractId={contract.id} /></dd></div> : null}
          </dl>
          {/*
            MÜŞTERİ NİHAİ EVRAK TESLİMİ. Düğmenin rengi ve cümlesi ödeme
            durumunu söylüyor: ödeme kapanmamışsa "ödeme tamamlanınca açılır"
            kuralındaki dosyalar müşteride kilitli görünür.
          */}
          <PanelModal
            triggerClassName={`opd-evrak5 is-${!portalPayment.hasContract ? "notr" : portalPayment.settled ? "tamam" : "bekliyor"}`}
            triggerLabel="Evrak teslimi"
            tetik={<>
              <SimgeBelge boyut={16} />
              <b>Evrak teslimi</b>
              <span>
                {!portalPayment.hasContract
                  ? "Sözleşmesiz iş"
                  : portalPayment.settled
                    ? `Ödeme tamamlandı · ${portalFiles.length} dosya`
                    : `Ödeme bekleniyor · ${portalFiles.length} dosya`}
              </span>
            </>}
            title="Müşteri nihai evrak teslimi"
            description="Müşterinin takip ekranındaki “Dosyalarınız” bölümüne giden dosyalar."
            kicker="OPERASYON"
            boy="buyuk"
            baslangicAcik={acilacakPencere === "evrak"}
          >
            {portalSetupMissing ? (
              <p className="opd-pf-banner" data-tone="warning" role="status"><b>Kurulum bekleniyor</b><span>Veritabanı güncellemesi (20260912203000_customer_portal_files) henüz çalıştırılmadı. Çalıştırıldığında dosya gönderimi burada açılır.</span></p>
            ) : (
              <PortalFilesCard workflowId={workflow.id} organizationId={organizationId} payment={portalPayment} files={portalFiles} downloadsConfigured={portalDownloadsConfigured} />
            )}
          </PanelModal>
        </section>

        {/*
          MÜŞTERİ MESAJLARI (07.12.2026). Kartta son üç mesajın önizlemesi;
          yazışma ve yanıt sağdan açılan çekmecede (telefonda tam ekran).
          Okundu işareti çekmece AÇILINCA düşüyor (içerik yalnızca açıkken
          çiziliyor), rozet alttaki düğmede, ?pencere=mesajlar çekmeceyi
          açıyor. Eskiden yazışma ortada açılan bir pencereydi.
          WhatsApp ve Postalar düğmeleri de bu kartta (müşteriyle yazışma).
        */}
        <section className="panel-card opd-kart5 opd-mesaj5" aria-labelledby="opd-mesaj-baslik">
          <header className="opd-kart5-bas">
            <span className="opd-kart5-simge" aria-hidden="true"><SimgeBalon boyut={16} /></span>
            <h2 id="opd-mesaj-baslik">Müşteri mesajları</h2>
            <span className="opd-cip5"><SimgeGoz boyut={13} />Müşteri görür</span>
            <div className="opd-kart5-eylem">
              <PanelDrawer
                triggerLabel="Müşteri mesajlarını genişlet"
                triggerClassName="os5-kalem"
                tetik={<SimgeGenislet boyut={16} />}
                yerlesim="sag"
                acmaOlayi={MESAJ_CEKMECESI_OLAYI}
                baslangicAcik={acilacakPencere === "mesajlar"}
                basaridaAcikKal
                icerikAcikkenCiz
                kicker="MÜŞTERİ MESAJLARI · MÜŞTERİ GÖRÜR"
                title={musteriAdi ?? "Müşteri mesajları"}
              >
                <div className="opd-cekmece-sohbet">
                  <MarkCustomerMessagesRead workflowId={workflow.id} unread={unreadCustomerMessages} />
                  <MusteriSohbeti workflowId={workflow.id} messages={customerMessages} customerName={customerName} canReply={Boolean(contract)} bugun={bugunIstanbul} currentUserId={userId} simdi={simdiMs} />
                </div>
              </PanelDrawer>
            </div>
          </header>
          {sonMesajlar.length ? (
            <ol className="opd-akis5">
              {sonMesajlar.map((mesaj) => (
                <li key={mesaj.id} data-taraf={mesaj.sender_type}>
                  <i className="opd-gt-avatar" aria-hidden="true">{initials(mesaj.sender_name || (mesaj.sender_type === "customer" ? customerName : "Ekip"))}</i>
                  <div>
                    <p className="opd-akis5-ust"><b>{mesaj.sender_name || (mesaj.sender_type === "customer" ? customerName : "Ekip")}</b><time dateTime={mesaj.created_at}>{ozetZamani(mesaj.created_at)}</time></p>
                    {/* Silinen mesajın gövdesi boş; önizlemede de yeri belli olsun. */}
                    {mesaj.deleted_at
                      ? <p className="opd-akis5-balon is-silindi">Bu mesaj silindi</p>
                      : <p className="opd-akis5-balon">{mesaj.body}{mesaj.edited_at ? <small className="opd-akis5-duzenlendi"> · Düzenlendi</small> : null}</p>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="opd-empty">Müşteri henüz yazmadı.</p>
          )}
          <div className="opd-kanallar5">
            <KanalDugmesi
              anahtar={`kanal:${workflow.id}:mesaj`}
              etiket={customerMessages.length ? `Mesajları aç · ${customerMessages.length}` : "Mesaj yaz"}
              olaylar={okunmamisMesajZamanlari}
              title={musteriAdi ?? "Müşteri mesajları"}
              kicker="MÜŞTERİ MESAJLARI"
              acmaOlayi={MESAJ_CEKMECESI_OLAYI}
            />
            {whatsappGorur && whatsappEntegre ? (
              <KanalDugmesi
                anahtar={`kanal:${workflow.id}:whatsapp`}
                etiket="WhatsApp"
                olaylar={whatsappMesajlari[0]?.direction === "inbound" ? [whatsappMesajlari[0].createdAt] : []}
                title={musteriAdi ?? "WhatsApp"}
                kicker="WHATSAPP"
              >
                <WhatsappAkisi mesajlar={whatsappMesajlari} numara={whatsappNumarasi} musteri={musteriAdi ?? customerName} />
              </KanalDugmesi>
            ) : null}
            {postaGorur ? (
              <KanalDugmesi
                anahtar={`kanal:${workflow.id}:posta`}
                etiket="Postalar"
                olaylar={okunmamisPostaZamanlari}
                title={musteriAdi ?? "Postalar"}
                kicker="POSTALAR"
              >
                <PostaAkisi postalar={postalar} epostaVar={Boolean(opportunity?.contact_email)} />
              </KanalDugmesi>
            ) : null}
          </div>
        </section>

        {/*
          KURUM İÇİ YORUMLAR (07.12.2026). Yorumlar talebin kaydında
          tutuluyor (crm_internal_comments.opportunity_id); sözleşmesi
          olmayan işte yorum yeri yok — eskiden bölüm hiç çizilmiyordu,
          şimdi kart nedenini söylüyor. Yazma ve rozet eskisi gibi pencerede.
        */}
        <section className="panel-card opd-kart5 opd-yorum5" aria-labelledby="opd-yorum-baslik">
          <header className="opd-kart5-bas">
            <span className="opd-kart5-simge" aria-hidden="true"><SimgeKilit boyut={16} /></span>
            <h2 id="opd-yorum-baslik">Kurum içi yorumlar</h2>
            <span className="opd-cip5" data-ton="kurum"><SimgeKilit boyut={13} />Yalnızca ekip görür</span>
            {contract?.opportunity_id ? (
              <div className="opd-kart5-eylem">
                <PanelDrawer
                  triggerLabel="Kurum içi yorumları genişlet"
                  triggerClassName="os5-kalem"
                  tetik={<SimgeGenislet boyut={16} />}
                  yerlesim="sag"
                  acmaOlayi={YORUM_CEKMECESI_OLAYI}
                  basaridaAcikKal
                  icerikAcikkenCiz
                  kicker="KURUM İÇİ YORUMLAR · YALNIZCA EKİP GÖRÜR"
                  title="Kurum içi yorumlar"
                >
                  <div className="opd-cekmece-yorum">
                    <InternalComments opportunityId={contract.opportunity_id} contextType="operation" contextId={workflow.id} gorunum="akis" />
                  </div>
                </PanelDrawer>
              </div>
            ) : null}
          </header>
          {contract?.opportunity_id ? (
            <>
              {sonYorumlar.length ? (
                <ol className="opd-akis5">
                  {sonYorumlar.map((yorum) => (
                    <li key={yorum.id} data-taraf="ekip">
                      <i className="opd-gt-avatar" aria-hidden="true">{initials(yazarAdi(yorum.created_by))}</i>
                      <div>
                        <p className="opd-akis5-ust"><b>{yazarAdi(yorum.created_by)}</b><time dateTime={yorum.created_at}>{ozetZamani(yorum.created_at)}</time></p>
                        <p className="opd-akis5-balon">{yorum.body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="opd-empty">Henüz yorum yok.</p>
              )}
              <div className="opd-kanallar5">
                <KanalDugmesi
                  anahtar={`kanal:${workflow.id}:yorum`}
                  etiket={comments.length ? `Yorumları aç · ${comments.length}` : "Yorum ekle"}
                  olaylar={baskalarininYorumlari}
                  varsayilanGorulme={sonYorumum}
                  title="Ekip içi yorumlar"
                  acmaOlayi={YORUM_CEKMECESI_OLAYI}
                />
              </div>
            </>
          ) : (
            <p className="opd-empty">Bu iş bir talebe bağlı değil; kurum içi yorumlar talebin kaydında tutulur.</p>
          )}
        </section>
      </div>
    </main>
  );
}
