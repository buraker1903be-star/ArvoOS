import { getPanelContext } from "@/lib/panel-context";
import { formatPersonName } from "@/lib/format-name";
import { canSeeHrRecords } from "../hr-tabs";
import { davetleriAyir, OKUNAN_DAVET_DURUMLARI } from "../davet-durumu";
import { relativeTime } from "../../crm/last-contact";
import { gunlukSeri } from "@/lib/gunluk-seri";
import Link from "next/link";
import { GENEL_BAKIS_SATIR, GenelBakis, ListeSatiri, SeriKarti, seriBaslangici, simdi } from "../../os/genel-bakis";
import { modulGerek } from "@/lib/modul-kapisi";
import { OzetKarti, OzetKartlari, OzetSimge } from "../../components/ozet-karti";
import { DugmeBaglanti, DurumEtiketi, Sekmeler } from "../../components/ui";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { gizlilikDurumu, sayiIyelikEki } from "@/lib/gizlilik-eksik";
import { eksikAdresi, erisimEksikMi, takipSatirlari, takipSayilari, takipSuz, type EksikSuzgeci, type TakipSatiri } from "@/lib/ik-takip";
import "./ik-genel-bakis.css";

// İK genel bakış: ekip durumunun özeti. Ana ekranla aynı şablon
// (os/genel-bakis.tsx, 2026-10): son 14 günde panele giren kişi grafiği ve
// dört liste. Eskiden üstte beş sayı kartı vardı. Her kart, ayrıntısını gösteren
// sayfanın yetki kuralıyla görünür: panel erişimi ve davetler Kurum Sahibi
// ve Yönetici'ye (Personel sayfasıyla aynı), çevrimiçi durum ve gizlilik
// sözleşmeleri sahip/yönetici/sınırlı yöneticiye (Hareketler ve Gizlilik
// sayfalarıyla aynı). Departman dağılımı herkese açık.
//
// 2026-10: Hareketler ve Gizlilik ayrı sayfa olmaktan çıktı, personel
// detayına taşındı; satırlar artık o kişinin detayını açıyor (hareket
// satırı "Hareketler" sekmesini). Eskiden hepsi kurum geneli listeye gidiyordu.
//
// 10.12.2026 (İK sadeleştirme): üstte dört özet kartı (aktif personel,
// çevrimiçi, panel erişimi olmayan, gizlilik sözleşmesi eksik — Operasyon
// Genel Bakış'ın ortak kartı), ortada dikkat gerektiren kayıtlar,
// departman dağılımı ve son görülenler; 14 günlük giriş grafiği EN ALTTA.
// Başlıkta tek düğme: "Personeli görüntüle". Her kart yine kendi
// sayfasının yetkisiyle; okunamayan kartın sayısı "—", sıfır değil.
//
// 13.12.2026 (onaylanan mockup): "Dikkat gerektiren kayıtlar" TEK TABLO.
// Eskiden "Panel erişimi" ve "Gizlilik sözleşmesi" iki ayrı listeydi; iki
// eksiği olan kişi iki kez görünüyordu ve hangi kişinin kaç işi olduğu
// satır satır karşılaştırılarak okunuyordu. Artık her kişi bir satır, iki
// durum iki sütun; Tümü / Panel erişimi / Gizlilik sözleşmesi aynı tabloyu
// süzer (ölçüt lib/ik-takip, Personel listesinin ?eksik= süzgeciyle aynı).
// Sağda Departman dağılımı ve Son görülenler alt alta, içerik boyunda.
// Panel erişimi ve gizlilik kartları nötr zeminde amber simgeyle (eskiden
// kırmızı zemin).

type Employee = { id: string; user_id: string | null; department_id: string | null; full_name: string; job_title: string | null; email: string | null; employment_status: string; can_receive_sales_requests: boolean };
type Department = { id: string; name: string; is_active: boolean };
type Member = { user_id: string; is_active: boolean };
type Invitation = { id: string; email: string; status: string; expires_at: string; error_message: string | null; created_at: string };
/* Erişim eksiklerinin sırası: yapılacak iş olanlar üstte (kapatılmış erişim, davet edilmemişle aynı ağırlıkta). */
const DURUM_SIRASI = ["invite-failed", "not-invited", "closed", "no-email", "invited"];
const sira = (durum: string) => {
  const yer = DURUM_SIRASI.indexOf(durum);
  return yer === -1 ? DURUM_SIRASI.length : yer;
};
type Presence = { user_id: string; last_seen_at: string };
type Agreement = { employee_id: string; status: string };
type Tone = "info" | "gold" | "success" | "danger" | "warning" | "brand" | "neutral";

