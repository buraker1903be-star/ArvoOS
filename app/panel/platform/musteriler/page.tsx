import { kurumAlicisiKur, type KurumResmiBilgisi } from "@/lib/proforma";
import { paraBirimiCoz, topla, toplamYaz, tutar as paraTutari, type ParaBirimi, type Tutar } from "@/lib/para";
import { konsolAlaniniAc } from "../konsol-alani";
import { alanAcik } from "@/lib/konsol-alanlari";
import { cekmeceSekmeleri, cekmeceSekmesi } from "@/lib/konsol/musteri-cekmecesi";
import { MusteriCekmecesi } from "./cekmece";
import { KonsolPanelEsc } from "../konsol-panel-esc";
import { KonsolSecimOdagi } from "../konsol-secim-odagi";
import Link from "next/link";
import { notFound } from "next/navigation";
// Paket adı tek kaynaktan, sitedeki adla aynı (plans.name eski adı taşıyabilir).
import { paketAdi } from "@/lib/paket-adlari";
import { getPanelContext } from "@/lib/panel-context";
import { zorunlu } from "../konsol-oku";
import { aramaDeseni } from "@/lib/liste-arama";
import { sayfaliSonuc } from "@/lib/rapor-okuma";
import { PRODUCTS } from "@/lib/products";
import { bireyselListeFiyatiKurus } from "@/lib/paket-ucreti";
import { yayimlananFiyatlar } from "@/lib/site/fiyat-oku";
import { KNot } from "../konsol-ui";
import { LISANS_TONU, PAKET_ADI, sayi, tarih } from "../bicim";
import { PanelDrawer } from "../../components/panel-drawer";
import { createCustomerOrganization } from "../actions";
import { NewOrganizationWizard } from "../new-organization-wizard";
import { kurumTuru } from "@/lib/kurum-turu";
import { MobilSatir } from "../../crm/table-cells";
import { KonsolArac, KonsolEtkinFiltreler, KonsolFiltreler, KonsolPanelAlanlar, KonsolPanelBas, KonsolPanelBos, KonsolPanelSekmeleri } from "../konsol-liste";
import { KonsolListeKaydirma } from "../konsol-liste-kaydirma";
import { kaydirmaAnahtari } from "@/lib/konsol/liste-secimi";
import { grupIciKapsami } from "@/lib/konsol/grup-ici";
import { KDugmeBaglanti, KArama } from "../../components/konsol-kontrol";
import { SimgeGrafik } from "../../components/konsol-simgeler";
import { birimSatirlari } from "../para-satirlari";
import { kDugmeSinifi } from "@/lib/konsol/kontrol";
import { KSecici } from "../../components/konsol-secici";
import { IstatistikKarti } from "../../crm/istatistik-karti";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { TopluIslem, type CsvSatiri } from "./toplu-islem";
import { TalepAkis } from "../../crm/kayit-detay/kayit-akis";
import { enCok } from "@/lib/liste-istatistik";
import { etkinlikHali, etkinlikYazisi, yenilemeRiski } from "@/lib/musteri-etkinligi";
import { musteriEtkinlikleri } from "@/lib/musteri-etkinligi-oku";
import { musteriSagligi, SAGLIK_ADI, SAGLIK_SIRASI, type SaglikSeviyesi } from "@/lib/musteri-sagligi";
import { gecikmisMi, YANIT_BEKLEYEN_DURUMLAR } from "@/lib/destek-kuyrugu";
import "../platform.css";
import "../../hr/hr.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "./musteriler.css";
// Panelin liste sayfası kalıbı (talep-bas, kayit-serit, talep-izgara) ve
// tablosunun CSS'i konsol-ui.tsx'in import ettiği dosyalardan geliyor.

/*
  MÜŞTERİLER (14.10.2026).

  Konsolda müşteri iki ayrı ekrandaydı: "Kiracılar" (kurumlar) ve
  "Bireysel aboneler". İkisi de aynı soruyu yanıtlıyordu — "bize kim
  ödüyor, kimin erişimi açık" — ama kurucunun iki ayrı yere bakması,
  iki ayrı sayım görmesi ve toplamı kafasında birleştirmesi gerekiyordu.
  Tek liste, iki süzgeç: Kurumsal ve Bireysel (panelin işler listesindeki
  kalıbın aynısı).

  Düzen de panelin liste sayfalarıyla aynı: SOLDA liste, SAĞDA
  özet kartları (eskiden istatistik kartı; şeridi tekrar ediyordu).

  Sayfa OKUNUR. Kurumsal satır müşteri detayına (musteriler/[id]), bireysel satır abonelik
  ekranına götürür; düzenleme oralarda yapılır. Aynı işi iki yerde
  yapılabilir kılmak, birinin kuralı atlaması demek.

  KAPSAMLI SATIR (14.10.2026, kurum sahibinin isteği). Satır eskiden
  yalnızca tür, kullanıcı sayısı ve durum yazıyordu; ücret sütunu çoğu
  kurumda "—" idi çünkü yalnızca ArvoOS çekirdek ücretine bakıyordu.
  Artık bir müşterinin bütün ilişkisi tek satırda: kullandığı her ürün
  durum renginde bir rozet, aylık tutar BÜTÜN ödeyen ürünlerin toplamı,
  altında en yakın yenileme; özet satırında paket, kullanıcı, telefon,
  kayıt tarihi. Liste ürüne göre süzülüyor ve ada / gelire / kayıt
  tarihine göre sıralanıyor.
*/

type Kurum = {
  id: string;
  name: string;
  display_name: string | null;
  kind: string | null;
  provisioning_state: string;
  license_status: string | null;
  plan_code: string | null;
  monthly_fee: number | null;
  current_period_end: string | null;
  trial_ends_at: string | null;
  user_limit: number | null;
  contact_phone: string | null;
  aktif_uye: number;
  grup_markasi: boolean | null;
  davet_eposta: string | null;
};
type UrunLisansi = { organization_id: string; product: string; status: string; monthly_fee: number | null; para_birimi: string | null; current_period_end: string | null; trial_ends_at: string | null };

type Abone = {
  id: string;
  product: string;
  email: string;
  full_name: string | null;
  status: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
  created_at: string;
};

type Satir = {
  anahtar: string;
  tur: "kurumsal" | "bireysel" | "grup" | "arvo";
  ad: string;
  alt: string;
  /*
    GÖSTERİLEN METİN İLE ARANAN METİN AYRI (15.10.2026). Süzgeç
    `satir.alt` üzerinde çalışıyor; özetten bir şey çıkarmak onu
    aranamaz da yapıyordu. Telefon özetten kalktı ama arama kutusu
    hâlâ "Ad, e-posta, telefon ya da ürün" diyor — ekranda
    görünmeyen ama aranabilir kalması gereken ne varsa burada.
  */
  arama?: string;
  href: string;
  durum: string;
  ton: "success" | "warning" | "danger" | "neutral";
  /*
    ÜCRET BİRİM BİRİM (28.11.2026). Eskiden tek bir `number` vardı ve
    TRY ile USD lisans ücretleri aynı sayıya katılıyordu: şeritteki
    "Beklenen aylık" ₺ ile yazılıp USD tutarı içine giriyordu.
    `kalemler` birim başına ayrı tutar taşıyor; hiçbir yerde
    toplanmıyorlar.
  */
  kalemler: Tutar[];
  olusma: string | null;
  /** Kullandığı ürünler, durum renginde (kurumsal: çekirdek + ek ürünler). */
  urunler: { kod: string; etiket: string; ton: string }[];
  /** En yakın yenileme ya da deneme bitişi (gösterim için). */
  yenileme: string | null;
  ucretGirilmedi: boolean;
  /*
    BİRİMİ ÇÖZÜLEMEYEN ÜCRET (28.11.2026). Ücreti olan ama birimi
    tanınmayan satır `kalemler`e girmiyor; onu "ücret girilmemiş"
    diye göstermek yanlış olurdu — ücret var, okunamayan şey birimi.
  */
  birimsizKalem: boolean;
  /** Toplu işlemin seçim değeri: "kurum:<id>" ya da "abone:<id>". */
  secim: string;
  /** Dışa aktarımda: kurumun davet adresi ya da abonenin e-postası, telefon. */
  eposta?: string | null;
  telefon?: string | null;
  /** Kurumsal: Ayarlar → Resmi bilgiler'de girilmemiş alanlar (proformaya eksik basılır). */
  resmiEksikler?: string[];
  /** Kurumsal: "Profesyonel paket"; bireyselde yok. */
  paket?: string | null;
  /** Kurumsal: "4 / 10"; bireyselde yok. */
  kullanici?: string | null;
  /** Kurumsal: ArvoOS panelinin son kullanımı (lib/musteri-etkinligi); bireyselde yok. */
  etkinlik?: { yazi: string; hal: "aktif" | "azaliyor" | "sessiz"; haftalik: number; son: string | null } | null;
  /** Yenilemesi yakın ve paneli kullanmıyor: arayıp sormak için. */
  risk?: boolean;
  /** Kurumsal, erişimi açık: kullanım + ödeme + destek + yenileme tek göstergede (lib/musteri-sagligi). */
  saglik?: { seviye: SaglikSeviyesi; nedenler: string[] } | null;
};

const ACIK = new Set(["active", "trialing", "past_due"]);
const kisaUrun = (kod: string) => PRODUCTS.find((p) => p.code === kod)?.name.replace("Arvo ", "") ?? kod;

const KURUM_DURUMU: Record<string, { ad: string; ton: Satir["ton"] }> = {
  active: { ad: "Kullanımda", ton: "success" },
  trialing: { ad: "Denemede", ton: "warning" },
  past_due: { ad: "Ödeme gecikti", ton: "danger" },
  suspended: { ad: "Askıda", ton: "danger" },
  canceled: { ad: "İptal", ton: "neutral" },
};

const ODEYEN = new Set(["active", "past_due"]);

/* Tür adı tek yerde: satırda, çipte ve şeritte aynı kelime geçsin. */
const TUR_ADI: Record<"kurumsal" | "bireysel" | "grup" | "arvo", string> = {
  kurumsal: "Kurumsal",
  bireysel: "Bireysel",
  grup: "Grup markası",
  arvo: "Arvo",
};

/* Deneme ya da aktif dönem sürüyorsa erişim açık (köprüdeki kuralın
   aynısı; abonelik ekranındaki hasAccess ile birebir). */
function bireyselErisim(abone: Abone, simdi: number) {
  if (abone.status === "trialing") return Boolean(abone.trial_ends_at && Date.parse(abone.trial_ends_at) > simdi);
  if (abone.status === "active") return !abone.current_period_end || Date.parse(abone.current_period_end) > simdi;
  return false;
}

/* Şimdiki zaman bileşen DIŞINDA okunuyor (react-hooks/purity): sunucu
   bileşeninin gövdesinde Date.now() çağırmak saf olmayan bir çağrı. */
