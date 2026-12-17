// Liste bağlantıları tembel önyüklemeli: sayfa açılınca 60+ istek gitmesin (tembel-baglanti.tsx).
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { statusTone } from "@/lib/status-tone";
import { formatSubject } from "@/lib/table-format";
import { formatPersonName } from "@/lib/format-name";
import { fetchLastContacts } from "../../crm/last-contact";
import { CustomerCell, LastContactCell, MobilSatir, RepresentativeCell } from "../../crm/table-cells";
import { AnHucresi, EkHucre } from "../../crm/tablo/ek-hucreler";
import { tabloTercihiOku } from "../../crm/tablo/tablo-tercih-sunucu";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz } from "@/lib/tablo-tercihleri";
import { KayitMenusu } from "../../crm/kayit-menusu/kayit-menusu";
import type { SatirMenusu } from "../../crm/kayit-menusu/tipler";
import { isEylemleri } from "@/lib/crm-kayit-eylemleri";
import { isAsamalari, type AsamaAdimi } from "@/lib/operasyon-panosu";
import { aramaDeseni } from "@/lib/liste-arama";
import { aralikDisiMi } from "@/lib/liste-sayfalama";
import { GRUP_BOYU, devamVarMi, grupAraligi } from "@/lib/sonsuz-liste";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { buHaftaAraligi } from "@/lib/operasyon-termin";
import { archiveWorkflow } from "../actions";
import { OpsIcon, activeStatuses, addDaysKey, adimIlerlemesi, dueBadge, priorityNames, priorityTones, shortDate, surenStatuses, todayIstanbul, workflowStatusNames } from "../ops-shared";
import { BEKLEYEN_TARAF_TONLARI, beklemeOzeti, bekleyenTarafMi } from "@/lib/bekleyen-taraf";
import { DurumEtiketi } from "../../components/ui/durum-etiketi";
import { IsSatirUyarilari } from "./is-satir-uyarilari";
import { isErisimKipleri } from "@/lib/is-takibi";

/*
  İŞLER LİSTESİNİN SUNUCU PARÇASI (08.12.2026, kaydırdıkça yükleme).

  Eskiden süzgeç, sorgu ve satır çizimi sayfanın (page.tsx) içindeydi ve
  liste sayfa numarasıyla geziliyordu. Kaydırdıkça yüklemede sonraki
  gruplar bir sunucu işlemiyle (liste-actions.tsx) geliyor; ilk grup ile
  sonrakiler AYNI süzgeçten, AYNI sıralamadan ve AYNI satır çiziminden
  geçmeli — iki kopya, ilk elli satırla elli birinci satırın farklı
  görünmesi ya da farklı süzülmesi demek. Hepsi bu dosyada:
    isListesiBaglami  → oturum, süzgeç, sıralama, sütunlar, personel
    isSatirlariGetir  → bir grup: sorgu + o gruba bağlı yan okumalar +
                        çizilmiş <tr>'ler
  Yetki: bağlam getPanelContext + modulGerek ile kuruluyor; satırları
  RLS süzüyor (kullanıcının görebildiği işler). Sunucu işlemi de
  bağlamı kendisi kuruyor, istemciden gelen tek şey süzgeç değerleri ve
  başlangıç sırası.
*/

export type IsListeParametreleri = {
  arama?: string; durum?: string; termin?: string; onay?: string; mesaj?: string;
  sorumlu?: string; kaynak?: string; sira?: string; sirala?: string; yon?: string;
};

/** Süzgeç, arama ve sıralamayı taşıyan değişkenler: listenin baştan yüklenmesini bunlar belirler (çekmece değişkenleri değil). */
export const LISTE_DEGISKENLERI = ["arama", "durum", "termin", "onay", "mesaj", "sorumlu", "kaynak", "sira", "sirala", "yon"] as const;

export function listeParametreleri(ham: Record<string, string | string[] | undefined>): IsListeParametreleri {
  const sonuc: Record<string, string> = {};
  for (const ad of LISTE_DEGISKENLERI) {
    const deger = ham[ad];
    const tek = Array.isArray(deger) ? deger[0] : deger;
    if (typeof tek === "string" && tek) sonuc[ad] = tek.slice(0, 200);
  }
  return sonuc;
}

const legacyStatuses = ["planned", "in_progress", "blocked", "completed", "devam"] as const;
const sekmeler = ["", "tamamlanan", "tumu"] as const;
/*
  "7-gun" (08.12.2026, Operasyon Genel Bakış → Termin takibi → Yaklaşan →
  Tümünü gör): bugünden 7 gün sonrasına, gecikmişler HARİÇ — sekmenin
  kendi aralığı. Eski "yaklasan" (gecikmişler dahil, ≤ 7 gün) ana ekranın
  ve kayıtlı bağlantıların davranışı olduğu için değişmedi.
*/
const dueFilters = ["yaklasan", "geciken", "bu-hafta", "7-gun"] as const;
/*
  Devir süzgecinin tavanı. Devir kaydı 08.12.2026'da başladı; bu sayıya
  ulaşılırsa süzgeç sessizce eksilmesin diye okuma hata verir (AGENTS.md
  "Engelin sorgusu hata yutmaz" ile aynı gerekçe).
*/
const DEVIR_TAVANI = 1000;
/* Eşleşmesi imkânsız kimlik: "onay bekleyen" kümesi boşken .in("id", []) yerine. */
const HICBIRI = "00000000-0000-0000-0000-000000000000";

