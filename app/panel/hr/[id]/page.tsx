import Link from "next/link";
import type { ReactNode } from "react";
import { ListeyeDon } from "@/app/panel/crm/listeye-don";
import { TALEP_ACIK_ASAMALARI, TALEP_SERIT_ADI } from "@/lib/talep-asamalari";
import { kimlikMi } from "@/lib/kimlik";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { ConfirmDeleteButton } from "../../accounts/confirm-delete-button";
import { statusTone } from "@/lib/status-tone";
import { formatPhone } from "@/lib/format-phone";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { isManagementDepartmentName, MANAGEMENT_EMPLOYMENT_STATUSES } from "@/lib/management-department";
import { PanelDrawer } from "../../components/panel-drawer";
import { CekmeceFormEylemi } from "../../components/cekmece-form-eylemi";
import { DurumEtiketi, SekmeBaglantilari } from "../../components/ui";
import { KisiYetkileri } from "../../settings/permissions/kisi-yetkileri";
import { primVerisi } from "../prim-verisi";
import { DAVET_DURUM_ADLARI, kisininDaveti, OKUNAN_DAVET_DURUMLARI } from "../davet-durumu";
import { PrimPenceresi } from "../prim-penceresi";
import { PersonelHareketleri } from "../personel-hareketleri";
import { personelSil, primOranlariniGuncelle, updateEmployee } from "../actions";
import { PersonelFormu } from "../personel-formu";
import { erisimDegistir, updateTeamMemberAccess, cancelInvitation } from "../team-actions";
import { applyPermissionProfile } from "../../settings/permissions/actions";
import { departmanaUygunProfiller, profilUygulandiMi } from "@/lib/yetki-profilleri";
import { PERMISSION_MODULES } from "@/lib/role-permissions";
import { InviteTeamForm } from "../invite-team-form";
import { TeamInviteLink } from "../invite-link";
import { uploadEmployeeDocument, deleteEmployeeDocument } from "../documents-actions";
import { roleNames } from "../role-names";
import { initials } from "../hr-icons";
import { requestStageNames } from "../../crm/request-status";
import { workflowStatusNames } from "../../operations/ops-shared";
import { MobilSatir } from "../../crm/table-cells";
import { teklifGrubu } from "@/lib/teklif-grubu";
import { gunOnce, oran } from "@/lib/liste-istatistik";
import { simdi } from "../../os/genel-bakis";
import { KanalDugmesi } from "../../crm/kayit-detay/kanal-dugmesi";
import { ozetZamani } from "../../crm/kayit-detay/akis-kanallari";
import { PostaAkisi, WhatsappAkisi, musteriPostalari, musteriWhatsapp } from "../../crm/musteri-yazismalari";
import { tl, gunYaz } from "@/app/panel/finance/fn/ortak";
import { modulGerek } from "@/lib/modul-kapisi";
import { ayinSonGunu, gunAnahtari } from "@/lib/rapor-donemi";
import { gerceklesme, ayEtiketi } from "@/lib/personel-hedefi";
import { hedefGerceklesmesi, type HedefSozlesmesi } from "@/lib/hedef-gerceklesmesi";
import { primHesapla, paraToplamlari, type PrimSatiri } from "@/lib/prim-motoru";
import { primMatrahiGorur, primTumunuGorur } from "@/lib/ik-sekmeleri";
import { primKaynaklari } from "../ucret/prim-kaynaklari";
import { primAdresi } from "../ucret/prim-hesaplama-bolumu";
import "../hr.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../components/kayit-formu.css";
import "./personel-detay.css";

/*
  PERSONEL DETAYI — SEKMELİ TAM SAYFA (11.12.2026, İK uçtan uca düzeni).

  Başlıkta "Personel › Ad Soyad", pozisyon · departman · çalışma durumu
  ve "Düzenle"; altında panelin ortak bağlantılı sekmeleri
  (SekmeBaglantilari, ?sekme=):

    Genel Bakış        kimlik, görev, iletişim ve işe giriş TEK yerde;
                       iletişim kanalları; bu ayın hedef özeti ve sayılar
    Bağlı kayıtlar     açık talepler, imzaladığı sözleşmeler, açık işler,
                       teslimler — her satır kaydın kendi tam sayfasına
    Özlük              gizlilik sözleşmesi ve belgeler ("Belge ekle")
    Erişim ve Yetkiler panel erişimi ve davet, kişi yetkileri, panel
                       hareketleri
    Ücret ve Prim      prim önizleme/tahakkuk/ödeme durumu, oranlı prim
                       ayarları ve eski prim hesabı, maaş/hakediş

  Eskiden (03.11.2026–10.12.2026) tek ekranlık bir kart düzeniydi:
  kişi kartı + "Personel ayrıntıları" penceresi aynı bilgiyi iki kez
  gösteriyordu, "Ara"/"E-posta" düğmeleri hemen altındaki bağlantılarla
  aynı işi yapıyordu, "Üstündekiler" başlığı altında sekiz kutu ortada
  açılan pencerelere gidiyordu. Pencereler kalktı; her bölüm kendi
  sekmesinde, yetkisi olana.

  YETKİ: her sekme kendi yetkisiyle görünür; adresle istenen yetkisiz
  sekme 404 (Ücret ve Hakediş sekmeleriyle aynı kural). Eski pencere
  adresleri çalışmaya devam ediyor: ?pencere=prim ve ?prim_* → Ücret ve
  Prim, ?pencere=yetki ve ?hareket/?hsayfa → Erişim ve Yetkiler (alt
  bileşenler adreslerini hâlâ bu parametrelerle kuruyor).

  SATIŞ, İMZA ANINDAKİ TEMSİLCİYE (11.12.2026): imzalı sözleşmeler ve
  aylık hedefin gerçekleşmesi crm_contracts.imza_temsilcisi_id'den
  (lib/hedef-gerceklesmesi) — Hedefler ekranı ve satış hedef primiyle
  aynı kural. Eskiden talebin BUGÜNKÜ sorumlusundan okunuyordu; imzadan
  sonra devredilen talepte satış yeni sorumlunun profiline geçiyordu.
*/

type Department = { id: string; name: string; is_active: boolean };
type Employee = { id: string; user_id: string | null; department_id: string | null; employee_no: string | null; full_name: string; job_title: string | null; email: string | null; phone: string | null; employment_type: string; employment_status: string; start_date: string | null; can_receive_sales_requests: boolean; commission_rate: number; operation_commission_rate: number };
type Member = { user_id: string; role: string; is_active: boolean };
type Invitation = { id: string; email: string; role: string; status: string; expires_at: string; error_message: string | null; created_at: string };
type Doc = { id: string; file_name: string; file_size: number | null; created_at: string };
type Talep = { id: string; title: string | null; customer_name: string | null; stage: string | null; created_at: string };
type Is = { id: string; title: string; customer_name: string | null; status: string; due_date: string | null };
type Gizlilik = { id: string; agreement_no: string; status: string; created_at: string; signed_at: string | null; signer_name: string | null };
type Imzali = HedefSozlesmesi & { id: string; contract_no: string | null; title: string | null; created_at: string; crm_opportunities: { customer_name: string | null } | null };
type OnayliSatir = { donem: string; tutar: number; para_birimi: string; hakedis_id: string | null; hr_hakedisler: { durum: string; odendi_on: string | null } | null };

