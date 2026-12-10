import Link from "next/link";
import { SekmeBaglantilari } from "@/app/panel/components/ui/sekme-baglantilari";
import { MobilSatir } from "../crm/table-cells";
import { getPanelContext } from "@/lib/panel-context";
import { statusTone } from "@/lib/status-tone";
import { PanelDrawer } from "../components/panel-drawer";
import { createDepartment, createEmployee } from "./actions";
import { PersonelFormu } from "./personel-formu";
import { cancelInvitation } from "./team-actions";
import { TeamInviteLink } from "./invite-link";
import { roleNames } from "./role-names";
import { formatPhone } from "@/lib/format-phone";
import { OtomatikSecim } from "../crm/otomatik-secim";
import { IstatistikKarti } from "../crm/istatistik-karti";
import { enCok, gunOnce, oran } from "@/lib/liste-istatistik";
import { simdi } from "../os/genel-bakis";
import "./hr.css";
import "../components/kayit-formu.css";
import "../crm/crm.css";
import "../crm/kayit-detay/kayit-detay.css";
import { SatirTiklama } from "@/app/panel/crm/satir-tiklama";
import { TabloBasligi } from "@/app/panel/crm/tablo/tablo-basligi";
import { KayitMenusu } from "@/app/panel/crm/kayit-menusu/kayit-menusu";
import { siralamaCoz, sonrakiSiralama, type Sutun } from "@/lib/tablo-tercihleri";
import { tl } from "@/app/panel/finance/fn/ortak";
import { PersonelSekmeleri } from "./ik-sekmeleri";
import { DepartmanlarBolumu } from "./departmanlar-bolumu";
import { CekmeceFormEylemi } from "../components/cekmece-form-eylemi";
import "../crm/tablo/tablo-sutunlari.css";
import { ledgerTotals } from "@/lib/commission-ledger";
import { primVerisi } from "./prim-verisi";
import { DAVET_DURUM_ADLARI, davetleriAyir, OKUNAN_DAVET_DURUMLARI } from "./davet-durumu";
import { modulGerek } from "@/lib/modul-kapisi";
import { TalepAkis } from "../crm/kayit-detay/kayit-akis";

/*
  EKİP LİSTESİ (2026-10): talepler, teklifler, sözleşmeler, işler ve
  cari listesiyle aynı düzen. Üstte başlık, "Yeni personel" ve "⋯";
  altında özet şeridi (durum sayıları süzer); solda sütunlu tablo
  (satırın tamamı personel detayına gider), sağda istatistikler ve varsa
  bekleyen davetler. Departman süzgeci tablonun üstünde.

  Eskiden her personel kartı kendi düzenleme ve özlük çekmecesini, rol
  formunu ve davet düğmelerini taşıyordu; liste bir yönetim ekranına
  dönmüştü ve on kişide sayfa ekranın üç katı uzuyordu. Bunların hepsi
  artık personel detayında (/panel/hr/[id]); liste yalnızca kim kim,
  hangi durumda ve panele girebiliyor mu sorularını yanıtlıyor.

  Süzme adresle (?durum=, ?departman=, ?arama=): sunucuda yapılıyor, bağlantı
  paylaşılabiliyor ve sayfa yenilenince kaybolmuyor.

  2026-10: Prim Hesaplama/Prim Hesabı, Gizlilik Sözleşmeleri ve Personel
  Hareketleri ayrı sayfa olmaktan çıkıp personel detayına taşındı
  (finanstaki Müşteriler düzeni). Kurum geneli soruların cevabı listede
  kaldı: "Prim bakiyesi" ve "Gizlilik" sütunları, adın yanında çevrimiçi
  noktası — her biri eski sayfasının yetkisiyle.

  Görünüm (29.10.2026, kurum sahibinin isteği: personel detayıyla "aynı
  kalitede"): ad hücresinde baş harf rozeti ve çevrimiçi noktası, durum
  süzgeci segmentli, sağ sütun sekmeli kart (İstatistikler · Davetler ·
  Sorunlu). Eskiden bekleyen ve sorunlu davetler istatistiklerin altına
  ayrı kartlar olarak diziliyordu ve sorunlu davet sağ sütunun dibinde
  gözden kaçıyordu; artık sekme adında sayısıyla duruyor.

  10.12.2026 (İK sadeleştirme): sayfa "Personel" oldu, iki sekmesi var —
  Personel Listesi ve Departmanlar (eski /panel/hr/departmanlar buraya
  ?sekme=departmanlar ile yönleniyor). Liste CRM/Operasyon düzeninde:
  sıralanabilir başlık (?sirala=&yon=), satır sonunda kayıt menüsü
  ("Detayı aç"), satıra ilk tıklama personelin TAM SAYFA detayı; detaydaki
  "← Personel" ve tarayıcının geri düğmesi sekmeyi, aramayı, süzgeci,
  sıralamayı ve kaydırmayı geri getirir (crm/liste-donusu). Yeni personel
  ve yeni departman panelin sağ işlem çekmecesinde.
*/

