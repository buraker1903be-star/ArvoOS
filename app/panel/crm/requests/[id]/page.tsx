import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { HatirlaticiEylemi } from "../../takip/takip-bilesenleri";
import { kayitTakipleri } from "../../takip/takip-sunucu";
import { simdi as simdiAn } from "../../../os/genel-bakis";
import Link from "next/link";
import { kimlikMi } from "@/lib/kimlik";
import { formatPhone } from "@/lib/format-phone";
import { formatPersonName } from "@/lib/format-name";
import { waMeAdresi } from "@/lib/wa-me";
import { TALEP_ADIMLARI, talepAdimiZincirle } from "@/lib/talep-asamalari";
import { tekrarsizNot } from "@/lib/talep-notu";
import { findCustomerHistory, type CustomerHistoryResult } from "../../customer-history-query";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { PanelDrawer } from "../../../components/panel-drawer";
import { ProposalBuilderForm } from "../../proposal-builder-form";
import { teklifKapsamiVarsayilani } from "@/lib/teklif-kapsami";
import { InternalComments } from "../../internal-comments";
import { PostaAkisi, WhatsappAkisi, musteriPostalari, musteriWhatsapp } from "../../musteri-yazismalari";
import "../../../posta/posta.css";
import { RecordHistory } from "../../record-history";
import {
  archiveOpportunity,
  assignOpportunity,
  birakmayiGeriAl,
  talebiBirak,
  updateOpportunity,
} from "../../actions";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { requestStageNames } from "../../request-status";
import { contractStatusLabel } from "../../status-labels";
import { teklifGrubu, TEKLIF_GRUP_ADLARI } from "@/lib/teklif-grubu";
import { workflowStatusNames } from "../../../operations/ops-shared";

const money = (value: number, currency: string) => new Intl.NumberFormat("tr-TR", { style: "currency", currency }).format(value / 100);
import { PanelModal } from "../../../components/panel-modal";
import { ozetZamani, yorumOzetiOku } from "../../kayit-detay/akis-kanallari";
import { KanalDugmesi } from "../../kayit-detay/kanal-dugmesi";
import { getWhatsappStatus } from "@/lib/whatsapp-status";
import "../../crm.css";
import "../../request-page.css";
import "../../kayit-detay/kayit-detay.css";
import "../../../components/kayit-formu.css";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { HizmetTuruOnerileri } from "../../hizmet-turu-onerileri";
import { modulGerek } from "@/lib/modul-kapisi";

/*
  TALEP DETAYI (2026-10): üç sütun.

  Üstte konu, asıl işlem (Teklif oluştur) ve "⋯" menüsü (düzenle,
  temsilci ata, direkt sözleşme, arşivle); altında talebin aşama çizgisi.
  Solda müşteri kartı (tek dokunuşla ara / WhatsApp / e-posta), ortada
  talep bilgileri, kapsam ve notlar, sağda yorumlar · postalar · kayıt
  geçmişi tek akışta.

  Eskiden tek uzun kart vardı: işlem düğmeleri en altta, kayıt geçmişi
  onun da altında; sayfa ~1400px boyundaydı ve en sık kullanılan "Teklif
  oluştur" görünmek için kaydırma istiyordu.
*/

type Details = {
  service_type?: string;
  academic_level?: string;
  language?: string;
  university?: string;
  department?: string;
  scope?: string;
  /* Talep formunda sorulmuyor; operasyon künye penceresinden giriyor. */
  faculty?: string;
  program?: string;
  advisor?: string;
};
type Opportunity = {
  id: string;
  title: string;
  customer_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  stage: string;
  expected_close_date: string | null;
  source: string | null;
  notes: string | null;
  request_details: Details | null;
  step_template_set: string | null;
  assigned_employee_id: string | null;
  /** Arşivleme sebebi. Yazılıyordu ama hiçbir ekranda görünmüyordu. */
  lost_reason: string | null;
  /* Satışçı listesinden kaldırdı (20261022135951). */
  birakildi_at: string | null;
  birakan_user_id: string | null;
  birakma_sebebi: string | null;
};