const GIZLILIK_DURUMU: Record<string, [string, string]> = { signed: ["İmzalandı", "success"], revoked: ["İptal", "danger"] };
const DURUM_ADI: Record<string, string> = { active: "Aktif", on_leave: "İzinli", inactive: "Pasif", terminated: "İşten ayrıldı" };
const DURUM_TONU: Record<string, string> = { active: "success", on_leave: "warning", inactive: "neutral", terminated: "danger" };
const TIP_ADI: Record<string, string> = { full_time: "Tam zamanlı", part_time: "Yarı zamanlı", contractor: "Sözleşmeli", intern: "Stajyer" };
/* Prim satırının durumu, kullanıcının diliyle: taslak henüz bir şey yazmadı, onaylı satır tahakkuk etti. */
const PRIM_DURUMU: Record<PrimSatiri["durum"], [string, string]> = { yeni: ["Önizleme · onay bekliyor", "info"], duzeltme: ["Düzeltme · onay bekliyor", "warning"], onayli: ["Tahakkuk etti", "success"] };
/* Para: Finans'ın gösterimi (tl); tl yalnızca TRY/USD tanıyor, başka birim Intl ile yazılır (sessizce ₺ olmasın). */
const para = (kurus: number, birim = "TRY") => (birim === "TRY" || birim === "USD" ? tl(kurus, birim) : new Intl.NumberFormat("tr-TR", { style: "currency", currency: birim }).format(kurus / 100));
const fileSize = (bytes: number | null) => { if (!bytes) return "—"; const kb = bytes / 1024; return kb < 1024 ? `${kb.toFixed(0)} KB` : `${(kb / 1024).toFixed(1)} MB`; };
/* Tarih: Finans'ın gösterimi (gg.aa.yyyy); damga Türkiye gününe çevrilip yazılır. */
const gun = (deger: string | null | undefined) => (deger ? gunYaz(gunAnahtari(deger)) : "—");
const yuzde = (deger: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 }).format(deger);
/** Kıdem: işe girişten bugüne (Türkiye takvimiyle) yıl ve ay. */
function kidem(baslangic: string, bugun: string) {
  const [by, ba] = baslangic.split("-").map(Number);
  const [y, a] = bugun.split("-").map(Number);
  const ay = (y - by) * 12 + (a - ba);
  if (ay < 1) return "Bu ay başladı";
  const yil = Math.floor(ay / 12);
  return [yil ? `${yil} yıl` : "", ay % 12 ? `${ay % 12} ay` : ""].filter(Boolean).join(" ");
}
/*
  Açık talep: talepler listesinin "Aktif" kümesi (lib/talep-asamalari.ts).
  Eskiden kazanılan ve kaybedilen dışındaki her aşama sayılıyordu: başlıkta
  58 yazıp "tümünü gör" talepler listesinde 4 kayıt açıyordu.
*/
const AKTIF_ASAMALAR = [...TALEP_ACIK_ASAMALARI];
/* Açık iş: işler listesinde görünen küme (tamamlanıp arşive gönderilmeyi bekleyen dahil). */
const LISTEDEKI_IS_DURUMLARI = ["planned", "in_progress", "blocked", "completed"];
const LISTE = 6;

const SEKMELER = [
  ["genel", "Genel Bakış"], ["bagli", "Bağlı kayıtlar"], ["ozluk", "Özlük"], ["erisim", "Erişim ve Yetkiler"], ["ucret", "Ücret ve Prim"],
] as const;
type Sekme = (typeof SEKMELER)[number][0];

type Arama = { sekme?: string; pencere?: string; prim?: string; prim_bas?: string; prim_bit?: string; prim_is?: string; prim_kart?: string; hareket?: string; hsayfa?: string };

/** Eski pencere adresleri (?pencere=prim, ?hareket=…) ilgili sekmeye düşer. */
function sekmeCoz(a: Arama): string {
  if (a.sekme) return a.sekme;
  if (a.pencere === "prim" || a.prim || a.prim_bas || a.prim_bit || a.prim_is || a.prim_kart) return "ucret";
  if (a.pencere === "yetki" || a.hareket || a.hsayfa) return "erisim";
  return "genel";
}

function Bolum({ baslik, sayi, eylem, aciklama, children, etiket }: { baslik: string; sayi?: number | null; eylem?: ReactNode; aciklama?: ReactNode; children: ReactNode; etiket?: string }) {
  return (
    <section className="panel-card ik-bolum" aria-label={etiket ?? baslik}>
      <header className="ik-bolum-bas">
        <div>
          <h2>{baslik}{sayi != null ? <small className="ik-bolum-sayi">{sayi}</small> : null}</h2>
          {aciklama ? <p>{aciklama}</p> : null}
        </div>
        {eylem ? <div className="ik-bolum-eylem">{eylem}</div> : null}
      </header>
      {children}
    </section>
  );
}

const Bos = ({ children }: { children: ReactNode }) => <p className="ik-bos">{children}</p>;