export type Employee = { id: string; full_name: string; job_title: string | null; user_id: string | null };
/* Görünümün satırı: iş + adım sayıları + okunmamış mesaj + sözleşme ve
   müşteri bilgisi, hepsi düz. */
type IsSatiri = {
  id: string; title: string; customer_name: string | null; description: string | null;
  status: string; priority: string; start_date: string | null; due_date: string | null;
  delivered_at: string | null; created_at: string; contract_id: string | null;
  assigned_employee_id: string | null; waiting_party: string; waiting_since: string | null;
  okunmamis_mesaj: number;
  opportunity_id: string | null; invoice_id: string | null;
  contact_phone: string | null; contact_email: string | null;
};

/** Satırın çizdiği sütunlar (IsSatiri ile aynı); görünümün sıralama anahtarları bilerek yok. */
/*
  ADIM SAYILARI LİSTE SORGUSUNDAN ÇIKTI (17.12.2026, performans turu 4).
  adim_toplam/adim_tamam görünümün yan sorgusu: süzgece uyan HER iş için
  (sayfalamadan önce) görevleri RLS'le sayıyordu — önizlemede aktif
  işlerin ilk 25'inde liste sorgusu 169 ms, bu iki sütun olmadan 76 ms
  (Deniz, RLS'li ölçüm). Satırın ilerleme yüzdesi artık grubun görev
  okumasından (operasyon_is_asamalari) sayılıyor: aynı politika, aynı
  görevler, yalnızca gösterilen işler için. Eskiden aynı görevler iki kez
  okunuyordu (yan sorgu + Aşama sütunu).
*/
const IS_SATIRI_SUTUNLARI = "id,title,customer_name,description,status,priority,start_date,due_date,delivered_at,created_at,contract_id,assigned_employee_id,waiting_party,waiting_since,okunmamis_mesaj,opportunity_id,invoice_id,contact_phone,contact_email";

/** Adres değişkenlerinden süzgeç seçimi; tanınmayan değer süzgeç değildir. */
function suzgecSecimi(parametreler: IsListeParametreleri) {
  const { durum, termin, onay, mesaj, sorumlu } = parametreler;
  return {
    sekme: (sekmeler as readonly string[]).includes(durum ?? "") ? (durum ?? "") : "",
    eskiDurum: (legacyStatuses as readonly string[]).includes(durum ?? "") ? durum! : "",
    selectedDue: (dueFilters as readonly string[]).includes(termin ?? "") ? termin! : "",
    onayBekleyen: onay === "bekleyen",
    onlyUnread: mesaj === "yeni",
    selectedOwner: (sorumlu ?? "").trim().slice(0, 80),
    /* Yalnızca Operasyona devir kaydı olan işler (operasyon_devirleri). */
    kaynakDevir: parametreler.kaynak === "devir",
  };
}
type SuzgecSecimi = ReturnType<typeof suzgecSecimi>;