type Department = { id: string; name: string; code: string | null; is_active: boolean };
type Employee = { id: string; user_id: string | null; department_id: string | null; employee_no: string | null; full_name: string; job_title: string | null; email: string | null; phone: string | null; employment_type: string; employment_status: string; start_date: string | null; can_receive_sales_requests: boolean };
type Member = { user_id: string; role: string; is_active: boolean };
type Invitation = { id: string; email: string; role: string; status: string; created_at: string; expires_at: string; error_message: string | null };
// Para gösterimi Finans'ınkiyle aynı (tl); eskiden sayfanın kendi biçimlendiricisiydi.
const money = (kurus: number) => tl(kurus);
const GIZLILIK: Record<string, [string, string]> = { signed: ["İmzalı", "success"], pending: ["İmza bekliyor", "info"] };

const TZ = "Europe/Istanbul";
const statusNames: Record<string, string> = { active: "Aktif", on_leave: "İzinli", inactive: "Pasif", terminated: "İşten ayrıldı" };
const statusTones: Record<string, string> = { active: "success", on_leave: "warning", inactive: "neutral", terminated: "danger" };
const typeNames: Record<string, string> = { full_time: "Tam zamanlı", part_time: "Yarı zamanlı", contractor: "Sözleşmeli", intern: "Stajyer" };

