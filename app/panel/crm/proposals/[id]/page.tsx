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
import { waMeAdresi } from "@/lib/wa-me";
import { istanbulDateTime, todayInIstanbul } from "@/lib/istanbul-date";
import { TEKLIF_ADIMLARI, teklifAdimi } from "@/lib/teklif-asamalari";
import { TEKLIF_GRUP_ADLARI, teklifGrubu } from "@/lib/teklif-grubu";
import { installmentLabel, normalizePaymentSchedule } from "@/lib/payment-schedule";
import { formatSubject } from "@/lib/table-format";
import { WhatsappGonderDugmesi } from "../../whatsapp-gonder-dugmesi";
import { ShareSendLink } from "../../share-send-link";
import { ResmiBilgiUyarisi } from "../../resmi-bilgi-uyarisi";
import { PROPOSAL_STATUS_LABELS as labels, contractStatusLabel } from "../../status-labels";
import { resolvePublicHost } from "@/lib/public-host";
import { formatPersonName } from "@/lib/format-name";
import { organizationBrandName, proposalMessages } from "@/lib/customer-message-templates";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import {
  fastTrackProposalToContract,
  issueProposalLink,
  teklifBolumunuKaydet,
  updateProposal,
} from "../../proposal-actions";
import { PanelDrawer } from "../../../components/panel-drawer";
import { RecordHistory } from "../../record-history";
import "../../request-page.css";
import "../../crm.css";
import "../../kayit-detay/kayit-detay.css";
import "../../../components/kayit-formu.css";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { HizmetTuruOnerileri } from "../../hizmet-turu-onerileri";
import { liraYazisi } from "@/lib/turkish-amount";
import { modulGerek } from "@/lib/modul-kapisi";
import { InternalComments } from "../../internal-comments";
import { DetayKabugu } from "../../kayit-detay/detay/detay-kabugu";
import { Bolum, Satirlar } from "../../kayit-detay/detay/bolum";
import { BolumCekmecesi } from "../../kayit-detay/detay/bolum-cekmecesi";
import { YanMusteri, YanTakip } from "../../kayit-detay/detay/yan-panel";
import { KayitMenusu } from "../../kayit-menusu/kayit-menusu";
import { KayitIslemleri } from "../../kayit-menusu/kayit-islemleri";
import { kayitIslemOlayi, type KayitOzeti } from "../../kayit-menusu/tipler";
import { teklifEylemleri } from "@/lib/crm-kayit-eylemleri";
import { TEKLIF_BOLUMLERI, teklifBolumuDuzenlenebilir, type TeklifBolumu } from "@/lib/crm-bolumler/teklif";
import { gunEkle } from "@/lib/crm-takip";

/*
  TEKLİF DETAYI (2026-10): talep detayıyla aynı üç sütun.

  Üstte teklif no, başlık, durumuna göre asıl işlem (göndermeden önce
  "Müşteriye gönder", gönderdikten sonra "Sözleşmeye dönüştür",
  sözleşmesi varsa "Sözleşmeye git") ve "⋯" menüsü; altında aşama
  çizgisi. Solda müşteri ve müşteri bağlantısı (gönderim düğmeleri),
  ortada tutar, geçerlilik ve kapsam, sağda yorumlar ve kayıt geçmişi.

  Eskiden bağlantı kartı en üstte ayrı duruyor, 12 alanlık tablo tek
  kartta, işlemler en altta, kayıt geçmişi onun da altındaydı.
*/

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ islem?: string; sekme?: string }> };

const money = (value: number, currency: string) =>
  new Intl.NumberFormat("tr-TR", { style: "currency", currency }).format(value / 100);
/* Dilim şart: last_viewed_at ve created_at birer AN. Dilimsiz
   biçimlendirilince sunucunun UTC'si yazılıyor ve Türkiye'de gece
   00:00–03:00 arasında olan her şey bir önceki güne düşüyor. */
const tarih = (value: string | null) =>
  value ? istanbulDateTime(value, { day: "numeric", month: "long", year: "numeric" }) : null;
/** Geçerliliğe kalan gün (bugün = 0, geçmişse negatif); Türkiye takvimiyle. */
const kalanGun = (valid: string, bugun: string) => Math.round((Date.parse(valid) - Date.parse(bugun)) / 86_400_000);
/* Olay tarihi uzun ve günlü ("27 Ekim 2026 Salı"); gönderim ve görüntüleme birer AN, dilim şart. */
const uzunTarih = (value: string) => istanbulDateTime(value, { day: "numeric", month: "long", year: "numeric", weekday: "long" });
const KDV_ADI: Record<string, string> = { excluded: "KDV hariç", included: "KDV dahil", exempt: "KDV istisna" };