export async function isListesiBaglami(parametreler: IsListeParametreleri, secenek: { devirKumesi?: boolean } = {}) {
  const { arama } = parametreler;
  const secim = suzgecSecimi(parametreler);
  const { sekme, eskiDurum, selectedDue, onayBekleyen, onlyUnread, selectedOwner } = secim;
  const context = await getPanelContext();
  const { supabase, membership, modules, userId, izin } = context;
  modulGerek(modules, "operations");

  /* Sütunlar ve sıralama: ortak tablo (lib/tablo-tercihleri, "operasyon_isler").
     Eski ?sira=termin (ana ekranın Yaklaşan teslimler bağlantısı) = Teslim artan. */
  const sutunKatalogu = kullaniciKatalogu("operasyon_isler", null, izin);
  const siralama = siralamaCoz(sutunKatalogu, parametreler.sirala ?? (parametreler.sira === "termin" ? "teslim" : undefined), parametreler.sirala ? parametreler.yon : "artan");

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
  /*
    SÜTUNLAR SAYILI (14.12.2026, performans turu). Eskiden select("*"):
    görünümün aşama sırası ve sorumlu adları yan sorguları (yalnızca
    SIRALAMA anahtarı; satır onları çizmiyor) süzgece uyan her iş için
    boşuna işliyordu. Sütun istenmeyince Postgres o yan sorguları atıyor
    (AGENTS.md, "Görünümden okurken sütunları sayın"); sıralama anahtarı
    seçilmese de ORDER BY'da kullanılabiliyor. Önizlemede 73 işte liste
    sorgusu 485 → 192 ms.
  */
  const suzulmus = (sayimli: boolean) => supabase.rpc("operasyon_is_suz", suzgecParametreleri, sayimli ? { count: "exact" } : undefined).select(IS_SATIRI_SUTUNLARI);
  const sayim = () => supabase.rpc("operasyon_is_suz", suzgecParametreleri, { count: "exact", head: true });
  /* Başka bir adresin (Genel Bakış kartı) sorgusu: arama ve sorumlu o adresten. */
  const baskaParametreler = (p: IsListeParametreleri) => ({ p_org: membership.organization_id, p_desen: aramaDeseni(p.arama ?? ""), p_sorumlu: suzgecSecimi(p).selectedOwner || null });
  type Sorgu = ReturnType<typeof suzulmus> | ReturnType<typeof sayim>;
  const terminSuz = <Q extends Sorgu>(q: Q, t: string): Q => {
    const s = q.neq("status", "completed").not("due_date", "is", null);
    return (t === "geciken" ? s.lt("due_date", bugun)
      : t === "bu-hafta" ? s.gte("due_date", buHafta.bas).lte("due_date", buHafta.son)
      : t === "7-gun" ? s.gte("due_date", bugun).lte("due_date", haftaSonu)
      : s.lte("due_date", haftaSonu)) as Q;
  };

  /* Onay bekleyen: en az bir görevi "kontrolde" (review) olan işler; RLS kullanıcının görebildiği adımları veriyor. */
  const sutunTercihiSozu = tabloTercihiOku({ supabase, membership, userId }, "operasyon_isler", sutunKatalogu);
  /*
    Devir kümesi: devir kaydı olan işler. Yalnızca süzgeç istiyorsa (ya da
    Genel Bakış'ın kartı için) okunuyor. Arşivdeki işler hiçbir sekmede
    listelenmediği için okumaya girmez.
  */
  const devirGerek = secim.kaynakDevir || Boolean(secenek.devirKumesi);
  const devirSozu = devirGerek
    ? supabase.from("operasyon_devirleri").select("workflow_id,operation_workflows!inner(status)")
      .eq("organization_id", membership.organization_id).neq("operation_workflows.status", "archived").limit(DEVIR_TAVANI)
    : Promise.resolve({ data: [] as { workflow_id: string }[], error: null });
  const [{ data: kontroldeAdimlar, error: kontrolHatasi }, { data: employeeData, error: employeeError }, sutunTercihi, { data: devirVerisi, error: devirHatasi }] = await Promise.all([
    supabase.from("operation_steps").select("workflow_id").eq("organization_id", membership.organization_id).eq("status", "review"),
    supabase.from("hr_employees").select("id,full_name,job_title,user_id")
      .eq("organization_id", membership.organization_id).eq("employment_status", "active").order("full_name"),
    sutunTercihiSozu,
    devirSozu,
  ]);
  const devirIsleri = ((devirVerisi ?? []) as { workflow_id: string }[]).map((d) => d.workflow_id);
  /*
    Devir okuması düşerse: İşler ?kaynak=devir hata sayfasına gider (yanlış
    liste göstermez); Genel Bakış ise yalnızca "Yeni devredilen işler"
    kartını hata durumuna alır (devirOkumaHatasi), öteki kartlar dolu kalır.
  */
  const devirOkumaHatasi = devirHatasi ? "Devir kayıtları okunamadı: " + devirHatasi.message
    : devirIsleri.length >= DEVIR_TAVANI ? `Devir süzgeci ${DEVIR_TAVANI} kayıt tavanına ulaştı; süzgeç eksik kalmasın diye liste açılmadı.` : null;
  if (devirOkumaHatasi && secim.kaynakDevir) throw new Error(devirOkumaHatasi);
  const devirIdleri = devirIsleri.length ? devirIsleri : [HICBIRI];
  if (kontrolHatasi) throw new Error("Onay bekleyen görevler okunamadı: " + kontrolHatasi.message);
  if (employeeError) throw new Error("Personeller okunamadı: " + employeeError.message);
  const onayIsleri = [...new Set(((kontroldeAdimlar ?? []) as { workflow_id: string }[]).map((a) => a.workflow_id))];
  const onayIdleri = onayIsleri.length ? onayIsleri : [HICBIRI];

  const suzgecleriUygula = <Q extends Sorgu>(q: Q, x: SuzgecSecimi): Q => {
    let s = q;
    if (x.eskiDurum === "devam") s = s.in("status", [...surenStatuses]) as Q;
    else if (x.eskiDurum) s = s.eq("status", x.eskiDurum) as Q;
    else if (x.sekme === "") s = s.in("status", [...activeStatuses]) as Q;
    else if (x.sekme === "tamamlanan") s = s.eq("status", "completed") as Q;
    if (x.selectedDue) s = terminSuz(s, x.selectedDue);
    if (x.onayBekleyen) s = s.in("id", onayIdleri) as Q;
    if (x.onlyUnread) s = s.gt("okunmamis_mesaj", 0) as Q;
    if (x.kaynakDevir) s = s.in("id", devirIdleri) as Q;
    return s;
  };
  const digerSuzgecler = <Q extends Sorgu>(q: Q): Q => suzgecleriUygula(q, secim);
  /*
    BAŞKA BİR ADRESİN SAYISI VE SATIRLARI (08.12.2026, Operasyon Genel
    Bakış). Genel bakışın kartları "Geciken işler 12" deyip
    /panel/operations/isler?termin=geciken açıyor; sayı o listenin
    toplamı olmalı. Eskiden genel bakış sayıları ayrı bir özet işlevinden
    (operasyon_genel_bakis_ozeti) geliyordu ve ölçütü listeninkinden
    farklıydı ("termin yakın" 7 günlük pencere, liste "bu hafta"yı pazara
    kadar süzüyor; "planlanan atanmamış" ek sorumluyu görmüyordu). Artık kart, listenin süzgecini AYNI
    işlevden geçiriyor: adres değişkenleri aynı, sorgu aynı.
  */
  const adresSayisi = (p: IsListeParametreleri) =>
    suzgecleriUygula(supabase.rpc("operasyon_is_suz", baskaParametreler(p), { count: "exact", head: true }), suzgecSecimi(p));
  const adresSatirlari = (p: IsListeParametreleri, sutunlar: string) =>
    suzgecleriUygula(supabase.rpc("operasyon_is_suz", baskaParametreler(p)).select(sutunlar) as unknown as ReturnType<typeof suzulmus>, suzgecSecimi(p));

  const employees = (employeeData ?? []) as Employee[];
  const canManage = izin("operations.is.yonet");
  const myEmployeeId = employees.find((employee) => employee.user_id === userId)?.id ?? null;

  return {
    context, parametreler, sekme, eskiDurum, selectedDue, onayBekleyen, onlyUnread, selectedOwner, kaynakDevir: secim.kaynakDevir, devirOkumaHatasi,
    sutunKatalogu, siralama, sutunTercihi, gorunen: gorunurSutunlar(sutunKatalogu, sutunTercihi),
    bugun, suzgecParametreleri, suzulmus, sayim, terminSuz, digerSuzgecler, onayIdleri, adresSayisi, adresSatirlari,
    employees, employeeMap: new Map(employees.map((employee) => [employee.id, employee.full_name])),
    canManage, myEmployeeId,
  };
}

