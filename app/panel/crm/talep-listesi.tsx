// Liste bağlantıları tembel önyüklemeli: sayfa açılınca 60+ istek gitmesin (tembel-baglanti.tsx).
import { TakipHucresi, takipIsareti } from "./takip/takip-bilesenleri";
import { sonrakiTakipler } from "./takip/takip-sunucu";
import { simdi as simdiAn } from "./../os/genel-bakis";
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { TabloBasligi } from "./tablo/tablo-basligi";
import { TabloSutunlari } from "./tablo/tablo-sutunlari";
import { tabloTercihiOku } from "./tablo/tablo-tercih-sunucu";
import { TABLO_SUTUNLARI, gorunurSutunlar, kullaniciKatalogu, siralamaCoz, sonrakiSiralama } from "@/lib/tablo-tercihleri";
import { Fragment, type ReactNode } from "react";
import { AnHucresi, EkHucre, SonTemasHucresi } from "./tablo/ek-hucreler";
import { personelAdlari, yorumOzetleri } from "./tablo/liste-ek-veri";
import { statusTone } from "@/lib/status-tone";
import { fetchLastContacts } from "./last-contact";
import { CustomerCell, DateCell, MobilSatir, RepresentativeCell, ServiceCell, TalepKonusuCell, kisaTarih } from "./table-cells";
import { headers } from "next/headers";
import { hostFromHeaders, isManagementHost } from "@/lib/site/host-rules";
import { talepKonusu } from "@/lib/talep-konusu";
import { OtomatikSecim } from "./otomatik-secim";
import { IstatistikKarti, degisimYazisi, type IstatistikKutusu } from "./istatistik-karti";
import { IstatistikSeridi } from "./istatistik-seridi";
import { ListeSuzgeci, temsilciSecenekleri } from "./liste-suzgeci";
import { oran } from "@/lib/liste-istatistik";
import { aramaDeseni, telefonAnahtari } from "@/lib/liste-arama";
import { aralikDisiMi } from "@/lib/liste-sayfalama";
import { devamVarMi, grupAraligi } from "@/lib/sonsuz-liste";
import { SonsuzSatirlar, type SonsuzSonuc } from "./tablo/sonsuz-satirlar";
import { talepleriYukle } from "./liste-actions";
import { formatPersonName } from "@/lib/format-name";
import { getPanelContext } from "@/lib/panel-context";
import { PanelDrawer } from "../components/panel-drawer";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "../components/ui/os5-bilesenler.css";
import { MusteriSorgulaDugmesi, TALEP_CEKMECESI_OLAYI, TalepCekmecesi } from "./talep-cekmecesi";
import { TalepCekmecesiKonsol } from "./talep-cekmecesi-konsol";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { akisVerisiOku } from "@/lib/is-akisi-oku";
import { formSecenekleri } from "@/lib/hizmet-turleri";
import { requestStageNames } from "./request-status";
import { TALEP_ACIK_ASAMALARI, TALEP_SERIT_ADI, talepSeridi } from "@/lib/talep-asamalari";
import { EmptyNewRequestButton } from "./empty-new-request";
import { PostadanTalep } from "./postadan-talep";
import "./crm.css";
import "./request-page.css";
import "./kayit-detay/kayit-detay.css";
/* Talepler pilotu (30.11.2026): kompakt kontroller, yalnızca müşteri panelinde. */
import "./talep-kontrolleri.css";
/* Ortak CRM liste stilleri: sekmeler, aşama şeridi, süzgeç, sıkı satırlar (Talepler, Teklifler, Sözleşmeler; üçü de kendisi yüklüyor). */
import "./crm-liste.css";
import { SatirTiklama } from "./satir-tiklama";
import { SeritKaydirma } from "./serit-kaydirma";
import { modulGerek } from "@/lib/modul-kapisi";
import { KayitMenusu } from "./kayit-menusu/kayit-menusu";
import { KayitIslemleri, TUM_KAYIT_EYLEMLERI } from "./kayit-menusu/kayit-islemleri";
import type { SatirMenusu } from "./kayit-menusu/tipler";
import { talepEylemleri } from "@/lib/crm-kayit-eylemleri";
import { teklifKapsamiVarsayilani } from "@/lib/teklif-kapsami";
import { gunEkle } from "@/lib/crm-takip";
import { todayInIstanbul } from "@/lib/istanbul-date";

/*
  TALEPLER LİSTESİ (2026-10): ekip listesiyle aynı kalıp. Üstte başlık,
  "Müşteri sorgula" ve "Yeni talep"; altında aşama şeridi (her sayı o
  aşamaya süzer); solda talep tablosu, sağda istatistikler (son 30 gün,
  dönüşüm, hizmet türü ve kaynak dağılımı).

  Eskiden dört sayaç kutusu, ayrı bir süzgeç kartı ("Filtrele" /
  "Temizle") ve sekiz sütunlu tablo alt alta duruyordu. Süzgeç artık
  listenin üstünde tek satır (durum, temsilci, arama).
*/

