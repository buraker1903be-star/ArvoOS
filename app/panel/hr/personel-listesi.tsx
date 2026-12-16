import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { getPanelContext } from "@/lib/panel-context";
import { modulGerek } from "@/lib/modul-kapisi";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz, type Siralama } from "@/lib/tablo-tercihleri";
import { tabloTercihiOku } from "@/app/panel/crm/tablo/tablo-tercih-sunucu";
import { istanbulMidnight, todayInIstanbul } from "@/lib/istanbul-date";
import { personelOzeti, sureYazisi, PERSONEL_DURUM_ADI, type OturumSatiri, type PersonelOzeti } from "@/lib/personel-oturumlari";
import { kisiyeGore, oturumlariOku, tarihSaatYaz } from "./oturumlar/oturum-verisi";
import { grupAraligi, devamVarMi } from "@/lib/sonsuz-liste";
import { MobilSatir } from "../crm/table-cells";
import { KayitMenusu } from "@/app/panel/crm/kayit-menusu/kayit-menusu";
import { DurumEtiketi } from "../components/ui";
import { davetleriAyir, OKUNAN_DAVET_DURUMLARI } from "./davet-durumu";
import { roleNames } from "./role-names";
import { simdi } from "../os/genel-bakis";
import { canSeeHrRecords } from "./hr-tabs";
import { gizlilikDurumu } from "@/lib/gizlilik-eksik";
import { eksikSuzgeciCoz, erisimEksikMi, type EksikSuzgeci } from "@/lib/ik-takip";

/*
  PERSONEL LİSTESİ: VERİ VE SATIR (10.12.2026, İK mockup'ı).

  Sayfa (page.tsx) ilk grubu, kaydırdıkça yükleme işlemi
  (personel-liste-actions.ts) sonraki grupları AYNI işlevlerle çiziyor —
  İşler'in is-listesi.tsx düzeni. Sütunlar mockup'taki gibi: Personel
  (baş harf, ad, e-posta), Departman, Görev, Panel erişimi, Durum ve satır
  menüsü. Eskiden listede iletişim, işe giriş, gizlilik ve prim bakiyesi
  sütunları, üstte özet şeridi, sağda istatistik kartı vardı; bunlar
  Genel Bakış'ta ve personel detayında duruyor. Prim bakiyesi para
  bilgisi olduğu için listeden kalktı (detayın Prim penceresinde, prim
  yetkisiyle).

  11.12.2026: sütun adları "Pozisyon" ve "Çalışma durumu" (eskiden
  "Görev" ve "Durum"; "Durum" panel erişimiyle karışıyordu — ikisi ayrı
  sütun ve ayrı bilgi).

  Süzgeç adreste (?arama=&departman=&durum=&sirala=&yon=); kurumun
  personel sayısı küçük olduğu için süzme bellekte, satırlar 50'şer.
*/

/*
  eksik=tumu|erisim|gizlilik (13.12.2026): İK Genel Bakış'taki takip tablosunun sekmeleri ve "Tümünü gör"ü, üstteki iki
  özet kartı buraya gelir; ölçüt lib/ik-takip'te, kartla ve sekmeyle aynı. Eskiden yalnızca gizlilik=eksik vardı (o adres
  hâlâ okunuyor); "Panel erişimi" listesinin "Tümünü gör"ü süzgeçsiz listeyi açıyordu. Görme yetkisi olmayan süzgeç yok
  sayılır ve seçenek çizilmez — erişim ya da sözleşme durumu o kişiye bu yoldan da sızmasın.
*/
export type PersonelParametreleri = { durum: string; departman: string; arama: string; eksik?: string; sirala?: string; yon?: string };
export const EKSIK_SECENEKLERI: { deger: EksikSuzgeci | ""; etiket: string; gerek: "erisim" | "gizlilik" | "ikisi" | null }[] = [
  { deger: "", etiket: "Tüm kayıtlar", gerek: null },
  { deger: "tumu", etiket: "Erişim veya sözleşme eksik", gerek: "ikisi" },
  { deger: "erisim", etiket: "Panel erişimi eksik", gerek: "erisim" },
  { deger: "gizlilik", etiket: "Gizlilik sözleşmesi eksik", gerek: "gizlilik" },
];