export type IsListesiBaglami = Awaited<ReturnType<typeof isListesiBaglami>>;

export type IsSatirGrubu = {
  satirlar: { id: string; satir: ReactNode }[];
  /** Süzgece uyan toplam (yalnızca ilk grupta sayılıyor). */
  toplam: number | null;
  devam: boolean;
};

/**
 * Bir grup satır: sıralı sorgu (son anahtar kimlik), o gruba bağlı yan
 * okumalar ve çizilmiş satırlar. `sayimli` yalnızca ilk grupta: toplam
 * sekme ve liste sonu yazısı için, sonraki gruplarda boşuna sayılmasın.
 */
export async function isSatirlariGetir(b: IsListesiBaglami, baslangic: number, sayimli = false): Promise<IsSatirGrubu> {
  const { supabase, membership, izin } = b.context;
  const [bas, son] = grupAraligi(baslangic);
  /* Sıralama sunucuda, aralıktan önce: başlıktan seçilen sütun; yoksa yeni müşteri mesajı olan işler üstte, sonra en yeni.
     Son anahtar kimlik: aynı anda açılan işlerde (aynı created_at) sıra sorgudan sorguya değişiyordu; satır menüsünden
     yapılan bir işlemden sonra satırlar yer değiştiriyor ve iki grup arasında bir iş iki kez görünüp bir başkası hiç
     görünmeyebiliyordu (03.12.2026, önizleme tohumu ölçümü). */
  const { data, error, count } = await (b.siralama
    ? b.digerSuzgecler(b.suzulmus(sayimli)).order(b.siralama.kolon, { ascending: b.siralama.artan, nullsFirst: false }).order("created_at", { ascending: false })
    : b.digerSuzgecler(b.suzulmus(sayimli)).order("okunmamis_mesaj", { ascending: false }).order("created_at", { ascending: false }))
    .order("id", { ascending: true })
    .range(bas, son);
  /* Aralık dışı (liste arada kısaldı): hata değil, liste bitti. */
  if (aralikDisiMi(error)) return { satirlar: [], toplam: sayimli ? 0 : null, devam: false };
  if (error) throw new Error("İş akışları okunamadı: " + error.message);
  const workflows = (data ?? []) as unknown as IsSatiri[];
  const toplam = sayimli && typeof count === "number" ? count : null;
  if (!workflows.length) return { satirlar: [], toplam, devam: false };

  /*
    GRUPTAKİ İŞLERE BAĞLI OKUMALAR AYNI TURDA: faturalar (arşive hazır mı),
    ek sorumlular, son temaslar, görevler (Aşama sütunu), müşterinin
    okunmamış mesajları ve kurum içi yorumlar (satır uyarıları). Hepsi
    yalnızca BU GRUPTAKİ işlere bakıyor.
  */
  const invoiceIds = [...new Set(workflows.filter((w) => w.status === "completed" && w.invoice_id).map((w) => w.invoice_id!))];
  const isIdleri = workflows.map((w) => w.id);
  /*
    İŞİN TALEBİ, İŞ DETAYIYLA AYNI YOLDAN: sözleşmenin workflow_id'si
    (ops_contracts). Görünüm talebi işin contract_id'sinden buluyor; iki
    bağ canlıda birlikte yazılıyor, ama yorum yeri ve yorum uyarısı detayın
    gösterdiğiyle birebir aynı olsun diye detayın baktığı bağ da okunuyor
    (önizleme tohumunda İŞ-1004 yalnızca bu yoldan bağlı).
  */
  const { data: sozlesmeBaglari, error: sozlesmeBagHatasi } = await supabase.from("ops_contracts").select("workflow_id,opportunity_id")
    .eq("organization_id", membership.organization_id).in("workflow_id", isIdleri);
  if (sozlesmeBagHatasi) throw new Error("Sözleşme bağları okunamadı: " + sozlesmeBagHatasi.message);
  const isinTalebi = new Map<string, string>();
  for (const bag of (sozlesmeBaglari ?? []) as { workflow_id: string; opportunity_id: string | null }[]) if (bag.opportunity_id) isinTalebi.set(bag.workflow_id, bag.opportunity_id);
  const talebi = (w: IsSatiri) => w.opportunity_id ?? isinTalebi.get(w.id) ?? null;
  const talepIdleri = [...new Set(workflows.map(talebi).filter((v): v is string => Boolean(v)))];
  const [
    { data: invoices, error: faturaHatasi }, { data: ekSorumluData, error: ekSorumluError }, lastContacts,
    { data: adimVerisi, error: adimHatasi }, { data: mesajVerisi, error: mesajHatasi }, { data: yorumVerisi, error: yorumHatasi },
    erisimKipleri,
  ] = await Promise.all([
    invoiceIds.length
      ? supabase.from("billing_invoices").select("id,status").in("id", invoiceIds)
      : Promise.resolve({ data: [] as { id: string; status: string }[], error: null }),
    supabase.from("operation_workflow_assignees").select("workflow_id,employee_id").in("workflow_id", isIdleri),
    fetchLastContacts(supabase, membership.organization_id, talepIdleri),
    /*
      Görevler yalnızca Aşama sütunu için (isAsamalari: başlık, aşama, sıra, bitti mi). İŞ BAŞINA
      DENETİMLE (17.12.2026, 20261217045048): tablodan okununca görev politikası her GÖREV satırı için
      işliyordu (önizlemede 51 iş / 267 görev: RLS'li 130 ms, RLS'siz 16 ms); operasyon_is_asamalari
      aynı politikayı (tam erişim VEYA satış takibi, modül kapısı dahil) iş başına bir kez işletiyor.
      İşlev yoksa (migration canlıya uygulanmadan) eski tablo okuması.
    */
    supabase.rpc("operasyon_is_asamalari", { p_isler: isIdleri }).then((r) =>
      r.error && (r.error.code === "PGRST202" || r.error.code === "42883")
        ? supabase.from("operation_steps").select("workflow_id,title,phase_title,sort_order,is_completed").in("workflow_id", isIdleri)
        : r),
    /* Okunmamış müşteri mesajı: iş detayındaki rozetle aynı koşul (müşteriden, read_at boş). */
    supabase.from("customer_file_messages").select("workflow_id,created_at")
      .eq("organization_id", membership.organization_id).in("workflow_id", isIdleri).eq("sender_type", "customer").is("read_at", null),
    /* Yorumlar talebin kaydında (iş detayıyla aynı kaynak). Grup başına en çok elli talep; yorumları bilerek sınırsız: uyarının doğruluğu en yenisine bağlı. */
    talepIdleri.length
      ? supabase.from("crm_internal_comments").select("opportunity_id,created_at,created_by")
        .eq("organization_id", membership.organization_id).in("opportunity_id", talepIdleri)
      : Promise.resolve({ data: [] as { opportunity_id: string; created_at: string; created_by: string }[], error: null }),
    /* Satış temsilcisinin kendi satışından açılan işler listede "Takip" (08.12.2026, 20261208151500): salt okunur. */
    isErisimKipleri(supabase, isIdleri),
  ]);
  /* Okunamazsa ödenmiş fatura "ödenmemiş" sayılır ve tamamlanan iş
     "arşive hazır" görünmez: operasyoncu arşivleyemediği işi bekler. */
  if (faturaHatasi) throw new Error("Fatura durumları okunamadı: " + faturaHatasi.message);
  if (ekSorumluError) throw new Error("Ek sorumlular okunamadı: " + ekSorumluError.message);
  if (adimHatasi) throw new Error("İş görevleri okunamadı: " + adimHatasi.message);
  if (mesajHatasi) throw new Error("Müşteri mesajları okunamadı: " + mesajHatasi.message);
  if (yorumHatasi) throw new Error("Kurum içi yorumlar okunamadı: " + yorumHatasi.message);

  const paidInvoiceIds = new Set<string>();
  for (const invoice of invoices ?? []) if (invoice.status === "paid") paidInvoiceIds.add(invoice.id);
  const readyForArchive = (workflow: IsSatiri) => {
    if (workflow.status !== "completed") return false;
    if (!workflow.contract_id) return true;
    if (!workflow.invoice_id) return workflow.opportunity_id !== null;
    return paidInvoiceIds.has(workflow.invoice_id);
  };
  const adimlar = new Map<string, AsamaAdimi[]>();
  for (const adim of (adimVerisi ?? []) as (AsamaAdimi & { workflow_id: string })[]) {
    adimlar.set(adim.workflow_id, [...(adimlar.get(adim.workflow_id) ?? []), adim]);
  }
  const ekSorumlular = new Map<string, string[]>();
  for (const satir of (ekSorumluData ?? []) as { workflow_id: string; employee_id: string }[]) {
    ekSorumlular.set(satir.workflow_id, [...(ekSorumlular.get(satir.workflow_id) ?? []), satir.employee_id]);
  }
  const mesajlar = new Map<string, string[]>();
  for (const m of (mesajVerisi ?? []) as { workflow_id: string; created_at: string }[]) {
    mesajlar.set(m.workflow_id, [...(mesajlar.get(m.workflow_id) ?? []), m.created_at]);
  }
  /* Yorum uyarısı detaydaki rozetin kuralıyla: başkalarının yorumları ve görüntüleyenin son yorumu. */
  const yorumlar = new Map<string, { baskalari: string[]; sonum: string }>();
  for (const y of (yorumVerisi ?? []) as { opportunity_id: string; created_at: string; created_by: string }[]) {
    const kayit = yorumlar.get(y.opportunity_id) ?? { baskalari: [], sonum: "" };
    if (y.created_by === b.context.userId) { if (y.created_at > kayit.sonum) kayit.sonum = y.created_at; }
    else kayit.baskalari.push(y.created_at);
    yorumlar.set(y.opportunity_id, kayit);
  }

  /* "Asıl · Ek1, Ek2" — asıl yoksa yalnızca ekler. */
  const sorumluYazisi = (workflow: IsSatiri) => {
    const asil = workflow.assigned_employee_id ? b.employeeMap.get(workflow.assigned_employee_id) ?? "Pasif personel" : null;
    const ekler = (ekSorumlular.get(workflow.id) ?? []).map((id) => b.employeeMap.get(id) ?? "Pasif personel");
    if (!asil && !ekler.length) return null;
    return [asil, ekler.length ? ekler.join(", ") : null].filter(Boolean).join(" · ");
  };
  const takipMi = (workflow: IsSatiri) => erisimKipleri.get(workflow.id) !== "tam";
  const canActOn = (workflow: IsSatiri) => !takipMi(workflow) && (b.canManage || (Boolean(b.myEmployeeId) && (workflow.assigned_employee_id === b.myEmployeeId || (ekSorumlular.get(workflow.id) ?? []).includes(b.myEmployeeId as string))));

  const satirlar = workflows.map((workflow) => {
    const asamaBilgisi = isAsamalari(adimlar.get(workflow.id) ?? []);
    const durumAdi = workflowStatusNames[workflow.status] ?? workflow.status;
    const ekIdler = ekSorumlular.get(workflow.id) ?? [];
    /* Satır menüsü: işlem listesi saf işlevden (lib/crm-kayit-eylemleri · isEylemleri), özet çekmecelere. */
    const menu: SatirMenusu = {
      kayit: {
        tur: "is", id: workflow.id, no: formatSubject(workflow.title), musteri: formatPersonName(workflow.customer_name) || "Kurum içi iş",
        konu: [durumAdi, asamaBilgisi.guncel].filter(Boolean).join(" · "), detay: `/panel/operations/${workflow.id}`, talepId: talebi(workflow) ?? "",
        temsilciId: workflow.assigned_employee_id, temsilciAdi: workflow.assigned_employee_id ? b.employeeMap.get(workflow.assigned_employee_id) ?? null : null,
        isId: workflow.id, durum: workflow.status, termin: workflow.due_date, baslangic: workflow.start_date, asamalar: asamaBilgisi.secenekler, asama: asamaBilgisi.guncel,
        baslik: workflow.title, aciklama: workflow.description, oncelik: workflow.priority, musteriHam: workflow.customer_name,
        sozlesmeli: Boolean(workflow.contract_id), ekipIdleri: [...(workflow.assigned_employee_id ? [workflow.assigned_employee_id] : []), ...ekIdler],
        bekleyen: workflow.waiting_party, odemeKapandi: readyForArchive(workflow),
      },
      eylemler: isEylemleri({
        status: workflow.status, yonetirVeyaSorumlu: canActOn(workflow), adimVar: asamaBilgisi.secenekler.length > 0,
        atanmisMi: Boolean(workflow.assigned_employee_id || ekIdler.length), yorumVar: Boolean(talebi(workflow)),
      }, izin),
    };
    return { id: workflow.id, satir: <IsSatirCizimi key={workflow.id} workflow={workflow} b={b} menu={menu} sorumlu={sorumluYazisi(workflow)} canAct={canActOn(workflow)} takip={takipMi(workflow)} arsiveHazir={readyForArchive(workflow)} ilerleme={adimSayilari(adimlar.get(workflow.id))} lastContact={workflow.opportunity_id ? lastContacts.get(workflow.opportunity_id) ?? null : null} mesajlar={mesajlar.get(workflow.id) ?? []} yorum={talebi(workflow) ? yorumlar.get(talebi(workflow)!) ?? null : null} /> };
  });
  return { satirlar, toplam, devam: devamVarMi(toplam, bas, workflows.length, GRUP_BOYU) };
}