const shortDate = (value: string) => new Date(value).toLocaleDateString("tr-TR", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
const DURUM_SUZGECLERI = [
  ["", "Tümü"],
  ["active", "Aktif"],
  ["on_leave", "İzinli"],
  ["pasif", "Ayrılan / pasif"],
] as const;

const inviteStatusTone: Record<string, string> = { failed: "danger" };
const basHarfler = (ad: string) => ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr-TR")).join("") || "?";
// Çevrimiçi sınırı: son 2 dakikada görülen (personel hareketleriyle aynı).
const cevrimiciSiniri = () => Date.now() - 2 * 60 * 1000;

export default async function HrPage({ searchParams }: { searchParams: Promise<{ durum?: string; departman?: string; arama?: string; sekme?: string; sirala?: string; yon?: string }> }) {
  const { durum = "", departman = "", arama = "", sekme, sirala, yon } = await searchParams;
  if (sekme === "departmanlar") return <DepartmanlarBolumu sekmeler={<PersonelSekmeleri secili="departmanlar" />} />;
  const aranan = arama.trim().toLocaleLowerCase("tr-TR");
  const { supabase, membership, modules, organization, izin, isPlatformOwner } = await getPanelContext();
  const organizationName = organization.display_name || organization.name;
  modulGerek(modules, "hr");
  const canManageTeam = izin("hr.ekip.yonet");
  const primGorur = isPlatformOwner || izin("hr.prim.gor");
  const gizlilikGorur = izin("hr.gizlilik.gor");
  const hareketGorur = izin("hr.hareket.gor");
  const bosVeri = Promise.resolve({ data: [] as never[], error: null });
  const [prim, { data: gizlilikVerisi, error: gizlilikHatasi }, { data: varlikVerisi, error: varlikHatasi }] = await Promise.all([
    primGorur ? primVerisi(supabase, membership.organization_id) : Promise.resolve(null),
    gizlilikGorur ? supabase.from("hr_confidentiality_agreements").select("employee_id,status").eq("organization_id", membership.organization_id) : bosVeri,
    hareketGorur ? supabase.from("user_presence").select("user_id,last_seen_at").eq("organization_id", membership.organization_id) : bosVeri,
  ]);
  // Personel başına en iyi gizlilik durumu: imzalı > bekliyor (iptal sayılmaz).
  const gizlilikDurumu = new Map<string, string>();
  for (const g of (gizlilikVerisi ?? []) as { employee_id: string; status: string }[]) {
    if (g.status === "signed" || (g.status === "pending" && gizlilikDurumu.get(g.employee_id) !== "signed")) gizlilikDurumu.set(g.employee_id, g.status);
  }
  const sinir = cevrimiciSiniri();
  const cevrimici = new Set(((varlikVerisi ?? []) as { user_id: string; last_seen_at: string }[]).filter((v) => Date.parse(v.last_seen_at) >= sinir).map((v) => v.user_id));

  const [{ data: employeeData, error: employeeError }, { data: departmentData, error: departmentError }, { data: memberData, error: uyelikHatasi }, { data: invitationData, error: davetHatasi }] = await Promise.all([
    supabase.from("hr_employees").select("id,user_id,department_id,employee_no,full_name,job_title,email,phone,employment_type,employment_status,start_date,can_receive_sales_requests").eq("organization_id", membership.organization_id).order("full_name"),
    supabase.from("hr_departments").select("id,name,code,is_active").eq("organization_id", membership.organization_id).order("name"),
    canManageTeam ? supabase.from("organization_memberships").select("user_id,role,is_active").eq("organization_id", membership.organization_id) : Promise.resolve({ data: [] as Member[], error: null }),
    canManageTeam ? supabase.from("organization_invitations").select("id,email,role,status,created_at,expires_at,error_message").eq("organization_id", membership.organization_id).in("status", [...OKUNAN_DAVET_DURUMLARI]) : Promise.resolve({ data: [] as Invitation[], error: null }),
  ]);
  if (employeeError) throw new Error("Personeller okunamadı: " + employeeError.message);
  if (departmentError) throw new Error("Departmanlar okunamadı: " + departmentError.message);
  /*
    Genel bakıştaki dört tuzağın aynısı, bu kez davetin VERİLDİĞİ ekranda:
    davetler okunamazsa zaten davet edilmiş kişi "davet edilmemiş"
    görünür ve yönetici ikinci daveti gönderir; üyelikler okunamazsa
    herkes erişimsiz, gizlilik okunamazsa herkes imzalamamış sayılır.
    Sayfanın kendi üslubu fırlatmak (personel ve departman böyle).
  */
  const yanOkuma = gizlilikHatasi ?? varlikHatasi ?? uyelikHatasi ?? davetHatasi;
  if (yanOkuma) throw new Error("Ekip bilgileri okunamadı: " + yanOkuma.message);

  const employees = (employeeData ?? []) as Employee[];
  const departments = (departmentData ?? []) as Department[];
  const departmentMap = new Map(departments.map((item) => [item.id, item.name]));
  const memberMap = new Map(((memberData ?? []) as Member[]).map((member) => [member.user_id, member]));
  /* Gönderilemeyen ve süresi dolan davetler de görünüyor: ikisi de
     listeden sessizce düşüyordu ve yönetici "davet gitti" sanıp
     bekliyordu (davet-durumu.ts). */
  const { bekleyen: invitations, sorunlu: sorunluDavetler } = davetleriAyir((invitationData ?? []) as Invitation[], simdi());
  const invitationByEmail = new Map(invitations.map((invite) => [invite.email.toLowerCase(), invite]));

  const activeCount = employees.filter((item) => item.employment_status === "active").length;
  const salesCount = employees.filter((item) => item.employment_status === "active" && item.can_receive_sales_requests).length;
  const accessCount = employees.filter((item) => item.user_id && memberMap.get(item.user_id)?.is_active).length;
  /*
    ÇEVRİMİÇİ SAYISI DA PERSONELİ SAYIYOR. Şeridin geri kalanı personel
    kayıtlarını sayarken bu hücre kurumun BÜTÜN oturumlarını sayıyordu
    (user_presence). Kurum sahibinin personel kaydı yoksa — ki yeni
    kurulan bir kurumda yok, o satır ancak bu ekrandan elle açılıyor —
    şerit "Panel erişimi 0 · Şu an çevrimiçi 1" diyordu: yan yana duran
    ve birbirini yalanlayan iki sayı. Tablodaki çevrimiçi noktası zaten
    personele bakıyor; şeritteki sayı artık onunla aynı kümeyi sayıyor.
  */
  const cevrimiciPersonel = employees.filter((item) => item.user_id && cevrimici.has(item.user_id)).length;
  /* Prim bakiyesi bir kez: şerit ve satırlar aynı haritadan (eskiden ikisi ayrı ayrı hesaplıyordu). */
  const primBakiyesi = new Map(prim ? employees.map((e) => [e.id, ledgerTotals(e.id, prim.accruals, prim.payments).balance]) : []);
  const odenecekPrim = [...primBakiyesi.values()].reduce((t, b) => t + Math.max(0, b), 0);

  const pasifMi = (item: Employee) => item.employment_status === "inactive" || item.employment_status === "terminated";
  const gorunen = employees.filter((item) =>
    (!durum || (durum === "pasif" ? pasifMi(item) : item.employment_status === durum)) &&
    (!departman || item.department_id === departman) &&
    (!aranan || [item.full_name, item.job_title, item.email, item.phone, item.employee_no].filter(Boolean).join(" ").toLocaleLowerCase("tr-TR").includes(aranan)),
  );
  /* Sütunlar CRM tablo kataloğu biçiminde; sıralama adreste (?sirala=&yon=), süzgeç ve aramayla birlikte korunur. */
  const sutunlar: Sutun[] = [
    { anahtar: "personel", ad: "Personel", sira: { kolon: "full_name", tur: "metin" } },
    { anahtar: "departman", ad: "Departman", sira: { kolon: "departman", tur: "metin" } },
    { anahtar: "iletisim", ad: "İletişim" },
    { anahtar: "teslim", ad: "İşe giriş", sira: { kolon: "start_date", tur: "tarih" } },
    ...(canManageTeam ? [{ anahtar: "erisim", ad: "Panel erişimi" }] : []),
    ...(gizlilikGorur ? [{ anahtar: "gizlilik", ad: "Gizlilik" }] : []),
    ...(prim ? [{ anahtar: "tutar", ad: "Prim bakiyesi", sira: { kolon: "prim", tur: "sayi" as const } }] : []),
    { anahtar: "durum", ad: "Durum", sira: { kolon: "employment_status", tur: "metin" } },
  ];
  const siralama = siralamaCoz(sutunlar, sirala, yon);
  if (siralama) {
    const deger = (e: Employee): string | number => siralama.kolon === "departman" ? (e.department_id ? departmentMap.get(e.department_id) ?? "" : "")
      : siralama.kolon === "prim" ? primBakiyesi.get(e.id) ?? 0 : siralama.kolon === "start_date" ? e.start_date ?? "" : siralama.kolon === "employment_status" ? statusNames[e.employment_status] ?? "" : e.full_name;
    gorunen.sort((a, b) => {
      const x = deger(a), y = deger(b);
      const k = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "tr");
      return siralama.artan ? k : -k;
    });
  }
  const adres = (ek: { durum?: string; departman?: string; sirala?: string; yon?: string }) => {
    const q = new URLSearchParams();
    const d = ek.durum ?? durum;
    const dep = ek.departman ?? departman;
    if (d) q.set("durum", d);
    if (dep) q.set("departman", dep);
    if (arama) q.set("arama", arama);
    const sr = ek.sirala ?? siralama?.anahtar;
    if (sr) { q.set("sirala", sr); q.set("yon", ek.yon ?? (siralama?.artan === false ? "azalan" : "artan")); }
    const s = q.toString();
    return s ? `/panel/hr?${s}` : "/panel/hr";
  };
  // Durum sayıları seçili departmanın içinden: süzgeçte görünen sayı, tıklayınca gelen satır sayısı olsun.
  const depIci = departman ? employees.filter((item) => item.department_id === departman) : employees;
  const durumSayisi = (kod: string) =>
    kod === "" ? depIci.length : kod === "pasif" ? depIci.filter(pasifMi).length : depIci.filter((item) => item.employment_status === kod).length;

  // Düzenleme formuyla aynı bileşen (personel-formu.tsx); yeni kayıtta yalnızca etkin departmanlar.
  const employeeForm = <PersonelFormu action={createEmployee} departmanlar={departments.filter((item) => item.is_active)} />;

  /*
    İSTATİSTİKLER (sağ kart): tüm personelden, süzgeçten bağımsız.
    Kıdem işe giriş tarihinden; tarihi girilmemiş personel ortalamaya
    girmez.
  */
  const an = simdi();
  const calisanlar = employees.filter((item) => !pasifMi(item));
  const kidemler = calisanlar.filter((item) => item.start_date).map((item) => gunOnce(`${item.start_date}T12:00:00Z`, an) / 30.44);
  const ortalamaKidem = kidemler.length ? kidemler.reduce((a, b) => a + b, 0) / kidemler.length : null;
  const kidemYazisi = ortalamaKidem === null ? "—" : ortalamaKidem >= 12 ? `${(ortalamaKidem / 12).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} yıl` : `${Math.round(ortalamaKidem)} ay`;
  const son90Giren = employees.filter((item) => item.start_date && gunOnce(`${item.start_date}T12:00:00Z`, an) < 90).length;
  const erisimOrani = oran(accessCount, calisanlar.length);
  const departmanDagilimi = enCok(calisanlar.map((item) => (item.department_id && departmentMap.get(item.department_id)) || "Departmansız"), 6);
  const tipDagilimi = enCok(calisanlar.map((item) => typeNames[item.employment_type] ?? "Belirtilmedi"), 4);

  return <main className="talep cari ekip talepler teklifler liste-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker">İNSAN KAYNAKLARI</small>
        <h1>Personel</h1>
        <p className="ek-alt">{activeCount} aktif personel{departments.length ? ` · ${departments.filter((d) => d.is_active).length} departman` : ""}{hareketGorur ? ` · ${cevrimiciPersonel} çevrimiçi` : ""}</p>
      </div>
      <div className="talep-bas-eylem">
        {canManageTeam ? <PanelDrawer triggerLabel="Yeni personel" yerlesim="sag" kicker="YENİ KAYIT" title="Yeni personel" description="Kimlik, görev ve iletişim bilgileri. Panel erişimi kayıttan sonra personel sayfasından verilir.">{employeeForm}</PanelDrawer> : null}
        {canManageTeam ? <details className="os-menu talep-menu">
          <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
          <div className="os-menu-list" role="menu">
            <Link className="os-menu-item" href="/panel/hr?sekme=departmanlar" role="menuitem">Departmanları yönet</Link>
            {canManageTeam ? (
              <PanelDrawer triggerLabel="Yeni departman" triggerClassName="os-menu-item" yerlesim="sag" kicker="ORGANİZASYON" title="Yeni departman" description="Adında “Satış” ya da “Operasyon” geçen departmana o alanın müdür profili atanabilir.">
                <form className="panel-form kayit-formu" action={createDepartment}><label className="wide"><span>Departman adı<b className="req" aria-hidden="true">*</b></span><input name="name" required placeholder="Örn. Satış" /></label><label className="wide">Kısa kod<input name="code" maxLength={30} placeholder="Örn. SAT" /></label><CekmeceFormEylemi not={<><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</>}>Departmanı kaydet</CekmeceFormEylemi></form>
              </PanelDrawer>
            ) : null}
          </div>
        </details> : null}
      </div>
    </header>

    <PersonelSekmeleri secili="liste" />

    {/* ÖZET ŞERİDİ: diğer listelerdeki gibi; durum sayıları süzer. */}
    <nav className="kayit-serit talep-serit" aria-label="Ekip özeti">
      <dl>
        <div className={durum === "" ? "is-active" : undefined}><dt>Toplam personel</dt><dd><Link href={adres({ durum: "" })}>{durumSayisi("")}</Link></dd></div>
        <div className={durum === "active" ? "is-active" : undefined}><dt>Aktif</dt><dd className="cari-arti"><Link href={adres({ durum: "active" })}>{durumSayisi("active")}</Link></dd></div>
        <div className={durum === "on_leave" ? "is-active" : undefined}><dt>İzinli</dt><dd><Link href={adres({ durum: "on_leave" })}>{durumSayisi("on_leave")}</Link></dd></div>
        <div className={durum === "pasif" ? "is-active" : undefined}><dt>Ayrılan / pasif</dt><dd><Link href={adres({ durum: "pasif" })}>{durumSayisi("pasif")}</Link></dd></div>
        <div><dt>Satış temsilcisi</dt><dd>{salesCount}</dd></div>
        {canManageTeam ? <div><dt>Panel erişimi</dt><dd>{accessCount}</dd></div> : null}
        {canManageTeam ? <div><dt>Bekleyen davet</dt><dd className={invitations.length ? "talep-uyari" : undefined}>{invitations.length}</dd></div> : null}
        {canManageTeam && sorunluDavetler.length ? <div><dt>Sorunlu davet</dt><dd className="cari-eksi">{sorunluDavetler.length}</dd></div> : null}
        {hareketGorur ? <div><dt>Şu an çevrimiçi</dt><dd className={cevrimiciPersonel ? "cari-arti" : undefined}>{cevrimiciPersonel}</dd></div> : null}
        {prim ? <div><dt>Ödenecek prim</dt><dd className={odenecekPrim ? "talep-uyari" : undefined}>{money(odenecekPrim)}</dd></div> : null}
      </dl>
    </nav>

    <div className="talep-izgara personel-iki ekip-izgara">
      <section className="panel-card talep-bilgi" aria-label="Ekip listesi">
        <div className="ekip-suzgec talep-suzgec ek-arac">
          {/* Sekmeler panelin ortak sekme bileşeninden (10.12.2026, SekmeBaglantilari); adresler ve davranış aynı. */}
          <SekmeBaglantilari etiket="Durum" sekmeler={DURUM_SUZGECLERI.map(([kod, ad]) => ({ kimlik: kod || "tumu", etiket: ad, href: adres({ durum: kod }), secili: durum === kod, sayi: durumSayisi(kod) }))} />
          {/* Departman süzgeci eskiden sağdaki departman kartındaydı; o kartın
              yerini istatistikler aldı, süzgeç buraya geldi. */}
          <form action="/panel/hr" className="talep-ara talep-ara--secimli" role="search">
            {durum ? <input type="hidden" name="durum" value={durum} /> : null}
            {siralama ? <><input type="hidden" name="sirala" value={siralama.anahtar} /><input type="hidden" name="yon" value={siralama.artan ? "artan" : "azalan"} /></> : null}
            <OtomatikSecim name="departman" defaultValue={departman} className="talep-temsilci-sec" label="Departman">
              <option value="">Tüm departmanlar</option>
              {departments.map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_active ? "" : " (pasif)"}</option>)}
            </OtomatikSecim>
            <input name="arama" defaultValue={arama} placeholder="Ad, pozisyon, telefon ara" aria-label="Personel ara" />
          </form>
        </div>

        {gorunen.length ? (
          <div className="talep-tablo">
            <table className="crm-data-table" data-cols="team">
              <TabloBasligi sutunlar={sutunlar} siralama={siralama} siralamaAdresi={(k) => adres(sonrakiSiralama(siralama, k))} />
              <tbody>
                {gorunen.map((employee) => {
                  const member = employee.user_id ? memberMap.get(employee.user_id) : undefined;
                  const pendingInvite = !employee.user_id && employee.email ? invitationByEmail.get(employee.email.toLowerCase()) : undefined;
                  const departmentName = employee.department_id ? departmentMap.get(employee.department_id) ?? null : null;
                  const erisim = member
                    ? member.is_active ? { ad: roleNames[member.role] ?? member.role, ton: "info" } : { ad: "Erişim kapalı", ton: "neutral" }
                    : pendingInvite ? { ad: "Davet bekliyor", ton: "warning" } : { ad: "Erişim yok", ton: "neutral" };
                  return (
                    <tr key={employee.id} className={pasifMi(employee) ? "is-pasif" : undefined}>
                      <td data-label="Personel">
                        <Link className="crm-row-link ek-kisi" href={`/panel/hr/${employee.id}`} data-tam-sayfa="" aria-label={`${employee.full_name} detayını aç`}>
                          <span className="ek-avatar" aria-hidden="true">
                            {basHarfler(employee.full_name)}
                            {employee.user_id && cevrimici.has(employee.user_id) ? <i className="ek-nokta" /> : null}
                          </span>
                          <span className="ek-kisi-metin">
                            <span className="crm-table-title" title={employee.full_name}>{employee.full_name}{employee.user_id && cevrimici.has(employee.user_id) ? <span className="ek-gizli"> · çevrimiçi</span> : null}</span>
                            <span className="crm-table-sub">{employee.job_title || "Pozisyon belirtilmedi"}{employee.employee_no ? ` · ${employee.employee_no}` : ""}</span>
                          </span>
                        </Link>
                      </td>
                      <td data-label="Departman">{departmentName ? <span className="crm-table-title">{departmentName}</span> : <span className="crm-table-sub">Departmansız</span>}</td>
                      <td data-label="İletişim">
                        <span className="crm-table-title">{formatPhone(employee.phone) || "—"}</span>
                        {employee.email ? <span className="crm-table-sub" title={employee.email}>{employee.email}</span> : null}
                      </td>
                      <td className="crm-col-date" data-label="İşe giriş">
                        {employee.start_date ? shortDate(`${employee.start_date}T12:00:00Z`) : "—"}
                        {employee.start_date ? <small>{typeNames[employee.employment_type] ?? ""}</small> : null}
                      </td>
                      {canManageTeam ? <td data-label="Panel erişimi"><span className="status-pill" data-tone={erisim.ton}>{erisim.ad}</span></td> : null}
                      {gizlilikGorur ? (() => {
                        const [ad, ton] = GIZLILIK[gizlilikDurumu.get(employee.id) ?? ""] ?? ["Yok", "warning"];
                        return <td data-label="Gizlilik"><span className="status-pill" data-tone={ton}>{ad}</span></td>;
                      })() : null}
                      {prim ? (() => {
                        const bakiye = primBakiyesi.get(employee.id) ?? 0;
                        return <td className="crm-col-amount" data-label="Prim bakiyesi"><span className={bakiye > 0 ? "ek-prim" : bakiye < 0 ? "cari-eksi" : "crm-table-sub"}>{bakiye ? money(bakiye) : "—"}</span></td>;
                      })() : null}
                      <td data-label="Durum"><span className="status-pill" data-tone={statusTones[employee.employment_status] ?? "neutral"}>{statusNames[employee.employment_status] ?? employee.employment_status}</span></td>
                      <td className="crm-table-actions">
                        {/* Kayıt menüsü CRM/Operasyon'daki dişli: "Detayı aç" satır tıklamasıyla aynı tam sayfaya, dönüş kaydını yazarak. */}
                        <KayitMenusu
                          kayit={{ tur: "finans", id: employee.id, no: employee.full_name, musteri: employee.full_name, konu: employee.job_title ?? "", detay: `/panel/hr/${employee.id}`, talepId: "" }}
                          eylemler={[
                            { anahtar: "ac", etiket: "Detayı aç", ton: "normal", tamSayfa: true },
                            ...(prim ? [{ anahtar: "prim", etiket: "Prim hesabı", ton: "normal" as const, href: `/panel/hr/${employee.id}?pencere=prim`, tamSayfa: true }] : []),
                          ]}
                        />
                      </td>
                      <MobilSatir
                        href={`/panel/hr/${employee.id}`}
                        tamSayfa
                        baslik={employee.full_name}
                        /* "Aktif" çoğunlukta; telefonda yalnızca farklı durum yazılır. */
                        durum={employee.employment_status === "active" ? null : { etiket: statusNames[employee.employment_status] ?? employee.employment_status, ton: statusTones[employee.employment_status] ?? "neutral" }}
                        alt={[employee.job_title || "Pozisyon belirtilmedi", departmentName]}
                        isaretler={[
                          employee.user_id && cevrimici.has(employee.user_id) ? { metin: "Çevrimiçi", ton: "basari" } : null,
                          canManageTeam ? { metin: erisim.ad, ton: erisim.ton === "warning" ? "uyari" : erisim.ton === "info" ? "bilgi" : "sessiz" } : null,
                          formatPhone(employee.phone) ? { metin: formatPhone(employee.phone), ton: "sessiz" } : null,
                        ]}
                      />
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <SatirTiklama tamSayfa />
          </div>
        ) : (
          <div className="crm-empty-state talep-bos-kutu ek-bos">
            <span className="ek-bos-simge" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 20a6.5 6.5 0 0 0-3-5.5" /></svg>
            </span>
            <h2>{employees.length ? "Eşleşen personel yok" : "Henüz personel kaydı yok"}</h2>
            <p>{employees.length ? "Aramayı veya süzgeci değiştirip yeniden deneyin." : canManageTeam ? "“Yeni personel” ile ilk kaydı ekleyin; ardından panele davet edebilirsiniz." : "Yöneticiniz personel ekledikçe burada görünecek."}</p>
            {employees.length ? <div className="crm-empty-actions"><Link className="panel-secondary" href="/panel/hr">Süzgeci temizle</Link></div> : null}
          </div>
        )}
      </section>

      {/* Sağ sütun: sekmeli kart — istatistikler ve (yöneticiye) davetler.
          Sorunlu davet sekmesi yalnızca sorun varken çıkıyor; sekme adındaki
          sayı onu ilk bakışta gösteriyor. */}
      <div className="liste-sag">
        <TalepAkis kimlik="ekip-sag" sinif="ek-sag" standart etiket="Ekip istatistikleri ve davetler" sekmeler={["İstatistikler", ...(canManageTeam ? [invitations.length ? `Davetler · ${invitations.length}` : "Davetler"] : []), ...(canManageTeam && sorunluDavetler.length ? [`Sorunlu · ${sorunluDavetler.length}`] : [])]}>
          <IstatistikKarti
            kapsam="çalışan personel"
            kutular={[
              { ad: "Aktif personel", deger: String(activeCount), alt: `${employees.length} kayıt` },
              { ad: "Ortalama kıdem", deger: kidemYazisi, alt: `${kidemler.length} kişinin işe giriş tarihi var` },
              { ad: "Son 90 günde katılan", deger: String(son90Giren), alt: "işe giriş tarihine göre" },
              { ad: "Panel erişimi", deger: canManageTeam ? (erisimOrani === null ? "—" : `%${erisimOrani}`) : "—", alt: canManageTeam ? `${accessCount}/${calisanlar.length} personel` : "yetkiniz yok" },
            ]}
            gruplar={[
              { baslik: "Departmana göre", satirlar: departmanDagilimi.map(([ad, adet]) => ({ ad, adet })) },
              { baslik: "Çalışma tipine göre", satirlar: tipDagilimi.map(([ad, adet]) => ({ ad, adet })) },
            ]}
          />
          {canManageTeam ? (
            <section className="ek-panel" aria-label="Bekleyen davetler">
              {invitations.length ? <>
                <p className="ek-not">Davet e-postası ulaşmadıysa giriş bağlantısını WhatsApp ya da e-postayla kendiniz gönderin.</p>
                <ul className="cari-hareketler ek-liste">
                  {invitations.map((invite) => (
                    <li key={invite.id}>
                      <span className="cari-hareket-metin"><b title={invite.email}>{invite.email}</b><small>{roleNames[invite.role] ?? invite.role} · son gün {shortDate(invite.expires_at)}</small></span>
                      <span className="status-pill" data-tone={statusTone(invite.status)}>{DAVET_DURUM_ADLARI[invite.status] ?? invite.status}</span>
                      <PanelDrawer triggerLabel="Bağlantı" triggerClassName="panel-secondary ekip-baglanti" kicker="PANEL ERİŞİMİ" title={`${invite.email} için giriş bağlantısı`} description="Davet e-postası ulaşmadıysa bağlantıyı WhatsApp veya e-postayla kendiniz gönderin.">
                        <TeamInviteLink invitationId={invite.id} organizationName={organizationName} personName={null} email={invite.email} />
                      </PanelDrawer>
                    </li>
                  ))}
                </ul>
              </> : <p className="ek-bos-kucuk">Bekleyen davet yok. Personele panel erişimi personel sayfasından verilir.</p>}
            </section>
          ) : null}
          {canManageTeam && sorunluDavetler.length ? (
            <section className="ek-panel" aria-label="Sorunlu davetler">
              <p className="ek-not" data-tone="danger">Bu davetler kişiye ULAŞMADI. Adresi personel kartından düzeltip yeniden davet edin; gerekmiyorsa daveti iptal edin.</p>
              <ul className="cari-hareketler ek-liste">
                {sorunluDavetler.map((invite) => (
                  <li key={invite.id}>
                    <span className="cari-hareket-metin">
                      <b title={invite.email}>{invite.email}</b>
                      <small title={invite.sebep}>{roleNames[invite.role] ?? invite.role} · {invite.sebep}</small>
                    </span>
                    <span className="status-pill" data-tone={inviteStatusTone[invite.status] ?? "warning"}>{DAVET_DURUM_ADLARI[invite.status] ?? invite.status}</span>
                    <form action={cancelInvitation}>
                      <input type="hidden" name="invitation_id" value={invite.id} />
                      <button className="panel-secondary ekip-baglanti" type="submit">İptal et</button>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </TalepAkis>
      </div>
    </div>
  </main>;
}
