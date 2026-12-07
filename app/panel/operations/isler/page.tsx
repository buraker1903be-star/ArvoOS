// Liste bağlantıları tembel önyüklemeli: sayfa açılınca 60+ istek gitmesin (tembel-baglanti.tsx).
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { Fragment, type CSSProperties } from "react";
import { statusTone } from "@/lib/status-tone";
import { formatSubject } from "@/lib/table-format";
import { formatPersonName } from "@/lib/format-name";
import { fetchLastContacts } from "../../crm/last-contact";
import { CustomerCell, LastContactCell, MobilSatir, RepresentativeCell } from "../../crm/table-cells";
import { AnHucresi, EkHucre } from "../../crm/tablo/ek-hucreler";
import { TabloBasligi } from "../../crm/tablo/tablo-basligi";
import { TabloSutunlari } from "../../crm/tablo/tablo-sutunlari";
import { tabloTercihiOku } from "../../crm/tablo/tablo-tercih-sunucu";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz, sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { ListeSuzgeci } from "../../crm/liste-suzgeci";
import { KayitMenusu } from "../../crm/kayit-menusu/kayit-menusu";
import type { SatirMenusu } from "../../crm/kayit-menusu/tipler";
import { isEylemleri } from "@/lib/crm-kayit-eylemleri";
import { isAsamalari, type OperasyonAdimi } from "@/lib/operasyon-panosu";
import { AnaSayiKartlari, type AnaSayiKarti } from "../../os/ana-sayi-kartlari";
import { DugmeBaglanti, DugmePasif } from "../../components/ui";
import { aramaDeseni } from "@/lib/liste-arama";
import { aralikDisiMi, sayfaAraligi, sayfaNumarasi, sayfasizAdres, sonSayfaNo } from "@/lib/liste-sayfalama";
import { redirect } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { PanelDrawer } from "../../components/panel-drawer";
import { archiveWorkflow } from "../actions";
import { WorkflowCreateForm } from "../workflow-create-form";
import { OpsIcon, activeStatuses, addDaysKey, adimIlerlemesi, dueBadge, priorityNames, priorityTones, shortDate, surenStatuses, todayIstanbul, workflowStatusNames } from "../ops-shared";
import { BEKLEYEN_TARAF_TONLARI, beklemeOzeti, bekleyenTarafMi } from "@/lib/bekleyen-taraf";
import { IsIslemleri } from "./is-islemleri";
import "../../crm/crm.css";
import "../../crm/crm-liste.css";
import "../operations.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "./isler.css";
import { SatirTiklama } from "@/app/panel/crm/satir-tiklama";
import { modulGerek } from "@/lib/modul-kapisi";
import { buHaftaAraligi } from "@/lib/operasyon-termin";
import { DurumEtiketi } from "../../components/ui/durum-etiketi";

/*
  İŞLER LİSTESİ (03.12.2026, onaylı AkademikMerkez İşler mockup'ı).

  Başlık ve Yeni iş · dört eşit özet kartı (Aktif işler, Bu hafta teslim,
  Geciken işler, Onay bekleyen) · tek liste kartı: Aktif / Tamamlanan /
  Tümü sekmeleri, iş-müşteri araması ve sorumlu süzgeci (CRM listeleriyle
  ortak süzgeç satırı, liste-suzgeci.tsx), ORTAK TABLO (sütun başlığı
  menüsü, sıralama, genişlik, taşıma — crm/tablo/*; tercih çalışan +
  kurum + tablo başına, panel_tablo_tercihleri "operasyon_isler"), satır
  sonunda dişli ve satıra sağ tık (aynı menü, crm/kayit-menusu), altta
  sayfalama.

  KART = SÜZGEÇ = LİSTE TOPLAMI. Kartların sayısı listeyle AYNI süzgeç
  işlevinden (operasyon_is_suz; arama ve sorumlu süzgeci dahil, RLS:
  kullanıcının görebildiği işler) ve kartın açtığı süzgeç listede o
  kümeyi verir:
    Aktif işler     → durum planlandı / devam / beklemede (Aktif sekmesi)
    Bu hafta teslim → bugünden pazara, tamamlanmamış (?termin=bu-hafta)
    Geciken işler   → termini geçmiş, tamamlanmamış (?termin=geciken)
    Onay bekleyen   → aktif ve en az bir görevi "kontrolde" (review) (?onay=bekleyen)
  Termin süzgeçleri tamamlananı zaten dışarıda bırakıyor; kart süzgeci
  seçiliyken sekme Aktif'te kalınca liste toplamı kartın sayısıdır.

  Eskiden (2026-10) durum şeridi, ayrı süzgeç bağlantıları ve sağda
  istatistik kartı vardı; tablo sabit sütunluydu. Eski adresler çalışıyor:
  ?durum=planned|in_progress|blocked|completed|devam, ?termin=yaklasan,
  ?mesaj=yeni, ?sira=termin (= Teslim'e göre artan).
*/

