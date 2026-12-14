import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { ListeyeDon } from "../../crm/listeye-don";
import Link from "next/link";
import { kimlikMi } from "@/lib/kimlik";
import { Suspense, type CSSProperties } from "react";
import { IsFinansOzeti } from "./is-finans-ozeti";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { reportActionFailure } from "@/lib/action-diagnostics";
import { InternalComments } from "../../crm/internal-comments";
import { setWorkflowAssistants, archiveWorkflow, changeWorkType, assignWorkflow, deleteWorkflow, setWaitingParty, setWorkflowDueDate, setWorkflowStatus, unarchiveWorkflow } from "../actions";
import { ozetPenceresi, type StepStatus } from "@/lib/is-adimlari";
// Öncelik adları ve tonları ops-shared'da: burada ikinci bir kopyası vardı.
import { dueBadge, priorityNames, priorityTones, todayIstanbul } from "../ops-shared";
import { DurumSecici } from "../../components/durum-secici";
import { PanelDrawer } from "../../components/panel-drawer";
import { PanelModal } from "../../components/panel-modal";
import { IsBilgileriCekmecesi } from "./is-bilgileri-cekmecesi";
import type { Kunye } from "@/lib/musteri-kunyesi";
import { BEKLEYEN_TARAFLAR, BEKLEYEN_TARAF_ADLARI, BEKLEYEN_TARAF_TONLARI, bekleyenTarafMi } from "@/lib/bekleyen-taraf";
import { ConfirmDeleteButton } from "../../accounts/confirm-delete-button";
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
import { ArvolabDugmesi } from "./arvolab-dugmesi";
import { AnindaForm, AnindaYedek } from "./aninda";
import { SahaDosyalari, type EkipDosyasi } from "./saha-dosyalari";
import { TEAM_BUCKET } from "../team-files-shared";
import "../operations.css";
import "../../crm/request-page.css";
import "./detail.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../components/kayit-formu.css";
import { PortalZiyareti } from "../../crm/portal-ziyareti";
import { GorevListesi, GorevleriGoster, type GorevSatiri } from "./gorev-listesi";
import { alanDegeriYazisi, type AlanYaniti } from "@/lib/is-akisi";
import { GorevCekmecesiIcerik, gorevSatirlariKur } from "./gorev-cekmecesi";
import { SimgeBalon, SimgeGenislet, SimgeGorevler, SimgeGoz, SimgeKalem, SimgeKatman, SimgeKilit, SimgeTakvim } from "../../components/konsol-simgeler";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "../../components/ui/os5-bilesenler.css";
import { modulGerek } from "@/lib/modul-kapisi";
import { DurumEtiketi } from "../../components/ui/durum-etiketi";
import { KayitGecmisi, type GecmisOlayi } from "./kayit-gecmisi";
import { VazgecDugmesi } from "../../components/vazgec-dugmesi";
import { GonderDugmesi } from "../../components/gonder-dugmesi";
import { devirYanitiMetni, devirYanitlariniCoz, satisKayitlariGorunur } from "@/lib/operasyon-devri";
import { tabloTercihiOku } from "../../crm/tablo/tablo-tercih-sunucu";
import { TABLO_SUTUNLARI } from "@/lib/tablo-tercihleri";
import { gorevSutunAgirliklari } from "@/lib/gorev-sutunlari";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { isErisimKipi } from "@/lib/is-takibi";
import { hizmetSablonlariniOku, sozlesmeSorulariniOku } from "@/lib/musteri-sorulari-oku";
import { SoruGonderCekmecesi, SoruListesi, SoruOzeti } from "../../components/musteri-sorulari";

type Step = { id: string; title: string; is_completed: boolean; sort_order: number; completed_at: string | null; completed_by: string | null; due_date: string | null; status: StepStatus; assigned_employee_id: string | null; phase_title: string | null; sorumlu_rol: string | null; zorunlu: boolean };
type Workflow = { id: string; step_template_set: string | null; waiting_party: string; waiting_note: string | null; waiting_since: string | null; revision_days: number | null; delivered_at: string | null; revision_until: string | null; title: string; assigned_employee_id: string | null; customer_name: string | null; description: string | null; status: string; priority: string; start_date: string | null; due_date: string | null; created_at: string; created_by: string | null; updated_at: string; archived_at: string | null; archived_by: string | null; operation_steps: Step[];
  /* Hizmet kataloğu ve akış sürümü (20261212235711). */
  hizmet_turu: string | null; hizmet_alanlari: AlanYaniti[] | null; akis_surum: { surum: number } | null };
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
type Devir = { devreden_ad: string | null; oncelik: string; devir_notu: string | null; yanitlar: unknown; created_at: string };

const TZ = "Europe/Istanbul";
const statusOptions = [
  ["planned", "Planlandı"],
  ["in_progress", "Devam ediyor"],
  ["blocked", "Beklemede"],
  ["completed", "Tamamlandı"],
  ["cancelled", "İptal"],
] as const;

