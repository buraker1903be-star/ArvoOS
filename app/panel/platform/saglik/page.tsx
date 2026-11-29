import MIGRATION_IZLERI from "@/lib/migration-izleri.json";
import { paketLimitleriOku } from "../paket-limitleri-oku";
import { konsolAlaniniAc } from "../konsol-alani";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { depolamaKullanimi } from "@/lib/lisans-olcumleri";
import { eksikMesajAyarlari, mesajAyarlari } from "@/lib/platform-mesaj-ayarlari";
import { pushYapilandi } from "@/lib/anlik-bildirim-gonder";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { getPanelContext } from "@/lib/panel-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { arvolabKopyalari, getArvolabBridgeHealth } from "@/lib/arvolab";
import { arcKopyalari, getArcBridgeHealth } from "@/lib/arc-bridge";
import { randevuKopyalari, getRandevuBridgeHealth } from "@/lib/randevu-bridge";
import { eskiKopyalar } from "@/lib/kopya-denetimi";
import { kotaDurumu, kotayaGoreSirala } from "@/lib/kota-durumu";
import { fazlaVerilen, limitSapmalari } from "@/lib/paket-limitleri";
import { musteriMi } from "@/lib/kurum-turu";
import { bekleyenKrediler } from "@/lib/ai-kredi-yukleme";
import { getPaymentIncidents, incidentLabels, incidentNotes } from "@/lib/payment-incidents";
import { cronAralikMetni, cronDurumlari, cronIsleri, cronSorunlari, type CronKaydi, type CronDurumu } from "@/lib/cron-isleri";
import type { ReactNode } from "react";
import { hataTeshisi, ZAMANLAYICI_TESHISI } from "@/lib/hata-teshisi";
import { TeshisKarti } from "./teshis-karti";
import { kosuOzeti, type Kosu } from "@/lib/cron-gecmisi";
import { basHarfleri, PAKET_ADI, gecenSure, para, sayi, tarihSaat } from "../bicim";
import { KNot } from "../konsol-ui";
import { MobilSatir } from "../../crm/table-cells";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { TalepAkis } from "../../crm/kayit-detay/kayit-akis";
import "../platform.css";
import "../../hr/hr.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../finans.css";

/*
  SİSTEM SAĞLIĞI (14.10.2026).

  Konsolun söylediği her "bir şey bozuk" uyarısı ayrı bir ekrandaydı:
  köprü kopması ana sayfada bir satır, karşılıksız ödeme Ödemeler
  sayfasında bir bölüm, kota aşımı kiracı listesinde bir rozet, bayat
  ürün kopyası yine ana sayfada tek cümle. Kurucu "bugün bir şey mi
  bozuldu" sorusunu dört ekranı gezerek yanıtlıyordu — ve üçü de
  bakılmadığında sessiz kalıyordu.

  Bu sayfa YENİ BİR ÖLÇÜM YAPMIYOR: var olan dört kaynağı tek yerde
  topluyor. Yeni bir doğruluk iddiası getirmediği için de yeni bir
  yanılma yolu açmıyor.

  Okunamayan kaynak "sorun yok" diye gösterilmez: her bölüm okunup
  okunamadığını ayrıca yazar. Bir gelen kutusunda da, bir sağlık
  ekranında da söylenebilecek en yanlış şey budur.
*/

const PENDING_STATES = new Set(["creating", "inviting_owner", "waiting_owner"]);

/*
  Şimdiki zaman MODÜL KAPSAMINDA okunuyor: `new Date()` render gövdesinde
  react-hooks saflık kuralını bozuyor (bu dosyada bir kez yaşandı).
*/
const simdiMs = () => Date.now();

function cronTablosu(satirlar: CronKaydi[], baslangic: Date | null) {
  return cronDurumlari(satirlar, new Date(), baslangic);
}

const CRON_DURUM: Record<CronDurumu["durum"], { etiket: string; ton: string }> = {
  tamam: { etiket: "Çalışıyor", ton: "success" },
  gecikti: { etiket: "Gecikti", ton: "danger" },
  dustu: { etiket: "Son koşma düştü", ton: "warning" },
  hic: { etiket: "Kayıt yok", ton: "neutral" },
};

/** Kaydın ayrıntısındaki ilk hata cümlesi (varsa). */
function cronHataMetni(ayrinti: unknown): string | null {
  const hata = (ayrinti as { hata?: unknown } | null)?.hata;
  if (typeof hata === "string" && hata) return hata;
  if (Array.isArray(hata) && typeof hata[0] === "string" && hata[0]) return hata[0];
  return null;
}

type Kiraci = {
  id: string; name: string; display_name: string | null; kind: string | null; grup_markasi: boolean | null;
  provisioning_state: string; license_status: string | null; plan_code: string | null;
  user_limit: number | null; storage_limit_mb: number | null; aktif_uye: number;
};

/* Eksik nesnenin türü ekranda Türkçe (lib/migration-izleri). */
const TUR_ADI: Record<string, string> = { tablo: "tablo", sutun: "sütun", islev: "işlev", tetikleyici: "tetikleyici" };