/** Grubun görev okumasından işin görev sayıları (görünümün eski adim_toplam/adim_tamam'ıyla aynı sayım). */
function adimSayilari(adimlar: { is_completed: boolean }[] | undefined) {
  const liste = adimlar ?? [];
  return { toplam: liste.length, tamam: liste.filter((a) => a.is_completed).length };
}

function IsSatirCizimi({ workflow, b, menu, sorumlu, canAct, takip, arsiveHazir, ilerleme, lastContact, mesajlar, yorum }: {
  workflow: IsSatiri; b: IsListesiBaglami; menu: SatirMenusu; sorumlu: string | null; canAct: boolean; takip: boolean; arsiveHazir: boolean;
  ilerleme: { toplam: number; tamam: number }; lastContact: Parameters<typeof LastContactCell>[0]["contact"]; mesajlar: string[]; yorum: { baskalari: string[]; sonum: string } | null;
}) {
  const { done, percentage } = adimIlerlemesi(ilerleme.tamam, ilerleme.toplam);
  const tamamlandi = workflow.status === "completed";
  /* Termin metni ops-shared/dueBadge'den: pano, genel bakış ve iş detayı da aynı fonksiyonu kullanıyor. */
  const terminRozeti = dueBadge(workflow.due_date, b.bugun, workflow.status);
  const asama = menu.kayit.asama ?? null;
  const asamaVar = (menu.kayit.asamalar ?? []).length > 0;
  const uyariOzellikleri = { isId: workflow.id, mesajlar, yorumlar: yorum?.baskalari ?? [], sonYorumum: yorum?.sonum ?? "" };
  const hucreler: Record<string, ReactNode> = {
    /* Satıra tıklama bu bağlantıyı açar (satir-tiklama.tsx); klavyeyle de bu bağlantı (Tab + Enter). */
    is: <td data-label="İş"><Link className="crm-row-link" data-tam-sayfa="" href={`/panel/operations/${workflow.id}`} aria-label={`${workflow.title} işini aç`}><span className="crm-table-title" title={workflow.title}>{formatSubject(workflow.title)}</span>{takip ? <DurumEtiketi ton="neutral" className="is-takip-cip" title="Sizin satışınızdan açılan iş: salt okunur takip.">Takip</DurumEtiketi> : null}<IsSatirUyarilari {...uyariOzellikleri} /></Link></td>,
    /* Müşteri adı bağlantı DEĞİL (08.12.2026): satırın tamamı iş detayını açıyor. Eskiden ad, yetkiye göre müşteri
       sayfasına gidiyordu ve aynı satırda iki farklı hedef vardı; müşteri sayfasına iş detayından gidiliyor. */
    musteri: <CustomerCell name={workflow.customer_name || "Kurum içi iş"} phone={workflow.contact_phone} email={workflow.contact_email} href={null} />,
    /* Aşama: Durum sütunuyla aynı ortak etiket (08.12.2026; eskiden sayfaya özel .is-asama hapı). Aşama adı aynen. */
    asama: <td data-label="Aşama">{asama ? <DurumEtiketi ton="info" title={asama}>{asama}</DurumEtiketi> : <DurumEtiketi ton="neutral">{asamaVar ? "Tamamlandı" : "Görev yok"}</DurumEtiketi>}</td>,
    sorumlu: <RepresentativeCell label="Sorumlu" name={sorumlu} />,
    teslim: <td data-label="Teslim" className={`crm-col-date${terminRozeti.late ? " is-late" : ""}`}>{workflow.due_date ? shortDate(workflow.due_date) : canAct ? <Link className="crm-inline-action" href={`/panel/operations/${workflow.id}#termin`}>+ Termin ekle</Link> : "—"}{workflow.due_date ? <small>{terminRozeti.label}</small> : null}</td>,
    durum: (
      <td data-label="Durum" className="ops-status-cell">
        <DurumEtiketi ton={statusTone(workflow.status)}>{workflowStatusNames[workflow.status] ?? workflow.status}</DurumEtiketi>
        {/* Top bizde değilse listede görünmeli: gecikmiş gibi duran iş müşteriden yanıt bekliyor olabilir. Tamamlanan işte yalnızca "Tamamlandı" (08.12.2026). */}
        {!tamamlandi && bekleyenTarafMi(workflow.waiting_party) && workflow.waiting_party !== "us" ? (
          <DurumEtiketi ton={BEKLEYEN_TARAF_TONLARI[workflow.waiting_party]}>{beklemeOzeti(workflow.waiting_party, workflow.waiting_since, b.bugun)}</DurumEtiketi>
        ) : null}
        {/* Eskiden burada "Arşivle" düğmesi ve "Ödeme kapandı" ibaresi vardı (satır uzuyordu); düğme işlem alanına taşındı. */}
      </td>
    ),
    oncelik: <td data-label="Öncelik"><DurumEtiketi ton={priorityTones[workflow.priority] ?? "neutral"}>{priorityNames[workflow.priority] ?? workflow.priority}</DurumEtiketi></td>,
    ilerleme: <td data-label="İlerleme" className="crm-col-progress"><span className="ops-progress-mini" aria-hidden="true"><i style={{ "--p": `${percentage}%` } as CSSProperties} /></span><b>%{percentage}</b></td>,
    sonTemas: <LastContactCell contact={lastContact} />,
    kayit: <AnHucresi etiket="Oluşturulma" an={workflow.created_at} />,
  };
  return (
    <tr data-is={workflow.id}>
      {b.gorunen.map((sutun) => <Fragment key={sutun.anahtar}>{hucreler[sutun.anahtar] ?? <EkHucre etiket={sutun.ad} bos>—</EkHucre>}</Fragment>)}
      <td className="crm-table-actions">
        <span className="is-satir-eylem">
          {/* Tamamlanan iş: dişlinin solunda arşiv ikon düğmesi (yetki ve kural archiveWorkflow'da; ödeme durumu açıklamada). */}
          {tamamlandi && canAct ? (
            <form action={archiveWorkflow} className="is-arsiv-formu">
              <input type="hidden" name="workflow_id" value={workflow.id} />
              <button type="submit" className="os5-ikon-dugme" aria-label="İşi arşivle" title={arsiveHazir ? "Arşivle · ödemesi kapandı" : "Arşivle · ödemesi henüz kapanmadı"}><OpsIcon name="archive" size={16} /></button>
            </form>
          ) : null}
          <KayitMenusu {...menu} />
        </span>
      </td>
      {/* Telefondaki tek görünüm (table-cells.tsx → MobilSatir). */}
      <MobilSatir
        tamSayfa
        href={`/panel/operations/${workflow.id}`}
        baslik={formatSubject(workflow.title)}
        /* "Devam ediyor" işlerin çoğunda aynı: telefonda yalnızca farklı durum yazılır. */
        durum={workflow.status === "in_progress" ? null : { etiket: workflowStatusNames[workflow.status] ?? workflow.status, ton: statusTone(workflow.status) }}
        alt={[formatPersonName(workflow.customer_name) || "Kurum içi iş", formatPersonName(sorumlu) || "Atanmamış"]}
        uyarilar={<IsSatirUyarilari {...uyariOzellikleri} bicim="mobil" />}
        isaretler={[
          workflow.due_date
            ? { metin: terminRozeti.label, ton: terminRozeti.tone === "danger" ? "tehlike" : terminRozeti.tone === "warning" ? "uyari" : terminRozeti.tone === "success" ? "basari" : "bilgi" }
            : { metin: "Termin yok", ton: "sessiz" },
          asama ? { metin: asama, ton: "sessiz" } : { metin: ilerleme.toplam ? `${done}/${ilerleme.toplam} adım` : "Görev yok", ton: "sessiz" },
          !tamamlandi && bekleyenTarafMi(workflow.waiting_party) && workflow.waiting_party !== "us" ? { metin: beklemeOzeti(workflow.waiting_party, workflow.waiting_since, b.bugun), ton: "uyari" } : null,
          /* Masaüstündeki "Takip" etiketinin telefondaki karşılığı (08.12.2026). */
          takip ? { metin: "Takip", ton: "sessiz" } : null,
        ]}
      />
    </tr>
  );
}
