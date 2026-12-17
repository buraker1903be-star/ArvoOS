import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { kayitTakipleri } from "../../takip/takip-sunucu";
import { simdi as simdiAn } from "../../../os/genel-bakis";
import Link from "next/link";
import { kimlikMi } from "@/lib/kimlik";
import { Suspense } from "react";
import { statusTone } from "@/lib/status-tone";
import { belgeGonderimYolu } from "@/lib/belge-gonderim-yolu";
import { arvoKurumuMu } from "@/lib/arvo-kurumu";
import { getWhatsappStatus } from "@/lib/whatsapp-status";
import { BelgeMetniDugmesi } from "../../belge-metni-dugmesi";
import { waMeAdresi } from "@/lib/wa-me";
import { SOZLESME_ADIMLARI, sozlesmeAdimi } from "@/lib/sozlesme-asamalari";
import { AbonelikAlanlari } from "./abonelik-alanlari";
import { WhatsappGonderDugmesi } from "../../whatsapp-gonder-dugmesi";
import { ShareSendLink } from "../../share-send-link";
import { ResmiBilgiUyarisi } from "../../resmi-bilgi-uyarisi";
import { formatPhone } from "@/lib/format-phone";
import { workflowStatusNames } from "../../../operations/ops-shared";
import { istanbulDateTime, todayInIstanbul } from "@/lib/istanbul-date";
import type { TaksitDurumu } from "@/lib/taksit-dagitimi";
import { cariTaksitSonuclari, taksitDurumu as taksitDurumuCoz } from "../taksit-durumu";
import { formatSubject } from "@/lib/table-format";
import { proposalStatusLabel } from "../../status-labels";
import { teklifGrubu, TEKLIF_GRUP_ADLARI } from "@/lib/teklif-grubu";
import { CONTRACT_STATUS_LABELS as labels } from "../../status-labels";
import { resolvePublicHost } from "@/lib/public-host";
import { formatPersonName } from "@/lib/format-name";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { sozlesmeBolumunuKaydet, updateContract } from "../../contract-actions";
import { sozlesmeLinkiOlustur } from "../../sozlesme-gonderim-actions";
import { gonderimKanallari, gonderimKontrolu } from "@/lib/sozlesme-gonderim";
import { GonderimKontrolleri } from "./gonderim-kontrolleri";
import { OlayDugmesi } from "../../kayit-menusu/kayit-islem-dugmesi";
import { Dugme } from "../../../components/ui";
import { PanelDrawer } from "../../../components/panel-drawer";
import { ContractPaymentPlanForm } from "../../contract-payment-plan-form";
import { ContractWorkPlanForm } from "../../contract-work-plan-form";
import { ContractAddendumForm, type AddendumInstallment } from "../../contract-addendum-form";
import { cancelContractAddendum, replyContractMessage, setTrackingBeforeSignature } from "../../contract-plan-actions";
import { normalizePaymentSchedule } from "@/lib/payment-schedule";
import { aciklamaGoster } from "@/lib/odeme-plani";
import { ADDENDUM_STATUS_LABELS, normalizeAddenda, normalizeWorkPlan } from "@/lib/work-plan";
import { contractMessages, organizationBrandName } from "@/lib/customer-message-templates";
import { RecordHistory } from "../../record-history";
import { PanelModal } from "../../../components/panel-modal";
import "../../request-page.css";
import "../../crm.css";
import "../../kayit-detay/kayit-detay.css";
import "../../../components/kayit-formu.css";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { modulGerek } from "@/lib/modul-kapisi";
import { InternalComments } from "../../internal-comments";
import { HizmetTuruOnerileri } from "../../hizmet-turu-onerileri";
import { PortalZiyareti } from "../../portal-ziyareti";
import { SozlesmeMaddeleri } from "./sozlesme-maddeleri";
import { KopyalaDugmesi } from "../../../accounts/kopyala-dugmesi";
import { doluAlanlar, type Kunye } from "@/lib/musteri-kunyesi";
import { liraYazisi } from "@/lib/turkish-amount";
import { DetayKabugu } from "../../kayit-detay/detay/detay-kabugu";
import { Bolum, Satirlar } from "../../kayit-detay/detay/bolum";
import { BolumCekmecesi } from "../../kayit-detay/detay/bolum-cekmecesi";
import { BilgiSeridi, YanKart, YanMusteri, YanTakip } from "../../kayit-detay/detay/yan-panel";
import { CEKMECE_ISARETI } from "@/lib/arayuz/kayit-acilisi";
import { KayitMenusu } from "../../kayit-menusu/kayit-menusu";
import { KayitIslemleri } from "../../kayit-menusu/kayit-islemleri";
import { kayitIslemOlayi, SOZLESME_GONDER_OLAYI, type KayitOzeti } from "../../kayit-menusu/tipler";
import { sozlesmeEylemleri } from "@/lib/crm-kayit-eylemleri";
import { SOZLESME_BOLUMLERI, sozlesmeBolumuDuzenlenebilir, type SozlesmeBolumu } from "@/lib/crm-bolumler/sozlesme";
import { gunEkle } from "@/lib/crm-takip";
import "./sozlesme-detay.css";
import { OperasyonaAktar, type DevirHizmeti } from "./operasyona-aktar";
import { talepDocentlikOzeti } from "@/lib/docentlik/erisim";
import { akisSecimi, akisVerisiOku } from "@/lib/is-akisi-oku";
import type { AlanYaniti } from "@/lib/is-akisi";
import { isErisimKipi } from "@/lib/is-takibi";
import { devirAlanTuruMu, type DevirAlani } from "@/lib/operasyon-devri";
import { hizmetSablonlariniOku, sozlesmeSorulariniOku } from "@/lib/musteri-sorulari-oku";
import { SoruGonderCekmecesi, SoruListesi, SoruOzeti } from "../../../components/musteri-sorulari";
import { arsivBelgeAdresi } from "@/lib/arsiv-adresleri";

/*
  SÖZLEŞME DETAYI (2026-10): talep ve teklif detayıyla aynı üç sütun.

  Üstte sözleşme no, başlık, durumuna göre asıl işlem (taslakta "İmzaya
  gönder", iş akışı açıldıysa "İşe git") ve "⋯" menüsü; altında aşama
  çizgisi. Solda müşteri, imza bağlantısı ve takip kodu; ortada tutar,
  tarihler, kapsam, iş planı ve ödeme takvimi; sağda müşteri mesajları,
  yorumlar ve kayıt geçmişi.

  Eskiden bağlantı kartı en üstte ayrı duruyor, on bir işlem düğmesi
  10 alanlık tablonun altında yan yana diziliyor, mesajlar ve kayıt
  geçmişi sayfanın en altındaydı.
*/

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ islem?: string; sekme?: string; _kayit_cekmece?: string }> };
const money = (value: number, currency: string) => new Intl.NumberFormat("tr-TR", { style: "currency", currency }).format(value / 100);
// dilim-tamam: due_date bir GÜN (date sütunu), an değil — dilim eklense de aynı günü yazar.
const date = (value: string | null) => value ? new Date(value).toLocaleDateString("tr-TR") : "—";
/* Dilim şart: last_viewed_at ve created_at birer AN. Dilimsiz
   biçimlendirilince sunucunun UTC'si yazılıyor ve Türkiye'de gece
   00:00–03:00 arasında olan her şey bir önceki güne düşüyor. */
const tarih = (value: string | null) =>
  value ? istanbulDateTime(value, { day: "numeric", month: "long", year: "numeric" }) : null;
/* Olay tarihi uzun ve günlü ("27 Ekim 2026 Salı"): imzaya gönderim, imza ve son görüntüleme birer AN, dilim şart. */
const uzunTarih = (value: string) => istanbulDateTime(value, { day: "numeric", month: "long", year: "numeric", weekday: "long" });
const dateTime = (value: string | null) => value ? new Date(value).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" }) : "—";
// Ek protokol rozet tonu: bekleyen sarı, onaylı yeşil, değişiklik talebi turuncu, geri çekilen gri.
const ADDENDUM_TONES: Record<string, string> = { sent: "pending", accepted: "accepted", rejected: "blocked", cancelled: "archived" };
// Taksit durumu cari dökümünden türetiliyor (lib/taksit-dagitimi.ts).
const TAKSIT_ADLARI: Record<TaksitDurumu, string> = { odendi: "Ödendi", kismi: "Kısmen ödendi", bekliyor: "Bekliyor", gecikti: "Gecikti", iptal: "İptal" };