/*
  SAYFA GÖVDESİ AYRI MODÜLDE (08.12.2026, kaydırdıkça yükleme). Eskiden
  bu dosya page.tsx'ti ve liste sayfa numarasıyla geziliyordu. Sonraki
  gruplar sunucu işlemiyle (liste-actions.tsx) geliyor ve ilk grupla AYNI
  süzgeçten, sıralamadan ve satır çiziminden geçmeli; bu yüzden gövde tek
  işlevde, iki kipte: sayfa (bütün ekran) ve grup (yalnızca satırlar —
  şerit sayıları ve istatistikler okunmuyor).
*/
export type TalepParametreleri = {
  arama?: string;
  durum?: string;
  temsilci?: string;
  sayfa?: string;
  /* Başlıktan sıralama (02.12.2026): sütun anahtarı ve yön; kolon adı katalogdan. */
  sirala?: string;
  yon?: string;
};
/** Süzgeç, arama ve sıralama: listenin baştan yüklenmesini bunlar belirler. */
export const TALEP_LISTE_DEGISKENLERI = ["arama", "durum", "temsilci", "sirala", "yon"] as const;
export function talepListeParametreleri(p: Record<string, unknown>): TalepParametreleri {
  const sonuc: Record<string, string> = {};
  for (const ad of TALEP_LISTE_DEGISKENLERI) if (typeof p[ad] === "string" && p[ad]) sonuc[ad] = (p[ad] as string).slice(0, 200);
  return sonuc;
}
type Details = {
  service_type?: string;
  academic_level?: string;
  university?: string;
  department?: string;
  language?: string;
  scope?: string;
};
/* Görünümün satırı: fırsat + arama alanları (telefon anahtarı, hizmet
   türü, temsilci adı), hepsi düz. Görünümdeki `son_yorum_at` burada
   YOK — aşağıdaki SUTUNLAR listesine de bilerek alınmadı. */
type TalepSatiri = {
  id: string;
  telefon_rakamlari: string | null;
  hizmet_turu: string | null;
  temsilci_adi: string | null;
  title: string;
  customer_name: string;
  contact_email: string | null;
  contact_phone: string | null;
  stage: string;
  estimated_value: number;
  expected_close_date: string | null;
  source: string | null;
  notes: string | null;
  request_details: Details | null;
  assigned_employee_id: string | null;
  /** Arşiv sebebi; listede durum rozetinin altında görünür. */
  lost_reason: string | null;
  created_at: string;
  /* Satışçı listesinden kaldırdı (20261022135951); yalnızca yöneticiye gelir. */
  birakildi_at: string | null;
  birakma_sebebi: string | null;
  birakan_adi: string | null;
};

/*
  SÜTUNLAR SAYILI, `*` DEĞİL.

  Görünümdeki `son_yorum_at` bir yan sorgudan geliyor ve bu listede
  gösterilmiyor: son temas bilgisi yorumun GÖVDESİNİ ve yazarını da
  istediği için zaten ayrıca okunuyor (fetchLastContacts, yalnızca bu
  sayfadaki kayıtlar için). `*` ile okurken yan sorgu süzgece uyan her
  satır için işliyordu — sütun istenmeyince Postgres yan sorguyu
  tamamen atıyor (400 talep × 50 yorum: 4,9 ms → 2,4 ms, yorum
  tablosuna hiç gidilmiyor). Buraya yeni sütun eklerken listeye de
  ekleyin; `*`'a dönmek yan sorguyu geri getirir.
*/
const SUTUNLAR = [
  "id", "title", "customer_name", "contact_email", "contact_phone",
  "telefon_rakamlari", "hizmet_turu", "temsilci_adi", "stage",
  "estimated_value", "expected_close_date", "source", "notes",
  "request_details", "assigned_employee_id", "lost_reason", "created_at",
  // Sıralama sütunu SEÇİMDE de olmalı: liste işlevden (crm_talep_suz) okununca
  // seçilmeyen sütuna göre sıralama PostgREST'te hata veriyor.
  "updated_at",
  // Satışçının listesinden kaldırdığı talep: yöneticiye kırmızı uyarı (20261022135951).
  "birakildi_at", "birakma_sebebi", "birakan_adi",
].join(",");
type SalesRepresentative = {
  id: string;
  full_name: string;
  job_title: string | null;
  user_id: string | null;
};
/** Teklife ya da ötesine geçmiş talepler: dönüşüm oranının payı. */
const ILERLEYEN = new Set(["proposal", "contract", "won"]);
const clean = (v?: string) => (v ?? "").trim().slice(0, 100);
/*
  Aktif = açık talep aşamaları; kural lib/talep-asamalari.ts'te
  (TALEP_ACIK_ASAMALARI). Eskiden burada sabit ["lead","qualified"]
  vardı ve akademik kurumun Ön inceleme, Akademik değerlendirme ve
  Teklif hazır aşamaları listeden, sayaçtan ve şeritten düşüyordu.
*/
const active = new Set<string>(TALEP_ACIK_ASAMALARI);
export async function talepSayfasi(p: TalepParametreleri): Promise<ReactNode> {
  return (await talepListesi(p, null)) as ReactNode;
}
export async function talepGrubu(p: TalepParametreleri, baslangic: number): Promise<SonsuzSonuc> {
  return (await talepListesi(talepListeParametreleri(p), baslangic)) as SonsuzSonuc;
}