function bireyselSatirlariKur(
  aboneler: Abone[],
  liste: (urun: string) => number | null,
  /* Planın para birimi çağırandan geliyor: bu işlev veri okumuyor. */
  planBirimi: (urun: string) => ParaBirimi | null,
): Satir[] {
  const simdi = Date.now();
  return aboneler.map((abone) => {
    const acik = bireyselErisim(abone, simdi);
    const durumTonu = !acik ? "danger" : abone.status === "trialing" ? "warning" : "success";
    /* Tutar ürünün yayımlanmış bireysel fiyatı (köprünün tahsil ettiği,
       lib/paket-ucreti); yalnızca ödeyen abonede yazılıyor. */
    const fiyat = acik && abone.status === "active" ? liste(abone.product) : null;
    return {
      urunler: [{ kod: abone.product, etiket: kisaUrun(abone.product), ton: durumTonu }],
      yenileme: abone.status === "trialing" ? abone.trial_ends_at : abone.current_period_end,
      ucretGirilmedi: false,
      birimsizKalem: Boolean(fiyat) && !planBirimi(abone.product),
      anahtar: `b-${abone.id}`,
      secim: `abone:${abone.id}`,
      eposta: abone.email,
      tur: "bireysel" as const,
      ad: abone.full_name?.trim() || abone.email,
      /* Adı girilmemiş abonede ad zaten e-posta: alt satıra ikinci kez
         yazmak aynı adresi alt alta göstermek olurdu. */
      /* Ürün rozette yazıyor (14.10.2026); özette yalnızca adı girilmiş
         abonenin e-postası kalıyor — ad zaten e-postaysa ikinci kez yazılmaz. */
      alt: abone.full_name?.trim() ? abone.email : "",
      href: "/panel/platform/subscribers",
      durum: !acik ? "Erişim kapalı" : abone.status === "trialing" ? "Denemede" : "Ödüyor",
      ton: (!acik ? "danger" : abone.status === "trialing" ? "warning" : "success") as Satir["ton"],
      /* Bireysel planın birimi artık sütunda (20261128170819). Birim
         çözülemiyorsa tutar YAZILMIYOR: sütun not null ve check'i
         TRY/USD ile sınırlı, yani çözülemeyen bir değer arızadır ve
         onu ₺ saymak rakamı sessizce yanlış yapar. */
      kalemler: fiyat && planBirimi(abone.product) ? [paraTutari(fiyat, planBirimi(abone.product)!)] : [],
      olusma: abone.created_at,
    };
  });
}

/** Türkçe duyarsız arama: "İş" ile "is" eşleşsin. */
const sadelestir = (deger: string) =>
  deger.replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c");

/** 0: hiç girilmemiş, 1: girilmiş, 2: etkinlik ölçülmüyor. */
const kullanimSirasi = (satir: { etkinlik?: { son: string | null } | null }) => (!satir.etkinlik ? 2 : satir.etkinlik.son ? 1 : 0);

const SIRALAR = [
  { kod: "ad", ad: "Ada göre" },
  { kod: "gelir", ad: "Gelire göre" },
  { kod: "yeni", ad: "En yeni" },
  /* 02.11.2026: en uzun süredir girilmeyen (ya da hiç girilmemiş) kurum başta. */
  { kod: "kullanim", ad: "En az kullanan önce" },
  { kod: "saglik", ad: "Sağlığa göre (riskli önce)" },
] as const;

/* Panel etkinliği süzgeci (lib/musteri-etkinligi); yalnızca ArvoOS lisanslı kurumlarda anlamlı. */
const ETKINLIKLER = [
  { kod: "aktif", ad: "Aktif (7 gün)" },
  { kod: "azaliyor", ad: "Azalan (8–21 gün)" },
  { kod: "sessiz", ad: "Sessiz (21+ gün / hiç)" },
] as const;

