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
import { DurumEtiketi, SekmeBaglantilari, Secici, Secim } from "../../components/ui";
import { KisiYetkileri } from "../../settings/permissions/kisi-yetkileri";
import { DAVET_DURUM_ADLARI, kisininDaveti, OKUNAN_DAVET_DURUMLARI } from "../davet-durumu";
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
import { HrChevron, HrIcon, initials } from "../hr-icons";
import { requestStageNames } from "../../crm/request-status";
import { workflowStatusNames } from "../../operations/ops-shared";
import { MobilSatir } from "../../crm/table-cells";
import { gunOnce } from "@/lib/liste-istatistik";
import { simdi } from "../../os/genel-bakis";
import { KanalDugmesi } from "../../crm/kayit-detay/kanal-dugmesi";
import { ozetZamani } from "../../crm/kayit-detay/akis-kanallari";
import { PostaAkisi, WhatsappAkisi, musteriPostalari, musteriWhatsapp } from "../../crm/musteri-yazismalari";
import { tl, gunYaz } from "@/app/panel/finance/fn/ortak";
import { OzetTablosu, type OzetSutunu } from "@/app/panel/finance/fn/liste/ozet-tablosu";
import { modulGerek } from "@/lib/modul-kapisi";
import { ayinSonGunu, gunAnahtari } from "@/lib/rapor-donemi";
import { gerceklesme, ayEtiketi, aySecenekleri } from "@/lib/personel-hedefi";
import { hedefGerceklesmesi, type HedefSozlesmesi } from "@/lib/hedef-gerceklesmesi";
import { primHesapla, paraToplamlari } from "@/lib/prim-motoru";
import { dokumToplami, kuralDokumu } from "@/lib/prim-kural-dokumu";
import { primMatrahiGorur, primTumunuGorur } from "@/lib/ik-sekmeleri";
import { primKaynaklari } from "../ucret/prim-kaynaklari";
import { primAdresi } from "../ucret/prim-hesaplama-bolumu";
import { ToplamSatiri } from "../../crm/tablo/toplam-satiri";
import "../hr.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../../components/kayit-formu.css";
import "../../finance/fn/finans.css";
import "../../finance/fn/liste/fn-liste.css";
import { OturumGecmisiIslemi } from "./oturum-gecmisi-islemi";
import "./personel-detay.css";

/*
  PERSONEL PROFİLİ — ONAYLI TASARIM (11.12.2026, altı panelli yerleşim).

  Ortak profil başlığı ("Personel › Ad Soyad", pozisyon · departman ·
  durum, Düzenle) ve beş bağlantılı sekme (?sekme=) korunuyor; sekme
  içleri Finans'ın parçalarıyla yeniden dizildi: özet şeridi (fn-ozet /
  fn-sayi), kompakt tablo (OzetTablosu: talep-tablo + crm-data-table,
  telefonda MobilSatir), durum etiketi (DurumEtiketi), sağ çekmece
  (PanelDrawer, telefonda tam ekran).

    Genel Bakış        üstte satış hedefi (gerçekleşen / hedef / yüzde),
                       açık iş yükü, panel hesabı; altta personel ve
                       iletişim; sağda yalnızca duruma ve yetkiye uygun
                       işlemler
    Bağlı kayıtlar     Sözleşmeler · Talepler · İşler aynı tablo alanında
                       (?gorunum=); sözleşmeler imza tarihine göre, varsayılan
                       son 90 gün (?aralik=)
    Özlük              gizlilik sözleşmesi tek satır; belge tablosu,
                       "Belge ekle" sağ çekmece
    Erişim ve Yetkiler hesap yoksa tek işlem "Panele davet et"; davet ya
                       da hesap varsa gerçek durum, rol, yetki, hareketler
    Ücret ve Prim      seçili dönem (?donem=), onay bekleyen / tahakkuk /
                       doğrulanamayan; kural bazlı tek döküm

  Eskiden (11.12.2026 sabahına kadar) sekmeler kart yığınıydı: Bağlı
  kayıtlarda dört ayrı tablo (açık talepler, imzalı sözleşmeler, açık
  işler, son teslimler), Ücret ve Prim'de üç döküm (bu ayın kaynak
  satırları, onaylanan primler, eski oranlı prim penceresi). Kaynak
  ayrıntısı Prim Hesaplama'da kaldı; profil ona personel ve dönem seçili
  bağlantı veriyor.

  YETKİ: her sekme kendi yetkisiyle görünür; adresle istenen yetkisiz
  sekme 404. Özlük belgeleri hr.ozluk.yonet ister — sunucu işlemi
  (documents-actions), indirme rotası ve RLS ile AYNI anahtar. Eskiden
  sayfa belgeleri hr.ekip.yonet ile gösteriyordu: anahtarlar ayrıştığında
  ekip yöneticisi belge listesini görüp indiremiyor, özlük yetkilisi hiç
  göremiyordu. Prim dökümü primTumunuGorur, matrah sütunu
  primMatrahiGorur (Prim Hesaplama ile aynı). Eski pencere adresleri
  (?pencere=prim, ?prim_*, ?pencere=yetki, ?hareket, ?hsayfa) ilgili
  sekmeye düşer.

  SATIŞ, İMZA ANINDAKİ TEMSİLCİYE: imzalı sözleşmeler ve aylık hedefin
  gerçekleşmesi crm_contracts.imza_temsilcisi_id'den
  (lib/hedef-gerceklesmesi) — Hedefler ekranı ve satış hedef primiyle
  aynı kural.
*/

type Department = { id: string; name: string; is_active: boolean };
type Employee = { id: string; user_id: string | null; department_id: string | null; employee_no: string | null; full_name: string; job_title: string | null; email: string | null; phone: string | null; employment_type: string; employment_status: string; start_date: string | null; can_receive_sales_requests: boolean; commission_rate: number; operation_commission_rate: number };
type Member = { user_id: string; role: string; is_active: boolean };
type Invitation = { id: string; email: string; role: string; status: string; expires_at: string; error_message: string | null; created_at: string };
type Doc = { id: string; file_name: string; file_size: number | null; content_type: string | null; created_at: string };
type Talep = { id: string; title: string | null; customer_name: string | null; stage: string | null; created_at: string };
type Is = { id: string; title: string; customer_name: string | null; status: string; due_date: string | null };
type Gizlilik = { id: string; agreement_no: string; status: string; created_at: string; signed_at: string | null; signer_name: string | null };
type Imzali = HedefSozlesmesi & { id: string; contract_no: string | null; title: string | null; created_at: string; crm_opportunities: { customer_name: string | null } | null };