type Department = { id: string; name: string; is_active: boolean };
type Employee = { id: string; user_id: string | null; department_id: string | null; employee_no: string | null; full_name: string; job_title: string | null; email: string | null; phone: string | null; employment_status: string };
type Member = { user_id: string; role: string; is_active: boolean };
type Invitation = { id: string; email: string; role: string; status: string; created_at: string; expires_at: string; error_message: string | null };

export const DURUM_ADI: Record<string, string> = { active: "Aktif", on_leave: "İzinli", inactive: "Pasif", terminated: "İşten ayrıldı" };
const DURUM_TONU: Record<string, "success" | "warning" | "neutral" | "danger"> = { active: "success", on_leave: "warning", inactive: "neutral", terminated: "danger" };
export const DURUM_SECENEKLERI = [
  { deger: "", etiket: "Tüm durumlar" },
  { deger: "active", etiket: "Aktif" },
  { deger: "on_leave", etiket: "İzinli" },
  { deger: "pasif", etiket: "Ayrılan / pasif" },
];
/** Süzgeçte departmanı olmayan (ya da silinmiş departmana bağlı) personel. */
export const DEPARTMANSIZ = "yok";
const basHarfler = (ad: string) => ad.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr-TR")).join("") || "?";
const OTURUM_TONU: Record<string, "success" | "neutral" | "warning"> = { acik: "success", kapali: "neutral", girmedi: "warning" };
const pasifMi = (e: Employee) => e.employment_status === "inactive" || e.employment_status === "terminated";

export function personelParametreleri(q: Record<string, string | undefined>): PersonelParametreleri {
  const durum = DURUM_SECENEKLERI.some((d) => d.deger === q.durum) ? q.durum ?? "" : "";
  /* "yok": departmansız personel (Departmanlar sekmesindeki sayının bağlantısı, 11.12.2026). */
  const departman = q.departman === DEPARTMANSIZ || /^[0-9a-f-]{36}$/i.test(q.departman ?? "") ? q.departman! : "";
  /* Yetkiye göre daraltma bağlamda (eksikSuzgeciCoz); burada yalnızca geçerli değer. */
  const eksik = eksikSuzgeciCoz(q, { erisim: true, gizlilik: true });
  return { durum, departman, arama: (q.arama ?? "").slice(0, 120), eksik, sirala: q.sirala, yon: q.yon };
}