/* Takip tablosunda ilk beş kişi; tamamı "Tümünü gör" ile Personel listesinde, seçili süzgeçle. */
const TAKIP_SATIR = 5;
const ONLINE_MS = 2 * 60 * 1000; // Personel Hareketleri ile aynı: son 2 dakikada aktif

// Zamana bağlı değerler (saat bileşen gövdesinde okunmaz)
function clock() {
  const now = Date.now();
  return { now, onlineCutoff: now - ONLINE_MS };
}

export default async function HrOverviewPage({ searchParams }: { searchParams: Promise<{ takip?: string }> }) {
  const { takip } = await searchParams;
  const { supabase, membership, modules, isPlatformOwner, yetkiler, izin } = await getPanelContext();
  modulGerek(modules, "hr");
  const organizationId = membership.organization_id;
  const access = { yetkiler, isPlatformOwner };
  const canManageTeam = izin("hr.ekip.yonet");
  const canSeeRecords = canSeeHrRecords(access);
  /* Grafik oturum kayıtlarından: Personel Hareketleri sayfasıyla aynı yetki. */
  const canSeeActivity = izin("hr.hareket.gor");
  const time = clock();
  const none = Promise.resolve({ data: [] as never[], error: null });

  const [
    { data: employeeData, error: employeeError },
    { data: departmentData, error: departmentError },
    { data: memberData, error: uyelikHatasi },
    { data: invitationData, error: davetHatasi },
    { data: presenceData, error: varlikHatasi },
    { data: agreementData, error: sozlesmeHatasi },
    { data: girisData, error: girisError },
  ] = await Promise.all([
    supabase.from("hr_employees").select("id,user_id,department_id,full_name,job_title,email,employment_status,can_receive_sales_requests").eq("organization_id", organizationId).order("full_name"),
    supabase.from("hr_departments").select("id,name,is_active").eq("organization_id", organizationId).order("name"),
    canManageTeam ? supabase.from("organization_memberships").select("user_id,is_active").eq("organization_id", organizationId) : none,
    canManageTeam ? supabase.from("organization_invitations").select("id,email,status,expires_at,error_message,created_at").eq("organization_id", organizationId).in("status", [...OKUNAN_DAVET_DURUMLARI]) : none,
    canSeeRecords ? supabase.from("user_presence").select("user_id,last_seen_at").eq("organization_id", organizationId) : none,
    canSeeRecords ? supabase.from("hr_confidentiality_agreements").select("employee_id,status").eq("organization_id", organizationId) : none,
    /* Son 28 günün girişleri (14 gün + önceki 14 günle kıyas). Sınırsız:
       sayı bu satırlardan çıkıyor. */
    canSeeActivity ? supabase.from("user_session_logs").select("user_id,login_at").eq("organization_id", organizationId).gte("login_at", seriBaslangici()) : none,
  ]);
  if (employeeError) throw new Error("Personeller okunamadı: " + employeeError.message);
  if (departmentError) throw new Error("Departmanlar okunamadı: " + departmentError.message);

  /*
    OKUNAMAYAN SORGU, EMİN EMİN YANLIŞ BİR EKRAN (15.10.2026). Bu dört
    okumanın hatası alınmıyordu ve her biri ayrı yönde yanıltıyordu:
     - Üyelikler düşerse "panele erişimi olan" listesi boşalır, herkes
       erişimsiz görünür.
     - Davetler düşerse bekleyen davet görünmez; yönetici zaten davet
       ettiği kişiyi "davet edilmemiş" sanıp yeniden davet eder. Konsolun
       kullanıcı ekranı bu tuzağı zaten yazıyor ("'bekleyen davet yok'
       demek değil"), buradaki ikizi atlanmıştı.
     - Varlık kaydı düşerse "şu an çevrimiçi kimse yok" denir.
     - Gizlilik sözleşmeleri düşerse HERKES imzalamamış görünür — yanlış
       alarm, yönetici olmayan bir işin peşine düşer.
    Hiçbiri sayfayı çizmeyi engellemiyor, o yüzden fırlatmak yerine
    başlığın altında adı yazılıyor (girişlerdeki kalıbın aynısı).
  */
  const okunamayan = ([
    ["Panel erişimleri", uyelikHatasi],
    ["Bekleyen davetler", davetHatasi],
    ["Çevrimiçi bilgisi", varlikHatasi],
    ["Gizlilik sözleşmeleri", sozlesmeHatasi],
    ["Panel girişleri", girisError],
  ] as [string, { message: string } | null][])
    .filter((satir): satir is [string, { message: string }] => Boolean(satir[1]));
  if (okunamayan.length)
    console.error("[ik] genel bakış sorguları okunamadı", okunamayan.map(([ad, h]) => `${ad}: ${h.message}`));

  const employees = (employeeData ?? []) as Employee[];
  const departments = (departmentData ?? []) as Department[];
  const departmentName = new Map(departments.map((row) => [row.id, row.name]));
  const active = employees.filter((row) => row.employment_status === "active");
  // Çalışmaya devam edenler (aktif + izinli): erişim ve sözleşme bunlar için anlamlı
  const working = employees.filter((row) => row.employment_status === "active" || row.employment_status === "on_leave");
  const roleOf = (row: Employee) => row.job_title || (row.department_id ? departmentName.get(row.department_id) : null) || "Personel";

  // ---- Panel erişimi (sahip/yönetici)
  const memberActive = new Map(((memberData ?? []) as Member[]).map((row) => [row.user_id, row.is_active]));

  /*
    "Davet edildi" yalnızca GERÇEKTEN yolda olan davet için. Daveti
    gönderilemeyen ya da süresi dolan kişi "davet edildi" görünürse
    yönetici onu yapılacaklardan çıkarır ve kişi hiç gelmez; artık
    ayrı bir durumla (ve kırmızı rozetle) en üstte duruyor
    (hr/davet-durumu.ts).
  */
  const { bekleyen: invitations, sorunlu: sorunluDavetler } =
    davetleriAyir((invitationData ?? []) as Invitation[], time.now);
  const invitedEmails = new Set(invitations.map((row) => row.email.toLowerCase()));
  const sorunluEmails = new Map(sorunluDavetler.map((row) => [row.email.toLowerCase(), row.sebep]));
  /*
    Erişim durumu kişi başına. Kullanıcısı olup üyeliği AÇIK olmayan
    (kapatılmış ya da silinmiş) personel de eksik sayılır — personel
    listesindeki "Erişim kapalı" (ölçüt lib/ik-takip → erisimEksikMi).
  */
  const erisimDurumu = (row: Employee): { state: string; sebep: string | null } => {
    if (row.user_id) return { state: memberActive.get(row.user_id) === true ? "ok" : "closed", sebep: null };
    const eposta = row.email?.toLowerCase();
    const state = !row.email ? "no-email"
      : eposta && sorunluEmails.has(eposta) ? "invite-failed"
      : eposta && invitedEmails.has(eposta) ? "invited"
      : "not-invited";
    return { state, sebep: eposta ? sorunluEmails.get(eposta) ?? null : null };
  };
  const erisimEksik = (row: Employee) => erisimEksikMi(row, memberActive);

  // ---- Çevrimiçi (sahip/yönetici/sınırlı yönetici)
  const lastSeen = new Map(((presenceData ?? []) as Presence[]).map((row) => [row.user_id, row.last_seen_at]));
  const connected = working.filter((row) => row.user_id && lastSeen.has(row.user_id));
  const online = connected.filter((row) => Date.parse(lastSeen.get(row.user_id!)!) >= time.onlineCutoff);
  const recent = [...connected].sort((a, b) => lastSeen.get(b.user_id!)!.localeCompare(lastSeen.get(a.user_id!)!));

  // ---- Gizlilik sözleşmeleri
  /* Ölçüt lib/gizlilik-eksik'te: personel listesinin ?gizlilik=eksik süzgeci de oradan sayar (kart = liste = süzgeç). */
  const gizlilik = gizlilikDurumu((agreementData ?? []) as Agreement[]);
  const pendingIds = gizlilik.bekleyen;

  // ---- Departman dağılımı (herkes)
  const departmentCounts = departments
    .filter((row) => row.is_active)
    .map((row) => ({ id: row.id, name: row.name, count: working.filter((employee) => employee.department_id === row.id).length }))
    .concat([{ id: "none", name: "Departmansız", count: working.filter((employee) => !employee.department_id || !departmentName.has(employee.department_id)).length }])
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);

  /* Grafik: her gün panele giren FARKLI kişi sayısı. Aynı kişinin gün
     içindeki birden çok girişi (sekme, cihaz) tek sayılır; aksi halde
     grafik ekip büyüklüğünü değil oturum sayısını gösterirdi. */
  const gunKisi = new Map<string, string>();
  for (const satir of (girisData ?? []) as { user_id: string; login_at: string }[]) {
    if (!satir.login_at) continue;
    const anahtar = `${new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(satir.login_at))}|${satir.user_id}`;
    if (!gunKisi.has(anahtar)) gunKisi.set(anahtar, satir.login_at);
  }
  const seri = gunlukSeri([...gunKisi.values()], simdi());

  const stateLabel: Record<string, { tone: Tone; label: string }> = {
    "invite-failed": { tone: "danger", label: "Davet ulaşmadı" },
    "not-invited": { tone: "warning", label: "Davet edilmedi" },
    "no-email": { tone: "warning", label: "E-posta yok" },
    invited: { tone: "info", label: "Davet gönderildi" },
    closed: { tone: "warning", label: "Erişim kapalı" },
    ok: { tone: "success", label: "Erişim var" },
  };

  /*
    TAKİP TABLOSU. Görme yetkisi olmayan ya da okunamayan ölçüt null:
    o sütun, sekme ve sayı hiç çizilmez (okunamayan veri "eksik yok" diye
    görünmesin; kartı "—" ve başlıktaki uyarı söylüyor).
  */
  const erisimSutunu = canManageTeam && !uyelikHatasi && !davetHatasi;
  const gizlilikSutunu = canSeeRecords && !sozlesmeHatasi;
  const takipHatasi = (canManageTeam && Boolean(uyelikHatasi || davetHatasi)) || (canSeeRecords && Boolean(sozlesmeHatasi));
  const takipSatirlariHepsi = takipSatirlari(employees, {
    erisim: erisimSutunu ? erisimEksik : null,
    gizlilik: gizlilikSutunu ? gizlilik.eksikMi : null,
    // İki eksikli kişilerden sonra yapılacak işe göre: ulaşmayan davet en üstte.
    oncelik: (row) => (erisimSutunu && erisimEksik(row) ? sira(erisimDurumu(row).state) : DURUM_SIRASI.length),
  });
  const sayilar = takipSayilari(takipSatirlariHepsi);
  const erisimKartSayisi = working.filter(erisimEksik).length;
  const gizlilikKartSayisi = employees.filter(gizlilik.eksikMi).length;
  /* Satırdan doğrudan sekmeye: personel profilinin sekme yetkileriyle aynı ([id]/page.tsx → gorunur). */
  const erisimSekmesi = canManageTeam || izin("hr.hareket.gor") || izin("settings.yetki.yonet");
  const ozlukSekmesi = izin("hr.ozluk.yonet") || izin("hr.gizlilik.gor");

  const durumHucresi = (row: Employee, tur: "erisim" | "gizlilik") => {
    const ad = formatPersonName(row.full_name);
    const { tone, label, title } = tur === "erisim"
      ? (() => { const d = erisimDurumu(row); return { ...stateLabel[d.state], title: d.sebep ?? undefined }; })()
      : gizlilik.eksikMi(row)
        ? pendingIds.has(row.id) ? { tone: "info" as Tone, label: "İmza bekliyor", title: undefined } : { tone: "warning" as Tone, label: "Sözleşme yok", title: undefined }
        : { tone: "success" as Tone, label: "İmzalı", title: undefined };
    const etiket = <DurumEtiketi ton={tone} title={title}>{label}</DurumEtiketi>;
    const yetkili = tur === "erisim" ? erisimSekmesi : ozlukSekmesi;
    if (!yetkili) return etiket;
    const sekme = tur === "erisim" ? "erisim" : "ozluk";
    return (
      <Link className="ikg-durum" href={`/panel/hr/${row.id}?sekme=${sekme}`} data-tam-sayfa=""
        aria-label={`${ad}: ${label} — ${tur === "erisim" ? "Erişim ve Yetkiler" : "Özlük"} sekmesini aç`}>{etiket}</Link>
    );
  };

  const takipTablosu = (suzgec: EksikSuzgeci) => {
    const liste = takipSuz(takipSatirlariHepsi, suzgec);
    const gosterilen = liste.slice(0, TAKIP_SATIR);
    if (!liste.length) {
      return <p className="ikg-bos">{suzgec === "erisim" ? "Panel erişimi eksik personel yok." : suzgec === "gizlilik" ? "Gizlilik sözleşmesi eksik personel yok." : "Panel erişimi ve gizlilik sözleşmeleri tamam."}</p>;
    }
    return (
      <>
        <div className="ikg-tablo-kap">
          <table className="ikg-tablo">
            <thead>
              <tr>
                <th scope="col">Personel</th>
                {erisimSutunu ? <th scope="col">Panel erişimi</th> : null}
                {gizlilikSutunu ? <th scope="col">Gizlilik sözleşmesi</th> : null}
                <th scope="col">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {gosterilen.map(({ kisi }: TakipSatiri<Employee>) => (
                <tr key={kisi.id}>
                  <td data-label="Personel" className="ikg-kisi">
                    <b>{formatPersonName(kisi.full_name)}</b>
                    <small>{roleOf(kisi)}</small>
                  </td>
                  {erisimSutunu ? <td data-label="Panel erişimi">{durumHucresi(kisi, "erisim")}</td> : null}
                  {gizlilikSutunu ? <td data-label="Gizlilik sözleşmesi">{durumHucresi(kisi, "gizlilik")}</td> : null}
                  <td className="ikg-islem">
                    {/* Tam sayfa profil; satır tıklaması da buraya gider ve dönüşü kaydeder (SatirTiklama tamSayfa). */}
                    <Link className="crm-row-link ikg-detay" href={`/panel/hr/${kisi.id}`} data-tam-sayfa="" aria-label={`${formatPersonName(kisi.full_name)} profilini aç`}>
                      Detaylar
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <SatirTiklama tamSayfa />
        </div>
        <footer className="ikg-alt">
          <span data-liste-notu="">{liste.length > gosterilen.length ? `${liste.length} kişiden ${gosterilen.length}’${sayiIyelikEki(gosterilen.length)} gösteriliyor` : `${liste.length} kişi`}</span>
          <Link className="ikg-tumu" href={eksikAdresi(suzgec)} data-tumu="">
            Tümünü gör
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </Link>
        </footer>
      </>
    );
  };

  const sekmeTanimlari = ([
    ["tumu", "Tümü", erisimSutunu || gizlilikSutunu],
    ["erisim", "Panel erişimi", erisimSutunu],
    ["gizlilik", "Gizlilik sözleşmesi", gizlilikSutunu],
  ] as const).filter(([, , gorunur]) => gorunur);
  const takipGorunur = canManageTeam || canSeeRecords;
  const ekipBoyu = Math.max(1, working.length);

  return (
    <GenelBakis
      baslik="Genel Bakış"
      ust="İNSAN KAYNAKLARI"
      eylem={<DugmeBaglanti href="/panel/hr">Personeli görüntüle</DugmeBaglanti>}
      uyari={okunamayan.map(([ad]) => ad)}
    >
      <OzetKartlari etiket="Ekip özeti">
        <OzetKarti ad="Aktif personel" simge={<OzetSimge ad="ekip" />} deger={active.length} href="/panel/hr?durum=active" />
        {canSeeRecords ? <OzetKarti ad="Çevrimiçi" simge={<OzetSimge ad="sinyal" />} deger={varlikHatasi ? null : online.length} href="/panel/hr" /> : null}
        {/* Kart sayısı = "Panel erişimi" sekmesinin sayısı = Personel'in ?eksik=erisim süzgeci (lib/ik-takip). */}
        {canManageTeam ? <OzetKarti ad="Panel erişimi olmayan" simge={<OzetSimge ad="kilit" />} deger={uyelikHatasi || davetHatasi ? null : erisimKartSayisi} href={eksikAdresi("erisim")} ton="uyari" /> : null}
        {canSeeRecords ? <OzetKarti ad="Gizlilik sözleşmesi eksik" simge={<OzetSimge ad="belge" />} deger={sozlesmeHatasi ? null : gizlilikKartSayisi} href={eksikAdresi("gizlilik")} ton="uyari" /> : null}
      </OzetKartlari>

      <div className="ikg-duzen" data-takip={takipGorunur ? "" : undefined}>
        {takipGorunur ? (
          <section className="dash-card ikg-takip" aria-labelledby="ikg-takip-baslik">
            <header className="dash-card-head"><h2 id="ikg-takip-baslik">Dikkat gerektiren kayıtlar</h2></header>
            {takipHatasi && !sekmeTanimlari.length ? (
              <p className="ikg-bos ikg-bos--hata" role="status">Dikkat gerektiren kayıtlar yüklenemedi. Sayfayı yenileyin; sorun sürerse destek kaydı açın.</p>
            ) : !sayilar.tumu ? (
              <p className="ikg-bos">{takipHatasi ? "Bir kısım bilgi okunamadı; okunabilen kayıtlarda eksik yok." : "Panel erişimi ve gizlilik sözleşmeleri tamam."}</p>
            ) : (
              <Sekmeler
                etiket="Dikkat gerektiren kayıtları süz"
                className="ikg-sekmeler"
                adresAnahtari="takip"
                baslangic={takip}
                sekmeler={sekmeTanimlari.map(([kimlik, ad]) => ({
                  kimlik,
                  etiket: <>{ad} <span className="os5-sekme-sayi">{sayilar[kimlik]}</span></>,
                  icerik: takipTablosu(kimlik),
                }))}
              />
            )}
          </section>
        ) : null}

        <div className="ikg-yan">
          <section className="dash-card ikg-kart" aria-labelledby="ikg-departman-baslik">
            <header className="dash-card-head"><h2 id="ikg-departman-baslik">Departman dağılımı</h2></header>
            {departmentCounts.length ? (
              <ul className="ikg-dagilim">
                {departmentCounts.slice(0, GENEL_BAKIS_SATIR).map((row) => (
                  <li key={row.id}>
                    <Link href={row.id === "none" ? "/panel/hr?departman=yok" : `/panel/hr?departman=${row.id}`} aria-label={`${row.name}: ${row.count} kişi`}>
                      <span className="ikg-dagilim-ad">{row.name}</span>
                      <span className="ikg-dagilim-cubuk" aria-hidden="true"><i style={{ width: `${Math.round((row.count / ekipBoyu) * 100)}%` }} /></span>
                      <strong>{row.count}</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="ikg-bos">Henüz personel kaydı yok. Personel sayfasından “Yeni personel” ile ekleyin.</p>}
          </section>

          {canSeeRecords ? (
            <section className="dash-card ikg-kart" aria-labelledby="ikg-son-baslik">
              <header className="dash-card-head"><h2 id="ikg-son-baslik">Son görülenler</h2></header>
              {varlikHatasi ? (
                <p className="ikg-bos ikg-bos--hata" role="status">Son görülenler yüklenemedi. Sayfayı yenileyin; sorun sürerse destek kaydı açın.</p>
              ) : recent.length ? (
                <ul className="dash-col-list">
                  {recent.slice(0, GENEL_BAKIS_SATIR).map((row) => {
                    const seen = lastSeen.get(row.user_id!)!;
                    const isOnline = Date.parse(seen) >= time.onlineCutoff;
                    return (
                      <ListeSatiri
                        key={row.id}
                        href={`/panel/hr/${row.id}?hareket=7`}
                        baslik={formatPersonName(row.full_name)}
                        alt={roleOf(row)}
                        sag={<span className="status-pill" data-tone={isOnline ? "success" : "neutral"}>{isOnline ? "Çevrimiçi" : relativeTime(seen)}</span>}
                      />
                    );
                  })}
                </ul>
              ) : <p className="ikg-bos">Henüz panele giriş yapan personel yok.</p>}
            </section>
          ) : null}
        </div>
      </div>

      {/* Giriş grafiği en altta (talimat): özet ve yapılacaklar önce. */}
      {canSeeActivity ? <SeriKarti baslik="Panel etkinliği" alt="Son 14 gün · günde panele giren farklı kişi" seri={seri} adet="kişi" hata={Boolean(girisError)} /> : null}
    </GenelBakis>
  );
}