export default async function ContractDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  /* Listenin dişli menüsündeki "Düzenle": müşteri ve fatura bilgileri çekmecesi açık gelir. */
  const sorgu = await searchParams;
  const { islem, sekme } = sorgu;
  /* Panel içi kayıt açılışı (app/panel/@kayit): sayfa geniş çekmecede, başlık çekmecenin başlığı (DetayKabugu `cekmecede`). Doğrudan adres tam sayfadır. */
  const cekmecede = sorgu[CEKMECE_ISARETI] === "1";
  /* Bozuk/kırpılmış kimlik "kayıt yok"tur: Postgres uuid olmayan değeri
     22P02 ile reddediyor ve sayfa onu çökme ekranına çeviriyordu. */
  if (!kimlikMi(id)) notFound();
  const { supabase, membership, modules, organization, izin, userId } = await getPanelContext();
  modulGerek(modules, "crm");
  const { data, error } = await supabase
    .from("crm_contracts")
    .select("id,contract_no,title,scope,amount,currency,payment_plan,payment_plan_type,start_date,due_date,status,created_at,sent_at,first_viewed_at,last_viewed_at,view_count,share_token,signed_name,signed_at,workflow_id,tracking_code,customer_address,customer_tax_number,customer_tax_office,subscription_intent,opportunity_id,payment_schedule,payment_plan_id,party_id,imza_son_tarihi,updated_at,crm_proposals(id,proposal_no,status,archive_reason,payment_schedule),crm_opportunities!inner(id,customer_name,contact_email,contact_phone,title,assigned_employee_id,request_details)")
    .eq("id", id).eq("organization_id", membership.organization_id).maybeSingle();
  if (error) throw new Error("Sözleşme bilgileri okunamadı: " + error.message);
  if (!data) notFound();
  const customer = Array.isArray(data.crm_opportunities) ? data.crm_opportunities[0] : data.crm_opportunities;
  let representative: string | null = null;
  if (customer?.assigned_employee_id) {
    const { data: employee } = await supabase.from("hr_employees").select("full_name").eq("id", customer.assigned_employee_id).eq("organization_id", membership.organization_id).maybeSingle();
    representative = employee?.full_name ?? "Pasif personel";
  }
  const locked = ["signed", "completed", "rejected", "cancelled"].includes(data.status);
  const signed = ["signed", "completed"].includes(data.status);

  // İş planı ve ek protokoller ayrı okunur: migration (20260914090000)
  // uygulanmadıysa sayfa eskisi gibi açılır, yalnızca bu bölüm gizlenir.
  const [workPlanResult, addendaResult, installmentResult, messagesResult, trackingFlagResult] = await Promise.all([
    supabase.from("crm_contracts").select("work_plan").eq("id", id).eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.from("crm_contract_addenda").select("id,addendum_no,work_plan,payment_dates,note,status,created_at,responded_at,responder_name,responder_ip,responder_user_agent,response_note").eq("contract_id", id).eq("organization_id", membership.organization_id).order("addendum_no", { ascending: true }),
    data.payment_plan_id
      ? supabase.from("payment_installments").select("installment_no,due_date,amount,status").eq("payment_plan_id", data.payment_plan_id).eq("organization_id", membership.organization_id).order("installment_no", { ascending: true })
      : Promise.resolve({ data: [] as { installment_no: number; due_date: string | null; amount: number; status: string | null }[] }),
    supabase.from("customer_file_messages").select("id,sender_type,sender_name,body,created_at,read_at").eq("contract_id", id).eq("organization_id", membership.organization_id).order("created_at", { ascending: true }).limit(200),
    supabase.from("crm_contracts").select("tracking_open_before_signature").eq("id", id).eq("organization_id", membership.organization_id).maybeSingle(),
  ]);
  const customerMessages = (messagesResult.data ?? []) as { id: string; sender_type: "customer" | "staff"; sender_name: string; body: string; created_at: string; read_at: string | null }[];
  const messagingOpen = !["rejected", "cancelled"].includes(data.status);
  // İmza öncesi takip sözleşme bazında açılır (varsayılan kapalı); imzalıda hep açık.
  // Ayar okunamazsa (migration yok) eski davranış: düğme gösterilmez.
  const trackingToggleable = !trackingFlagResult.error && ["draft", "sent"].includes(data.status);
  const trackingOpen = signed || Boolean((trackingFlagResult.data as { tracking_open_before_signature?: boolean } | null)?.tracking_open_before_signature);
  const planFeature = !workPlanResult.error && !addendaResult.error;
  const proposalJoin = Array.isArray(data.crm_proposals) ? data.crm_proposals[0] : data.crm_proposals;
  const storedSchedule = normalizePaymentSchedule(data.payment_schedule ?? proposalJoin?.payment_schedule ?? []);
  const contractWorkPlan = normalizeWorkPlan(workPlanResult.data?.work_plan);
  const addenda = normalizeAddenda(addendaResult.data);
  const acceptedPlan = [...addenda].reverse().find((addendum) => addendum.status === "accepted" && addendum.work_plan.length);
  const currentPlan = acceptedPlan?.work_plan ?? contractWorkPlan;
  const pendingAddendum = addenda.find((addendum) => addendum.status === "sent");
  const installments: AddendumInstallment[] = ((installmentResult.data ?? []) as { installment_no: number; due_date: string | null; amount: number; status: string | null }[]).map((row) => {
    const item = storedSchedule.find((scheduleItem) => scheduleItem.sequence === row.installment_no);
    return { sequence: row.installment_no, label: String(item?.label ?? ""), amount: Number(row.amount), due_date: row.due_date, trigger: item?.trigger || null, status: row.status };
  });
  /* ÖDEME ÖZETİ: kaç taksitin ve ne kadarının ödendiği, vadesi geçen.
     Kural ortak yardımcıda (../taksit-durumu.ts): yaşam döngüsü sayfası
     da aynı sonucu gösteriyor. */
  const bugunAnahtari = todayInIstanbul();
  const taksitSonucu = installments.length ? await cariTaksitSonuclari(supabase, membership.organization_id, data, bugunAnahtari) : null;
  const taksitDurumu = (row: AddendumInstallment) => taksitDurumuCoz({ no: row.sequence, amount: row.amount, status: row.status, due_date: row.due_date }, taksitSonucu, bugunAnahtari);
  const odenenTutar = installments.reduce((sum, row) => sum + taksitDurumu(row).odenen, 0);
  const taksitToplami = installments.reduce((sum, row) => sum + row.amount, 0);
  /*
    BAĞLANTILAR (teklif detayıyla eşitleme): talep, kaynak teklif ve iş.
    İşin durumu ve ilerlemesi ayrı okunur; okunamazsa (yetki, RLS) yalnızca
    bağlantı gösterilir.
  */
  /*
    İŞE BAĞLANTI KİPE GÖRE (08.12.2026, 20261208151500). Satış temsilcisi
    kendi satışından açılan işi salt okunur takip ediyor: bağlantı
    "Operasyon işini takip et". İşi yürüten (yönetici, sorumlu) "İşe git"
    görür. İşe erişimi olmayana bağlantı çizilmez; eskiden herkese
    "İşe git" çiziliyor, temsilci tıklayınca 404 alıyordu.
  */
  const [{ data: isData }, isKipi] = data.workflow_id
    ? await Promise.all([
      supabase.from("operation_workflows").select("id,status,assigned_employee_id,operation_steps(is_completed),operation_workflow_assignees(employee_id)").eq("id", data.workflow_id).eq("organization_id", membership.organization_id).maybeSingle(),
      isErisimKipi(supabase, data.workflow_id),
    ])
    : [{ data: null }, null];
  const isBaglantisi = data.workflow_id && isKipi ? `/panel/operations/${data.workflow_id}` : null;
  const is = isData as { id: string; status: string; assigned_employee_id: string | null; operation_steps: { is_completed: boolean }[] | null; operation_workflow_assignees: { employee_id: string }[] | null } | null;
  /*
    Operasyon sorumluları (03.11.2026, müşteri kartında). Satış personeli
    işi göremiyorsa (RLS) satır hiç çizilmez; ad okunamazsa da öyle —
    "atanmamış" yazmak yanlış olurdu.
  */
  const operasyonKimlikleri = [is?.assigned_employee_id, ...(is?.operation_workflow_assignees ?? []).map((a) => a.employee_id)].filter((k): k is string => Boolean(k));
  // hata-tamam: yalnızca ad; okunamazsa satır çizilmiyor
  const { data: operasyonAdlari } = operasyonKimlikleri.length
    ? await supabase.from("hr_employees").select("id,full_name").eq("organization_id", membership.organization_id).in("id", operasyonKimlikleri)
    : { data: [] as { id: string; full_name: string }[] };
  const operasyonAdi = new Map(((operasyonAdlari ?? []) as { id: string; full_name: string }[]).map((e) => [e.id, formatPersonName(e.full_name)]));
  const operasyonSorumlusu = is?.assigned_employee_id ? operasyonAdi.get(is.assigned_employee_id) ?? null : null;
  const ekOperasyon = (is?.operation_workflow_assignees ?? []).map((a) => operasyonAdi.get(a.employee_id)).filter(Boolean).join(", ");
  const isAdimlari = is?.operation_steps ?? [];
  const isIlerleme = isAdimlari.length ? Math.round((isAdimlari.filter((a) => a.is_completed).length / isAdimlari.length) * 100) : null;
  const kaynakTeklif = proposalJoin as { id?: string; proposal_no?: string; status?: string; archive_reason?: string | null } | null;
  const gecikenTaksit = installments.filter((row) => taksitDurumu(row).durum === "gecikti").length;
  const paymentRows = installments.length
    ? installments.map((row) => ({ sequence: row.sequence, label: row.label, amount: row.amount, when: date(row.due_date), status: TAKSIT_ADLARI[taksitDurumu(row).durum] + (taksitDurumu(row).durum !== "odendi" && taksitDurumu(row).odenen > 0 ? ` (${money(taksitDurumu(row).odenen, data.currency)} ödendi)` : ""), missing: false }))
    : storedSchedule.map((row) => ({ sequence: row.sequence, label: row.label, amount: row.amount, when: row.due_date ? date(row.due_date) : row.trigger || "Tarih ve koşul yok", status: null, missing: !row.due_date && !row.trigger }));
  /* Kendi numarasını bağlamamış kurumda eski usul sürüyor: sözleşmeyi
     Arvo'nun numarasından yollamak, müşteriye tanımadığı bir numaradan
     imza bağlantısı göndermek olurdu. */
  // Abonelik alanları yalnızca Arvo'nun kendi kurumunda çiziliyor.
  const arvoKurumu = await arvoKurumuMu(supabase, membership.organization_id);

  const waDurum = await getWhatsappStatus(membership.organization_id);
  const gonderimYolu = belgeGonderimYolu({
    kendiNumarasiBagli: waDurum.connected && waDurum.status !== "disabled",
    arvoKurumu,
  });

  const publicHost = await resolvePublicHost(supabase, membership.organization_id);
  // Sözleşme bağlantısı token'ı sabit; bir kez üretildikten sonra
  // kalıcı gösteriliyor (teklif detayıyla aynı davranış).
  const shareUrl = data.share_token
    ? `https://${publicHost}/sozlesme/${data.share_token}`
    : "";
  const brandName = organizationBrandName({
    slug: organization.slug,
    displayName: organization.display_name,
    legalName: organization.name,
  });
  const musteri: string = formatPersonName(customer?.customer_name) || customer?.customer_name || "Müşteri";
  /* Kaydın açık hatırlatıcıları (RLS: kendi hatırlatıcıları; yönetici kurumunkileri). */
  const takipAni = new Date(simdiAn());
  const acikTakipler = await kayitTakipleri(supabase, membership.organization_id, "sozlesme", data.id);

  /* Müşteriyle yazışmalar (WhatsApp ve Postalar sekmeleri): talep detayı ve
     müşteri sayfasıyla aynı kural (../../musteri-yazismalari.tsx). Posta
     sözleşmenin talebine bağlı ya da müşterinin adresiyle eşleşenler. */
  /* Postalar ve WhatsApp detaydan çıktı (02.12.2026, kurum sahibinin kararı); yorumlar ortak iskeletin Yorumlar sekmesinde. */
  const [hizmetTurleri] = await Promise.all([
    // Düzenleme formundaki hizmet türü önerileri (Ayarlar → Hizmet türleri).
    kurumHizmetTurleri(supabase, membership.organization_id),
  ]);
  const messages = shareUrl
    ? contractMessages({
        organizationName: brandName,
        customerName: formatPersonName(customer?.customer_name),
        documentNo: data.contract_no,
        title: data.title,
        formattedAmount: money(Number(data.amount), data.currency || "TRY"),
        url: shareUrl,
      })
    : null;
  /* Üçüncü katman: imzaya gönderme artık sunucuda da anahtara bağlı
     (sozlesme-gonderim-actions.ts). Yetkisi olmayana düğme
     gösterip sunucuda reddetmek, hatayı tıklamadan önce söylememek
     demek. */
  const imzayaGonderir = izin("crm.sozlesme.yonet");
  /*
    OPERASYONA DEVİR (08.12.2026). İmza artık iş açmıyor: imzalı ve işi
    olmayan sözleşme "operasyona devir bekliyor". Devri talebin satış
    temsilcisi ya da sözleşme yetkisi olan yönetici yapar (sunucu ve
    veritabanı aynı kuralı uyguluyor; devir-actions.ts). Kurumda Operasyon
    modülü kapalıysa iş açılacak yer yok, düğme de yok.
  */
  const devirBekliyor = data.status === "signed" && !data.workflow_id;
  const operasyonVar = modules.some((m) => m.code === "operations");
  const [{ data: benData }, devirVerisi] = await Promise.all([
    devirBekliyor ? supabase.from("hr_employees").select("id").eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle() : Promise.resolve({ data: null }),
    devirBekliyor && operasyonVar
      ? Promise.all([
          supabase.from("operasyon_devir_alanlari").select("id,etiket,tur,zorunlu,sira").eq("organization_id", membership.organization_id).eq("aktif", true).order("sira").order("created_at"),
          supabase.from("hr_employees").select("id,full_name,job_title").eq("organization_id", membership.organization_id).eq("employment_status", "active").order("full_name"),
          // Hizmet ve yanıtlar yalnızca devir için okunur: sütun 20261213102346'dan önce yok, sözleşme sayfası onsuz da açılsın.
          supabase.from("crm_opportunities").select("step_template_set,hizmet_alanlari,request_details").eq("id", data.opportunity_id).eq("organization_id", membership.organization_id).maybeSingle(),
          akisVerisiOku(supabase, membership.organization_id),
        ])
      : Promise.resolve(null),
  ]);
  const devredebilir = devirBekliyor && operasyonVar && (imzayaGonderir || Boolean((benData as { id: string } | null)?.id && (benData as { id: string }).id === customer?.assigned_employee_id));
  if (devirVerisi?.[0].error) throw new Error("Devir formu okunamadı: " + devirVerisi[0].error.message);
  if (devirVerisi?.[1].error) throw new Error("Personel listesi okunamadı: " + devirVerisi[1].error.message);
  const devirAlanlari = ((devirVerisi?.[0].data ?? []) as { id: string; etiket: string; tur: string; zorunlu: boolean; sira: number }[]).filter((a): a is DevirAlani => devirAlanTuruMu(a.tur));
  const devirCalisanlari = ((devirVerisi?.[1].data ?? []) as { id: string; full_name: string; job_title: string | null }[]).map((c) => ({ id: c.id, ad: c.full_name, unvan: c.job_title }));
  /*
    Talepteki hizmet devirle işe geçer (20261213102346); akış seçimi Yeni iş
    formuyla aynı kural (akisSec). Okunamayan parça çekmeceyi kapatmaz ama
    yutulmaz: hizmet satırı okunamazsa sayfa hata verir (öteki devir
    okumalarıyla aynı), akış verisi okunamazsa "yayında" sayılmaz ve uyarı çıkar.
  */
  if (devirVerisi?.[2].error) throw new Error("Talebin hizmeti okunamadı: " + devirVerisi[2].error.message);
  const devirFirsati = (devirVerisi?.[2].data ?? null) as { step_template_set: string | null; hizmet_alanlari: AlanYaniti[] | null; request_details: { service_type?: string } | null } | null;
  const devirHizmetAdi = (devirFirsati?.request_details?.service_type ?? "").trim().slice(0, 120);
  const devirAkis = devirVerisi?.[3] ?? null;
  const devirHizmeti: DevirHizmeti | null = devirFirsati && devirAkis && devirHizmetAdi.length >= 2 ? (() => {
    const secim = akisSecimi(devirAkis, devirHizmetAdi, devirFirsati.step_template_set);
    const ad = secim.akisAdi ?? secim.tur ?? "";
    const akisYazisi = secim.hizmetAkisi
      ? secim.yayinda ? `${ad} · ${devirAkis.sonSurumler[secim.tur ?? ""]}. sürüm (son yayımlanan)` : `${ad} · yayımlanmadı`
      : `Hizmete bağlı akış yok · ${secim.akisAdi ? `çalışma türü: ${secim.akisAdi}` : "öntanımlı çalışma türü"}`;
    return { ad: devirHizmetAdi, akisYazisi, yanitlar: Array.isArray(devirFirsati.hizmet_alanlari) ? devirFirsati.hizmet_alanlari : [], engel: secim.engel };
  })() : null;
  /*
    MÜŞTERİ SORULARI (13.12.2026, 20261213191828). İmzalı sözleşmeden
    satış sorumlusu müşteriye soru gönderir; cevaplar burada, devir
    çekmecesinde ve işte görünür. İş açıldıktan sonra soruyu işin
    operasyon sorumlusu iş detayından sorar (burada yalnızca okunur).
    Gönderme kuralı devirle aynı: talebin temsilcisi ya da sözleşme yetkisi.
  */
  const sorularAcik = signed;
  const soruGonderebilir = devirBekliyor && (imzayaGonderir || Boolean((benData as { id: string } | null)?.id && (benData as { id: string }).id === customer?.assigned_employee_id));
  const soruHizmeti = String(customer?.request_details?.service_type ?? "").trim() || null;
  const [musteriSorulari, soruSablonlari] = sorularAcik
    ? await Promise.all([
        sozlesmeSorulariniOku(supabase, membership.organization_id, data.id),
        soruGonderebilir ? hizmetSablonlariniOku(supabase, membership.organization_id, soruHizmeti) : Promise.resolve([]),
      ])
    : [[], []];
  /*
    DOÇENTLİK ÖN DEĞERLENDİRMESİ (13.12.2026). Talebe teslim edilmiş bir
    doçentlik formu varsa devir çekmecesi özetini gösterir: işi devralan
    uzman, satışçının adaya söylediği ön puanı ve kendi onaylı puanının
    ayrı tutulduğunu devirden önce görür. Yalnızca devredilebilirken okunur.
  */
  const docentlikOzeti = devredebilir ? await talepDocentlikOzeti(supabase, membership.organization_id, data.opportunity_id) : null;
  const { adim, kapanis } = sozlesmeAdimi({ status: data.status, view_count: data.view_count, workflow_id: data.workflow_id });
  const trackingUrl = `https://${publicHost}/takip`;
  const takipMetni = `Merhaba ${customer?.customer_name ?? ""},\n\n${brandName} üzerinden yürütülen dosyanızın güncel durumunu aşağıdaki bağlantıdan takip edebilirsiniz:\n\n${trackingUrl}\n\nTakip Kodunuz: ${data.tracking_code}\n\nBağlantıyı açtıktan sonra 6 haneli takip kodunuzu girerek dosyanızın mevcut durumunu görüntüleyebilirsiniz.\n\n${brandName}`;
  /*
    TASLAK → LİNK → GÖNDERİM (02.12.2026, lib/sozlesme-gonderim.ts).
    Eskiden başlıkta tek "İmzaya gönder" vardı: bağlantıyı üretip durumu
    aynı anda "Gönderildi"ye alıyordu. Artık taslakta önce "Sözleşme
    linki oluştur" (yalnızca bağlantı), bağlantı hazırsa "Müşteriye gönder"
    (kontroller ve son onay; gonderim-kontrolleri.tsx).
  */
  const taslakGonderilebilir = data.status === "draft" && !data.workflow_id && imzayaGonderir;
  const linkOlustur = (
    <form action={sozlesmeLinkiOlustur}>
      <input type="hidden" name="contract_id" value={data.id} />
      <Dugme type="submit">Sözleşme linki oluştur</Dugme>
    </form>
  );


  /* İş termin tarihine kalan gün; iki gün anahtarı da UTC gece yarısına sabitli (saat dilimi kaymaz). */
  const imzaKalan = !locked && data.imza_son_tarihi ? Math.round((Date.parse(`${data.imza_son_tarihi}T00:00:00Z`) - Date.parse(`${bugunAnahtari}T00:00:00Z`)) / 86400000) : null;
  /*
    Başlangıç = imza günü (03.11.2026, kurum sahibinin kararı; imza işlevi işi
    boş başlangıçta o gün başlatıyor). Elle girilmiş eski tarih varsa o geçerli.
    İmzadan önce süre gösterilmez: başlangıç henüz belli değil.
  */
  const baslangicGunu = data.start_date ?? (data.signed_at ? todayInIstanbul(new Date(data.signed_at)) : null);
  const sureGun = baslangicGunu && data.due_date ? Math.round((Date.parse(`${data.due_date}T00:00:00Z`) - Date.parse(`${baslangicGunu}T00:00:00Z`)) / 86400000) : null;
  const terminKalan = data.due_date ? Math.round((Date.parse(`${data.due_date}T00:00:00Z`) - Date.parse(`${bugunAnahtari}T00:00:00Z`)) / 86400000) : null;
  const kunyeSatirlari = doluAlanlar((customer?.request_details ?? {}) as Kunye);
  /*
    İki düzenleme penceresi aynı sunucu işlemini (updateContract) çağırıyor;
    işlem bütün alanları okuyor. Pencerede olmayan bölümün değerleri burada
    GİZLİ alanla taşınıyor, yoksa boş gelen alan kaydı silerdi (ör. müşteri
    penceresinden kaydedince teslim tarihi düşerdi).
  */
  const gizliDegerler: Record<"sozlesme" | "musteri", [string, string][]> = {
    sozlesme: [["title", data.title ?? ""], ["scope", data.scope ?? ""], ["amount", liraYazisi(data.amount)], ["payment_plan", data.payment_plan ?? ""], ["start_date", data.start_date ?? ""], ["due_date", data.due_date ?? ""]],
    musteri: [
      ["customer_name", customer?.customer_name ?? ""], ["contact_phone", customer?.contact_phone ?? ""], ["contact_email", customer?.contact_email ?? ""],
      ["service_type", String(customer?.request_details?.service_type ?? "")], ["academic_level", String(customer?.request_details?.academic_level ?? "")],
      ["university", String(customer?.request_details?.university ?? "")], ["department", String(customer?.request_details?.department ?? "")],
      ["customer_address", data.customer_address ?? ""], ["customer_tax_number", data.customer_tax_number ?? ""], ["customer_tax_office", data.customer_tax_office ?? ""],
    ],
  };
  const gizliAlanlar = (haric: "hizmet" | "musteri" | "termin") => {
    /* Hizmet penceresinde teslim tarihi (termin kartı) ve ödeme planı açıklaması yok; açıklama
       03.11.2026'da kurum sahibinin isteğiyle formdan kalktı (taksitler ödeme planı kartında), değeri korunuyor.
       Başlangıç tarihi de kalktı: iş operasyona devir günü başlar (operasyona_devret boş başlangıçta current_date yazıyor; 08.12.2026'ya kadar imza günüydü);
       eski sözleşmelerde girilmiş tarih korunuyor. */
    const satirlar = haric === "hizmet" ? [...gizliDegerler.musteri, ...gizliDegerler.sozlesme.filter(([ad]) => ad === "due_date" || ad === "payment_plan" || ad === "start_date")]
      : haric === "musteri" ? gizliDegerler.sozlesme
      : [...gizliDegerler.musteri, ...gizliDegerler.sozlesme.filter(([ad]) => ad !== "due_date")];
    return <>{satirlar.map(([ad, deger]) => <input key={ad} type="hidden" name={ad} value={deger} />)}</>;
  };


  /*
    DETAY DÜZENİ (02.12.2026, onaylı Sözleşme Detayı): ortak iskelet
    (kayit-detay/detay/). Dişli listedekiyle aynı kaynaktan
    (lib/crm-kayit-eylemleri.ts); dört bölüm kendi çekmecesiyle
    düzenleniyor (lib/crm-bolumler/sozlesme.ts → sozlesmeBolumunuKaydet).

    Eskiden sayfaya özel kartlar ve ortada açılan pencereler vardı. Yerleri:
      • Hizmet ve ücret → "Sözleşme kapsamı" bölümü (tutar dahil)
      • Ödeme planı, İş planı, Termin → kendi bölümleri (iş planı + termin tek bölüm)
      • İmza son tarihi (başlıktaki kutu) → "İmza durumu" bölümünün kalemi
      • Müşteri bilgilerini düzenle → dişli → Düzenle (müşteri ve fatura)
      • Müşteri ayrıntıları, Sözleşme maddeleri, Önizle, Ek protokoller,
        Bağlantılar → Bağlı kayıtlar sekmesi (Önizle başlıkta da)
      • İmza bağlantısı, takip kodu ve imza öncesi takip → sağ panel
      • Yorumlar, müşteri mesajları, WhatsApp, postalar → sağ panel sekmeleri
      • Gönderim / imza / görüntüleme olayları, Kayıt geçmişi → Etkinlik
      • Kapat / sil → dişli (listedekiyle aynı çekmeceler)
  */
  const no = data.contract_no;
  const surum = String((data as { updated_at?: string | null }).updated_at ?? "");
  const durumAdi = labels[data.status] ?? data.status;
  const tutarGorunur = data.amount !== null && data.amount !== undefined;
  const izinFn = (anahtar: string) => izin(anahtar);
  const kayitOzeti: KayitOzeti = {
    tur: "sozlesme", id: data.id, no, musteri, konu: data.title, detay: `/panel/crm/contracts/${data.id}`,
    talepId: data.opportunity_id, isId: data.workflow_id,
  };
  const eylemler = sozlesmeEylemleri({ status: data.status, isVar: Boolean(isBaglantisi), baglantiVar: Boolean(data.share_token) }, izinFn);
  /* Çekmecede "Tam sayfada aç" dişlide (09.12.2026); eskiden çekmece şeridinde ayrı bir düğmeydi ve başlık iki kez yazıyordu. Yetkiye bağlı değil: sayfayı açabilen herkes görüyor. */
  const menuEylemleri = cekmecede ? [{ anahtar: "tam-sayfa", etiket: "Tam sayfada aç", ton: "normal" as const, href: `/panel/crm/contracts/${data.id}`, tamSayfa: true }, ...eylemler] : eylemler;
  const cekmece = (bolum: SozlesmeBolumu, aciklama: string, alanlar: React.ReactNode) =>
    sozlesmeBolumuDuzenlenebilir(bolum, data, izinFn) ? (
      <BolumCekmecesi bolumId={bolum} baslik={SOZLESME_BOLUMLERI[bolum].baslik} kicker={`SÖZLEŞME · ${no}`} aciklama={aciklama} action={sozlesmeBolumunuKaydet} kayitId={data.id} bolum={bolum} surum={surum}>
        {alanlar}
      </BolumCekmecesi>
    ) : null;
  const imzaDurumu = signed ? "İmzalandı" : data.status === "rejected" ? "Reddedildi" : data.status === "cancelled" ? "İptal edildi"
    : data.sent_at ? (data.view_count ? "Gönderildi · görüldü" : "Gönderildi") : "Gönderilmedi";
  const imzaAlt = signed && data.signed_name ? `${data.signed_name}${data.signed_at ? ` · ${uzunTarih(data.signed_at)}` : ""}` : data.sent_at ? uzunTarih(data.sent_at) : null;

  const ozet = (
    <div className="detay-kart">
      <Bolum id="imza" baslik="İmza durumu" simge="imza" duzenle={cekmece("imza", "Müşteri sözleşmeyi bu güne kadar (bu gün dahil) imzalayabilir. Boş bırakılırsa süresiz. Yalnızca tarih değişir.", (
        <label className="wide">İmza son tarihi<TarihSecici name="imza_son_tarihi" defaultValue={data.imza_son_tarihi ?? ""} min={bugunAnahtari} /></label>
      ))}>
        <div className="sozlesme-imza-ozet">
          <div>
            <small>İmza durumu</small>
            <b>{imzaDurumu}</b>
            {imzaAlt ? <span>{imzaAlt}</span> : null}
          </div>
          <div>
            <small>İmza son tarihi</small>
            <b>{locked ? "—" : data.imza_son_tarihi ? tarih(`${data.imza_son_tarihi}T12:00:00`) : "Süresiz"}</b>
            {imzaKalan !== null ? <span className="status-pill" data-tone={imzaKalan < 0 ? "danger" : imzaKalan <= 3 ? "warning" : "info"}>{imzaKalan < 0 ? "Süresi doldu" : imzaKalan === 0 ? "Bugün son gün" : `${imzaKalan} gün kaldı`}</span> : null}
          </div>
        </div>
      </Bolum>
      <Bolum id="kapsam" baslik={SOZLESME_BOLUMLERI.kapsam.baslik} simge="belge" duzenle={cekmece("kapsam", "Sözleşme başlığı, verilecek hizmetler ve tutar. Tutar değişirse taksitler yeni toplama göre ölçeklenir. Değişiklik imza bağlantısındaki metne de yansır.", (<>
        <label className="wide"><span>Sözleşme başlığı<b className="req" aria-hidden="true">*</b></span><input name="title" defaultValue={data.title} required minLength={2} maxLength={180} /></label>
        <label className="wide"><span>Hizmet kapsamı<b className="req" aria-hidden="true">*</b></span><textarea name="scope" rows={7} defaultValue={data.scope ?? ""} required minLength={2} placeholder="Verilecek hizmetler ve teslimler" /></label>
        {tutarGorunur ? <label className="wide"><span>Sözleşme tutarı (₺)<b className="req" aria-hidden="true">*</b></span><input name="amount" inputMode="decimal" autoComplete="off" defaultValue={liraYazisi(data.amount)} required /></label> : null}
        {/* Yalnızca Arvo'nun kendi kurumunda: kiracının kendi müşterisiyle yaptığı sözleşme bizim aboneliğimizi açmaz. */}
        {arvoKurumu ? <AbonelikAlanlari niyet={data.subscription_intent} /> : null}
      </>))}>
        <Satirlar satirlar={[
          ["Hizmet", String(customer?.request_details?.service_type ?? "") || null],
          ["Kapsam", data.scope || null],
          ...(tutarGorunur ? [["Tutar", money(Number(data.amount), data.currency || "TRY")] as [string, string]] : []),
        ]} />
      </Bolum>
      <Bolum id="odeme" baslik={SOZLESME_BOLUMLERI.odeme.baslik} simge="odeme" duzenle={cekmece("odeme", "Müşterinin talebiyle ödeme planını ve vade tarihlerini revize edin. Taksit toplamı sözleşme tutarını tutar.", (
        <ContractPaymentPlanForm bolumIcinde contractId={data.id} amountCents={data.amount} currentPlanType={data.payment_plan_type} currentSchedule={data.payment_schedule ?? proposalJoin?.payment_schedule ?? []} />
      ))}>
        {paymentRows.length ? (
          <div className="detay-tablo-kap">
            <table className="detay-tablo detay-plan-tablo">
              {/*
                03.12.2026: Taksit → Açıklama → Vade → Tutar → Durum (eskiden Taksit adı · Tutar · Vade). Açıklaması boş eski kayıtta "—".
                09.12.2026: sütun genişlikleri sabit (colgroup); eskiden her satırın uzunluğuna göre kayıyor, tutar ile durum birbirine yapışıyordu.
              */}
              <colgroup><col className="plan-taksit" /><col /><col className="plan-vade" /><col className="plan-tutar" />{installments.length ? <col className="plan-durum" /> : null}</colgroup>
              <thead><tr><th className="sayi">Taksit</th><th>Açıklama</th><th>Vade</th><th className="sayi">Tutar</th>{installments.length ? <th>Durum</th> : null}</tr></thead>
              <tbody>
                {paymentRows.map((row) => (
                  <tr key={row.sequence}><td className="sayi">{row.sequence}</td><td>{aciklamaGoster(row.label)}</td><td>{row.when}</td><td className="sayi">{money(row.amount, data.currency)}</td>{installments.length ? <td>{row.status}</td> : null}</tr>
                ))}
              </tbody>
              {installments.length ? <tfoot><tr><td colSpan={3}>Ödenen</td><td className="sayi">{money(odenenTutar, data.currency)}</td><td>/ {money(taksitToplami, data.currency)}{gecikenTaksit ? ` · ${gecikenTaksit} taksit gecikti` : ""}</td></tr></tfoot> : null}
            </table>
          </div>
        ) : <p className="detay-bos">Taksit girilmemiş.</p>}
        {locked && !signed ? null : signed ? <p className="detay-bos">İmzalanan ödeme planı; vade değişikliği Ek Protokol ile.</p> : null}
      </Bolum>
      <Bolum id="plan" baslik={SOZLESME_BOLUMLERI.plan.baslik} simge="plan" duzenle={cekmece("plan", "Ara teslim takvimi (sözleşmenin termin maddesi) ve teslim tarihi. Değişiklik imza bağlantısındaki metne de yansır.", (<>
        {planFeature ? <ContractWorkPlanForm bolumIcinde contractId={data.id} initial={contractWorkPlan} /> : <p className="wide plan-form-hint">İş planı için veritabanı güncellemesi (20260914090000_contract_work_plan_addenda) henüz uygulanmadı; yalnızca teslim tarihi değişir.</p>}
        <label className="wide">Teslim tarihi<TarihSecici name="due_date" defaultValue={data.due_date ?? ""} /></label>
      </>))}>
        {planFeature && currentPlan.length ? (
          <div className="detay-tablo-kap">
            <table className="detay-tablo">
              <thead><tr><th>Aşama</th><th>Tarih</th></tr></thead>
              <tbody>{currentPlan.map((item) => <tr key={item.sequence}><td>{item.title}</td><td>{date(item.due_date)}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <p className="detay-bos">{!planFeature ? "İş planı veritabanı güncellemesi bekleniyor." : signed ? "Ara teslim takvimi yok; Ek Protokol ile eklenir." : "Ara teslim takvimi yok."}</p>}
        <Satirlar satirlar={[
          ["Teslim", data.due_date ? `${date(data.due_date)}${terminKalan !== null ? ` · ${terminKalan < 0 ? `${-terminKalan} gün geçti` : terminKalan === 0 ? "bugün" : `${terminKalan} gün kaldı`}` : ""}` : null],
          ["Başlangıç", baslangicGunu ? date(baslangicGunu) : "İmza günü"],
          ...(sureGun !== null ? [["Toplam süre", `${sureGun} gün`] as [string, string]] : []),
        ]} />
        {/* İmzalı sözleşmede iş planı ve vade değişikliği Ek Protokol ile (müşterinin onayına sunulur). */}
        {signed && planFeature ? (
          pendingAddendum ? (
            <p className="kayit-formu-not">Ek Protokol {pendingAddendum.addendum_no} müşterinin onayını bekliyor. Yenisini göndermek için önce onu Bağlı kayıtlar → Ek protokoller&apos;den geri çekin.</p>
          ) : (
            <div className="sozlesme-bolum-eylem">
              <PanelDrawer triggerLabel="Ek protokol oluştur" triggerClassName="panel-secondary" yerlesim="sag" kicker={`SÖZLEŞME · ${no}`} title="Ek protokol" description="Ara teslim takvimini ve taksit vadelerini müşterinin onayına sunun.">
                <ContractAddendumForm contractId={data.id} installments={installments} initialPlan={currentPlan} />
              </PanelDrawer>
            </div>
          )
        ) : null}
      </Bolum>
      {sorularAcik ? (
        <Bolum id="musteri-sorulari" baslik="Müşteri soruları" simge="kisi" duzenle={soruGonderebilir ? (
          <SoruGonderCekmecesi sozlesmeId={data.id} sablonlar={soruSablonlari} hizmetAdi={soruHizmeti} musteri={customer?.customer_name ?? musteri} baslangicAcik={islem === "musteri-sorusu"} />
        ) : null}>
          {musteriSorulari.length ? <SoruOzeti sorular={musteriSorulari} /> : null}
          <SoruListesi sorular={musteriSorulari} bos={soruGonderebilir ? "Henüz soru gönderilmedi. Müşteriye sorduklarınız takip ekranında “Sizden beklenenler” altında görünür; cevaplar burada ve devir çekmecesinde listelenir." : "Henüz soru gönderilmedi."} />
          {data.workflow_id ? <p className="msoru-not">İş açıldı: takip sorularını işin operasyon sorumlusu iş detayından gönderir.</p> : null}
        </Bolum>
      ) : null}
    </div>
  );

  const etkinlik = (
    <div className="detay-kart">
      <Bolum id="olaylar" baslik="Gönderim ve imza" simge="imza">
        <Satirlar satirlar={[
          ["İmzaya gönderildi", data.sent_at ? uzunTarih(data.sent_at) : "Gönderilmedi"],
          ["İmzalayan", data.signed_name ? `${data.signed_name}${data.signed_at ? ` · ${uzunTarih(data.signed_at)}` : ""}` : "Bekleniyor"],
          ["Görüntüleme", data.view_count ? `${data.view_count} kez${data.last_viewed_at ? ` · son ${uzunTarih(data.last_viewed_at)}` : ""}` : "Açılmadı"],
        ]} />
      </Bolum>
      <Bolum id="gecmis" baslik="Kayıt geçmişi" simge="plan"><RecordHistory opportunityId={data.opportunity_id} /></Bolum>
    </div>
  );

  const musteriMesajlari = (
    <div className="sozlesme-mesaj" id="musteri-mesajlari">
      {customerMessages.length ? (
        <div className="contract-chat">
          {customerMessages.map((message) => {
            const fromCustomer = message.sender_type === "customer";
            return (
              <article key={message.id} className={`contract-bubble ${fromCustomer ? "is-customer" : "is-staff"}`}>
                <header>
                  <b>{fromCustomer ? musteri : formatPersonName(message.sender_name)}</b>
                  <time>{dateTime(message.created_at)}</time>
                  {fromCustomer && !message.read_at ? <em>Yeni</em> : null}
                </header>
                {/* Boş gövde yalnızca silinmiş mesajda olabilir (kısıt, 20261207095555). */}
                <p>{message.body || <em>Bu mesaj silindi</em>}</p>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="ic-akis-bos">Müşteri henüz mesaj yazmadı. Takip kodunu paylaştığınızda müşteri takip ekranından soru sorabilir.</p>
      )}
      {messagingOpen ? (
        <form className="contract-reply" action={replyContractMessage}>
          <input type="hidden" name="contract_id" value={data.id} />
          <textarea name="body" required minLength={2} maxLength={2000} placeholder="Müşteriye yanıt yazın…" aria-label="Müşteriye yanıt" />
          <div><small>Yanıt müşterinin takip ekranında görünür.{data.workflow_id ? " İş başladığı için mesajlar iş detayında da görünür." : ""}</small><button className="panel-primary" type="submit">Gönder</button></div>
        </form>
      ) : null}
    </div>
  );
  const yeniMesaj = customerMessages.filter((m) => m.sender_type === "customer" && !m.read_at).length;

  const bagli = (
    <div className="detay-kart">
      <Bolum id="baglantilar" baslik="Bu sözleşmenin kayıtları" simge="baglanti">
        <div className="talep-gecmis">
          <ul>
            <li><Link href={`/panel/crm/requests/${data.opportunity_id}`}><span className="talep-gecmis-metin"><b>Talep</b><small>{formatSubject(customer?.title) || "Talebe git"}</small></span></Link></li>
            {kaynakTeklif?.id ? (
              <li><Link href={`/panel/crm/proposals/${kaynakTeklif.id}`}>
                <span className="talep-gecmis-metin"><b>Teklif {kaynakTeklif.proposal_no}</b><small>{kaynakTeklif.status ? TEKLIF_GRUP_ADLARI[teklifGrubu({ status: kaynakTeklif.status, archive_reason: kaynakTeklif.archive_reason ?? null, superseded_by: null })] ?? proposalStatusLabel(kaynakTeklif.status) : "Teklif"}</small></span>
              </Link></li>
            ) : null}
            {isBaglantisi ? (
              <li><Link href={isBaglantisi}>
                <span className="talep-gecmis-metin"><b>İş</b><small>{is ? `${workflowStatusNames[is.status] ?? is.status}${isIlerleme !== null ? ` · %${isIlerleme}` : ""}` : "İşe git"}</small></span>
              </Link></li>
            ) : null}
          </ul>
        </div>
      </Bolum>
      {operasyonSorumlusu || ekOperasyon ? (
        <Bolum id="operasyon" baslik="Operasyon" simge="kisi">
          <Satirlar satirlar={[
            ...(operasyonSorumlusu ? [["Operasyon sorumlusu", operasyonSorumlusu] as [string, string]] : []),
            ...(ekOperasyon ? [["Ek sorumlu", ekOperasyon] as [string, string]] : []),
          ]} />
        </Bolum>
      ) : null}
      {/* Müşterinin takip ekranından yazdıkları (customer_file_messages); yanıt takip ekranında görünür. */}
      <Bolum id="mesajlar" baslik={yeniMesaj ? `Müşteri mesajları · ${yeniMesaj} yeni` : "Müşteri mesajları"} simge="eposta">
        {musteriMesajlari}
      </Bolum>
      <Bolum id="belge" baslik="Sözleşme metni" simge="belge">
        <p className="detay-bos">{locked ? "İmzalanan metin; değişiklik ancak ek protokolle." : "Maddeler kurumun metninden gelir; yalnızca bu sözleşme için değiştirilebilir."}</p>
        <div className="sozlesme-bolum-eylem">
          <PanelModal triggerLabel={locked || !imzayaGonderir ? "Sözleşme maddeleri" : "Sözleşme maddelerini düzenle"} kicker={`SÖZLEŞME · ${no}`} title="Sözleşme maddeleri" description={locked ? "İmzalanan metin; değişiklik ancak ek protokolle." : "Maddeleri yalnızca bu sözleşme için değiştirin; kurum metni değişmez."} triggerClassName="panel-secondary" boy="buyuk">
            <SozlesmeMaddeleri contractId={data.id} duzenlenebilir={!locked && imzayaGonderir} />
          </PanelModal>
          <Link className="panel-secondary" href={arsivBelgeAdresi("contract", data.id, "preview")} target="_blank">Önizle</Link>
        </div>
      </Bolum>
      <Bolum id="musteri-ayrinti" baslik="Müşteri ve fatura bilgileri" simge="kisi">
        <Satirlar satirlar={[
          ["Telefon", formatPhone(customer?.contact_phone) || null],
          ["E-posta", customer?.contact_email || null],
          ["Vergi no", data.customer_tax_number ? `${data.customer_tax_number}${data.customer_tax_office ? ` · ${data.customer_tax_office}` : ""}` : null],
          ["Adres", data.customer_address || null],
          ...kunyeSatirlari.map((alan) => [alan.etiket, alan.deger] as [string, string]),
        ]} />
        {!locked ? <p className="detay-bos">Düzenlemek için dişli → Düzenle.</p> : null}
      </Bolum>
      {planFeature && addenda.length ? (
        <Bolum id="ek-protokoller" baslik="Ek protokoller" simge="belge">
          <ul className="plan-addenda">
            {addenda.map((addendum) => {
              const reminder = shareUrl
                ? `Merhaba ${formatPersonName(customer?.customer_name)},\n\n${data.contract_no} numaralı sözleşmenize ait Ek Protokol ${addendum.addendum_no} (iş planı ve ödeme takvimi) onayınıza sunulmuştur. Aşağıdaki bağlantıdan inceleyip onaylayabilir ya da değişiklik isteyebilirsiniz:\n\n${shareUrl}#ek-protokoller\n\n${brandName}`
                : "";
              return (
                <li key={addendum.id}>
                  <div className="plan-addenda-head">
                    <strong>Ek Protokol {addendum.addendum_no}</strong>
                    <span className="status-pill" data-tone={statusTone(ADDENDUM_TONES[addendum.status])}>{ADDENDUM_STATUS_LABELS[addendum.status]}</span>
                  </div>
                  <small>{dateTime(addendum.created_at)} · {addendum.work_plan.length} ara teslim · {addendum.payment_dates.length} vade değişikliği</small>
                  {addendum.status === "accepted" ? <p>{addendum.responder_name} · {dateTime(addendum.responded_at)} · IP {addendum.responder_ip || "—"}</p> : null}
                  {addendum.status === "rejected" ? <p>Müşterinin talebi: “{addendum.response_note || "—"}” · {dateTime(addendum.responded_at)}. Takvimi güncelleyip yeni bir ek protokol gönderin.</p> : null}
                  {addendum.status === "sent" ? (
                    <div className="panel-page-actions">
                      {reminder && customer?.contact_email ? (
                        <a className="panel-secondary" href={`mailto:${encodeURIComponent(customer.contact_email)}?subject=${encodeURIComponent(`${data.contract_no} · Ek Protokol ${addendum.addendum_no} onayınıza sunuldu`)}&body=${encodeURIComponent(reminder)}`}>E-posta ile gönder</a>
                      ) : null}
                      {reminder ? (
                        gonderimYolu === "panel" ? (
                          <BelgeMetniDugmesi kind="contract" token={data.share_token} metin={reminder} onayMetni={`Ek Protokol ${addendum.addendum_no} hatırlatması ${formatPersonName(customer?.customer_name) || "müşteriye"} WhatsApp'tan gönderilsin mi?`} />
                        ) : (
                          <a className="panel-secondary" target="_blank" rel="noreferrer" href={waMeAdresi(customer?.contact_phone, reminder)}>WhatsApp ile gönder</a>
                        )
                      ) : null}
                      <form action={cancelContractAddendum}><input type="hidden" name="addendum_id" value={addendum.id} /><button className="panel-secondary">Geri çek</button></form>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </Bolum>
      ) : null}
    </div>
  );

  /* İmza bağlantısı ve takip kodu ayrı parçalar: tam sayfada sağ panelde tek kartta, çekmecede Özet'in altında kendi başlıklarıyla. */
  const imzaBaglantisi = shareUrl ? (
        <div className="sozlesme-yan-baglanti">
          <p className="teklif-baglanti" title={shareUrl}>{shareUrl.replace(/^https:\/\//, "")}</p>
          {/* Belge müşteriye bu karttan gidiyor; eksik resmi bilgi belgede yer tutucuya düşüyor (gerekçe bileşende). */}
          <Suspense fallback={null}><ResmiBilgiUyarisi organizationId={membership.organization_id} belge="sözleşme" /></Suspense>
          {/*
            TASLAKTA DOĞRUDAN GÖNDERİM YOK (02.12.2026). Eskiden bağlantı
            hazır olunca burada "E-posta / WhatsApp ile gönder" vardı ve
            tıklamak kontrol sormadan sözleşmeyi "Gönderildi"ye alıyordu.
            Taslakta tek yol "Müşteriye gönder" (kontroller). Gönderilmiş
            sözleşmede düğmeler hatırlatma için kalıyor; durum değişmez.
          */}
          <div className="talep-iletisim">
            {data.status === "draft" ? (
              taslakGonderilebilir ? <OlayDugmesi olay={SOZLESME_GONDER_OLAYI} tur="ikincil">Müşteriye gönder</OlayDugmesi> : null
            ) : (<>
              {customer?.contact_email && messages ? (
                <ShareSendLink kind="contract" token={data.share_token} className="panel-secondary" href={`mailto:${encodeURIComponent(customer.contact_email)}?subject=${encodeURIComponent(messages.subject)}&body=${encodeURIComponent(messages.email)}`}>E-posta ile gönder</ShareSendLink>
              ) : null}
              {gonderimYolu === "panel" ? (
                <WhatsappGonderDugmesi kind="contract" token={data.share_token} musteriAdi={musteri} />
              ) : messages ? (
                <ShareSendLink kind="contract" token={data.share_token} className="panel-secondary" newTab href={waMeAdresi(customer?.contact_phone, messages.whatsapp)}>WhatsApp ile gönder</ShareSendLink>
              ) : null}
            </>)}
            <a className="panel-secondary" target="_blank" rel="noreferrer" href={shareUrl}>Önizle</a>
          </div>
          {data.status === "draft" ? <p className="detay-bos">Bağlantı hazır, müşteriye henüz gönderilmedi. Durum gönderimden sonra İmza bekliyor olur.</p> : null}
        </div>
      ) : <p className="detay-bos">{locked ? "Bu sözleşme için bağlantı oluşturulmamış." : "İmza bağlantısı henüz yok. Taslağı inceleyip “Sözleşme linki oluştur”a basın; bağlantı müşteriye “Müşteriye gönder” ile gider."}</p>;
  const takipKodu = data.tracking_code ? (
        <div className="sozlesme-yan-takip">
          <p className="talep-gecmis-ozet kd-takip-satir"><span className="sozlesme-takip-kod">{data.tracking_code}</span>{trackingOpen ? "Müşteri takip ekranına girebilir." : "Takip ekranı imzadan sonra açılır."}</p>
          <p className="detay-bos">Müşteri portalı: <PortalZiyareti contractId={data.id} /></p>
          <div className="talep-iletisim">
            <KopyalaDugmesi metin={data.tracking_code} etiket="Kodu kopyala" />
            <PanelDrawer triggerLabel="Takip kodunu gönder" yerlesim="sag" kicker={`SÖZLEŞME · ${no}`} title="Takip kodu" description="Müşteri bu kodla takip ekranında kendi iş durumunu görür ve soru sorar." triggerClassName="panel-secondary">
              <div className="sozlesme-takip">
                <div className="sozlesme-takip-kart">
                  <small>Takip kodu</small>
                  <p className="sozlesme-takip-kod">{data.tracking_code}</p>
                  <small className="sozlesme-takip-adres">{trackingUrl.replace(/^https:\/\//, "")}</small>
                </div>
                {trackingToggleable ? (
                  <div className="tracking-toggle">
                    <p>
                      <b>İmza öncesi takip: {trackingOpen ? "Açık" : "Kapalı"}</b>
                      <br />
                      {trackingOpen
                        ? "Müşteri sözleşmeyi imzalamadan takip ekranına girebilir; teklifi onaylayabilir, soru sorabilir ve sözleşmeyi oradan imzalamaya gidebilir."
                        : "Müşteri takip ekranına sözleşmeyi imzaladıktan sonra girebilir. Bu müşteriye imzadan önce açmak için takibi açın."}
                    </p>
                    <form action={setTrackingBeforeSignature}>
                      <input type="hidden" name="contract_id" value={data.id} />
                      <input type="hidden" name="open" value={trackingOpen ? "0" : "1"} />
                      <button className={trackingOpen ? "panel-secondary" : "panel-primary"} type="submit">{trackingOpen ? "Takibi kapat" : "Takibi aç"}</button>
                    </form>
                  </div>
                ) : null}
                {trackingOpen || !trackingToggleable ? (
                  <div className="panel-page-actions">
                    {gonderimYolu === "panel" ? (
                      <BelgeMetniDugmesi kind="contract" token={data.share_token} metin={takipMetni} className="panel-primary" etiket="WhatsApp ile gönder" onayMetni={`Takip kodu ${formatPersonName(customer?.customer_name) || "müşteriye"} WhatsApp'tan gönderilsin mi?`} />
                    ) : (
                      <a className="panel-primary" target="_blank" rel="noreferrer" href={waMeAdresi(customer?.contact_phone, takipMetni)}>WhatsApp ile gönder</a>
                    )}
                    <a className="panel-secondary" target="_blank" rel="noreferrer" href={`${trackingUrl}?code=${encodeURIComponent(data.tracking_code)}`}>Önizle</a>
                  </div>
                ) : null}
              </div>
            </PanelDrawer>
          </div>
        </div>
      ) : null;
  const imzaKarti = <YanKart baslik="İmza bağlantısı" simge="baglanti">{imzaBaglantisi}{takipKodu}</YanKart>;
  const takipBaslik = `${musteri} · ${no}`;

  /*
    GÖNDERİM KONTROLLERİ (gonderim-kontrolleri.tsx). Satırlar ve eksikler
    bu çizimden: bir bölüm kaydedilince sayfa yeniden çiziliyor ve kontrol
    güncel veriyle dönüyor. Kural ekranla sunucuda ortak
    (lib/sozlesme-gonderim.ts; sunucu gönderimde yeniden kuruyor).
  */
  const gonderimMusterisi = { ad: customer?.customer_name ?? null, telefon: customer?.contact_phone ?? null, eposta: customer?.contact_email ?? null };
  const kontrol = gonderimKontrolu({
    musteri: gonderimMusterisi,
    taksitler: storedSchedule.map((t) => ({ tutar: t.amount, vade: t.due_date || null, kosul: t.trigger || null })),
    teslimTarihi: data.due_date,
    asamalar: (planFeature ? contractWorkPlan : []).map((a) => ({ baslik: a.title, tarih: a.due_date })),
  });
  const kanalListesi = gonderimKanallari(gonderimMusterisi);
  const gonderimKontrolleri = taslakGonderilebilir && shareUrl ? (
    <GonderimKontrolleri
      sozlesmeId={data.id}
      surum={JSON.stringify([gonderimMusterisi, data.customer_address, data.customer_tax_number, data.customer_tax_office, storedSchedule, data.due_date, contractWorkPlan])}
      no={no}
      baslangicAcik={islem === "gonder"}
      alici={{ ad: musteri, eposta: customer?.contact_email ?? null, telefon: formatPhone(customer?.contact_phone) || null }}
      baglanti={shareUrl}
      musteri={{
        satirlar: [
          ["Müşteri / kurum", customer?.customer_name || null],
          ["Telefon", formatPhone(customer?.contact_phone) || null],
          ["E-posta", customer?.contact_email || null],
          ["Adres", data.customer_address || null],
          ["Vergi no", data.customer_tax_number ? `${data.customer_tax_number}${data.customer_tax_office ? ` · ${data.customer_tax_office}` : ""}` : null],
        ],
        eksik: kontrol.musteri,
        duzenlenebilir: !locked,
      }}
      odeme={{
        satirlar: storedSchedule.length
          ? storedSchedule.map((t) => [`${t.sequence}. taksit · ${aciklamaGoster(t.label)}`, `${money(t.amount, data.currency)} · ${t.due_date ? date(t.due_date) : t.trigger || "vade yok"}`] as [string, string])
          : [["Taksit", null]],
        eksik: kontrol.odeme,
        duzenlenebilir: sozlesmeBolumuDuzenlenebilir("odeme", data, izinFn),
      }}
      plan={{
        satirlar: [
          ["Teslim tarihi", data.due_date ? date(data.due_date) : null],
          ...(planFeature && contractWorkPlan.length
            ? contractWorkPlan.map((a) => [a.title, date(a.due_date)] as [string, string])
            : [["Ara teslim", "Yok (isteğe bağlı)"] as [string, string]]),
        ],
        eksik: kontrol.plan,
        duzenlenebilir: sozlesmeBolumuDuzenlenebilir("plan", data, izinFn),
      }}
      kanallar={{
        ...(kanalListesi.includes("eposta") && messages && customer?.contact_email
          ? { eposta: `mailto:${encodeURIComponent(customer.contact_email)}?subject=${encodeURIComponent(messages.subject)}&body=${encodeURIComponent(messages.email)}` }
          : {}),
        ...(kanalListesi.includes("whatsapp") && messages
          ? { whatsapp: gonderimYolu === "panel" ? { yol: "panel" as const } : { yol: "web" as const, href: waMeAdresi(customer?.contact_phone, messages.whatsapp) } }
          : {}),
      }}
    />
  ) : null;

  // hata-tamam: yalnızca sekme etiketindeki sayı; okunamazsa sayı yazılmaz, yorumlar sekmede ayrıca okunuyor.
  const { count: yorumSayisi } = await supabase.from("crm_internal_comments").select("id", { count: "exact", head: true }).eq("organization_id", membership.organization_id).eq("opportunity_id", data.opportunity_id);
  return (
    <>
      <DetayKabugu
        tur="sozlesme"
        sekme={sekme}
        baslik={data.title}
        no={no}
        durum={{ etiket: durumAdi, ton: statusTone(data.status) }}
        anaIslem={<>
          {devredebilir ? <OperasyonaAktar sozlesmeId={data.id} no={no} musteri={customer?.customer_name ?? musteri} alanlar={devirAlanlari} calisanlar={devirCalisanlari} hizmet={devirHizmeti} sorular={musteriSorulari} docentlik={docentlikOzeti} docentlikBaglanti={izin("crm.docentlik.kullan")} baslangicAcik={islem === "operasyona-aktar"} /> : null}
          {isBaglantisi ? <Link className="panel-primary" href={isBaglantisi}>{isKipi === "takip" ? "Operasyon işini takip et" : "İşe git"}</Link>
            : data.workflow_id ? null
            : taslakGonderilebilir ? (shareUrl ? <OlayDugmesi olay={SOZLESME_GONDER_OLAYI}>Müşteriye gönder</OlayDugmesi> : linkOlustur) : null}
          <Link className="panel-secondary" href={arsivBelgeAdresi("contract", data.id, "preview")} target="_blank">Önizle</Link>
        </>}
        menu={<KayitMenusu kayit={kayitOzeti} eylemler={menuEylemleri} detayda />}
        uyari={<>
          {pendingAddendum ? <p className="teklif-kilit">Ek Protokol {pendingAddendum.addendum_no} müşterinin onayını bekliyor.</p> : null}
          {devirBekliyor ? (
            <p className="teklif-kilit sozlesme-devir-bekliyor" role="status">
              <span className="status-pill" data-tone="warning">Operasyona devir bekliyor</span>
              <span>{devredebilir ? "İş, “Operasyona aktar” ile devir bilgileri onaylanınca Operasyon'un İşler listesine düşer." : "İş, satış temsilcisi ya da yönetici devri onaylayınca Operasyon'un İşler listesine düşer."}</span>
            </p>
          ) : null}
          {signed ? <p className="teklif-kilit">İmzalı sözleşme değiştirilemez. İş planı ve vade değişikliği “Ek protokol” ile müşterinin onayına sunulur.</p> : null}
        </>}
        asamalar={kapanis ? (
          <p className="talep-arsiv">
            <span className="status-pill" data-tone={statusTone(data.status)}>{durumAdi}</span>
            <span>{kapanis}</span>
          </p>
        ) : (
          <ol className="talep-asama" aria-label={`Durum: ${durumAdi}`}>
            {SOZLESME_ADIMLARI.map((ad, sira) => (
              <li key={ad} className={adim === null ? undefined : sira < adim ? "is-done" : sira === adim ? "is-current" : undefined} aria-current={sira === adim ? "step" : undefined}>
                <i aria-hidden="true" /><span>{ad}</span>
              </li>
            ))}
          </ol>
        )}
        ozet={ozet}
        /* Kurum içi yorumlar talebin zincirinde (sözleşme bağlamıyla); detayın Yorumlar sekmesinde. */
        yorumlar={<InternalComments opportunityId={data.opportunity_id} contextType="contract" contextId={data.id} gorunum="sekme" />}
        yorumSayisi={yorumSayisi ?? undefined}
        etkinlik={etkinlik}
        bagli={bagli}
        cekmecede={cekmecede}
        kicker="SÖZLEŞME"
        bilgi={<BilgiSeridi ad={customer?.customer_name ?? musteri} sorumlu={representative} eposta={customer?.contact_email} telefon={customer?.contact_phone} musteriSayfasi={`/panel/crm/musteri/${data.opportunity_id}`} />}
        alt={<>
          <YanTakip takipler={acikTakipler} simdi={takipAni} tur="sozlesme" kayitId={data.id} baslik={takipBaslik} />
          <YanKart baslik="İmza bağlantısı" simge="baglanti">{imzaBaglantisi}</YanKart>
          {takipKodu ? <YanKart baslik="Müşteri takip kodu" simge="kisi">{takipKodu}</YanKart> : null}
        </>}
        yan={<>
          <YanMusteri ad={customer?.customer_name ?? musteri} alt={String(customer?.request_details?.university ?? "") || null} sorumlu={representative} eposta={customer?.contact_email} telefon={customer?.contact_phone} musteriSayfasi={`/panel/crm/musteri/${data.opportunity_id}`} />
          <YanTakip takipler={acikTakipler} simdi={takipAni} tur="sozlesme" kayitId={data.id} baslik={takipBaslik} />
          {imzaKarti}
        </>}
      />
      {gonderimKontrolleri}
      {/* Dişli menüsünün çekmeceleri (listedekilerin aynısı). */}
      <KayitIslemleri tur="sozlesme" varsayilanTarih={gunEkle(bugunAnahtari, 1)} eylemler={eylemler.map((x) => x.anahtar)} />
      {/* Dişli → Düzenle (listeden ?islem=duzenle): müşteri ve fatura bilgileri; bölümlerde olmayan alanlar burada. */}
      {!locked ? (
        <PanelDrawer tetikleyicisiz triggerLabel="Düzenle" acmaOlayi={kayitIslemOlayi("duzenle")} baslangicAcik={islem === "duzenle"} yerlesim="sag" kicker={`SÖZLEŞME · ${no}`} title="Müşteri ve fatura bilgileri" description="İletişim, künye ve fatura bilgileri. Değişiklik imza bağlantısındaki metne de yansır.">
          <form className="panel-form kayit-formu" action={updateContract}>
            <input type="hidden" name="contract_id" value={data.id} />
            <input type="hidden" name="opportunity_id" value={customer?.id ?? ""} />
            <input type="hidden" name="current_details" value={JSON.stringify(customer?.request_details ?? {})} />
            {gizliAlanlar("musteri")}
            <p className="wide kayit-formu-bolum">Müşteri</p>
            <label className="wide"><span>Müşteri / kurum<b className="req" aria-hidden="true">*</b></span><input name="customer_name" defaultValue={customer?.customer_name ?? ""} required minLength={2} maxLength={180} /></label>
            <label>Telefon<input name="contact_phone" type="tel" inputMode="tel" defaultValue={customer?.contact_phone ?? ""} placeholder="05xx xxx xx xx" /></label>
            <label>E-posta<input name="contact_email" type="email" defaultValue={customer?.contact_email ?? ""} placeholder="ornek@eposta.com" /></label>
            <p className="wide kayit-formu-bolum">Hizmet ve akademik künye</p>
            <label>Hizmet türü<input name="service_type" list="hizmet-turu-onerileri" defaultValue={String(customer?.request_details?.service_type ?? "")} /><HizmetTuruOnerileri liste={hizmetTurleri.liste} /></label>
            <label>Akademik düzey<input name="academic_level" list="sozlesme-akademik-duzey" defaultValue={String(customer?.request_details?.academic_level ?? "")} placeholder="Seçin ya da yazın" /></label>
            <label>Üniversite<input name="university" defaultValue={String(customer?.request_details?.university ?? "")} placeholder="Örn. İstanbul Üniversitesi" /></label>
            <label>Bölüm / alan<input name="department" defaultValue={String(customer?.request_details?.department ?? "")} placeholder="Örn. İşletme" /></label>
            <datalist id="sozlesme-akademik-duzey"><option value="Lisans" /><option value="Yüksek Lisans" /><option value="Doktora" /><option value="Tıpta Uzmanlık" /><option value="Doçentlik" /></datalist>
            <p className="wide kayit-formu-bolum">Fatura bilgileri</p>
            <p className="wide kayit-formu-not">Kurumsal müşteride sözleşmeye ve faturaya yazılır; bireysel müşteride boş bırakılabilir.</p>
            <label className="wide">Adres<input name="customer_address" defaultValue={data.customer_address ?? ""} placeholder="Fatura / sözleşme adresi" /></label>
            <label>Vergi numarası<input name="customer_tax_number" defaultValue={data.customer_tax_number ?? ""} placeholder="VKN / TCKN" /></label>
            <label>Vergi dairesi<input name="customer_tax_office" defaultValue={data.customer_tax_office ?? ""} /></label>
            <div className="wide panel-form-actions kayit-formu-eylem">
              <p><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p>
              <button className="panel-primary">Değişiklikleri kaydet</button>
            </div>
          </form>
        </PanelDrawer>
      ) : null}
    </>
  );
}