export default async function SistemSagligiPage({ searchParams }: { searchParams: Promise<{ sekme?: string }> }) {
  const { sekme: istenenSekme } = await searchParams;
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) notFound();
  konsolAlaniniAc(konsolKapsami, "sistem");
  /* Eski "Platform ayarları" sekmesinin bağlantıları Ayarlar'a gider (02.11.2026). */
  if (istenenSekme === "ayar") redirect("/panel/platform/ayarlar?bolum=baglantilar");
  const admin = createAdminClient();

  /*
    TEK TUR (02.11.2026, hızlandırma). Sayfa altı ayrı turda bekliyordu:
    veritabanı okumaları, sonra köprü ve kopyalar, sonra kredi siparişleri,
    sonra kurulum günlüğü, sonra iş başına geçmiş, sonra son posta hatası —
    her biri öncekinin bitmesini bekliyordu ama hiçbiri öncekinin SONUCUNA
    bakmıyordu. Canlıda p75 1,7 sn'ye çıkıyordu (köprüler uzak veritabanı).
    Hepsi şimdi aynı anda başlıyor; sayfa en yavaş tek okuma kadar sürüyor.
    İş başına geçmişin listesi veritabanından değil vercel.json'dan
    (cronIsleri), o yüzden o da baştan başlayabiliyor.
  */
  const ikinciTur = Promise.all([
    getArvolabBridgeHealth(),
    getArcBridgeHealth(),
    getRandevuBridgeHealth(),
    arvolabKopyalari(),
    arcKopyalari(),
    randevuKopyalari(),
    getPaymentIncidents(),
    /*
      UYGULANMAMIŞ MIGRATION (02.11.2026). Otomatik proforma migration'ı
      canlıya dört gün uygulanmadan kaldı ve kimse fark etmedi; sebep
      yalnızca sunucu günlüğündeydi. Kodun beklediği nesneler
      (lib/migration-izleri.json) canlıda var mı, burada soruluyor.
    */
    admin ? admin.rpc("platform_sema_eksikleri", { p_izler: MIGRATION_IZLERI }) : Promise.resolve(null),
  ]);
  /*
    ÖDENMİŞ AMA YÜKLENEMEMİŞ AI KREDİSİ (lib/ai-kredi-yukleme). Kurtarma
    işi on dakikada bir deniyor; burada görünen satır, denemenin hâlâ
    başarısız olduğu anlamına geliyor. Okuma düşerse LİSTE DEĞİL HATA
    tutuluyor: "bekleyen kredi yok" ile "bakamadım" aynı şey değil.
  */
  const krediIstegi = admin
    ? bekleyenKrediler(admin).then((veri) => ({ veri, hata: null as string | null }))
      .catch((hata: unknown) => ({ veri: [], hata: hata instanceof Error ? hata.message : String(hata) }))
    : Promise.resolve({ veri: [], hata: null as string | null });
  /* Kurulum günlüğü yalnızca sunucu anahtarıyla okunuyor; anahtar yoksa
     satır hiç çizilmiyor ("0 hata" yazmak okunamayanı temiz göstermek). */
  /* Promise.resolve: Supabase sorgusu tembel, then çağrılana kadar istek
     gitmiyor; sarmalamadan atamak isteği aşağıdaki await'e kadar BAŞLATMAZDI. */
  const kurulumIstegi = admin
    ? Promise.resolve(admin.from("provisioning_audit_logs").select("id,organization_id,action,result,state,created_at,details")
        /*
          DEĞER 'failed', 'error' DEĞİL (14.10.2026). Sütunun kısıtı
          ('started','success','failed') 'error'a hiç izin vermiyor:
          sorgu hata vermiyor, sessizce SIFIR satır dönüyordu ve kart
          "Kurulum hatası yok" demeyi hiçbir koşulda bırakamıyordu.
          Yanlış sütun adı üretimde hata verir ve bir yerde yakalanır,
          yanlış DEĞER hiç iz bırakmaz — bu yüzden daha sinsi.
        */
        .eq("result", "failed").order("created_at", { ascending: false }).limit(10))
    : Promise.resolve({ data: null, error: null });
  /*
    "TANIMLI" İLE "ÇALIŞIYOR" AYNI ŞEY DEĞİL. Denetim yalnızca ortam
    değişkeninin varlığına bakıyor: iptal edilmiş ya da yanlış
    kopyalanmış bir anahtar da "Bağlı" görünür, gönderim ise sessizce
    düşer. Tek gerçek kanıt, YAPILMIŞ bir gönderim: otomatik proforma her
    denemenin sonucunu satıra yazıyor (gonderim_hatasi); en yeni hata.
  */
  const postaIstegi = admin
    ? Promise.resolve(admin.from("platform_proformalari")
        .select("proforma_no,gonderim_hatasi,duzenleme_tarihi")
        .not("gonderim_hatasi", "is", null)
        .order("duzenleme_tarihi", { ascending: false })
        .limit(1))
    : Promise.resolve({ data: null, error: null });
  /*
    ÇALIŞMA GEÇMİŞİ (02.11.2026, lib/cron-gecmisi): her işin son 20
    çalışması — "ne zamandan beri düşüyor, sürekli mi arada bir mi".
    İş başına bir sorgu (iş sayısı vercel.json kadar, bir düzine altı),
    dizin (is_adi, basladi_at desc) başından yürüyor. Okunamazsa satır
    noktasız kalıyor; tablonun geri kalanı çiziliyor.
  */
  const gecmisIstegi = Promise.all(cronIsleri().map(async (is) => {
    const { data, error } = await supabase.from("platform_cron_kayitlari").select("sonuc,basladi_at,sure_ms")
      .eq("is_adi", is.yol).order("basladi_at", { ascending: false }).limit(20);
    if (error) console.error("[sağlık] çalışma geçmişi okunamadı", is.yol, error.message);
    return [is.yol, error ? null : ((data ?? []) as Kosu[])] as const;
  }));

  const [
    { data: kiraciSatirlari, error: kiraciHatasi },
    { data: urunSatirlari, error: urunHatasi },
    // hata-tamam: depolamaKullanimi bir promise; düşerse Promise.all reddedilir ve sayfa hata ekranına gider
    { data: depolamalar },
    { data: cronSatirlari, error: cronHatasi },
    { data: cronIlk, error: cronIlkHatasi },
    paketLimitleri,
  ] = await Promise.all([
    /* Sayfalı: kiracı başına tek satır ama 1.000 müşteride tavan
       sessizce vurur (konsol ana sayfasındaki kuralın aynısı). */
    tumSatirlar<Kiraci>("kiracılar", (bas, son) =>
      supabase.from("platform_kiraci_liste")
        .select("id,name,display_name,kind,grup_markasi,provisioning_state,license_status,plan_code,user_limit,storage_limit_mb,aktif_uye")
        .order("name")
        .range(bas, son))
      .then((data) => ({ data, error: null as { message: string } | null }))
      .catch((hata: unknown) => ({ data: null, error: { message: hata instanceof Error ? hata.message : String(hata) } })),
    /* Kiracı × ürün büyüyen tablo; sayfalanmazsa 1.000 satır tavanında
       "kaç kurumda hangi ürün açık" sessizce eksilirdi (konsol ana
       sayfasındaki kuralın aynısı, lib/rapor-okuma). */
    tumSatirlar<{ organization_id: string; product: string; status: string }>("ürün lisansları", (bas, son) =>
      supabase.from("organization_product_licenses")
        .select("organization_id,product,status")
        .order("organization_id")
        .range(bas, son))
      /* Hata yutulmuyor, çevriliyor: sayfa okunamayan bölümü
         "okunamadı" gösteriyor (konsol ana sayfasındaki kuralın
         aynısı); fırlatma bütün sağlık ekranını kapatırdı. */
      .then((data) => ({ data, error: null as { message: string } | null }))
      .catch((hata: unknown) => ({ data: null, error: { message: hata instanceof Error ? hata.message : String(hata) } })),
    /* Depolama toplamı 5 dk önbellekte (lib/lisans-olcumleri): storage.objects'i taramak her sayfa açılışında tekrar ediliyordu. */
    depolamaKullanimi().then((data) => ({ data: data as { organization_id: string; bytes: number }[], error: null })),
    /* sınırsız-tamam: zamanlanmış iş sayısı kadar satır (vercel.json). */
    supabase.from("platform_cron_durumu").select("is_adi,son_calisma,son_basarili,sonuc,sure_ms,ayrinti"),
    /* Kayıt tutmanın başlangıcı: hiç koşmamış bir işin "henüz" mü yoksa
       zamanlayıcıya hiç kaydolmamış mı olduğunu bu ayırıyor. */
    supabase.from("platform_cron_kayitlari").select("basladi_at").order("basladi_at", { ascending: true }).limit(1),
    /* Konsoldan düzenlenen paket limitleri: "paketinden fazla limit" ona göre. */
    paketLimitleriOku(supabase),
  ]);

  const [arvolab, arc, randevu, labKopya, arcKopya, rdvKopya, odemeOlaylari, semaSonucu] = await ikinciTur;

  const krediSonucu = await krediIstegi;

  const { data: kurulumKayitlari, error: kurulumHatasi } = await kurulumIstegi;

  const kiracilar = ((kiraciSatirlari ?? []) as unknown as Kiraci[]);
  const musteriler = kiracilar.filter((kurum) => kurum.kind !== "internal");
  const kurumAdi = new Map(kiracilar.map((k) => [k.id, k.display_name || k.name]));
  const depolamaBayt = new Map(
    ((depolamalar ?? []) as { organization_id: string; bytes: number }[]).map((s) => [s.organization_id, Number(s.bytes ?? 0)]),
  );

  const kotalar = kotayaGoreSirala(
    musteriler
      .filter((k) => k.user_limit !== null && k.storage_limit_mb !== null)
      .map((k) => kotaDurumu({
        organizationId: k.id,
        kullaniciSayisi: Number(k.aktif_uye),
        kullaniciLimiti: Number(k.user_limit),
        depolamaBayt: depolamaBayt.get(k.id) ?? 0,
        depolamaLimitiMb: Number(k.storage_limit_mb),
      })),
  ).filter((k) => k.durum !== "normal");

  /*
    PAKETİYLE UYUŞMAYAN LİSANSLAR. Sapma bugüne kadar yalnızca lisans
    formunda, SEÇİLİ kiracı için görünüyordu: "hangi kiracı paketinden
    fazlasını alıyor" sorusunu yanıtlamak için kiracıları tek tek açmak
    gerekiyordu. Kotada aynı boşluk vardı ve kapatılmıştı; bu onun
    kardeşi — orada hakkından fazlasını KULLANIYOR, burada hakkından
    fazlası TANIMLANMIŞ.

    Yalnızca FAZLA verilenler listeleniyor: eksik tanımlanmış limit de
    bir sapma ama kurucunun parasını değil müşterinin hakkını
    ilgilendiriyor ve lisans ekranında zaten görünüyor.
  */
  /*
    SAPMA YALNIZCA GERÇEK MÜŞTERİDE ANLAMLI (lib/kurum-turu).

    Kartın gerekçesi "ücretli bir pakette sessiz sapma, satılmamış
    koltuğu bedava vermek demek". Grup markası ücret ödemiyor ve müşteri
    gelirine karışmıyor; limitleri de bilerek geniş — ArvoCulture'a
    paketin üç kullanıcısı yerine 250 tanımlı ve bu bir kaçak değil,
    verilmiş bir karar. Her gün "açık sorun" diye sayılması kartın
    okunmamasına, dolayısıyla gerçek bir sapmanın da görülmemesine yol
    açardı.

    Öteki kartlar grup markalarını SAYMAYA devam ediyor: kotada, bayat
    kopyada ve kurulumda soru "para" değil "çalışıyor mu" — grup markası
    da panelde çalışıyor ve kotası dolarsa kullanıcısı engellenir.

    Ekran eskiden ham `kind !== 'internal'` testiyle yalnızca Arvo'nun
    kendisini eliyordu; sınıflandırma 14.10.2026'da tek yere alınmıştı
    ama bu sayfa dışarıda kalmıştı.
  */
  const limitSapanlar = musteriler
    .filter(musteriMi)
    .map((k) => ({
      kiraci: k,
      /* AI kredisi KIYASLANMIYOR: kiracı görünümünde o sütun yok.
         Burada eskiden "limiti hiçbir kod uygulamıyor" yazıyordu ve bu
         YANLIŞTI (14.10.2026'da düzeltildi): limiti ArvoLab kendi kredi
         kapısında uyguluyor — %80'de uyarıyor, hak bitince asistanı
         durduruyor. Körelmiş olan yalnızca ArvoOS'taki ai_credits_used
         sütunu; tüketim ArvoLab'dan canlı okunuyor (lib/urun-kullanimi).
         Kıyaslanmamasının sebebi sütunun görünümde olmaması; limit
         sapması sayfanın okuduğu veriden hesaplanamıyor. */
      sapmalar: fazlaVerilen(limitSapmalari(k.plan_code, {
        userLimit: k.user_limit, storageLimitMb: k.storage_limit_mb, aiCreditLimit: null,
      }, paketLimitleri.limitler)),
    }))
    .filter((x) => x.sapmalar.length > 0);

  const olculenKiracilar = new Set(musteriler.map((k) => k.id));
  const bayatKopyalar = eskiKopyalar(
    ((urunSatirlari ?? []) as { organization_id: string; product: string; status: string }[])
      .filter((s) => olculenKiracilar.has(s.organization_id)),
    { arvolab: labKopya, arc: arcKopya, randevu: rdvKopya },
  );

  const kopruler = [
    { ad: "ArvoLab", bozuk: Boolean(arvolab?.broken), not: arvolab?.broken ? (arvolab.permanent ? "Anahtar eksik ya da iki tarafta farklı" : "ArvoLab ArvoOS'a ulaşamıyor") : "Yanıt veriyor" },
    { ad: "ArvoARC", bozuk: !arc.ok, not: arc.ok ? "Yanıt veriyor" : arc.error ? `Bağlanılamadı: ${arc.error}` : `Tanımsız değişken: ${arc.missing.join(", ")}` },
    { ad: "ArvoCal", bozuk: !randevu.ok, not: randevu.ok ? "Yanıt veriyor" : randevu.error ? `Bağlanılamadı: ${randevu.error}` : `Tanımsız değişken: ${randevu.missing.join(", ")}` },
  ];

  /* OKUNAMAYAN KAYNAK "SORUN YOK" DEĞİL: kayıtlar okunamazsa her iş
     "henüz kaydı yok" görünürdü ve bu nötr durum sessizce yeşil sayılırdı.
     Hata kartın kendisinde yazılı; sayım da yapılmıyor. */
  const cronBaslangici = ((cronIlk ?? []) as { basladi_at: string }[])[0]?.basladi_at ?? null;
  const cronDurum = cronHatasi ? [] : cronTablosu((cronSatirlari ?? []) as unknown as CronKaydi[], cronBaslangici ? new Date(cronBaslangici) : null);
  const cronSorun = cronSorunlari(cronDurum);
  /*
    ÇALIŞMA GEÇMİŞİ (02.11.2026, lib/cron-gecmisi): her işin son 20
    çalışması — "ne zamandan beri düşüyor, sürekli mi arada bir mi".
    İş başına bir sorgu (iş sayısı vercel.json kadar, bir düzine altı),
    dizin (is_adi, basladi_at desc) başından yürüyor. Okunamazsa satır
    noktasız kalıyor; tablonun geri kalanı çiziliyor.
  */
  const gecmisler = new Map<string, Kosu[]>();
  for (const [yol, kosular] of await gecmisIstegi) if (kosular) gecmisler.set(yol, kosular);
  /* KAYDI OLMAYAN İŞ "ZAMANINDA KOŞUYOR" DEĞİL. Şerit sorunsuz iş sayısını
     yazıyordu ve kayıt tutmanın ilk gününde "5 / 5 · hepsi zamanında
     koşuyor" diyordu — oysa beşinin hiçbiri henüz koşmamıştı. Pay yalnızca
     KAYDI OLAN ve sorunsuz işler; bekleyenler alt satırda sayılıyor.

     tuzak-tamam: cronDurum sınırlı bir sorgudan GELMİYOR. Kaynağı
     platform_cron_durumu (iş başına tek satır, limitsiz) ve uzunluğu
     vercel.json'daki cron sayısı kadar — cronDurumlari o listeyi
     dolaşıyor, satırları değil. Aynı Promise.all'daki .limit(1), kayıt
     tutmanın başlangıcını bulan AYRI sorguya ait (cronIlk). */
  const cronBekleyen = cronDurum.filter((d) => d.durum === "hic").length;
  const cronSaglikli = cronDurum.length - cronBekleyen - cronSorun.length;

  /*
    YALNIZCA HÂLÂ HATADA OLAN KURULUMLAR (14.10.2026).

    Sorgu 'error' arıyordu ve sütunun kısıtı o değere izin vermediği için
    kart hiçbir koşulda dolamıyordu. Değer 'failed'e çevrilince dört
    gerçek hata ortaya çıktı — ama dördü de Ağustos/Eylül'dendi ve o
    kiracılar bugün KULLANIMDA: kurulum sonradan tamamlanmış. Çözülmüş
    hatayı "açık sorun" diye saymak şeridi kalıcı olarak 2'den 6'ya
    çıkarıyordu ve sürekli dolu bir liste okunmaz olur — bu ekranın
    varlık sebebine aykırı.

    Ayıraç kiracının BUGÜNKÜ durumu: kurulum günlüğü geçmişi anlatır,
    sağlık ekranı bugünü. Geçmiş kayıtlar konsol ana sayfasının "Son
    kurulum hareketleri" listesinde duruyor.
  */
  const hatadaKalanlar = new Set(kiracilar.filter((k) => k.provisioning_state === "failed").map((k) => k.id));
  const kurulumHatalari = ((kurulumKayitlari ?? []) as { id: string | number; organization_id: string; action: string; state: string | null; created_at: string; details: { error?: unknown } | null }[])
    .filter((kayit) => hatadaKalanlar.has(kayit.organization_id));
  const kurulumBekleyen = musteriler.filter((k) => PENDING_STATES.has(k.provisioning_state)).length;
  /*
    OKUNAMAYAN SORGU "SORUN YOK" DEĞİLDİR (15.10.2026).

    Supabase istemcisi hata fırlatmıyor, `error` alanına yazıyor. Bu iki
    okumanın hatası alınmıyordu: düşerse `data` null kalıyor, kiracı
    listesi boş sayılıyor ve ONA BAĞLI ÜÇ BÖLÜM birden sıfıra iniyor —
    kota, limit sapması ve bayat kopya. Yani sorun olup olmadığını
    söylemekle görevli ekran, tam da göremediği anda "Her şey yolunda"
    diyordu. Sayfanın kendisi bu kuralı koşma kayıtlarında ve kredi
    siparişlerinde zaten uyguluyordu ("'bekleyen yok' demek değil");
    bu iki okuma dışarıda kalmıştı.
  */
  /*
    "TANIMLI" İLE "ÇALIŞIYOR" AYNI ŞEY DEĞİL. Denetim yalnızca ortam
    değişkeninin varlığına bakıyor: iptal edilmiş ya da yanlış
    kopyalanmış bir anahtar da "Bağlı" görünür, gönderim ise sessizce
    düşer — kurucunun bugün yanıldığı kusurun kardeşi.

    Tek gerçek kanıt, YAPILMIŞ bir gönderim. Otomatik proforma her
    denemenin sonucunu satıra yazıyor (gonderim_hatasi); son hata
    buradan okunuyor ve ayar satırı "Bağlı ama son gönderim hata
    verdi" diyor. Tek satır, en yeni hata: kuyruk değil, kanıt.
  */
  const { data: postaHatasiSatiri, error: postaHatasiHatasi } = await postaIstegi;
  const sonPostaHatasi = ((postaHatasiSatiri ?? []) as { proforma_no: string | null; gonderim_hatasi: string }[])[0] ?? null;

  const okunamayan = ([
    ["Kiracı listesi", kiraciHatasi],
    ["Ürün lisansları", urunHatasi],
    ["Koşma kayıtlarının başlangıcı", cronIlkHatasi],
    ["Kurulum günlüğü", kurulumHatasi],
    /* Okunamayan gönderim kaydı "gönderim sorunsuz" DEĞİL: ayar satırı
       yeşil kalırdı ve yeşili çürütecek kanıtı göremediğimiz hiç
       yazmazdı. */
    ["Proforma gönderim kayıtları", postaHatasiHatasi],
    /* Okunamazsa sapma koddaki değerlere göre hesaplanıyor; yazılmalı. */
    ["Paket limitleri", paketLimitleri.hata ? { message: paketLimitleri.hata } : null],
    /* Migration denetimi okunamazsa "açık sorun 0 · her şey yolunda" yazmamalı
       (inceleme bulgusu, 02.11.2026): okunamayan denetim, eksik yok demek değil.
       İşlevin hiç olmaması ayrı: o Veritabanı sekmesinde "kurulmamış" sayılıyor. */
    ["Migration denetimi", semaSonucu?.error && semaSonucu.error.code !== "PGRST202" && semaSonucu.error.code !== "42883" ? semaSonucu.error : null],
  ] as [string, { message: string } | null][])
    .filter((satir): satir is [string, { message: string }] => Boolean(satir[1]));
  if (okunamayan.length)
    console.error("[konsol] sağlık sayfası sorguları okunamadı", okunamayan.map(([ad, h]) => `${ad}: ${h.message}`));

  /* Denetimin kendisi kurulmamışsa (işlev yok) bu da bir eksik migration:
     sekme onu adıyla söylüyor, "eksik yok" demiyor. */
  const semaHatasi = semaSonucu?.error ?? null;
  const semaKurulmamis = Boolean(semaHatasi && (semaHatasi.code === "PGRST202" || semaHatasi.code === "42883"));
  const semaEksikleri = (semaSonucu?.data ?? []) as { eksik_migration: string; eksik_tur: string; eksik_ad: string }[];
  const eksikMigrationlar = [...new Map(semaEksikleri.map((e) => [e.eksik_migration, semaEksikleri.filter((x) => x.eksik_migration === e.eksik_migration)])).entries()]
    .sort(([a], [b]) => a.localeCompare(b));
  if (semaHatasi && !semaKurulmamis) console.error("[konsol] migration denetimi okunamadı", semaHatasi.message);
  const veritabaniSorunu = !admin || (semaHatasi && !semaKurulmamis) ? null : semaKurulmamis ? 1 : eksikMigrationlar.length;
  const kopukKopru = kopruler.filter((k) => k.bozuk).length;
  /* Limit sapması da sayılıyor: şeritteki "açık sorun" ile aşağıdaki
     bölümlerin toplamı ayrışırsa rozet yanıltıcı olur. */
  /*
    EKSİK PLATFORM AYARI DA AÇIK SORUN (29.10.2026).

    Mesaj ve bildirim anahtarlarının eksikliği hiçbir şeyi
    DÜŞÜRMÜYOR (AGENTS.md kuralı) ama sessizce bir akışı kapatıyor:
    anahtar yokken otomatik proforma kesiliyor, bildiriliyor ve
    e-postayla GİTMİYOR. Bu, yalnızca Sistem ayarları → Entegrasyonlar
    sekmesinde yazıyordu; kurucunun her gün baktığı bu ekran
    "Açık sorun 0" diyordu. Canlıda tam bu durumdaydı ve otomatik
    proformanın ilk koşmasına birkaç saat vardı.

    Liste ortak (lib/platform-mesaj-ayarlari), iki ekran aynı kaynaktan
    okuyor.
  */
  const mesajAyarListesi = mesajAyarlari((ad) => Boolean(process.env[ad]), pushYapilandi());
  const eksikAyarlar = eksikMesajAyarlari(mesajAyarListesi);
  /* Gönderim hatası da açık sorun: anahtar tanımlıyken bile posta
     gitmiyorsa kurucunun bunu bilmesi gerekiyor. */
  const ayarSorunu = eksikAyarlar.length + (sonPostaHatasi ? 1 : 0);
  const toplamSorun = krediSonucu.veri.length + cronSorun.length + kopukKopru + bayatKopyalar.length + kotalar.length + limitSapanlar.length + kurulumHatalari.length + odemeOlaylari.length + ayarSorunu + (veritabaniSorunu ?? 0);

  const kisi = (ad: string, alt: string, href: string | null) => {
    const ic = <>
      <span className="ek-avatar" aria-hidden="true">{basHarfleri(ad)}</span>
      <span className="ek-kisi-metin"><span className="crm-table-title" title={ad}>{ad}</span><span className="crm-table-sub" title={alt}>{alt}</span></span>
    </>;
    return href ? <Link className="crm-row-link ek-kisi" href={href}>{ic}</Link> : <span className="ek-kisi">{ic}</span>;
  };
  const bos = (baslik: string, aciklama: string) => (
    <div className="crm-empty-state talep-bos-kutu ek-bos"><h2>{baslik}</h2><p>{aciklama}</p></div>
  );
  const bolumBasi = (baslik: string, aciklama: ReactNode) => (
    <header className="phr-bas fn-alt-bas"><h2>{baslik}</h2><small>{aciklama}</small></header>
  );

  /*
    TEK SEKMELİ KART (29.10.2026, konsol yeniden kurulurken). Sekiz bölüm
    alt alta sekiz karttı ve sayfa 3.000 pikseli geçiyordu: "kota sorunu
    var mı" sorusunun yanıtı beşinci kartın içinde, ekranın altındaydı.
    Artık beş sekme (Zamanlanmış işler · Köprü ve kopyalar · Kota ve
    limitler · Kurulum · Ödeme ve kredi), her birinin adında açık sorun
    sayısı; sayfa ilk sorunlu sekmeyle açılıyor. Sağda sorun özeti.
    Sekmeler BAĞLANTI (?sekme=, 29.10.2026 ikinci geçiş): sağdaki sorun
    özetinin satırları ve şeridin sayıları doğrudan ilgili sekmeyi
    açabilsin diye. İstemci sekmesindeyken özet satırı yalnızca "Kota ve
    limitler" yazıyordu; kurucu sekmeyi kendisi arayıp buluyordu.

    Satırlar iOS satırı yerine Finans ve Müşteriler'deki hizalı tablo.
  */
  const cronSorunAdedi = cronHatasi ? 1 : cronSorun.length;
  const kopruSorunu = kopukKopru + bayatKopyalar.length;
  const kotaSorunu = kotalar.length + limitSapanlar.length;
  const odemeSorunu = krediSonucu.veri.length + odemeOlaylari.length + (krediSonucu.hata ? 1 : 0);
  const sekmeler = [
    { kod: "isler", ad: "Zamanlanmış işler", adet: cronSorunAdedi },
    { kod: "kopru", ad: "Köprü ve kopyalar", adet: kopruSorunu },
    { kod: "kota", ad: "Kota ve limitler", adet: kotaSorunu },
    { kod: "odeme", ad: "Ödeme ve kredi", adet: odemeSorunu },
    { kod: "veritabani", ad: "Veritabanı", adet: veritabaniSorunu ?? 0 },
    /* "Platform ayarları" sekmesi 02.11.2026'da kalktı: aynı liste Ayarlar →
       Bağlantılar ve sırlar'da da vardı (bağlantısı da yanlış adrese,
       ?sekme=entegrasyon'a gidiyordu). Sayı açık sorunda kalıyor, sorun
       özetinin satırı oraya götürüyor. */
  ] as const;
  type SekmeKodu = (typeof sekmeler)[number]["kod"];
  /* Adres sekme söylemiyorsa sorunlu ilk sekme: kurucu boş bir sekmeye inip doluyu aramasın. */
  const sekme: SekmeKodu = sekmeler.find((x) => x.kod === istenenSekme)?.kod ?? sekmeler.find((x) => x.adet > 0)?.kod ?? "isler";
  /* Eksik ayarın ayrıntısı Ayarlar'da (tek liste, 02.11.2026). */
  const AYAR_ADRESI = "/panel/platform/ayarlar?bolum=baglantilar";
  const sekmeAdresi = (kod: SekmeKodu) => `/panel/platform/saglik?sekme=${kod}`;

  return <main className="plt talep cari ekip sistem-sayfa">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker">SİSTEM</small>
        <h1>Sistem sağlığı</h1>
        <p className="ek-alt">Zamanlanmış işler, ürün köprüleri, kota, kurulum ve ödeme; açık sorunlar sekmelerin adında.</p>
      </div>
      <div className="talep-bas-eylem">
        {/* Sayfa her açılışta canlı okuyor; düğme aynı sekmeyi yeniden çiziyor. */}
        <Link className="panel-secondary" href={sekmeAdresi(sekme)} prefetch={false}>Yenile</Link>
        <Link className="panel-secondary" href="/panel/platform/kurulumlar">Kurulumlar</Link>
      </div>
    </header>

    {!okunamayan.length && !toplamSorun ? (
      <KNot ton="basari"><b>Her şey yolunda.</b> Zamanlanmış işler zamanında, köprüler yanıt veriyor, kota, kurulum ve ödeme tarafında açık sorun yok.</KNot>
    ) : null}

    <nav className="kayit-serit talep-serit" aria-label="Sağlık özeti">
      <dl>
        <div>
          <dt>Açık sorun</dt>
          {/* Okuma düşmüşken "0" yazmak, göremediğini temiz göstermektir. */}
          <dd className={okunamayan.length || toplamSorun ? "talep-uyari" : "cari-arti"}>
            {okunamayan.length ? "—" : sayi(toplamSorun)}
          </dd>
          <small>{okunamayan.length ? "Bazı kayıtlar okunamadı"
            /* "Aşağıda sekme sekme" (28.11.2026): sözcük tekrarı
               kırpılmış bir cümle gibi okunuyordu ve nereye
               bakılacağını da söylemiyordu. */
            : toplamSorun ? "Sekmelerde ayrıntısıyla"
            : "Her şey yolunda"}</small>
        </div>
        <div>
          <dt>Köprü</dt>
          <dd className={kopukKopru ? "talep-uyari" : "cari-arti"}><Link href={sekmeAdresi("kopru")}>{sayi(kopruler.length - kopukKopru)} / {sayi(kopruler.length)}</Link></dd>
          <small>{kopukKopru ? `${sayi(kopukKopru)} köprü yanıt vermiyor` : "Üçü de yanıt veriyor"}</small>
        </div>
        <div>
          <dt>Zamanlanmış iş</dt>
          <dd className={cronSorun.length || cronHatasi ? "talep-uyari" : cronBekleyen ? undefined : "cari-arti"}>
            {cronHatasi ? "—" : <Link href={sekmeAdresi("isler")}>{sayi(cronSaglikli)} / {sayi(cronDurum.length)}</Link>}
          </dd>
          <small>{cronHatasi ? "Kayıtlar okunamadı"
            : cronSorun.length ? `${sayi(cronSorun.length)} iş gecikti ya da düştü`
            : cronBekleyen ? `${sayi(cronBekleyen)} işin ilk kaydı bekleniyor`
            : "Hepsi zamanında koşuyor"}</small>
        </div>
        <div>
          <dt>Kota</dt>
          <dd className={kiraciHatasi || kotalar.length ? "talep-uyari" : undefined}>
            {kiraciHatasi ? "—" : <Link href={sekmeAdresi("kota")}>{sayi(kotalar.length)}</Link>}
          </dd>
          <small>{kiraciHatasi ? "Kiracı listesi okunamadı"
            : kotalar.length ? "Limite yaklaşan ya da aşan kiracı"
            : "Kota sorunu yok"}</small>
        </div>
        <div>
          <dt>Kurulum</dt>
          <dd className={kurulumHatalari.length ? "talep-uyari" : undefined}><Link href="/panel/platform/kurulumlar">{sayi(kurulumHatalari.length)}</Link></dd>
          <small>{kurulumBekleyen ? `${sayi(kurulumBekleyen)} kurulum sürüyor` : "Son hatalı kurulum kaydı"}</small>
        </div>
        <div>
          <dt>Ödeme ve kredi</dt>
          <dd className={odemeSorunu ? "talep-uyari" : undefined}><Link href={sekmeAdresi("odeme")}>{krediSonucu.hata ? "—" : sayi(odemeSorunu)}</Link></dd>
          <small>{odemeSorunu ? "İşlenemeyen ödeme ya da yüklenemeyen kredi" : "Ödeme tarafı temiz"}</small>
        </div>
        <div>
          <dt>Platform ayarı</dt>
          <dd className={ayarSorunu ? "talep-uyari" : undefined}><Link href={AYAR_ADRESI}>{postaHatasiHatasi ? "—" : sayi(ayarSorunu)}</Link></dd>
          <small>{ayarSorunu ? "Eksik anahtar ya da düşen gönderim" : "Mesaj ve bildirim tamam"}</small>
        </div>
      </dl>
    </nav>

    {/* Okunamayan sorgu en üstte: aşağıdaki sekmelerin boş görünmesinin
        sebebi burada yazılı olsun (yukarıdaki nota bakın). */}
    {okunamayan.length ? (
      <KNot ton="tehlike">
        <b>Bazı kayıtlar okunamadı; aşağıdaki sekmeler eksik olabilir, boş görünmeleri “sorun yok” demek değil.</b>
        {okunamayan.map(([ad, hata]) => <span key={ad}><br />{ad}: {hata.message}</span>)}
      </KNot>
    ) : null}

    <div className="talep-izgara personel-iki ekip-izgara">
      <section className="talep-akis panel-card sy-kart" aria-label="Sistem sağlığı">
        <nav className="talep-akis-sekmeler sy-sekmeler" aria-label="Sağlık bölümleri">
          {sekmeler.map((x) => (
            <Link key={x.kod} href={sekmeAdresi(x.kod)} scroll={false} replace
              className={sekme === x.kod ? "is-active" : undefined} aria-current={sekme === x.kod ? "page" : undefined}>
              {x.ad}{x.adet ? <span className="pu-sayi" data-tone="warning">{x.adet}</span> : null}
            </Link>
          ))}
        </nav>
        <div className="talep-akis-panel">
        {/* ZAMANLANMIŞ İŞLER İLK SEKME: öteki sekmelerin çoğu bunların
            BELİRTİSİ. Posta eşitlemesi durduğunda kullanıcı "postalar
            gelmiyor" diyor, köprü işi durduğunda "ürün kopyası bayat". */}
        {sekme === "isler" ? <section>
          {bolumBasi("Zamanlanmış işler", "Her iş koştuğunu kaydediyor; beklenen aralık vercel.json'dan.")}
          {/* Arıza kartları tablonun ÜSTÜNDE: "ne oldu, neden, ne yapmalı" ilk bakışta (lib/hata-teshisi). */}
          {cronSorun.length ? (
            <div className="sy-teshisler">
              {cronSorun.map((is) => {
                const hata = cronHataMetni(is.ayrinti ?? null);
                return (
                  <TeshisKarti key={is.yol}
                    baslik={`${is.ad} ${is.durum === "gecikti" ? "gecikti" : "düştü"} · ${is.aciklama}`}
                    neZamandir={is.sonBasarili ? `son başarılı koşma ${gecenSure(Math.floor((simdiMs() - is.sonBasarili.getTime()) / 60000))} önce` : "hiç başarılı koşmadı"}
                    hata={hata}
                    /* Hata metni yoksa ve iş gecikiyorsa iş hiç başlamıyor demektir: zamanlayıcı teşhisi. */
                    teshis={hata ? hataTeshisi(hata) : is.durum === "gecikti" ? ZAMANLAYICI_TESHISI : null}
                    gunlukYolu={is.yol} />
                );
              })}
            </div>
          ) : null}
          {cronHatasi ? (
            <KNot ton="tehlike">Koşma kayıtları okunamadı ({cronHatasi.message}) — &quot;sorun yok&quot; demek değil.</KNot>
          ) : (
            <div className="talep-tablo fn-ic-tablo">
              <table className="crm-data-table" data-cols="sy-cron">
                <thead><tr><th>İş</th><th>Aralık</th><th>Son çalışmalar</th><th className="crm-col-date">En son koşma</th><th>Durum</th></tr></thead>
                <tbody>
                  {cronDurum.map((is) => {
                    const sorunlu = is.durum === "gecikti" || is.durum === "dustu";
                    const hata = cronHataMetni(is.ayrinti ?? null);
                    /*
                      AYNI OLGU ÜÇ KEZ YAZILMIYOR (28.11.2026). Hiç
                      koşmamış bir iş satırında üç ayrı metin aynı şeyi
                      söylüyordu: iş adının altında "Koşma kaydı tutma
                      bugün başladı; ilk koşmada yazılacak.", "En son
                      koşma" sütununda "— kayıt bekleniyor" ve durum
                      rozetinde "Kayıt yok". Üstelik o uzun cümle
                      hücreye sığmayıp kırpılıyor (title ile tam metin
                      veriliyordu) ve "bugün başladı" ÖLÇÜLMÜŞ bir şey
                      değil — varsayım.

                      Kayıt yokluğu iki sütunda zaten yazıyor; iş adının
                      altı artık işin NE YAPTIĞINI söylüyor (durursa ne
                      olur — lib/cron-isleri.ts). Kurucunun bu satırda
                      bilmek istediği şey o.
                    */
                    const alt = sorunlu ? (hata ?? is.aciklama) : is.aciklama;
                    return (
                      <tr key={is.yol}>
                        <td data-label="İş"><Link className="crm-row-link crm-table-title" href={`/panel/platform/saglik/is?yol=${encodeURIComponent(is.yol)}`}>{is.ad}</Link><span className="crm-table-sub" title={alt}>{alt}</span></td>
                        <td data-label="Aralık"><span className={is.aralikDk === null ? "talep-uyari" : "crm-table-sub"}>{cronAralikMetni(is.aralikDk)}</span></td>
                        <td data-label="Son çalışmalar">
                          {/* Soldan sağa eskiden yeniye; her nokta bir çalışma (yeşil tamam, sarı eksik, kırmızı hata). */}
                          {gecmisler.has(is.yol) ? (() => {
                            const kosular = gecmisler.get(is.yol)!;
                            const ozet = kosuOzeti(kosular);
                            return (
                              <span className="sy-kosu-kap">
                                <span className="sy-kosular" aria-label={`Son ${kosular.length} çalışma`}>
                                  {[...kosular].reverse().map((k) => <i key={k.basladi_at} data-sonuc={k.sonuc} title={`${tarihSaat(k.basladi_at)} · ${k.sonuc}`} />)}
                                </span>
                                {ozet.ardisikHata ? <small className="talep-uyari">{ozet.ardisikHata}{ozet.diziPencereyiAsiyor ? "+" : ""} kez üst üste</small> : null}
                              </span>
                            );
                          })() : <span className="crm-table-sub">—</span>}
                        </td>
                        {/* Hiç koşmamış işte "1 sa önce" yazmak yanlış: o süre kayıt tutmanın yaşı. */}
                        <td className="crm-col-date" data-label="En son koşma">{is.sonCalisma ? gecenSure(is.gecikmeDk ?? 0) : "—"}<small>{is.sonCalisma ? "önce" : is.durum === "gecikti" ? "hiç koşmadı" : "kayıt bekleniyor"}</small></td>
                        <td data-label="Durum"><span className="status-pill" data-tone={CRON_DURUM[is.durum].ton}>{CRON_DURUM[is.durum].etiket}</span></td>
                        {/*
                          TELEFONDA DA İŞ DETAYINA GİDİLİYOR (28.11.2026).
                          Eskiden bu satır `href` almıyordu: dar ekranda
                          (≤760px) öteki hücreler gizlendiği için iş adının
                          bağlantısı da gizleniyor ve zamanlanmış işin detayı
                          telefondan HİÇ açılamıyordu — bağlantı sayfada
                          duruyor, genişliği sıfır. Sağlıktaki öteki
                          tablolar `href` veriyordu, yalnızca bu vermiyordu.
                        */}
                        <MobilSatir href={`/panel/platform/saglik/is?yol=${encodeURIComponent(is.yol)}`} baslik={is.ad} durum={CRON_DURUM[is.durum]} alt={[cronAralikMetni(is.aralikDk), is.sonCalisma ? `${gecenSure(is.gecikmeDk ?? 0)} önce` : null, sorunlu ? hata : null]} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section> : null}

        {sekme === "kopru" ? <section>
          {bolumBasi("Ürün köprüleri", "Köprü koptuğunda hata yalnızca karşı taraftaki günlükte kalıyor; kurucu aylar sonra fark ediyordu.")}
          {kopruler.some((k) => k.bozuk) ? (
            <div className="sy-teshisler">
              {kopruler.filter((k) => k.bozuk).map((k) => (
                <TeshisKarti key={k.ad} baslik={`${k.ad} köprüsü yanıt vermiyor`} neZamandir={null} hata={k.not} teshis={hataTeshisi(k.not)}
                  gunlukYolu={k.ad === "ArvoLab" ? "/api/bridge" : k.ad === "ArvoARC" ? "arc-bridge" : "randevu-bridge"} />
              ))}
            </div>
          ) : null}
          <div className="talep-tablo fn-ic-tablo">
            <table className="crm-data-table" data-cols="sy-kopru">
              <thead><tr><th>Köprü</th><th>Ayrıntı</th><th>Durum</th></tr></thead>
              <tbody>
                {kopruler.map((kopru) => {
                  const durum = { etiket: kopru.bozuk ? "Yanıt vermiyor" : "Sağlıklı", ton: kopru.bozuk ? "danger" : "success" };
                  return (
                    <tr key={kopru.ad}>
                      <td data-label="Köprü"><span className="crm-table-title">{kopru.ad}</span></td>
                      <td data-label="Ayrıntı"><span className="crm-table-sub" title={kopru.not}>{kopru.not}</span></td>
                      <td data-label="Durum"><span className="status-pill" data-tone={durum.ton}>{durum.etiket}</span></td>
                      <MobilSatir baslik={kopru.ad} durum={durum} alt={[kopru.not]} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {bolumBasi("Ürün kopyaları", <>Köprü sağlıklıyken de kopya bayatlayabiliyor. Düzeltme kiracının lisans sekmesinde: &quot;Ürüne yeniden yansıt&quot;.</>)}
          {bayatKopyalar.length ? (
            <div className="talep-tablo fn-ic-tablo">
              <table className="crm-data-table" data-cols="sy-kopya">
                <thead><tr><th>Kiracı</th><th>Ürün</th><th>Konsolda</th><th>Üründe</th></tr></thead>
                <tbody>
                  {bayatKopyalar.map((kayit) => {
                    const ad = kurumAdi.get(kayit.organizationId) ?? kayit.organizationId;
                    const href = `/panel/platform/musteriler/${kayit.organizationId}?pencere=lisanslar`;
                    return (
                      <tr key={`${kayit.organizationId}-${kayit.product}`}>
                        <td data-label="Kiracı">{kisi(ad, "lisansı aç", href)}</td>
                        <td data-label="Ürün"><span className="crm-table-title">{kayit.product}</span></td>
                        <td data-label="Konsolda"><span className="crm-table-sub">{kayit.konsolDurumu}</span></td>
                        <td data-label="Üründe"><span className="status-pill" data-tone="danger">{kayit.kopyaDurumu}</span></td>
                        <MobilSatir href={href} baslik={ad} durum={{ etiket: `Üründe ${kayit.kopyaDurumu}`, ton: "danger" }} alt={[kayit.product, `konsolda ${kayit.konsolDurumu}`]} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <SatirTiklama />
            </div>
          ) : bos("Bayat kopya yok", "Kopyası konsoldan farklı erişim veren kiracı yok.")}
        </section> : null}

        {sekme === "kota" ? <section>
          {bolumBasi("Kota", "Limitini aşan ya da %85'ine gelen kiracılar. Kullanıcı üyeliklerden, depolama dosya deposundan, canlı.")}
          {kotalar.length ? (
            <div className="talep-tablo fn-ic-tablo">
              <table className="crm-data-table" data-cols="sy-kota">
                <thead><tr><th>Kiracı</th><th>Kullanıcı</th><th>Depolama</th><th>Durum</th></tr></thead>
                <tbody>
                  {kotalar.map((kota) => {
                    const ad = kurumAdi.get(kota.organizationId) ?? kota.organizationId;
                    const href = `/panel/platform/musteriler/${kota.organizationId}?pencere=lisanslar`;
                    const durum = { etiket: kota.durum === "asildi" ? "Aşıldı" : "Yaklaştı", ton: kota.durum === "asildi" ? "danger" : "warning" };
                    return (
                      <tr key={kota.organizationId}>
                        <td data-label="Kiracı">{kisi(ad, "lisansı aç", href)}</td>
                        <td data-label="Kullanıcı"><span className="crm-table-title">%{kota.kullanici.oran}</span><small>{sayi(kota.kullanici.kullanilan)} / {sayi(kota.kullanici.limit)}</small></td>
                        <td data-label="Depolama"><span className="crm-table-title">%{kota.depolama.oran}</span><small>{sayi(kota.depolama.kullanilan)} / {sayi(kota.depolama.limit)} MB</small></td>
                        <td data-label="Durum"><span className="status-pill" data-tone={durum.ton}>{durum.etiket}</span></td>
                        <MobilSatir href={href} baslik={ad} durum={durum} alt={[`kullanıcı %${kota.kullanici.oran}`, `depolama %${kota.depolama.oran}`]} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <SatirTiklama />
            </div>
          ) : bos("Kota sorunu yok", "Limitine yaklaşan kiracı yok.")}

          {bolumBasi("Paketiyle uyuşmayan limitler", "Paketinin varsayılanından FAZLA hak tanımlanmış kiracılar. Sapma hata değil — pazarlıkla genişletilmiş limitler var — ama ücretli bir pakette sessiz sapma, satılmamış koltuğu bedava vermek demek.")}
          {limitSapanlar.length ? (
            <div className="talep-tablo fn-ic-tablo">
              <table className="crm-data-table" data-cols="sy-limit">
                <thead><tr><th>Kiracı</th><th>Paket</th><th>Sapma</th></tr></thead>
                <tbody>
                  {limitSapanlar.map(({ kiraci, sapmalar }) => {
                    const ad = kiraci.display_name || kiraci.name;
                    const href = `/panel/platform/musteriler/${kiraci.id}?pencere=lisanslar`;
                    const paket = PAKET_ADI[kiraci.plan_code ?? ""] ?? kiraci.plan_code ?? "paket yok";
                    const sapmaYazisi = sapmalar.map((x) => `${x.alan}: paket ${sayi(x.paket)} · kiracı ${sayi(x.kiraci)}`).join(" · ");
                    return (
                      <tr key={kiraci.id}>
                        <td data-label="Kiracı">{kisi(ad, "lisansı aç", href)}</td>
                        <td data-label="Paket"><span className="status-pill" data-tone="warning">{paket}</span></td>
                        <td data-label="Sapma"><span className="crm-table-sub" title={sapmaYazisi}>{sapmaYazisi}</span></td>
                        <MobilSatir href={href} baslik={ad} durum={{ etiket: paket, ton: "warning" }} alt={[sapmaYazisi]} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <SatirTiklama />
            </div>
          ) : bos("Limitler paketleriyle uyumlu", "Hiçbir kiracıya paketinin üstünde hak tanımlanmamış.")}
        </section> : null}

        {sekme === "odeme" ? <section>
          {bolumBasi("Yüklenemeyen AI kredisi", "Müşteri krediyi ödedi ama ArvoLab'a yüklenemedi: ödediği hâlde asistanda durdurulur. On dakikada bir yeniden deneniyor.")}
          {krediSonucu.hata ? (
            <KNot ton="tehlike">Kredi siparişleri okunamadı ({krediSonucu.hata}) — &quot;bekleyen yok&quot; demek değil.</KNot>
          ) : krediSonucu.veri.length ? (
            <div className="talep-tablo fn-ic-tablo">
              <table className="crm-data-table" data-cols="sy-kredi">
                <thead><tr><th>Müşteri</th><th>Kredi</th><th className="crm-col-date">Ödeme</th><th>Durum</th></tr></thead>
                <tbody>
                  {krediSonucu.veri.map((kayit) => {
                    /* Bireysel abonenin siparişinde kurum yok: tahsilat ekranına gidiyor. */
                    const ad = kayit.organizationId ? kurumAdi.get(kayit.organizationId) ?? kayit.organizationId : "Bireysel abone";
                    const href = kayit.organizationId ? `/panel/platform/musteriler/${kayit.organizationId}?pencere=odemeler` : "/panel/platform/tahsilat";
                    return (
                      <tr key={kayit.siparisId}>
                        <td data-label="Müşteri">{kisi(ad, kayit.organizationId ? kayit.merchantOid : kayit.aboneKullaniciId ?? "kimlik yok", href)}</td>
                        <td data-label="Kredi"><span className="crm-table-title">{sayi(kayit.kredi)}</span></td>
                        <td className="crm-col-date" data-label="Ödeme">{tarihSaat(kayit.odendiAt)}</td>
                        <td data-label="Durum"><span className="status-pill" data-tone="danger">Yüklenemedi</span></td>
                        <MobilSatir href={href} baslik={ad} durum={{ etiket: "Yüklenemedi", ton: "danger" }} alt={[`${sayi(kayit.kredi)} kredi`, tarihSaat(kayit.odendiAt)]} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <SatirTiklama />
            </div>
          ) : bos("Bekleyen kredi yok", "Ödenen her AI kredisi ArvoLab'a yüklendi.")}

          {bolumBasi("İşlenemeyen ödemeler", "PayTR ödeme bildirdi ama kayıt oluşmadı: lisans açılmadı ya da tahsilat cariye yazılmadı. Her birini PayTR panelinden doğrulayın.")}
          {odemeOlaylari.length ? (
            <div className="talep-tablo fn-ic-tablo">
              <table className="crm-data-table" data-cols="sy-odeme">
                <thead><tr><th>Kurum</th><th>Sebep</th><th className="crm-col-date">Zaman</th><th className="crm-col-amount">Tutar</th></tr></thead>
                <tbody>
                  {odemeOlaylari.map((olay) => {
                    const sebep = incidentLabels[olay.result] ?? olay.result;
                    const ad = olay.organizationName ?? "—";
                    return (
                      <tr key={olay.id}>
                        {/* PayTR numarası alt satırda: PayTR panelinde aranacak olan o. */}
                        <td data-label="Kurum">{kisi(ad, olay.merchantOid, olay.organizationId ? `/panel/platform/musteriler/${olay.organizationId}?pencere=odemeler` : null)}</td>
                        <td data-label="Sebep"><span className="status-pill" data-tone="danger">{sebep}</span><small title={incidentNotes[olay.result]}>{incidentNotes[olay.result]}</small></td>
                        <td className="crm-col-date" data-label="Zaman">{tarihSaat(olay.createdAt)}</td>
                        <td className="crm-col-amount" data-label="Tutar"><span className="crm-table-title">{olay.paymentAmount !== null ? para(olay.paymentAmount) : "—"}</span></td>
                        <MobilSatir baslik={ad} durum={{ etiket: sebep, ton: "danger" }} alt={[olay.merchantOid, tarihSaat(olay.createdAt), olay.paymentAmount !== null ? para(olay.paymentAmount) : null]} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : bos("İşlenemeyen ödeme yok", "İşlenemeyen ödeme bildirimi yok.")}
        </section> : null}

        {sekme === "veritabani" ? <section>
          {bolumBasi("Uygulanmamış migration", <>Kodun beklediği tablo, sütun, işlev ve tetikleyiciler canlı veritabanında aranıyor. Eksik çıkan migration&apos;ı Supabase SQL Editor&apos;de çalıştırın (dosya: <code>supabase/migrations/&lt;ad&gt;.sql</code>), sonra bu sekmeyi yenileyin.</>)}
          {!admin ? <KNot ton="uyari">Sunucu anahtarı tanımlı değil; denetim çalışmıyor.</KNot>
            : semaKurulmamis ? <KNot ton="tehlike"><b>Denetimin kendisi kurulmamış:</b> 20261102192458_platform_sema_eksikleri migration&apos;ı uygulanmamış. Onu uyguladıktan sonra öteki migration&apos;lar da burada denetlenir.</KNot>
            : semaHatasi ? <KNot ton="tehlike">Denetim okunamadı: {semaHatasi.message} — &quot;eksik yok&quot; demek değil.</KNot>
            : eksikMigrationlar.length ? (
              <div className="talep-tablo fn-ic-tablo">
                <table className="crm-data-table" data-cols="sy-sema">
                  <thead><tr><th>Migration</th><th>Canlıda olmayan</th></tr></thead>
                  <tbody>
                    {eksikMigrationlar.map(([ad, eksikler]) => (
                      <tr key={ad}>
                        <td data-label="Migration"><span className="crm-table-title plt-mono">{ad}.sql</span></td>
                        <td data-label="Canlıda olmayan">{eksikler.map((e) => <small key={`${e.eksik_tur}-${e.eksik_ad}`} className="sy-sema-eksik">{TUR_ADI[e.eksik_tur] ?? e.eksik_tur} {e.eksik_ad}</small>)}</td>
                        <MobilSatir baslik={`${ad}.sql`} durum={{ etiket: "Uygulanmamış", ton: "danger" }} alt={eksikler.map((e) => `${TUR_ADI[e.eksik_tur] ?? e.eksik_tur} ${e.eksik_ad}`)} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : bos("Eksik migration yok", `Döküm tarihinden sonraki ${sayi(MIGRATION_IZLERI.length)} migration'ın izleri canlıda var.`)}
          <KNot>
            Denetim yalnızca YARATILAN nesneye bakıyor. Kısıt ya da politika değiştiren ve var olan bir işlevi yeniden yazan
            migration&apos;ın uygulanıp uygulanmadığı buradan anlaşılamaz; onlar için Supabase&apos;teki kendi kontrol sorgusunu kullanın.
          </KNot>
        </section> : null}
        </div>
      </section>

      {/* Sağ sütun: açık sorunların bölüm bölüm özeti. Satır sekmeyi
          söylüyor; sekme kartın kendisinde. */}
      <div className="liste-sag">
        <TalepAkis kimlik="saglik-sag" sinif="ek-sag" etiket="Sorun özeti" sekmeler={["Sorun özeti"]}>
          <section className="ek-panel" aria-label="Sorun özeti">
            <ul className="pu-liste">
              {[
                { ad: "Gecikti ya da düştü", adet: cronHatasi ? null : cronSorun.length, kod: "isler" },
                { ad: "Kopuk köprü", adet: kopukKopru, kod: "kopru" },
                { ad: "Bayat ürün kopyası", adet: bayatKopyalar.length, kod: "kopru" },
                { ad: "Kota sorunu", adet: kiraciHatasi ? null : kotalar.length, kod: "kota" },
                { ad: "Paketinden fazla limit", adet: kiraciHatasi ? null : limitSapanlar.length, kod: "kota" },
                /* Kurulum hataları 02.11.2026'dan beri Kurulumlar sayfasında (teşhisiyle); satır oraya gidiyor. */
                { ad: "Kurulum hatası", adet: kurulumHatalari.length, kod: "kurulum", href: "/panel/platform/kurulumlar" },
                { ad: "Yüklenemeyen AI kredisi", adet: krediSonucu.hata ? null : krediSonucu.veri.length, kod: "odeme" },
                { ad: "İşlenemeyen ödeme", adet: odemeOlaylari.length, kod: "odeme" },
                { ad: "Uygulanmamış migration", adet: veritabaniSorunu, kod: "veritabani" },
                { ad: "Eksik ayar ya da posta hatası", adet: ayarSorunu, kod: "ayar", href: AYAR_ADRESI, yer: "Ayarlar" },
              ].map((satir) => (
                <li key={satir.ad}>
                  <Link href={"href" in satir && satir.href ? satir.href : sekmeAdresi(satir.kod as SekmeKodu)} scroll={false} replace={!("href" in satir && satir.href)} aria-current={sekme === satir.kod ? "true" : undefined}>
                    <span className="pu-govde"><b>{satir.ad}</b><small>{sekmeler.find((x) => x.kod === satir.kod)?.ad ?? ("yer" in satir ? satir.yer : "Kurulumlar")}</small></span>
                    <span className="status-pill" data-tone={satir.adet === null ? "danger" : satir.adet ? "warning" : "success"}>{satir.adet === null ? "okunamadı" : satir.adet ? sayi(satir.adet) : "yok"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </TalepAkis>
      </div>
    </div>
  </main>;
}