async function talepListesi(parametreler: TalepParametreleri, parca: number | null): Promise<ReactNode | SonsuzSonuc> {
  /* Grup kipi: yalnızca satırlar (şerit ve istatistik okunmuyor). */
  const satirModu = parca !== null;
  const { arama, durum, temsilci, sirala, yon } = parametreler;
  /*
    Talep konusu sütunu yalnızca MÜŞTERİ panelinde (30.11.2026, onaylı
    AkademikMerkez CRM mockup'ı). Bu sayfa kurucu konsolunda da (Arvo'nun
    kendi CRM'i) çiziliyor ve konsol bu çalışmanın kapsamı dışında:
    orada sütunlar olduğu gibi (hizmet türü) kalıyor.
  */
  const konuSutunu = !isManagementHost(hostFromHeaders(await headers()));
  const search = clean(arama).toLocaleLowerCase("tr-TR");
  const selected = clean(durum);
  const selectedRepresentative = clean(temsilci);
  const { supabase, membership, modules, izin, userId } = await getPanelContext();
  /*
    SÜTUNLAR VE SIRALAMA (02.12.2026). Katalog kullanıcının görebildiği
    sütunlar: müşteri panelinde konu sütunu var, ayrı hizmet sütunu yok
    (hizmet konunun alt satırında); konsolda tersi. Sıralama sayfalamadan
    ÖNCE, süzgece uyan bütün taleplere uygulanıyor (aşağıdaki sorgu).
  */
  const sutunKatalogu = kullaniciKatalogu("crm_talepler", TABLO_SUTUNLARI.crm_talepler.map((x) => x.anahtar).filter((a) => a !== (konuSutunu ? "hizmet" : "konu")), izin);
  const siralama = siralamaCoz(sutunKatalogu, sirala, yon);
  const canAssign = izin("crm.kayit.ata");
  const sorgulayabilir = izin("crm.musteri.sorgula");
  modulGerek(modules, "crm");
  /*
    LİSTE SUNUCUDA SÜZÜLÜYOR (11.10.2026). Dört büyük listenin
    sonuncusu; talep tablosu en çok büyüyeni, her gelen istek bir
    satır. Eskiden kurumun bütün kayıtları çekilip bellekte
    süzülüyordu: arama, aşama, temsilci, şerit sayıları ve kartın altı
    sayısı hep o diziden.

    crm_talep_liste arama için gerekenleri düz veriyor (telefon
    anahtarı, hizmet türü, temsilci adı); kart da
    crm_talep_istatistikleri'nden. Aşama kümeleri işleve PARAMETRE
    olarak gidiyor — kural burada yaşıyor, SQL'e kopyalanmadı.
  */
  const desen = aramaDeseni(arama ?? "");
  const telefon = telefonAnahtari(arama ?? "");

  /*
    SÜZGEÇ TEK TANIMDA (20261013141922): arama ve temsilci süzgeci
    veritabanında (crm_talep_suz). Liste bu işlevden okunuyor, şerit
    sayıları (crm_talep_serit) AYNI işlevin üstünden tek çağrıda —
    AGENTS.md: şerit listeyle aynı süzgeçten. Eskiden süzgeç burada
    PostgREST zinciri olarak kuruluyor, şeridin her aşaması için ayrı
    bir sayım isteği gidiyordu (sayfa başına 8 istek).
  */
  const suzgecParametreleri = {
    p_org: membership.organization_id,
    p_desen: desen,
    p_telefon: telefon,
    p_temsilci: selectedRepresentative || null,
  };
  const suzulmus = () => supabase.rpc("crm_talep_suz", suzgecParametreleri, { count: "exact" }).select(SUTUNLAR);

  /* Aşama süzgeci: "tumu" hepsi, seçili aşama tek, boşsa aktifler. */
  const asamaSuzgeci = (q: ReturnType<typeof suzulmus>) =>
    selected === "tumu" ? q
    : selected ? q.eq("stage", selected)
    : q.in("stage", [...active]);


  // Talep formunun hizmet türleri (Ayarlar → Hizmet türleri); listeyle birlikte okunuyor.
  const hizmetTurleriSozu = kurumHizmetTurleri(supabase, membership.organization_id);
  // Yayımlanmış akışlar ve hizmet alanları (Yeni iş formuyla aynı okuma; lib/is-akisi-oku).
  const akisVerisiSozu = akisVerisiOku(supabase, membership.organization_id);
  const [
    { data, error, count: suzgecSayisi },
    { data: stages, error: stageError },
    { data: employeeData, error: employeeError },
    // hata-tamam: süzgeç listesindeki hizmet türü ADLARI; düşerse süzgeç
    // kısalır, talep sayıları ve liste etkilenmez.
    { data: turData },
    { data: ozetVerisi, error: ozetHatasi },
    { data: seritVerisi, error: seritHatasi },
  ] = await Promise.all([
    (siralama
      ? asamaSuzgeci(suzulmus()).order(siralama.kolon, { ascending: siralama.artan, nullsFirst: false }).order("updated_at", { ascending: false })
      : asamaSuzgeci(suzulmus()).order("updated_at", { ascending: false }))
      /* Son anahtar kimlik: eşit değerli satırların sırası sorgudan sorguya değişmesin, gruplar arasında satır kaybolmasın ya da yinelenmesin. */
      .order("id", { ascending: true })
      .range(...grupAraligi(parca ?? 0)),
    supabase
      .from("organization_crm_stages")
      .select("code,name")
      .eq("organization_id", membership.organization_id)
      .eq("is_active", true),
    supabase
      .from("hr_employees")
      .select("id,full_name,job_title,user_id")
      .eq("organization_id", membership.organization_id)
      .eq("employment_status", "active")
      .eq("can_receive_sales_requests", true)
      .order("full_name"),
    // Çalışma türleri ("Yeni talep" formundaki seçim) aynı adımda.
    supabase
      .from("organization_step_template_sets")
      // "*": hizmet_turleri (20261013104639) migration'dan önce yoksa sorgu düşmesin.
      .select("*")
      .eq("organization_id", membership.organization_id)
      .eq("is_active", true)
      .order("sort_order")
      .order("code"),
    /* Kart süzgeçten bağımsız (kurumun tamamı); aşama kümeleri
       buradan gidiyor. */
    satirModu ? Promise.resolve({ data: null, error: null }) : supabase.rpc("crm_talep_istatistikleri", {
      p_organization_id: membership.organization_id,
      p_aktif: [...active],
      p_ilerleyen: [...ILERLEYEN],
    }),
    satirModu ? Promise.resolve({ data: null, error: null }) : supabase.rpc("crm_talep_serit", suzgecParametreleri),
  ]);
  /* Aralık dışı (liste arada kısaldı): hata değil, liste bitti. */
  const aralikDisi = aralikDisiMi(error);
  if (aralikDisi && satirModu) return { satirlar: [], devam: false };
  if (error && !aralikDisi) throw new Error("Talepler okunamadı: " + error.message);
  if (stageError)
    throw new Error("Talep ayarları okunamadı: " + stageError.message);
  if (employeeError)
    throw new Error("Satış temsilcileri okunamadı: " + employeeError.message);
  if (ozetHatasi) throw new Error("Talep istatistikleri okunamadı: " + ozetHatasi.message);
  if (seritHatasi) throw new Error("Talep sayıları okunamadı: " + seritHatasi.message);
  const representatives = (employeeData ?? []) as SalesRepresentative[];
  const representativeMap = new Map(
    representatives.map((item) => [item.id, item.full_name]),
  );
  /*
    "Listemden kaldır" yalnızca talebin KENDİSİNE atandığı satışçıya ve
    açık talepte (veritabanı da aynı kuralı uyguluyor: crm_talebi_birak).
  */
  const benimPersonelId = representatives.find((item) => item.user_id === userId)?.id ?? null;
  const birakabilir = (item: TalepSatiri) =>
    izin("crm.talep.birak") && Boolean(benimPersonelId) && item.assigned_employee_id === benimPersonelId
    && !item.birakildi_at && !["lost", "won", "completed"].includes(item.stage);
  const academicMode = (stages ?? []).some((s) => s.code === "academic_review");
  const calismaTurleri = ((turData ?? []) as { code: string; name: string; is_default: boolean; hizmet_turleri?: string[] | null }[])
    .map((t) => ({ code: t.code, name: t.name, is_default: t.is_default, hizmet_turleri: t.hizmet_turleri ?? [] }));
  const hizmetTurleri = formSecenekleri((await hizmetTurleriSozu).liste);
  const akisVerisi = await akisVerisiSozu;

  const rows = (aralikDisi ? [] : data ?? []) as unknown as TalepSatiri[];
  const devam = devamVarMi(satirModu ? null : suzgecSayisi, parca ?? 0, rows.length);
  /* Şerit sayıları: arama ve temsilci süzgeciyle aynı kümeden, aşama
     süzgecinden bağımsız. */
  const seritSayilari = (seritVerisi ?? {}) as Record<string, number>;
  const counts = (code: string) => Number(seritSayilari[code] ?? 0);

  /* Son temas yalnızca BU SAYFADAKİ kayıtlar için: eskiden aktif
     taleplerin tamamı için okunuyordu ("notsuz" sayacı onu istiyordu),
     o sayı artık veritabanından geliyor. */
  const lastContacts = await fetchLastContacts(
    supabase,
    membership.organization_id,
    rows.map((item) => item.id),
  );
  /* Sonraki takip (02.12.2026): bu sayfadaki kayıtların en yakın açık
     hatırlatıcısı, kullanıcının oturumuyla (takip/takip-sunucu.ts). */
  const takipler = await sonrakiTakipler(supabase, membership.organization_id, "talep", rows.map((item) => item.id));
  const takipAni = new Date(simdiAn());
  /* Sütun tercihi (02.12.2026): çalışan + kurum + tablo; yalnızca bu kullanıcının görebildiği sütunlar (lib/tablo-tercihleri.ts). */
  const sutunTercihi = await tabloTercihiOku({ supabase, membership, userId }, "crm_talepler", sutunKatalogu);
  const gorunen = gorunurSutunlar(sutunKatalogu, sutunTercihi);
  const gorunur = (anahtar: string) => gorunen.some((x) => x.anahtar === anahtar);
  /* Eklenebilir sütunların verisi yalnızca sütun açıksa ve yalnızca bu sayfanın talepleri için. */
  const [yorumlar, takipSorumlulari] = await Promise.all([
    gorunur("yorum") || gorunur("sonYazan") ? yorumOzetleri(supabase, membership.organization_id, rows.map((item) => item.id)) : Promise.resolve(new Map()),
    gorunur("takipSorumlu") ? personelAdlari(supabase, membership.organization_id, [...takipler.values()].map((x) => x.employee_id)) : Promise.resolve(new Map<string, string>()),
  ]);
  /*
    DİŞLİ MENÜSÜ (02.12.2026): her satırın işlemleri durumuna ve
    yetkiye göre (lib/crm-kayit-eylemleri.ts); çekmeceler liste başına
    bir kez kuruluyor (kayit-menusu/kayit-islemleri.tsx). "Listemden
    kaldır" eskiden satırda ayrı bir düğmeydi, artık menüde.
  */
  const menuler = new Map<string, SatirMenusu>(rows.map((item) => {
    const temsilciAdi = item.assigned_employee_id ? (representativeMap.get(item.assigned_employee_id) ?? item.temsilci_adi ?? "Pasif personel") : null;
    return [item.id, {
      kayit: {
        tur: "talep", id: item.id, no: `TLP-${item.id.slice(0, 8).toUpperCase()}`,
        musteri: formatPersonName(item.customer_name) || item.customer_name, konu: item.title,
        detay: `/panel/crm/requests/${item.id}`, talepId: item.id,
        temsilciId: item.assigned_employee_id, temsilciAdi,
        kapsam: teklifKapsamiVarsayilani(item.request_details), birakmaSebebi: item.birakma_sebebi,
      },
      eylemler: talepEylemleri({ stage: item.stage, atanmisMi: Boolean(item.assigned_employee_id), birakabilir: birakabilir(item) }, izin),
    }];
  }));
  // Boş liste: hiç kayıt yok mu, yoksa arama/filtre mi eşleşmedi?
  const filtered = Boolean(search || selectedRepresentative || (selected && selected !== "tumu"));
  /*
    Adres yardımcısı: bir süzgeci değiştirirken diğerleri korunur.
    Kullanıcı daraltılmış bir listeden aşama sayısına tıklayınca aramasını
    kaybetmesin (eski sayaç bağlantılarının kuralı). Süzgeç değişince
    sayfa başa dönüyor.
  */
  const adres = (ek: { durum?: string; temsilci?: string; sirala?: string; yon?: string }) => {
    const q = new URLSearchParams();
    const d = ek.durum ?? selected;
    const t = ek.temsilci ?? selectedRepresentative;
    if (arama) q.set("arama", arama);
    if (d) q.set("durum", d);
    if (t) q.set("temsilci", t);
    /* Sıralama süzgeçlerle birlikte taşınır; sıralama değişince sayfa başa döner. */
    const sr = ek.sirala ?? siralama?.anahtar;
    if (sr) { q.set("sirala", sr); q.set("yon", ek.sirala ? (ek.yon ?? "artan") : siralama?.artan ? "artan" : "azalan"); }
    const s = q.toString();
    return s ? `/panel/crm?${s}` : "/panel/crm";
  };

  /*
    İSTATİSTİKLER (sağ kart): kurumun tamamından, süzgeçten bağımsız —
    artık veritabanında sayılıyor (crm_talep_istatistikleri).
  */
  const ozet = (ozetVerisi ?? {}) as {
    toplam?: number; son30?: number; onceki30?: number; ilerleyen?: number; kaybedilen?: number;
    aktif?: number; atanmamis?: number; notsuz?: number; ortalama_yas?: number;
    hizmetler?: { ad: string; adet: number }[];
    kaynaklar?: { ad: string; adet: number }[];
    temsilciler?: string[];
  };
  const sayiAl = (deger: number | null | undefined) => Number(deger ?? 0);
  const son30 = sayiAl(ozet.son30);
  const onceki30 = sayiAl(ozet.onceki30);
  const degisim = onceki30 ? Math.round(((son30 - onceki30) / onceki30) * 100) : null;
  const ilerleyen = sayiAl(ozet.ilerleyen);
  const kaybedilen = sayiAl(ozet.kaybedilen);
  const donusum = oran(ilerleyen, ilerleyen + kaybedilen);
  const aktifSayisi = sayiAl(ozet.aktif);
  const atanmamis = sayiAl(ozet.atanmamis);
  const notsuz = sayiAl(ozet.notsuz);
  const ortalamaYas = sayiAl(ozet.ortalama_yas);
  const hizmetDagilimi = (ozet.hizmetler ?? []).map((satir) => ({ ad: satir.ad, adet: Number(satir.adet) }));
  /* Kaynak adları serbest yazılmış ("INSTAGRAM", "WEB SİTESİ"); ham
     değer veritabanından geliyor, okunur ada burada çevriliyor. */
  const gorunumAdi = selected === "tumu" ? "Tüm kayıtlar" : selected ? TALEP_SERIT_ADI[selected] ?? requestStageNames[selected] ?? selected : "Aktif talepler";
  /* Şerit, liste ve sayaçlarla AYNI kuraldan (talepSeridi): açık grubun
     toplamı Aktif sayısına eşit; arşiv ve teklife geçmiş ayrı grupta. */
  const serit = talepSeridi((stages ?? []).map((s) => s.code as string), seritSayilari);
  /*
    Aşama adı: önce kurumun kendi adı (organization_crm_stages.name),
    yoksa şeridin adı, o da yoksa yedek harita. Eskiden rozet yalnızca
    yedek haritaya bakıyordu ve akademik aşamalarda ham kodu yazıyordu
    ("pre_review") — Aktif'e girene kadar bu aşamalar zaten listede
    görünmediği için fark edilmemişti.
  */
  const kurumAsamaAdi = new Map((stages ?? []).map((s) => [s.code as string, (s as { name?: string }).name ?? ""]));
  const asamaAdi = (kod: string) => kurumAsamaAdi.get(kod) || TALEP_SERIT_ADI[kod] || requestStageNames[kod] || kod;

  /* Dört ana metrik: müşteri panelinde başlığın altındaki şeritte, konsolda sağdaki kartta (aynı değerler). */
  const istatKutulari: IstatistikKutusu[] = [
    { ad: "Son 30 gün", deger: String(son30), alt: degisimYazisi(degisim) ?? "yeni talep", ton: degisim !== null && degisim < 0 ? "uyari" : degisim !== null ? "arti" : undefined },
    { ad: "Teklife dönüşüm", deger: donusum === null ? "—" : `%${donusum}`, alt: `${ilerleyen} ilerledi · ${kaybedilen} arşiv` },
    { ad: "Aktif taleplerin yaşı", deger: `${ortalamaYas} gün`, alt: `ortalama · ${aktifSayisi} aktif` },
    { ad: "Notsuz aktif talep", deger: String(notsuz), alt: "hiç not girilmemiş", ton: notsuz ? "uyari" : undefined },
  ];

  /* talepler-sayfa: Talepler rotasına özel kurallar (talep-kontrolleri.css:
     Talep Girişi, form açıkken listenin daralması); ortak liste stilleri
     main.talepler üzerinden (crm-liste.css). */
  /* Satır çizimi tek yerde: ilk grup ve kaydırdıkça gelenler aynı işlevden. */
  const satirCiz = (item: TalepSatiri) => {
  const d = item.request_details ?? {};
  const ownerName = item.assigned_employee_id
    ? (representativeMap.get(item.assigned_employee_id) ?? "Pasif personel")
    : null;
  const hucreler: Record<string, React.ReactNode> = {
      no: (<td className="crm-table-mono" data-label="No">
        <Link className="crm-row-link" data-tam-sayfa="" href={`/panel/crm/requests/${item.id}`} aria-label={`${formatPersonName(item.customer_name)} talebini aç`}>
          TLP-{item.id.slice(0, 8).toUpperCase()}
        </Link>
      </td>),
      konu: <TalepKonusuCell title={item.title} service={d.service_type} />,
      musteri: <CustomerCell name={item.customer_name} phone={item.contact_phone} email={item.contact_email} href={`/panel/crm/requests/${item.id}`} baglanti="kayit" />,
      hizmet: <ServiceCell service={d.service_type} />,
      temsilci: <RepresentativeCell name={ownerName} />,
      durum: (<td data-label="Durum">
        <span className="status-pill" data-tone={statusTone(item.stage)}>{asamaAdi(item.stage)}</span>
        {/* Arşiv sebebi listede de görünüyor: hepsi aynı
            rozeti taşıyor, neden kapandığını görmek için tek
            tek kayıt açmak gerekiyordu. */}
        {item.stage === "lost" && item.lost_reason ? (
          <small className="crm-liste-sebep" title={item.lost_reason}>{item.lost_reason}</small>
        ) : null}
        {/* Satışçı listesinden kaldırdı: karar yöneticide (arşivle, başkasına ata ya da geri ver). */}
        {item.birakildi_at ? (
          <>
            <span className="crm-alert-chip">{formatPersonName(item.birakan_adi) || "Satışçı"} talebi kaldırdı</span>
            {item.birakma_sebebi ? <small className="crm-liste-sebep crm-birakma-sebebi" title={item.birakma_sebebi}>{item.birakma_sebebi}</small> : null}
          </>
        ) : null}
      </td>),
      teslim: <DateCell label="Teslim" value={item.expected_close_date} />,
      /* Son temas kendi sütunu açıksa takip hücresinde tekrar yazılmaz. */
      takip: <TakipHucresi takip={takipler.get(item.id)} temas={gorunur("sonTemas") ? null : lastContacts.get(item.id)} simdi={takipAni} />,
      yorum: <EkHucre etiket="Yorum sayısı">{yorumlar.get(item.id)?.sayi ?? 0}</EkHucre>,
      sonYazan: <EkHucre etiket="Son yorumu yazan" bos={!yorumlar.get(item.id)}>{yorumlar.get(item.id)?.sonYazan ?? "—"}</EkHucre>,
      kayit: <AnHucresi etiket="Sisteme geliş" an={item.created_at} />,
      takipSorumlu: <EkHucre etiket="Takip sorumlusu" bos={!takipler.get(item.id)}>{takipSorumlulari.get(takipler.get(item.id)?.employee_id ?? "") ?? "—"}</EkHucre>,
      kaynak: <EkHucre etiket="Talep kaynağı" bos={!item.source}>{item.source || "—"}</EkHucre>,
      sonTemas: <SonTemasHucresi temas={lastContacts.get(item.id)} />,
  };
  return (
    <tr key={item.id}>
      {/* Hücreler kullanıcının sütun sırasıyla (tablo/tablo-basligi.tsx ile aynı liste). */}
      {gorunen.map((sutun) => <Fragment key={sutun.anahtar}>{hucreler[sutun.anahtar]}</Fragment>)}
      <td className="crm-table-actions">
        {/* Dişli yalnızca bu kaydın işlem menüsünü açar; satırın geri kalanı kaydı açar (satir-tiklama). */}
        <KayitMenusu {...menuler.get(item.id)!} />
      </td>
      <MobilSatir
        tamSayfa
        href={`/panel/crm/requests/${item.id}`}
        baslik={formatPersonName(item.customer_name) || "—"}
        durum={{ etiket: asamaAdi(item.stage), ton: statusTone(item.stage) }}
        alt={[konuSutunu ? talepKonusu(item.title, d.service_type).konu : (d.service_type?.trim() || "Hizmet belirtilmedi"), ownerName ? formatPersonName(ownerName) : "Atanmamış"]}
        isaretler={[
          { metin: `TLP-${item.id.slice(0, 8).toUpperCase()}`, ton: "sessiz" },
          takipIsareti(takipler.get(item.id), takipAni),
          item.expected_close_date ? { metin: `Teslim ${kisaTarih(item.expected_close_date)}`, ton: "bilgi" } : null,
          item.stage === "lost" && item.lost_reason ? { metin: item.lost_reason, ton: "sessiz" } : null,
          item.birakildi_at ? { metin: `${formatPersonName(item.birakan_adi) || "Satışçı"} kaldırdı: ${item.birakma_sebebi ?? ""}`, ton: "tehlike" } : null,
        ]}
      />
    </tr>
  );
  };
  /* Kaydırdıkça yükleme anahtarı: süzgeç, arama, sıralama değişince liste baştan. */
  const listeAnahtari = TALEP_LISTE_DEGISKENLERI.map((ad) => `${ad}=${parametreler[ad] ?? ""}`).join("&");
  if (satirModu) return { satirlar: rows.map((item) => [item.id, satirCiz(item)] as [string, ReactNode]), devam };

  return (
    <main className="talep cari ekip talepler talepler-sayfa liste-sayfa">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">CRM</small>
          <h1>Talepler</h1>
        </div>
        <div className="talep-bas-eylem">
          {/*
            Müşteri sorgula (02.12.2026): Talep çekmecesini sorgulama
            görünümünde açar (talep-cekmecesi.tsx). Yetki iki katmanlı:
            KİM — crm.musteri.sorgula (düğme burada, sunucu işlemi
            musteri-sorgu-actions.ts'te ayrıca); NE — sorgu kullanıcının
            kendi oturumuyla, RLS içinde: yeteneği olan ama kayıt erişimi
            kısıtlı satışçı listede göremediği bir kaydı burada da görmez,
            sayılar da aynı sınırdan. Ctrl+K'daki sorgu da aynı kurallarla.
          */}
          {sorgulayabilir ? <MusteriSorgulaDugmesi /> : null}
          {/* Postadaki "Talep aç" buraya adresle geliyor; aşağıdaki
              pencereyi ön doldurup açıyor. */}
          <PostadanTalep />
          <PanelDrawer
            triggerLabel="Yeni talep"
            // Müşteri sorgulamadaki "+ Bu müşteri için yeni talep" bu düğmeyi bulur
            /*
              Müşteri panelinde ArvoLab'ın ortak birincil düğmesi (os5-dugme), "Müşteri sorgula" ile aynı aile.
              Eskiden eski .panel-primary yığınıydı: panel.css (40 px), panel-compact.css (34 px, 12 px yazı),
              panel-motion.css ve sayfaya özel üst yazmalar birbirini eziyor, sonuç yüklenme sırasına kalıyordu.
              Konsol kapsam dışı: os5 sınıfları yalnızca müşteri panelinde tanımlı, orada eski sınıf kalıyor.
            */
            triggerClassName={konuSutunu ? dugmeSinifi({ ek: "crm-new-request-trigger" }) : "panel-primary crm-new-request-trigger"}
            title={academicMode ? "Talep Girişi" : "Yeni talep"}
            // Masaüstünde sağdan açılır, liste okunur kalır; telefonda alttan açılan sayfa (30.11.2026).
            yerlesim="sag"
            // Başlık görünüme göre içerikten (talep-cekmecesi.tsx): "Müşteri sorgula" / "Talep Girişi".
            acmaOlayi={TALEP_CEKMECESI_OLAYI}
          >
            {/* Onaylı yeni Talep Girişi yalnızca müşteri panelinde; kurucu konsolu önceki görünümü koruyor (talep-cekmecesi-konsol.tsx). */}
            {konuSutunu ? (
              <TalepCekmecesi
                sorgulayabilir={sorgulayabilir}
                academicMode={academicMode}
                salesRepresentatives={representatives}
                canAssign={canAssign}
                calismaTurleri={calismaTurleri}
                hizmetTurleri={hizmetTurleri}
                yayimlananlar={akisVerisi.yayimlananlar}
                hizmetAlanlari={akisVerisi.alanlar}
              />
            ) : (
              <TalepCekmecesiKonsol
                sorgulayabilir={sorgulayabilir}
                academicMode={academicMode}
                salesRepresentatives={representatives}
                canAssign={canAssign}
                calismaTurleri={calismaTurleri}
                hizmetTurleri={hizmetTurleri}
              />
            )}
          </PanelDrawer>
        </div>
      </header>

      {/* Müşteri paneli: dört metrik başlığın altında, sağdaki kartın yerine (istatistik-seridi.tsx). */}
      {konuSutunu ? <IstatistikSeridi kapsam="tüm kayıtlar" kutular={istatKutulari} /> : null}

      {/*
        AŞAMA ŞERİDİ. Sayılar listeye götürüyor: varsayılan görünüm
        yalnızca aktif aşamaları gösteriyor ve arşive ulaşmanın tek yolu
        bir açılır menüyü bilmekti; sayıyı görüp tıklayamamak kayıtların
        yok sanılmasına yol açmıştı.
      */}
      <nav className="kayit-serit talep-serit" aria-label="Aşamaya göre süz">
        {/* Telefonda yana kayan tek satır; kaydırma ipucu ve seçili çipin görünür kalması serit-kaydirma.tsx. */}
        <SeritKaydirma>
          {serit.acik.map((asama) => (
            <div key={asama.kod} className={selected === asama.kod ? "is-active" : undefined}>
              <dt>{asama.ad}</dt>
              <dd><Link href={adres({ durum: asama.kod })} aria-current={selected === asama.kod ? "page" : undefined}>{counts(asama.kod)}</Link></dd>
            </div>
          ))}
          <div className={!selected && selectedRepresentative === "atanmamis" ? "is-active" : undefined}><dt>Atanmamış (aktif)</dt><dd><Link href={adres({ durum: "", temsilci: "atanmamis" })} aria-current={!selected && selectedRepresentative === "atanmamis" ? "page" : undefined}>{atanmamis}</Link></dd></div>
          {/* Arşiv ve teklife geçmiş talepler Aktif'e girmez; ayrı grupta. */}
          {serit.kapali.map((asama, sira) => (
            <div key={asama.kod} className={[sira === 0 ? "talep-serit-kapali" : "", selected === asama.kod ? "is-active" : ""].filter(Boolean).join(" ") || undefined}>
              <dt>{asama.ad}</dt>
              <dd><Link href={adres({ durum: asama.kod })} aria-current={selected === asama.kod ? "page" : undefined}>{counts(asama.kod)}</Link></dd>
            </div>
          ))}
        </SeritKaydirma>
      </nav>

      <div className={konuSutunu ? "talep-izgara ekip-izgara liste-tek" : "talep-izgara personel-iki ekip-izgara"}>
        <section className="panel-card talep-bilgi" aria-label="Talep listesi">
          {/* Müşteri paneli: üç listenin ortak süzgeç satırı (liste-suzgeci.tsx). Konsol aşağıdaki önceki satırı koruyor. */}
          {konuSutunu ? (
            <ListeSuzgeci
              eylem="/panel/crm"
              sekmeler={[
                { etiket: "Aktif", sayi: aktifSayisi, href: adres({ durum: "" }), aktif: !selected },
                { etiket: "Tümü", sayi: sayiAl(ozet.toplam), href: adres({ durum: "tumu" }), aktif: selected === "tumu" },
              ]}
              durumEtiketi={selected && selected !== "tumu" ? gorunumAdi : null}
              gizli={[
                ...(selected ? [["durum", selected] as [string, string]] : []),
                ...(siralama ? [["sirala", siralama.anahtar], ["yon", siralama.artan ? "artan" : "azalan"]] as [string, string][] : []),
              ]}
              temsilci={{ deger: selectedRepresentative, secenekler: temsilciSecenekleri(representatives.map((rep) => ({ id: rep.id, ad: formatPersonName(rep.full_name) }))) }}
              arama={{ ad: "arama", deger: arama ?? "", ipucu: "Müşteri, telefon, talep konusu ara", etiket: "Talep / müşteri ara" }}
            />
          ) : (
          /* Süzgeç tek satır: arama kutusu Enter ile gönderilir, durum
              ve temsilci seçimi gizli alanlarla korunur. */
          <div className="ekip-suzgec talep-suzgec">
            <Link href={adres({ durum: "" })} className={!selected ? "is-active" : undefined}>Aktif <small>{aktifSayisi}</small></Link>
            <Link href={adres({ durum: "tumu" })} className={selected === "tumu" ? "is-active" : undefined}>Tümü <small>{sayiAl(ozet.toplam)}</small></Link>
            {selected && selected !== "tumu" ? <span className="talep-suzgec-etiket">{gorunumAdi}</span> : null}
            {/* Temsilci süzgeci eskiden sağ sütundaki temsilci kartındaydı;
                o kartın yerini "Takip bekleyenler" aldı, süzgeç buraya geldi. */}
            <form action="/panel/crm" className="talep-ara talep-ara--secimli" role="search">
              {selected ? <input type="hidden" name="durum" value={selected} /> : null}
              {/* Arama yapınca seçili sıralama korunur. */}
              {siralama ? <><input type="hidden" name="sirala" value={siralama.anahtar} /><input type="hidden" name="yon" value={siralama.artan ? "artan" : "azalan"} /></> : null}
              <OtomatikSecim name="temsilci" defaultValue={selectedRepresentative} className="talep-temsilci-sec" label="Satış temsilcisi">
                <option value="">Tüm temsilciler</option>
                <option value="atanmamis">Atanmamış</option>
                {representatives.map((rep) => (
                  <option key={rep.id} value={rep.id}>{formatPersonName(rep.full_name)}</option>
                ))}
              </OtomatikSecim>
              <input name="arama" defaultValue={arama ?? ""} placeholder="Müşteri, telefon, konu ara" aria-label="Müşteri / talep ara" />
            </form>
          </div>
          )}

          {rows.length ? (
            /* Tablo, önceki sürümdeki gibi başlıklı sütunlar: satırlar
               sütun sütun taranabiliyor. Satırın tamamı ilk hücredeki
               bağlantıyla tıklanır (panel-premium.css). */
            <div className="talep-tablo">
              <table className="crm-data-table" data-tablo="crm_talepler" data-cols="requests">
                <TabloBasligi sutunlar={gorunen} siralama={siralama} siralamaAdresi={(anahtar) => adres(sonrakiSiralama(siralama, anahtar))} />
                <tbody>
                  {rows.map(satirCiz)}
                  <SonsuzSatirlar
                    key={listeAnahtari}
                    yukle={talepleriYukle.bind(null, talepListeParametreleri(parametreler))}
                    baslangicIdleri={rows.map((item) => item.id)}
                    devam={devam}
                    sutunSayisi={gorunen.length + 2}
                    birim="talep"
                  />
                </tbody>
              </table>
              <SatirTiklama tamSayfa />
              <TabloSutunlari tablo="crm_talepler" katalog={sutunKatalogu} baslangic={sutunTercihi} />
              <KayitIslemleri
                tur="talep"
                temsilciler={representatives}
                varsayilanTarih={gunEkle(todayInIstanbul(takipAni), 1)}
                /* Bütün işlemler: kaydırdıkça gelen satırlar ilk grupta olmayan bir işlem taşıyabilir. */
                eylemler={TUM_KAYIT_EYLEMLERI}
              />
            </div>
          ) : sayiAl(ozet.toplam) === 0 ? (
            // Yeni kurum: filtre hatası gibi görünen "eşleşen yok" yerine
            // sürecin nereden başladığı anlatılır.
            <div className="crm-empty-state talep-bos-kutu">
              <h2>İlk talebinizi girin</h2>
              <p>Müşteriden gelen her iş buradan başlar. Talebi kaydedin, teklif hazırlayın, sözleşmeyi gönderin; müşteriniz süreci takip ekranından izlesin.</p>
              <ol className="crm-empty-steps" aria-label="Süreç">
                <li><b>1</b>Talep</li>
                <li><b>2</b>Teklif</li>
                <li><b>3</b>Sözleşme</li>
                <li><b>4</b>Müşteri takibi</li>
              </ol>
              <div className="crm-empty-actions"><EmptyNewRequestButton /></div>
            </div>
          ) : (
            <div className="crm-empty-state talep-bos-kutu">
              <h2>{filtered ? "Eşleşen talep bulunamadı" : "Aktif talep yok"}</h2>
              <p>
                {filtered
                  ? "Aramayı veya süzgeci değiştirip yeniden deneyin."
                  : "Yeni ve incelenen talepler burada görünür. Teklif ve sonraki aşamalardaki kayıtlar için tüm kayıtları açın."}
              </p>
              <div className="crm-empty-actions">
                {filtered ? <Link className="panel-secondary" href="/panel/crm">Süzgeci temizle</Link> : null}
                {selected !== "tumu" ? <Link className="panel-secondary" href="/panel/crm?durum=tumu">Tüm kayıtları göster</Link> : null}
              </div>
            </div>
          )}
        </section>

        {konuSutunu ? null : <IstatistikKarti
          kapsam="tüm kayıtlar"
          kutular={istatKutulari}
          gruplar={[
            { baslik: "Hizmet türüne göre", satirlar: hizmetDagilimi },
            /* "Kaynağa göre" 03.11.2026'da kalktı (kurum sahibinin isteği): kayıtların çoğunda kaynak "Belirtilmedi", dağılım bir şey söylemiyordu. */
          ]}
        />}
      </div>
    </main>
  );
}