const legacyStatuses = ["planned", "in_progress", "blocked", "completed", "devam"] as const;
const sekmeler = ["", "tamamlanan", "tumu"] as const;
const dueFilters = ["yaklasan", "geciken", "bu-hafta"] as const;
const KART_ADLARI: Record<string, string> = { "bu-hafta": "Bu hafta teslim", geciken: "Geciken işler", yaklasan: "7 gün içinde", onay: "Onay bekleyen" };
/* Eşleşmesi imkânsız kimlik: "onay bekleyen" kümesi boşken .in("id", []) yerine. */
const HICBIRI = "00000000-0000-0000-0000-000000000000";

type Employee = { id: string; full_name: string; job_title: string | null; user_id: string | null };
/* Görünümün satırı: iş + adım sayıları + okunmamış mesaj + sözleşme ve
   müşteri bilgisi, hepsi düz. Adımların kendisi listede gerekmiyordu;
   yalnızca "kaçı tamam" gösteriliyor. */
type IsSatiri = {
  id: string; title: string; customer_name: string | null; description: string | null;
  status: string; priority: string; start_date: string | null; due_date: string | null;
  delivered_at: string | null; created_at: string; contract_id: string | null;
  assigned_employee_id: string | null; waiting_party: string; waiting_since: string | null;
  adim_toplam: number; adim_tamam: number; okunmamis_mesaj: number;
  opportunity_id: string | null; invoice_id: string | null;
  contact_phone: string | null; contact_email: string | null;
};

