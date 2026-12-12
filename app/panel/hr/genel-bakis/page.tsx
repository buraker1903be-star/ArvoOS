import { getPanelContext } from "@/lib/panel-context";
import { formatPersonName } from "@/lib/format-name";
import { canSeeHrRecords } from "../hr-tabs";
import { davetleriAyir, OKUNAN_DAVET_DURUMLARI } from "../davet-durumu";
import { relativeTime } from "../../crm/last-contact";
import { gunlukSeri } from "@/lib/gunluk-seri";
import { GENEL_BAKIS_SATIR, GenelBakis, ListeIzgarasi, ListeKarti, ListeSatiri, SeriKarti, seriBaslangici, simdi } from "../../os/genel-bakis";
import { modulGerek } from "@/lib/modul-kapisi";
import { OzetKarti, OzetKartlari, OzetSimge } from "../../components/ozet-karti";
import { DugmeBaglanti } from "../../components/ui";
import { gizlilikDurumu } from "@/lib/gizlilik-eksik";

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

type Employee = { id: string; user_id: string | null; department_id: string | null; full_name: string; job_title: string | null; email: string | null; employment_status: string; can_receive_sales_requests: boolean };
type Department = { id: string; name: string; is_active: boolean };
type Member = { user_id: string; is_active: boolean };
type Invitation = { id: string; email: string; status: string; expires_at: string; error_message: string | null; created_at: string };
/* Erişim listesinin sırası: yapılacak iş olanlar üstte. */
const DURUM_SIRASI = ["invite-failed", "not-invited", "no-email", "invited"];
const sira = (durum: string) => {
  const yer = DURUM_SIRASI.indexOf(durum);
  return yer === -1 ? DURUM_SIRASI.length : yer;
};
type Presence = { user_id: string; last_seen_at: string };
type Agreement = { employee_id: string; status: string };
type Tone = "info" | "gold" | "success" | "danger" | "warning" | "brand" | "neutral";

/* Kart, liste ve "Tümünü gör" aynı süzgeci açar (personel-listesi.tsx → gizlilik). */
const GIZLILIK_EKSIK = "/panel/hr?gizlilik=eksik";
const ONLINE_MS = 2 * 60 * 1000; // Personel Hareketleri ile aynı: son 2 dakikada aktif

// Zamana bağlı değerler (saat bileşen gövdesinde okunmaz)
function clock() {
  const now = Date.now();
  return { now, onlineCutoff: now - ONLINE_MS };
}