const formatDate = (value?: string | null, withTime = false) =>
  value
    ? new Intl.DateTimeFormat("tr-TR", withTime ? { timeZone: TZ, dateStyle: "medium", timeStyle: "short" } : { timeZone: TZ, dateStyle: "long" }).format(
        new Date(value.includes("T") ? value : `${value}T12:00:00`),
      )
    : "—";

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
  const panelBaglami = await getPanelContext();
  const { supabase, membership, modules, userId, izin } = panelBaglami;
  const finansGorur = modules.some((m) => m.code === "finance") && (panelBaglami.isPlatformOwner || izin("finance.gor"));
  const maliyetGorur = finansGorur && (panelBaglami.isPlatformOwner || izin("finance.maliyet.yonet"));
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
    Sözleşme, müşteri mesajları, ek sorumlular ve ekip dosyaları yalnızca
    işin kimliğine bakıyor (evrak teslimi okumaları 07.12.2026'da kalktı);
    kimlik de adreste. Eskiden iş kaydı okunup bitince ikinci, o bitince
    üçüncü turda soruluyorlardı (canlıda tur başına ~170 ms). Sorumlu
    personel işin kendi sorgusuna gömülü. İş görünmüyorsa (RLS) bunlar boş
    döner ve aşağıda 404 çizilir — sızan bir şey yok.
  */
  const [
    { data: workflowData, error: workflowError }, { data: turSatirlari }, { data: turGorevleri },
    { data: contractData, error: contractError }, { data: customerMessagesData, error: customerMessagesError },
    { data: me }, { data: employeeData }, { data: ekSorumluData, error: ekSorumluError },
    ekipDosyaSonucu,
  ] = await Promise.all([
    supabase
    .from("operation_workflows")
    .select("id,title,assigned_employee_id,customer_name,description,status,priority,start_date,due_date,created_at,created_by,updated_at,archived_at,archived_by,step_template_set,waiting_party,waiting_note,waiting_since,revision_days,delivered_at,revision_until,hizmet_turu,hizmet_alanlari,akis_surum:organization_akis_surumleri!operation_workflows_akis_surum_fkey(surum),operation_steps(id,title,is_completed,sort_order,completed_at,completed_by,due_date,status,assigned_employee_id,phase_title,sorumlu_rol,zorunlu),sorumlu:hr_employees!operation_workflows_assigned_employee_id_fkey(id,full_name,job_title)")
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
    // Ekip içi dosyalar (20261013065421): sahadan fotoğraf/belge, müşteri görmez.
    supabase.from("operation_team_files").select("id,file_name,mime_type,size_bytes,note,created_at,uploaded_by,storage_path").eq("workflow_id", id).eq("organization_id", organizationId).is("deleted_at", null).order("created_at", { ascending: false }),
  ]);
  /* Hata 404'e çevriliyordu: okuma düşünce ekran "kayıt bulunamadı"
     diyor, kullanıcı da kaydın silindiğini sanıyordu. Hatanın
     okunamaması "kayıt yok" demek değil. */
  if (workflowError) throw new Error("İş akışı okunamadı: " + workflowError.message);
  if (!workflowData) notFound();
  const workflow = workflowData as unknown as Workflow;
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
  /* İşin açıldığı akış sürümü: yeni sürüm yayımlansa da bu işin görevleri bu sürümden (20261212235711). */
  const akisYazisi = `${mevcutTur?.name ?? "Öntanımlı"}${workflow.akis_surum ? ` · ${workflow.akis_surum.surum}. sürüm` : ""}`;
  /*
    "Tarihleri dağıt" önizlemesi ve aşama başlıkları Görevler çekmecesinin
    içeriğinde (gorev-cekmecesi.tsx; 08.12.2026'da İşler listesiyle ortak
    olsun diye oraya taşındı).
  */

  const bekleyenTaraf = bekleyenTarafMi(workflow.waiting_party) ? workflow.waiting_party : "us";

  const canAssignHam = izin("operations.gorev.ata");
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
    istenenPencere === "mesajlar" || istenenPencere === "kayitlar" || istenenPencere === "soru"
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
  const canEditDueHam = canAssignHam || Boolean(benimPersonelId && (benimPersonelId === workflow.assigned_employee_id || ekSorumluIdleri.includes(benimPersonelId)));
  // Arşivleme de aynı kural (actions.ts isManagerOrAssignee); takipçide ikisi de kapalı (aşağıda canEditDue).

  /*
    Yalnızca sözleşmeye bağlı okumalar ikinci turda. Devir kaydı
    (20261208123741) ve kullanıcının Görevler kartındaki sütun
    genişlikleri de burada. Teklif okuması burada DEĞİL: satış kaydı,
    kimin göreceği talebin temsilcisine bağlı (aşağıda, satisGorunur).
  */
  const [opportunityResult, commentsResult, devirResult, gorevSutunTercihi, erisimKipi] = await Promise.all([
    contract?.opportunity_id
      ? supabase.from("ops_opportunities").select("customer_name,contact_email,contact_phone,title,stage,kunye,assigned_employee_id").eq("id", contract.opportunity_id).eq("organization_id", organizationId).maybeSingle()
      : Promise.resolve({ data: null }),
    contract?.opportunity_id
      ? supabase.from("crm_internal_comments").select("id,body,created_at,created_by,context_type").eq("organization_id", organizationId).eq("opportunity_id", contract.opportunity_id).order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    supabase.from("operasyon_devirleri").select("devreden_ad,oncelik,devir_notu,yanitlar,created_at").eq("workflow_id", id).eq("organization_id", organizationId).maybeSingle(),
    tabloTercihiOku({ supabase, membership, userId }, "operasyon_gorev_ozeti", TABLO_SUTUNLARI.operasyon_gorev_ozeti),
    isErisimKipi(supabase, id),
  ]);
  /*
    TAKİP GÖRÜNÜMÜ (08.12.2026, 20261208151500). İşin bağlı olduğu
    sözleşmenin satış temsilcisi işi salt okunur görür: durum, aşama,
    ilerleme, termin, öncelik, sorumlular, görevlerin durumu ve tarihleri,
    devir özeti, bağlı talep/teklif/sözleşme. Görev, termin, durum, Top
    kimde, tür ve sorumlu değiştiremez; ekip dosyalarını ve işin kayıt
    geçmişini görmez (ayrı kurallar), müşteri mesajlarını okur ama yanıt
    vermez ve okundu işaretlemez. Düğmeler çizilmiyor; sunucu da
    reddediyor (RLS yalnızca SELECT, actions.ts isErisimKipi). Kip
    okunamazsa (beklenmez; iş görünüyorsa kip vardır) salt okunur sayılır.
    Eskiden temsilci kendi sattığı işi hiç göremiyordu (404).
  */
  const takip = erisimKipi !== "tam";
  const canAssign = canAssignHam && !takip;
  const canEditDue = canEditDueHam && !takip;
  const canArchive = canEditDue;
  if ("error" in commentsResult && commentsResult.error) throw new Error("Kurum içi yorumlar okunamadı: " + commentsResult.error.message);
  /* Devir kaydı okunamazsa "devir yok" demek yanlış olur (operasyoncu soruları görmeden işe başlar). */
  if (devirResult.error) throw new Error("Devir bilgileri okunamadı: " + devirResult.error.message);
  const devir = devirResult.data as Devir | null;
  /*
    MÜŞTERİ SORULARI (13.12.2026, 20261213191828): satış döneminde
    sorulanlar ve müşterinin cevapları işle birlikte gelir; geç gelen cevap
    burada görünür (operasyon sorumlusuna bildirim de gider). İşi yürüten
    takip sorusu sorar; takipçi (satış temsilcisi) yalnızca okur.
  */
  const [musteriSorulari, soruSablonlari] = contract
    ? await Promise.all([
        sozlesmeSorulariniOku(supabase, organizationId, contract.id),
        !takip ? hizmetSablonlariniOku(supabase, organizationId, workflow.hizmet_turu ?? null) : Promise.resolve([]),
      ])
    : [[], []];

  const opportunity = opportunityResult.data as Opportunity | null;
  /*
    SATIŞ KAYITLARI KİME GÖRÜNÜR (08.12.2026, lib/operasyon-devri
    satisKayitlariGorunur). Talep, teklif ve sözleşme (numarası, durumu,
    bağlantısı, "Sözleşmeye git", başlıktaki sözleşme no) yalnızca
    talebin satış temsilcisine ve yetkili yöneticiye (crm.sozlesme.yonet).
    Operasyon personeli bunları görmez; kural sunucuda uygulanıyor, yani
    yetkisizin sayfa yanıtına bu bilgiler HİÇ girmiyor (teklif okunmuyor
    bile). Eskiden ölçüt atama yetkisiydi (operations.gorev.ata): satış
    şefinin operasyon yetkisi kapatılınca kendi sözleşmesine geçemiyor,
    talebin kendi temsilcisi de hiç geçemiyordu. Devir bilgileri bu
    kurala bağlı değil; operasyon sorumlusu onları İş bilgileri'nde görür.
  */
  const satisGorunur = Boolean(contract) && satisKayitlariGorunur({
    yonetici: izin("crm.sozlesme.yonet"),
    benimPersonelId,
    satisTemsilcisiId: opportunity?.assigned_employee_id ?? null,
  });
  const satisBaglantisi = crmVar && satisGorunur;
  const proposalResult = satisGorunur && contract?.proposal_id
    ? await supabase.from("ops_proposals").select("id,proposal_no,status").eq("id", contract.proposal_id).eq("organization_id", organizationId).maybeSingle()
    : { data: null };

  /*
    EVRAK TESLİMİ KALDIRILDI (07.12.2026, kurum sahibinin kararı). Eskiden
    burada müşteri portalı dosyaları (operation_customer_files), ödeme
    durumu (portal_workflow_payment_status) ve indirme sayıları okunuyor,
    İş bilgileri kartının altında "Evrak teslimi" düğmesi çiziliyordu.
    Kayıtlar ve depodaki dosyalar silinmedi; yalnızca arayüz ve ona hizmet
    eden işlemler kalktı. Kalıcı temizlik ayrı onaya bağlı.
  */
  const isMissingSchema = (error: { code?: string; message?: string } | null) =>
    Boolean(error && (["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code ?? "") || /does not exist|schema cache/i.test(error.message ?? "")));
  /* Ekip içi dosyalar: migration (20261013065421) uygulanmadıysa bölüm
     kurulum notu gösterir, sayfa kırılmaz. Önizleme için kısa ömürlü
     imzalı adres (1 saat; kova özel). */
  const ekipKurulumEksik = isMissingSchema(ekipDosyaSonucu.error);
  if (!ekipKurulumEksik && ekipDosyaSonucu.error) throw new Error("Ekip dosyaları okunamadı: " + ekipDosyaSonucu.error.message);
  type EkipDosyaSatiri = { id: string; file_name: string; mime_type: string; size_bytes: number; note: string | null; created_at: string; uploaded_by: string | null; storage_path: string };
  const ekipDosyaSatirlari = (ekipKurulumEksik ? [] : ekipDosyaSonucu.data ?? []) as EkipDosyaSatiri[];
  /*
    WHATSAPP VE POSTALAR BU EKRANDA YOK (07.12.2026, kurum sahibinin
    isteği: müşteri mesajları kartının altında yalnızca "Mesajları aç").
    Eskiden kartta iki düğme daha vardı ve yazışmalar sayfa açılırken
    okunuyordu. İkisi müşteri sayfasında, talep ve sözleşme detayında
    duruyor (crm/musteri-yazismalari.tsx).
  */
  /* Dosyayı yükleyen ve görevi tamamlayan kişilerin adları tek yerden
     (görevi kimin tiklediği satırın altında yazıyor, 13.10.2026).
     Kaynağın neden iki tablo olduğu lib/kisi-adlari.ts'te. */
  const uploaderIds = [
    ...ekipDosyaSatirlari.map((file) => file.uploaded_by),
    ...steps.map((step) => (step.is_completed ? step.completed_by : null)),
    isArchived ? workflow.archived_by : null,
    /* Kayıt geçmişinde "İş oluşturuldu" satırı işi açanın adıyla (08.12.2026; eskiden "Sistem"). */
    workflow.created_by,
    /* Yorum yazarları: Kurum içi yorumlar kartının önizlemesinde ad yazıyor (07.12.2026). */
    /* Kayıt geçmişi bütün yorumları adıyla yazıyor (08.12.2026; eskiden yalnızca kartın son üçü). */
    ...((commentsResult.data ?? []) as Comment[]).map((yorum) => yorum.created_by),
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
  /*
    Kayıt geçmişinin sayfada zaten okunan olayları (kayit-gecmisi.tsx
    activity_logs'u kendisi okuyup bunlarla birleştiriyor). Eskiden
    burada "Son hareketler" için en yeni on olay seçiliyordu.
  */
  const gecmisEkOlaylari: GecmisOlayi[] = [
    { id: `olusturma-${workflow.id}`, at: workflow.created_at, islem: "İş oluşturuldu", kisi: workflow.created_by ? formatPersonName(uploaderNames.get(workflow.created_by) ?? "Ekip üyesi") : null, ayrinti: customerName ? `Müşteri: ${customerName}` : null, tur: "olusturma" },
    ...(devir ? [{ id: `devir-${workflow.id}`, at: devir.created_at, islem: "Operasyona devredildi", kisi: devir.devreden_ad, ayrinti: priorityNames[devir.oncelik] ? `Öncelik: ${priorityNames[devir.oncelik]}` : null, tur: "devir" as const }] : []),
    ...steps.filter((step) => step.completed_at).map((step) => ({ id: `gorev-${step.id}`, at: step.completed_at!, islem: "Görev tamamlandı", kisi: step.completed_by ? formatPersonName(uploaderNames.get(step.completed_by) ?? "Ekip üyesi") : null, ayrinti: step.title, tur: "gorev" as const })),
    ...comments.map((comment) => ({ id: `yorum-${comment.id}`, at: comment.created_at, islem: "Kurum içi yorum eklendi", kisi: formatPersonName(uploaderNames.get(comment.created_by) ?? "Ekip üyesi"), ayrinti: comment.body.length > 90 ? `${comment.body.slice(0, 90)}…` : comment.body, tur: "yorum" as const })),
  ];
  const devirOzeti = devir ? {
    devreden: devir.devreden_ad ? formatPersonName(devir.devreden_ad) : "Bilinmeyen kullanıcı",
    zaman: istanbulDateTime(devir.created_at, { dateStyle: "long", timeStyle: "short" }),
    oncelik: priorityNames[devir.oncelik] ?? devir.oncelik,
    oncelikTon: priorityTones[devir.oncelik] ?? "neutral",
    not: devir.devir_notu,
    yanitlar: devirYanitlariniCoz(devir.yanitlar).map((y) => ({ etiket: y.etiket, metin: devirYanitiMetni(y), bos: y.deger === null || y.deger === "" })),
  } : null;

  /*
    YAZIŞMALAR (03.11.2026). Kanal başına bir düğme (İletişim kartı),
    yazışma ortada açılan pencerede. Önce sütunun içinde sekmeliydi, sonra
    sağdan açılan bir çekmecedeydi; kurum sahibinin çiziminde pencere.
    Okunmamış mesaj pencereyi KENDİLİĞİNDEN açmıyor: rozet düğmede,
    okundu işareti pencere açılınca gidiyor. ?pencere=mesajlar pencereyi açar.
  */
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
  const musteriAdi = customerName === "Kurum içi iş" ? null : customerName;

  /*
    GÖREV SATIRLARI (07.12.2026, iş detayı çizimi). Kart ve çekmece aynı
    satırı çiziyor (gorev-listesi.tsx); tarih ve ad biçimi burada, sunucuda.
  */
  const siradakiIndeks = siradakiGorev ? steps.indexOf(siradakiGorev) : -1;
  const gorevSatirlari: GorevSatiri[] = gorevSatirlariKur(steps, { calisanAdlari: employeeNames, kisiAdlari: uploaderNames, bugun: bugunIstanbul });
  const ozetAraligi = ozetPenceresi(steps.length, siradakiIndeks);
  const ozetSatirlari = gorevSatirlari.slice(ozetAraligi.bas, ozetAraligi.son);
  const GOREV_CEKMECESI_OLAYI = "opd-gorevler-ac";
  /*
    MESAJ VE YORUM ÇEKMECELERİ (07.12.2026). Kartın başlığının sağındaki
    "Mesajları aç · n" / "Yorumları aç · n" ikincil düğmesi kendi
    çekmecesini açıyor (okunmamış rozeti düğmede). Bir ara başlıkta kare
    genişletme simgesi, altta da tam genişlikli hap düğme vardı; ikisi
    aynı işi yaptığından tek düğmeye inildi. Eskiden ikisi de ortada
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
    <main className="crm-page-stack talep opd opd-v3 opd-tek-ekran">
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
          {/* İşler listesine dönüş (10.12.2026, crm/listeye-don.tsx): satır tam sayfa açıyor; çekmecede çizilmez. */}
          <ListeyeDon adres="/panel/operations/isler" etiket="İşler" />
          {satisGorunur && contract?.contract_no ? <small className="panel-kicker">{contract.contract_no} · İŞ</small> : null}
          <h1>{formatSubject(workflow.title)}</h1>
          <p className="opd-bas-meta" id="termin">
            <DurumEtiketi ton={statusTone(workflow.status)}>{isDurumu}</DurumEtiketi>
            <span className="opd-bas-tarih">
              <SimgeTakvim boyut={14} />
              {workflow.due_date ? formatDate(workflow.due_date) : "Termin belirlenmedi"}
            </span>
            {workflow.due_date && !isArchived && workflow.status !== "completed" ? (
              <DurumEtiketi ton={due.tone}>{due.label}</DurumEtiketi>
            ) : null}
            {takip ? (
              <DurumEtiketi ton="neutral" className="opd-takip-cip" title="Bu iş sizin satışınızdan açıldı. Değişiklikleri işin operasyon sorumluları yapar.">Takip · salt okunur</DurumEtiketi>
            ) : null}
          </p>
        </div>
        <div className="talep-bas-eylem">
          {canEditDue ? (
            /*
              TERMİN ÇEKMECESİ (08.12.2026). Sağdan kayan ortak çekmece:
              mevcut tarih seçili, ortak tarih seçici, altta Vazgeç /
              Kaydet. Başarıda kapanır (PanelDrawer varsayılanı), sayfa
              yenilenir ve başlıktaki termin ile kalan gün rozeti yeni
              tarihe göre çizilir. Yalnızca İŞİN terminini yazar
              (setWorkflowDueDate); görev terminleri görev çekmecesinde.
              Eskiden ortada açılan dar bir pencereydi, Kaydet tarih
              kutusunun yanındaydı ve Vazgeç yoktu.
            */
            <PanelDrawer
              triggerClassName={dugmeSinifi({ ek: "opd-bas-termin-dugme" })}
              triggerLabel={workflow.due_date ? "Yeni termin tarihi belirle" : "Termin belirle"}
              title="Termin tarihi"
              description="İşin müşteriye teslim edileceği gün. Görev terminleri Görevler çekmecesinde ayrı düzenlenir."
              kicker={`İŞ · ${formatSubject(workflow.title)}`}
              yerlesim="sag"
              kompakt
            >
              <form className="panel-form kayit-formu opd-termin-cekmece" action={setWorkflowDueDate}>
                <input type="hidden" name="workflow_id" value={workflow.id} />
                <div className="opd-termin-cekmece-govde">
                  <span className="opd-termin-cekmece-etiket" aria-hidden="true">Termin tarihi<b className="req">*</b></span>
                  <TarihSecici key={workflow.due_date ?? "yok"} name="due_date" defaultValue={workflow.due_date ?? ""} min={workflow.start_date ?? undefined} required aria-label="Termin tarihi" />
                  {workflow.due_date ? <p className="opd-termin-cekmece-not">Şu anki termin: <b>{formatDate(workflow.due_date)}</b>{!isArchived && workflow.status !== "completed" ? <> · {due.label}</> : null}</p> : null}
                </div>
                <div className="panel-form-actions kayit-formu-eylem">
                  <VazgecDugmesi />
                  <GonderDugmesi className={dugmeSinifi({})} bekleyenEtiket="Kaydediliyor…">Kaydet</GonderDugmesi>
                </div>
              </form>
            </PanelDrawer>
          ) : null}
          {/* "ArvoLab ile yaz ▾" termin düğmesinin hemen yanında (14.12.2026, arvolab-dugmesi.tsx); lisans yoksa ya da takipçiyse çizilmez. */}
          <Suspense fallback={null}>
            <ArvolabDugmesi organizationId={organizationId} isId={workflow.id} takip={takip} isAdi={formatSubject(workflow.title)}
              musteriBaglantisi={contract?.tracking_code && takipAdresi ? `${takipAdresi}?code=${encodeURIComponent(contract.tracking_code)}` : null} />
          </Suspense>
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
              {/*
                "FOTOĞRAFLAR VE DOSYALAR" MENÜDEN KALDIRILDI (08.12.2026,
                kurum sahibinin isteği). Yalnızca bu menü girişi kalktı:
                telefonun alt çubuğundaki "Fotoğraf" ve kayıtlı dosyalar
                yerinde.
              */}
              {/*
                KAYIT GEÇMİŞİ (08.12.2026): sağdan kayan ortak çekmece,
                başlık sabit, liste çekmece gövdesinde kayar; günlere göre
                gruplu tek akış (kayit-gecmisi.tsx). Eskiden ortada büyük
                bir pencerede iki ayrı liste vardı. ?pencere=kayitlar
                çekmeceyi açık getirir.
              */}
              {/* Takipçide yok: işin kayıt geçmişi işi yürütenlerin (activity_logs_select_operations, 20261208151500). */}
              {!takip ? <PanelDrawer
                triggerClassName="os-menu-item"
                triggerLabel="Kayıt geçmişi"
                title="Kayıt geçmişi"
                description="İşteki hareketler, en yeniden eskiye."
                kicker={`İŞ · ${formatSubject(workflow.title)}`}
                yerlesim="sag"
                kompakt
                baslangicAcik={acilacakPencere === "kayitlar"}
              >
                <Suspense fallback={<p className="opd-empty">Yükleniyor…</p>}>
                  <KayitGecmisi workflowId={workflow.id} ekOlaylar={gecmisEkOlaylari} paraGorunur={satisGorunur} />
                </Suspense>
              </PanelDrawer> : null}
              {/* Sözleşme tutar taşıyor: yalnızca talebin temsilcisi ve yetkili yönetici (satisGorunur, yukarıda). */}
              {contract && satisBaglantisi ? <Link className="os-menu-item" href={`/panel/crm/contracts/${contract.id}`}>Sözleşmeye git</Link> : null}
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
          <DurumEtiketi ton="neutral">Arşivde</DurumEtiketi>
          <span>{formatDate(workflow.archived_at, true)} · {archiverName} · Aktif işler tablosunda görünmez.</span>
        </p>
      ) : null}

      {/*
        TELEFON ÇUBUĞU (13.10.2026; yalnızca telefonda, detail.css).
        Telefonda sayfa tek sütuna iniyor ve müşteri sohbeti en altta
        kalıyordu (390 piksel genişlikte ~6700 piksel aşağıda): sahadaki
        personelin en sık iki işi, mesaja yanıt ve fotoğraf, en uzaktaydı.
        Çubuk ikisini en üste alır; pencereler alttan açılan sayfa.
        07.12.2026: "Mesajlar" düğmesi kalktı — kartın "Mesajları aç"ı
        aynı işi görüyor. Fotoğraf ve Ara kaldı; ⋯ menüsündeki
        "Fotoğraflar ve dosyalar" 08.12.2026'da kaldırıldı, dosyaların
        tek girişi burası (?pencere=dosya da burayı açar).
      */}
      <nav className="opd-telefon" aria-label="Hızlı işlemler">
        {/* Ekip dosyaları işi yürütenlerin; takipçi görmez ve ekleyemez (depo politikası arvo_can_access_workflow). */}
        {!takip ? <PanelModal
          triggerClassName="opd-telefon-btn"
          triggerLabel="Fotoğraf"
          title="Fotoğraflar ve dosyalar"
          description="Sahadan çekilen fotoğrafı ya da belgeyi işe ekleyin; yalnızca ekip görür."
          kicker="OPERASYON"
          boy="genis"
          baslangicAcik={istenenPencere === "dosya"}
        >
          {ekipKurulumEksik ? (
            <p className="opd-pf-banner" data-tone="warning" role="status"><b>Kurulum bekleniyor</b><span>Veritabanı güncellemesi (20261013065421_is_ekip_dosyalari) henüz çalıştırılmadı.</span></p>
          ) : (
            <SahaDosyalari workflowId={workflow.id} organizationId={organizationId} dosyalar={ekipDosyalari} />
          )}
        </PanelModal> : null}
        {opportunity?.contact_phone ? (
          <a className="opd-telefon-btn" href={`tel:${opportunity.contact_phone.replace(/[^\d+]/g, "")}`}>Ara</a>
        ) : null}
      </nav>

      {/*
        İŞ DETAYI: TEK EKRAN (07.12.2026, kurum sahibinin kararı). Dört kart:
        Görevler, İş bilgileri, Müşteri mesajları, Kurum içi yorumlar.
        Masaüstünde dördü birlikte, eşit boyda görünür; sayfa kaymaz, sayfa
        ve kart başlıkları yerinde durur, taşan içerik yalnızca kendi
        kartının gövdesinde (.opd-kart5-govde) kayar. Dar ekranda
        (≤760 px) dört kart tek sütunda alt alta, sayfa parmakla doğal
        kayar (08.12.2026). 07.12–08.12 arasında telefonda üstte bir kart
        seçici vardı ve aynı anda tek kart görünüyordu.
        14.12.2026: dört karta geri dönüldü (kurum sahibinin 7f397dce
        önizlemesindeki İŞ-1004 çizimi). 13–14.12 arasında "Müşteri
        soruları" ve "ArvoLab çalışması" ayrı kartlardı ve düzeni altıya
        çıkarıyordu: sorular Müşteri mesajları çekmecesine ("Müşteriye
        sor"), ArvoLab başlıktaki "ArvoLab ile yaz ▾" düğmesine taşındı.
        Eskiden (v5) sayfa uzuyordu, telefonda dört kart alt alta diziliyordu
        ve İş bilgileri kartının altında "Evrak teslimi" düğmesi vardı (o
        özellik aynı gün kaldırıldı). v4'te (03.11) solda müşteri/iletişim/
        evrak/durum dört küçük kart, sağda boydan boya görev listesi vardı.
      */}
      <div className="opd-duzen-v5">
        <section id="opd-kart-gorevler" className="panel-card opd-kart5 opd-gorevler5" aria-labelledby="opd-gorevler-baslik">
          <header className="opd-kart5-bas">
            <span className="opd-kart5-simge" aria-hidden="true"><SimgeGorevler boyut={16} /></span>
            <h2 id="opd-gorevler-baslik">Görevler</h2>
            <div className="opd-kart5-eylem">
              {!isArchived && !takip && calismaTurleri.length > 1 ? (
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
                kompakt
                baslikEki={mevcutTur ? <span className="opd-gc-tur">{akisYazisi}</span> : undefined}
                title="Görevler"
              >
                {/* İçerik İşler listesinin "Aşamayı güncelle" çekmecesiyle ortak (gorev-cekmecesi.tsx, 08.12.2026). */}
                <GorevCekmecesiIcerik
                  workflow={workflow}
                  steps={steps}
                  satirlar={gorevSatirlari}
                  calisanlar={employees.map((e) => ({ id: e.id, ad: formatPersonName(e.full_name) }))}
                  terminDuzenler={canEditDue && !isArchived}
                  atayabilir={canAssign && !isArchived}
                  saltOkunur={takip}
                />
              </PanelDrawer>
            </div>
          </header>
          <div className="opd-kart5-govde">
            <div className="opd-ilerleme">
              <span><b>{completedCount} / {steps.length}</b> tamamlandı</span>
              <strong>%{progress}</strong>
              <div className="opd-bar" aria-hidden="true"><i style={{ "--p": `${progress}%` } as CSSProperties} /></div>
            </div>
            {steps.length ? (
              <GorevListesi gorunum="ozet" satirlar={ozetSatirlari} workflowId={workflow.id} sutunAgirliklari={gorevSutunAgirliklari(gorevSutunTercihi.genislik)} saltOkunur={takip} />
            ) : (
              <p className="opd-empty">Henüz görev yok. Görevler çalışma türünün listesinden gelir; “Türü değiştir” ile seçilir.</p>
            )}
            {steps.length ? <GorevleriGoster olay={GOREV_CEKMECESI_OLAYI} toplam={steps.length} /> : null}
          </div>
        </section>

        <section id="opd-kart-bilgi" className="panel-card opd-kart5 opd-bilgi5" aria-labelledby="opd-bilgi-baslik">
          <header className="opd-kart5-bas">
            <span className="opd-kart5-simge" aria-hidden="true"><SimgeKatman boyut={16} /></span>
            <h2 id="opd-bilgi-baslik">İş bilgileri</h2>
            <div className="opd-kart5-eylem">
              {/*
                İŞ BİLGİLERİ ÇEKMECESİ (08.12.2026). Kalem ortak çekmeceyi
                açıyor: masaüstünde sağdan, telefonda tam ekran; başlık sabit
                (İş bilgileri + iş adı ve numarası), yalnızca gövde kayar.
                Kapanınca odak kaleme döner, kartların kaydırması ve telefonda
                seçili kart korunur (PanelDrawer). Künye kaydı çekmeceyi
                kapatmaz (basaridaAcikKal): Kaydet/Vazgeç yalnızca o bölüme
                ait. Eskiden ortada açılan bir pencereydi (PanelModal,
                "Müşteri ayrıntıları"); künye ayrı bir pencerede, iletişimle
                birlikte düzenleniyordu.
              */}
              <PanelDrawer
                triggerClassName="os5-kalem"
                triggerLabel="İş bilgileri"
                /* Takipçide çekmece salt okunur: kalem "düzenle" der, genişlet simgesi doğru (08.12.2026). */
                tetik={takip ? <SimgeGenislet boyut={16} /> : <SimgeKalem boyut={16} />}
                yerlesim="sag"
                kompakt
                basaridaAcikKal
                title="İş bilgileri"
                description={formatSubject(workflow.title)}
              >
                <IsBilgileriCekmecesi
                  musteri={{ ad: musteriAdi, telefon: formatPhone(opportunity?.contact_phone) || null, eposta: opportunity?.contact_email || null }}
                  is={{
                    baslangic: workflow.start_date ? formatDate(workflow.start_date) : null,
                    oncelik: priorityNames[workflow.priority] ?? workflow.priority,
                    oncelikTon: priorityTones[workflow.priority] ?? "neutral",
                    tur: akisYazisi,
                    olusturuldu: formatDate(workflow.created_at, true),
                    guncellendi: formatDate(workflow.updated_at, true),
                  }}
                  kunye={{
                    deger: (opportunity?.kunye ?? null) as Kunye | null,
                    opportunityId: contract?.opportunity_id ?? null,
                    workflowId: workflow.id,
                    duzenlenebilir: canEditDue,
                  }}
                  takip={{ kod: contract?.tracking_code ?? null, adres: takipAdresi }}
                  /*
                    BAĞLANTILAR: talep, teklif ve sözleşme ayrı satırlarda;
                    yalnızca satış kaydını görebilene (satisGorunur). Öteki
                    kullanıcıya bölüm hiç gitmiyor (null). İşi olan teklif
                    imzalı sözleşmeden geldiği için arşivdeyse "Kabul
                    edildi" yazılır. Kurum içi işte (sözleşmesiz) tek satır.
                  */
                  baglantilar={!contract ? [{ tur: "Sözleşme", ad: "Bağlı değil", durum: "Kurum içi iş", ton: "neutral", href: null }] : satisGorunur ? [
                    ...(contract.opportunity_id ? [{
                      tur: "Talep",
                      ad: formatSubject(opportunity?.title) || musteriAdi || "Talep",
                      durum: opportunity?.stage ? (requestStageNames[opportunity.stage] ?? opportunity.stage) : "Bilinmiyor",
                      ton: statusTone(opportunity?.stage),
                      href: satisBaglantisi ? `/panel/crm/requests/${contract.opportunity_id}` : null,
                    }] : []),
                    ...(proposal ? [{
                      tur: "Teklif",
                      ad: proposal.proposal_no ?? "Teklif",
                      durum: teklifDurumu,
                      ton: proposal.status === "archived" ? statusTone("accepted") : statusTone(proposal.status),
                      href: satisBaglantisi ? `/panel/crm/proposals/${proposal.id}` : null,
                    }] : []),
                    {
                      tur: "Sözleşme",
                      ad: contract.contract_no ?? "Sözleşme",
                      durum: contractStatusLabel(contract.status),
                      ton: statusTone(contract.status),
                      href: satisBaglantisi ? `/panel/crm/contracts/${contract.id}` : null,
                    },
                  ] : null}
                  devir={devirOzeti}
                />
              </PanelDrawer>
            </div>
          </header>
          <div className="opd-kart5-govde">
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
              {workflow.hizmet_turu ? <div><dt>Hizmet</dt><dd>{workflow.hizmet_turu}</dd></div> : null}
              <div><dt>İş akışı</dt><dd>{akisYazisi}</dd></div>
              {(workflow.hizmet_alanlari ?? []).map((alan) => (
                <div key={alan.alan_id}><dt>{alan.etiket}</dt><dd>{alanDegeriYazisi(alan)}</dd></div>
              ))}
              {ekSorumluIdleri.length ? (
                <div><dt>Ek sorumlu</dt><dd>{ekSorumluIdleri.map((id) => formatPersonName(employeeNames.get(id) ?? "Pasif personel")).join(", ")}</dd></div>
              ) : null}
              {opportunity ? (
                <div><dt>Satış temsilcisi</dt><dd>{opportunity.assigned_employee_id ? formatPersonName(employeeNames.get(opportunity.assigned_employee_id) ?? "Pasif personel") : <em>Atanmamış</em>}</dd></div>
              ) : null}
              <div>
                <dt>Durum</dt>
                <dd>
                  {/* Takipçi durumu görür, değiştiremez (setWorkflowStatus RLS'te 0 satır → "yetkiniz yok"). */}
                  {takip ? <DurumEtiketi ton={statusTone(workflow.status)}>{isDurumu}</DurumEtiketi> : (
                  <AnindaForm action={setWorkflowStatus} className="opd-ff">
                    <input type="hidden" name="workflow_id" value={workflow.id} />
                    {/* Ortak durum seçici (components/durum-secici): iş detayında ince kenarlıklı "kontrol" biçimi (07.12.2026; eskiden hap). */}
                    <DurumSecici name="status" etiket="İş durumu" deger={workflow.status} disabled={isArchived} bicim="kontrol"
                      secenekler={statusOptions.map(([value, label]) => ({ deger: value, etiket: label, ton: statusTone(value) }))} />
                  </AnindaForm>
                  )}
                </dd>
              </div>
              {/*
                TOP KİMDE (08.12.2026): yalnızca seçici; seçili taraf düğmenin
                üstünde yazıyor. Eskiden yanında "Bugünden beri bizde",
                "3 gündür müşteride" gibi bir süre metni vardı: dar kartta
                seçiciyi alt satıra itiyor, Durum seçicisiyle sağ kenar
                hizası bozuluyordu. Bekleme süresi İşler listesinde
                (beklemeOzeti) görünmeye devam ediyor.
              */}
              <div>
                <dt>Top kimde?</dt>
                <dd>
                  {takip ? <DurumEtiketi ton={BEKLEYEN_TARAF_TONLARI[bekleyenTaraf]}>{BEKLEYEN_TARAF_ADLARI[bekleyenTaraf]}</DurumEtiketi> : (
                  <AnindaForm action={setWaitingParty} className="opd-ff">
                    <input type="hidden" name="workflow_id" value={workflow.id} />
                    <DurumSecici name="waiting_party" etiket="Top kimde" deger={bekleyenTaraf} disabled={isArchived} bicim="kontrol"
                      secenekler={BEKLEYEN_TARAFLAR.map((taraf) => ({ deger: taraf, etiket: BEKLEYEN_TARAF_ADLARI[taraf], ton: BEKLEYEN_TARAF_TONLARI[taraf] }))} />
                  </AnindaForm>
                  )}
                </dd>
              </div>
              {/* Müşteri takip portalına girdi mi, kaç kez (20261012131639). */}
              {contract?.tracking_code ? <div><dt>Müşteri portalı</dt><dd><PortalZiyareti contractId={contract.id} /></dd></div> : null}
            </dl>
            {/* Finans özeti (08.12.2026): yalnızca finans tutarlarını görme yetkisi olana. */}
            {contract && finansGorur ? (
              <Suspense fallback={<p className="opd-empty">Finans özeti yükleniyor…</p>}>
                <IsFinansOzeti ctx={panelBaglami} sozlesmeId={contract.id} maliyetGorur={maliyetGorur} />
              </Suspense>
            ) : null}
          </div>
        </section>

        {/*
          MÜŞTERİ MESAJLARI (07.12.2026). Kartta son üç mesajın önizlemesi;
          yazışma ve yanıt sağdan açılan çekmecede (telefonda tam ekran).
          Okundu işareti çekmece AÇILINCA düşüyor (içerik yalnızca açıkken
          çiziliyor), rozet alttaki düğmede, ?pencere=mesajlar çekmeceyi
          açıyor. Eskiden yazışma ortada açılan bir pencereydi.
          WhatsApp ve Postalar düğmeleri kaldırıldı (yukarıdaki not).
          "Mesajları aç · n" başlığın sağında ikincil düğme (07.12.2026);
          eskiden kartın altında tam genişlikli bir haptı ve başlıkta ayrıca
          kare genişletme simgesi vardı — iki düğme aynı işi yapıyordu.
        */}
        <section id="opd-kart-mesaj" className="panel-card opd-kart5 opd-mesaj5" aria-labelledby="opd-mesaj-baslik">
          <header className="opd-kart5-bas">
            <span className="opd-kart5-simge" aria-hidden="true"><SimgeBalon boyut={16} /></span>
            <h2 id="opd-mesaj-baslik">Müşteri mesajları</h2>
            <span className="opd-cip5"><SimgeGoz boyut={13} />Müşteri görür</span>
            <div className="opd-kart5-eylem">
              <KanalDugmesi
                anahtar={`kanal:${workflow.id}:mesaj`}
                etiket={customerMessages.length ? `Mesajları aç · ${customerMessages.length}` : takip ? "Mesajları aç" : "Mesaj yaz"}
                olaylar={okunmamisMesajZamanlari}
                title={musteriAdi ?? "Müşteri mesajları"}
                acmaOlayi={MESAJ_CEKMECESI_OLAYI}
                sinif="panel-secondary opd-kart5-ac"
                simge={<SimgeBalon boyut={15} />}
              />
              <PanelDrawer
                triggerLabel="Müşteri mesajları"
                tetikleyicisiz
                yerlesim="sag"
                acmaOlayi={MESAJ_CEKMECESI_OLAYI}
                baslangicAcik={acilacakPencere === "mesajlar"}
                basaridaAcikKal
                icerikAcikkenCiz
                kompakt
                baslikEki={<span className="opd-cip5"><SimgeGoz boyut={13} />Müşteri görür</span>}
                /*
                  MÜŞTERİYE SOR (14.12.2026). Yapılandırılmış soru formu
                  (şablonlar + serbest soru) mesaj çekmecesinin başlığından
                  açılıyor; gönderilen sorular, bekleyen yanıtlar ve gelen
                  cevaplar sohbetin üstündeki "Müşteri soruları" bölümünde.
                  Eskiden ayrı bir "Müşteri soruları" kartıydı. Takipçi
                  soruları görür, soramaz (soru işlemi de reddediyor).
                */
                baslikEylemi={contract && !takip ? (
                  <SoruGonderCekmecesi sozlesmeId={contract.id} isId={workflow.id} sablonlar={soruSablonlari} hizmetAdi={workflow.hizmet_turu ?? null} musteri={musteriAdi ?? workflow.title} etiket="Müşteriye sor" baslangicAcik={acilacakPencere === "soru"} />
                ) : undefined}
                title={musteriAdi ?? "Müşteri mesajları"}
              >
                <div className="opd-cekmece-sohbet">
                  {contract ? (
                    <details className="opd-msoru msoru-bolum" open={musteriSorulari.some((s) => s.durum !== "yanitlandi") || acilacakPencere === "soru"}>
                      <summary>
                        <span className="opd-msoru-baslik">Müşteri soruları</span>
                        {musteriSorulari.length ? <SoruOzeti sorular={musteriSorulari} /> : <small>Henüz soru yok</small>}
                      </summary>
                      <div className="opd-msoru-liste">
                        <SoruListesi sorular={musteriSorulari} bos={takip ? "Müşteriye soru gönderilmedi." : "Müşteriye soru gönderilmedi. “Müşteriye sor” ile gönderilen soru müşterinin takip ekranında “Sizden beklenenler” altında görünür."} />
                      </div>
                    </details>
                  ) : null}
                  {/* Takipçi okur; okundu işareti ve yanıt işi yürütenin (actions.ts isErisimKipi, 08.12.2026). */}
                  {!takip ? <MarkCustomerMessagesRead workflowId={workflow.id} unread={unreadCustomerMessages} /> : null}
                  <MusteriSohbeti workflowId={workflow.id} messages={customerMessages} customerName={customerName} canReply={Boolean(contract) && !takip} yanitKapaliNedeni={takip ? "Bu işi takip ediyorsunuz; müşteriye yanıtı işin operasyon sorumluları verir." : undefined} bugun={bugunIstanbul} currentUserId={userId} simdi={simdiMs} />
                </div>
              </PanelDrawer>
            </div>
          </header>
          <div className="opd-kart5-govde">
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
          </div>
        </section>

        {/*
          KURUM İÇİ YORUMLAR (07.12.2026). Yorumlar talebin kaydında
          tutuluyor (crm_internal_comments.opportunity_id); sözleşmesi
          olmayan işte yorum yeri yok — eskiden bölüm hiç çizilmiyordu,
          şimdi kart nedenini söylüyor. Yazma ve rozet eskisi gibi pencerede.
        */}
        <section id="opd-kart-yorum" className="panel-card opd-kart5 opd-yorum5" aria-labelledby="opd-yorum-baslik">
          <header className="opd-kart5-bas">
            <span className="opd-kart5-simge" aria-hidden="true"><SimgeKilit boyut={16} /></span>
            <h2 id="opd-yorum-baslik">Kurum içi yorumlar</h2>
            <span className="opd-cip5" data-ton="kurum"><SimgeKilit boyut={13} />Yalnızca ekip görür</span>
            {contract?.opportunity_id ? (
              <div className="opd-kart5-eylem">
                <KanalDugmesi
                  anahtar={`kanal:${workflow.id}:yorum`}
                  etiket={comments.length ? `Yorumları aç · ${comments.length}` : "Yorum ekle"}
                  olaylar={baskalarininYorumlari}
                  varsayilanGorulme={sonYorumum}
                  title="Kurum içi yorumlar"
                  acmaOlayi={YORUM_CEKMECESI_OLAYI}
                  sinif="panel-secondary opd-kart5-ac"
                  simge={<SimgeBalon boyut={15} />}
                />
                <PanelDrawer
                  triggerLabel="Kurum içi yorumlar"
                  tetikleyicisiz
                  yerlesim="sag"
                  acmaOlayi={YORUM_CEKMECESI_OLAYI}
                  basaridaAcikKal
                  icerikAcikkenCiz
                  kompakt
                  baslikEki={<span className="opd-cip5" data-ton="kurum"><SimgeKilit boyut={13} />Yalnızca ekip görür</span>}
                  title="Kurum içi yorumlar"
                >
                  <div className="opd-cekmece-yorum">
                    <InternalComments opportunityId={contract.opportunity_id} contextType="operation" contextId={workflow.id} gorunum="cekmece" />
                  </div>
                </PanelDrawer>
              </div>
            ) : null}
          </header>
          <div className="opd-kart5-govde">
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
              </>
            ) : (
              <p className="opd-empty">Bu iş bir talebe bağlı değil; kurum içi yorumlar talebin kaydında tutulur.</p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