const GIZLILIK_DURUMU: Record<string, [string, string]> = { signed: ["İmzalandı", "success"], revoked: ["İptal", "danger"] };
const DURUM_ADI: Record<string, string> = { active: "Aktif", on_leave: "İzinli", inactive: "Pasif", terminated: "İşten ayrıldı" };
const DURUM_TONU: Record<string, string> = { active: "success", on_leave: "warning", inactive: "neutral", terminated: "danger" };
const TIP_ADI: Record<string, string> = { full_time: "Tam zamanlı", part_time: "Yarı zamanlı", contractor: "Sözleşmeli", intern: "Stajyer" };
/* Para: Finans'ın gösterimi (tl); tl yalnızca TRY/USD tanıyor, başka birim Intl ile yazılır (sessizce ₺ olmasın). */
const para = (kurus: number, birim = "TRY") => (birim === "TRY" || birim === "USD" ? tl(kurus, birim) : new Intl.NumberFormat("tr-TR", { style: "currency", currency: birim }).format(kurus / 100));
const paralar = (l: [string, number][]) => l.map(([birim, tutar]) => para(tutar, birim)).join(" + ") || para(0);
const fileSize = (bytes: number | null) => { if (!bytes) return "—"; const kb = bytes / 1024; return kb < 1024 ? `${kb.toFixed(0)} KB` : `${(kb / 1024).toFixed(1)} MB`; };
/* Tarih: tablolarda onaylı tasarımın uzun biçimi ("12 Aralık 2026"); damga önce Türkiye gününe çevrilir, gün öğlene sabitlenir. */
const gunUzun = (deger: string | null | undefined) => (deger ? new Date(`${gunAnahtari(deger)}T12:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Istanbul" }) : "—");
const gun = (deger: string | null | undefined) => (deger ? gunYaz(gunAnahtari(deger)) : "—");
const yuzde = (deger: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(deger);
const oranYazisi = (deger: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 }).format(deger);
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
  Belge türü: tabloda tür sütunu yok (hr_employee_documents yalnızca ad,
  boyut ve içerik tipi tutuyor); tür dosyanın kendisinden okunur.
*/
function belgeTuru(ad: string, tip: string | null) {
  const uzanti = ad.includes(".") ? ad.split(".").pop()!.toLowerCase() : "";
  if (tip === "application/pdf" || uzanti === "pdf") return "PDF belgesi";
  if (tip?.startsWith("image/") || ["jpg", "jpeg", "png", "heic", "webp", "gif"].includes(uzanti)) return "Görsel";
  if (["doc", "docx", "odt", "rtf"].includes(uzanti) || tip?.includes("word")) return "Metin belgesi";
  if (["xls", "xlsx", "ods", "csv"].includes(uzanti) || tip?.includes("sheet")) return "Tablo";
  if (["zip", "rar", "7z"].includes(uzanti)) return "Arşiv";
  return uzanti ? uzanti.toLocaleUpperCase("tr-TR") : "Dosya";
}
/*
  Açık talep: talepler listesinin "Aktif" kümesi (lib/talep-asamalari.ts).
  Eskiden kazanılan ve kaybedilen dışındaki her aşama sayılıyordu: başlıkta
  58 yazıp "tümünü gör" talepler listesinde 4 kayıt açıyordu.
*/
const AKTIF_ASAMALAR = [...TALEP_ACIK_ASAMALARI];
/* Açık iş: işler listesinde görünen küme (tamamlanıp arşive gönderilmeyi bekleyen dahil). */
const LISTEDEKI_IS_DURUMLARI = ["planned", "in_progress", "blocked", "completed"];
/* Bağlı kayıt tablosunda en çok bu kadar satır; fazlası listenin kendisinde ("Tümünü gör"). */
const BAGLI_SATIR = 10;
const SOZLESME_SATIR = 50;

const SEKMELER = [
  ["genel", "Genel Bakış"], ["bagli", "Bağlı kayıtlar"], ["ozluk", "Özlük"], ["erisim", "Erişim ve Yetkiler"], ["ucret", "Ücret ve Prim"],
] as const;
type Sekme = (typeof SEKMELER)[number][0];
const GORUNUMLER = [["sozlesme", "Sözleşmeler"], ["talep", "Talepler"], ["is", "İşler"]] as const;
type Gorunum = (typeof GORUNUMLER)[number][0];
const ARALIKLAR = [["30", "Son 30 gün"], ["90", "Son 90 gün"], ["365", "Son 12 ay"], ["tum", "Tüm zamanlar"]] as const;
const AY = /^\d{4}-\d{2}$/;

type Arama = { sekme?: string; pencere?: string; prim?: string; prim_bas?: string; prim_bit?: string; prim_is?: string; prim_kart?: string; hareket?: string; hsayfa?: string; gorunum?: string; aralik?: string; donem?: string };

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

/** Finans'ın özet kartı (fn-sayi): simge, ad, rakam, alt satır; bağlantılıysa kartın tamamı. */
function OzetKarti({ ad, deger, alt, simge, href, ton }: { ad: string; deger: ReactNode; alt?: ReactNode; simge: string; href?: string; ton?: "tehlike" | "uyari" | "basari" | "bilgi" }) {
  const ic = (
    <>
      <span className="fn-sayi-simge"><HrIcon name={simge} size={18} /></span>
      <span className="fn-sayi-metin"><span>{ad}</span><strong>{deger}</strong>{alt ? <small>{alt}</small> : null}</span>
    </>
  );
  return href ? <Link className="fn-sayi" data-ton={ton} href={href}>{ic}</Link> : <div className="fn-sayi" data-ton={ton}>{ic}</div>;
}

/** Boş görünüm tablonun TEK satırı; telefonda aynı cümle kart olarak (MobilSatir kuralları öteki hücreleri gizliyor). */
function BosSatir({ sutun, children }: { sutun: number; children: ReactNode }) {
  return (
    <tr className="ik-bos-satir">
      <td colSpan={sutun}>{children}</td>
      <td className="mobil-satir"><span className="ik-bos-mobil">{children}</span></td>
    </tr>
  );
}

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
  const ozlukYonetir = izin("hr.ozluk.yonet");
  const primGorebilir = isPlatformOwner || izin("hr.prim.gor");
  /* Oturum geçmişi işlemi (İK modülü bu sayfada zaten açık). */
  const oturumGorur = izin("hr.oturum.gor");
  const primDokumu = primTumunuGorur(yetkiler);
  const matrahGorur = primMatrahiGorur(yetkiler);
  const gizlilikGorur = izin("hr.gizlilik.gor");
  const hareketGorur = izin("hr.hareket.gor");
  const maasGorur = izin("hr.maas.yonet");
  const postaGorur = izin("posta.gor");
  const yetkiYonetir = izin("settings.yetki.yonet");
  /* Oranlı prim ayarı para bilgisi: prim görebilen ya da personeli yöneten görür (eskiden profili açan herkes görüyordu). */
  const oranGorur = primGorebilir || personelYonetir;

  const gorunur: Record<Sekme, boolean> = {
    genel: true,
    bagli: crmVar || opsVar,
    ozluk: ozlukYonetir || gizlilikGorur,
    erisim: canManageTeam || hareketGorur || yetkiYonetir || oturumGorur,
    ucret: primGorebilir || primDokumu || maasGorur || oranGorur,
  };
  const istenen = sekmeCoz(arama);
  if (!SEKMELER.some(([k]) => k === istenen) || !gorunur[istenen as Sekme]) notFound();
  const sekme = istenen as Sekme;

  const bugun = todayInIstanbul();
  /* Ücret ve Prim'in seçili dönemi: Prim Hesaplama ile aynı pencere (son 12 ay), geçersiz değer bu aya düşer. */
  const donemSecenekleri = aySecenekleri(bugun, 11, 0).map((a) => a.slice(0, 7)).reverse();
  const donem = arama.donem && AY.test(arama.donem) && donemSecenekleri.includes(arama.donem) ? arama.donem : bugun.slice(0, 7);
  const donemBasi = `${donem}-01`;
  const buAyBasi = `${bugun.slice(0, 7)}-01`;
  const genelYaDaBagli = sekme === "genel" || sekme === "bagli";

  /*
    SORGULAR İKİ ADIMDA: personel kaydına bağlı olmayan her şey adresteki
    kimlikle personel kaydıyla AYNI ANDA okunuyor; her okuma yalnızca onu
    gösteren sekmede. Sayılar ayrı "count" sorgularından: listeler sınırlı
    satır okuyor ve sınırlı listeden sayım almak yanlış rakam gösterir
    (check:rakamlar).
  */
  const bos = Promise.resolve({ data: [], count: 0, error: null });
  const [
    { data: employeeData, error: employeeError },
    { data: departmentData },
    docResult, talepResult, talepSayisi, isResult, isSayisi, sozlesmeSonuc,
    gizlilikSonuc, hedefSonuc, maasSonuc, hakedisSonuc, primKaynak,
  ] = await Promise.all([
    supabase.from("hr_employees").select("id,user_id,department_id,employee_no,full_name,job_title,email,phone,employment_type,employment_status,start_date,can_receive_sales_requests,commission_rate,operation_commission_rate").eq("id", id).eq("organization_id", org).maybeSingle(),
    supabase.from("hr_departments").select("id,name,is_active").eq("organization_id", org).order("name"),
    ozlukYonetir && sekme === "ozluk" ? supabase.from("hr_employee_documents").select("id,file_name,file_size,content_type,created_at").eq("organization_id", org).eq("employee_id", id).order("created_at", { ascending: false }) : Promise.resolve({ data: [] as Doc[], error: null }),
    crmVar && sekme === "bagli" ? supabase.from("crm_opportunities").select("id,title,customer_name,stage,created_at").eq("organization_id", org).eq("assigned_employee_id", id).in("stage", AKTIF_ASAMALAR).order("created_at", { ascending: false }).limit(BAGLI_SATIR) : bos,
    crmVar && genelYaDaBagli ? supabase.from("crm_opportunities").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("assigned_employee_id", id).in("stage", AKTIF_ASAMALAR) : bos,
    opsVar && genelYaDaBagli ? supabase.from("operation_workflows").select("id,title,customer_name,status,due_date").eq("organization_id", org).eq("assigned_employee_id", id).in("status", LISTEDEKI_IS_DURUMLARI).order("due_date", { ascending: true, nullsFirst: false }).limit(BAGLI_SATIR) : bos,
    opsVar && genelYaDaBagli ? supabase.from("operation_workflows").select("id", { count: "exact", head: true }).eq("organization_id", org).eq("assigned_employee_id", id).in("status", LISTEDEKI_IS_DURUMLARI) : bos,
    /* İmzalı sözleşmeler İMZA ANINDAKİ temsilciden (yukarıdaki not); hedef ve aralık süzgeci için hepsi okunuyor (kişi başına küçük küme). */
    crmVar && genelYaDaBagli ? supabase.from("crm_contracts").select("id,contract_no,title,amount,currency,status,signed_at,created_at,imza_temsilcisi_id,crm_opportunities(customer_name)").eq("organization_id", org).eq("imza_temsilcisi_id", id).in("status", ["signed", "completed"]) : bos,
    gizlilikGorur && sekme === "ozluk" ? supabase.from("hr_confidentiality_agreements").select("id,agreement_no,status,created_at,signed_at,signer_name").eq("organization_id", org).eq("employee_id", id).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
    crmVar && sekme === "genel" ? supabase.from("hr_personel_hedefleri").select("tutar").eq("organization_id", org).eq("employee_id", id).eq("donem", buAyBasi).maybeSingle() : Promise.resolve({ data: null, error: null }),
    maasGorur && sekme === "ucret" ? supabase.from("hr_maaslar").select("anlasilan_net,odendi_on,odenen").eq("organization_id", org).eq("employee_id", id).eq("donem", donemBasi).maybeSingle() : Promise.resolve({ data: null, error: null }),
    maasGorur && sekme === "ucret" ? supabase.from("hr_hakedisler").select("tutar,durum").eq("organization_id", org).eq("employee_id", id).eq("durum", "bekliyor") : Promise.resolve({ data: [], error: null }),
    /* Seçili dönemin prim dökümü, Prim Hesaplama ekranıyla AYNI motordan (lib/prim-motoru). */
    primDokumu && sekme === "ucret" ? primKaynaklari(supabase, org) : Promise.resolve(null),
  ]);
  if (employeeError) throw new Error("Personel okunamadı: " + employeeError.message);
  if (!employeeData) notFound();
  /* Okunamayan liste "kayıt yok" diye çizilmez (check:okunamayan): hedef özeti 0, sözleşme listesi boş görünürdü. */
  for (const [ad, r] of [["Belgeler", docResult], ["Talepler", talepResult], ["Talep sayısı", talepSayisi], ["İşler", isResult], ["İş sayısı", isSayisi], ["Sözleşmeler", sozlesmeSonuc], ["Gizlilik sözleşmeleri", gizlilikSonuc]] as const) {
    const hata = (r as { error?: { message: string } | null }).error;
    if (hata) throw new Error(`${ad} okunamadı: ${hata.message}`);
  }
  const employee = employeeData as Employee;
  const departments = (departmentData ?? []) as Department[];
  const departmentName = employee.department_id ? departments.find((d) => d.id === employee.department_id)?.name ?? null : null;

  /* İkinci adım: personel kaydındaki alanlara bağlı olanlar (hesap, e-posta, telefon). */
  const profilOkunur = yetkiYonetir && Boolean(employee.user_id);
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
  const gizlilikler = (gizlilikSonuc.data ?? []) as Gizlilik[];
  const gecikenIs = isler.filter((is) => is.due_date && is.due_date.slice(0, 10) < bugun).length;

  /* Aylık hedef: Hedefler ekranı ve satış hedef primiyle aynı kural (lib/hedef-gerceklesmesi). */
  const hedefTutari = hedefSonuc.error ? null : ((hedefSonuc.data as { tutar: number } | null)?.tutar ?? null);
  const buAyDonemi = { startKey: buAyBasi, endKey: ayinSonGunu(Number(buAyBasi.slice(0, 4)), Number(buAyBasi.slice(5, 7))), key: "ay" };
  const buAyGerceklesen = hedefGerceklesmesi(imzalananlar, buAyDonemi).kisi.get(employee.id) ?? { adet: 0, tutar: 0 };
  const hedefOrani = gerceklesme(buAyGerceklesen.tutar, hedefTutari);

  const temelAdres = `/panel/hr/${employee.id}`;
  const sekmeAdresi = (k: Sekme) => (k === "genel" ? temelAdres : `${temelAdres}?sekme=${k}`);
  const isOwner = membership.role === "owner";
  // Yönetici departmanındaki aktif/izinli çalışanın rolü departmandan gelir (Kurum Sahibi); elle değiştirilemez.
  const managedByDepartment = MANAGEMENT_EMPLOYMENT_STATUSES.includes(employee.employment_status) && isManagementDepartmentName(departmentName ?? "");
  const organizationName = organization.display_name || organization.name;
  /* Panel hesabının kısa durumu: özet kartı, Erişim sekmesi ve İşlemler aynı karardan. */
  const hesap: { ad: string; ton: string; alt: string | null } = member
    ? (member.is_active ? { ad: "Var", ton: "success", alt: roleNames[member.role] ?? member.role } : { ad: "Kapalı", ton: "neutral", alt: `${roleNames[member.role] ?? member.role} · erişim kapalı` })
    : pendingInvite ? (davetSebebi ? { ad: "Davet ulaşmadı", ton: "danger", alt: pendingInvite.email } : { ad: "Davet bekliyor", ton: "warning", alt: pendingInvite.email })
      : employee.user_id ? { ad: "Var", ton: "info", alt: null } : { ad: "Yok", ton: "neutral", alt: "Panele giriş yapamıyor" };
  const davetEdilebilir = canManageTeam && !employee.user_id && !pendingInvite;

  /* Davet çekmecesi: Genel Bakış'taki İşlemler ve Erişim sekmesi aynı formu açar (team-actions → inviteTeamMember). */
  const davetCekmecesi = (tetik: { sinif: string; etiket: string; icerik?: ReactNode }, yeniden = false) => (
    <PanelDrawer triggerLabel={tetik.etiket} triggerClassName={tetik.sinif} tetik={tetik.icerik} yerlesim="sag" kicker={`PANEL ERİŞİMİ · ${employee.full_name}`}
      title={yeniden ? "Yeniden davet et" : "Panele davet et"}
      description={yeniden ? "Adresi düzeltip yeniden davet edebilirsiniz; önceki davet geçersiz olur." : "Bu personele ArvoOS panel erişimi için davet gönderin."}>
      <InviteTeamForm employeeId={employee.id} fullName={employee.full_name} defaultEmail={employee.email ?? ""} sahipDavetEdebilir={isOwner} />
    </PanelDrawer>
  );

  const duzenleFormu = <PersonelFormu action={updateEmployee} departmanlar={departments} personel={employee} />;

  /* ───────────── Sekme içerikleri ───────────── */

  const genel = () => {
    const whatsappMesajlari = whatsapp.mesajlar;
    const sonPosta = postalar.map((p) => p.son_mesaj_at ?? "").sort().at(-1) || null;
    const isYuku = (crmVar ? acikTalep : 0) + (opsVar ? acikIs : 0);
    const kartlar: ReactNode[] = [];
    if (crmVar) kartlar.push(
      <OzetKarti key="hedef" ad={`Satış hedefi · ${ayEtiketi(buAyBasi)}`} simge="target" href={`/panel/hr/hedefler?sorumlu=${employee.id}`}
        ton={hedefOrani != null && hedefOrani >= 100 ? "basari" : undefined}
        deger={hedefSonuc.error ? "Okunamadı" : hedefTutari ? `%${yuzde(hedefOrani ?? 0)}` : "Hedef yok"}
        alt={hedefSonuc.error ? undefined : hedefTutari ? `${para(buAyGerceklesen.tutar)} / ${para(hedefTutari)}` : `Gerçekleşen ${para(buAyGerceklesen.tutar)}`} />,
    );
    if (crmVar || opsVar) kartlar.push(
      <OzetKarti key="yuk" ad="Açık iş yükü" simge="layers" href={`${temelAdres}?sekme=bagli&gorunum=${opsVar ? "is" : "talep"}`} ton={gecikenIs ? "tehlike" : undefined}
        deger={isYuku}
        alt={[crmVar ? `${acikTalep} talep` : "", opsVar ? `${acikIs} iş` : "", gecikenIs ? `${gecikenIs} gecikti` : ""].filter(Boolean).join(" · ")} />,
    );
    if (canManageTeam) kartlar.push(
      <OzetKarti key="hesap" ad="Panel hesabı" simge="user" href={sekmeAdresi("erisim")} ton={hesap.ton === "danger" ? "tehlike" : hesap.ton === "warning" ? "uyari" : undefined} deger={hesap.ad} alt={hesap.alt ?? undefined} />,
    );

    /* Yalnızca mevcut duruma ve yetkiye uygun işlemler; hiçbiri yoksa kart çizilmez. */
    const islem = (anahtar: string, simge: string, etiket: string, href: string) => (
      <li key={anahtar}><Link className="ik-islem" href={href}><HrIcon name={simge} size={18} /><span>{etiket}</span><HrChevron /></Link></li>
    );
    const islemler: ReactNode[] = [];
    if (davetEdilebilir) islemler.push(<li key="davet">{davetCekmecesi({ sinif: "ik-islem", etiket: "Panel daveti gönder", icerik: <><HrIcon name="mail" size={18} /><span>Panel daveti gönder</span><HrChevron /></> })}</li>);
    if (canManageTeam && pendingInvite) islemler.push(islem("davet-durumu", "hourglass", davetSebebi ? "Davet ulaşmadı · yeniden davet et" : "Bekleyen daveti yönet", sekmeAdresi("erisim")));
    if (canManageTeam && member) islemler.push(islem("erisim", "key", "Erişim ve rolü yönet", sekmeAdresi("erisim")));
    if (gorunur.ozluk) islemler.push(islem("ozluk", "doc", "Özlük belgelerini aç", sekmeAdresi("ozluk")));
    if (primDokumu) islemler.push(islem("prim", "wallet", "Prim dökümünü aç", sekmeAdresi("ucret")));
    /* Oturum geçmişi kabuktaki tek kişilik sağ çekmecede (hr/oturumlar/oturum-gecmisi-cekmecesi.tsx); yetki ve kurum kapsamı sunucu işleminde yeniden sorulur. */
    if (oturumGorur) islemler.push(<li key="oturum"><OturumGecmisiIslemi personel={employee.id} ad={employee.full_name}><HrIcon name="clock" size={18} /><span>Oturum geçmişini aç</span><HrChevron /></OturumGecmisiIslemi></li>);

    return (
      <div className="ik-detay-yigin">
        {kartlar.length ? <section className="fn-ozet ik-profil-ozet" data-sayi={kartlar.length} aria-label="Özet">{kartlar}</section> : null}
        <div className="ik-profil-govde" data-islemli={islemler.length ? "" : undefined}>
          <section className="panel-card ik-bolum ik-profil-bilgi" aria-label="Personel ve iletişim bilgileri">
            <dl className="ik-dl">
              <div><dt>Personel no</dt><dd>{employee.employee_no || "—"}</dd></div>
              <div><dt>Pozisyon</dt><dd>{employee.job_title || "—"}</dd></div>
              <div><dt>Departman</dt><dd>{departmentName ? <Link href={`/panel/hr?departman=${employee.department_id}`}>{departmentName}</Link> : "Departmansız"}</dd></div>
              <div><dt>Çalışma tipi</dt><dd>{TIP_ADI[employee.employment_type] ?? "—"}</dd></div>
              <div><dt>Çalışma durumu</dt><dd><DurumEtiketi ton={DURUM_TONU[employee.employment_status] ?? "neutral"}>{DURUM_ADI[employee.employment_status] ?? employee.employment_status}</DurumEtiketi></dd></div>
              <div><dt>İşe giriş</dt><dd>{employee.start_date ? <>{gun(employee.start_date)} <small className="ik-dl-ek">{kidem(employee.start_date, bugun)}</small></> : "—"}</dd></div>
              <div><dt>Satış talebi</dt><dd>{employee.can_receive_sales_requests ? "Atanabilir" : "Atanmaz"}</dd></div>
            </dl>
            <dl className="ik-dl">
              <div><dt>Telefon</dt><dd>{employee.phone ? <a href={`tel:${employee.phone.replace(/\s+/g, "")}`}>{formatPhone(employee.phone)}</a> : "—"}</dd></div>
              <div><dt>E-posta</dt><dd>{employee.email ? <a href={`mailto:${employee.email}`}>{employee.email}</a> : "—"}</dd></div>
              {crmVar ? (
                <div><dt>WhatsApp</dt><dd className="ik-kanal-dd">
                  <span>{whatsappMesajlari[0]?.createdAt ? <>Son mesaj <time dateTime={whatsappMesajlari[0].createdAt}>{ozetZamani(whatsappMesajlari[0].createdAt)}</time></> : "Yok"}</span>
                  <KanalDugmesi anahtar={`kanal:personel:${employee.id}:whatsapp`} etiket="Mesajlar" olaylar={whatsappMesajlari[0]?.direction === "inbound" ? [whatsappMesajlari[0].createdAt] : []} title={employee.full_name} kicker="WHATSAPP">
                    <WhatsappAkisi mesajlar={whatsappMesajlari} numara={whatsapp.numara} musteri={employee.full_name} kisi="personel" />
                  </KanalDugmesi>
                </dd></div>
              ) : null}
              {postaGorur ? (
                <div><dt>Posta</dt><dd className="ik-kanal-dd">
                  <span>{sonPosta ? <>Son posta <time dateTime={sonPosta}>{ozetZamani(sonPosta)}</time></> : "Yok"}</span>
                  <KanalDugmesi anahtar={`kanal:personel:${employee.id}:posta`} etiket="Postalar" olaylar={postalar.filter((p) => p.okunmamis).map((p) => p.son_mesaj_at ?? "").filter(Boolean)} title={employee.full_name} kicker="POSTALAR">
                    <PostaAkisi postalar={postalar} epostaVar={Boolean(employee.email)} kisi="personel" />
                  </KanalDugmesi>
                </dd></div>
              ) : null}
            </dl>
          </section>
          {islemler.length ? (
            <section className="panel-card ik-bolum ik-islemler" aria-labelledby="ik-islemler-baslik">
              <h2 id="ik-islemler-baslik">İşlemler</h2>
              <ul>{islemler}</ul>
            </section>
          ) : null}
        </div>
      </div>
    );
  };

  const bagli = () => {
    const gorunumVar: Record<Gorunum, boolean> = { sozlesme: crmVar, talep: crmVar, is: opsVar };
    const gorunum: Gorunum = GORUNUMLER.some(([k]) => k === arama.gorunum) && gorunumVar[arama.gorunum as Gorunum] ? (arama.gorunum as Gorunum) : crmVar ? "sozlesme" : "is";
    const aralik = ARALIKLAR.some(([k]) => k === arama.aralik) ? (arama.aralik as (typeof ARALIKLAR)[number][0]) : "90";
    const araliktaki = aralik === "tum" ? imzalananlar : imzalananlar.filter((s) => s.signed_at && gunOnce(s.signed_at, an) < Number(aralik));
    const sayilar: Record<Gorunum, number> = { sozlesme: araliktaki.length, talep: acikTalep, is: acikIs };
    const gorunumAdresi = (g: Gorunum) => `${temelAdres}?sekme=bagli&gorunum=${g}${g === "sozlesme" && aralik !== "90" ? `&aralik=${aralik}` : ""}`;
    const aralikAdi = ARALIKLAR.find(([k]) => k === aralik)![1];

    let sutunlar: OzetSutunu[];
    let satirlar: ReactNode;
    let tumu: ReactNode = null;
    if (gorunum === "sozlesme") {
      sutunlar = [{ anahtar: "sozlesme", ad: "Sözleşme" }, { anahtar: "musteri", ad: "Müşteri" }, { anahtar: "imza", ad: "İmza tarihi" }, { anahtar: "tutar", ad: "Tutar", sag: true }];
      satirlar = araliktaki.length ? araliktaki.slice(0, SOZLESME_SATIR).map((c) => {
        const ad = c.title || c.contract_no || "Sözleşme";
        return (
          <tr key={c.id}>
            <td data-label="Sözleşme"><Link className="crm-row-link" data-tam-sayfa="" href={`/panel/crm/contracts/${c.id}`}><span className="crm-table-title">{ad}</span>{c.title && c.contract_no ? <span className="crm-table-sub">{c.contract_no}</span> : null}</Link></td>
            <td data-label="Müşteri">{c.crm_opportunities?.customer_name || "—"}</td>
            <td data-label="İmza tarihi">{gunUzun(c.signed_at)}</td>
            <td data-label="Tutar" className="crm-col-amount">{para(Number(c.amount), c.currency ?? "TRY")}</td>
            <td className="crm-table-actions" />
            <MobilSatir tamSayfa href={`/panel/crm/contracts/${c.id}`} baslik={ad} alt={[c.crm_opportunities?.customer_name, `İmza ${gunUzun(c.signed_at)}`]} isaretler={[{ metin: para(Number(c.amount), c.currency ?? "TRY"), ton: "guclu" }]} />
          </tr>
        );
      }) : <BosSatir sutun={sutunlar.length + 1}>{aralik === "tum" ? "İmza anında temsilcisi olduğu sözleşme yok." : `${aralikAdi} içinde imzaladığı sözleşme yok.`}</BosSatir>;
      if (araliktaki.length > SOZLESME_SATIR) tumu = <p className="ik-not">En yeni {SOZLESME_SATIR} sözleşme gösteriliyor; tamamı Personel Performansı raporunda.</p>;
    } else if (gorunum === "talep") {
      sutunlar = [{ anahtar: "talep", ad: "Talep" }, { anahtar: "asama", ad: "Aşama" }, { anahtar: "acilis", ad: "Açılış" }];
      satirlar = talepler.length ? talepler.map((t) => {
        const asama = TALEP_SERIT_ADI[t.stage ?? ""] ?? requestStageNames[t.stage ?? ""] ?? t.stage ?? "—";
        return (
          <tr key={t.id}>
            <td data-label="Talep"><Link className="crm-row-link" data-tam-sayfa="" href={`/panel/crm/requests/${t.id}`}><span className="crm-table-title">{t.customer_name || t.title || "Talep"}</span>{t.customer_name && t.title ? <span className="crm-table-sub">{t.title}</span> : null}</Link></td>
            <td data-label="Aşama"><DurumEtiketi ton={statusTone(t.stage ?? "")}>{asama}</DurumEtiketi></td>
            <td data-label="Açılış">{gunUzun(t.created_at)}</td>
            <td className="crm-table-actions" />
            <MobilSatir tamSayfa href={`/panel/crm/requests/${t.id}`} baslik={t.customer_name || t.title || "Talep"} durum={{ etiket: asama, ton: statusTone(t.stage ?? "") }} alt={[`Açılış ${gunUzun(t.created_at)}`]} />
          </tr>
        );
      }) : <BosSatir sutun={sutunlar.length + 1}>Üstünde açık talep yok.</BosSatir>;
      if (acikTalep > talepler.length) tumu = <Link className="fn-tumu" href={`/panel/crm?temsilci=${employee.id}`}>Tümünü gör ({acikTalep}) →</Link>;
    } else {
      sutunlar = [{ anahtar: "is", ad: "İş" }, { anahtar: "termin", ad: "Termin" }, { anahtar: "durum", ad: "Durum" }];
      satirlar = isler.length ? isler.map((is) => {
        const gecikti = Boolean(is.due_date && is.due_date.slice(0, 10) < bugun);
        const durum = workflowStatusNames[is.status] ?? is.status;
        return (
          <tr key={is.id}>
            <td data-label="İş"><Link className="crm-row-link" data-tam-sayfa="" href={`/panel/operations/${is.id}`}><span className="crm-table-title">{is.title}</span>{is.customer_name ? <span className="crm-table-sub">{is.customer_name}</span> : null}</Link></td>
            <td data-label="Termin">{is.due_date ? <span data-tone={gecikti ? "danger" : undefined}>{gunUzun(is.due_date)}{gecikti ? " · gecikti" : ""}</span> : "—"}</td>
            <td data-label="Durum"><DurumEtiketi ton={statusTone(is.status)}>{durum}</DurumEtiketi></td>
            <td className="crm-table-actions" />
            <MobilSatir tamSayfa href={`/panel/operations/${is.id}`} baslik={is.title} durum={{ etiket: durum, ton: statusTone(is.status) }} alt={[is.customer_name, is.due_date ? `Termin ${gunUzun(is.due_date)}` : "Terminsiz"]} isaretler={[gecikti ? { metin: "Gecikti", ton: "uyari" } : null]} />
          </tr>
        );
      }) : <BosSatir sutun={sutunlar.length + 1}>Üstünde açık iş yok. Operasyonda sorumlu atanınca burada görünür.</BosSatir>;
      if (acikIs > isler.length) tumu = <Link className="fn-tumu" href={`/panel/operations/isler?sorumlu=${employee.id}`}>Tümünü gör ({acikIs}) →</Link>;
    }

    return (
      <div className="ik-detay-yigin">
        <div className="ik-arac-satiri">
          <SekmeBaglantilari etiket="Bağlı kayıt görünümü" className="ik-gorunum-sekmeleri" kaydirmasiz
            sekmeler={GORUNUMLER.filter(([k]) => gorunumVar[k]).map(([k, ad]) => ({ kimlik: k, etiket: ad, href: gorunumAdresi(k), secili: k === gorunum, sayi: sayilar[k] }))} />
          {gorunum === "sozlesme" ? (
            <form className="ik-arac-form" action={temelAdres} method="get">
              <input type="hidden" name="sekme" value="bagli" />
              <input type="hidden" name="gorunum" value="sozlesme" />
              <Secici name="aralik" etiket="İmza tarihi aralığı" deger={aralik} otomatikGonder secenekler={ARALIKLAR.map(([k, ad]) => ({ deger: k, etiket: ad }))} />
            </form>
          ) : null}
        </div>
        <section className="panel-card ik-bolum ik-tablo-karti" aria-label={GORUNUMLER.find(([k]) => k === gorunum)![1]}>
          <OzetTablosu etiket={GORUNUMLER.find(([k]) => k === gorunum)![1]} sutunlar={sutunlar}>{satirlar}</OzetTablosu>
          {tumu ? <div className="ik-tablo-alt">{tumu}</div> : null}
        </section>
      </div>
    );
  };

  const ozluk = () => {
    const son = gizlilikler[0] ?? null;
    const [gizlilikAdi, gizlilikTonu] = son ? (GIZLILIK_DURUMU[son.status] ?? ["İmza bekliyor", "warning"]) : ["", ""];
    const belgeSutunlari: OzetSutunu[] = [{ anahtar: "ad", ad: "Belge adı" }, { anahtar: "tur", ad: "Belge türü" }, { anahtar: "tarih", ad: "Yüklenme tarihi" }];
    return (
      <div className="ik-detay-yigin">
        {gizlilikGorur ? (
          <section className="panel-card ik-tek-satir" aria-label="Gizlilik sözleşmesi">
            <span className="ik-tek-satir-simge"><HrIcon name="lock" size={18} /></span>
            <h2>Gizlilik sözleşmesi</h2>
            <span className="ik-tek-satir-durum">
              {son ? (
                <>
                  <DurumEtiketi ton={gizlilikTonu}>{gizlilikAdi}</DurumEtiketi>
                  <span className="ik-soluk">{son.signed_at ? `İmza ${gunUzun(son.signed_at)}` : `Hazırlandı ${gunUzun(son.created_at)}`}{gizlilikler.length > 1 ? ` · ${gizlilikler.length} kayıt` : ""}</span>
                  <Link className="fn-tumu" href={`/panel/confidentiality/${son.id}`}>{son.agreement_no} →</Link>
                </>
              ) : <span className="ik-soluk">Kayıt yok</span>}
            </span>
          </section>
        ) : null}
        {ozlukYonetir ? (
          <Bolum baslik="Belge listesi" sayi={docs.length} etiket="Belge listesi"
            eylem={<PanelDrawer triggerLabel="Belge ekle" triggerClassName="panel-primary ik-simgeli-dugme" tetik={<><HrIcon name="plus" size={16} /><span>Belge ekle</span></>} yerlesim="sag" kicker={`ÖZLÜK · ${employee.full_name}`} title="Belge ekle" description="Sözleşme, kimlik fotokopisi, diploma gibi belgeler. En fazla 15 MB.">
              <form className="panel-form kayit-formu" action={uploadEmployeeDocument}>
                <input type="hidden" name="employee_id" value={employee.id} />
                <label className="wide"><span>Dosya<b className="req" aria-hidden="true">*</b></span><input type="file" name="file" required /></label>
                <p className="wide kayit-formu-not">Belge özlük dosyasına eklenir; silinen belge depodan da gider ve geri gelmez.</p>
                <CekmeceFormEylemi>Belgeyi yükle</CekmeceFormEylemi>
              </form>
            </PanelDrawer>}>
            <OzetTablosu etiket="Belge listesi" sutunlar={belgeSutunlari}>
              {docs.length ? docs.map((d) => (
                <tr key={d.id}>
                  <td data-label="Belge adı"><Link className="crm-row-link ik-belge-adi" href={`/panel/hr/documents/${d.id}`} target="_blank"><HrIcon name="doc" size={16} /><span className="crm-table-title">{d.file_name}</span></Link></td>
                  <td data-label="Belge türü">{belgeTuru(d.file_name, d.content_type)}<small className="fn-hucre-alt">{fileSize(d.file_size)}</small></td>
                  <td data-label="Yüklenme tarihi">{gunUzun(d.created_at)}</td>
                  <td className="crm-table-actions">
                    <details className="os-menu ik-satir-menu">
                      <summary className="panel-secondary" aria-label={`${d.file_name} işlemleri`}><HrIcon name="more" size={16} /></summary>
                      <div className="os-menu-list" role="menu">
                        <Link className="os-menu-item" role="menuitem" href={`/panel/hr/documents/${d.id}`} target="_blank">Aç</Link>
                        <form action={deleteEmployeeDocument}><input type="hidden" name="document_id" value={d.id} /><ConfirmDeleteButton label="Sil" confirmMessage={`${d.file_name} dosyasını kalıcı olarak silmek istediğinize emin misiniz?`} /></form>
                      </div>
                    </details>
                  </td>
                  <MobilSatir href={`/panel/hr/documents/${d.id}`} baslik={d.file_name} alt={[belgeTuru(d.file_name, d.content_type), gunUzun(d.created_at)]} />
                </tr>
              )) : <BosSatir sutun={belgeSutunlari.length + 1}>Henüz belge yok. “Belge ekle” ile yükleyin.</BosSatir>}
            </OzetTablosu>
          </Bolum>
        ) : null}
      </div>
    );
  };

  /*
    ERİŞİM VE YETKİLER (16.12.2026): masaüstünde Panel erişimi ve Yetkiler
    YAN YANA, telefonda alt alta (.ik-erisim-izgara); altında Panel
    hareketleri özeti. Eskiden üç bölüm alt alta ve Yetkiler kartı
    düzenleyicinin tamamını taşıyordu: düzenlenebilir bir personelde sekme
    7000 px'i aşıyordu, Kurum Sahibi'nde ise geniş, kesik çizgili boş bir
    kutu kalıyordu. Artık Yetkiler kartı kısa özet (rol, istisna, görebildiği
    modüller) ve "Yetkileri düzenle" — düzenleyici aynı bileşenle sağ
    çekmecede; Kurum Sahibi'nde tek bilgi satırı. Panel erişimindeki rol,
    erişimi kapat/aç, profil ve davet işlemleri aynı yerde, yarım genişlikte.
    Hesabı olmayan personelde de aynı iki kart (eskiden tek, geniş bir boş
    durum kutusuydu): erişim kartında davet, yetki kartında kısa açıklama.
  */
  const panelErisimKarti = canManageTeam || !employee.user_id ? (
    !employee.user_id && !pendingInvite ? (
      <Bolum baslik="Panel erişimi" aciklama="Panel rolü, erişimin açılıp kapanması ve davet." eylem={<DurumEtiketi ton="neutral">Yok</DurumEtiketi>}>
        <div className="ik-erisim" data-hesapsiz="">
          <p className="ik-not">Bu personelin panel hesabı yok.{davetEdilebilir ? " Panele davet ederek erişim açabilirsiniz; rol ve yetkiler daha sonra düzenlenir." : ""}</p>
          {davetEdilebilir ? <div className="ik-eylemler">{davetCekmecesi({ sinif: "panel-primary ik-simgeli-dugme", etiket: "Panele davet et", icerik: <><HrIcon name="mail" size={16} /><span>Panele davet et</span></> })}</div> : null}
        </div>
      </Bolum>
    ) : canManageTeam ? (
      <Bolum baslik="Panel erişimi" aciklama="Panel rolü, erişimin açılıp kapanması ve davet. Personel kaydından ayrı yönetilir."
        eylem={<DurumEtiketi ton={hesap.ton}>{hesap.ad === "Var" && member ? `Var · ${roleNames[member.role] ?? member.role}` : hesap.ad}</DurumEtiketi>}>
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
                    {/* 12.12.2026: panelin standart seçicisi (Secim). Eskiden yerel select bir label'ın içindeydi;
                        hr.css'teki "flex:1 1 220px" sütun yönlü label'da YÜKSEKLİĞE uygulanıyor ve
                        Safari'de kutu ~220 px boyunda, düğme ortada yüzer hâlde çiziliyordu. */}
                    <div className="ik-rol-secimi" data-panel-rolu>
                      <Secim etiket="Panel rolü" name="role" defaultValue={member.role}>
                        <option value="member">Satış Personeli</option>
                        <option value="operasyoncu">Operasyon Personeli</option>
                        <option value="admin">Yönetici</option>
                        {member.role === "manager" ? <option value="manager">Yönetici (sınırlı)</option> : null}
                        {isOwner ? <option value="owner">Kurum Sahibi</option> : null}
                      </Secim>
                    </div>
                    <button className="panel-secondary" type="submit">Rolü kaydet</button>
                  </form>
                )
              ) : pendingInvite ? (
                <>
                  {davetSebebi ? <p className="ik-not" data-tone="danger">{davetSebebi}</p> : <p className="ik-not">{DAVET_DURUM_ADLARI[pendingInvite.status] ?? "Davet gönderildi"} · {pendingInvite.email} · {roleNames[pendingInvite.role] ?? pendingInvite.role}</p>}
                  <div className="ik-eylemler">
                    {davetSebebi ? davetCekmecesi({ sinif: "panel-secondary", etiket: "Yeniden davet et" }, true) : (
                      <PanelDrawer triggerLabel="Giriş bağlantısı" triggerClassName="panel-secondary" yerlesim="sag" kicker="PANEL ERİŞİMİ" title={`${employee.full_name} için giriş bağlantısı`} description="Davet e-postası ulaşmadıysa bağlantıyı WhatsApp veya e-postayla kendiniz gönderin.">
                        <TeamInviteLink invitationId={pendingInvite.id} organizationName={organizationName} personName={employee.full_name} email={pendingInvite.email} />
                      </PanelDrawer>
                    )}
                    <form action={cancelInvitation}><input type="hidden" name="invitation_id" value={pendingInvite.id} /><button className="panel-secondary" type="submit">Daveti iptal et</button></form>
                  </div>
                </>
              ) : (
                <p className="ik-not">Panel hesabı var; üyelik kaydı okunamadı.</p>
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
    ) : null
  ) : null;

  const yetkiKarti = yetkiYonetir ? (
    <Bolum baslik="Yetkiler" aciklama="Görebildiği modüller ve yapabildiği işlemler; rol kuralı ya da kişiye özel istisna."
      eylem={employee.user_id && member && member.role !== "owner" ? (
        <PanelDrawer triggerLabel="Yetkileri düzenle" triggerClassName="panel-secondary" yerlesim="sag" kicker="YETKİLER" title={`${employee.full_name} · yetkiler`}
          description="Hazır profil, modül erişimi ve işlem yetkileri. Boş bırakılan satır rolden gelir.">
          <KisiYetkileri hedef={employee.user_id} />
        </PanelDrawer>
      ) : null}>
      {employee.user_id ? <KisiYetkileri hedef={employee.user_id} kip="ozet" /> : <p className="ik-not">Panel hesabı olmadığı için yetki tanımlanmaz; davet kabul edilince buradan düzenlenir.</p>}
    </Bolum>
  ) : null;

  const erisim = () => (
    <div className="ik-detay-yigin">
      {panelErisimKarti || yetkiKarti ? <div className="ik-erisim-izgara">{panelErisimKarti}{yetkiKarti}</div> : null}
      {hareketGorur || oturumGorur ? (
        <Bolum baslik="Panel hareketleri" aciklama="Çevrimiçi durum, son görülme ve açık oturum süresi; ayrıntılar oturum geçmişinde.">
          <PersonelHareketleri supabase={supabase} orgId={org} userId={employee.user_id} personelId={employee.id} ad={employee.full_name} temelAdres={temelAdres}
            aralik={arama.hareket} oturumGorur={oturumGorur} denetimGorur={izin("settings.denetim.gor")} />
        </Bolum>
      ) : null}
    </div>
  );

  const ucret = () => {
    /* Seçili dönemin prim dökümü (motor) — yalnızca bu kişinin satırları, kural başına toplanmış. */
    const sonuc = primKaynak ? primHesapla(primKaynak, donem) : null;
    const kisiSatirlari = (sonuc?.satirlar ?? []).filter((s) => s.personelId === employee.id);
    const kisiEksik = (sonuc?.eksikler ?? []).filter((e) => e.personelId === employee.id);
    const onayBekleyen = kisiSatirlari.filter((s) => s.durum !== "onayli");
    const tahakkuk = kisiSatirlari.filter((s) => s.durum === "onayli");
    const dokum = kuralDokumu(kisiSatirlari);
    const primSutunlari = matrahGorur ? 3 : 2;
    const buAyMaas = maasSonuc.error ? null : (maasSonuc.data as { anlasilan_net: number | null; odendi_on: string | null; odenen: number | null } | null);
    const bekleyenHakedis = hakedisSonuc.error ? null : ((hakedisSonuc.data ?? []) as { tutar: number }[]);
    const hakedisli = employee.employment_type === "contractor";
    return (
      <div className="ik-detay-yigin">
        {primDokumu ? (
          <section className="fn-ozet ik-profil-ozet" data-sayi={3} aria-label={`Prim özeti · ${ayEtiketi(donemBasi)}`}>
            <OzetKarti ad="Onay bekleyen" simge="layers" ton={onayBekleyen.length ? "uyari" : undefined} deger={paralar(paraToplamlari(onayBekleyen, "fark"))} alt={`${onayBekleyen.length} satır · ${ayEtiketi(donemBasi)}`} />
            <OzetKarti ad="Tahakkuk" simge="check" ton={tahakkuk.length ? "basari" : undefined} deger={paralar(paraToplamlari(tahakkuk, "tutar"))} alt={`${tahakkuk.length} onaylı satır`} />
            <OzetKarti ad="Doğrulanamayan" simge="hourglass" ton={kisiEksik.length ? "tehlike" : undefined} deger={kisiEksik.length} alt={kisiEksik.length ? "Hesaba girmedi" : "Eksik kayıt yok"} />
          </section>
        ) : null}
        {primDokumu ? (
          <section className="panel-card ik-bolum ik-tablo-karti" aria-label="Kural bazlı prim dökümü">
            <div className="talep-tablo fn-ortak-tablo fn-ozet-tablo">
              <table className="crm-data-table" aria-label="Kural bazlı prim dökümü">
                <thead>
                  <tr>
                    <th scope="col">Kural</th>
                    {matrahGorur ? <th scope="col" className="crm-col-amount">Matrah</th> : null}
                    <th scope="col" className="crm-col-amount">Prim</th>
                  </tr>
                </thead>
                <tbody>
                  {dokum.length ? dokum.map((d) => {
                    const ad = d.iade ? `${d.ad} · iade` : d.ad;
                    const durum = d.onayli ? "Tahakkuk etti" : "Onay bekliyor";
                    return (
                      <tr key={d.anahtar}>
                        <td data-label="Kural"><span className="crm-table-title">{ad}</span><span className="crm-table-sub">{d.ekip === "satis" ? "Satış" : "Operasyon"} · {d.adet} kayıt · {durum}</span></td>
                        {matrahGorur ? <td data-label="Matrah" className="crm-col-amount" data-bos={d.matrah ? undefined : ""}>{d.matrah ? para(d.matrah, d.paraBirimi) : "—"}</td> : null}
                        <td data-label="Prim" className="crm-col-amount"><b>{para(d.tutar, d.paraBirimi)}</b></td>
                        <MobilSatir baslik={ad} durum={{ etiket: durum, ton: d.onayli ? "success" : "info" }} alt={[`${d.ekip === "satis" ? "Satış" : "Operasyon"} · ${d.adet} kayıt`, matrahGorur && d.matrah ? `Matrah ${para(d.matrah, d.paraBirimi)}` : null]} isaretler={[{ metin: para(d.tutar, d.paraBirimi), ton: "guclu" }]} />
                      </tr>
                    );
                  }) : <BosSatir sutun={primSutunlari}>{ayEtiketi(donemBasi)} için bu personele hesaplanan prim yok.</BosSatir>}
                </tbody>
                {dokum.length ? (
                  /* Ortak toplam satırı (crm/tablo/toplam-satiri.tsx); telefon kartı hücresi satırlarla aynı sayıda. */
                  <ToplamSatiri
                    etiket="Toplam prim"
                    aciklama="Dönemin prim toplamı"
                    mobilSutunu
                    hucreler={[
                      { anahtar: "kural", etiket: "Kural", icerik: null },
                      ...(matrahGorur ? [{ anahtar: "matrah", etiket: "Matrah", icerik: null }] : []),
                      { anahtar: "prim", etiket: "Toplam prim", icerik: dokumToplami(dokum).map(([birim, tutar]) => <span key={birim} className="fn-birimli">{para(tutar, birim)}</span>) },
                    ]}
                  />
                ) : null}
              </table>
            </div>
            {kisiEksik.length ? <p className="ik-not" data-tone="warning">{kisiEksik.length} kayıt doğrulanamadığı için hesaba girmedi ({[...new Set(kisiEksik.map((e) => e.gerekce))].join("; ")}). Prim Hesaplama&apos;da eşleştirin.</p> : null}
          </section>
        ) : null}
        {maasGorur || oranGorur ? (
          <div className="ik-detay-izgara">
            {maasGorur ? (
              <Bolum baslik={hakedisli ? "Hakediş" : "Maaş"} aciklama={ayEtiketi(donemBasi)}
                eylem={<Link className="fn-tumu" href={hakedisli ? "/panel/hr/ucret?sekme=hakedisler" : `/panel/hr/ucret?sekme=maaslar&ay=${donem}`}>{hakedisli ? "Hakedişler" : "Maaşlar"} →</Link>}>
                <dl className="ik-dl">
                  {hakedisli ? (
                    <div><dt>Ödeme bekleyen</dt><dd>{bekleyenHakedis === null ? "Okunamadı" : bekleyenHakedis.length ? `${para(bekleyenHakedis.reduce((t, h) => t + Number(h.tutar), 0))} · ${bekleyenHakedis.length} hakediş` : "Yok"}</dd></div>
                  ) : (
                    <>
                      <div><dt>Anlaşılan net</dt><dd>{maasSonuc.error ? "Okunamadı" : buAyMaas?.anlasilan_net ? para(buAyMaas.anlasilan_net) : "Bu dönem girilmemiş"}</dd></div>
                      <div><dt>Ödeme</dt><dd>{buAyMaas?.odendi_on ? <DurumEtiketi ton="success">Ödendi {gunYaz(buAyMaas.odendi_on)}</DurumEtiketi> : buAyMaas ? <DurumEtiketi ton="warning">Ödeme bekliyor</DurumEtiketi> : "—"}</dd></div>
                    </>
                  )}
                </dl>
              </Bolum>
            ) : null}
            {oranGorur ? (
              <Bolum baslik="Oranlı prim ayarları" etiket="Oranlı prim"
                aciklama="Eski oranlı prim hesabının ayarı; prim kuralları bu oranları kullanmaz."
                eylem={personelYonetir ? (
                  <PanelDrawer triggerLabel="Oranları düzenle" triggerClassName="panel-secondary" yerlesim="sag" kicker={`PRİM · ${employee.full_name}`} title="Oranlı prim ayarları" description="Satış ve operasyon primi oranları. Yeni oran bugünden itibaren geçerli olur.">
                    <form className="panel-form kayit-formu" action={primOranlariniGuncelle}>
                      <input type="hidden" name="employee_id" value={employee.id} />
                      <label><span>Satış primi (%)<b className="req" aria-hidden="true">*</b></span><input name="commission_rate" type="text" inputMode="decimal" required pattern="\d{1,3}([.,]\d{1,2})?" title="0 ile 100 arasında, en fazla iki ondalık" defaultValue={oranYazisi(employee.commission_rate)} /></label>
                      <label><span>Operasyon primi (%)<b className="req" aria-hidden="true">*</b></span><input name="operation_commission_rate" type="text" inputMode="decimal" required pattern="\d{1,3}([.,]\d{1,2})?" title="0 ile 100 arasında, en fazla iki ondalık" defaultValue={oranYazisi(employee.operation_commission_rate)} /></label>
                      <p className="wide kayit-formu-not"><b>Satış primi</b>: müşteri ödeme yaptıkça, sözleşmeyi bağlayan satışçıya tahsil edilen tutar üzerinden tahakkuk eder. <b>Operasyon primi</b>: iş tamamlanınca, işin sorumlusuna sözleşme tutarı üzerinden kendiliğinden tahakkuk eder. Geçmiş tahsilat ve işler eski oranla kalır.</p>
                      <CekmeceFormEylemi not={<><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</>}>Oranları kaydet</CekmeceFormEylemi>
                    </form>
                  </PanelDrawer>
                ) : null}>
                <dl className="ik-dl">
                  <div><dt>Satış primi</dt><dd>%{oranYazisi(employee.commission_rate)} <small className="ik-dl-ek">tahsil edilen sözleşme tutarı üzerinden</small></dd></div>
                  <div><dt>Operasyon primi</dt><dd>%{oranYazisi(employee.operation_commission_rate)} <small className="ik-dl-ek">tamamlanan işin sözleşme tutarı üzerinden</small></dd></div>
                </dl>
              </Bolum>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  const icerik = { genel, bagli, ozluk, erisim, ucret }[sekme]();
  /* Onaylı tasarım: Ücret ve Prim'de başlığın işlemi Prim Hesaplama bağlantısı (personel ve dönem seçili); öteki sekmelerde Düzenle. */
  const primBaglantisi = sekme === "ucret" && primDokumu;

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
          {sekme === "ucret" ? (
            /* Seçili dönem başlıkta: özet ve döküm bu dönemden; Prim Hesaplama bağlantısı aynı dönemi taşır. */
            <form className="ik-arac-form ik-baslik-donem" action={temelAdres} method="get">
              <input type="hidden" name="sekme" value="ucret" />
              <Secici name="donem" etiket="Dönem" deger={donem} otomatikGonder secenekler={donemSecenekleri.map((s) => ({ deger: s, etiket: ayEtiketi(`${s}-01`) }))} />
            </form>
          ) : null}
          {primBaglantisi ? (
            <Link className="panel-secondary ik-simgeli-dugme" href={primAdresi({ donem, personel: employee.id })}><span>Prim Hesaplama&apos;yı aç</span><HrIcon name="external" size={15} /></Link>
          ) : canManageTeam ? (
            <PanelDrawer triggerLabel="Düzenle" triggerClassName="panel-secondary" yerlesim="sag" kicker={`PERSONEL · ${employee.full_name}`} title="Personeli düzenle" description="Kimlik, görev ve iletişim. Panel erişimi ve prim oranları kendi sekmelerinde.">{duzenleFormu}</PanelDrawer>
          ) : null}
          {/* Yanlış açılan kaydı silme: yalnızca panel hesabı olmayan personelde; bağlı kaydı olanı işlem reddediyor (actions.ts). */}
          {personelYonetir && !employee.user_id && !primBaglantisi ? (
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