export default async function ProposalDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  /* Listenin dişli menüsündeki "Düzenle": hizmet ve ücret penceresi açık gelir. */
  const { islem, sekme } = await searchParams;
  /* Bozuk/kırpılmış kimlik "kayıt yok"tur: Postgres uuid olmayan değeri
     22P02 ile reddediyor ve sayfa onu çökme ekranına çeviriyordu. */
  if (!kimlikMi(id)) notFound();
  const { supabase, membership, modules, organization, izin } = await getPanelContext();
  modulGerek(modules, "crm");

  const [{ data, error }, { data: sozlesmeData }] = await Promise.all([
    supabase
      .from("crm_proposals")
      .select("id,proposal_no,title,scope,amount,net_amount,gross_amount,tax_status,currency,payment_plan,payment_schedule,valid_until,status,archive_reason,superseded_by,previous_revision_id,created_at,sent_at,first_viewed_at,last_viewed_at,view_count,revision_no,root_proposal_id,share_token,opportunity_id,updated_at,crm_opportunities!inner(id,customer_name,contact_email,contact_phone,title,assigned_employee_id,request_details)")
      .eq("id", id)
      .eq("organization_id", membership.organization_id)
      .maybeSingle(),
    /* Bu tekliften üretilen sözleşme: aşama çizgisinin son adımı ve
       "Sözleşmeye git". İptal/red edilenler sayılmaz. */
    supabase
      .from("crm_contracts")
      .select("id,contract_no,status")
      .eq("organization_id", membership.organization_id)
      .eq("proposal_id", id)
      .not("status", "in", "(rejected,cancelled)")
      .order("created_at", { ascending: false })
      .limit(1),
  ]);
  if (error) throw new Error("Teklif bilgileri okunamadı: " + error.message);
  if (!data) notFound();
  const sozlesme = ((sozlesmeData ?? []) as { id: string; contract_no: string; status: string }[])[0] ?? null;

  /*
    REVİZYON ZİNCİRİ (2026-10, sözleşme detayıyla eşitleme): aynı kökten
    çıkan bütün sürümler. Eskiden yalnızca "⋯ → Revizyon geçmişi" ayrı bir
    sayfaya gidiyordu; hangi sürümde olunduğu ve yenisinin olup olmadığı
    detayda görünmüyordu.
  */
  const kok = data.root_proposal_id ?? data.id;
  /* Hata OKUNUYOR: liste yutulduğunda sayfa "tek sürüm var" gibi
     görünüyordu. Müşteriye gitmiş bir belgede hangi sürümde olunduğunu
     yanlış göstermek, eksik göstermekten kötü. */
  const { data: revizyonData, error: revizyonHatasi } = await supabase
    .from("crm_proposals")
    .select("id,proposal_no,revision_no,status,archive_reason,superseded_by,amount,currency,created_at")
    .eq("organization_id", membership.organization_id)
    .or(`id.eq.${kok},root_proposal_id.eq.${kok}`)
    .order("revision_no", { ascending: true });
  if (revizyonHatasi) throw new Error("Teklif sürümleri okunamadı: " + revizyonHatasi.message);
  const revizyonlar = (revizyonData ?? []) as { id: string; proposal_no: string; revision_no: number; status: string; archive_reason: string | null; superseded_by: string | null; amount: number; currency: string; created_at: string }[];
  const oncekiRevizyon = data.previous_revision_id ? revizyonlar.find((r) => r.id === data.previous_revision_id) ?? null : null;
  const sonrakiRevizyon = data.superseded_by ? revizyonlar.find((r) => r.id === data.superseded_by) ?? null : null;
  // Ödeme takvimi: teklifte kayıtlı taksitler (tutar kuruş; eski kayıtlarda TL, normalize ediyor).
  const odemeTakvimi = normalizePaymentSchedule(data.payment_schedule ?? [], Number(data.amount));

  const customer = Array.isArray(data.crm_opportunities)
    ? data.crm_opportunities[0]
    : data.crm_opportunities;
  let representative: string | null = null;
  if (customer?.assigned_employee_id) {
    const { data: employee } = await supabase
      .from("hr_employees")
      .select("full_name")
      .eq("id", customer.assigned_employee_id)
      .eq("organization_id", membership.organization_id)
      .maybeSingle();
    representative = employee?.full_name ?? "Pasif personel";
  }
  // Paylaşım bağlantısı: token sabit (issue_crm_proposal_link mevcut
  // token'ı koruyor), bu yüzden bir kez üretildikten sonra kalıcı gösterilir.
  const publicHost = await resolvePublicHost(supabase, membership.organization_id);
  const shareUrl = data.share_token
    ? `https://${publicHost}/teklif/${data.share_token}`
    : "";
  const messages = shareUrl
    ? proposalMessages({
        organizationName: organizationBrandName({
          slug: organization.slug,
          displayName: organization.display_name,
          legalName: organization.name,
        }),
        customerName: formatPersonName(customer?.customer_name),
        documentNo: data.proposal_no,
        title: data.title,
        formattedAmount: money(Number(data.amount), data.currency || "TRY"),
        url: shareUrl,
      })
    : null;

  const waDurum = await getWhatsappStatus(membership.organization_id);
  const gonderimYolu = belgeGonderimYolu({
    kendiNumarasiBagli: waDurum.connected && waDurum.status !== "disabled",
    arvoKurumu: await arvoKurumuMu(supabase, membership.organization_id),
  });

  const locked = ["accepted", "rejected", "archived"].includes(data.status);
  /* Üçüncü katman: müşteriye gönderme ve sözleşmeye dönüştürme
     sunucuda anahtara bağlı (proposal-actions). Yetkisi olmayana
     düğme gösterip sunucuda reddetmek, hatayı tıklamadan önce
     söylememek demek. */
  const teklifYonetir = izin("crm.teklif.yonet");
  // Formdaki tutar, teklif oluşturulurken girildiği anlamda gösterilir:
  // KDV dahilse brüt, hariç/istisnaysa net. KDV durumu olmayan eski
  // kayıtlarda tutar olduğu gibi (brüt) düzenlenir.
  const taxStatus = ["excluded", "included", "exempt"].includes(data.tax_status)
    ? (data.tax_status as string)
    : null;
  const editableAmount =
    taxStatus && taxStatus !== "included"
      ? Number(data.net_amount ?? data.amount)
      : Number(data.amount);

  const { adim, kapanis } = teklifAdimi({
    status: data.status,
    view_count: data.view_count,
    archive_reason: data.archive_reason,
    superseded_by: data.superseded_by,
    sozlesmeVar: Boolean(sozlesme),
  });
  const musteri: string = formatPersonName(customer?.customer_name) || customer?.customer_name || "Müşteri";
  /* Kaydın açık hatırlatıcıları (RLS: kendi hatırlatıcıları; yönetici kurumunkileri). */
  const takipAni = new Date(simdiAn());
  const acikTakipler = await kayitTakipleri(supabase, membership.organization_id, "teklif", data.id);

  /* Postalar ve WhatsApp 02.12.2026'da detay sayfalarından kalktı (yorumlar ortak iskeletin sekmesinde). */
  // Düzenleme formundaki hizmet türü önerileri (Ayarlar → Hizmet türleri).
  const hizmetTurleri = await kurumHizmetTurleri(supabase, membership.organization_id);
  const bugun = todayInIstanbul();
  const kalan = data.valid_until && !locked ? kalanGun(data.valid_until, bugun) : null;
  const gecerlilikRozeti = kalan === null ? null
    : kalan < 0 ? { ton: "danger", ad: "Süresi doldu" }
    : kalan === 0 ? { ton: "warning", ad: "Son gün" }
    : kalan <= 3 ? { ton: "warning", ad: `${kalan} gün kaldı` }
    : { ton: "neutral", ad: `${kalan} gün kaldı` };
  const gonderBicimi = (sinif: string, etiket: string) => (
    <form action={issueProposalLink}>
      <input type="hidden" name="proposal_id" value={data.id} />
      <input type="hidden" name="redirect_to" value={`/panel/crm/proposals/${data.id}`} />
      <button className={sinif}>{etiket}</button>
    </form>
  );
  const sozlesmeyeDonustur = (sinif: string) => (
    <form action={fastTrackProposalToContract}>
      <input type="hidden" name="proposal_id" value={data.id} />
      <button className={sinif}>Sözleşmeye dönüştür</button>
    </form>
  );

  /*
    Üç düzenleme penceresi (müşteri, hizmet ve ücret, geçerlilik) aynı
    sunucu işlemini (updateProposal) çağırıyor ve işlem bütün alanları
    okuyor: pencerede olmayan bölümün değerleri GİZLİ alanla taşınıyor
    (sözleşme detayıyla aynı gerekçe — boş gelen alan kaydı silerdi).
    Ödeme planı açıklaması formdan kalktı, değeri korunuyor.
  */
  const teklifDegerleri: [string, string][] = [
    ["title", data.title ?? ""], ["scope", data.scope ?? ""], ["amount", liraYazisi(editableAmount)],
    ...(taxStatus ? [["tax_status", taxStatus] as [string, string]] : []),
    ["payment_plan", data.payment_plan ?? ""], ["valid_until", data.valid_until ?? ""],
  ];
  const musteriDegerleri: [string, string][] = [
    ["customer_name", customer?.customer_name ?? ""], ["contact_phone", customer?.contact_phone ?? ""], ["contact_email", customer?.contact_email ?? ""],
    ["service_type", String(customer?.request_details?.service_type ?? "")], ["academic_level", String(customer?.request_details?.academic_level ?? "")],
    ["university", String(customer?.request_details?.university ?? "")], ["department", String(customer?.request_details?.department ?? "")],
  ];
  const gizliAlanlar = (pencere: "hizmet" | "musteri" | "gecerlilik") => {
    const satirlar = pencere === "musteri" ? teklifDegerleri
      : pencere === "hizmet" ? [...musteriDegerleri, ...teklifDegerleri.filter(([ad]) => ad === "payment_plan" || ad === "valid_until")]
      : [...musteriDegerleri, ...teklifDegerleri.filter(([ad]) => ad !== "valid_until")];
    return <>{satirlar.map(([ad, deger]) => <input key={ad} type="hidden" name={ad} value={deger} />)}</>;
  };

  /*
    DETAY DÜZENİ (02.12.2026, onaylı Teklif Detayı): ortak iskelet
    (kayit-detay/detay/), talep detayıyla aynı. Dişli listedekiyle aynı
    kaynaktan (lib/crm-kayit-eylemleri.ts → teklifEylemleri); dört bölüm
    kendi çekmecesiyle düzenleniyor (lib/crm-bolumler/teklif.ts,
    proposal-actions.ts → teklifBolumunuKaydet). Eskiden dört kutu ortada
    açılan pencerelerdi ve her pencere bütün alanları gizli alanla
    taşıyordu. Müşteri bilgileri penceresi dişli → Düzenle'de; müşteri
    yanıtı ve kayıt geçmişi Etkinlik'te; müşteri bağlantısı, talep,
    sözleşme ve sürümler Bağlı kayıtlar'da.
  */
  const no = data.revision_no > 0 ? `${data.proposal_no} · R${data.revision_no}` : data.proposal_no;
  const surum = String(data.updated_at ?? data.created_at ?? "");
  const para = data.currency || "TRY";
  /* Tutar maskeli kullanıcı (tutar görünürlüğü kuralı) tutar bölümlerini düzenlemez; sunucu da reddeder. */
  const tutarGorunur = data.amount !== null && data.amount !== undefined;
  const bolumDurumu = { status: data.status, degisti: Boolean(data.superseded_by), sozlesmeVar: Boolean(sozlesme), tutarGorunur };
  const kayitOzeti: KayitOzeti = {
    tur: "teklif", id: data.id, no, musteri, konu: data.title, detay: `/panel/crm/proposals/${data.id}`, talepId: data.opportunity_id,
    temsilciId: customer?.assigned_employee_id ?? null, temsilciAdi: representative,
  };
  const eylemler = teklifEylemleri({ status: data.status, degisti: Boolean(data.superseded_by), sozlesmeVar: Boolean(sozlesme), gonderildi: Boolean(shareUrl), revizyonVar: data.revision_no > 0 || Boolean(data.root_proposal_id) }, izin);
  const grup = teklifGrubu(data);
  const cekmece = (bolum: TeklifBolumu, aciklama: string, alanlar: React.ReactNode) =>
    teklifBolumuDuzenlenebilir(bolum, bolumDurumu) ? (
      <BolumCekmecesi bolumId={bolum} baslik={TEKLIF_BOLUMLERI[bolum].baslik} kicker={`TEKLİF · ${no}`} aciklama={aciklama} action={teklifBolumunuKaydet} kayitId={data.id} bolum={bolum} surum={surum}>
        {alanlar}
      </BolumCekmecesi>
    ) : null;
  const hizmet = String(customer?.request_details?.service_type ?? "").trim() || null;

  const ozet = (
    <>
      {locked ? (
        <p className="teklif-kilit">
          {/* Arşivlenen tekliflerde kabul arşiv sebebinde (archive_reason). */}
          {data.status === "accepted" || data.archive_reason === "accepted"
            ? "Bu teklif müşteri tarafından onaylandı. Tutar ve içerik artık değiştirilemez; değişiklik gerekiyorsa yeni bir teklif oluşturun."
            : "Bu teklifin karar aşaması kapandı. Tutar ve içerik değiştirilemez."}
        </p>
      ) : null}
      <div className="detay-kart">
        <Bolum id="kapsam" baslik={TEKLIF_BOLUMLERI.kapsam.baslik} simge="belge" duzenle={cekmece("kapsam", "Teklif başlığı ve müşteriye giden hizmet kapsamı.", (<>
          <label className="wide"><span>Teklif başlığı<b className="req" aria-hidden="true">*</b></span><input name="title" defaultValue={data.title} required minLength={2} maxLength={180} /></label>
          <label className="wide"><span>Hizmet kapsamı (teslimatlar)<b className="req" aria-hidden="true">*</b></span><textarea name="scope" rows={8} defaultValue={data.scope ?? ""} required minLength={2} placeholder="Verilecek hizmetler ve teslimler" /></label>
          <p className="wide kayit-formu-not">Müşteriye gösterilir: teklif belgesinde ve müşteri sayfasında yer alır.</p>
        </>))}>
          <Satirlar satirlar={[
            ["Hizmet", hizmet],
            ["Teklif", data.title || null],
            ["Teslimatlar", data.scope ? <span className="kd-salt">{data.scope}</span> : null],
          ]} />
        </Bolum>
        <Bolum id="ucret" baslik={TEKLIF_BOLUMLERI.ucret.baslik} simge="ucret" duzenle={cekmece("ucret", "Tutar ve KDV. Ödeme takvimindeki taksitler yeni tutara oranla güncellenir.", (<>
          <label className="wide"><span>{/* İstisnada KDV yok. */ taxStatus === "included" ? "Tutar, KDV dahil (₺)" : taxStatus === "excluded" ? "Tutar, KDV hariç (₺)" : "Tutar (₺)"}<b className="req" aria-hidden="true">*</b></span><input name="amount" inputMode="decimal" autoComplete="off" defaultValue={liraYazisi(editableAmount)} required /></label>
          {taxStatus ? (
            <label className="wide">KDV durumu
              <select name="tax_status" defaultValue={taxStatus}>
                <option value="excluded">KDV Hariç</option>
                <option value="included">KDV Dahil</option>
                <option value="exempt">KDV İstisna</option>
              </select>
            </label>
          ) : null}
        </>))}>
          {tutarGorunur ? (
            /* Kalem modeli yok: teklif tek kalem (başlık × 1). Tablo onaylı tasarımın düzeni, veri bugünkü. */
            <div className="detay-tablo-kap">
              <table className="detay-tablo">
                <thead><tr><th>Kalem</th><th className="ikincil">Birim</th><th className="sayi ikincil">Adet</th><th className="sayi ikincil">Birim fiyat</th><th className="sayi">Tutar</th></tr></thead>
                <tbody><tr><td>{data.title}</td><td className="ikincil">Hizmet</td><td className="sayi ikincil">1</td><td className="sayi ikincil">{money(editableAmount, para)}</td><td className="sayi">{money(editableAmount, para)}</td></tr></tbody>
                <tfoot>
                  {taxStatus === "excluded" && data.gross_amount ? <tr><td colSpan={4}>KDV dahil toplam</td><td className="sayi">{money(Number(data.gross_amount), para)}</td></tr> : null}
                  <tr><td colSpan={4}>Toplam{taxStatus ? ` · ${KDV_ADI[taxStatus]}` : ""}</td><td className="sayi">{money(Number(data.amount), para)}</td></tr>
                </tfoot>
              </table>
            </div>
          ) : <p className="detay-bos">Tutarı görme yetkiniz yok.</p>}
        </Bolum>
        <Bolum id="odeme" baslik={TEKLIF_BOLUMLERI.odeme.baslik} simge="odeme" duzenle={cekmece("odeme", "Taksitler teklifte müşteriye sunuldu; sayısı, tutarı ya da vadesi yeni bir teklif sürümüyle değişir. Burada müşteri belgesindeki ödeme planı açıklaması düzenlenir.", (<>
          {odemeTakvimi.length ? (
            <div className="wide detay-tablo-kap">
              <table className="detay-tablo">
                <thead><tr><th>Taksit</th><th className="sayi">Tutar</th><th>Vade</th></tr></thead>
                <tbody>{odemeTakvimi.map((t) => <tr key={t.sequence}><td>{installmentLabel(t.label, t.sequence)}</td><td className="sayi">{money(t.amount, para)}</td><td>{t.due_date ? tarih(t.due_date) : t.trigger || "Tarih yok"}</td></tr>)}</tbody>
              </table>
            </div>
          ) : null}
          <label className="wide">Ödeme planı açıklaması<textarea name="payment_plan" rows={4} maxLength={500} defaultValue={data.payment_plan ?? ""} placeholder="Örn. Banka havalesi; ilk taksit sözleşmede, ikincisi teslimde." /></label>
        </>))}>
          {tutarGorunur && odemeTakvimi.length ? (
            <div className="detay-tablo-kap">
              <table className="detay-tablo">
                <thead><tr><th>Taksit</th><th className="sayi">Tutar</th><th>Vade</th></tr></thead>
                <tbody>{odemeTakvimi.map((t) => <tr key={t.sequence}><td>{installmentLabel(t.label, t.sequence)}</td><td className="sayi">{money(t.amount, para)}</td><td>{t.due_date ? tarih(t.due_date) : t.trigger || "Tarih yok"}</td></tr>)}</tbody>
              </table>
            </div>
          ) : !tutarGorunur ? <p className="detay-bos">Tutarı görme yetkiniz yok.</p> : <p className="detay-bos">Taksit girilmemiş.</p>}
          {data.payment_plan ? <p className="detay-bos">{data.payment_plan}</p> : null}
        </Bolum>
        <Bolum id="gecerlilik" baslik={TEKLIF_BOLUMLERI.gecerlilik.baslik} simge="takvim" duzenle={cekmece("gecerlilik", "Müşteri teklifi bu güne kadar onaylayabilir.", (
          <label className="wide">Teklif geçerlilik tarihi<TarihSecici name="valid_until" defaultValue={data.valid_until ?? ""} min={bugun} /></label>
        ))}>
          <Satirlar satirlar={[
            ["Teklif geçerlilik tarihi", data.valid_until ? <>{tarih(data.valid_until)}{gecerlilikRozeti ? <> <span className="status-pill" data-tone={gecerlilikRozeti.ton}>{gecerlilikRozeti.ad}</span></> : null}</> : null],
            ["Oluşturulma", tarih(data.created_at)],
            ["Sürüm", data.revision_no > 0 ? `R${data.revision_no}` : "İlk sürüm"],
          ]} />
        </Bolum>
      </div>
    </>
  );

  const etkinlik = (
    <div className="detay-kart">
      <Bolum id="yanit" baslik="Müşteri yanıtı" simge="eposta">
        <Satirlar satirlar={[
          ["Durum", labels[data.status] ?? data.status],
          ["Gönderim", data.sent_at ? uzunTarih(data.sent_at) : <em>Gönderilmedi</em>],
          ["İlk görüntüleme", data.first_viewed_at ? uzunTarih(data.first_viewed_at) : <em>Açılmadı</em>],
          ["Son görüntüleme", data.last_viewed_at ? uzunTarih(data.last_viewed_at) : <em>—</em>],
          ["Görüntülenme", data.view_count ? `${data.view_count} kez` : "0"],
        ]} />
      </Bolum>
      <Bolum id="gecmis" baslik="Kayıt geçmişi" simge="plan"><RecordHistory opportunityId={data.opportunity_id} /></Bolum>
    </div>
  );

  const bagli = (
    <div className="detay-kart">
      <Bolum id="musteri-baglantisi" baslik="Müşteri bağlantısı" simge="baglanti">
        {/*
          MÜŞTERİ BAĞLANTISI. Kendi numarasını bağlamamış kurumda WhatsApp
          eski usul (wa.me) sürüyor; teklifi Arvo'nun numarasından yollamak,
          müşteriye tanımadığı bir numaradan teklif göndermek olurdu.
        */}
        {shareUrl ? (
          <>
            <p className="teklif-baglanti" title={shareUrl}>{shareUrl.replace(/^https:\/\//, "")}</p>
            <Suspense fallback={null}><ResmiBilgiUyarisi organizationId={membership.organization_id} belge="teklif" /></Suspense>
            <div className="talep-iletisim">
              {customer?.contact_email && messages ? (
                <ShareSendLink kind="proposal" token={data.share_token} className="panel-secondary" href={`mailto:${encodeURIComponent(customer.contact_email)}?subject=${encodeURIComponent(messages.subject)}&body=${encodeURIComponent(messages.email)}`}>
                  E-posta ile gönder
                </ShareSendLink>
              ) : null}
              {gonderimYolu === "panel" ? (
                <WhatsappGonderDugmesi kind="proposal" token={data.share_token} musteriAdi={musteri} />
              ) : messages ? (
                <ShareSendLink kind="proposal" token={data.share_token} className="panel-secondary" newTab href={waMeAdresi(customer?.contact_phone, messages.whatsapp)}>
                  WhatsApp ile gönder
                </ShareSendLink>
              ) : null}
              <a className="panel-secondary" target="_blank" rel="noreferrer" href={shareUrl}>Önizle</a>
            </div>
          </>
        ) : locked ? (
          <p className="detay-bos">Bu teklif için bağlantı oluşturulmamış.</p>
        ) : (
          <p className="detay-bos">Henüz oluşturulmadı. “Teklifi gönder” bağlantıyı oluşturur; sonra e-posta ya da WhatsApp ile gönderilir.</p>
        )}
      </Bolum>
      <Bolum id="baglantilar" baslik="Bu teklifin kayıtları" simge="baglanti">
        <div className="talep-gecmis">
          <ul>
            <li><Link href={`/panel/crm/requests/${data.opportunity_id}`}><span className="talep-gecmis-metin"><b>Talep</b><small>{formatSubject(customer?.title) || "Talebe git"}</small></span></Link></li>
            {sozlesme ? <li><Link href={`/panel/crm/contracts/${sozlesme.id}`}><span className="talep-gecmis-metin"><b>Sözleşme {sozlesme.contract_no}</b><small>{contractStatusLabel(sozlesme.status)}</small></span></Link></li> : null}
            {oncekiRevizyon ? <li><Link href={`/panel/crm/proposals/${oncekiRevizyon.id}`}><span className="talep-gecmis-metin"><b>Önceki sürüm{oncekiRevizyon.revision_no ? ` · R${oncekiRevizyon.revision_no}` : ""}</b><small>{money(Number(oncekiRevizyon.amount), oncekiRevizyon.currency || "TRY")}</small></span></Link></li> : null}
            {sonrakiRevizyon ? <li><Link href={`/panel/crm/proposals/${sonrakiRevizyon.id}`}><span className="talep-gecmis-metin"><b>Yeni sürüm · R{sonrakiRevizyon.revision_no}</b><small>Bu teklif yeni sürümle değiştirildi</small></span></Link></li> : null}
          </ul>
        </div>
      </Bolum>
      {revizyonlar.length > 1 ? (
        <Bolum id="surumler" baslik={`Sürümler · ${revizyonlar.length}`} simge="plan">
          <ul className="ekip-liste teklif-revizyonlar">
            {[...revizyonlar].reverse().map((r) => {
              const rGrup = teklifGrubu(r);
              const bu = r.id === data.id;
              return (
                <li key={r.id}>
                  <Link href={`/panel/crm/proposals/${r.id}`} className={bu ? "is-active" : undefined} aria-current={bu ? "page" : undefined}>
                    <span className="ekip-dep-kod">{r.revision_no ? `R${r.revision_no}` : "İlk"}</span>
                    <span className="cari-hareket-metin"><b>{r.proposal_no}{bu ? " · bu sürüm" : ""}</b><small>{tarih(r.created_at)}</small></span>
                    <strong className="teklif-tutar-satir">{money(Number(r.amount), r.currency || "TRY")}</strong>
                    <span className="status-pill">{TEKLIF_GRUP_ADLARI[rGrup]}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Bolum>
      ) : null}
    </div>
  );

  // hata-tamam: yalnızca sekme etiketindeki sayı; okunamazsa sayı yazılmaz, yorumlar sekmede ayrıca okunuyor.
  const { count: yorumSayisi } = await supabase.from("crm_internal_comments").select("id", { count: "exact", head: true }).eq("organization_id", membership.organization_id).eq("opportunity_id", data.opportunity_id);
  return (
    <>
      <DetayKabugu
        tur="teklif"
        sekme={sekme}
        baslik={data.title}
        no={no}
        durum={{ etiket: kapanis ? (labels[data.status] ?? data.status) : TEKLIF_GRUP_ADLARI[grup], ton: statusTone(data.status) }}
        anaIslem={sozlesme ? (
          <Link className="panel-primary" href={`/panel/crm/contracts/${sozlesme.id}`}>Sözleşmeye git</Link>
        ) : locked || data.superseded_by || !teklifYonetir ? null : shareUrl ? (
          sozlesmeyeDonustur("panel-primary")
        ) : (
          gonderBicimi("panel-primary", "Teklifi gönder")
        )}
        menu={<KayitMenusu kayit={kayitOzeti} eylemler={eylemler} detayda />}
        asamalar={kapanis ? (
          <p className="talep-arsiv">
            <span className="status-pill" data-tone={statusTone(data.status)}>{labels[data.status] ?? data.status}</span>
            <span>{kapanis}</span>
          </p>
        ) : (
          <ol className="talep-asama" aria-label={`Durum: ${labels[data.status] ?? data.status}`}>
            {TEKLIF_ADIMLARI.map((ad, sira) => (
              <li key={ad} className={adim === null ? undefined : sira < adim ? "is-done" : sira === adim ? "is-current" : undefined} aria-current={sira === adim ? "step" : undefined}>
                <i aria-hidden="true" /><span>{ad}</span>
              </li>
            ))}
          </ol>
        )}
        ozet={ozet}
        /* Kurum içi yorumlar talebin zincirinde (teklif bağlamıyla); detayın Yorumlar sekmesinde, ana alanın genişliğinde. */
        yorumlar={<InternalComments opportunityId={data.opportunity_id} contextType="proposal" contextId={data.id} gorunum="sekme" />}
        yorumSayisi={yorumSayisi ?? undefined}
        etkinlik={etkinlik}
        bagli={bagli}
        yan={<>
          <YanMusteri ad={customer?.customer_name ?? musteri} alt={String(customer?.request_details?.university ?? "") || null} sorumlu={representative} eposta={customer?.contact_email} telefon={customer?.contact_phone} musteriSayfasi={`/panel/crm/musteri/${data.opportunity_id}`} />
          <YanTakip takipler={acikTakipler} simdi={takipAni} tur="teklif" kayitId={data.id} baslik={`${musteri} · ${data.proposal_no}`} />
        </>}
      />
      {/* Dişli menüsünün çekmeceleri (listedekilerin aynısı). */}
      <KayitIslemleri tur="teklif" varsayilanTarih={gunEkle(todayInIstanbul(takipAni), 1)} eylemler={eylemler.map((x) => x.anahtar)} />
      {/*
        Dişli → Düzenle (listeden ?islem=duzenle): müşteri iletişimi ve künye.
        Bölüm kalemleri teklifin kendi alanlarını düzenliyor; müşteri
        bilgileri talep kaydında ve bu pencere eskisi gibi updateProposal'a gidiyor.
      */}
      {!locked ? (
        <PanelDrawer tetikleyicisiz triggerLabel="Düzenle" acmaOlayi={kayitIslemOlayi("duzenle")} baslangicAcik={islem === "duzenle"} yerlesim="sag" kicker={`TEKLİF · ${no}`} title="Müşteri bilgileri" description="İletişim ve künye. Değişiklik müşteriye giden teklif bağlantısına da yansır.">
          <form className="panel-form kayit-formu" action={updateProposal}>
            <input type="hidden" name="proposal_id" value={data.id} />
            <input type="hidden" name="opportunity_id" value={customer?.id ?? ""} />
            <input type="hidden" name="current_details" value={JSON.stringify(customer?.request_details ?? {})} />
            {gizliAlanlar("musteri")}
            <p className="wide kayit-formu-bolum">Müşteri</p>
            <label className="wide"><span>Müşteri / kurum<b className="req" aria-hidden="true">*</b></span><input name="customer_name" defaultValue={customer?.customer_name ?? ""} required minLength={2} maxLength={180} /></label>
            <label>Telefon<input name="contact_phone" type="tel" inputMode="tel" defaultValue={customer?.contact_phone ?? ""} placeholder="05xx xxx xx xx" /></label>
            <label>E-posta<input name="contact_email" type="email" defaultValue={customer?.contact_email ?? ""} placeholder="ornek@eposta.com" /></label>
            <p className="wide kayit-formu-bolum">Hizmet ve akademik künye</p>
            <label>Hizmet türü<input name="service_type" list="hizmet-turu-onerileri" defaultValue={String(customer?.request_details?.service_type ?? "")} /><HizmetTuruOnerileri liste={hizmetTurleri.liste} /></label>
            <label>Akademik düzey<input name="academic_level" list="teklif-akademik-duzey" defaultValue={String(customer?.request_details?.academic_level ?? "")} placeholder="Seçin ya da yazın" /></label>
            <label>Üniversite<input name="university" defaultValue={String(customer?.request_details?.university ?? "")} placeholder="Örn. İstanbul Üniversitesi" /></label>
            <label>Bölüm / alan<input name="department" defaultValue={String(customer?.request_details?.department ?? "")} placeholder="Örn. İşletme" /></label>
            <datalist id="teklif-akademik-duzey"><option value="Lisans" /><option value="Yüksek Lisans" /><option value="Doktora" /><option value="Tıpta Uzmanlık" /><option value="Doçentlik" /></datalist>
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
