import { TarihSecici } from "@/app/panel/components/tarih-secici";
import { alanDegeriYazisi, type AlanYaniti } from "@/lib/is-akisi";
import { kayitTakipleri } from "../../takip/takip-sunucu";
import { simdi as simdiAn } from "../../../os/genel-bakis";
import Link from "next/link";
import { kimlikMi } from "@/lib/kimlik";
import { formatPersonName } from "@/lib/format-name";
import { TALEP_ADIMLARI, talepAdimiZincirle } from "@/lib/talep-asamalari";
import { tekrarsizNot } from "@/lib/talep-notu";
import { findCustomerHistory, type CustomerHistoryResult } from "../../customer-history-query";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { PanelDrawer } from "../../../components/panel-drawer";
import { teklifKapsamiVarsayilani } from "@/lib/teklif-kapsami";
import { InternalComments } from "../../internal-comments";
import { RecordHistory } from "../../record-history";
import {
  birakmayiGeriAl,
  talepBolumunuKaydet,
  updateOpportunity,
} from "../../actions";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { requestStageNames } from "../../request-status";
import { contractStatusLabel } from "../../status-labels";
import { teklifGrubu, TEKLIF_GRUP_ADLARI } from "@/lib/teklif-grubu";
import { workflowStatusNames } from "../../../operations/ops-shared";

const money = (value: number, currency: string) => new Intl.NumberFormat("tr-TR", { style: "currency", currency }).format(value / 100);
import "../../crm.css";
import "../../request-page.css";
import "../../kayit-detay/kayit-detay.css";
import "../../../components/kayit-formu.css";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { HizmetTuruOnerileri } from "../../hizmet-turu-onerileri";
import { modulGerek } from "@/lib/modul-kapisi";
import { statusTone } from "@/lib/status-tone";
import { DetayKabugu } from "../../kayit-detay/detay/detay-kabugu";
import { Bolum, Satirlar } from "../../kayit-detay/detay/bolum";
import { BolumCekmecesi } from "../../kayit-detay/detay/bolum-cekmecesi";
import { YanMusteri, YanTakip } from "../../kayit-detay/detay/yan-panel";
import { KayitMenusu } from "../../kayit-menusu/kayit-menusu";
import { KayitIslemleri } from "../../kayit-menusu/kayit-islemleri";
import { KayitIslemDugmesi } from "../../kayit-menusu/kayit-islem-dugmesi";
import { DugmeBaglanti } from "../../../components/ui";
import { kayitIslemOlayi, type KayitOzeti } from "../../kayit-menusu/tipler";
import { talepEylemleri } from "@/lib/crm-kayit-eylemleri";
import { TALEP_BOLUMLERI, talepBolumuDuzenlenebilir, type TalepBolumu } from "@/lib/crm-bolumler/talep";
import { gunEkle } from "@/lib/crm-takip";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { docentlikAcikMi, talepDocentlikOzeti } from "@/lib/docentlik/erisim";
import { DocentlikOzeti } from "../../../components/docentlik-ozeti";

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
  updated_at: string | null;
};