const tarih = (deger: string | null) =>
  deger ? new Date(`${deger}T00:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : null;

export default async function RequestDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  /* Listenin dişli menüsündeki "Düzenle" buraya ?islem=duzenle ile geliyor. */
  searchParams: Promise<{ islem?: string }>;
}) {
  const { id } = await params;
  const { islem } = await searchParams;
  /* Bozuk/kırpılmış kimlik "kayıt yok"tur (lib/kimlik). Bu sayfa eskiden
     HER okuma hatasını notFound'a çeviriyordu, yani bozuk kimlik
     tesadüfen doğru davranıyordu; hata yutmayı kaldırırken (231ac64)
     biçim denetimi onun yerine konmamıştı ve sayfa çökmeye başladı. */
  if (!kimlikMi(id)) notFound();
  const context = await getPanelContext();
  const { supabase, membership, modules, izin } = context;
  modulGerek(modules, "crm");
  /*
    İKİ TUR (22.10.2026, hız çalışması). Sayfa veritabanına altı SIRALI
    adımda gidiyordu: talep → pasif temsilci → teklif/sözleşme → iş →
    müşteri geçmişi → yazışmalar. Canlıda tur başına ~170 ms. Talebin
    kimliğine bağlı her şey (teklifler, sözleşmeler, işleri gömülü,
    hizmet türleri) ilk turda; talebin İÇERİĞİNE bağlı olanlar (temsilci
    adı, telefonla geçmiş, yazışmalar) ikinci turda, birlikte.
  */
  const [{ data, error }, { data: employees, error: employeeError }, { data: turData }, { data: teklifData }, { data: sozlesmeData }, hizmetTurleri] =
    await Promise.all([
      supabase
        .from("crm_opportunities")
        .select(
          "id,title,customer_name,contact_email,contact_phone,stage,expected_close_date,source,notes,request_details,assigned_employee_id,step_template_set,lost_reason,birakildi_at,birakan_user_id,birakma_sebebi",
        )
        .eq("id", id)
        .eq("organization_id", membership.organization_id)
        .maybeSingle(),
      supabase
        .from("hr_employees")
        .select("id,full_name,user_id")
        .eq("organization_id", membership.organization_id)
        .eq("employment_status", "active")
        .eq("can_receive_sales_requests", true)
        .order("full_name"),
      supabase
        .from("organization_step_template_sets")
        .select("code,name,is_default")
        .eq("organization_id", membership.organization_id)
        .eq("is_active", true)
        .order("sort_order")
        .order("code"),
      /*
        BAĞLANTILAR (teklif, sözleşme ve iş detayıyla eşitleme): bu talepten
        çıkan teklif, sözleşme ve iş. Okunamazsa (RLS) bölüm boş kalır.
      */
      supabase.from("crm_proposals").select("id,proposal_no,status,archive_reason,superseded_by,amount,currency,revision_no").eq("organization_id", membership.organization_id).eq("opportunity_id", id).order("created_at", { ascending: false }),
      supabase.from("crm_contracts").select("id,contract_no,status,amount,currency,workflow_id,is:operation_workflows!crm_contracts_workflow_id_fkey(id,status,operation_steps(is_completed))").eq("organization_id", membership.organization_id).eq("opportunity_id", id).order("created_at", { ascending: false }),
      // Düzenleme formundaki hizmet türü önerileri (Ayarlar → Hizmet türleri).
      kurumHizmetTurleri(supabase, membership.organization_id),
    ]);
  /* Hata 404'e çevriliyordu: okuma düşünce ekran "kayıt bulunamadı"
     diyor, kullanıcı da kaydın silindiğini sanıyordu. Hatanın
     okunamaması "kayıt yok" demek değil. */
  if (error) throw new Error("Talep okunamadı: " + error.message);
  if (!data) notFound();
  if (employeeError) throw new Error("Satış temsilcileri okunamadı.");
  const item = data as Opportunity;
  const d = item.request_details ?? {};
  // Arşivleme ayrı yetenek: kayıt silinmediği için satış personeli de
  // kendi talebini kapatabiliyor (hangisini kapatabileceğini RLS söyler).
  const canArchive = izin("crm.talep.arsivle");
  const postaGorur = izin("posta.gor");
  const calismaTurleri = (turData ?? []) as { code: string; name: string; is_default: boolean }[];
  // Atanmış temsilci pasif veya satışa kapalıysa listede yok; adını ayrıca
  // okuyup seçenek olarak ekliyoruz, yoksa form kaydı atamayı sessizce siliyordu.
  const listedAssignee = (employees ?? []).find(
    (e) => e.id === item.assigned_employee_id,
  );
  /* Listeden kaldıranın adı: kullanıcı → personel kaydı (ikinci turda). */
  const birakanAdiSozu = item.birakildi_at && item.birakan_user_id
    ? supabase.from("hr_employees").select("full_name").eq("organization_id", membership.organization_id).eq("user_id", item.birakan_user_id).maybeSingle()
        .then(({ data: satir }) => satir?.full_name ?? null)
    : Promise.resolve(null);
  const pasifTemsilciSozu = item.assigned_employee_id && !listedAssignee
    ? supabase.from("hr_employees").select("full_name").eq("id", item.assigned_employee_id).eq("organization_id", membership.organization_id).maybeSingle()
        .then(({ data: satir }) => satir?.full_name ?? "Pasif personel")
    : Promise.resolve(null);
  const calismaTuru = calismaTurleri.find((tur) => tur.code === item.step_template_set)?.name ?? null;

  /*
    BAĞLANTILAR (teklif, sözleşme ve iş detayıyla eşitleme): bu talepten
    çıkan teklif, sözleşme ve iş. Eskiden detayda yalnızca müşterinin
    DİĞER kayıtları vardı; bu talebin kendi zinciri için listelere
    gidilip aranması gerekiyordu. Okunamazsa (RLS) bölüm boş kalır.
  */
  const teklifler = (teklifData ?? []) as { id: string; proposal_no: string; status: string; archive_reason: string | null; superseded_by: string | null; amount: number; currency: string; revision_no: number }[];
  // Geçerli teklif: yeni revizyonla değişmemiş en son teklif.
  const gecerliTeklif = teklifler.find((t) => !t.superseded_by) ?? teklifler[0] ?? null;
  type IsOzeti = { id: string; status: string; operation_steps: { is_completed: boolean }[] | null };
  const sozlesmeler = (sozlesmeData ?? []) as { id: string; contract_no: string; status: string; amount: number; currency: string; workflow_id: string | null; is: IsOzeti | IsOzeti[] | null }[];
  const gecerliSozlesme = sozlesmeler.find((s) => s.status !== "cancelled" && s.status !== "rejected") ?? sozlesmeler[0] ?? null;
  /* İş sözleşmeye gömülü geliyor (crm_contracts_workflow_id_fkey); görünmüyorsa (RLS) null. */
  const isHam = gecerliSozlesme?.is ?? null;
  const is = (Array.isArray(isHam) ? isHam[0] : isHam) ?? null;
  const isAdimlari = is?.operation_steps ?? [];
  const isIlerleme = isAdimlari.length ? Math.round((isAdimlari.filter((a) => a.is_completed).length / isAdimlari.length) * 100) : null;
  /* Çizgi bağlı kayıtlarla da ilerliyor (lib/talep-asamalari): stage alanı
     sözleşme ve iş açılınca güncellenmiyor. */
  const adim = talepAdimiZincirle(item.stage, {
    sozlesmeVar: Boolean(gecerliSozlesme && gecerliSozlesme.status !== "cancelled" && gecerliSozlesme.status !== "rejected"),
    isVar: Boolean(is),
  });
  const arsivde = item.stage === "lost";
  const musteri = formatPersonName(item.customer_name) || item.customer_name;
  /* Kaydın açık hatırlatıcıları (RLS: kendi hatırlatıcıları; yönetici kurumunkileri). */
  const takipAni = new Date(simdiAn());
  const acikTakipler = await kayitTakipleri(supabase, membership.organization_id, "talep", item.id);
  const temsilciler = (employees ?? []).map((e) => ({ id: e.id, full_name: e.full_name }));
  /* Teklif aşamasından sonra asıl işlem talebin bulunduğu yere gitmek. */
  // Kaydın kendisi biliniyorsa doğrudan ona; eskiden hep listeye gidiyordu.
  const ileri = adim === 2 ? (gecerliTeklif ? { href: `/panel/crm/proposals/${gecerliTeklif.id}`, label: "Teklife git" } : { href: "/panel/crm/proposals", label: "Tekliflere git" })
    : adim === 3 ? (gecerliSozlesme ? { href: `/panel/crm/contracts/${gecerliSozlesme.id}`, label: "Sözleşmeye git" } : { href: "/panel/crm/contracts", label: "Sözleşmelere git" })
    : adim === 4 ? (is ? { href: `/panel/operations/${is.id}`, label: "İşe git" } : gecerliSozlesme ? { href: `/panel/crm/contracts/${gecerliSozlesme.id}`, label: "Sözleşmeye git" } : { href: "/panel/operations/isler", label: "İşlere git" })
    : null;
  /*
    Kapsam varsayılanı yalnızca talepteki müşteri kapsamı (OS-01,
    lib/teklif-kapsami.ts). Eskiden `scope || notes || title` idi ve
    kapsamı boş talepte iç not müşteriye gidecek kutuda hazır geliyordu.
  */
  const teklifCekmecesi = (etiket: string, sinif: string) => (
    <PanelDrawer triggerLabel={etiket} kicker="YENİ TEKLİF" title={`${musteri} için teklif`} description="Tutarı, ödeme planını ve tahmini teslim tarihini belirleyin." triggerClassName={sinif}>
      <ProposalBuilderForm
        opportunityId={item.id}
        title={item.title}
        scope={teklifKapsamiVarsayilani(item.request_details)}
        representatives={temsilciler}
        needsRepresentative={!item.assigned_employee_id}
      />
    </PanelDrawer>
  );
  /* Notta kapsamın tekrarı varsa çıkar (web sitesi formu ikisini de yazıyor). */
  const not = tekrarsizNot(item.notes, d.scope);

  /*
    Müşterinin bu talep dışındaki kayıtları: aynı telefon (son 10 hane) ya
    da ad soyad. "Müşteri sorgula" penceresiyle aynı sorgu ve yetki
    kuralı (RLS; satış personeli yalnızca görebildiğini görür). Okunamazsa
    sayfa düşmez, bölüm görünmez.
  */
  const [gecmis, { numara: whatsappNumarasi, mesajlar: whatsappMesajlari }, postalar, unlistedAssignee, birakanAdi, yorumOzeti, whatsappEntegre] = await Promise.all([
    findCustomerHistory(context, { phone: item.contact_phone, name: item.customer_name, excludeOpportunityId: item.id }, { maxItems: 4 })
      .catch((hata): CustomerHistoryResult | null => {
        console.error("[talep] müşteri geçmişi okunamadı", hata);
        return null;
      }),
    // Müşteriyle yazışmalar (WhatsApp ve posta sekmeleri); müşteri sayfasıyla aynı kural.
    musteriWhatsapp(membership.organization_id, item.contact_phone),
    postaGorur ? musteriPostalari(supabase, membership.organization_id, { talepIdleri: [item.id], eposta: item.contact_email }) : Promise.resolve([]),
    pasifTemsilciSozu,
    birakanAdiSozu,
    yorumOzetiOku(supabase, membership.organization_id, item.id, context.userId),
    /* WhatsApp düğmesi yalnızca kurumun kendi hesabı bağlıysa (iş detayıyla aynı kural). */
    getWhatsappStatus(membership.organization_id).then((durum) => durum.connected && durum.status !== "disabled"),
  ]);
  const sonPostaZamani = postalar.map((posta) => posta.son_mesaj_at ?? "").sort().at(-1) || null;
  /*
    "Listemden kaldır" yalnızca talebin KENDİSİNE atandığı satışçıya, açık
    talepte (crm_talebi_birak aynı kuralı uyguluyor).
  */
  const benimPersonelId = (employees ?? []).find((e) => e.user_id === context.userId)?.id ?? null;
  const birakabilir = izin("crm.talep.birak") && Boolean(benimPersonelId) && item.assigned_employee_id === benimPersonelId
    && !item.birakildi_at && !["lost", "won", "completed"].includes(item.stage);
  const representative = listedAssignee?.full_name ?? unlistedAssignee ?? null;
  const gecmisSayilari = gecmis
    ? ([["talep", gecmis.counts.request], ["teklif", gecmis.counts.proposal], ["sözleşme", gecmis.counts.contract], ["iş", gecmis.counts.job]] as [string, number][]).filter(([, n]) => n > 0)
    : [];

  /*
    DÜZENLEME FORMU (2026-10): talep girişiyle aynı bölümler ve ortak
    düzen (components/kayit-formu.css). Eskiden yalnızca sekiz alan
    vardı: teslim tarihi, kaynak, not ve akademik künye girişte
    sorulup burada düzeltilemiyordu (sunucu işlemi hepsini zaten
    kabul ediyor). Akademik bölüm, talepte akademik bilgi varsa ya da
    hizmet türü girilmişse görünür; kurumsal kiracıda boş künye
    alanları çizilmesin.
  */
  const akademik = Boolean(d.academic_level || d.university || d.department || d.language || d.faculty || d.program);
  const edit = (
    <form className="panel-form kayit-formu" action={updateOpportunity}>
      <input type="hidden" name="opportunity_id" value={item.id} />
      <input type="hidden" name="current_details" value={JSON.stringify(d)} />

      <p className="wide kayit-formu-bolum">Talep</p>
      <label className="wide"><span>Talep konusu<b className="req" aria-hidden="true">*</b></span><input name="title" required minLength={2} maxLength={180} defaultValue={item.title} /></label>
      <label>Hizmet türü<input name="service_type" list="hizmet-turu-onerileri" defaultValue={d.service_type || ""} /><HizmetTuruOnerileri liste={hizmetTurleri.liste} /></label>
      {calismaTurleri.length ? (
        /* İş açılırken üretilecek görev listesini bu belirliyor. */
        <label>Çalışma türü
          <select name="step_template_set" defaultValue={item.step_template_set ?? ""}>
            <option value="">Öntanımlı</option>
            {calismaTurleri.map((tur) => <option value={tur.code} key={tur.code}>{tur.name}</option>)}
          </select>
        </label>
      ) : null}

      <p className="wide kayit-formu-bolum">Müşteri</p>
      <label className="wide"><span>Müşteri / kurum<b className="req" aria-hidden="true">*</b></span><input name="customer_name" required minLength={2} maxLength={180} defaultValue={item.customer_name} /></label>
      <label>Telefon<input name="contact_phone" type="tel" inputMode="tel" defaultValue={item.contact_phone || ""} placeholder="05xx xxx xx xx" /></label>
      <label>E-posta<input name="contact_email" type="email" defaultValue={item.contact_email || ""} placeholder="ornek@eposta.com" /></label>

      {akademik ? <>
        <p className="wide kayit-formu-bolum">Akademik künye</p>
        <label>Üniversite<input name="university" defaultValue={d.university || ""} placeholder="Örn. İstanbul Üniversitesi" /></label>
        <label>Bölüm / alan<input name="department" defaultValue={d.department || ""} placeholder="Örn. İşletme" /></label>
        <label>Akademik düzey<input name="academic_level" list="talep-duzenle-duzey" defaultValue={d.academic_level || ""} placeholder="Seçin ya da yazın" /></label>
        <label>Çalışma dili<input name="language" list="talep-duzenle-dil" defaultValue={d.language || ""} /></label>
        <datalist id="talep-duzenle-duzey"><option value="Lisans" /><option value="Yüksek Lisans" /><option value="Doktora" /><option value="Tıpta Uzmanlık" /><option value="Doçentlik" /></datalist>
        <datalist id="talep-duzenle-dil"><option value="Türkçe" /><option value="İngilizce" /><option value="Arapça" /><option value="Almanca" /></datalist>
      </> : null}

      <p className="wide kayit-formu-bolum">Kapsam ve plan</p>
      <label className="wide">Beklenen kapsam ve teslimler<textarea name="scope" defaultValue={d.scope || ""} placeholder="Hangi bölümler, hangi teslimler, özel istekler…" /></label>
      <p className="wide kayit-formu-not">Müşteriye gider: teklif oluştururken “Hizmet kapsamı”na bu metin aktarılır.</p>
      <label>Planlanan teslim tarihi<TarihSecici name="expected_close_date" defaultValue={item.expected_close_date ?? ""} /></label>
      <label>Talep kaynağı<input name="source" list="talep-duzenle-kaynak" defaultValue={item.source ?? ""} placeholder="Seçin ya da yazın" /></label>
      <datalist id="talep-duzenle-kaynak"><option value="WhatsApp" /><option value="Telefon" /><option value="Instagram" /><option value="Web sitesi" /><option value="E-posta" /><option value="Referans" /></datalist>
      {/* Sunucu temsilci alanını yalnızca crm.kayit.ata ile işliyor; alan da ona bağlı (yoksa seçim sessizce yok sayılıyordu). */}
      {izin("crm.kayit.ata") ? (
        <label className="wide">Satış temsilcisi
          <select name="assigned_employee_id" defaultValue={item.assigned_employee_id ?? ""}>
            <option value="">Atanmamış</option>
            {unlistedAssignee ? (
              <option value={item.assigned_employee_id ?? ""}>{unlistedAssignee} (atamaya kapalı)</option>
            ) : null}
            {(employees ?? []).map((e) => <option value={e.id} key={e.id}>{e.full_name}</option>)}
          </select>
        </label>
      ) : null}
      <label className="wide">İç not<textarea name="notes" defaultValue={item.notes ?? ""} placeholder="Görüşmeden notlar, hatırlatmalar" /></label>
      <p className="wide kayit-formu-not">Yalnızca ekip görür; teklife, sözleşmeye ve müşteri sayfasına aktarılmaz.</p>

      <div className="wide panel-form-actions kayit-formu-eylem">
        <p><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p>
        <button className="panel-primary">Değişiklikleri kaydet</button>
      </div>
    </form>
  );

  /* Bilgi satırı: boş alanlar "Belirtilmedi" yazmaz, satır hiç çizilmez
     (yalnızca hizmet ve teslim boşken bile görünür: satışçının doldurması
     gereken alanlar). */
  const bilgiler: [string, string | null, boolean?][] = [
    ["Hizmet", d.service_type || null, true],
    ["Çalışma türü", calismaTuru],
    ["Teslim", tarih(item.expected_close_date), true],
    ["Üniversite", d.university || null],
    ["Fakülte", d.faculty || null],
    ["Bölüm", d.department || null],
    ["Program", d.program || null],
    ["Danışman", d.advisor || null],
  ];

  return (
    <main className="crm-page-stack crm-request-detail-page talep">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">TLP-{item.id.slice(0, 8).toUpperCase()}</small>
          <h1>{item.title}</h1>
        </div>
        <div className="talep-bas-eylem">
          {/*
            Asıl işlem aşamaya göre: teklif öncesinde "Teklif oluştur",
            sonra talebin bulunduğu yere git. Eskiden sözleşme ya da iş
            aşamasındaki talepte de "Teklif oluştur" yazıyordu.
          */}
          {arsivde ? null : ileri ? (
            <Link className="panel-primary" href={ileri.href}>{ileri.label}</Link>
          ) : teklifCekmecesi("Teklif oluştur", "panel-primary")}
          {/*
            Diğer işlemler menüde. Çekmeceler sayfanın köküne çiziliyor
            (panel-drawer.tsx): menü kapansa da açık kalıyorlar.
          */}
          {/* Hatırlatıcı (02.12.2026): Takvim navigasyondan çıktı, takip kaydın üstünde (takip/). */}
          <HatirlaticiEylemi tur="talep" kayitId={item.id} baslik={musteri} takipler={acikTakipler} simdi={takipAni} />
          <details className="os-menu talep-menu">
            <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
            <div className="os-menu-list" role="menu">
              {/* Kayıt geçmişi (03.11.2026): eskiden yazışma çekmecesinin son sekmesiydi. */}
              <PanelModal triggerClassName="os-menu-item" triggerLabel="Kayıt geçmişi" title="Kayıt geçmişi" description="Alan değişiklikleri ve aşama geçişleri." kicker="TALEP" boy="buyuk">
                <RecordHistory opportunityId={item.id} />
              </PanelModal>
              <PanelDrawer triggerLabel="Düzenle" kicker={`TALEP · TLP-${item.id.slice(0, 8).toUpperCase()}`} title="Talebi düzenle" description="Talep, müşteri ve kapsam bilgileri. Değişiklik kayıt geçmişine yazılır." triggerClassName="os-menu-item" baslangicAcik={islem === "duzenle"}>
                {edit}
              </PanelDrawer>
              {/* Sunucu (assignOpportunity) crm.kayit.ata istiyor; düğme eskiden crm.talep.yonet'e bakıyordu (lib/crm-kayit-eylemleri.ts). */}
              {izin("crm.kayit.ata") && !arsivde ? (
                <PanelDrawer
                  triggerLabel={item.assigned_employee_id ? "Temsilciyi değiştir" : "Temsilci ata"}
                  kicker={`TALEP · TLP-${item.id.slice(0, 8).toUpperCase()}`}
                  title="Satış temsilcisi ata"
                  description="Talebi yürütecek temsilciyi seçin; seçilen kişi bilgilendirilir."
                  triggerClassName="os-menu-item"
                >
                  <form className="panel-form kayit-formu" action={assignOpportunity}>
                    <input type="hidden" name="opportunity_id" value={item.id} />
                    <label className="wide"><span>Satış temsilcisi<b className="req" aria-hidden="true">*</b></span>
                      <select
                        name="assigned_employee_id"
                        defaultValue={item.assigned_employee_id ?? ""}
                        required
                      >
                        <option value="">Temsilci seçin</option>
                        {(employees ?? []).map((e) => (
                          <option value={e.id} key={e.id}>
                            {e.full_name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="wide panel-form-actions kayit-formu-eylem">
                      <p>Talep bu kişinin listesine düşer.</p>
                      <button className="panel-primary">Temsilciyi kaydet</button>
                    </div>
                  </form>
                </PanelDrawer>
              ) : null}
              {/* Sözleşme ve iş aşamasında yeni teklif yine verilebilir (eski
                  sayfadaki kural: teklif aşaması dışında her zaman). */}
              {ileri && item.stage !== "proposal" ? teklifCekmecesi("Yeni teklif oluştur", "os-menu-item") : null}
              {/* createContractDirectly crm.sozlesme.yonet istiyor; yetkisizde düğme gösterilip reddedilmesin. */}
              {item.stage !== "proposal" && !arsivde && izin("crm.sozlesme.yonet") ? (
                <PanelDrawer
                  triggerLabel="Direkt sözleşme oluştur"
                  kicker="DİREKT SÖZLEŞME"
                  title={`${musteri} için sözleşme`}
                  description="Tutarı ve ödeme planını belirleyin; müşteri onayı beklenmeden sözleşme hemen oluşturulur."
                  triggerClassName="os-menu-item"
                >
                  <ProposalBuilderForm
                    opportunityId={item.id}
                    title={item.title}
                    scope={teklifKapsamiVarsayilani(item.request_details)}
                    representatives={temsilciler}
                    needsRepresentative={!item.assigned_employee_id}
                    mode="contract"
                  />
                </PanelDrawer>
              ) : null}
              {birakabilir ? (
                <PanelDrawer
                  triggerLabel="Listemden kaldır"
                  triggerClassName="os-menu-item is-danger"
                  kicker={`TALEP · TLP-${item.id.slice(0, 8).toUpperCase()}`}
                  title="Talebi listenden kaldır"
                  description="Talep silinmez; yöneticinin listesinde yazdığın sebeple görünür. Yönetici arşivler ya da başka birine atar."
                >
                  <form className="panel-form kayit-formu" action={talebiBirak}>
                    <input type="hidden" name="opportunity_id" value={item.id} />
                    <label className="wide"><span>Neden kaldırıyorsun?<b className="req" aria-hidden="true">*</b></span>
                      <textarea name="birakma_sebebi" required minLength={5} maxLength={500} rows={3} placeholder="Örn. Fiyatı yüksek buldu, başka bir yerle anlaştı." />
                    </label>
                    <div className="wide panel-form-actions kayit-formu-eylem">
                      <p>Sebep yazmadan kaldırılamaz.</p>
                      <button className="panel-danger">Listemden kaldır</button>
                    </div>
                  </form>
                </PanelDrawer>
              ) : null}
              {canArchive && !arsivde ? (
                /*
                  Kayıt SİLİNMİYOR: aşaması "lost" yapılıp arşive düşüyor
                  (request-status.ts'te adı "Arşivlendi") ve kayıt
                  geçmişiyle birlikte duruyor. Düğme eskiden "Sil" yazıyordu.
                  Sebebi arşivleyen kişi yazıyor; eskiden sabit bir metindi.
                */
                <PanelDrawer
                  triggerLabel="Arşivle"
                  triggerClassName="os-menu-item is-danger"
                  kicker={`TALEP · TLP-${item.id.slice(0, 8).toUpperCase()}`}
                  title="Talebi arşivle"
                  description="Kayıt silinmez: aşaması “Arşivlendi” olur, sebebi talebin üstünde ve kayıt geçmişinde kalır."
                >
                  <form className="panel-form kayit-formu" action={archiveOpportunity}>
                    <input type="hidden" name="opportunity_id" value={item.id} />
                    <label className="wide"><span>Arşiv sebebi<b className="req" aria-hidden="true">*</b></span>
                      <textarea
                        name="archive_reason"
                        required
                        minLength={3}
                        maxLength={500}
                        rows={3}
                        placeholder="Örn. Müşteri bütçe nedeniyle vazgeçti."
                        /* Satışçı kaldırırken yazdıysa yönetici yeniden yazmasın. */
                        defaultValue={item.birakma_sebebi ?? undefined}
                      />
                    </label>
                    <div className="wide panel-form-actions kayit-formu-eylem">
                      <p><b className="req" aria-hidden="true">*</b> işaretli alan zorunlu.</p>
                      <button className="panel-danger">Talebi arşivle</button>
                    </div>
                  </form>
                </PanelDrawer>
              ) : null}
            </div>
          </details>
        </div>
      </header>

      {/*
        SATIŞÇI KALDIRDI (20261022135951): yönetici kimin, ne zaman, neden
        bıraktığını görür ve karar verir — arşivler (sebep hazır gelir),
        başkasına atar (uyarı kendiliğinden kalkar) ya da aynı kişiye geri verir.
      */}
      {item.birakildi_at ? (
        <div className="talep-birakma" role="status">
          <p>
            <strong>{formatPersonName(birakanAdi) || "Satışçı"} talebi listesinden kaldırdı</strong>
            <small>{istanbulDateTime(item.birakildi_at, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</small>
            {item.birakma_sebebi ? <span><b>Sebep:</b> {item.birakma_sebebi}</span> : null}
          </p>
          {izin("crm.talep.yonet") ? (
            <form action={birakmayiGeriAl}>
              <input type="hidden" name="opportunity_id" value={item.id} />
              <button className="panel-secondary">Satışçıya geri ver</button>
            </form>
          ) : null}
        </div>
      ) : null}

      {/* Aşama çizgisi. Arşivlenen talepte çizgi yerine sebep. */}
      {arsivde ? (
        <p className="talep-arsiv">
          <span className="status-pill" data-tone="neutral">{requestStageNames.lost}</span>
          {/*
            Arşiv sebebi yazılıyordu ama hiçbir ekranda görünmüyordu: yazan
            kişi dışında kimse neden kapandığını bilmiyordu.
          */}
          {item.lost_reason ? <span><strong>Sebep:</strong> {item.lost_reason}</span> : null}
        </p>
      ) : (
        <ol className="talep-asama" aria-label={`Aşama: ${requestStageNames[item.stage] ?? item.stage}`}>
          {TALEP_ADIMLARI.map((ad, sira) => (
            <li key={ad} className={adim === null ? undefined : sira < adim ? "is-done" : sira === adim ? "is-current" : undefined} aria-current={sira === adim ? "step" : undefined}>
              <i aria-hidden="true" />
              <span>{ad}</span>
            </li>
          ))}
        </ol>
      )}

      {/*
        DETAY DÜZENİ (03.11.2026, iş detayıyla aynı): solda üstte müşteri ve
        iletişim kartları, altlarında müşterinin diğer kayıtları ve bu
        talebin bağlantıları; sağda talebin kendisi. Yazışmalar sağdan
        açılan çekmece yerine ortada açılan pencerede (rozet okununca söner).
        Kayıt geçmişi ⋯ menüsünde.
      */}
      <div className="kd-duzen-v4">
        <section className="panel-card opd-kart opd-musteri kd-musteri" aria-label="Müşteri">
          <div className="talep-musteri-kimlik">
            <span className="talep-avatar" aria-hidden="true">{musteri.split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("")}</span>
            <div>
              <h2>{musteri}</h2>
              {/* Müşterinin bütün kayıtları tek sayfada (/panel/crm/musteri). */}
              <small><Link className="personel-tumu" href={`/panel/crm/musteri/${item.id}`}>Müşteri sayfası</Link></small>
            </div>
          </div>
          {item.contact_phone || item.contact_email ? (
            <div className="opd-iletisim-dugmeleri">
            {item.contact_phone ? <a className="panel-secondary" href={`tel:${item.contact_phone}`}>Ara</a> : null}
            {item.contact_phone ? (
              <a className="panel-secondary" href={waMeAdresi(item.contact_phone, `Merhaba ${musteri},`)} target="_blank" rel="noreferrer">WhatsApp</a>
            ) : null}
            {item.contact_email ? <a className="panel-secondary" href={`mailto:${item.contact_email}`}>E-posta</a> : null}
            </div>
          ) : null}
          <dl className="talep-liste opd-musteri-liste">
            <div><dt>Telefon</dt><dd>{formatPhone(item.contact_phone) || <em>Yok</em>}</dd></div>
            <div><dt>E-posta</dt><dd>{item.contact_email || <em>Yok</em>}</dd></div>
            <div><dt>Satış temsilcisi</dt><dd>{representative ? formatPersonName(representative) : <em>Atanmamış</em>}</dd></div>
            <div><dt>Kaynak</dt><dd>{item.source || <em>Belirtilmedi</em>}</dd></div>
          </dl>
        </section>

        <section className="panel-card opd-kart kd-iletisim" aria-label="İletişim">
          <h2 className="opd-kart-baslik">İletişim</h2>
          <h3 className="opd-kanal-grup">Kurum içi</h3>
          <p className="opd-kanal-ozet">
            {!yorumOzeti ? "Yorumlar okunamadı"
              : yorumOzeti.sayi && yorumOzeti.son ? <>{yorumOzeti.sayi} yorum · son <time dateTime={yorumOzeti.son}>{ozetZamani(yorumOzeti.son)}</time></>
              : "Henüz yorum yok"}
          </p>
          <KanalDugmesi
            anahtar={`kanal:talep:${item.id}:yorum`}
            etiket="Yorumlar"
            olaylar={yorumOzeti?.baskalari ?? []}
            varsayilanGorulme={yorumOzeti?.benimSon ?? ""}
            title="Ekip içi yorumlar"
            description="Yalnızca ekip görür; müşteriye gitmez."
            kicker="TALEP"
          >
            <InternalComments opportunityId={item.id} contextType="request" contextId={item.id} gorunum="akis" />
          </KanalDugmesi>
          {whatsappEntegre || postaGorur ? (
            <>
              <h3 className="opd-kanal-grup">Müşteri</h3>
              {sonPostaZamani ? <p className="opd-kanal-ozet">Son posta <time dateTime={sonPostaZamani}>{ozetZamani(sonPostaZamani)}</time></p> : null}
              {whatsappEntegre ? (
                <KanalDugmesi
                  anahtar={`kanal:talep:${item.id}:whatsapp`}
                  etiket="WhatsApp"
                  olaylar={whatsappMesajlari[0]?.direction === "inbound" ? [whatsappMesajlari[0].createdAt] : []}
                  title={musteri}
                  kicker="WHATSAPP"
                >
                  <WhatsappAkisi mesajlar={whatsappMesajlari} numara={whatsappNumarasi} musteri={musteri} />
                </KanalDugmesi>
              ) : null}
              {postaGorur ? (
                <KanalDugmesi
                  anahtar={`kanal:talep:${item.id}:posta`}
                  etiket="Postalar"
                  olaylar={postalar.filter((posta) => posta.okunmamis).map((posta) => posta.son_mesaj_at ?? "").filter(Boolean)}
                  title={musteri}
                  kicker="POSTALAR"
                >
                  <PostaAkisi
                    postalar={postalar}
                    epostaVar={Boolean(item.contact_email)}
                eylem={izin("posta.yanitla") && item.contact_email ? (
                  <Link className="panel-primary" href={`/panel/posta/yeni?alici=${encodeURIComponent(item.contact_email)}&firsat=${encodeURIComponent(item.id)}${item.title ? `&konu=${encodeURIComponent(item.title)}` : ""}`}>Posta gönder</Link>
                ) : null}
                  />
                </KanalDugmesi>
              ) : null}
            </>
          ) : null}
        </section>

        {/* Müşterinin diğer kayıtları: bu bilgi yalnızca "Müşteri sorgula" penceresindeydi, sonra Ayrıntılar'daydı; kartta görünsün. */}
        <section className="panel-card opd-kart kd-alt-sol talep-gecmis" aria-label="Müşterinin diğer kayıtları">
          <h3 className="opd-kanal-grup">Müşterinin diğer kayıtları</h3>
                {gecmis && gecmis.total ? (
                  <>
                    <p className="talep-gecmis-ozet">
                      {gecmisSayilari.map(([ad, n]) => `${n} ${ad}`).join(" · ")}
                      {gecmis.contractedLabel ? <span> · sözleşme {gecmis.contractedLabel}</span> : null}
                    </p>
                    <ul>
                      {gecmis.items.map((kayit) => {
                        const icerik = (
                          <>
                            <span className="talep-gecmis-metin">
                              <b>{kayit.title}</b>
                              <small>{kayit.kindLabel}{kayit.amountLabel ? ` · ${kayit.amountLabel}` : ""} · {kayit.dateLabel}</small>
                            </span>
                            <span className="status-pill" data-tone={kayit.tone}>{kayit.statusLabel}</span>
                          </>
                        );
                        return (
                          <li key={kayit.key}>
                            {kayit.canOpen ? <Link href={kayit.href}>{icerik}</Link> : <div>{icerik}</div>}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : (
                  /*
                    Kısıtlı kullanıcıda geçmiş yalnızca ERİŞEBİLDİĞİ kayıtlardan
                    (findCustomerHistory). Boş olması "müşterinin başka kaydı yok"
                    demek değil: eskiden "ilk talebi" yazıyordu, oysa aynı talepte
                    "Geri dönen müşteri" notu durabiliyor (başka satışçının kaydı).
                  */
                  <p className="talep-bos">{izin("crm.musteri.sorgula") ? "Bu müşterinin başka kaydı yok; ilk talebi." : "Erişebildiğiniz başka kayıt yok."}</p>
                )}
        </section>

        {/* BAĞLANTILAR: bu talebin teklifi, sözleşmesi ve işi. */}
        <section className="panel-card opd-kart kd-alt-sag talep-gecmis" aria-label="Bağlantılar">
          <h3 className="opd-kanal-grup">Bağlantılar</h3>
          {gecerliTeklif || gecerliSozlesme || is ? (
                  <ul>
                    {gecerliTeklif ? (
                      <li>
                        <Link href={`/panel/crm/proposals/${gecerliTeklif.id}`}>
                          <span className="talep-gecmis-metin">
                            <b>Teklif {gecerliTeklif.proposal_no}{gecerliTeklif.revision_no ? ` · R${gecerliTeklif.revision_no}` : ""}</b>
                            <small>{money(Number(gecerliTeklif.amount), gecerliTeklif.currency || "TRY")}{teklifler.length > 1 ? ` · ${teklifler.length} teklif` : ""}</small>
                          </span>
                          <span className="status-pill">{TEKLIF_GRUP_ADLARI[teklifGrubu(gecerliTeklif)]}</span>
                        </Link>
                      </li>
                    ) : null}
                    {gecerliSozlesme ? (
                      <li>
                        <Link href={`/panel/crm/contracts/${gecerliSozlesme.id}`}>
                          <span className="talep-gecmis-metin">
                            <b>Sözleşme {gecerliSozlesme.contract_no}</b>
                            <small>{money(Number(gecerliSozlesme.amount), gecerliSozlesme.currency || "TRY")}</small>
                          </span>
                          <span className="status-pill">{contractStatusLabel(gecerliSozlesme.status)}</span>
                        </Link>
                      </li>
                    ) : null}
                    {is ? (
                      <li>
                        <Link href={`/panel/operations/${is.id}`}>
                          <span className="talep-gecmis-metin">
                            <b>İş</b>
                            <small>{isIlerleme !== null ? `%${isIlerleme} tamamlandı` : "Adım yok"}</small>
                          </span>
                          <span className="status-pill">{workflowStatusNames[is.status] ?? is.status}</span>
                        </Link>
                      </li>
                    ) : null}
                  </ul>
          ) : <p className="talep-bos">Henüz teklif yok.</p>}
        </section>

        <section className="panel-card talep-bilgi kd-ana" aria-label="Talep bilgileri">
          <h2>Talep bilgileri</h2>
          <dl className="talep-liste talep-liste--iki">
            {bilgiler.filter(([, deger, hep]) => deger || hep).map(([ad, deger]) => (
              <div key={ad}><dt>{ad}</dt><dd>{deger || <em>Belirtilmedi</em>}</dd></div>
            ))}
          </dl>
          <div className="talep-not">
            <h3>Kapsam</h3>
            {d.scope ? <p>{d.scope}</p> : <p className="talep-bos">Kapsam yazılmamış. “⋯ → Düzenle” ile eklenir.</p>}
          </div>
          {not ? (
            <div className="talep-not">
              <h3>İç not</h3>
              <p>{not}</p>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