export default async function MusterilerPage({ searchParams }: {
  searchParams: Promise<{ tur?: string; ara?: string; urun?: string; sira?: string; etkinlik?: string; resmi?: string; secili?: string; pencere?: string; filtre?: string; ozet?: string }>;
}) {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) notFound();
  konsolAlaniniAc(konsolKapsami, "musteriler");

  const { tur, ara, urun, sira, etkinlik: etkinlikParam, resmi, secili, pencere, filtre, ozet } = await searchParams;
  /*
    ÇEKMECE SEKMESİ DE ADRESTE (30.11.2026, referans paket). Sekmeler
    27.11.2026'ya kadar TAM KARTA atlıyordu; arama, süzgeç ve kaydırma
    konumu kayboluyordu. Artık `?secili=…&pencere=…`: liste olduğu gibi
    duruyor, geri/ileri ve yenileme aynı ekranı veriyor, doğrudan
    bağlantı da çalışıyor.
  */
  const finansAcik = alanAcik(konsolKapsami, "finans");
  /* "Filtreler" kutusunun açıklığı da adreste: istemci durumu yok,
     yenileme ve geri/ileri aynı ekranı getiriyor. */
  const filtreAcik = filtre === "1";
  /*
    İSTATİSTİKLER TELEFONDA ADRESTEN AÇILIYOR (`?ozet=1`, 29.11.2026).

    Sağ sütun 860 px altında `display:none` — yani telefonda İstatistikler
    paneline ULAŞILAMIYORDU (ölçüldü). "Kullanımda" ve toplam kurum
    bilgisi oraya taşınırken erişim yolu da açıldı, yoksa bilgi
    taşınmış değil kaybolmuş olurdu.

    Durum adreste, seçimle aynı kuralla: paylaşılabilir, yenileme aynı
    ekranı getirir, tarayıcı geri tuşu listeye döner. Geniş ekranda
    panel zaten yan yana durduğu için bu bayrağın görünür bir etkisi
    yok; yalnızca telefonda hangi sütunun çizileceğini belirliyor.
  */
  const ozetAcik = ozet === "1" && !secili?.trim();
  const seciliAnahtar = secili?.trim() || null;
  /* Yalnızca resmi bilgisi eksik kurumlar (02.11.2026): proformaya eksik basılanlar. */
  const resmiEksikSuzgeci = resmi === "eksik";
  const secilenEtkinlik = ETKINLIKLER.some((x) => x.kod === etkinlikParam) ? etkinlikParam! : null;
  const secilenUrun = PRODUCTS.some((p) => p.code === urun) ? urun! : null;
  /*
    "Gelire göre" sıralama FİNANS. Tutarı yazmasa da müşterileri
    ücretlerine göre diziyor: finans yetkisi olmayan kurucu listenin
    sırasından kimin daha çok ödediğini okuyabilirdi. Seçenek
    gizleniyor ve adresten gelen değer ada düşüyor (bayat yer imi
    çökme değil).
  */
  const secilenSira = SIRALAR.some((x) => x.kod === sira) && (sira !== "gelir" || finansAcik) ? sira! : "ad";
  const secilenTur = tur === "kurumsal" || tur === "bireysel" || tur === "grup" || tur === "arvo" ? tur : null;
  const aranan = (ara ?? "").trim().slice(0, 80);

  /*
    İki kaynak, iki sorgu. Bireysel abone sınırı 1000: tamamını
    kapsamadığında ekranda yazıyor (eksikKapsam), sessiz bir eksilme yok.
  */
  const LISTE_SINIRI = 1000;
  /*
    ARAMA SINIRIN ÖTESİNE DE BAKAR (15.10.2026).

    Liste en yeni 1000 kaydı okuyor ve süzgeç bellekte, o 1000 satırın
    üzerinde çalışıyordu: 1001. abone hiçbir şekilde bulunamıyordu ve
    ekrandaki uyarı "arama kutusunu kullanın" diyerek olmayan bir çözüm
    öneriyordu.

    Süzgeci olduğu gibi sunucuya taşımak GERİLEME olurdu: bellekteki
    eşleşme Türkçe duyarsız (sadelestir: "İş" ile "is") ve ürün ADIYLA
    da arıyor; ilike ikisini de yapmıyor. O yüzden ikisi birleşiyor —
    liste sorgusu aynı kalıyor, aramada İKİNCİ bir sorgu tabloyu
    tarayıp eşleşenleri ekliyor. Yüklenen satırlar için bugünkü zengin
    eşleşme aynen sürüyor, sınırın ötesindekiler artık erişilebilir:
    hiçbir durumda bugünkünden kötü değil.

    Kalan sınır: ikinci sorgu ilike kullandığı için sınırın ÖTESİNDEKİ
    bir kaydı Türkçe katlamayla (ör. "İsmail" yazıp "ismail") bulmak
    garanti değil. Bunu çözmek veritabanında normalleştirilmiş bir arama
    sütunu ister (migration); abone sayısı 1000'i geçmeden gereksiz.
  */
  /* Terim lib/liste-arama'dan geçiyor: PostgREST'in `or` dilbilgisini
     bozan karakterler (virgül, parantez, joker) orada ayıklanıyor ve
     iki harften kısa terim null dönüyor — "a" bütün tabloyu getirirdi.
     Aynı kural dört büyük listede de kullanılıyor; ikinci bir kopyası
     yazılmadı. */
  const sunucuDeseni = aranan ? aramaDeseni(aranan) : null;
  const [kurumSonucu, { data: aboneSatirlari, count: aboneSayisi, error }, { data: urunSatirlari, error: urunHatasi }, kayitSonucu, planSonucu, fiyatlar, paketSonucu, aramaSonucu, etkinlikSonucu, destekSonucu, lisansBirimiSonucu] = await Promise.all([
    sayfaliSonuc<Kurum>("kiracılar", (bas, son) =>
      supabase.from("platform_kiraci_liste")
        .select("id,name,display_name,kind,provisioning_state,license_status,plan_code,monthly_fee,current_period_end,trial_ends_at,user_limit,aktif_uye,contact_phone,grup_markasi,davet_eposta")
        .order("name").range(bas, son)),
    // Kuruma geçmiş abone (kurum_id) bireysel değil: kurum lisansını kullanıyor.
    supabase.from("product_subscribers")
      .select("id,product,email,full_name,status,trial_ends_at,current_period_end,created_at", { count: "exact" })
      .is("kurum_id", null)
      .order("created_at", { ascending: false }).limit(LISTE_SINIRI),
    /* Ek ürün lisansları SAYFALI: tablo kiracı × ürün büyüyor ve
       PostgREST 1.000 satırda kesip söylemiyor — yaklaşık 250
       müşteride rozetler ve aylık toplam sessizce eksilirdi. */
    sayfaliSonuc<UrunLisansi>("ürün lisansları", (bas, son) =>
      supabase.from("organization_product_licenses")
        .select("organization_id,product,status,monthly_fee,para_birimi,current_period_end,trial_ends_at")
        .order("organization_id").range(bas, son)),
    /* Kayıt tarihi görünümde yok; kiracı sayısı kadar, yine de sayfalı.
       Resmi bilgiler de buradan (02.11.2026): "Resmi bilgi eksik" süzgeci,
       proforma formuyla aynı kural (lib/proforma kurumAlicisiKur). */
    sayfaliSonuc<{ id: string; created_at: string; slug: string | null } & KurumResmiBilgisi>("kurumlar", (bas, son) =>
      supabase.from("organizations")
        .select("id,created_at,slug,name,display_name,legal_name,legal_address,legal_district,legal_city,tax_office,tax_number,contact_email")
        .order("id").range(bas, son)),
    // ArvoARC'ın bireysel fiyatı listede değil, ürün planında.
    supabase.from("product_plans").select("product,individual_monthly_fee,para_birimi"),
    yayimlananFiyatlar(),
    // Yeni müşteri sihirbazının paket seçimi (eskiden kiracı sayfasındaydı).
    supabase.from("plans").select("code,name").eq("is_active", true).order("created_at"),
    // Yalnızca arama yapılırken: sınırın ötesindeki eşleşmeler.
    sunucuDeseni
      ? supabase.from("product_subscribers")
          .select("id,product,email,full_name,status,trial_ends_at,current_period_end,created_at")
          .is("kurum_id", null)
          .or(`email.ilike.%${sunucuDeseni}%,full_name.ilike.%${sunucuDeseni}%,product.ilike.%${sunucuDeseni}%`)
          .limit(LISTE_SINIRI)
      : Promise.resolve({ data: [], error: null }),
    musteriEtkinlikleri(),
    /* Yanıt bekleyen destek talepleri (sağlık göstergesi, lib/musteri-sagligi).
       Kurucunun oturumuyla; RLS kurucuya bütün kurumları açıyor. */
    sayfaliSonuc<{ organization_id: string; last_message_at: string }>("destek talepleri", (bas, son) =>
      supabase.from("support_tickets").select("organization_id,last_message_at").in("status", YANIT_BEKLEYEN_DURUMLAR).order("id").range(bas, son)),
    /* ÇEKİRDEK LİSANSIN PARA BİRİMİ. Liste `platform_kiraci_liste`
       görünümünden geliyor ve görünümde `para_birimi` yok; görünümü
       değiştirmek migration ister ve bu ekranın dışındaki okuyucuları
       da etkiler. İki sütunluk ayrı bir okuma yeterli.
       DİZİNİN SONUNA eklendi: Promise.all'ın ortasına sokmak
       çözümleme sırasını kaydırıyor ve sayfa "x.filter is not a
       function" ile düşüyordu (28.11.2026, müşteri kartında yaşandı). */
    sayfaliSonuc<{ organization_id: string; para_birimi: string | null }>("lisans para birimleri", (bas, son) =>
      supabase.from("organization_licenses").select("organization_id,para_birimi").order("organization_id").range(bas, son)),
  ]);
  /*
    Sayfanın ASIL verisi: okunamazsa sayfa hata veriyor. Eskiden `?? []`
    ile boş diziye düşüyordu ve ekran "kayıt yok" diyordu — "iş yok" ile
    "okuyamadım" aynı şey değil (konsol-oku.ts).
  */
  const kurumSatirlari = zorunlu(kurumSonucu, "Kiracılar");
  const kayitTarihleri = zorunlu(kayitSonucu, "Kayıt tarihleri");
  const planSatirlari = zorunlu(planSonucu, "Paketler");
  const paketler = zorunlu(paketSonucu, "Paket limitleri");
  if (error) throw new Error(`Bireysel aboneler okunamadı: ${error.message}`);
  // Rozet ve toplam bu okumaya dayanıyor: okunamaması "ürünü yok" demek değil.
  if (urunHatasi) throw new Error(`Ürün lisansları okunamadı: ${urunHatasi.message}`);
  const urunLisanslari = (urunSatirlari ?? []) as UrunLisansi[];
  const kayitTarihi = new Map(((kayitTarihleri ?? []) as { id: string; created_at: string }[]).map((k) => [k.id, k.created_at]));
  const resmiEksikleri = new Map(((kayitTarihleri ?? []) as ({ id: string } & KurumResmiBilgisi)[])
    .map((k) => [k.id, kurumAlicisiKur(k, []).eksikler]));
  const planUcreti = new Map(((planSatirlari ?? []) as { product: string; individual_monthly_fee: number | null; para_birimi?: string | null }[]).map((p) => [p.product, p.individual_monthly_fee === null ? null : Number(p.individual_monthly_fee)]));
  /* Bireysel planın para birimi (20261128170819); sütun yokken ekran
     her tutarı ₺ ile yazıyordu. */
  const planBirimleri = new Map(((planSatirlari ?? []) as { product: string; para_birimi?: string | null }[])
    .map((p) => [p.product, paraBirimiCoz(p.para_birimi)]));
  /*
    TANINMAYAN BİRİM "TRY" DEĞİLDİR (28.11.2026). Sütun not null ve
    check'i yalnızca TRY/USD'ye izin veriyor (20261128170819), yani
    tanınmayan bir değer gelirse bu bir ARIZADIR — `?? "TRY"` yazmak
    onu sessizce ₺'ye çevirir ve ekranda hiçbir belirti kalmaz.
    Böyle bir satır toplamdan düşüyor, düştüğü de şeritte yazıyor.
  */
  const planBirimi = (urun: string): ParaBirimi | null => planBirimleri.get(urun) ?? null;
  /* Çekirdek lisansın birimi kurum kimliğine göre. Okunamazsa sayfa
     zaten `zorunlu` ile düşüyor: eksik birimi sessizce TRY saymak,
     USD ödeyen bir kurumu ₺ ile göstermek olurdu. */
  const cekirdekBirimi = new Map(
    (zorunlu(lisansBirimiSonucu, "Lisans para birimleri") ?? []).map((r) => [r.organization_id, r.para_birimi]),
  );
  /* Tutarı YALNIZCA birimi çözülebiliyorsa topla: birimsiz bir rakam
     "₺" ile yazılırsa USD ödeyen kurum ucuz görünür. */
  const birimli = (kurus: number, birim: string | null | undefined): Tutar[] => {
    const b = paraBirimiCoz(birim);
    return b ? [paraTutari(kurus, b)] : [];
  };
  /** Bir satırın BİR birimdeki toplamı; sıralama için, toplama için değil. */
  const birimDegeri = (satir: { kalemler: Tutar[] }, birim: ParaBirimi) =>
    satir.kalemler.filter((t) => t.paraBirimi === birim).reduce((n, t) => n + t.altBirim, 0);
  const bireyselFiyat = (urunKodu: string) => {
    const liste = bireyselListeFiyatiKurus(urunKodu, fiyatlar);
    return liste !== undefined ? liste : planUcreti.get(urunKodu) ?? null;
  };

  /* Kendi markalarımız müşteri değil: aynı tüzel kişiliğin kendi kendine
     ödemesi geliri şişirir. Listede de sayımda da yoklar. */
  /* ARVOOS DA LİSTEDE (14.10.2026, kurum sahibi: "ne kadar bizim markamız
     da olsa müşteri kaydı olarak olmalı"). Eskiden kendi kurumumuz listeden
     süzülüyordu. Artık grup markalarıyla aynı türde: kaydı, ürünleri ve
     ücreti görünür, ücreti müşteri gelirine değil "grup içi değer"e yazılır
     (lib/kurum-turu: "arvo" ve "grup" müşteri değil). */
  const kurumlar = (kurumSatirlari ?? []) as unknown as Kurum[];
  /*
    İki okumanın birleşimi, id'ye göre tekilleştirilmiş: liste sorgusu
    en yeni 1000 kaydı, arama sorgusu (varsa) eşleşenleri getiriyor.
  */
  /* Hata yutulmuyor: arama sorgusu düşerse kullanıcı eksik sonucu
     "abone yok" sanardı (AGENTS.md — engelin sorgusu hata yutmaz). */
  const aramaHatasi = (aramaSonucu as { error: { message?: string } | null }).error;
  if (aramaHatasi) throw new Error(`Abone araması okunamadı: ${aramaHatasi.message ?? "bilinmeyen hata"}`);
  const aramaSatirlari = ((aramaSonucu as { data: Abone[] | null }).data ?? []);
  const aboneHaritasi = new Map<string, Abone>();
  for (const satir of [...((aboneSatirlari ?? []) as Abone[]), ...aramaSatirlari]) aboneHaritasi.set(satir.id, satir);
  const aboneler = [...aboneHaritasi.values()];
  const toplamAbone = aboneSayisi ?? aboneler.length;
  /*
    Liste TAVANA DEĞDİYSE eksik. Eskiden ölçüt "toplam > yüklenen"di;
    arama ikinci sorguyu da getirdiğinden yüklenen sayı toplamdan küçük
    olsa bile liste artık eksik olmayabiliyor. Doğru soru, liste
    sorgusunun sınıra çarpıp çarpmadığı.
  */
  const eksikKapsam = ((aboneSatirlari ?? []) as Abone[]).length >= LISTE_SINIRI;

  const urunleriKurumun = new Map<string, UrunLisansi[]>();
  for (const l of urunLisanslari) urunleriKurumun.set(l.organization_id, [...(urunleriKurumun.get(l.organization_id) ?? []), l]);

  /* Destek okunamazsa harita null: sağlık sütunu boş kalıyor, liste düşmüyor. */
  if (destekSonucu.error) console.error("[konsol] destek talepleri okunamadı", destekSonucu.error.message);
  const destekHaritasi = destekSonucu.error ? null : (() => {
    const h = new Map<string, string[]>();
    for (const t of destekSonucu.data ?? []) h.set(t.organization_id, [...(h.get(t.organization_id) ?? []), t.last_message_at]);
    return h;
  })();
  const simdiAn = new Date(etkinlikSonucu.simdi);
  const kurumsalSatirlar: Satir[] = kurumlar.map((kurum) => {
    const ekler = (urunleriKurumun.get(kurum.id) ?? []).filter((l) => l.status !== "inactive");
    /* Durum ÇEKİRDEK lisanstan, ama çekirdek kapalıyken açık bir ek ürün
       varsa ondan: Deneme Salon'da ArvoOS iptal, Randevu ödeniyordu ve satır
       "İptal" yazıyordu (14.10.2026). */
    const acikEk = ekler.find((l) => ODEYEN.has(l.status)) ?? ekler.find((l) => ACIK.has(l.status));
    const durumKodu = ACIK.has(kurum.license_status ?? "") || !acikEk ? kurum.license_status : acikEk.status;
    const durum = kurum.provisioning_state === "failed"
      ? { ad: "Kurulum hatası", ton: "danger" as const }
      : KURUM_DURUMU[durumKodu ?? ""] ?? { ad: "Kurulum sürüyor", ton: "warning" as const };
    /* Kullandığı ürünler: çekirdek lisans (ArvoOS) + ek ürün lisansları,
       her biri kendi durum renginde; kapalı olanlar da görünür (soluk). */
    const urunler = [
      ...(kurum.license_status ? [{ kod: "arvoos", etiket: "ArvoOS", ton: ACIK.has(kurum.license_status) ? LISANS_TONU[kurum.license_status] ?? "neutral" : "neutral" }] : []),
      ...ekler.map((l) => ({ kod: l.product, etiket: kisaUrun(l.product), ton: ACIK.has(l.status) ? LISANS_TONU[l.status] ?? "neutral" : "neutral" })),
    ];
    // Aylık tutar: ödeyen (aktif / gecikmiş) bütün lisansların toplamı.
    /* Çekirdek ve ek ürün lisansları KENDİ birimleriyle; bir kurumun
       ArvoOS'u TRY, ArvoLab'ı USD olabiliyor. */
    const kalemler = topla([
      ...(ODEYEN.has(kurum.license_status ?? "") && kurum.monthly_fee
        ? birimli(Number(kurum.monthly_fee), cekirdekBirimi.get(kurum.id)) : []),
      ...ekler.filter((l) => ODEYEN.has(l.status) && l.monthly_fee)
        .flatMap((l) => birimli(Number(l.monthly_fee), l.para_birimi)),
    ]);
    /* Birimi çözülemeyen bir tutar toplama girmiyor; satırın kendisi
       listede duruyor ve "birim tanımsız" yazıyor. */
    const birimsizKalem = (ODEYEN.has(kurum.license_status ?? "") && kurum.monthly_fee
        && paraBirimiCoz(cekirdekBirimi.get(kurum.id)) === null)
      || ekler.some((l) => ODEYEN.has(l.status) && l.monthly_fee && paraBirimiCoz(l.para_birimi) === null);
    const odeyenSayisi = (ODEYEN.has(kurum.license_status ?? "") ? 1 : 0) + ekler.filter((l) => ODEYEN.has(l.status)).length;
    const ucretsizOdeyen = (ODEYEN.has(kurum.license_status ?? "") && !kurum.monthly_fee ? 1 : 0)
      + ekler.filter((l) => ODEYEN.has(l.status) && !l.monthly_fee).length;
    // En yakın yenileme: açık lisansların dönem sonu ya da deneme bitişi.
    const tarihler = [
      kurum.license_status === "trialing" ? kurum.trial_ends_at : ACIK.has(kurum.license_status ?? "") ? kurum.current_period_end : null,
      ...ekler.filter((l) => ACIK.has(l.status)).map((l) => (l.status === "trialing" ? l.trial_ends_at : l.current_period_end)),
    ].filter((t): t is string => Boolean(t)).sort();
    /* Etkinlik yalnızca ArvoOS lisansı olan kurumda anlamlı: diğer
       ürünlerin paneli başka projede, burada "hiç girilmedi" görünürdü. */
    const arvoosAcik = ACIK.has(kurum.license_status ?? "");
    const etk = etkinlikSonucu.harita?.get(kurum.id) ?? null;
    const etkinlik = etkinlikSonucu.harita && kurum.license_status
      ? { yazi: etkinlikYazisi(etk?.son ?? null, etkinlikSonucu.simdi), hal: etkinlikHali(etk?.son ?? null, etkinlikSonucu.simdi), haftalik: etk?.haftalik ?? 0, son: etk?.son ?? null }
      : null;
    const arvoosYenileme = kurum.license_status === "trialing" ? kurum.trial_ends_at : kurum.current_period_end;
    /* Sağlık: açık bir ürünü olan kurumda. Destek okunamazsa o kısım sıfır sayılmıyor, sağlık hiç hesaplanmıyor. */
    const acikUrunVar = ACIK.has(kurum.license_status ?? "") || ekler.some((l) => ACIK.has(l.status));
    const talepler = destekHaritasi?.get(kurum.id) ?? [];
    const enYakin = tarihler[0] ?? null;
    const saglik = acikUrunVar && destekHaritasi
      ? musteriSagligi({
          etkinlik: etkinlik?.hal ?? null,
          odemeGecikmis: kurum.license_status === "past_due" || ekler.some((l) => l.status === "past_due"),
          yanitBekleyenDestek: talepler.length,
          gecikenDestek: talepler.filter((t) => gecikmisMi(t, simdiAn)).length,
          yenilemeGun: enYakin ? Math.floor((Date.parse(enYakin) - etkinlikSonucu.simdi) / 86_400_000) : null,
        })
      : null;
    const risk = Boolean(etkinlikSonucu.harita) && yenilemeRiski({ acik: arvoosAcik, yenileme: arvoosYenileme, son: etk?.son ?? null }, etkinlikSonucu.simdi);
    return {
      etkinlik,
      risk,
      saglik,
      /* Arvo'nun kendi kurumu sayılmıyor: proforma ona kesilmiyor. */
      resmiEksikler: kurumTuru(kurum) === "arvo" ? [] : resmiEksikleri.get(kurum.id) ?? [],
      anahtar: `k-${kurum.id}`,
      secim: `kurum:${kurum.id}`,
      eposta: kurum.davet_eposta ?? null,
      telefon: kurum.contact_phone ?? null,
      /* GRUP MARKASI (14.10.2026): AkademikMerkez ve ArvoCulture ArvoOS ile
         aynı şirketin markaları. Listede ayrı türde: ücretleri ArvoOS'un
         gruba yarattığı değeri gösteriyor, müşteri geliri değil. */
      /* ÜÇ TÜR AYRI (14.10.2026): lib/kurum-turu zaten arvo / grup /
         musteri diye ayırıyor; ekranın ikisini birleştirmesi kuralı
         suluyordu ve ana ekran "Grup markası 2" derken burası 3
         diyordu. Arvo'nun kendi kaydı listede kalıyor, yalnızca kendi
         kutusunda sayılıyor. */
      tur: kurumTuru(kurum) === "musteri" ? "kurumsal" : kurumTuru(kurum) === "grup" ? "grup" : "arvo",
      ad: kurum.display_name || kurum.name,
      /*
        ÖZETTE İKİ ŞEY: PAKET VE KULLANICI (15.10.2026, kurum sahibinin
        kararı). Telefon ve kayıt tarihi de buradaydı; dört bilgi tek
        satıra sığmıyor ve telefonda satırın kuyruğu kesiliyordu.
        İkisi de listede TARANAN bilgi değil: telefonu kesik hâliyle
        arayamıyorsun, kayıt tarihi de müşteri detayında duruyor.

        Veriden silinmediler ve ikisi de işlevini koruyor: telefon
        `arama` alanına taşındı (bu sayfanın süzgeci BELLEKTE çalışıyor
        ve metni satırın kendisinden okuyor, yani özetten çıkan şey
        aranamaz da olurdu — arama kutusu hâlâ "telefon" diyor), kayıt
        tarihi de "en yeni" sıralamasını besliyor (olusma).
      */
      alt: [
        kurum.plan_code ? `${PAKET_ADI[kurum.plan_code] ?? kurum.plan_code} paket` : null,
        `${sayi(Number(kurum.aktif_uye))}${kurum.user_limit ? `/${sayi(Number(kurum.user_limit))}` : ""} kullanıcı`,
      ].filter(Boolean).join(" · "),
      arama: kurum.contact_phone ?? undefined,
      paket: kurum.plan_code ? `${PAKET_ADI[kurum.plan_code] ?? kurum.plan_code} paket` : null,
      kullanici: `${sayi(Number(kurum.aktif_uye))}${kurum.user_limit ? ` / ${sayi(Number(kurum.user_limit))}` : ""}`,
      // Müşteri detayı (14.10.2026); teknik ayarlar oradan "Kurum ayarları" ile.
      href: `/panel/platform/musteriler/${kurum.id}`,
      durum: durum.ad,
      ton: durum.ton,
      kalemler,
      olusma: kayitTarihi.get(kurum.id) ?? null,
      urunler,
      yenileme: tarihler[0] ?? null,
      ucretGirilmedi: odeyenSayisi > 0 && ucretsizOdeyen === odeyenSayisi,
      birimsizKalem,
    };
  });

  const bireyselSatirlar = bireyselSatirlariKur(aboneler, bireyselFiyat, planBirimi);

  const grupSatirlar = kurumsalSatirlar.filter((satir) => satir.tur === "grup");
  const arvoSatirlar = kurumsalSatirlar.filter((satir) => satir.tur === "arvo");
  const musteriKurumlari = kurumsalSatirlar.filter((satir) => satir.tur === "kurumsal");
  /* Grup içi değer Arvo'nun kendi kaydını da kapsıyor: ikisi de müşteri
     geliri değil (lib/kurum-turu), ikisi de grubun kendi içinde dönen
     tutar. */
  /*
    KAPSAM VE GÖRÜNÜRLÜK TEK YERDEN (lib/konsol/grup-ici.ts). Toplam
    iki kayıt türünü birden kapsıyor; sekme ve bölüm de aynı kümeye
    bakıyor. İkisi ayrı yazıldığında ayrışmıştı: yalnızca Arvo kaydı
    olan bir kurulumda toplam hesaplanıyor ama hiçbir yerde
    görünmüyordu.
  */
  const grupIci = grupIciKapsami(grupSatirlar, arvoSatirlar);
  const grupDegeri = topla(grupIci.satirlar.flatMap((satir) => satir.kalemler));
  const tumSatirlar = [...kurumsalSatirlar, ...bireyselSatirlar];
  const desen = aranan ? sadelestir(aranan) : "";
  const liste = tumSatirlar
    .filter((satir) => (secilenTur ? satir.tur === secilenTur : true))
    .filter((satir) => (secilenUrun ? satir.urunler.some((u) => u.kod === secilenUrun) : true))
    .filter((satir) => (desen ? sadelestir(`${satir.ad} ${satir.alt} ${satir.arama ?? ""} ${satir.urunler.map((u) => u.etiket).join(" ")}`).includes(desen) : true))
    /* Etkinlik süzgeci etkinliği ölçülemeyen satırları (bireysel, ArvoOS'suz kurum) dışarıda bırakıyor. */
    .filter((satir) => (secilenEtkinlik ? satir.etkinlik?.hal === secilenEtkinlik : true))
    .filter((satir) => (resmiEksikSuzgeci ? Boolean(satir.resmiEksikler?.length) : true))
    /* GELİRE GÖRE SIRALAMA BİRİMLERİ TOPLAMADAN: önce TRY tutarına,
       eşitlikte USD tutarına, sonra ada göre. Kur çevirmek yasak, iki
       birimi tek sayıya indirmek de aynı şey olurdu. */
    .sort((a, b) => secilenSira === "gelir" ? birimDegeri(b, "TRY") - birimDegeri(a, "TRY") || birimDegeri(b, "USD") - birimDegeri(a, "USD") || a.ad.localeCompare(b.ad, "tr")
      : secilenSira === "yeni" ? (b.olusma ?? "").localeCompare(a.olusma ?? "")
      /* En az kullanan önce: hiç girilmemiş en başta, sonra en eski son
         kullanım; etkinliği ölçülemeyenler en sonda (sırada yerleri yok). */
      : secilenSira === "saglik" ? (a.saglik ? SAGLIK_SIRASI[a.saglik.seviye] : 3) - (b.saglik ? SAGLIK_SIRASI[b.saglik.seviye] : 3) || a.ad.localeCompare(b.ad, "tr")
      : secilenSira === "kullanim" ? kullanimSirasi(a) - kullanimSirasi(b) || (a.etkinlik?.son ?? "").localeCompare(b.etkinlik?.son ?? "") || a.ad.localeCompare(b.ad, "tr")
      : a.ad.localeCompare(b.ad, "tr"));
  const urunSayisi = (kod: string) => tumSatirlar.filter((satir) => (secilenTur ? satir.tur === secilenTur : true) && satir.urunler.some((u) => u.kod === kod)).length;

  /* Sağ karttaki istatistikler: süzgeçten BAĞIMSIZ, her zaman bütün
     müşterileri anlatır. Süzgeçle birlikte değişseydi "kaç müşterim var"
     sorusunun yanıtı seçili sekmeye göre değişirdi. */
  const kurumsalKullanimda = musteriKurumlari.filter((satir) => satir.durum === "Kullanımda").length;
  const kurumsalSorunlu = kurumsalSatirlar.filter((satir) => satir.ton === "danger").length;
  const bireyselOdeyen = bireyselSatirlar.filter((satir) => satir.durum === "Ödüyor").length;
  const bireyselDeneme = bireyselSatirlar.filter((satir) => satir.durum === "Denemede").length;
  const bireyselKapali = bireyselSatirlar.filter((satir) => satir.durum === "Erişim kapalı").length;
  // Müşteri geliri yalnızca gerçek müşterilerden; grup markası ayrı (grupDegeri).
  const kurumsalGelir = topla(musteriKurumlari.flatMap((satir) => satir.kalemler));

  const adres = (yeni: { tur?: string | null; ara?: string | null; urun?: string | null; sira?: string | null; etkinlik?: string | null; resmi?: string | null; secili?: string | null; pencere?: string | null; filtre?: string | null; ozet?: string | null }) => {
    const p = new URLSearchParams();
    const t = yeni.tur === undefined ? secilenTur : yeni.tur;
    const a = yeni.ara === undefined ? aranan : yeni.ara;
    const u = yeni.urun === undefined ? secilenUrun : yeni.urun;
    const r = yeni.sira === undefined ? secilenSira : yeni.sira;
    if (t) p.set("tur", t);
    if (u) p.set("urun", u);
    if (r && r !== "ad") p.set("sira", r);
    const e = yeni.etkinlik === undefined ? secilenEtkinlik : yeni.etkinlik;
    if (e) p.set("etkinlik", e);
    /* "resmi" de kaldırılabilir bir süzgeç (çipten): eskiden sabitti
       ve çip onu düşüremiyordu. */
    const rs = yeni.resmi === undefined ? (resmiEksikSuzgeci ? "eksik" : null) : yeni.resmi;
    if (rs) p.set("resmi", rs);
    if (a) p.set("ara", a);
    const f = yeni.filtre === undefined ? (filtreAcik ? "1" : null) : yeni.filtre;
    if (f) p.set("filtre", f);
    /* SEÇİM DE ADRESTE: süzgeç değiştiren bağlantılar seçimi
       KORUYOR, "Listeye dön" ise onu düşürüyor (secili: null). */
    const sc = yeni.secili === undefined ? seciliAnahtar : yeni.secili;
    if (sc) p.set("secili", sc);
    /* Sekme SEÇİMLE BİRLİKTE düşüyor: seçim yokken "pencere" adreste
       kalırsa listeye dönen bağlantı çekmecenin sekmesini taşırdı. */
    const pn = yeni.pencere === undefined ? (pencere ?? null) : yeni.pencere;
    if (pn && sc) p.set("pencere", pn);
    /* Kayıt seçilince özet kapanıyor: iki panel aynı sütunu paylaşıyor. */
    const oz = yeni.ozet === undefined ? (ozetAcik ? "1" : null) : yeni.ozet;
    if (oz && !sc) p.set("ozet", oz);
    const q = p.toString();
    return q ? `/panel/platform/musteriler?${q}` : "/panel/platform/musteriler";
  };

  /*
    SEÇİLİ KAYIT (27.11.2026). Anahtar `secim` alanı ("kurum:<id>" ya
    da "abone:<id>"), çünkü liste iki ayrı kaynaktan geliyor ve id'ler
    çakışabiliyor.

    Çözüm LİSTEDEN DEĞİL bütün satırlardan yapılıyor: süzgeç değişince
    seçili kayıt listenin dışında kalabilir ve o zaman panelin "bu
    süzgeçte görünmüyor" demesi gerekiyor — sessizce boşalması değil.
  */
  const seciliSatir = seciliAnahtar ? tumSatirlar.find((x) => x.secim === seciliAnahtar) ?? null : null;
  const seciliListedeMi = Boolean(seciliSatir && liste.some((x) => x.secim === seciliSatir.secim));
  /* Çekmecenin açık sekmesi: karar saf modülde (lib/konsol/musteri-cekmecesi),
     yetkisi olmayan sekme ayrı bir durum olarak geri geliyor. */
  const { sekme: cekmeceSekme, yetkisiz: cekmeceYetkisiz } = cekmeceSekmesi(pencere, seciliSatir?.tur ?? "kurumsal", finansAcik);

  /* Telefonda satırın altına düşen kısa yazılar: dikkat isteyen durum
     önde, sonra ürünler. */
  const dikkatliler = tumSatirlar.filter((satir) => satir.ton === "danger");
  /* Yenilemesi yakın ve paneli kullanmayan müşteriler (lib/musteri-etkinligi):
     erişimi açık oldukları için "dikkat"e düşmüyorlardı. */
  const riskliler = tumSatirlar.filter((satir) => satir.risk && satir.ton !== "danger");
  const urunDagilimi = enCok(tumSatirlar.flatMap((satir) => satir.urunler.map((u) => u.etiket)), 6);
  const durumDagilimi = enCok(tumSatirlar.map((satir) => satir.durum), 6);
  const TURLER: [string | null, string, number][] = [
    [null, "Tümü", tumSatirlar.length],
    ["kurumsal", "Kurumsal", musteriKurumlari.length],
    ["bireysel", "Bireysel", bireyselSatirlar.length],
    ...(grupSatirlar.length ? [["grup", "Grup markaları", grupSatirlar.length] as [string, string, number]] : []),
    /* Arvo'nun kendi kaydı ayrı süzgeçte: grup markası değil, kuralın
       üçüncü türü (lib/kurum-turu). */
    ...(arvoSatirlar.length ? [["arvo", "Arvo", arvoSatirlar.length] as [string, string, number]] : []),
  ];

  /*
    ETKİN SÜZGEÇLERİN ÇİPLERİ (27.11.2026). "Filtreler" kapalıyken de
    süzgeç uygulanıyor; açık bir süzgecin kapalı kutunun arkasında
    kalması "listem neden boş" sorusunun en kolay yolu. Her çip kendi
    süzgecini kaldıran bir bağlantı ve SEÇİMİ korur.

    Tür sekmelerde ve her zaman görünür; çipe girmiyor.
  */
  const etkinFiltreler: { ad: string; deger: string; adres: string }[] = [
    ...(aranan ? [{ ad: "Arama", deger: aranan, adres: adres({ ara: null }) }] : []),
    ...(secilenUrun ? [{ ad: "Ürün", deger: PRODUCTS.find((x) => x.code === secilenUrun)?.name ?? secilenUrun, adres: adres({ urun: null }) }] : []),
    ...(secilenEtkinlik ? [{ ad: "Panel kullanımı", deger: ETKINLIKLER.find((x) => x.kod === secilenEtkinlik)?.ad ?? secilenEtkinlik, adres: adres({ etkinlik: null }) }] : []),
    ...(resmiEksikSuzgeci ? [{ ad: "Resmi bilgi", deger: "Eksik olanlar", adres: adres({ resmi: null }) }] : []),
    /* Sıralama varsayılanı "ad": çip yalnızca değiştirildiğinde. */
    ...(secilenSira && secilenSira !== "ad" ? [{ ad: "Sıralama", deger: SIRALAR.find((x) => x.kod === secilenSira)?.ad ?? secilenSira, adres: adres({ sira: null }) }] : []),
  ];

  /*
    PANELİN LİSTE DİLİ (29.10.2026, konsol yeniden kurulurken). Liste
    iOS satırlarıydı (KListe): tür, paket, kullanıcı, yenileme ve tutar
    tek satırın altına sıkışıyor, sütunlar hizalanmadığı için "en çok
    ödeyen kim" ya da "kimin dönemi bu hafta doluyor" sorusu satır satır
    okunarak yanıtlanıyordu. Ekip ve personel listesiyle aynı tablo:
    hizalı sütunlar, telefonda tek satırlık özet (MobilSatir). Ürün ve
    sıralama iki çip rayıydı; şimdi arama kutusunun yanında iki seçim.
  */
  return <main className="plt talep cari ekip talepler teklifler liste-sayfa konsol-musteriler">
    {/*
      BAŞLIK SADE (27.11.2026 ara kontrolü). Üst etiket ("MÜŞTERİLER")
      başlığı, altındaki sayılar da özet şeridini tekrar ediyordu;
      üçü birden ekranın ilk 460 pikselini yiyor ve liste katlanmanın
      altına düşüyordu. Birincil eylem (Yeni müşteri) araç satırına
      indi: her gün kullanılan şey listenin yanında dursun.
    */}

    {/*
      ÖZET ŞERİDİ KALKTI (29.11.2026, onaylı tasarım panosu).

      Panoda başlığın altında doğrudan araç çubuğu ve liste var; para
      özeti ekranın üstünde durmuyor. Hiçbir sayı kaybolmadı: "Beklenen
      aylık" ve "Dikkat gerektiren" başlığın yanındaki İstatistikler
      düğmesiyle açılan panelde — şeridi 28.11.2026'da iki kutuya
      indiren tur da zaten oraya taşımıştı.
    */}

    {/*
      LİSTE – SEÇİLİ KAYIT (27.11.2026, onaylı tasarım). Ortada liste,
      sağda seçili kaydın paneli; aradaki tek ayrım ince dikey sınır
      (konsol-liste.css). Seçim ADRESTE (?secili=): detay adresi
      paylaşılabilir, yenileme aynı kaydı getirir, geri/ileri liste
      ile kayıt arasında gezer ve süzgeçler kaybolmaz.

      Sağ sütun eskiden istatistik kartıydı; seçim yokken HÂLÂ o
      görünüyor — boş bir kabuk göstermek yerine ekranın en çok
      sorulan sayılarını orada tutmak daha iyi.
    */}
    <div className="kl-duzen" data-secim={seciliSatir ? "var" : "yok"} data-ozet={ozetAcik ? "acik" : "kapali"}>
      <section className="kl-liste" aria-label="Müşteri listesi">
        {/*
          BAŞLIK SATIRI LİSTE SÜTUNUNUN İÇİNDE (29.11.2026, onaylı
          tasarım panosu). Panoda "Müşteriler" ve yanındaki
          "İstatistikler" düğmesi listenin üstünde duruyor, sağ kart
          da onlarla aynı hizada başlıyor.

          Satır daha önce `main`in doğrudan çocuğuydu ve sayfa
          genişliğine yayılıyordu: düğme panodaki yerinden ~470 px
          sağdaydı (ölçüldü: satır 264…1416, liste sütunu 264…896,
          düğme 1235…1367). Sağa dolgu vererek hizalamak mümkün
          değil — panel sütunu sabit genişlikte değil
          (`minmax(360px, 520px)`), hizalayan sayı ilk daralmada
          kayardı.

          Izgaranın doğrudan çocuğu da OLAMAZ: liste ve panel
          dışındaki her çocuk iki gözü birden kaplıyor
          (konsol-liste.css), satır yine sayfa genişliğine yayılırdı.
        */}
        <header className="talep-bas">
          <div className="talep-bas-metin">
            <h1>Müşteriler</h1>
          </div>
          <div className="talep-bas-eylem">
          {/*
            İSTATİSTİKLER BAŞLIĞIN YANINDA TEK DÜĞME (29.11.2026, onaylı
          tasarım panosu). Panoda sağ sütun SEÇİLİ MÜŞTERİ kartı;
          istatistikler ekranın kalıcı bir parçası değil, başlığın
          yanındaki düğmeyle açılan bir görünüm.

          Düğme 29.11.2026'ya kadar yalnızca telefonda görünüyordu
          (panele oradan hiçbir yol yoktu); artık her genişlikte, çünkü
          geniş ekranda da sağ sütunun varsayılanı müşteri kartı.
          Durum adreste (`?ozet=1`): paylaşılabilir ve yenileme aynı
          ekranı getiriyor.
          */}
            <KDugmeBaglanti tur="ikincil" href={adres({ ozet: ozetAcik ? null : "1" })}
              aria-pressed={ozetAcik} className="mu-istatistik">
              <SimgeGrafik boyut={15} />İstatistikler
            </KDugmeBaglanti>
            <details className="os-menu talep-menu">
              <summary className="panel-secondary" aria-label="Diğer işlemler">⋯</summary>
              <div className="os-menu-list" role="menu">
                <Link className="os-menu-item" href="/panel/platform/kullanicilar" role="menuitem">Kullanıcılar</Link>
                <Link className="os-menu-item" href="/panel/platform/subscribers" role="menuitem">Bireysel aboneler</Link>
                <Link className="os-menu-item" href="/panel/platform/billing" role="menuitem">Abonelikler</Link>
              </div>
            </details>
          </div>
        </header>
        {/* Bireysel aboneler ayrı menü değil (02.11.2026); işlemleri (paket
            fiyatı, aboneyi kuruma bağlama) kendi ekranında, buradan açılıyor.
            Not LİSTE SÜTUNUNUN İÇİNDE: `kl-duzen`un doğrudan çocuğu olduğu
            sürece ızgaranın ilk gözünü kapıyor ve liste ikinci göze,
            panel alt satıra kayıyordu — "Bireysel" sekmesinde iki sütun
            yer değiştirmiş görünüyordu (27.11.2026). */}
        {secilenTur === "bireysel" ? (
          <KNot>Bireysel abonelerin paket fiyatı ve kuruma bağlama işlemleri: <Link href="/panel/platform/subscribers">Bireysel abone yönetimi →</Link></KNot>
        ) : null}
        {/*
          BİRİNCİL SATIR: arama · tür · Filtreler · Yeni müşteri.
          Geri kalan süzgeçler "Filtreler"in altında, ETKİN olanlar
          çip olarak görünür kalıyor (konsol-liste.tsx). Hepsi AYNI
          formda: `details` yalnızca görünümü gizliyor, kapalıyken de
          alanlar forma dahil ve süzgeç uygulanmaya devam ediyor.
        */}
        <KonsolArac
          segment={
            <nav className="kl-sekme" aria-label="Tür">
              {TURLER.map(([kod, ad, adet]) => (
                <Link key={kod ?? "tumu"} href={adres({ tur: kod })} className={secilenTur === kod ? "is-active" : undefined} aria-current={secilenTur === kod ? "page" : undefined}>
                  {ad} <small>{sayi(adet)}</small>
                </Link>
              ))}
            </nav>
          }
          ara={
            <form action="/panel/platform/musteriler" className="kl-arac-form" role="search">
              {secilenTur ? <input type="hidden" name="tur" value={secilenTur} /> : null}
              {/* Seçim formla taşınıyor: süzgeç değiştirirken açık kayıt kaybolmasın. */}
              {seciliAnahtar ? <input type="hidden" name="secili" value={seciliAnahtar} /> : null}
              {/*
                ARAMA KUTUSU 40 px VE İKONLU (29.11.2026). Kaynak:
                ArvoLab app/dashboard/editor/project-filters.tsx
                (`.project-filter-search`) ve Kaynaklar ekranındaki 40 px
                arama. Eskiden çıplak `<input type="search">` idi ve
                konsolda hiçbir kuralı yoktu: boy tarayıcı varsayılanına
                kalıyor, ölçülen yükseklik 23 px — yanındaki düğmelerin
                ortasında asılı duran bir çizgi.
              */}
              {/*
                YER TUTUCU KISA, ERİŞİLEBİLİR AD TAM (29.11.2026).
                390 px'te "Ad, e-posta, telefon ya da ürün" kutuya
                sığmıyor ve "…ya da" diye kesiliyordu; yarım kalan bir
                ipucu hiç ipucu olmamasından kötü. Neyin arandığı artık
                erişilebilir adda ve imleç ipucunda; ARAMA DAVRANIŞI
                değişmedi — sunucu yine ad, e-posta, telefon ve ürün
                üzerinden süzüyor. Kaynak: ArvoLab kaynak-alani.tsx
                aynı ayrımı yapıyor.
              */}
              <KArama etiket="Müşteri ara (ad, e-posta, telefon ya da ürün)" name="ara" defaultValue={aranan} placeholder="Müşteri ara" maxLength={100} />
              {/* Kutunun açıklığı formla da taşınıyor: bir süzgeç
                  değişince (seçici formu gönderiyor) kutu
                  kapanmasın. */}
              {filtreAcik ? <input type="hidden" name="filtre" value="1" /> : null}
              <KonsolFiltreler etkinSayisi={etkinFiltreler.length} acik={filtreAcik}
                degistirAdresi={adres({ filtre: filtreAcik ? null : "1" })}>
                {/*
                  SÜZGEÇLER BAĞLAM SEÇİCİSİYLE (29.11.2026). Kaynak:
                  ArvoLab app/dashboard/_components/secici.tsx + os5
                  görünümü; aynı dosyanın kuralı gereği liste
                  çubuğunda bu seçici, FORMDA yerel <select> kalıyor.
                  Eskiden `OtomatikSecim` ile işletim sisteminin gri
                  menüsüydü: seçili değer bağlamsız okunuyordu ("Bütün
                  ürünler" neyin süzgeci?) ve durum rengi hiç
                  görünmüyordu. Ön ek ("Ürün:") bağlamı düğmenin
                  üstünde tutuyor, yani kutu kapalıyken de ne süzdüğü
                  okunuyor.
                */}
                <KSecici name="urun" deger={secilenUrun ?? ""} otomatikGonder etiket="Ürün" onEk="Ürün"
                  gruplar={[{ secenekler: [
                    { deger: "", etiket: "Bütün ürünler" },
                    ...PRODUCTS.map((p) => ({ deger: p.code, etiket: `${p.name} (${sayi(urunSayisi(p.code))})` })),
                  ] }]} />
                <KSecici name="etkinlik" deger={secilenEtkinlik ?? ""} otomatikGonder etiket="Panel kullanımı" onEk="Kullanım"
                  gruplar={[{ secenekler: [
                    { deger: "", etiket: "Bütün kullanım" },
                    /* Ton noktası: "sessiz" uyarı, "aktif" başarı — renk listede de görünüyor. */
                    ...ETKINLIKLER.map((x) => ({ deger: x.kod, etiket: `${x.ad} (${sayi(tumSatirlar.filter((satir) => satir.etkinlik?.hal === x.kod).length)})`, ton: x.kod === "aktif" ? "success" : x.kod === "sessiz" ? "warning" : undefined })),
                  ] }]} />
                <KSecici name="resmi" deger={resmiEksikSuzgeci ? "eksik" : ""} otomatikGonder etiket="Resmi bilgi" onEk="Resmi bilgi"
                  gruplar={[{ secenekler: [
                    { deger: "", etiket: "Bütün resmi bilgi" },
                    { deger: "eksik", etiket: `Eksik olanlar (${sayi(tumSatirlar.filter((satir) => satir.resmiEksikler?.length).length)})`, ton: "warning" },
                  ] }]} />
                <KSecici name="sira" deger={secilenSira} otomatikGonder etiket="Sıralama" onEk="Sırala"
                  /* "Gelire göre" finans yetkisi olmayan kurucuda yok:
                     sıralama tutarı yazmasa da müşterileri ücretlerine
                     göre diziyor. */
                  gruplar={[{ secenekler: SIRALAR.filter((x) => x.kod !== "gelir" || finansAcik).map((x) => ({ deger: x.kod, etiket: x.ad })) }]} />
              </KonsolFiltreler>
            </form>
          }
          eylem={
            /* Yeni müşteri kurulumu (14.10.2026): kiracı sayfası kaldırıldı,
               sihirbaz buraya taşındı. Çalışma alanı adı bütün kurumlar
               arasında benzersiz olmalı; Arvo'nun kendi kurumları dahil.
               Form DIŞINDA: içeride olsaydı çekmeceyi açan düğme formu
               gönderirdi. */
            <PanelDrawer triggerLabel="Yeni müşteri" triggerClassName={kDugmeSinifi()} kicker="YENİ MÜŞTERİ" title="Yeni müşteri kurulumu" description="Dört adımda kurum, paket ve sahip hesabı hazırlanır; davet otomatik gönderilir.">
              <NewOrganizationWizard
                action={createCustomerOrganization}
                plans={((paketler ?? []) as { code: string; name: string }[]).map((p) => ({ code: String(p.code), name: paketAdi(String(p.code)) || String(p.name) }))}
                existingSlugs={((kayitTarihleri ?? []) as { slug: string }[]).map((k) => k.slug)}
              />
            </PanelDrawer>
          }
        />
        <KonsolEtkinFiltreler cipler={etkinFiltreler} temizleAdresi={adres({ urun: null, etkinlik: null, resmi: null, sira: null, ara: null })} />

        {/* Arama yapıldığında ikinci bir sorgu bütün tabloyu tarıyor
            (sunucuDeseni): tavsiye doğru, arama listeyle sınırlı değil. */}
        {eksikKapsam ? (
          <KNot ton="uyari">
            Bireysel abonelerin en yeni {sayi(LISTE_SINIRI)} kaydı listeleniyor (toplam {sayi(toplamAbone)}). Daha eski bir aboneyi görmek için arama kutusunu kullanın: arama listeyle sınırlı değil, bütün kayıtlara bakar.
          </KNot>
        ) : null}

        {/* Toplu işlem (29.10.2026): seçilenlere hatırlatma e-postası, CSV. */}
        {liste.length ? <TopluIslem satirlar={liste.map((satir): CsvSatiri => ({
          secim: satir.secim, tur: TUR_ADI[satir.tur], ad: satir.ad, eposta: satir.eposta ?? null, telefon: satir.telefon ?? null,
          urunler: satir.urunler.map((u) => u.etiket).join(", "), paket: satir.paket ?? null, kullanici: satir.kullanici ?? null,
          /* CSV'de tutar KENDİ biriminde ve birim yazılı: tek sayı iki
             birimi taşıyamıyordu. */
          /* Finans kapalıysa sütun DOSYADAN DA çıkıyor (aşağıdaki
             `finansAcik`): boş bir "Aylık" sütunu "ücreti yok" diye
             okunur ve dışa aktarım yetkinin dışına çıkmanın en sessiz
             yoludur. */
          durum: satir.durum, aylik: finansAcik && satir.kalemler.length ? toplamYaz(satir.kalemler) : null,
          yenileme: satir.yenileme, olusma: satir.olusma,
        }))} finansAcik={finansAcik} /> : null}

        {/* Kaydırma konumu: kayıt açıp kapatınca liste başa sarmıyor. */}
        <KonsolListeKaydirma anahtar={kaydirmaAnahtari("/panel/platform/musteriler", { tur, ara, urun, sira, etkinlik: etkinlikParam, resmi })} adres={adres({})} />
        {/* Çekmece kapanınca odak seçili satıra dönüyor (klavye). */}
        <KonsolSecimOdagi secili={seciliAnahtar ?? null} />
        <div className="kl-liste-govde">
        {liste.length ? (
          <div className="talep-tablo">
            <table className="crm-data-table" data-cols="konsol-musteri">
              <thead>
                <tr>
                  {/*
                    SÜTUNLAR ONAYLI TASARIM PANOSUNDAN (29.11.2026):
                    Ad / Unvan · Tür · Durum · Oluşturma tarihi · ⋯.

                    "Ürün" sütunu panoda yok; kaybolmadı, seçili
                    kaydın paneline geçti (orada zaten yazıyordu).
                    Seçim kutusu panoda da yok ama TOPLU İŞLEM
                    korunacak diye duruyor — kutu ilk sütunda ve
                    dar: panonun satır yüksekliği ve hizası
                    bozulmuyor.
                  */}
                  <th className="mu-secim" aria-label="Seç"></th>
                  <th>Ad / Unvan</th>
                  <th>Tür</th>
                  <th>Durum</th>
                  <th>Oluşturma tarihi</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {liste.map((satir) => (
                  <tr key={satir.anahtar}
                    className={[satir.ton === "neutral" ? "is-pasif" : null, satir.secim === seciliAnahtar ? "is-secili" : null].filter(Boolean).join(" ") || undefined}>
                    <td className="mu-secim"><input type="checkbox" form="mu-toplu" name="secim" value={satir.secim} aria-label={`${satir.ad} seç`} /></td>
                    <td data-label="Ad / Unvan">
                      {/* Satır SEÇİYOR, tam kartı açmıyor: kart
                          panelin baskın eylemi. Adres değiştiği için
                          seçim paylaşılabilir ve geri tuşu çalışıyor.

                          PANODA SATIR TEK SATIR: avatar ve alt bilgi
                          yok, yalnızca ad. Alt bilgideki paket ve
                          "resmi bilgi eksik" uyarısı kaybolmadı —
                          ikisi de seçili kaydın panelinde. */}
                      <Link className="crm-row-link" href={adres({ secili: satir.secim })}
                        /* Çekmece kapanınca odak buraya dönüyor
                           (KonsolSecimOdagi); anahtar seçimin kendisi. */
                        data-satir={satir.secim}
                        aria-label={`${satir.ad} kaydını seç`}
                        aria-current={satir.secim === seciliAnahtar ? "true" : undefined}>
                        <span className="crm-table-title" title={satir.ad}>{satir.ad}</span>
                      </Link>
                    </td>
                    <td data-label="Tür"><span className="mu-tur">{TUR_ADI[satir.tur]}</span></td>
                    <td data-label="Durum">
                      {/*
                        PANODA DURUM NOKTA + YAZI (29.11.2026): hap
                        zemini yok, renk noktada. Tonlar değişmedi.

                        SAĞLIK SATIRI LİSTEDEN ÇIKTI: panoda satır TEK
                        SATIR ve sağlık notu satırı ikiye katlıyordu.
                        Bilgi kaybolmadı — seçili kaydın panelinde
                        "Sağlık" alanı olarak duruyor ve İstatistikler'in
                        "Dikkat" sekmesinde zaten listeleniyor. Dikkat
                        isteyen kayıt sessizleşmesin diye nokta uyarı
                        tonunu taşımaya devam ediyor.
                      */}
                      <span className="mu-durum" data-tone={satir.ton}
                        title={satir.saglik && satir.saglik.seviye !== "iyi" ? `${SAGLIK_ADI[satir.saglik.seviye]} · ${satir.saglik.nedenler.join(" · ")}` : undefined}>
                        {satir.durum}
                      </span>
                    </td>
                    <td data-label="Oluşturma tarihi"><span className="crm-table-sub">{satir.olusma ? tarih(satir.olusma) : "—"}</span></td>
                    <td className="crm-table-actions"><span className="crm-row-chevron" aria-hidden="true">›</span></td>
                    {/* Telefonda da satır SEÇİYOR: masaüstüyle aynı
                        davranış, detay tam genişlikte açılıyor ve
                        "Listeye dön" süzgeci koruyor. Eskiden doğrudan
                        tam karta gidiyordu; aynı satır iki cihazda iki
                        ayrı yere götürüyordu. Tam kart panelden bir
                        tık uzakta. */}
                    {/*
                      TELEFON SATIRI PANODAKİ GİBİ: ad, türü ve durum
                      (29.11.2026). Tutar, yenileme ve sağlık işaretleri
                      satırı dört satıra çıkarıyordu; panoda satır iki
                      satır. Üçü de kaydın panelinde duruyor ve panele
                      satıra dokununca gidiliyor.
                    */}
                    <MobilSatir
                      href={adres({ secili: satir.secim })}
                      baslik={satir.ad}
                      durum={{ etiket: satir.durum, ton: satir.ton }}
                      alt={[TUR_ADI[satir.tur]]}
                      ok
                    />
                  </tr>
                ))}
              </tbody>
            </table>
            <SatirTiklama />
          </div>
        ) : (
          <div className="crm-empty-state talep-bos-kutu ek-bos">
            <h2>{aranan ? `“${aranan}” ile eşleşen müşteri yok` : "Bu süzgeçte müşteri yok"}</h2>
            <p>Aramayı ya da süzgeci değiştirip yeniden deneyin.</p>
            <div className="crm-empty-actions"><Link className="panel-secondary" href="/panel/platform/musteriler">Süzgeci temizle</Link></div>
          </div>
        )}
        </div>
      </section>

      {/* Sağ sütun süzgeçten BAĞIMSIZ: her zaman bütün müşterileri
          anlatır; seçili sekmeye göre değişseydi "kaç müşterim var"
          sorusunun yanıtı da değişirdi. Ekip listesindeki sekmeli kart. */}
      <aside className="kl-panel" aria-label={seciliSatir ? `${seciliSatir.ad} önizlemesi` : "Müşteri istatistikleri"}>
        {seciliSatir ? (
          <>
            <Link className="kl-geri" href={adres({ secili: null })}><span aria-hidden="true">‹</span> Listeye dön</Link>
            <KonsolPanelEsc kapatAdresi={adres({ secili: null, pencere: null })} />
            {/*
              BAŞLIKTA AD VE TÜR (30.11.2026, mockup). Eskiden adın
              altında DURUM vardı; mockup orada müşteri türünü
              istiyor ve ikisini alt alta koymak başlığı üç satıra
              çıkarıyordu. Durum kaybolmadı: listede satırın kendi
              sütununda ve aşağıda "Genel Bilgiler"in ilk alanında.
            */}
            <KonsolPanelBas
              baslik={seciliSatir.ad}
              altBilgi={<p className="kl-panel-tur">{TUR_ADI[seciliSatir.tur]}</p>}
              kapatAdresi={adres({ secili: null })}
            />
            {/* Sekmeler TAM KARTA gidiyor: paneldeki önizleme liste
                verisinden çiziliyor, öteki bölümler kendi okumalarını
                yapıyor ve onları burada taklit etmek yanlış olurdu. */}
            {/* SÜZGECİN DIŞINDA KALAN KAYIT (27.11.2026). Seçili
                kayıt listede görünmüyorsa panel sessizce durmamalı:
                kullanıcı solda bulamadığı bir kaydın detayına bakıyor
                ve nedenini bilmeli. Süzgeci temizleyen bağlantı
                SEÇİMİ koruyor. */}
            {!seciliListedeMi ? (
              <KNot ton="uyari">
                Bu kayıt geçerli süzgeçte görünmüyor.{" "}
                <Link href={`/panel/platform/musteriler?secili=${encodeURIComponent(seciliSatir.secim)}`}>Süzgeci temizle →</Link>
              </KNot>
            ) : null}
            {/*
              SEKMELER ÇEKMECENİN İÇİNDE (30.11.2026, referans paket).
              Üçü tam karta atlıyordu ve o an arama, süzgeç ve kaydırma
              konumu kayboluyordu; kullanıcı listeye dönmek için geri
              tuşuna basmak zorundaydı. Şimdi her sekme aynı adreste
              bir parametre, panel sunucuda yeniden çiziliyor.
              "Müşteri kartını aç" tam sayfayı açmaya devam ediyor.
            */}
            <KonsolPanelSekmeleri
              etkin={cekmeceSekme}
              sekmeler={cekmeceSekmeleri(seciliSatir.tur, finansAcik).map((x) => ({
                anahtar: x.kod,
                etiket: x.ad,
                adres: adres({ secili: seciliSatir.secim, pencere: x.kod === "bilgiler" ? null : x.kod }),
              }))}
            />
            {/* YETKİSİ OLMAYAN SEKME SESSİZCE DÜŞMÜYOR: finans alanı
                kapalı bir kurucu ?pencere=odemeler ile geldiğinde neden
                başka bir şey gördüğünü bilmeli. */}
            {cekmeceYetkisiz ? <KNot ton="uyari">Ödemeler bölümü Finans yetkisi gerektiriyor; Bilgiler sekmesi açıldı.</KNot> : null}
            {cekmeceSekme !== "bilgiler" ? (
              <MusteriCekmecesi
                supabase={supabase}
                sekme={cekmeceSekme}
                finansAcik={finansAcik}
                kayit={{
                  tur: seciliSatir.tur,
                  kurumId: seciliSatir.secim.startsWith("kurum:") ? seciliSatir.secim.slice(6) : null,
                  aboneId: seciliSatir.secim.startsWith("abone:") ? seciliSatir.secim.slice(6) : null,
                  href: seciliSatir.href,
                }}
              />
            ) : (
            <KonsolPanelAlanlar alanlar={[
              /* Durum başlıktan buraya geldi: başlıkta artık tür var
                 (mockup). Nokta + yazı, listedeki sütunla aynı dil. */
              { ad: "Durum", deger: <span className="mu-durum" data-tone={seciliSatir.ton}>{seciliSatir.durum}</span> },
              { ad: "Tür", deger: TUR_ADI[seciliSatir.tur] },
              { ad: "Ürünler", deger: seciliSatir.urunler.length ? seciliSatir.urunler.map((u) => u.etiket).join(", ") : <span className="crm-table-sub">Ürün yok</span> },
              ...(seciliSatir.paket ? [{ ad: "Paket", deger: seciliSatir.paket }] : []),
              ...(seciliSatir.kullanici ? [{ ad: "Kullanıcı", deger: seciliSatir.kullanici }] : []),
              /* LİSANS ÜCRETİ FİNANS (30.11.2026, kurum sahibinin
                 kararı). Paket adı, lisans durumu ve kalan AI kredisi
                 teknik rolde kalıyor; ücret ve ondan türetilen her
                 toplam kapanıyor. */
              ...(finansAcik ? [{ ad: "Aylık", deger: seciliSatir.kalemler.length ? `${toplamYaz(seciliSatir.kalemler)}${seciliSatir.birimsizKalem ? " · birimi tanınmayan kayıt toplama girmedi" : ""}` : seciliSatir.birimsizKalem ? <span className="k-ios-eksik">Birim tanımsız</span> : seciliSatir.ucretGirilmedi ? <span className="k-ios-eksik">Ücret girilmemiş</span> : <span className="crm-table-sub">—</span> }] : []),
              { ad: "Yenileme", deger: seciliSatir.yenileme ? tarih(seciliSatir.yenileme) : <span className="crm-table-sub">—</span> },
              ...(seciliSatir.olusma ? [{ ad: "Kayıt tarihi", deger: tarih(seciliSatir.olusma) }] : []),
              ...(seciliSatir.etkinlik ? [{ ad: "Panel kullanımı", deger: seciliSatir.etkinlik.yazi }] : []),
              ...(seciliSatir.resmiEksikler?.length ? [{ ad: "Resmi bilgi", deger: <span className="k-ios-eksik">{seciliSatir.resmiEksikler.length} alan eksik</span> }] : []),
              /*
                SAĞLIK LİSTEDEN BURAYA GELDİ (29.11.2026, onaylı
                tasarım panosu). Panoda liste satırı tek satır;
                "Riskli · yenileme yakın, panel kullanılmıyor" notu
                satırı ikiye katlıyordu. Bilgi silinmedi: nedenleriyle
                burada ve İstatistikler'in "Dikkat" sekmesinde.
              */
              ...(seciliSatir.saglik && seciliSatir.saglik.seviye !== "iyi"
                ? [{ ad: "Sağlık", deger: <span className="k-ios-eksik">{SAGLIK_ADI[seciliSatir.saglik.seviye]} · {seciliSatir.saglik.nedenler.join(" · ")}</span> }]
                : []),
            ]} />
            )}
            {/* Panelin TEK baskın eylemi: tam kart. Öteki işlemler
                (lisans, kullanıcı, not) orada ve yetkisi orada
                denetleniyor. */}
            <div className="kl-panel-eylem">
              {/* Kart AÇIK SEKMEYLE aynı bölümden açılıyor: çekmecede
                  Hareketler'e bakan kullanıcı tam kartta da orada
                  başlamalı. Bireysel abonenin kartı yok; href abone
                  listesine gidiyor ve orada "pencere" diye bir şey de
                  yok, o yüzden yalnızca kurumsalda ekleniyor. */}
              <Link className="panel-primary" href={seciliSatir.secim.startsWith("kurum:") && cekmeceSekme !== "bilgiler" ? `${seciliSatir.href}?pencere=${cekmeceSekme}` : seciliSatir.href}>
                {seciliSatir.secim.startsWith("kurum:") ? "Müşteri kartını aç" : "Abone listesinde aç"}
              </Link>
            </div>
          </>
        ) : seciliAnahtar ? (
          /* SEÇİLİ ANAHTAR ÇÖZÜLEMEDİ: kayıt silinmiş ya da artık
             erişilemiyor. Sessizce listeye düşmek yanlış — kullanıcı
             paylaşılan bir adresi açmış olabilir ve ne olduğunu
             bilmeli. */
          <>
            <Link className="kl-geri" href={adres({ secili: null })}><span aria-hidden="true">‹</span> Listeye dön</Link>
            <KonsolPanelBos
              ton="uyari"
              baslik="Kayıt bulunamadı"
              aciklama="Bu kayıt silinmiş ya da artık erişilebilir değil. Listeden başka bir kayıt seçebilirsiniz."
              eylem={<Link className="panel-secondary" href={adres({ secili: null })}>Listeye dön</Link>}
            />
          </>
        ) : (
          <>
        {/* Telefonda özet açıkken listeye dönüş; geniş ekranda `kl-geri`
            zaten gizli, panel listenin yanında duruyor. */}
        <Link className="kl-geri" href={adres({ ozet: null })}><span aria-hidden="true">‹</span> Listeye dön</Link>
        <TalepAkis kimlik="musteri-sag" sinif="ek-sag" etiket="Müşteri istatistikleri"
          sekmeler={["İstatistikler", dikkatliler.length + riskliler.length ? `Dikkat · ${dikkatliler.length + riskliler.length}` : "Dikkat", ...(grupIci.gorunur && finansAcik ? ["Grup içi"] : [])]}>
          <IstatistikKarti
            kapsam="bütün kayıtlar"
            /*
              "Beklenen aylık" buradan kalktı: aynı tutar şeritte de
              yazıyordu ve iki yüzeyde aynı sayıyı göstermek ekranı
              büyütüyor, kararı kolaylaştırmıyordu. Burada yalnızca
              şeritte OLMAYAN kırılımlar var.
            */
            kutular={[
              /*
                KULLANIMDA ÜST ŞERİTTEN BURAYA GELDİ (29.11.2026).
                Şerit telefonda iki kutuyla tek ızgara satırına
                sığıyor; üçüncü kutu ikinci bir satır açıyor ve
                listeyi aşağı itiyordu. "Kullanımda" bir KARAR sayısı
                değil bir kırılım — toplam kurum bilgisiyle birlikte
                anlamlı, o da burada.
              */
              /*
                ŞERİT KALKINCA İKİ KARAR SAYISI BURAYA DÖNDÜ
                (29.11.2026, onaylı tasarım panosu): panoda ekranın
                üstünde özet şeridi yok ve "Beklenen aylık" ile
                "Dikkat gerektiren" başka hiçbir yerde yazmıyordu.
                Tutar birim birim (para-satirlari): tek satıra
                yazılınca iki para birimi tek tutar gibi okunuyordu.
              */
              /* "Beklenen aylık" lisans ücretlerinin toplamı: finans
                 yetkisi olmayan kurucuda kutu hiç çizilmiyor. */
              ...(finansAcik ? [{ ad: "Beklenen aylık", deger: birimSatirlari(kurumsalGelir), alt: "ödeyen kurumlar" }] : []),
              { ad: "Dikkat gerektiren", deger: sayi(dikkatliler.length + riskliler.length), alt: "kurulum/erişim sorunu ya da yenileme riski", ton: dikkatliler.length + riskliler.length ? "uyari" : undefined },
              { ad: "Kullanımda", deger: sayi(kurumsalKullanimda), alt: `${sayi(musteriKurumlari.length)} kurumdan` },
              { ad: "Bireysel ödüyor", deger: sayi(bireyselOdeyen), alt: `${sayi(bireyselDeneme)} denemede` },
              { ad: "Erişimi kapalı", deger: sayi(bireyselKapali + kurumsalSorunlu), alt: "kurumsal ve bireysel", ton: bireyselKapali + kurumsalSorunlu ? "uyari" : undefined },
            ]}
            gruplar={[
              { baslik: "Ürüne göre", satirlar: urunDagilimi.map(([ad, adet]) => ({ ad, adet })) },
              { baslik: "Duruma göre", satirlar: durumDagilimi.map(([ad, adet]) => ({ ad, adet })) },
            ]}
          />
          <section className="ek-panel" aria-label="Dikkat gerektirenler">
            {dikkatliler.length ? <>
              <p className="ek-not" data-tone="danger">Kurulumu hatada kalan, askıya alınan ya da erişimi kapanan kayıtlar.</p>
              <ul className="pu-liste">
                {dikkatliler.map((satir) => (
                  <li key={satir.anahtar}>
                    <Link href={satir.href}>
                      <span className="pu-govde"><b>{satir.ad}</b><small>{[TUR_ADI[satir.tur], satir.urunler.map((u) => u.etiket).join(", ")].filter(Boolean).join(" · ")}</small></span>
                      <span className="status-pill" data-tone="danger">{satir.durum}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </> : null}
            {riskliler.length ? <>
              <p className="ek-not" data-tone="warning">Yenilemesi 30 gün içinde, son 7 günde paneli kullanmamış müşteriler. Yenilemeden önce arayın.</p>
              <ul className="pu-liste">
                {riskliler.map((satir) => (
                  <li key={`r-${satir.anahtar}`}>
                    <Link href={satir.href}>
                      <span className="pu-govde"><b>{satir.ad}</b><small>{[satir.etkinlik?.yazi, satir.yenileme ? `yenileme ${tarih(satir.yenileme)}` : null].filter(Boolean).join(" · ")}</small></span>
                      <span className="status-pill" data-tone="gold">Yenileme riski</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </> : null}
            {!dikkatliler.length && !riskliler.length ? <p className="ek-bos-kucuk">Dikkat gerektiren kayıt yok.</p> : null}
          </section>
          {/* "Grup içi değer" de liste fiyatından türeyen bir tutar
              listesi: finans kapalıyken sekmesiyle birlikte düşüyor
              (sekme listesi aşağıda aynı koşula bakıyor). */}
          {grupIci.gorunur && finansAcik ? (
            <section className="ek-panel" aria-label="Grup içi değer">
              <p className="ek-not">ArvoOS&apos;un grup markalarına ve kendi kaydına sağladığı değer, liste fiyatıyla. Müşteri gelirine girmez.</p>
              <ul className="pu-liste">
                {grupIci.satirlar.map((satir) => (
                  <li key={satir.anahtar}>
                    <Link href={satir.href}>
                      <span className="pu-govde"><b>{satir.ad}</b><small>{TUR_ADI[satir.tur]}</small></span>
                      <span className="mu-grup-tutar">{satir.kalemler.length ? toplamYaz(satir.kalemler) : <span className="k-ios-eksik">{satir.birimsizKalem ? "Birim tanımsız" : "Ücret yok"}</span>}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="ek-alt mu-toplam">Toplam <b>{toplamYaz(grupDegeri, "₺0,00")}</b> / ay</p>
            </section>
          ) : null}
        </TalepAkis>
          </>
        )}
      </aside>
    </div>
  </main>;
}