export default async function EmployeeDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Arama> }) {
  const { id } = await params;
  /* Bozuk/kırpılmış kimlik "kayıt yok"tur: Postgres uuid olmayan değeri 22P02 ile reddediyor. */
  if (!kimlikMi(id)) notFound();
  const arama = await searchParams;
  const { supabase, membership, userId, modules, organization, izin, isPlatformOwner, yetkiler } = await getPanelContext();
  modulGerek(modules, "hr");
  const org = membership.organization_id;
  const crmVar = modules.some((m) => m.code === "crm");
  const opsVar = modules.some((m) => m.code === "operations");

  const canManageTeam = izin("hr.ekip.yonet");
  const personelYonetir = izin("hr.personel.yonet");
  const primGorebilir = isPlatformOwner || izin("hr.prim.gor");
  const primDokumu = primTumunuGorur(yetkiler);
  const matrahGorur = primMatrahiGorur(yetkiler);
  const gizlilikGorur = izin("hr.gizlilik.gor");
  const hareketGorur = izin("hr.hareket.gor");
  const maasGorur = izin("hr.maas.yonet");
  const postaGorur = izin("posta.gor");
  /* Oranlı prim ayarı para bilgisi: prim görebilen ya da personeli yöneten görür (eskiden profili açan herkes görüyordu). */
  const oranGorur = primGorebilir || personelYonetir;

  const gorunur: Record<Sekme, boolean> = {
    genel: true,
    bagli: crmVar || opsVar,
    ozluk: canManageTeam || gizlilikGorur,
    erisim: canManageTeam || hareketGorur || izin("settings.yetki.yonet"),
    ucret: primGorebilir || primDokumu || maasGorur || oranGorur,
  };
  const istenen = sekmeCoz(arama);
  if (!SEKMELER.some(([k]) => k === istenen) || !gorunur[istenen as Sekme]) notFound();
  const sekme = istenen as Sekme;

  /*
    SORGULAR İKİ ADIMDA: personel kaydına bağlı olmayan her şey adresteki
    kimlikle personel kaydıyla AYNI ANDA okunuyor. Sekmeye özel ağır okumalar
    (eski prim kütüğü, prim motoru, yazışmalar) yalnızca o sekmede.
    Sayılar ayrı "count" sorgularından: listeler LISTE kadar satır okuyor
    ve sınırlı listeden sayım almak yanlış rakam gösterir (check:rakamlar).
  */
  const bos = Promise.resolve({ data: [], count: 0, error: null });
  const bugun = todayInIstanbul();
  const buAyBasi = `${bugun.slice(0, 7)}-01`;
  const [
    { data: employeeData, error: employeeError },
    { data: departmentData },
    docResult, talepResult, talepSayisi, isResult, isSayisi,
    sozlesmeSonuc, teklifSonuc, teslimSonuc,
    prim, gizlilikSonuc, hedefSonuc, maasSonuc, hakedisSonuc, onayliSonuc, primKaynak,
  ] = await Promise.all([
    supabase.from("hr_employees").select("id,user_id,department_id,employee_no,full_name,job_title,email,phone,employment_type,employment_status,start_date,can_receive_sales_requests,commission_rate,operation_commission_rate").eq("id", id).eq("organization_id", org).maybeSingle(),
    supabase.from("hr_departments").select("id,name,is_active").eq("organization_id", org).order("name"),
    canManageTeam && sekme === "ozluk" ? supabase.from("hr_employee_documents").select("id,file_name,file_size,created_at").eq("organization_id", org).eq("employee_id", id).order("created_at", { ascending: false }) : Promise.resolve({ data: [] as Doc[], error: null }),
    crmVar ? supabase.from("crm_opportunities").select("id,title,customer_name,stage,created_at").eq("organization_id", org).eq("assigned_employee_id", id).in("stage", AKTIF_ASAMALAR).order("created_at", { ascending: false }).limit(LISTE) : bos,
    crmVar ? supabase.from("crm_opportunities").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("assigned_employee_id", id).in("stage", AKTIF_ASAMALAR) : bos,
    opsVar ? supabase.from("operation_workflows").select("id,title,customer_name,status,due_date").eq("organization_id", org).eq("assigned_employee_id", id).in("status", LISTEDEKI_IS_DURUMLARI).order("due_date", { ascending: true, nullsFirst: false }).limit(LISTE) : bos,
    opsVar ? supabase.from("operation_workflows").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("assigned_employee_id", id).in("status", LISTEDEKI_IS_DURUMLARI) : bos,
    /* İmzalı sözleşmeler İMZA ANINDAKİ temsilciden (yukarıdaki not); ömür boyu sayı ve 90 gün için hepsi okunuyor (kişi başına küçük küme). */
    crmVar ? supabase.from("crm_contracts").select("id,contract_no,title,amount,currency,status,signed_at,created_at,imza_temsilcisi_id,crm_opportunities(customer_name)").eq("organization_id", org).eq("imza_temsilcisi_id", id).in("status", ["signed", "completed"]) : bos,
    crmVar && sekme === "bagli" ? supabase.from("crm_proposals").select("status,archive_reason,superseded_by,crm_opportunities!inner(assigned_employee_id)").eq("organization_id", org).eq("crm_opportunities.assigned_employee_id", id) : bos,
    opsVar && sekme === "bagli" ? supabase.from("operation_workflows").select("id,title,customer_name,due_date,delivered_at").eq("organization_id", org).eq("assigned_employee_id", id).not("delivered_at", "is", null).order("delivered_at", { ascending: false }).limit(LISTE) : bos,
    /* Eski oranlı prim kütüğü kurum genelinden hesaplanıyor: yalnızca Ücret ve Prim sekmesinde, yetkisi olana. */
    primGorebilir && sekme === "ucret" ? primVerisi(supabase, org) : Promise.resolve(null),
    gizlilikGorur && (sekme === "ozluk" || sekme === "genel") ? supabase.from("hr_confidentiality_agreements").select("id,agreement_no,status,created_at,signed_at,signer_name").eq("organization_id", org).eq("employee_id", id).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
    crmVar ? supabase.from("hr_personel_hedefleri").select("tutar").eq("organization_id", org).eq("employee_id", id).eq("donem", buAyBasi).maybeSingle() : Promise.resolve({ data: null, error: null }),
    maasGorur && sekme === "ucret" ? supabase.from("hr_maaslar").select("anlasilan_net,odendi_on,odenen").eq("organization_id", org).eq("employee_id", id).eq("donem", buAyBasi).maybeSingle() : Promise.resolve({ data: null, error: null }),
    maasGorur && sekme === "ucret" ? supabase.from("hr_hakedisler").select("tutar,durum").eq("organization_id", org).eq("employee_id", id).eq("durum", "bekliyor") : Promise.resolve({ data: [], error: null }),
    /* Onaylanan (tahakkuk eden) primler ve hakediş/ödeme durumu; RLS hr.prim.gor / hr.prim.onayla. */
    primDokumu && sekme === "ucret" ? supabase.from("hr_prim_satirlari").select("donem,tutar,para_birimi,hakedis_id,hr_hakedisler(durum,odendi_on)").eq("organization_id", org).eq("employee_id", id).order("donem", { ascending: false }).limit(500) : Promise.resolve({ data: [], error: null }),
    /* Bu ayın prim önizlemesi, Prim Hesaplama ekranıyla AYNI motordan (lib/prim-motoru). */
    primDokumu && sekme === "ucret" ? primKaynaklari(supabase, org) : Promise.resolve(null),
  ]);
  if (employeeError) throw new Error("Personel okunamadı: " + employeeError.message);
  if (!employeeData) notFound();
  /* Okunamayan liste "kayıt yok" diye çizilmez (check:okunamayan): hedef özeti 0, sözleşme listesi boş görünürdü. */
  for (const [ad, r] of [["Belgeler", docResult], ["Talepler", talepResult], ["Talep sayısı", talepSayisi], ["İşler", isResult], ["İş sayısı", isSayisi], ["Sözleşmeler", sozlesmeSonuc], ["Teklifler", teklifSonuc], ["Teslimler", teslimSonuc], ["Gizlilik sözleşmeleri", gizlilikSonuc]] as const) {
    const hata = (r as { error?: { message: string } | null }).error;
    if (hata) throw new Error(`${ad} okunamadı: ${hata.message}`);
  }
  const employee = employeeData as Employee;
  const departments = (departmentData ?? []) as Department[];
  const departmentName = employee.department_id ? departments.find((d) => d.id === employee.department_id)?.name ?? null : null;

  /* İkinci adım: personel kaydındaki alanlara bağlı olanlar (hesap, e-posta, telefon). */
  const profilOkunur = izin("settings.yetki.yonet") && Boolean(employee.user_id);
  const bosIstisna = Promise.resolve({ data: [] as { key: string; acik: boolean }[] });
  const [memberResult, invitationResult, whatsapp, postalar, kisiModulSonuc, kisiYetkiSonuc] = await Promise.all([
    canManageTeam && employee.user_id ? supabase.from("organization_memberships").select("user_id,role,is_active").eq("organization_id", org).eq("user_id", employee.user_id).maybeSingle() : Promise.resolve({ data: null }),
    canManageTeam && !employee.user_id && employee.email ? supabase.from("organization_invitations").select("id,email,role,status,expires_at,error_message,created_at").eq("organization_id", org).in("status", [...OKUNAN_DAVET_DURUMLARI]) : Promise.resolve({ data: [] as Invitation[] }),
    crmVar && sekme === "genel" ? musteriWhatsapp(org, employee.phone) : Promise.resolve({ numara: null, mesajlar: [] }),
    postaGorur && sekme === "genel" ? musteriPostalari(supabase, org, { talepIdleri: [], eposta: employee.email, ilgilenenKullanici: employee.user_id }) : Promise.resolve([]),
    profilOkunur && sekme === "erisim" ? supabase.from("member_module_permissions").select("module_key,can_access").eq("organization_id", org).eq("user_id", employee.user_id!) : bosIstisna,
    profilOkunur && sekme === "erisim" ? supabase.from("member_capability_permissions").select("capability_key,allowed").eq("organization_id", org).eq("user_id", employee.user_id!) : bosIstisna,
  ]);
  const kisiModul = new Map(((kisiModulSonuc.data ?? []) as { module_key?: string; can_access?: boolean }[]).map((r) => [String(r.module_key), Boolean(r.can_access)]));
  const kisiYetki = new Map(((kisiYetkiSonuc.data ?? []) as { capability_key?: string; allowed?: boolean }[]).map((r) => [String(r.capability_key), Boolean(r.allowed)]));
  const member = memberResult.data as Member | null;
  const { davet: pendingInvite, sebep: davetSebebi } = kisininDaveti((invitationResult.data ?? []) as Invitation[], employee.email, simdi());

  const docs = (docResult.data ?? []) as Doc[];
  const talepler = (talepResult.data ?? []) as Talep[];
  const isler = (isResult.data ?? []) as Is[];
  const acikTalep = talepSayisi.count ?? 0;
  const acikIs = isSayisi.count ?? 0;
  const an = simdi();
  const imzalananlar = ((sozlesmeSonuc.data ?? []) as unknown as Imzali[]).sort((a, b) => (b.signed_at ?? b.created_at).localeCompare(a.signed_at ?? a.created_at));
  const son90Imza = imzalananlar.filter((s) => s.signed_at && gunOnce(s.signed_at, an) < 90);
  const teklifGruplari = ((teklifSonuc.data ?? []) as { status: string; archive_reason: string | null; superseded_by: string | null }[]).map(teklifGrubu);
  const kabulOrani = oran(teklifGruplari.filter((g) => g === "accepted").length, teklifGruplari.filter((g) => g === "accepted" || g === "rejected" || g === "expired").length);
  const teslimler = (teslimSonuc.data ?? []) as { id: string; title: string; customer_name: string | null; due_date: string | null; delivered_at: string }[];
  const gizlilikler = (gizlilikSonuc.data ?? []) as Gizlilik[];
  const gecikenIs = isler.filter((is) => is.due_date && is.due_date.slice(0, 10) < bugun).length;

  /* Aylık hedef: Hedefler ekranı ve satış hedef primiyle aynı kural (lib/hedef-gerceklesmesi). */
  const hedefTutari = hedefSonuc.error ? null : ((hedefSonuc.data as { tutar: number } | null)?.tutar ?? null);
  const buAyDonemi = { startKey: buAyBasi, endKey: ayinSonGunu(Number(buAyBasi.slice(0, 4)), Number(buAyBasi.slice(5, 7))), key: "ay" };
  const buAyGerceklesen = hedefGerceklesmesi(imzalananlar, buAyDonemi).kisi.get(employee.id) ?? { adet: 0, tutar: 0 };
  const hedefOrani = gerceklesme(buAyGerceklesen.tutar, hedefTutari);

  const temelAdres = `/panel/hr/${employee.id}`;
  const sekmeAdresi = (k: Sekme) => (k === "genel" ? temelAdres : `${temelAdres}?sekme=${k}`);
  const yetkiDuzenler = izin("settings.yetki.yonet") && Boolean(employee.user_id);
  const isOwner = membership.role === "owner";
  // Yönetici departmanındaki aktif/izinli çalışanın rolü departmandan gelir (Kurum Sahibi); elle değiştirilemez.
  const managedByDepartment = MANAGEMENT_EMPLOYMENT_STATUSES.includes(employee.employment_status) && isManagementDepartmentName(departmentName ?? "");
  const organizationName = organization.display_name || organization.name;
  const erisimDurumu: [string, string] = member ? (member.is_active ? [`Var · ${roleNames[member.role] ?? member.role}`, "info"] : ["Kapalı", "neutral"]) : pendingInvite ? [davetSebebi ? "Davet ulaşmadı" : "Davet bekliyor", davetSebebi ? "danger" : "warning"] : ["Yok", "neutral"];

  const duzenleFormu = <PersonelFormu action={updateEmployee} departmanlar={departments} personel={employee} />;

  /* ───────────── Sekme içerikleri ───────────── */

  const genel = () => {
    const whatsappMesajlari = whatsapp.mesajlar;
    const sonPosta = postalar.map((p) => p.son_mesaj_at ?? "").sort().at(-1) || null;
    return (
      <div className="ik-detay-izgara">
        <Bolum baslik="Kimlik ve görev">
          <dl className="ik-dl">
            <div><dt>Personel no</dt><dd>{employee.employee_no || "—"}</dd></div>
            <div><dt>Pozisyon</dt><dd>{employee.job_title || "—"}</dd></div>
            <div><dt>Departman</dt><dd>{departmentName ? <Link href={`/panel/hr?departman=${employee.department_id}`}>{departmentName}</Link> : "Departmansız"}</dd></div>
            <div><dt>Çalışma tipi</dt><dd>{TIP_ADI[employee.employment_type] ?? "—"}</dd></div>
            <div><dt>Çalışma durumu</dt><dd><DurumEtiketi ton={DURUM_TONU[employee.employment_status] ?? "neutral"}>{DURUM_ADI[employee.employment_status] ?? employee.employment_status}</DurumEtiketi></dd></div>
            <div><dt>İşe giriş</dt><dd>{employee.start_date ? <>{gun(employee.start_date)} <small className="ik-dl-ek">{kidem(employee.start_date, bugun)}</small></> : "—"}</dd></div>
            <div><dt>Satış talebi</dt><dd>{employee.can_receive_sales_requests ? "Atanabilir" : "Atanmaz"}</dd></div>
          </dl>
        </Bolum>
        <Bolum baslik="İletişim">
          <dl className="ik-dl">
            <div><dt>Telefon</dt><dd>{employee.phone ? <a href={`tel:${employee.phone.replace(/\s+/g, "")}`}>{formatPhone(employee.phone)}</a> : "—"}</dd></div>
            <div><dt>E-posta</dt><dd>{employee.email ? <a href={`mailto:${employee.email}`}>{employee.email}</a> : "—"}</dd></div>
          </dl>
          {crmVar || postaGorur ? (
            <div className="ik-kanallar">
              {crmVar ? (
                <div className="ik-kanal">
                  <span><b>WhatsApp</b><small>{whatsappMesajlari[0]?.createdAt ? <>Son mesaj <time dateTime={whatsappMesajlari[0].createdAt}>{ozetZamani(whatsappMesajlari[0].createdAt)}</time></> : "Henüz yazışma yok"}</small></span>
                  <KanalDugmesi anahtar={`kanal:personel:${employee.id}:whatsapp`} etiket="WhatsApp" olaylar={whatsappMesajlari[0]?.direction === "inbound" ? [whatsappMesajlari[0].createdAt] : []} title={employee.full_name} kicker="WHATSAPP">
                    <WhatsappAkisi mesajlar={whatsappMesajlari} numara={whatsapp.numara} musteri={employee.full_name} kisi="personel" />
                  </KanalDugmesi>
                </div>
              ) : null}
              {postaGorur ? (
                <div className="ik-kanal">
                  <span><b>Posta</b><small>{sonPosta ? <>Son posta <time dateTime={sonPosta}>{ozetZamani(sonPosta)}</time></> : "Henüz posta yok"}</small></span>
                  <KanalDugmesi anahtar={`kanal:personel:${employee.id}:posta`} etiket="Postalar" olaylar={postalar.filter((p) => p.okunmamis).map((p) => p.son_mesaj_at ?? "").filter(Boolean)} title={employee.full_name} kicker="POSTALAR">
                    <PostaAkisi postalar={postalar} epostaVar={Boolean(employee.email)} kisi="personel" />
                  </KanalDugmesi>
                </div>
              ) : null}
            </div>
          ) : null}
        </Bolum>
        <Bolum baslik="Bu ay" aciklama={ayEtiketi(buAyBasi)}>
          <dl className="ik-dl">
            {crmVar ? (
              <div>
                <dt>Satış hedefi</dt>
                <dd>
                  {hedefSonuc.error ? "Hedef okunamadı" : hedefTutari ? (
                    <span className="ik-hedef">
                      <span>{para(buAyGerceklesen.tutar)} <small>/ {para(hedefTutari)} · %{yuzde(hedefOrani ?? 0)}</small></span>
                      <span className="ik-hedef-cubuk" aria-hidden="true"><i style={{ width: `${Math.min(100, hedefOrani ?? 0)}%` }} /></span>
                    </span>
                  ) : <>Hedef girilmemiş{buAyGerceklesen.tutar ? ` · gerçekleşen ${para(buAyGerceklesen.tutar)}` : ""}</>}
                  {" "}<Link className="ik-dl-ek" href={`/panel/hr/hedefler?sorumlu=${employee.id}`}>Hedefler</Link>
                </dd>
              </div>
            ) : null}
            {crmVar ? <div><dt>Açık talep</dt><dd><Link href={sekmeAdresi("bagli")}>{acikTalep}</Link></dd></div> : null}
            {opsVar ? <div><dt>Açık iş</dt><dd><Link href={sekmeAdresi("bagli")}>{acikIs}</Link>{gecikenIs ? <small className="ik-dl-ek" data-tone="danger"> · {gecikenIs} gecikti</small> : null}</dd></div> : null}
            {canManageTeam ? <div><dt>Panel erişimi</dt><dd><Link href={sekmeAdresi("erisim")}><DurumEtiketi ton={erisimDurumu[1]}>{erisimDurumu[0]}</DurumEtiketi></Link></dd></div> : null}
            {gizlilikGorur ? <div><dt>Gizlilik sözleşmesi</dt><dd><Link href={sekmeAdresi("ozluk")}>{gizlilikler.some((g) => g.signed_at) ? "İmzalı" : gizlilikler.length ? "İmza bekliyor" : "Yok"}</Link></dd></div> : null}
          </dl>
        </Bolum>
      </div>
    );
  };

  const bagli = () => (
    <div className="ik-detay-yigin">
      {crmVar ? (
        <Bolum baslik="Açık talepler" sayi={acikTalep} aciklama={`Talebin şu anki sorumlusu · teklif kabul oranı ${kabulOrani === null ? "—" : `%${kabulOrani}`}`}
          eylem={acikTalep ? <Link className="pu-tumu" href={`/panel/crm?temsilci=${employee.id}`}>{acikTalep > talepler.length ? `Tümünü gör (${acikTalep})` : "Listede aç"} →</Link> : null}>
          {talepler.length ? (
            <div className="talep-tablo ik-tablo-sarmal"><table className="crm-data-table ik-mini-tablo">
              <thead><tr><th scope="col">Talep</th><th scope="col">Aşama</th><th scope="col">Açılış</th></tr></thead>
              <tbody>{talepler.map((t) => {
                const asama = TALEP_SERIT_ADI[t.stage ?? ""] ?? requestStageNames[t.stage ?? ""] ?? t.stage ?? "—";
                return (
                  <tr key={t.id}>
                    <td data-label="Talep"><Link className="crm-row-link" href={`/panel/crm/requests/${t.id}`}><span className="crm-table-title">{t.customer_name || t.title || "Talep"}</span>{t.customer_name && t.title ? <span className="crm-table-sub">{t.title}</span> : null}</Link></td>
                    <td data-label="Aşama"><DurumEtiketi ton={statusTone(t.stage ?? "")}>{asama}</DurumEtiketi></td>
                    <td data-label="Açılış">{gun(t.created_at)}</td>
                    <MobilSatir href={`/panel/crm/requests/${t.id}`} baslik={t.customer_name || t.title || "Talep"} durum={{ etiket: asama, ton: statusTone(t.stage ?? "") }} alt={[`Açılış ${gun(t.created_at)}`]} />
                  </tr>
                );
              })}</tbody>
            </table></div>
          ) : <Bos>Üstünde açık talep yok.</Bos>}
        </Bolum>
      ) : null}
      {crmVar ? (
        <Bolum baslik="İmzaladığı sözleşmeler" sayi={imzalananlar.length} aciklama={`İmza anındaki satış temsilcisi · son 90 günde ${son90Imza.length}`}>
          {imzalananlar.length ? (
            <div className="talep-tablo ik-tablo-sarmal"><table className="crm-data-table ik-mini-tablo">
              <thead><tr><th scope="col">Sözleşme</th><th scope="col">Müşteri</th><th scope="col">İmza</th><th scope="col" className="ik-sayi">Tutar</th></tr></thead>
              <tbody>{imzalananlar.slice(0, 12).map((c) => (
                <tr key={c.id}>
                  <td data-label="Sözleşme"><Link className="crm-row-link" href={`/panel/crm/contracts/${c.id}`}><span className="crm-table-title">{c.contract_no || "Sözleşme"}</span>{c.title ? <span className="crm-table-sub">{c.title}</span> : null}</Link></td>
                  <td data-label="Müşteri">{c.crm_opportunities?.customer_name || "—"}</td>
                  <td data-label="İmza">{gun(c.signed_at)}</td>
                  <td data-label="Tutar" className="ik-sayi">{para(Number(c.amount), c.currency ?? "TRY")}</td>
                  <MobilSatir href={`/panel/crm/contracts/${c.id}`} baslik={`${c.contract_no || "Sözleşme"} · ${c.crm_opportunities?.customer_name || "—"}`} alt={[`İmza ${gun(c.signed_at)}`, para(Number(c.amount), c.currency ?? "TRY")]} />
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Bos>İmza anında temsilcisi olduğu sözleşme yok.</Bos>}
          {imzalananlar.length > 12 ? <p className="ik-not">En yeni 12 sözleşme gösteriliyor; tamamı Personel Performansı raporunda.</p> : null}
        </Bolum>
      ) : null}
      {opsVar ? (
        <Bolum baslik="Açık işler" sayi={acikIs} aciklama={gecikenIs ? `${gecikenIs} iş gecikti` : "Asıl sorumlusu olduğu işler"}
          eylem={acikIs ? <Link className="pu-tumu" href={`/panel/operations/isler?sorumlu=${employee.id}`}>{acikIs > isler.length ? `Tümünü gör (${acikIs})` : "Listede aç"} →</Link> : null}>
          {isler.length ? (
            <div className="talep-tablo ik-tablo-sarmal"><table className="crm-data-table ik-mini-tablo">
              <thead><tr><th scope="col">İş</th><th scope="col">Termin</th><th scope="col">Durum</th></tr></thead>
              <tbody>{isler.map((is) => {
                const gecikti = Boolean(is.due_date && is.due_date.slice(0, 10) < bugun);
                const durum = workflowStatusNames[is.status] ?? is.status;
                return (
                  <tr key={is.id}>
                    <td data-label="İş"><Link className="crm-row-link" href={`/panel/operations/${is.id}`}><span className="crm-table-title">{is.title}</span>{is.customer_name ? <span className="crm-table-sub">{is.customer_name}</span> : null}</Link></td>
                    <td data-label="Termin">{is.due_date ? <span data-tone={gecikti ? "danger" : undefined}>{gun(is.due_date)}{gecikti ? " · gecikti" : ""}</span> : "—"}</td>
                    <td data-label="Durum"><DurumEtiketi ton={statusTone(is.status)}>{durum}</DurumEtiketi></td>
                    <MobilSatir href={`/panel/operations/${is.id}`} baslik={is.title} durum={{ etiket: durum, ton: statusTone(is.status) }} alt={[is.customer_name, is.due_date ? `Termin ${gun(is.due_date)}` : "Terminsiz"]} isaretler={[gecikti ? { metin: "Gecikti", ton: "uyari" } : null]} />
                  </tr>
                );
              })}</tbody>
            </table></div>
          ) : <Bos>Üstünde açık iş yok. Operasyonda sorumlu atanınca burada görünür.</Bos>}
        </Bolum>
      ) : null}
      {opsVar ? (
        <Bolum baslik="Son teslimler" aciklama="Teslim ettiği en yeni işler">
          {teslimler.length ? (
            <div className="talep-tablo ik-tablo-sarmal"><table className="crm-data-table ik-mini-tablo">
              <thead><tr><th scope="col">İş</th><th scope="col">Teslim</th><th scope="col">Termin</th></tr></thead>
              <tbody>{teslimler.map((t) => {
                const gec = Boolean(t.due_date && gunAnahtari(t.delivered_at) > t.due_date.slice(0, 10));
                const etiket = t.due_date ? (gec ? "Geç teslim" : "Zamanında") : "Terminsiz";
                return (
                  <tr key={t.id}>
                    <td data-label="İş"><Link className="crm-row-link" href={`/panel/operations/${t.id}`}><span className="crm-table-title">{t.title}</span>{t.customer_name ? <span className="crm-table-sub">{t.customer_name}</span> : null}</Link></td>
                    <td data-label="Teslim">{gun(t.delivered_at)}</td>
                    <td data-label="Termin"><DurumEtiketi ton={t.due_date ? (gec ? "warning" : "success") : "neutral"}>{etiket}</DurumEtiketi></td>
                    <MobilSatir href={`/panel/operations/${t.id}`} baslik={t.title} durum={{ etiket, ton: t.due_date ? (gec ? "warning" : "success") : "neutral" }} alt={[t.customer_name, `Teslim ${gun(t.delivered_at)}`]} />
                  </tr>
                );
              })}</tbody>
            </table></div>
          ) : <Bos>Henüz teslim ettiği iş yok.</Bos>}
        </Bolum>
      ) : null}
    </div>
  );

  const ozluk = () => (
    <div className="ik-detay-yigin">
      {gizlilikGorur ? (
        <Bolum baslik="Gizlilik sözleşmesi" sayi={gizlilikler.length} aciklama="Yeni personel kaydında kendiliğinden hazırlanır.">
          {gizlilikler.length ? (
            <div className="talep-tablo ik-tablo-sarmal"><table className="crm-data-table ik-mini-tablo">
              <thead><tr><th scope="col">Sözleşme no</th><th scope="col">Durum</th><th scope="col">Tarih</th></tr></thead>
              <tbody>{gizlilikler.map((g) => {
                const [ad, ton] = GIZLILIK_DURUMU[g.status] ?? ["İmza bekliyor", "warning"];
                return (
                  <tr key={g.id}>
                    <td data-label="Sözleşme no"><Link className="crm-row-link" href={`/panel/confidentiality/${g.id}`}><span className="crm-table-title">{g.agreement_no}</span>{g.signer_name ? <span className="crm-table-sub">{g.signer_name}</span> : null}</Link></td>
                    <td data-label="Durum"><DurumEtiketi ton={ton}>{ad}</DurumEtiketi></td>
                    <td data-label="Tarih">{g.signed_at ? `İmza ${gun(g.signed_at)}` : `Hazırlandı ${gun(g.created_at)}`}</td>
                    <MobilSatir href={`/panel/confidentiality/${g.id}`} baslik={g.agreement_no} durum={{ etiket: ad, ton }} alt={[g.signed_at ? `İmza ${gun(g.signed_at)}` : `Hazırlandı ${gun(g.created_at)}`]} />
                  </tr>
                );
              })}</tbody>
            </table></div>
          ) : <Bos>Gizlilik sözleşmesi yok.</Bos>}
        </Bolum>
      ) : null}
      {canManageTeam ? (
        <Bolum baslik="Belgeler" sayi={docs.length} aciklama="Yalnızca ekip yöneticileri görür."
          eylem={<PanelDrawer triggerLabel="Belge ekle" triggerClassName="panel-secondary" yerlesim="sag" kicker={`ÖZLÜK · ${employee.full_name}`} title="Belge ekle" description="Sözleşme, kimlik fotokopisi, diploma gibi belgeler. En fazla 15 MB.">
            <form className="panel-form kayit-formu" action={uploadEmployeeDocument}>
              <input type="hidden" name="employee_id" value={employee.id} />
              <label className="wide"><span>Dosya<b className="req" aria-hidden="true">*</b></span><input type="file" name="file" required /></label>
              <p className="wide kayit-formu-not">Belge özlük dosyasına eklenir; silinen belge depodan da gider ve geri gelmez.</p>
              <CekmeceFormEylemi>Belgeyi yükle</CekmeceFormEylemi>
            </form>
          </PanelDrawer>}>
          {docs.length ? (
            <div className="talep-tablo ik-tablo-sarmal"><table className="crm-data-table ik-mini-tablo">
              <thead><tr><th scope="col">Dosya</th><th scope="col">Boyut</th><th scope="col">Yüklendi</th><th scope="col" className="crm-table-actions"><span className="sr-only">İşlemler</span></th></tr></thead>
              <tbody>{docs.map((d) => (
                <tr key={d.id}>
                  <td data-label="Dosya"><Link className="crm-row-link" href={`/panel/hr/documents/${d.id}`} target="_blank"><span className="crm-table-title">{d.file_name}</span></Link></td>
                  <td data-label="Boyut">{fileSize(d.file_size)}</td>
                  <td data-label="Yüklendi">{gun(d.created_at)}</td>
                  <td className="crm-table-actions"><form action={deleteEmployeeDocument}><input type="hidden" name="document_id" value={d.id} /><ConfirmDeleteButton label="Sil" confirmMessage={`${d.file_name} dosyasını kalıcı olarak silmek istediğinize emin misiniz?`} /></form></td>
                  <MobilSatir href={`/panel/hr/documents/${d.id}`} baslik={d.file_name} alt={[fileSize(d.file_size), gun(d.created_at)]} />
                </tr>
              ))}</tbody>
            </table></div>
          ) : <Bos>Henüz belge yok. “Belge ekle” ile yükleyin.</Bos>}
        </Bolum>
      ) : null}
    </div>
  );

  const erisim = () => (
    <div className="ik-detay-yigin">
      {canManageTeam ? (
        <Bolum baslik="Panel erişimi" aciklama="Panel rolü, erişimin açılıp kapanması ve davet. Personel kaydından ayrı yönetilir."
          eylem={<DurumEtiketi ton={erisimDurumu[1]}>{erisimDurumu[0]}</DurumEtiketi>}>
          <div className="ik-erisim">
            {member ? (
              employee.user_id === userId ? (
                <p className="ik-not">Kendi rolünüzü buradan değiştiremezsiniz ({roleNames[member.role] ?? member.role}).</p>
              ) : managedByDepartment ? (
                <p className="ik-not">Yönetim departmanındaki aktif personel Kurum Sahibi yetkisiyle çalışır; rolü departmandan gelir.</p>
              ) : member.role === "owner" && !isOwner ? (
                <p className="ik-not">Kurum Sahibi&apos;nin rolünü yalnızca Kurum Sahibi değiştirir.</p>
              ) : (
                /* Erişim yalnızca "Erişimi kapat/aç" düğmesinden değişir; rol formu mevcut durumu gizli alanla korur. */
                <form className="hr-access-form" action={updateTeamMemberAccess}>
                  <input type="hidden" name="user_id" value={employee.user_id ?? ""} />
                  {member.is_active ? <input type="hidden" name="is_active" value="on" /> : null}
                  <label><span>Panel rolü</span>
                    <select name="role" defaultValue={member.role} aria-label="Panel rolü">
                      <option value="member">Satış Personeli</option>
                      <option value="operasyoncu">Operasyon Personeli</option>
                      <option value="admin">Yönetici</option>
                      {member.role === "manager" ? <option value="manager">Yönetici (sınırlı)</option> : null}
                      {isOwner ? <option value="owner">Kurum Sahibi</option> : null}
                    </select>
                  </label>
                  <button className="panel-secondary" type="submit">Rolü kaydet</button>
                </form>
              )
            ) : pendingInvite ? (
              <>
                {davetSebebi ? <p className="ik-not" data-tone="danger">{davetSebebi}</p> : <p className="ik-not">{DAVET_DURUM_ADLARI[pendingInvite.status] ?? "Davet gönderildi"} · {pendingInvite.email}</p>}
                <div className="ik-eylemler">
                  {davetSebebi ? (
                    <PanelDrawer triggerLabel="Yeniden davet et" triggerClassName="panel-secondary" yerlesim="sag" kicker="PANEL ERİŞİMİ" title={`${employee.full_name} için panel erişimi`} description="Adresi düzeltip yeniden davet edebilirsiniz; önceki davet geçersiz olur.">
                      <InviteTeamForm employeeId={employee.id} fullName={employee.full_name} defaultEmail={employee.email ?? ""} />
                    </PanelDrawer>
                  ) : (
                    <PanelDrawer triggerLabel="Giriş bağlantısı" triggerClassName="panel-secondary" yerlesim="sag" kicker="PANEL ERİŞİMİ" title={`${employee.full_name} için giriş bağlantısı`} description="Davet e-postası ulaşmadıysa bağlantıyı WhatsApp veya e-postayla kendiniz gönderin.">
                      <TeamInviteLink invitationId={pendingInvite.id} organizationName={organizationName} personName={employee.full_name} email={pendingInvite.email} />
                    </PanelDrawer>
                  )}
                  <form action={cancelInvitation}><input type="hidden" name="invitation_id" value={pendingInvite.id} /><button className="panel-secondary" type="submit">Daveti iptal et</button></form>
                </div>
              </>
            ) : (
              <>
                <p className="ik-not">Bu personelin panel hesabı yok; panele giriş yapamıyor.</p>
                <div className="ik-eylemler">
                  <PanelDrawer triggerLabel="Panele davet et" triggerClassName="panel-secondary" yerlesim="sag" kicker="PANEL ERİŞİMİ" title={`${employee.full_name} için panel erişimi`} description="Bu personele gerçek bir davet e-postası gönderilir.">
                    <InviteTeamForm employeeId={employee.id} fullName={employee.full_name} defaultEmail={employee.email ?? ""} />
                  </PanelDrawer>
                </div>
              </>
            )}
            {/* Hızlı işlemler: erişimi kapat/aç ve departmana uygun müdür profili (lib/yetki-profilleri.ts). */}
            {member && employee.user_id !== userId && !managedByDepartment && member.role !== "owner" ? (
              <div className="ik-eylemler">
                <form action={erisimDegistir}>
                  <input type="hidden" name="user_id" value={employee.user_id ?? ""} />
                  <input type="hidden" name="ac" value={member.is_active ? "0" : "1"} />
                  <button className={member.is_active ? "panel-danger" : "panel-primary"} type="submit">{member.is_active ? "Erişimi kapat" : "Erişimi aç"}</button>
                </form>
                {profilOkunur ? departmanaUygunProfiller(departmentName).map((profil) => (
                  profilUygulandiMi(profil, { rol: member.role, modulIstisnalari: kisiModul, yetkiIstisnalari: kisiYetki }, PERMISSION_MODULES)
                    ? <DurumEtiketi key={profil.key} ton="success">{profil.label}</DurumEtiketi>
                    : <form key={profil.key} action={applyPermissionProfile}>
                        <input type="hidden" name="user_id" value={employee.user_id ?? ""} />
                        <input type="hidden" name="profil" value={profil.key} />
                        <button className="panel-secondary" type="submit" title={profil.aciklama}>{profil.label} yap</button>
                      </form>
                )) : null}
              </div>
            ) : null}
          </div>
        </Bolum>
      ) : null}
      {izin("settings.yetki.yonet") ? (
        <Bolum baslik="Yetkiler" aciklama="Görebildiği modüller ve yapabildiği işlemler; rol kuralı ya da kişiye özel istisna.">
          {yetkiDuzenler && employee.user_id ? <KisiYetkileri hedef={employee.user_id} /> : <Bos>Panel hesabı yok; davet edilince yetkileri burada düzenlenir.</Bos>}
        </Bolum>
      ) : null}
      {hareketGorur ? (
        <Bolum baslik="Panel hareketleri" aciklama="Giriş, görüntüleme ve işlem kayıtları.">
          <PersonelHareketleri supabase={supabase} orgId={org} userId={employee.user_id} temelAdres={temelAdres} aralik={arama.hareket} sayfa={arama.hsayfa} />
        </Bolum>
      ) : null}
    </div>
  );

  const ucret = () => {
    /* Bu ayın prim önizlemesi (motor) — yalnızca bu kişinin satırları. */
    const sonuc = primKaynak ? primHesapla(primKaynak, bugun.slice(0, 7)) : null;
    const kisiSatirlari = (sonuc?.satirlar ?? []).filter((s) => s.personelId === employee.id);
    const kisiEksik = (sonuc?.eksikler ?? []).filter((e) => e.personelId === employee.id);
    const onayBekleyen = kisiSatirlari.filter((s) => s.durum !== "onayli");
    const tahakkuk = kisiSatirlari.filter((s) => s.durum === "onayli");
    /* Onaylanan primler dönem ve para birimine göre; ödeme durumu bağlı hakedişten. */
    const onayliSatirlar = (onayliSonuc.data ?? []) as unknown as OnayliSatir[];
    const donemler = new Map<string, { donem: string; birim: string; tutar: number; satir: number; bekliyor: number; odendi: number; aktarilmadi: number; gorunmuyor: number }>();
    for (const s of onayliSatirlar) {
      const k = `${s.donem}|${s.para_birimi}`;
      const g = donemler.get(k) ?? { donem: s.donem, birim: s.para_birimi, tutar: 0, satir: 0, bekliyor: 0, odendi: 0, aktarilmadi: 0, gorunmuyor: 0 };
      g.tutar += Number(s.tutar); g.satir += 1;
      if (!s.hakedis_id) g.aktarilmadi += 1;
      else if (!s.hr_hakedisler) g.gorunmuyor += 1;
      else if (s.hr_hakedisler.durum === "odendi") g.odendi += 1;
      else g.bekliyor += 1;
      donemler.set(k, g);
    }
    const odemeEtiketi = (g: { satir: number; bekliyor: number; odendi: number; aktarilmadi: number; gorunmuyor: number }): [string, string] =>
      g.odendi === g.satir ? ["Ödendi", "success"] : g.bekliyor ? ["Ödeme bekliyor", "warning"] : g.aktarilmadi ? ["Hakedişe aktarılmadı", "neutral"] : g.gorunmuyor ? ["Hakedişe aktarıldı", "info"] : ["Kısmen ödendi", "warning"];
    const toplamlar = (l: PrimSatiri[], alan: "tutar" | "fark") => paraToplamlari(l, alan).map(([birim, tutar]) => para(tutar, birim)).join(" + ") || para(0);
    const buAyMaas = maasSonuc.error ? null : (maasSonuc.data as { anlasilan_net: number | null; odendi_on: string | null; odenen: number | null } | null);
    const bekleyenHakedis = hakedisSonuc.error ? null : ((hakedisSonuc.data ?? []) as { tutar: number }[]);
    const hakedisli = employee.employment_type === "contractor";
    return (
      <div className="ik-detay-yigin">
        {primDokumu && sonuc ? (
          <Bolum baslik={`Prim önizlemesi · ${ayEtiketi(buAyBasi)}`} etiket="Prim önizlemesi"
            aciklama="Prim kurallarıyla kaynak kayıtlardan her açılışta yeniden hesaplanır. Önizleme bir şey yazmaz; onaylanınca tahakkuk eder ve Hakedişler'e ödeme bekleyen olarak aktarılır."
            eylem={<Link className="pu-tumu" href={primAdresi({ donem: bugun.slice(0, 7), personel: employee.id })}>Prim hesaplamada aç →</Link>}>
            <dl className="ik-ozet">
              <div><dt>Onay bekliyor</dt><dd>{toplamlar(onayBekleyen, "fark")}</dd></div>
              <div><dt>Tahakkuk etti</dt><dd>{toplamlar(tahakkuk, "tutar")}</dd></div>
              <div><dt>Doğrulanamayan kayıt</dt><dd>{kisiEksik.length}</dd></div>
            </dl>
            {kisiSatirlari.length ? (
              <div className="talep-tablo ik-tablo-sarmal"><table className="crm-data-table ik-mini-tablo">
                <thead><tr><th scope="col">Kaynak</th><th scope="col">Kural</th><th scope="col">Durum</th><th scope="col" className="ik-sayi">Prim</th></tr></thead>
                <tbody>{kisiSatirlari.map((s) => {
                  const [ad, ton] = PRIM_DURUMU[s.durum];
                  const esas = matrahGorur ? s.bilesenler.aciklama : String(s.bilesenler.esas ?? s.bilesenler.yontem ?? "");
                  return (
                    <tr key={s.anahtar}>
                      <td data-label="Kaynak"><span className="crm-table-title">{s.kaynakRef}</span><span className="crm-table-sub">{s.ekip === "satis" ? "Satış" : "Operasyon"}{s.olayTarihi ? ` · ${gunYaz(s.olayTarihi)}` : ""}</span></td>
                      <td data-label="Kural"><span className="crm-table-title">{String(s.kuralOzeti.ad ?? "—")}</span>{esas ? <span className="crm-table-sub">{esas}</span> : null}</td>
                      <td data-label="Durum"><DurumEtiketi ton={ton}>{ad}</DurumEtiketi></td>
                      <td data-label="Prim" className="ik-sayi">{para(s.tutar, s.paraBirimi)}{s.durum === "duzeltme" ? <small className="ik-dl-ek"> fark {para(s.fark, s.paraBirimi)}</small> : null}</td>
                      <MobilSatir baslik={s.kaynakRef} durum={{ etiket: ad, ton }} alt={[String(s.kuralOzeti.ad ?? ""), para(s.tutar, s.paraBirimi)]} />
                    </tr>
                  );
                })}</tbody>
              </table></div>
            ) : <Bos>Bu ay bu personel için hesaplanan prim yok.</Bos>}
            {kisiEksik.length ? <p className="ik-not" data-tone="warning">{kisiEksik.length} kayıt doğrulanamadığı için hesaba girmedi ({[...new Set(kisiEksik.map((e) => e.gerekce))].join("; ")}). Prim hesaplamada eşleştirin.</p> : null}
          </Bolum>
        ) : null}
        {primDokumu ? (
          <Bolum baslik="Onaylanan primler" aciklama="Tahakkuk eden primler dönem ve para birimine göre; ödeme durumu bağlı hakedişten.">
            {onayliSonuc.error ? <Bos>Onaylanan primler okunamadı.</Bos> : donemler.size ? (
              <div className="talep-tablo ik-tablo-sarmal"><table className="crm-data-table ik-mini-tablo">
                <thead><tr><th scope="col">Dönem</th><th scope="col">Satır</th><th scope="col">Ödeme</th><th scope="col" className="ik-sayi">Tahakkuk</th></tr></thead>
                <tbody>{[...donemler.values()].map((g) => {
                  const [ad, ton] = odemeEtiketi(g);
                  return (
                    <tr key={`${g.donem}${g.birim}`}>
                      <td data-label="Dönem">{ayEtiketi(g.donem)}</td>
                      <td data-label="Satır">{g.satir}</td>
                      <td data-label="Ödeme"><DurumEtiketi ton={ton}>{ad}</DurumEtiketi></td>
                      <td data-label="Tahakkuk" className="ik-sayi">{para(g.tutar, g.birim)}</td>
                      <MobilSatir baslik={ayEtiketi(g.donem)} durum={{ etiket: ad, ton }} alt={[`${g.satir} satır`, para(g.tutar, g.birim)]} />
                    </tr>
                  );
                })}</tbody>
              </table></div>
            ) : <Bos>Henüz onaylanan prim yok.</Bos>}
          </Bolum>
        ) : null}
        {oranGorur ? (
          <Bolum baslik="Oranlı prim ayarları" etiket="Oranlı prim"
            aciklama="Eski oranlı prim hesabının ayarı; prim kuralları bu oranları kullanmaz. Değişiklik geçmiş primleri değiştirmez."
            eylem={personelYonetir ? (
              <PanelDrawer triggerLabel="Oranları düzenle" triggerClassName="panel-secondary" yerlesim="sag" kicker={`PRİM · ${employee.full_name}`} title="Oranlı prim ayarları" description="Satış ve operasyon primi oranları. Yeni oran bugünden itibaren geçerli olur.">
                <form className="panel-form kayit-formu" action={primOranlariniGuncelle}>
                  <input type="hidden" name="employee_id" value={employee.id} />
                  <label><span>Satış primi (%)<b className="req" aria-hidden="true">*</b></span><input name="commission_rate" type="text" inputMode="decimal" required pattern="\d{1,3}([.,]\d{1,2})?" title="0 ile 100 arasında, en fazla iki ondalık" defaultValue={yuzde(employee.commission_rate)} /></label>
                  <label><span>Operasyon primi (%)<b className="req" aria-hidden="true">*</b></span><input name="operation_commission_rate" type="text" inputMode="decimal" required pattern="\d{1,3}([.,]\d{1,2})?" title="0 ile 100 arasında, en fazla iki ondalık" defaultValue={yuzde(employee.operation_commission_rate)} /></label>
                  <p className="wide kayit-formu-not"><b>Satış primi</b>: müşteri ödeme yaptıkça, sözleşmeyi bağlayan satışçıya tahsil edilen tutar üzerinden tahakkuk eder. <b>Operasyon primi</b>: iş tamamlanınca, işin sorumlusuna sözleşme tutarı üzerinden kendiliğinden tahakkuk eder. Geçmiş tahsilat ve işler eski oranla kalır.</p>
                  <CekmeceFormEylemi not={<><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</>}>Oranları kaydet</CekmeceFormEylemi>
                </form>
              </PanelDrawer>
            ) : null}>
            <dl className="ik-dl">
              <div><dt>Satış primi</dt><dd>%{yuzde(employee.commission_rate)} <small className="ik-dl-ek">tahsil edilen sözleşme tutarı üzerinden</small></dd></div>
              <div><dt>Operasyon primi</dt><dd>%{yuzde(employee.operation_commission_rate)} <small className="ik-dl-ek">tamamlanan işin sözleşme tutarı üzerinden</small></dd></div>
            </dl>
            {prim ? (
              <div className="ik-alt-bolum">
                <h3>Oranlı prim hesabı</h3>
                <PrimPenceresi veri={prim} employeeId={employee.id} temelAdres={temelAdres} donemKodu={arama.prim} baslangic={arama.prim_bas} bitis={arama.prim_bit} isSekmesi={arama.prim_is} kart={arama.prim_kart} />
              </div>
            ) : null}
          </Bolum>
        ) : null}
        {maasGorur ? (
          <Bolum baslik={hakedisli ? "Hakediş" : "Maaş"} aciklama={ayEtiketi(buAyBasi)}
            eylem={<Link className="pu-tumu" href={hakedisli ? "/panel/hr/ucret?sekme=hakedisler" : "/panel/hr/ucret?sekme=maaslar"}>{hakedisli ? "Hakedişler" : "Maaşlar"} →</Link>}>
            <dl className="ik-dl">
              {hakedisli ? (
                <div><dt>Ödeme bekleyen</dt><dd>{bekleyenHakedis === null ? "Okunamadı" : bekleyenHakedis.length ? `${para(bekleyenHakedis.reduce((t, h) => t + Number(h.tutar), 0))} · ${bekleyenHakedis.length} hakediş` : "Yok"}</dd></div>
              ) : (
                <>
                  <div><dt>Anlaşılan net</dt><dd>{maasSonuc.error ? "Okunamadı" : buAyMaas?.anlasilan_net ? para(buAyMaas.anlasilan_net) : "Bu ay girilmemiş"}</dd></div>
                  <div><dt>Ödeme</dt><dd>{buAyMaas?.odendi_on ? <DurumEtiketi ton="success">Ödendi {gunYaz(buAyMaas.odendi_on)}</DurumEtiketi> : buAyMaas ? <DurumEtiketi ton="warning">Ödeme bekliyor</DurumEtiketi> : "—"}</dd></div>
                </>
              )}
            </dl>
          </Bolum>
        ) : null}
      </div>
    );
  };

  const icerik = { genel, bagli, ozluk, erisim, ucret }[sekme]();

  return (
    <main className="talep cari personel ik-sayfa ik-detay">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          {/* Personel listesine dönüş (crm/listeye-don.tsx): arama, süzgeç, sıralama ve kaydırma geri gelir. */}
          <nav className="ik-iz" aria-label="Konum">
            <ListeyeDon adres="/panel/hr" etiket="Personel" />
            <span aria-hidden="true">›</span>
            <span aria-current="page">{employee.full_name}</span>
          </nav>
          <div className="ik-detay-kimlik">
            <span className="talep-avatar" aria-hidden="true">{initials(employee.full_name)}</span>
            <div>
              <h1>{employee.full_name}</h1>
              <p className="ik-detay-alt">
                <span>{employee.job_title || "Pozisyon belirtilmedi"}</span>
                <span aria-hidden="true">·</span>
                <span>{departmentName ?? "Departmansız"}</span>
                <DurumEtiketi ton={DURUM_TONU[employee.employment_status] ?? "neutral"}>{DURUM_ADI[employee.employment_status] ?? employee.employment_status}</DurumEtiketi>
              </p>
            </div>
          </div>
        </div>
        <div className="talep-bas-eylem">
          {canManageTeam ? (
            <PanelDrawer triggerLabel="Düzenle" triggerClassName="panel-secondary" yerlesim="sag" kicker={`PERSONEL · ${employee.full_name}`} title="Personeli düzenle" description="Kimlik, görev ve iletişim. Panel erişimi ve prim oranları kendi sekmelerinde.">{duzenleFormu}</PanelDrawer>
          ) : null}
          {/* Yanlış açılan kaydı silme: yalnızca panel hesabı olmayan personelde; bağlı kaydı olanı işlem reddediyor (actions.ts). */}
          {personelYonetir && !employee.user_id ? (
            <details className="os-menu talep-menu">
              <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
              <div className="os-menu-list" role="menu">
                <PanelDrawer triggerLabel="Personeli sil" triggerClassName="os-menu-item is-danger" yerlesim="sag" kicker={`PERSONEL · ${employee.full_name}`} title="Personeli sil" description="Silme geri alınamaz.">
                  <div className="panel-danger-zone">
                    <p>Yalnızca yanlış açılmış, hiçbir kaydı olmayan personel silinir. Talep, iş, randevu, prim, belge ya da imzalı sözleşmesi olan personel silinmez; onun durumunu &quot;İşten ayrıldı&quot; yapın.</p>
                    <form action={personelSil}>
                      <input type="hidden" name="employee_id" value={employee.id} />
                      <button className="panel-danger" type="submit">Evet, {employee.full_name} kaydını sil</button>
                    </form>
                  </div>
                </PanelDrawer>
              </div>
            </details>
          ) : null}
        </div>
      </header>

      <SekmeBaglantilari etiket="Personel bölümleri" sekmeler={SEKMELER.filter(([k]) => gorunur[k]).map(([k, ad]) => ({ kimlik: k, etiket: ad, href: sekmeAdresi(k), secili: k === sekme }))} />

      {icerik}
    </main>
  );
}