export default async function OperationsJobsPage({ searchParams }: { searchParams: Promise<{ arama?: string; durum?: string; termin?: string; onay?: string; mesaj?: string; sorumlu?: string; sayfa?: string; sira?: string; sirala?: string; yon?: string }> }) {
  const parametreler = await searchParams;
  const { arama, durum, termin, onay, mesaj, sorumlu, sayfa } = parametreler;
  const sekme = (sekmeler as readonly string[]).includes(durum ?? "") ? (durum ?? "") : "";
  const eskiDurum = (legacyStatuses as readonly string[]).includes(durum ?? "") ? durum! : "";
  const selectedDue = (dueFilters as readonly string[]).includes(termin ?? "") ? termin! : "";
  const onayBekleyen = onay === "bekleyen";
  const onlyUnread = mesaj === "yeni";
  const selectedOwner = (sorumlu ?? "").trim().slice(0, 80);
  const context = await getPanelContext();
  const { supabase, membership, modules, userId, izin } = context;
  modulGerek(modules, "operations");

  /* Sütunlar ve sıralama: ortak tablo (lib/tablo-tercihleri, "operasyon_isler").
     Eski ?sira=termin (ana ekranın Yaklaşan teslimler bağlantısı) = Teslim artan. */
  const sutunKatalogu = kullaniciKatalogu("operasyon_isler", null, izin);
  const siralama = siralamaCoz(sutunKatalogu, parametreler.sirala ?? (parametreler.sira === "termin" ? "teslim" : undefined), parametreler.sirala ? parametreler.yon : "artan");

  const sayfaNo = sayfaNumarasi(sayfa);
  const bugun = todayIstanbul();
  const haftaSonu = addDaysKey(bugun, 7);
  const buHafta = buHaftaAraligi(bugun);
  const desen = aramaDeseni(arama ?? "");

  /*
    SÜZGEÇ TEK TANIMDA: iptal/arşiv hariç, arama ve sorumlu süzgeci
    veritabanında (operasyon_is_suz). Liste, sekme sayıları ve kartlar
    aynı işlevin üstünden (AGENTS.md: şerit listeyle aynı süzgeçten).
  */
  const suzgecParametreleri = { p_org: membership.organization_id, p_desen: desen, p_sorumlu: selectedOwner || null };
  const suzulmus = () => supabase.rpc("operasyon_is_suz", suzgecParametreleri, { count: "exact" }).select("*");
  const sayim = () => supabase.rpc("operasyon_is_suz", suzgecParametreleri, { count: "exact", head: true });
  type Sorgu = ReturnType<typeof suzulmus> | ReturnType<typeof sayim>;
  const terminSuz = <Q extends Sorgu>(q: Q, t: string): Q => {
    const s = q.neq("status", "completed").not("due_date", "is", null);
    return (t === "geciken" ? s.lt("due_date", bugun)
      : t === "bu-hafta" ? s.gte("due_date", buHafta.bas).lte("due_date", buHafta.son)
      : s.lte("due_date", haftaSonu)) as Q;
  };

  /* Onay bekleyen: en az bir görevi "kontrolde" (review) olan işler; RLS kullanıcının görebildiği adımları veriyor. */
  const { data: kontroldeAdimlar, error: kontrolHatasi } = await supabase.from("operation_steps").select("workflow_id")
    .eq("organization_id", membership.organization_id).eq("status", "review");
  if (kontrolHatasi) throw new Error("Onay bekleyen görevler okunamadı: " + kontrolHatasi.message);
  const onayIsleri = [...new Set(((kontroldeAdimlar ?? []) as { workflow_id: string }[]).map((a) => a.workflow_id))];
  const onayIdleri = onayIsleri.length ? onayIsleri : [HICBIRI];

  const digerSuzgecler = <Q extends Sorgu>(q: Q): Q => {
    let s = q;
    if (eskiDurum === "devam") s = s.in("status", [...surenStatuses]) as Q;
    else if (eskiDurum) s = s.eq("status", eskiDurum) as Q;
    else if (sekme === "") s = s.in("status", [...activeStatuses]) as Q;
    else if (sekme === "tamamlanan") s = s.eq("status", "completed") as Q;
    if (selectedDue) s = terminSuz(s, selectedDue);
    if (onayBekleyen) s = s.in("id", onayIdleri) as Q;
    if (onlyUnread) s = s.gt("okunmamis_mesaj", 0) as Q;
    return s;
  };

  const sutunTercihiSozu = tabloTercihiOku({ supabase, membership, userId }, "operasyon_isler", sutunKatalogu);
  const [
    { data, error, count: suzgecSayisi },
    { data: employeeData, error: employeeError },
    { data: seritVerisi, error: seritHatasi },
    { count: haftaSayisi, error: haftaHatasi },
    { count: onaySayisi, error: onaySayimHatasi },
    { count: archivedCount, error: arsivHatasi },
    sutunTercihi,
  ] = await Promise.all([
    /* Sıralama sunucuda, sayfalamadan önce: başlıktan seçilen sütun; yoksa yeni müşteri mesajı olan işler üstte, sonra en yeni.
       Son anahtar kimlik: aynı anda açılan işlerde (aynı created_at) sıra sorgudan sorguya değişiyor, satır menüsünden yapılan
       bir işlemden sonra liste yenilenince satırlar yer değiştiriyor ve sayfa sınırında bir iş iki sayfada birden görünüp
       bir başkası hiç görünmeyebiliyordu (03.12.2026, önizleme tohumu ölçümü). */
    (siralama
      ? digerSuzgecler(suzulmus()).order(siralama.kolon, { ascending: siralama.artan, nullsFirst: false }).order("created_at", { ascending: false })
      : digerSuzgecler(suzulmus()).order("okunmamis_mesaj", { ascending: false }).order("created_at", { ascending: false }))
      .order("id", { ascending: true })
      .range(sayfaAraligi(sayfaNo)[0], sayfaAraligi(sayfaNo)[1]),
    supabase.from("hr_employees").select("id,full_name,job_title,user_id")
      .eq("organization_id", membership.organization_id).eq("employment_status", "active").order("full_name"),
    supabase.rpc("operasyon_is_serit", { ...suzgecParametreleri, p_bugun: bugun }),
    terminSuz(sayim(), "bu-hafta"),
    sayim().in("status", [...activeStatuses]).in("id", onayIdleri),
    supabase.from("operation_workflows").select("id", { count: "exact", head: true }).eq("organization_id", membership.organization_id).eq("status", "archived"),
    sutunTercihiSozu,
  ]);
  /* Aralık dışı sayfa çökme değil: süzgeçler korunur, ilk sayfaya döner. */
  if (aralikDisiMi(error)) redirect(sayfasizAdres("/panel/operations/isler", parametreler));
  if (error) throw new Error("İş akışları okunamadı: " + error.message);
  if (employeeError) throw new Error("Personeller okunamadı: " + employeeError.message);
  if (seritHatasi) throw new Error("İş sayıları okunamadı: " + seritHatasi.message);
  if (haftaHatasi) throw new Error("Bu hafta teslim sayısı okunamadı: " + haftaHatasi.message);
  if (onaySayimHatasi) throw new Error("Onay bekleyen iş sayısı okunamadı: " + onaySayimHatasi.message);
  if (arsivHatasi) throw new Error("Arşiv sayısı okunamadı: " + arsivHatasi.message);
  const serit = (seritVerisi ?? {}) as { tum?: number; geciken?: number; durumlar?: Record<string, number> };
  const durumSayisi = (d: string) => Number(serit.durumlar?.[d] ?? 0);
  const tumSayi = Number(serit.tum ?? 0);
  const aktifSayi = activeStatuses.reduce((t, d) => t + durumSayisi(d), 0);
  const tamamlananSayi = durumSayisi("completed");

  const workflows = (data ?? []) as unknown as IsSatiri[];
  const sonSayfa = sonSayfaNo(suzgecSayisi, workflows.length, sayfaNo);
  const employees = (employeeData ?? []) as Employee[];
  const employeeMap = new Map(employees.map((employee) => [employee.id, employee.full_name]));
  const gorunen = gorunurSutunlar(sutunKatalogu, sutunTercihi);

  /*
    SAYFADAKİ İŞLERE BAĞLI OKUMALAR AYNI TURDA: faturalar (arşive hazır mı),
    ek sorumlular, son temaslar ve görevler (Aşama sütunu, aşama
    seçenekleri). Hepsi yalnızca BU SAYFADAKİ işlere bakıyor.
  */
  const invoiceIds = [...new Set(workflows.filter((w) => w.status === "completed" && w.invoice_id).map((w) => w.invoice_id!))];
  const sayfaIsIdleri = workflows.map((w) => w.id);
  const [{ data: invoices, error: faturaHatasi }, { data: ekSorumluData, error: ekSorumluError }, lastContacts, { data: adimVerisi, error: adimHatasi }] = await Promise.all([
    invoiceIds.length
      ? supabase.from("billing_invoices").select("id,status").in("id", invoiceIds)
      : Promise.resolve({ data: [] as { id: string; status: string }[], error: null }),
    sayfaIsIdleri.length
      ? supabase.from("operation_workflow_assignees").select("workflow_id,employee_id").in("workflow_id", sayfaIsIdleri)
      : Promise.resolve({ data: [] as { workflow_id: string; employee_id: string }[], error: null }),
    fetchLastContacts(
      supabase,
      membership.organization_id,
      [...new Set(workflows.map((workflow) => workflow.opportunity_id).filter((v): v is string => Boolean(v)))],
    ),
    sayfaIsIdleri.length
      ? supabase.from("operation_steps").select("id,workflow_id,title,phase_title,sort_order,due_date,is_completed,assigned_employee_id,status").in("workflow_id", sayfaIsIdleri)
      : Promise.resolve({ data: [] as (OperasyonAdimi & { workflow_id: string })[], error: null }),
  ]);
  /* Okunamazsa ödenmiş fatura "ödenmemiş" sayılır ve tamamlanan iş
     "arşive hazır" görünmez: operasyoncu arşivleyemediği işi bekler. */
  if (faturaHatasi) throw new Error("Fatura durumları okunamadı: " + faturaHatasi.message);
  if (ekSorumluError) throw new Error("Ek sorumlular okunamadı: " + ekSorumluError.message);
  if (adimHatasi) throw new Error("İş görevleri okunamadı: " + adimHatasi.message);
  const paidInvoiceIds = new Set<string>();
  for (const invoice of invoices ?? []) if (invoice.status === "paid") paidInvoiceIds.add(invoice.id);
  const readyForArchive = (workflow: IsSatiri) => {
    if (workflow.status !== "completed") return false;
    if (!workflow.contract_id) return true;
    if (!workflow.invoice_id) return workflow.opportunity_id !== null;
    return paidInvoiceIds.has(workflow.invoice_id);
  };
  const adimlar = new Map<string, OperasyonAdimi[]>();
  for (const adim of (adimVerisi ?? []) as (OperasyonAdimi & { workflow_id: string })[]) {
    adimlar.set(adim.workflow_id, [...(adimlar.get(adim.workflow_id) ?? []), adim]);
  }

  /* Ek sorumlular "Sorumlu" sütununda asıl sorumlunun yanında ve listeden yapılan işlemlerin yetkisinde (actions.ts isManagerOrAssignee). */
  const ekSorumlular = new Map<string, string[]>();
  for (const satir of (ekSorumluData ?? []) as { workflow_id: string; employee_id: string }[]) {
    ekSorumlular.set(satir.workflow_id, [...(ekSorumlular.get(satir.workflow_id) ?? []), satir.employee_id]);
  }
  /* "Asıl · Ek1, Ek2" — asıl yoksa yalnızca ekler. */
  const sorumluYazisi = (workflow: IsSatiri) => {
    const asil = workflow.assigned_employee_id ? employeeMap.get(workflow.assigned_employee_id) ?? "Pasif personel" : null;
    const ekler = (ekSorumlular.get(workflow.id) ?? []).map((id) => employeeMap.get(id) ?? "Pasif personel");
    if (!asil && !ekler.length) return null;
    return [asil, ekler.length ? ekler.join(", ") : null].filter(Boolean).join(" · ");
  };

  const canManage = izin("operations.is.yonet");
  /* Müşteri adı müşteri sayfasına yalnızca CRM modülü ve müşteri sorgulama ya da iş yönetme yetkisi olana bağlanır. */
  const musteriBaglantisi = modules.some((module) => module.code === "crm") && (izin("crm.musteri.sorgula") || canManage);
  const myEmployeeId = employees.find((employee) => employee.user_id === userId)?.id ?? null;
  const canActOn = (workflow: IsSatiri) => canManage || (Boolean(myEmployeeId) && (workflow.assigned_employee_id === myEmployeeId || (ekSorumlular.get(workflow.id) ?? []).includes(myEmployeeId as string)));
  const hasFilter = Boolean(arama || eskiDurum || selectedDue || onayBekleyen || onlyUnread || selectedOwner);

  /* Satır menüleri: işlem listesi saf işlevden (lib/crm-kayit-eylemleri · isEylemleri), özet çekmecelere. */
  const menuler = new Map<string, SatirMenusu>();
  for (const w of workflows) {
    const asama = isAsamalari(adimlar.get(w.id) ?? []);
    const durumAdi = workflowStatusNames[w.status] ?? w.status;
    menuler.set(w.id, {
      kayit: {
        tur: "is", id: w.id, no: formatSubject(w.title), musteri: formatPersonName(w.customer_name) || "Kurum içi iş",
        konu: [durumAdi, asama.guncel].filter(Boolean).join(" · "), detay: `/panel/operations/${w.id}`, talepId: w.opportunity_id ?? "",
        temsilciId: w.assigned_employee_id, temsilciAdi: w.assigned_employee_id ? employeeMap.get(w.assigned_employee_id) ?? null : null,
        isId: w.id, durum: w.status, termin: w.due_date, baslangic: w.start_date, asamalar: asama.secenekler, asama: asama.guncel,
      },
      eylemler: isEylemleri({ status: w.status, yonetirVeyaSorumlu: canActOn(w), adimVar: asama.secenekler.length > 0 }, izin),
    });
  }
  const menudekiEylemler = [...new Set([...menuler.values()].flatMap((m) => m.eylemler.map((x) => x.anahtar)))];

  /* Süzgeç değişince sayfa başa dönüyor; sıralama korunur, yalnızca açıkça "" verilince kalkar. */
  type Ek = { durum?: string; termin?: string; onay?: string; mesaj?: string; sayfa?: number; sirala?: string; yon?: string };
  const adres = (ek: Ek) => {
    const q = new URLSearchParams();
    const d = ek.durum ?? (eskiDurum || sekme);
    const t = ek.termin ?? selectedDue;
    const o = ek.onay ?? (onayBekleyen ? "bekleyen" : "");
    const m = ek.mesaj ?? (onlyUnread ? "yeni" : "");
    if (arama) q.set("arama", arama);
    if (d) q.set("durum", d);
    if (t) q.set("termin", t);
    if (o) q.set("onay", o);
    if (m) q.set("mesaj", m);
    if (selectedOwner) q.set("sorumlu", selectedOwner);
    const sr = ek.sirala ?? siralama?.anahtar;
    if (sr) { q.set("sirala", sr); q.set("yon", ek.sirala ? (ek.yon ?? "artan") : siralama?.artan ? "artan" : "azalan"); }
    if (ek.sayfa && ek.sayfa > 1) q.set("sayfa", String(ek.sayfa));
    const qs = q.toString();
    return qs ? `/panel/operations/isler?${qs}` : "/panel/operations/isler";
  };

  /* Kart süzgeci seçilince sekme Aktif'e döner (kart sayısı aktif işlerden) ve diğer kart süzgeçleri kalkar; arama ve sorumlu korunur. */
  const kartAdresi = (ek: Ek) => adres({ durum: "", termin: "", onay: "", mesaj: "", ...ek });
  const kartSecili = !eskiDurum && sekme === "" && !onlyUnread;
  const kartlar: AnaSayiKarti[] = [
    { anahtar: "aktif", baslik: "Aktif işler", href: kartAdresi({}), sonuc: { sayi: aktifSayi, hata: null }, secili: kartSecili && !selectedDue && !onayBekleyen },
    { anahtar: "hafta", baslik: "Bu hafta teslim", href: kartAdresi({ termin: "bu-hafta" }), sonuc: { sayi: Number(haftaSayisi ?? 0), hata: null }, secili: kartSecili && selectedDue === "bu-hafta" && !onayBekleyen },
    { anahtar: "geciken", baslik: "Geciken işler", href: kartAdresi({ termin: "geciken" }), sonuc: { sayi: Number(serit.geciken ?? 0), hata: null }, secili: kartSecili && selectedDue === "geciken" && !onayBekleyen },
    { anahtar: "onay", baslik: "Onay bekleyen", href: kartAdresi({ onay: "bekleyen" }), sonuc: { sayi: Number(onaySayisi ?? 0), hata: null }, secili: kartSecili && !selectedDue && onayBekleyen },
  ];
  const suzgecEtiketi = onayBekleyen ? KART_ADLARI.onay : selectedDue ? KART_ADLARI[selectedDue] : eskiDurum === "devam" ? "Devam + bekleyen" : eskiDurum ? workflowStatusNames[eskiDurum] : onlyUnread ? "Yeni müşteri mesajı" : null;

  return <main className="talep cari ekip talepler teklifler liste-sayfa is-listesi">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker">OPERASYON</small>
        <h1>İşler</h1>
      </div>
      <div className="talep-bas-eylem">
        <DugmeBaglanti tur="ikincil" href="/panel/operations/arsiv">Arşiv ({Number(archivedCount ?? 0)})</DugmeBaglanti>
        {/* Yeni iş (07.12.2026): Talep Girişi ile aynı ortak çekmece — masaüstünde
            sağdan, telefonda tam ekran; başlıkta yalnızca "Yeni iş" (kompakt başlık).
            Çekmece adresi değiştirmiyor: süzgeçler ve sayfa yerinde kalıyor; kapanınca
            liste kaydırması geri yazılıyor ve odak bu düğmeye dönüyor (panel-drawer.tsx).
            Eskiden ortada açılan pencereydi, arkadaki liste 10 px bulanıklaşıyordu. */}
        {canManage ? <PanelDrawer triggerLabel="Yeni iş" triggerClassName={dugmeSinifi({})} title="Yeni iş" yerlesim="sag"><WorkflowCreateForm /></PanelDrawer> : null}
      </div>
    </header>

    <AnaSayiKartlari kartlar={kartlar} etiket="İş özeti" />

    <div className="talep-izgara ekip-izgara liste-tek">
      <section className="panel-card talep-bilgi" aria-label="İş listesi">
        <ListeSuzgeci
          eylem="/panel/operations/isler"
          sekmeler={[
            { etiket: "Aktif", sayi: aktifSayi, href: adres({ durum: "" }), aktif: !eskiDurum && sekme === "" },
            { etiket: "Tamamlanan", sayi: tamamlananSayi, href: adres({ durum: "tamamlanan", termin: "", onay: "" }), aktif: !eskiDurum && sekme === "tamamlanan" },
            { etiket: "Tümü", sayi: tumSayi, href: adres({ durum: "tumu" }), aktif: !eskiDurum && sekme === "tumu" },
          ]}
          durumEtiketi={suzgecEtiketi}
          gizli={[
            ...((eskiDurum || sekme) ? [["durum", eskiDurum || sekme] as [string, string]] : []),
            ...(selectedDue ? [["termin", selectedDue] as [string, string]] : []),
            ...(onayBekleyen ? [["onay", "bekleyen"] as [string, string]] : []),
            ...(onlyUnread ? [["mesaj", "yeni"] as [string, string]] : []),
            ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
          ]}
          temsilci={{
            ad: "sorumlu", etiket: "Sorumlu", deger: selectedOwner,
            secenekler: [{ deger: "", etiket: "Sorumlu: Tümü" }, { deger: "atanmamis", etiket: "Atanmamış" }, ...employees.map((e) => ({ deger: e.id, etiket: formatPersonName(e.full_name) }))],
          }}
          arama={{ ad: "arama", deger: arama ?? "", ipucu: "İş veya müşteri ara", etiket: "İş veya müşteri ara" }}
        />

        {workflows.length ? (
          <div className="talep-tablo">
            <table className="crm-data-table" data-tablo="operasyon_isler" data-cols="operations">
              <TabloBasligi sutunlar={gorunen} siralama={siralama} siralamaAdresi={(anahtar) => adres(sonrakiSiralama(siralama, anahtar))} />
              <tbody>{workflows.map((workflow) => {
                const { done, percentage } = adimIlerlemesi(Number(workflow.adim_tamam), Number(workflow.adim_toplam));
                const adimSayisi = Number(workflow.adim_toplam);
                const opportunityId = workflow.opportunity_id;
                /* Termin metni ops-shared/dueBadge'den: pano, genel bakış ve iş detayı da aynı fonksiyonu kullanıyor. */
                const terminRozeti = dueBadge(workflow.due_date, bugun, workflow.status);
                const unreadMessages = Number(workflow.okunmamis_mesaj);
                const canAct = canActOn(workflow);
                const asama = menuler.get(workflow.id)!.kayit.asama ?? null;
                const asamaVar = (menuler.get(workflow.id)!.kayit.asamalar ?? []).length > 0;
                const hucreler: Record<string, React.ReactNode> = {
                  /* Satıra tıklama bu bağlantıyı açar (satir-tiklama.tsx). */
                  is: <td data-label="İş"><Link className="crm-row-link" href={`/panel/operations/${workflow.id}`} aria-label={`${workflow.title} işini aç`}><span className="crm-table-title" title={workflow.title}>{formatSubject(workflow.title)}</span>{unreadMessages ? <span className="crm-alert-chip">{unreadMessages} yeni müşteri mesajı</span> : null}</Link></td>,
                  musteri: <CustomerCell name={workflow.customer_name || "Kurum içi iş"} phone={workflow.contact_phone} email={workflow.contact_email} href={musteriBaglantisi && opportunityId ? `/panel/crm/musteri/${opportunityId}` : null} />,
                  asama: <td data-label="Aşama">{asama ? <span className="is-asama">{asama}</span> : <span className="is-asama" data-bos="">{asamaVar ? "Tamamlandı" : "Görev yok"}</span>}</td>,
                  sorumlu: <RepresentativeCell label="Sorumlu" name={sorumluYazisi(workflow)} />,
                  teslim: <td data-label="Teslim" className={`crm-col-date${terminRozeti.late ? " is-late" : ""}`}>{workflow.due_date ? shortDate(workflow.due_date) : canAct ? <Link className="crm-inline-action" href={`/panel/operations/${workflow.id}#termin`}>+ Termin ekle</Link> : "—"}{workflow.due_date ? <small>{terminRozeti.label}</small> : null}</td>,
                  durum: (
                    <td data-label="Durum" className="ops-status-cell">
                      <DurumEtiketi ton={statusTone(workflow.status)}>{workflowStatusNames[workflow.status] ?? workflow.status}</DurumEtiketi>
                      {/* Top bizde değilse listede görünmeli: gecikmiş gibi duran iş müşteriden yanıt bekliyor olabilir. */}
                      {bekleyenTarafMi(workflow.waiting_party) && workflow.waiting_party !== "us" ? (
                        <DurumEtiketi ton={BEKLEYEN_TARAF_TONLARI[workflow.waiting_party]}>{beklemeOzeti(workflow.waiting_party, workflow.waiting_since, bugun)}</DurumEtiketi>
                      ) : null}
                      {workflow.status === "completed" && canAct ? (
                        <form action={archiveWorkflow} className="ops-archive-form">
                          <input type="hidden" name="workflow_id" value={workflow.id} />
                          <button type="submit" className="ops-archive-btn" title={readyForArchive(workflow) ? "Ödemesi kapandı, arşive gönderilebilir" : "İşi arşive gönder"}><OpsIcon name="archive" size={14} />Arşivle</button>
                        </form>
                      ) : null}
                      {workflow.status === "completed" && readyForArchive(workflow) ? <small className="ops-ready-hint">Ödeme kapandı</small> : null}
                    </td>
                  ),
                  oncelik: <td data-label="Öncelik"><DurumEtiketi ton={priorityTones[workflow.priority] ?? "neutral"}>{priorityNames[workflow.priority] ?? workflow.priority}</DurumEtiketi></td>,
                  ilerleme: <td data-label="İlerleme" className="crm-col-progress"><span className="ops-progress-mini" aria-hidden="true"><i style={{ "--p": `${percentage}%` } as CSSProperties} /></span><b>%{percentage}</b></td>,
                  sonTemas: <LastContactCell contact={opportunityId ? lastContacts.get(opportunityId) : null} />,
                  kayit: <AnHucresi etiket="Oluşturulma" an={workflow.created_at} />,
                };
                return <tr key={workflow.id} className={unreadMessages ? "has-alert" : undefined}>
                  {gorunen.map((sutun) => <Fragment key={sutun.anahtar}>{hucreler[sutun.anahtar] ?? <EkHucre etiket={sutun.ad} bos>—</EkHucre>}</Fragment>)}
                  <td className="crm-table-actions"><KayitMenusu {...menuler.get(workflow.id)!} /></td>
                  {/* Telefondaki tek görünüm (table-cells.tsx → MobilSatir). */}
                  <MobilSatir
                    href={`/panel/operations/${workflow.id}`}
                    baslik={formatSubject(workflow.title)}
                    /* "Devam ediyor" işlerin çoğunda aynı: telefonda yalnızca farklı durum yazılır. */
                    durum={workflow.status === "in_progress" ? null : { etiket: workflowStatusNames[workflow.status] ?? workflow.status, ton: statusTone(workflow.status) }}
                    alt={[formatPersonName(workflow.customer_name) || "Kurum içi iş", formatPersonName(sorumluYazisi(workflow)) || "Atanmamış"]}
                    isaretler={[
                      unreadMessages ? { metin: `${unreadMessages} yeni mesaj`, ton: "tehlike" } : null,
                      workflow.due_date
                        ? { metin: terminRozeti.label, ton: terminRozeti.tone === "danger" ? "tehlike" : terminRozeti.tone === "warning" ? "uyari" : terminRozeti.tone === "success" ? "basari" : "bilgi" }
                        : { metin: "Termin yok", ton: "sessiz" },
                      asama ? { metin: asama, ton: "sessiz" } : { metin: adimSayisi ? `${done}/${adimSayisi} adım` : "Görev yok", ton: "sessiz" },
                      bekleyenTarafMi(workflow.waiting_party) && workflow.waiting_party !== "us" ? { metin: beklemeOzeti(workflow.waiting_party, workflow.waiting_since, bugun), ton: "uyari" } : null,
                      workflow.status === "completed" && readyForArchive(workflow) ? { metin: "Ödeme kapandı", ton: "basari" } : null,
                    ]}
                  />
                </tr>;
              })}</tbody>
            </table>
            <SatirTiklama />
            <TabloSutunlari tablo="operasyon_isler" katalog={sutunKatalogu} baslangic={sutunTercihi} />
            <IsIslemleri eylemler={menudekiEylemler} personeller={employees} />
            {/* Sayfalayıcı: teklif, sözleşme ve talep listeleriyle aynı kalıp; adres taşınıyor, geri tuşu çalışıyor. */}
            {sonSayfa > 1 ? (
              <nav className="liste-sayfalar" aria-label="Sayfalar">
                {sayfaNo > 1
                  ? <DugmeBaglanti tur="ikincil" href={adres({ sayfa: sayfaNo - 1 })}>← Önceki</DugmeBaglanti>
                  : <DugmePasif>← Önceki</DugmePasif>}
                <small>{sayfaNo} / {sonSayfa}{typeof suzgecSayisi === "number" ? ` · ${suzgecSayisi} iş` : ""}</small>
                {sayfaNo < sonSayfa
                  ? <DugmeBaglanti tur="ikincil" href={adres({ sayfa: sayfaNo + 1 })}>Sonraki →</DugmeBaglanti>
                  : <DugmePasif>Sonraki →</DugmePasif>}
              </nav>
            ) : null}
          </div>
        ) : (
          /* Üç ayrı hâl: süzgeçte eşleşme yok · kurumda hiç iş yok · aktif iş yok (tamamlananlar ve arşiv ayrı). */
          <div className="crm-empty-state talep-bos-kutu">
            <h2>{hasFilter ? "Eşleşen iş yok" : tumSayi + Number(archivedCount ?? 0) === 0 ? "Henüz iş yok" : sekme === "tamamlanan" ? "Tamamlanan iş yok" : "Aktif iş yok"}</h2>
            <p>
              {hasFilter
                ? "Aramayı veya süzgeci değiştirip yeniden deneyin."
                : tumSayi + Number(archivedCount ?? 0) === 0
                  ? "İş, imzalanan bir sözleşmeden kendiliğinden açılır; sözleşmesiz bir iş için yukarıdaki “Yeni iş”i kullanın. Açılan işin adımlarını, terminini ve sorumlusunu buradan izlersiniz."
                  : "Tamamlanıp arşivlenen işler Arşiv'de."}
            </p>
            <div className="crm-empty-actions">
              {hasFilter ? <DugmeBaglanti tur="ikincil" href="/panel/operations/isler">Süzgeci temizle</DugmeBaglanti> : null}
            </div>
          </div>
        )}
      </section>
    </div>
  </main>;
}