const tarih = (deger: string | null) =>
  deger ? new Date(`${deger}T00:00:00`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" }) : null;

export default async function RequestDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  /* Listenin dişli menüsündeki "Düzenle" buraya ?islem=duzenle ile geliyor. */
  searchParams: Promise<{ islem?: string; sekme?: string }>;
}) {
  const { id } = await params;
  const { islem, sekme } = await searchParams;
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
  const [{ data, error }, { data: employees, error: employeeError }, { data: turData }, { data: teklifData }, { data: sozlesmeData }, hizmetTurleri, { data: kurumAsamalari }, { data: yanitData, error: yanitHatasi }] =
    await Promise.all([
      supabase
        .from("crm_opportunities")
        .select(
          "id,title,customer_name,contact_email,contact_phone,stage,expected_close_date,source,notes,request_details,assigned_employee_id,step_template_set,lost_reason,birakildi_at,birakan_user_id,birakma_sebebi,updated_at",
        )
        .eq("id", id)
        .eq("organization_id", membership.organization_id)
        .maybeSingle(),
      supabase
        .from("hr_employees")
        .select("id,full_name,user_id,job_title")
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
      // hata-tamam: kurumun aşama ADLARI ve "Akademik künye"nin boşken görünmesi; okunamazsa yedek ad (request-status) ve künye verisi olan talepte künye yine görünür.
      supabase.from("organization_crm_stages").select("code,name").eq("organization_id", membership.organization_id).eq("is_active", true),
      /* Hizmetin özel alan yanıtları (20261213102346) ayrı okunur: sütun migration'dan önce yok, talep sayfası onsuz da açılsın. */
      supabase.from("crm_opportunities").select("hizmet_alanlari").eq("id", id).eq("organization_id", membership.organization_id).maybeSingle(),
    ]);
  // Yanıtlar okunamazsa satırlar gösterilmez; sebep günlükte. Talebin kendisi yukarıda ayrıca denetleniyor.
  if (yanitHatasi) console.error("[talep] hizmet yanıtları okunamadı", yanitHatasi.message);
  const hizmetYanitlari = (Array.isArray((yanitData as { hizmet_alanlari?: unknown } | null)?.hizmet_alanlari) ? (yanitData as { hizmet_alanlari: AlanYaniti[] }).hizmet_alanlari : []);
  /* Hata 404'e çevriliyordu: okuma düşünce ekran "kayıt bulunamadı"
     diyor, kullanıcı da kaydın silindiğini sanıyordu. Hatanın
     okunamaması "kayıt yok" demek değil. */
  if (error) throw new Error("Talep okunamadı: " + error.message);
  if (!data) notFound();
  if (employeeError) throw new Error("Satış temsilcileri okunamadı.");
  const item = data as Opportunity;
  const d = item.request_details ?? {};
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
  /* Dişli → Temsilci ata: aktif, talep alabilen personel (validateSalesEmployee ile aynı küme). */
  const temsilciSecenekleri = (employees ?? []).map((e) => ({ id: e.id, full_name: e.full_name, job_title: (e as { job_title?: string | null }).job_title ?? null }));
  /* Teklif aşamasından sonra asıl işlem talebin bulunduğu yere gitmek. */
  // Kaydın kendisi biliniyorsa doğrudan ona; eskiden hep listeye gidiyordu.
  const ileri = adim === 2 ? (gecerliTeklif ? { href: `/panel/crm/proposals/${gecerliTeklif.id}`, label: "Teklife git" } : { href: "/panel/crm/proposals", label: "Tekliflere git" })
    : adim === 3 ? (gecerliSozlesme ? { href: `/panel/crm/contracts/${gecerliSozlesme.id}`, label: "Sözleşmeye git" } : { href: "/panel/crm/contracts", label: "Sözleşmelere git" })
    : adim === 4 ? (is ? { href: `/panel/operations/${is.id}`, label: "İşe git" } : gecerliSozlesme ? { href: `/panel/crm/contracts/${gecerliSozlesme.id}`, label: "Sözleşmeye git" } : { href: "/panel/operations/isler", label: "İşlere git" })
    : null;
  /*
    "TEKLİF OLUŞTUR" SATIR MENÜSÜYLE AYNI ÇEKMECEDE (02.12.2026). Eskiden
    burada ayrı bir PanelDrawer kuruluyordu (ortada açılan pencere, "YENİ
    TEKLİF" başlığı); satır menüsündeki aynı işlem ise Yeni talep ile aynı
    sağ çekmecedeydi. Düğme artık sayfadaki KayitIslemleri çekmecesini
    açıyor (kayit-islem-dugmesi.tsx). Form, talep bağlantısı ve kapsam
    varsayılanı (OS-01, lib/teklif-kapsami.ts; kayitOzeti.kapsam) aynı.
  */
  /* Notta kapsamın tekrarı varsa çıkar (web sitesi formu ikisini de yazıyor). */
  const not = tekrarsizNot(item.notes, d.scope);

  /*
    Müşterinin bu talep dışındaki kayıtları: aynı telefon (son 10 hane) ya
    da ad soyad. "Müşteri sorgula" penceresiyle aynı sorgu ve yetki
    kuralı (RLS; satış personeli yalnızca görebildiğini görür). Okunamazsa
    sayfa düşmez, bölüm görünmez.
  */
  /*
    Postalar ve WhatsApp bu detaydan çıktı (02.12.2026): müşteriyle
    yazışmalar müşteri sayfasında ve Posta / WhatsApp uygulamalarında
    duruyor; detayda kurum içi yorumlar "Yorumlar" sekmesinde. İletişim
    bilgisi (e-posta, telefon) sağ panelde.
  */
  const [gecmis, unlistedAssignee, birakanAdi, { count: yorumSayisi }] = await Promise.all([
    findCustomerHistory(context, { phone: item.contact_phone, name: item.customer_name, excludeOpportunityId: item.id }, { maxItems: 4 })
      .catch((hata): CustomerHistoryResult | null => {
        console.error("[talep] müşteri geçmişi okunamadı", hata);
        return null;
      }),
    pasifTemsilciSozu,
    birakanAdiSozu,
    // hata-tamam: yalnızca sekme etiketindeki sayı; okunamazsa sayı yazılmaz, yorumların kendisi sekmede ayrıca okunuyor.
    supabase.from("crm_internal_comments").select("id", { count: "exact", head: true }).eq("organization_id", membership.organization_id).eq("opportunity_id", item.id),
  ]);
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



  /*
    DETAY DÜZENİ (02.12.2026, onaylı Talep Detayı): ortak iskelet
    (kayit-detay/detay/). Dişli listedekiyle aynı kaynaktan
    (lib/crm-kayit-eylemleri.ts); bölümler kendi çekmecesiyle düzenleniyor
    (lib/crm-bolumler/talep.ts, actions.ts → talepBolumunuKaydet). Eskiden
    ⋯ menüsü ve kartları sayfaya özel yazılmıştı; Kayıt geçmişi artık
    Etkinlik sekmesinde, bağlantılar Bağlı kayıtlar'da.
  */
  const no = `TLP-${item.id.slice(0, 8).toUpperCase()}`;
  const surum = item.updated_at ?? "";
  const kayitOzeti: KayitOzeti = {
    tur: "talep", id: item.id, no, musteri, konu: item.title, detay: `/panel/crm/requests/${item.id}`, talepId: item.id,
    temsilciId: item.assigned_employee_id, temsilciAdi: representative, kapsam: teklifKapsamiVarsayilani(item.request_details), birakmaSebebi: item.birakma_sebebi,
  };
  const eylemler = talepEylemleri({ stage: item.stage, atanmisMi: Boolean(item.assigned_employee_id), birakabilir }, izin);
  /* Aşama adı: önce kurumun kendi adı (liste sayfasıyla aynı sıra), yoksa yedek harita. Eskiden ham kod ("academic_review") yazabiliyordu. */
  const durumAdi = (kurumAsamalari ?? []).find((a) => a.code === item.stage)?.name || requestStageNames[item.stage] || item.stage;
  const kunyeGoster = akademik || (kurumAsamalari ?? []).some((a) => a.code === "academic_review");
  const cekmece = (bolum: TalepBolumu, aciklama: string, alanlar: React.ReactNode) =>
    talepBolumuDuzenlenebilir(bolum, item) ? (
      <BolumCekmecesi bolumId={bolum} baslik={TALEP_BOLUMLERI[bolum].baslik} kicker={`TALEP · ${no}`} aciklama={aciklama} action={talepBolumunuKaydet} kayitId={item.id} bolum={bolum} surum={surum}>
        {alanlar}
      </BolumCekmecesi>
    ) : null;

  /*
    DOÇENTLİK (13.12.2026). Hesaplayıcı kurumda açıksa talepten aday
    formu gönderilir ve son teslimin özeti burada görünür. Bağlantı
    oluşturma yetkisi olmayan ama talebi görebilen kişi (ör. şef) yalnızca
    özeti görür; hesaplayıcı kapalı kurumda bölüm hiç çizilmez.
  */
  const docentlikAcik = await docentlikAcikMi(supabase, membership.organization_id);
  const docentlikOzeti = docentlikAcik ? await talepDocentlikOzeti(supabase, membership.organization_id, item.id, true) : null;
  const docentlikGonderir = docentlikAcik && izin("crm.docentlik.kullan");
  const ozet = (
    <div className="detay-kart">
      <Bolum id="kapsam" baslik={TALEP_BOLUMLERI.kapsam.baslik} simge="belge" duzenle={cekmece("kapsam", "Müşteriye gider: teklif oluştururken “Hizmet kapsamı”na bu metin aktarılır.", (
        <label className="wide">Beklenen kapsam ve teslimler<textarea name="scope" rows={8} defaultValue={d.scope || ""} placeholder="Hangi bölümler, hangi teslimler, özel istekler…" /></label>
      ))}>
        {d.scope ? <p>{d.scope}</p> : <p className="detay-bos">Kapsam yazılmamış.</p>}
      </Bolum>
      <Bolum id="bilgiler" baslik={TALEP_BOLUMLERI.bilgiler.baslik} simge="bilgi" duzenle={cekmece("bilgiler", "Talep konusu, hizmet, kaynak ve hedef teslim. Değişiklik kayıt geçmişine yazılır.", (<>
        <label className="wide"><span>Talep konusu<b className="req" aria-hidden="true">*</b></span><input name="title" required minLength={2} maxLength={180} defaultValue={item.title} /></label>
        <label className="wide">Hizmet türü<input name="service_type" list="talep-bolum-hizmet" defaultValue={d.service_type || ""} /><HizmetTuruOnerileri liste={hizmetTurleri.liste} id="talep-bolum-hizmet" /></label>
        {calismaTurleri.length ? (
          <label className="wide">Çalışma türü
            <select name="step_template_set" defaultValue={item.step_template_set ?? ""}>
              <option value="">Öntanımlı</option>
              {calismaTurleri.map((tur) => <option value={tur.code} key={tur.code}>{tur.name}</option>)}
            </select>
          </label>
        ) : null}
        <label className="wide">İletişim kanalı (talep kaynağı)<input name="source" list="talep-bolum-kaynak" defaultValue={item.source ?? ""} placeholder="Seçin ya da yazın" /></label>
        <datalist id="talep-bolum-kaynak"><option value="WhatsApp" /><option value="Telefon" /><option value="Instagram" /><option value="Web sitesi" /><option value="E-posta" /><option value="Referans" /></datalist>
        <label className="wide">Hedef teslim<TarihSecici name="expected_close_date" defaultValue={item.expected_close_date ?? ""} /></label>
      </>))}>
        <Satirlar satirlar={[
          ["Hizmet", d.service_type || null],
          // Talepte girilen özel alan yanıtları; operasyona devirde işe bu hâliyle geçer.
          ...hizmetYanitlari.map((y) => [y.etiket, alanDegeriYazisi(y)] as [string, string]),
          ...(calismaTuru ? [["Çalışma türü", calismaTuru] as [string, string]] : []),
          ["İletişim kanalı", item.source || null],
          ["Hedef teslim", tarih(item.expected_close_date)],
        ]} />
      </Bolum>
      {kunyeGoster ? (
        <Bolum id="kunye" baslik={TALEP_BOLUMLERI.kunye.baslik} simge="kunye" duzenle={cekmece("kunye", "Fakülte, program ve danışman operasyonun künye penceresinden gelir; burada değişmez.", (<>
          <label className="wide">Üniversite<input name="university" defaultValue={d.university || ""} placeholder="Örn. İstanbul Üniversitesi" /></label>
          <label className="wide">Bölüm / alan<input name="department" defaultValue={d.department || ""} placeholder="Örn. İşletme" /></label>
          <label className="wide">Akademik düzey<input name="academic_level" list="talep-bolum-duzey" defaultValue={d.academic_level || ""} placeholder="Seçin ya da yazın" /></label>
          <label className="wide">Çalışma dili<input name="language" list="talep-bolum-dil" defaultValue={d.language || ""} /></label>
          <datalist id="talep-bolum-duzey"><option value="Lisans" /><option value="Yüksek Lisans" /><option value="Doktora" /><option value="Tıpta Uzmanlık" /><option value="Doçentlik" /></datalist>
          <datalist id="talep-bolum-dil"><option value="Türkçe" /><option value="İngilizce" /><option value="Arapça" /><option value="Almanca" /></datalist>
        </>))}>
          <Satirlar satirlar={[
            ["Üniversite", d.university || null],
            ...(d.faculty ? [["Fakülte", d.faculty] as [string, string]] : []),
            ["Bölüm", d.department || null],
            ...(d.program ? [["Program", d.program] as [string, string]] : []),
            ...(d.advisor ? [["Danışman", d.advisor] as [string, string]] : []),
            ["Akademik düzey", d.academic_level || null],
            ...(d.language ? [["Çalışma dili", d.language] as [string, string]] : []),
          ]} />
        </Bolum>
      ) : null}
      {not ? (
        /* İç not bölüm kalemiyle düzenlenmiyor: dişli → Düzenle (müşteri iletişimiyle birlikte). */
        <Bolum id="not" baslik="İç not" simge="belge"><p>{not}</p></Bolum>
      ) : null}
      {docentlikOzeti || docentlikGonderir ? (
        <Bolum id="docentlik" baslik="Doçentlik ön değerlendirmesi" simge="belge">
          {docentlikOzeti ? <DocentlikOzeti veri={docentlikOzeti} baglanti={docentlikGonderir} /> : <p className="detay-bos">Bu talep için teslim edilmiş doçentlik formu yok.</p>}
          {docentlikGonderir ? <p><Link href={`/panel/docentlik?talep=${item.id}`}>Doçentlik formu gönder</Link></p> : null}
        </Bolum>
      ) : null}
    </div>
  );

  const etkinlik = (
    <div className="detay-kart">
      <Bolum id="gecmis" baslik="Kayıt geçmişi" simge="plan"><RecordHistory opportunityId={item.id} /></Bolum>
    </div>
  );

  const bagli = (
    <div className="detay-kart">
      <Bolum id="baglantilar" baslik="Bu talebin kayıtları" simge="baglanti">
        <div className="talep-gecmis">
          {gecerliTeklif || gecerliSozlesme || is ? (
            <ul>
              {gecerliTeklif ? (
                <li><Link href={`/panel/crm/proposals/${gecerliTeklif.id}`}>
                  <span className="talep-gecmis-metin"><b>Teklif {gecerliTeklif.proposal_no}{gecerliTeklif.revision_no ? ` · R${gecerliTeklif.revision_no}` : ""}</b><small>{money(Number(gecerliTeklif.amount), gecerliTeklif.currency || "TRY")}{teklifler.length > 1 ? ` · ${teklifler.length} teklif` : ""}</small></span>
                  <span className="status-pill">{TEKLIF_GRUP_ADLARI[teklifGrubu(gecerliTeklif)]}</span>
                </Link></li>
              ) : null}
              {gecerliSozlesme ? (
                <li><Link href={`/panel/crm/contracts/${gecerliSozlesme.id}`}>
                  <span className="talep-gecmis-metin"><b>Sözleşme {gecerliSozlesme.contract_no}</b><small>{money(Number(gecerliSozlesme.amount), gecerliSozlesme.currency || "TRY")}</small></span>
                  <span className="status-pill">{contractStatusLabel(gecerliSozlesme.status)}</span>
                </Link></li>
              ) : null}
              {is ? (
                <li><Link href={`/panel/operations/${is.id}`}>
                  <span className="talep-gecmis-metin"><b>İş</b><small>{isIlerleme !== null ? `%${isIlerleme} tamamlandı` : "Adım yok"}</small></span>
                  <span className="status-pill">{workflowStatusNames[is.status] ?? is.status}</span>
                </Link></li>
              ) : null}
            </ul>
          ) : <p className="detay-bos">Henüz teklif yok.</p>}
        </div>
      </Bolum>
      <Bolum id="musteri-gecmisi" baslik="Müşterinin diğer kayıtları" simge="kisi">
        <div className="talep-gecmis">
          {gecmis && gecmis.total ? (
            <>
              <p className="talep-gecmis-ozet">
                {gecmisSayilari.map(([ad, n]) => `${n} ${ad}`).join(" · ")}
                {gecmis.contractedLabel ? <span> · sözleşme {gecmis.contractedLabel}</span> : null}
              </p>
              <ul>
                {gecmis.items.map((kayit) => {
                  const icerik = (<>
                    <span className="talep-gecmis-metin"><b>{kayit.title}</b><small>{kayit.kindLabel}{kayit.amountLabel ? ` · ${kayit.amountLabel}` : ""} · {kayit.dateLabel}</small></span>
                    <span className="status-pill" data-tone={kayit.tone}>{kayit.statusLabel}</span>
                  </>);
                  return <li key={kayit.key}>{kayit.canOpen ? <Link href={kayit.href}>{icerik}</Link> : <div>{icerik}</div>}</li>;
                })}
              </ul>
            </>
          ) : (
            /* Kısıtlı kullanıcıda geçmiş yalnızca ERİŞEBİLDİĞİ kayıtlardan (findCustomerHistory). */
            <p className="detay-bos">{izin("crm.musteri.sorgula") ? "Bu müşterinin başka kaydı yok; ilk talebi." : "Erişebildiğiniz başka kayıt yok."}</p>
          )}
        </div>
      </Bolum>
    </div>
  );


  return (
    <>
      <DetayKabugu
        tur="talep"
        sekme={sekme}
        baslik={item.title}
        no={<>Talep No: {no}</>}
        durum={{ etiket: durumAdi, ton: statusTone(item.stage) }}
        anaIslem={arsivde ? null : ileri ? <DugmeBaglanti href={ileri.href}>{ileri.label}</DugmeBaglanti> : <KayitIslemDugmesi eylem="teklif" kayit={kayitOzeti}>Teklif oluştur</KayitIslemDugmesi>}
        menu={<KayitMenusu kayit={kayitOzeti} eylemler={eylemler} detayda />}
        uyari={item.birakildi_at ? (
          /* SATIŞÇI KALDIRDI (20261022135951): yönetici arşivler, başkasına atar ya da aynı kişiye geri verir. */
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
        asamalar={arsivde ? (
          <p className="talep-arsiv">
            <span className="status-pill" data-tone="neutral">{requestStageNames.lost}</span>
            {item.lost_reason ? <span><strong>Sebep:</strong> {item.lost_reason}</span> : null}
          </p>
        ) : (
          <ol className="talep-asama" aria-label={`Aşama: ${durumAdi}`}>
            {TALEP_ADIMLARI.map((ad, sira) => (
              <li key={ad} className={adim === null ? undefined : sira < adim ? "is-done" : sira === adim ? "is-current" : undefined} aria-current={sira === adim ? "step" : undefined}>
                <i aria-hidden="true" /><span>{ad}</span>
              </li>
            ))}
          </ol>
        )}
        ozet={ozet}
        yorumlar={<InternalComments opportunityId={item.id} contextType="request" contextId={item.id} gorunum="sekme" />}
        yorumSayisi={yorumSayisi ?? undefined}
        etkinlik={etkinlik}
        bagli={bagli}
        yan={<>
          <YanMusteri ad={item.customer_name} alt={d.university || null} sorumlu={representative} eposta={item.contact_email} telefon={item.contact_phone} musteriSayfasi={`/panel/crm/musteri/${item.id}`} />
          <YanTakip takipler={acikTakipler} simdi={takipAni} tur="talep" kayitId={item.id} baslik={musteri} />
        </>}
      />
      {/* Dişli menüsünün çekmeceleri (listedekilerin aynısı) ve tam düzenleme (dişli → Düzenle; listeden ?islem=duzenle). */}
      <KayitIslemleri tur="talep" temsilciler={temsilciSecenekleri} varsayilanTarih={gunEkle(todayInIstanbul(takipAni), 1)} eylemler={[...new Set([...eylemler.map((x) => x.anahtar), ...(!arsivde && !ileri ? ["teklif"] : [])])]} />
      <PanelDrawer tetikleyicisiz triggerLabel="Düzenle" acmaOlayi={kayitIslemOlayi("duzenle")} baslangicAcik={islem === "duzenle"} yerlesim="sag" kicker={`TALEP · ${no}`} title="Talebi düzenle" description="Talep, müşteri ve kapsam bilgileri. Değişiklik kayıt geçmişine yazılır.">
        {edit}
      </PanelDrawer>
    </>
  );
}