export default async function HrOverviewPage() {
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
  const onLeave = employees.filter((row) => row.employment_status === "on_leave");
  // Çalışmaya devam edenler (aktif + izinli): erişim ve sözleşme bunlar için anlamlı
  const working = employees.filter((row) => row.employment_status === "active" || row.employment_status === "on_leave");
  const roleOf = (row: Employee) => row.job_title || (row.department_id ? departmentName.get(row.department_id) : null) || "Personel";

  // ---- Panel erişimi (sahip/yönetici)
  const memberActive = new Map(((memberData ?? []) as Member[]).map((row) => [row.user_id, row.is_active]));
  /* Kullanıcısı olup erişimi KAPATILMIŞ personel de "panel erişimi olmayan" kartına sayılır (personel listesindeki "Erişim kapalı"). */
  const erisimiKapali = working.filter((row) => row.user_id && memberActive.get(row.user_id) === false);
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
  const withoutAccess = working
    .filter((row) => !row.user_id)
    .map((row) => {
      const eposta = row.email?.toLowerCase();
      const state = !row.email ? "no-email"
        : eposta && sorunluEmails.has(eposta) ? "invite-failed"
        : eposta && invitedEmails.has(eposta) ? "invited"
        : "not-invited";
      return { ...row, state, sebep: eposta ? sorunluEmails.get(eposta) ?? null : null };
    })
    // Yapılacak iş olanlar üstte: ulaşmayan davet, sonra davet edilmemiş.
    .sort((a, b) => sira(a.state) - sira(b.state) || a.full_name.localeCompare(b.full_name, "tr"));

  // ---- Çevrimiçi (sahip/yönetici/sınırlı yönetici)
  const lastSeen = new Map(((presenceData ?? []) as Presence[]).map((row) => [row.user_id, row.last_seen_at]));
  const connected = working.filter((row) => row.user_id && lastSeen.has(row.user_id));
  const online = connected.filter((row) => Date.parse(lastSeen.get(row.user_id!)!) >= time.onlineCutoff);
  const recent = [...connected].sort((a, b) => lastSeen.get(b.user_id!)!.localeCompare(lastSeen.get(a.user_id!)!));

  // ---- Gizlilik sözleşmeleri
  /* Ölçüt lib/gizlilik-eksik'te: personel listesinin ?gizlilik=eksik süzgeci de oradan sayar (kart = liste = süzgeç). */
  const gizlilik = gizlilikDurumu((agreementData ?? []) as Agreement[]);
  const pendingIds = gizlilik.bekleyen;
  const unsigned = employees.filter(gizlilik.eksikMi).sort((a, b) => Number(pendingIds.has(b.id)) - Number(pendingIds.has(a.id)) || a.full_name.localeCompare(b.full_name, "tr"));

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
    "no-email": { tone: "neutral", label: "E-posta yok" },
    invited: { tone: "info", label: "Davet gönderildi" },
  };

  /* Dikkat gerektiren: ulaşmayan davet, davet edilmemiş erişimsiz personel ve sözleşmesiz personel tek listede, yapılacak işe göre. */
  const dikkat = [
    ...(canManageTeam && !uyelikHatasi && !davetHatasi ? withoutAccess.filter((row) => row.state !== "invited").map((row) => ({ row, grup: "erisim", ton: stateLabel[row.state].tone, etiket: stateLabel[row.state].label, alt: row.sebep ?? `${roleOf(row)} · panel erişimi yok`, sira: row.state === "invite-failed" ? 0 : 1 })) : []),
    ...(canSeeRecords && !sozlesmeHatasi ? unsigned.map((row) => ({ row, grup: "sozlesme", ton: (pendingIds.has(row.id) ? "info" : "warning") as Tone, etiket: pendingIds.has(row.id) ? "İmza bekliyor" : "Sözleşme yok", alt: `${roleOf(row)} · gizlilik sözleşmesi`, sira: pendingIds.has(row.id) ? 3 : 2 })) : []),
  ].sort((a, b) => a.sira - b.sira || a.row.full_name.localeCompare(b.row.full_name, "tr"));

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
        {canManageTeam ? <OzetKarti ad="Panel erişimi olmayan" simge={<OzetSimge ad="kilit" />} deger={uyelikHatasi || davetHatasi ? null : withoutAccess.length + erisimiKapali.length} href="/panel/hr" ton="tehlike" /> : null}
        {canSeeRecords ? <OzetKarti ad="Gizlilik sözleşmesi eksik" simge={<OzetSimge ad="belge" />} deger={sozlesmeHatasi ? null : unsigned.length} href={GIZLILIK_EKSIK} ton="tehlike" /> : null}
      </OzetKartlari>

      <ListeIzgarasi etiket="Ekip durumu" icerikBoyu>
        {canManageTeam || canSeeRecords ? (
          <ListeKarti baslik="Dikkat gerektiren kayıtlar" alt={dikkat.length ? `${dikkat.length} kayıt işlem bekliyor` : "İşlem bekleyen kayıt yok"} bos="Panel erişimi ve gizlilik sözleşmeleri tamam." hata={Boolean(uyelikHatasi || davetHatasi || sozlesmeHatasi)} href="/panel/hr" hrefEtiket="Personele git" sayi={dikkat.length}
            /* Mockup (10.12.2026): erişim ve sözleşme ayrı başlıkta; eskiden tek karışık listeydi ve hangi işin kime düştüğü satır satır okunuyordu. */
            gruplar={([["erisim", "Panel erişimi"], ["sozlesme", "Gizlilik sözleşmesi"]] as const).map(([anahtar, ad]) => ({
              anahtar, baslik: ad, ton: anahtar === "erisim" && dikkat.some((d) => d.sira === 0) ? "danger" as const : "neutral" as const,
              /* Liste altı satırla sınırlı: başlık toplamı yazar, altında "8 kayıttan 6'sı gösteriliyor" (12.12.2026). Gizlilik
                 grubunun "Tümünü gör"ü üst kartla aynı süzgeci açar; panel erişimi için personel listesinde süzgeç yok. */
              toplam: dikkat.filter((d) => d.grup === anahtar).length,
              tumu: anahtar === "sozlesme" ? GIZLILIK_EKSIK : undefined,
              satirlar: dikkat.filter((d) => d.grup === anahtar).slice(0, GENEL_BAKIS_SATIR).map(({ row, ton, etiket, alt }) => (
                <ListeSatiri key={`${row.id}-${etiket}`} href={`/panel/hr/${row.id}`} baslik={formatPersonName(row.full_name)} alt={alt}
                  sag={<span className="status-pill" data-tone={ton}>{etiket}</span>} />
              )),
            }))}>
          </ListeKarti>
        ) : null}

        <ListeKarti baslik="Departman dağılımı" alt={`${active.length} aktif${onLeave.length ? ` · ${onLeave.length} izinli` : ""} personel`} bos="Henüz personel kaydı yok. Personel sayfasından “Yeni personel” ile ekleyin." href="/panel/hr?sekme=departmanlar" hrefEtiket="Departmanları görüntüle" sayi={departmentCounts.length}>
          {departmentCounts.slice(0, GENEL_BAKIS_SATIR).map((row) => (
            <ListeSatiri
              key={row.id}
              href={row.id === "none" ? "/panel/hr?sekme=departmanlar" : `/panel/hr?departman=${row.id}`}
              baslik={row.name}
              alt={`%${Math.round((row.count / Math.max(1, working.length)) * 100)} · ekibin payı`}
              sag={<span className="status-pill" data-tone="neutral">{row.count} kişi</span>}
            />
          ))}
        </ListeKarti>

        {canSeeRecords ? (
          <ListeKarti baslik="Son görülenler" alt={online.length ? `${online.length} kişi şu an çevrimiçi` : "Şu an çevrimiçi kimse yok"} bos="Henüz panele giriş yapan personel yok." hata={Boolean(varlikHatasi)} href="/panel/hr" hrefEtiket="Personele git" sayi={recent.length}>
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
          </ListeKarti>
        ) : null}
      </ListeIzgarasi>

      {/* Giriş grafiği en altta (talimat): özet ve yapılacaklar önce. */}
      {canSeeActivity ? <SeriKarti baslik="Panel etkinliği" alt="Son 14 gün · günde panele giren farklı kişi" seri={seri} adet="kişi" hata={Boolean(girisError)} /> : null}
    </GenelBakis>
  );
}