export async function personelListesiBaglami(p: PersonelParametreleri) {
  const { supabase, membership, modules, izin, isPlatformOwner, yetkiler, userId } = await getPanelContext();
  modulGerek(modules, "hr");
  const org = membership.organization_id;
  const canManageTeam = izin("hr.ekip.yonet");
  const hareketGorur = izin("hr.hareket.gor");
  const primGorur = isPlatformOwner || izin("hr.prim.gor");
  const sozlesmeGorur = canSeeHrRecords({ yetkiler, isPlatformOwner });
  const eksik = eksikSuzgeciCoz({ eksik: p.eksik }, { erisim: canManageTeam, gizlilik: sozlesmeGorur });
  const gizlilikSuz = eksik === "gizlilik" || eksik === "tumu";
  const bos = Promise.resolve({ data: [] as never[], error: null });
  const [eR, dR, mR, iR, vR, gR] = await Promise.all([
    supabase.from("hr_employees").select("id,user_id,department_id,employee_no,full_name,job_title,email,phone,employment_status").eq("organization_id", org).order("full_name").order("id"),
    supabase.from("hr_departments").select("id,name,is_active").eq("organization_id", org).order("name"),
    canManageTeam ? supabase.from("organization_memberships").select("user_id,role,is_active").eq("organization_id", org) : bos,
    canManageTeam ? supabase.from("organization_invitations").select("id,email,role,status,created_at,expires_at,error_message").eq("organization_id", org).in("status", [...OKUNAN_DAVET_DURUMLARI]) : bos,
    hareketGorur ? supabase.from("user_presence").select("user_id,last_seen_at").eq("organization_id", org) : bos,
    gizlilikSuz ? supabase.from("hr_confidentiality_agreements").select("employee_id,status").eq("organization_id", org) : bos,
  ]);
  /* Sözleşmeler okunamazsa süzgeç herkesi "eksik" gösterirdi (genel bakıştaki tuzağın aynısı): fırlat. */
  if (gR.error) throw new Error("Gizlilik sözleşmeleri okunamadı: " + gR.error.message);
  const gizlilikEksik = gizlilikSuz ? gizlilikDurumu((gR.data ?? []) as { employee_id: string; status: string }[]).eksikMi : null;
  if (eR.error) throw new Error("Personeller okunamadı: " + eR.error.message);
  if (dR.error) throw new Error("Departmanlar okunamadı: " + dR.error.message);
  /* Üyelik/davet okunamazsa herkes "erişimsiz" görünür ve yönetici ikinci daveti gönderir: fırlat (eski sayfanın kuralı). */
  const yan = mR.error ?? iR.error ?? vR.error;
  if (yan) throw new Error("Ekip bilgileri okunamadı: " + yan.message);

  const employees = (eR.data ?? []) as Employee[];
  const departments = (dR.data ?? []) as Department[];
  const depAdi = new Map(departments.map((d) => [d.id, d.name]));
  const uye = new Map(((mR.data ?? []) as Member[]).map((m) => [m.user_id, m]));
  const uyelikAcik = new Map([...uye].map(([k, m]) => [k, m.is_active]));
  /* Tümü: iki eksikten BİRİ (birleşim) — Genel Bakış'taki "Tümü" sekmesinin benzersiz kişi kümesi. */
  const eksikMi = (e: Employee) => {
    const er = (eksik === "erisim" || eksik === "tumu") && erisimEksikMi(e, uyelikAcik);
    const gz = (eksik === "gizlilik" || eksik === "tumu") && Boolean(gizlilikEksik?.(e));
    return er || gz;
  };
  const davetler = davetleriAyir((iR.data ?? []) as Invitation[], simdi());
  const davetEposta = new Map(davetler.bekleyen.map((d) => [d.email.toLowerCase(), d]));
  const sinir = Date.now() - 2 * 60 * 1000;
  const cevrimici = new Set(((vR.data ?? []) as { user_id: string; last_seen_at: string }[]).filter((v) => Date.parse(v.last_seen_at) >= sinir).map((v) => v.user_id));

  /*
    SÜTUNLAR CRM TABLOLARININ SİSTEMİNDEN (16.12.2026): katalog
    lib/tablo-tercihleri.ts → ik_personel, kullanıcıya göre (Panel erişimi
    hr.ekip.yonet, oturum sütunları hr.oturum.gor ister); tercih
    panel_tablo_tercihleri'nden, katalogla kesiştirilerek. Başlıkta sağ
    tık / uzun basma / Enter–Shift+F10 menüsü, sürükleyerek taşıma ve
    genişlik CRM'deki bileşenlerle (TabloSutunlari, TabloBasligi).
    Eskiden sütunlar burada sabit bir listeydi.
  */
  const katalog = kullaniciKatalogu("ik_personel", null, izin);
  const tercih = await tabloTercihiOku({ supabase, membership, userId }, "ik_personel", katalog);
  const sutunlar = gorunurSutunlar(katalog, tercih);
  const siralama: Siralama | null = siralamaCoz(sutunlar, p.sirala, p.yon);
  /*
    OTURUM SÜTUNLARI: veri yalnız yetki VARSA ve en az bir oturum sütunu
    GÖRÜNÜYORSA okunur (yetkisizin kataloğunda bu sütunlar hiç yok; sunucu
    işlemi personelleriYukle de bu bağlamdan geçiyor). Okuma ve hesap
    Personel Oturumları'nın kendisi (oturum-verisi.ts + personelOzeti):
    durum ve "Bugünkü açık oturum süresi" bugüne göre, örtüşen oturumlar
    bir kez; son giriş / son görülme / son çıkış son 30 günden (daha
    eskisi "Son 30 günde yok" yazar — kurumun bütün geçmişini her
    açılışta okumamak için).
  */
  const OTURUM_SUTUNLARI = ["oturumDurumu", "sonGiris", "sonGorulme", "sonCikis", "bugunSure"];
  const oturumGorur = izin("hr.oturum.gor") && sutunlar.some((s) => OTURUM_SUTUNLARI.includes(s.anahtar));
  const an = new Date(simdi());
  const bugun = todayInIstanbul(an);
  const bugunBas = istanbulMidnight(bugun);
  const oturumSatirlari: OturumSatiri[] = oturumGorur ? await oturumlariOku(supabase, org, new Date(bugunBas.getTime() - 30 * 86_400_000), an) : [];
  const kisininOturumlari = kisiyeGore(oturumSatirlari);
  const ozetCache = new Map<string, PersonelOzeti>();
  const oturumOzeti = (kullanici: string) => {
    let o = ozetCache.get(kullanici);
    if (!o) { o = personelOzeti(kisininOturumlari.get(kullanici) ?? [], { alt: bugunBas, ust: an }, bugunBas, an); ozetCache.set(kullanici, o); }
    return o;
  };
  /* Son giriş / görülme bugünün aralığından değil 30 günden: ayrı özet (süre bugüne kırpılı olanda). */
  const genisCache = new Map<string, PersonelOzeti>();
  const genisOzet = (kullanici: string) => {
    let o = genisCache.get(kullanici);
    if (!o) { o = personelOzeti(kisininOturumlari.get(kullanici) ?? [], { alt: new Date(bugunBas.getTime() - 30 * 86_400_000), ust: an }, bugunBas, an); genisCache.set(kullanici, o); }
    return o;
  };
  const aranan = p.arama.trim().toLocaleLowerCase("tr-TR");
  const gorunen = employees.filter((e) =>
    (!p.durum || (p.durum === "pasif" ? pasifMi(e) : e.employment_status === p.durum)) &&
    (!p.departman || (p.departman === DEPARTMANSIZ ? !e.department_id || !depAdi.has(e.department_id) : e.department_id === p.departman)) &&
    (!eksik || eksikMi(e)) &&
    (!aranan || [e.full_name, e.job_title, e.email, e.phone, e.employee_no].filter(Boolean).join(" ").toLocaleLowerCase("tr-TR").includes(aranan)));
  if (siralama) {
    const deger = (e: Employee) => siralama.kolon === "departman" ? (e.department_id ? depAdi.get(e.department_id) ?? "" : "")
      : siralama.kolon === "job_title" ? e.job_title ?? "" : siralama.kolon === "employment_status" ? DURUM_ADI[e.employment_status] ?? "" : e.full_name;
    gorunen.sort((a, b) => { const k = deger(a).localeCompare(deger(b), "tr") || a.id.localeCompare(b.id); return siralama.artan ? k : -k; });
  }

  const erisim = (e: Employee): { ad: string; ton: "info" | "neutral" | "warning"; ipucu?: string } => {
    const m = e.user_id ? uye.get(e.user_id) : undefined;
    if (m) return m.is_active ? { ad: "Var", ton: "info", ipucu: roleNames[m.role] ?? m.role } : { ad: "Kapalı", ton: "neutral" };
    if (e.email && davetEposta.has(e.email.toLowerCase())) return { ad: "Davet bekliyor", ton: "warning" };
    return { ad: "Yok", ton: "neutral" };
  };

  const ilkOturumSutunu = sutunlar.find((s) => OTURUM_SUTUNLARI.includes(s.anahtar))?.anahtar;
  /* Oturum hücreleri: panel hesabı yoksa hepsinde "Panel hesabı yok"; çıkışta normal çıkış ile tahmini kapanış ayrı. */
  function oturumHucreleri(e: Employee): Record<string, ReactNode> {
    if (!e.user_id) {
      /* Bilgi görünen İLK oturum sütununda bir kez; ötekilerde "—" (aynı ipucuyla). Eskiden (önizleme
         kabulünde) beş hücrede de yazıyordu: satır kalabalıklaşıyor, dar sütunda kesiliyordu. */
      const yok = (anahtar: string, ad: string) => (
        <td data-label={ad} className="ik-oturum-hucre" data-hesapsiz="" title="Panel hesabı yok">
          <span className="crm-table-sub">{anahtar === ilkOturumSutunu ? "Panel hesabı yok" : "—"}</span>
        </td>
      );
      return { oturumDurumu: yok("oturumDurumu", "Oturum durumu"), sonGiris: yok("sonGiris", "Son giriş"), sonGorulme: yok("sonGorulme", "Son görülme"), sonCikis: yok("sonCikis", "Son çıkış"), bugunSure: yok("bugunSure", "Bugünkü açık oturum süresi") };
    }
    const o = oturumOzeti(e.user_id);
    const g = genisOzet(e.user_id);
    const k = g.sonKapanis;
    const yok30 = <span className="crm-table-sub">Son 30 günde yok</span>;
    const cikis = !k ? yok30
      : k.tur === "acik" ? <span className="crm-table-sub">Oturum açık</span>
      : k.tur === "kesildi" ? <><span className="crm-table-title">{tarihSaatYaz(k.tahminiKapanis, bugun)}</span><span className="crm-table-sub">Tahmini kapanış · kesin çıkış kaydı yok</span></>
      : <><span className="crm-table-title">{tarihSaatYaz(k.zaman, bugun)}</span><span className="crm-table-sub">{k.tur === "cikis" ? "Çıkış yap" : "Çalışma alanı değişti"}</span></>;
    return {
      oturumDurumu: <td data-label="Oturum durumu" className="ik-oturum-hucre"><DurumEtiketi ton={OTURUM_TONU[o.durum]}>{PERSONEL_DURUM_ADI[o.durum]}</DurumEtiketi></td>,
      sonGiris: <td data-label="Son giriş" className="ik-oturum-hucre">{g.sonGiris ? <span className="crm-table-title">{tarihSaatYaz(g.sonGiris, bugun)}</span> : yok30}</td>,
      sonGorulme: <td data-label="Son görülme" className="ik-oturum-hucre">{g.sonEtkinlik ? <span className="crm-table-title">{tarihSaatYaz(g.sonEtkinlik, bugun)}</span> : yok30}</td>,
      sonCikis: <td data-label="Son çıkış" className="ik-oturum-hucre" data-kapanis={k?.tur}>{cikis}</td>,
      bugunSure: (
        <td data-label="Bugünkü açık oturum süresi" className="ik-oturum-hucre">
          <span className="crm-table-title">{sureYazisi(o.acikOturumSuresiMs)}</span>
          {o.hamToplamMs > o.acikOturumSuresiMs ? <span className="crm-table-sub" title="Aynı anda açık oturumlar bir kez sayıldı">Örtüşme bir kez sayıldı</span> : null}
        </td>
      ),
    };
  }

  /* Telefonda başlık (ve sütun menüsü) yok, CRM'deki gibi kart: Oturum durumu sütunu açıksa kartta da bir işaret. */
  const oturumKartta = oturumGorur && sutunlar.some((s) => s.anahtar === "oturumDurumu");
  function oturumIsareti(e: Employee): { metin: string; ton: "basari" | "uyari" | "bilgi" | "sessiz" } | null {
    if (!oturumKartta) return null;
    if (!e.user_id) return { metin: "Panel hesabı yok", ton: "sessiz" };
    const d = oturumOzeti(e.user_id).durum;
    return { metin: PERSONEL_DURUM_ADI[d], ton: d === "acik" ? "basari" : d === "girmedi" ? "uyari" : "sessiz" };
  }

  function satir(e: Employee): ReactNode {
    const dep = e.department_id ? depAdi.get(e.department_id) ?? null : null;
    const er = canManageTeam ? erisim(e) : null;
    const online = !!e.user_id && cevrimici.has(e.user_id);
    const hucreler: Record<string, ReactNode> = {
      personel: (
        <td data-label="Personel">
          <Link className="crm-row-link ek-kisi" href={`/panel/hr/${e.id}`} data-tam-sayfa="" aria-label={`${e.full_name} detayını aç`}>
            <span className="ek-avatar" aria-hidden="true">{basHarfler(e.full_name)}{online ? <i className="ek-nokta" /> : null}</span>
            <span className="ek-kisi-metin">
              <span className="crm-table-title" title={e.full_name}>{e.full_name}{online ? <span className="ek-gizli"> · çevrimiçi</span> : null}</span>
              <span className="crm-table-sub" title={e.email ?? undefined}>{e.email || "E-posta yok"}</span>
            </span>
          </Link>
        </td>
      ),
      departman: <td data-label="Departman">{dep ? <span className="crm-table-title">{dep}</span> : <span className="crm-table-sub">Departmansız</span>}</td>,
      gorev: <td data-label="Pozisyon">{e.job_title ? <span className="crm-table-title">{e.job_title}</span> : <span className="crm-table-sub">—</span>}</td>,
      erisim: er ? <td data-label="Panel erişimi"><span title={er.ipucu}><DurumEtiketi ton={er.ton}>{er.ad}</DurumEtiketi></span></td> : null,
      durum: <td data-label="Çalışma durumu"><DurumEtiketi ton={DURUM_TONU[e.employment_status] ?? "neutral"}>{DURUM_ADI[e.employment_status] ?? e.employment_status}</DurumEtiketi></td>,
      ...(oturumGorur ? oturumHucreleri(e) : {}),
    };
    return (
      <tr key={e.id} className={pasifMi(e) ? "is-pasif" : undefined}>
        {sutunlar.map((s) => <Fragment key={s.anahtar}>{hucreler[s.anahtar] ?? <td data-label={s.ad} />}</Fragment>)}
        <td className="crm-table-actions">
          {/* CRM/Operasyon'daki satır menüsü: "Detayı aç" satır tıklamasıyla aynı tam sayfaya, dönüş kaydını yazarak. */}
          <KayitMenusu kayit={{ tur: "finans", id: e.id, no: e.full_name, musteri: e.full_name, konu: e.job_title ?? "", detay: `/panel/hr/${e.id}`, talepId: "" }}
            eylemler={[
              { anahtar: "ac", etiket: "Detayı aç", ton: "normal", tamSayfa: true },
              ...(primGorur ? [{ anahtar: "prim", etiket: "Prim hesabı", ton: "normal" as const, href: `/panel/hr/${e.id}?sekme=ucret`, tamSayfa: true }] : []),
            ]} />
        </td>
        <MobilSatir href={`/panel/hr/${e.id}`} tamSayfa baslik={e.full_name}
          durum={e.employment_status === "active" ? null : { etiket: DURUM_ADI[e.employment_status] ?? e.employment_status, ton: DURUM_TONU[e.employment_status] ?? "neutral" }}
          alt={[e.job_title || "Pozisyon belirtilmedi", dep ?? "Departmansız"]}
          isaretler={[online ? { metin: "Çevrimiçi", ton: "basari" } : null, er ? { metin: `Panel erişimi: ${er.ad}`, ton: er.ton === "warning" ? "uyari" : er.ton === "info" ? "bilgi" : "sessiz" } : null, oturumIsareti(e)]} />
      </tr>
    );
  }

  return { canManageTeam, hareketGorur, sozlesmeGorur, eksik, employees, departments, davetler, katalog, tercih, sutunlar, siralama, gorunen, satir, cevrimiciSayisi: employees.filter((e) => e.user_id && cevrimici.has(e.user_id)).length };
}

export type PersonelBaglami = Awaited<ReturnType<typeof personelListesiBaglami>>;

export function personelGrubu(b: PersonelBaglami, baslangic: number) {
  const [bas, son] = grupAraligi(baslangic);
  const dilim = b.gorunen.slice(bas, son + 1);
  return { satirlar: dilim.map((e) => ({ id: e.id, satir: b.satir(e) })), devam: devamVarMi(b.gorunen.length, bas, dilim.length) };
}
