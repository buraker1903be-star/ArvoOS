import { DURUM_ADI, DURUM_TONU, sonucDurumu } from "@/lib/docentlik/on-hesap";
import type { Metadata } from "next";
import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { DurumEtiketi, SekmeBaglantilari } from "../components/ui";
import { MobilSatir } from "../crm/table-cells";
import { SatirTiklama } from "../crm/satir-tiklama";
import { TabloBasligi } from "../crm/tablo/tablo-basligi";
import { KayitMenusu } from "../crm/kayit-menusu/kayit-menusu";
import type { Sutun } from "@/lib/tablo-tercihleri";
import { SayfaBulunamadi } from "../components/sayfa-bulunamadi";
import { aydinlatmaAyari, docentlikBaglami, KRITER_SUTUNLARI, kriterBelgeleri, kriterUzmanlari, type KriterSetiSatiri } from "@/lib/docentlik/erisim";
import { kaynaklariDenetle, kurallarinKaynaklari, type KaynakDenetimi } from "@/lib/docentlik/kaynak-denetimi";
import { arvoaiDurumu } from "@/lib/docentlik/arvoai";
import { donemAdi, donemSecenekleri, kriterDonemSecenekleri, TEMEL_ALANLAR } from "@/lib/docentlik/beyan";
import { FORM_DURUMU_ADLARI, FORM_DURUMU_TONLARI, FORM_SEKMELERI, formDurumu, formSekmesi, type FormSekmesi } from "@/lib/docentlik/form-durumu";
import { kurallariDenetle, puanYazisi } from "@/lib/docentlik/puan";
import { istanbulDateTime, todayInIstanbul } from "@/lib/istanbul-date";
import { aralikDisiMi, sayfaAraligi, sayfaNumarasi, sayfasizAdres, sonSayfaNo, SAYFA_BOYU } from "@/lib/liste-sayfalama";
import { kimlikMi } from "@/lib/kimlik";
import { simdi } from "../os/genel-bakis";
import { YeniBaglantiCekmecesi } from "./yeni-baglanti";
import { KriterSetleri, setGorunumu, type KriterSuzgeci } from "./kriter-setleri";
import { SET_DURUM_SIRASI, type SetDurumKodu } from "@/lib/docentlik/kriter-durumu";
import { puansizNedeni } from "@/lib/docentlik/set-secimi";
import { denemeSetiMi } from "@/lib/docentlik/deneme-seti";
import { AydinlatmaAyariBolumu } from "./aydinlatma-ayari";
import { bekleyenTeslimleriHesapla } from "./actions";
import { GonderDugmesi } from "../components/gonder-dugmesi";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import "../crm/crm.css";
import "../crm/crm-liste.css";
import "../crm/kayit-detay/kayit-detay.css";
import "./docentlik.css";

export const metadata: Metadata = { title: "Doçentlik Puan Hesaplayıcısı" };

type FormSatiri = {
  id: string; opportunity_id: string; aday_ad: string; temel_alan: string | null; donem: string | null;
  son_gecerlilik: string; iptal_at: string | null; teslim_at: string | null; kriter_durumu: "dogrulandi" | "demo" | "on_hesap" | "bekleniyor" | null; deneme: boolean;
  on_puan: { toplam?: number; hesap?: { durum: "on_hesap" | "inceleme_gerekli" | "dogrulandi" } } | null; uzman_puan: number | string | null; olusturan_ad: string | null; created_at: string;
  crm_opportunities: { title: string | null; customer_name: string | null } | { title: string | null; customer_name: string | null }[] | null;
};

/*
  DOÇENTLİK PUAN HESAPLAYICISI (13.12.2026). Uygulamalar penceresinden
  açılır, ana navigasyonda yok. İki sekme: adaya gönderilen formlar ve
  kriter setleri. Süzgeç, sayma ve sayfalama sunucuda; sekme sayıları
  listeyle AYNI süzgeç kurucudan (AGENTS.md → Liste sayfaları).
*/
/*
  ADAY FORMLARI TABLOSU CRM STANDARDINDA (17.12.2026): başlık TabloBasligi
  (CRM listeleriyle aynı başlık hücresi ve sağa yapışık işlem sütunu), satır
  aday detayının TAM SAYFASINI açar (crm-row-link + data-tam-sayfa, liste
  dönüşü kaydedilir), satır sonundaki dişli kaydın işlem menüsü (KayitMenusu).
  Eskiden başlık elle yazılmıştı, satırın bağlantısı crm-row-link taşımadığı
  için satırın boş alanına tıklamak hiçbir şey açmıyordu ve sonda yalnızca
  süs bir "›" vardı. Puan sütunları sağa hizalı (sag → crm-col-amount);
  tarih sütununun anahtarı "teslim": crm-col-date'in dar ekran kuralı başlık
  ile hücreyi birlikte gizlesin.
*/
const ADAY_SUTUNLARI: Sutun[] = [
  { anahtar: "aday", ad: "Aday" },
  { anahtar: "talep", ad: "Talep" },
  { anahtar: "alan", ad: "Alan · dönem" },
  { anahtar: "durum", ad: "Durum" },
  { anahtar: "on_puan", ad: "Ön puan", sag: true },
  { anahtar: "uzman_puan", ad: "Uzman puanı", sag: true },
  { anahtar: "teslim", ad: "Tarih" },
];

export default async function DocentlikSayfasi({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const parametreler = await searchParams;
  const context = await docentlikBaglami("crm.docentlik.kullan");
  const { supabase, membership, izin, userId } = context;
  const kurum = membership.organization_id;
  const kriterSekmesi = parametreler.sekme === "kriterler";
  const kvkkSekmesi = parametreler.sekme === "aydinlatma";
  const secili: FormSekmesi = formSekmesi(parametreler.durum);
  const sayfaNo = sayfaNumarasi(parametreler.sayfa);
  const anIso = new Date(simdi()).toISOString();

  /* Tek süzgeç kurucu: hem liste hem sekme sayıları buradan. */
  const temel = (sutunlar: string, sayim: boolean, bas = false) =>
    supabase.from("docentlik_formlari").select(sutunlar, sayim ? { count: "exact", head: bas } : undefined).eq("organization_id", kurum);
  type Sorgu = ReturnType<typeof temel>;
  const suz = (q: Sorgu, sekme: FormSekmesi): Sorgu => {
    if (sekme === "acik") return q.is("teslim_at", null).is("iptal_at", null).gt("son_gecerlilik", anIso);
    if (sekme === "teslim") return q.not("teslim_at", "is", null);
    if (sekme === "kapali") return q.is("teslim_at", null).or(`iptal_at.not.is.null,son_gecerlilik.lte.${anIso}`);
    return q;
  };
  const sayac = (sekme: FormSekmesi) => suz(temel("id", true, true), sekme);
  const formSekmesiAcik = !kriterSekmesi && !kvkkSekmesi;

  /*
    SEKME SAYILARI TEK TARAMADA (17.12.2026, performans turu 4). Eskiden
    dört sekme sayısı ve puansız teslim sayısı BEŞ ayrı `head` sorgusuydu;
    Kriter setleri ve Aydınlatma sekmeleri yalnızca "Aday formları (N)"
    etiketi için de dört sayım + görünmeyen bir liste okuyordu.
    docentlik_form_sayilari aynı süzgeçleri (suz ile birebir, testi
    tests/db/docentlik-form-sayilari.test.mjs) tek taramada sayar; RLS
    çağıranın yetkisiyle (security invoker). İşlev yoksa (migration canlıya
    uygulanmadan: PGRST202 / 42883) eski sayımlar — form sekmesinde
    hepsi, diğer sekmelerde yalnızca Tümü.
  */
  type Sayilar = Record<FormSekmesi | "puansiz", number>;
  const sayilariOku = async (): Promise<Sayilar> => {
    const { data, error } = await supabase.rpc("docentlik_form_sayilari", { p_org: kurum, p_an: anIso });
    if (!error) {
      const d = (data ?? {}) as Partial<Sayilar>;
      const al = (k: keyof Sayilar): number => {
        const v = d[k];
        if (typeof v !== "number") throw new Error("Form sayıları beklenen alanı taşımıyor: " + k);
        return v;
      };
      return { tumu: al("tumu"), acik: al("acik"), teslim: al("teslim"), kapali: al("kapali"), puansiz: al("puansiz") };
    }
    if (error.code !== "PGRST202" && error.code !== "42883") throw new Error("Form sayıları okunamadı: " + error.message);
    const kodlar: FormSekmesi[] = formSekmesiAcik ? FORM_SEKMELERI.map((s) => s.kod) : ["tumu"];
    const [puansizSayim, ...sayimlar] = await Promise.all([
      formSekmesiAcik
        ? supabase.from("docentlik_formlari").select("id", { count: "exact", head: true }).eq("organization_id", kurum).eq("kriter_durumu", "bekleniyor").not("teslim_at", "is", null)
        : Promise.resolve({ count: 0, error: null }),
      ...kodlar.map((k) => sayac(k)),
    ]);
    if (puansizSayim.error) throw new Error("Puanı oluşmamış teslimler sayılamadı: " + puansizSayim.error.message);
    const sonuc: Sayilar = { tumu: 0, acik: 0, teslim: 0, kapali: 0, puansiz: puansizSayim.count ?? 0 };
    sayimlar.forEach((r, i) => {
      if (r.error) throw new Error("Form sayıları okunamadı: " + r.error.message);
      sonuc[kodlar[i]] = r.count ?? 0;
    });
    return sonuc;
  };

  const [bas, son] = sayfaAraligi(sayfaNo);
  /*
    BAĞIMSIZ OKUMALAR TEK TURDA (16.12.2026, performans turu 2). Eskiden
    liste + sayılar, kriter setleri, uzmanlar, personel, talepler, KVKK
    ayarı, kurum bilgisi ve puansız sayımı ALTI ayrı turda sırayla
    bekleniyordu; hiçbiri ötekinin sonucuna bakmıyor (uzmanları personelden
    ayıklamak okumadan SONRA, bellekte). Yalnızca kaynak belgeleri setlerin
    kurallarından türediği için ikinci turda kalıyor.
  */
  const kisiSozu = kriterSekmesi && izin("crm.docentlik.kriter")
    ? supabase.from("hr_employees").select("user_id,full_name")
      .eq("organization_id", kurum).eq("employment_status", "active").not("user_id", "is", null).order("full_name")
    : Promise.resolve({ data: null, error: null });
  const orgSozu = kvkkSekmesi
    ? supabase.from("organizations").select("name,legal_name").eq("id", kurum).maybeSingle()
    : Promise.resolve({ data: null, error: null });
  const [liste, sayilar, { data: setVerisi, error: setHatasi }, uzmanlar, { data: kisiler, error: kisiHatasi }, { data: talepVerisi, error: talepHatasi }, ayar, { data: org, error: orgHatasi }] = await Promise.all([
    // Liste yalnızca Aday formları sekmesinde çizilir; öteki sekmelerde okunmaz.
    formSekmesiAcik
      ? suz(temel("id,opportunity_id,aday_ad,temel_alan,donem,son_gecerlilik,iptal_at,teslim_at,kriter_durumu,on_puan,uzman_puan,olusturan_ad,created_at,deneme,crm_opportunities(title,customer_name)", true), secili)
        .order("created_at", { ascending: false }).range(bas, son)
      : Promise.resolve({ data: [], error: null, count: 0 }),
    sayilariOku(),
    // Kriter setleri: sekme için tam liste, form çekmecesi için "doğrulanmış mı" bilgisi.
    supabase.from("docentlik_kriter_setleri").select(KRITER_SUTUNLARI)
      .eq("organization_id", kurum).order("temel_alan").order("donem").order("surum", { ascending: false }),
    // Kriter onay uzmanları (açık atama) ve atanabilecek kişiler (yalnızca atama yetkisi olana).
    kriterSekmesi ? kriterUzmanlari(supabase, kurum) : Promise.resolve([] as Awaited<ReturnType<typeof kriterUzmanlari>>),
    kisiSozu,
    // Bağlantı çekmecesinin talep seçicisi: kişinin gördüğü (RLS) son talepler.
    supabase.from("crm_opportunities").select("id,title,customer_name,contact_email")
      .eq("organization_id", kurum).order("updated_at", { ascending: false }).limit(300),
    /*
      KVKK aydınlatma metni (14.12.2026): onay durumu her sekmede gerekir —
      formlar sekmesi onaysızken uyarı gösterir (bağlantı açılamaz). Kurum
      adı/unvanı yalnızca şablonu doldurmak için, metin sekmesinde okunur.
    */
    aydinlatmaAyari(supabase, kurum),
    orgSozu,
  ]);
  /*
    Puanı oluşmamış teslimler (15.12.2026): teslim anında alanın kriter seti
    yoktu. PDF sonradan yüklendiyse personel adaydan yeni form istemeden
    hepsini tek düğmeyle hesaplatır (PDF yükleme de aynısını kendisi yapar).
  */
  const puansiz = formSekmesiAcik ? sayilar.puansiz : 0;
  // Aralık dışı sayfa yönlendirilmez, yerinde "Bu sayfa bulunamadı" çizilir (sayfa içi redirect panelde React #310 bırakıyordu).
  const aralikDisi = aralikDisiMi(liste.error);
  if (liste.error && !aralikDisi) throw new Error("Doçentlik formları okunamadı: " + liste.error.message);
  const formlar = (liste.data ?? []) as unknown as FormSatiri[];
  const sonSayfa = sonSayfaNo(liste.count, formlar.length, sayfaNo);

  if (setHatasi) throw new Error("Kriter setleri okunamadı: " + setHatasi.message);
  const setler = (setVerisi ?? []) as KriterSetiSatiri[];
  const dogrulanmis = new Set(setler.filter((s) => s.tur === "resmi" && s.durum === "dogrulandi").map((s) => `${s.temel_alan}|${s.donem}`));
  const demolar = new Set(setler.filter((s) => s.tur === "demo" && s.durum === "taslak").map((s) => `${s.temel_alan}|${s.donem}`));
  // Ön hesaplamaya girebilecek setler (erisim.ts → onHesapSeti ile aynı kural): PDF'ten çıkarılmış taslak ya da onaylı set.
  // Çekmece "başka dönemin onaylı seti"ni dönem seçimine göre kendisi ayırır.
  const onHesaplar = setler.filter((s) => s.tur === "resmi" && !denemeSetiMi(s) && ((s.durum === "taslak" && s.kaynak_sha256) || s.durum === "dogrulandi")).map((s) => `${s.temel_alan}|${s.donem}|${s.durum}`);

  let atanabilir: { user_id: string; ad: string }[] = [];
  if (kriterSekmesi && izin("crm.docentlik.kriter")) {
    if (kisiHatasi) throw new Error("Personel okunamadı: " + kisiHatasi.message);
    atanabilir = ((kisiler ?? []) as { user_id: string; full_name: string | null }[])
      .filter((k) => !uzmanlar.some((u) => u.user_id === k.user_id)).map((k) => ({ user_id: k.user_id, ad: k.full_name ?? "Personel" }));
  }

  /*
    Kural kaynaklarının PDF denetimi (14.12.2026): setlerin kurallarındaki
    adreslerin en son yüklenen sayfa metni bir kez okunur, her set onunla
    denetlenir. Onay işlemi aynı denetimi sunucuda yeniden yapar.
  */
  const denetimler: Record<string, KaynakDenetimi> = {};
  if (kriterSekmesi) {
    const okunan = setler.map((s) => ({ s, k: kurallariDenetle(s.kurallar).kurallar }));
    const urller = okunan.flatMap(({ k }) => (k ? kurallarinKaynaklari(k).map((y) => y.kaynak?.url ?? "") : []));
    const belgeler = await kriterBelgeleri(supabase, kurum, urller);
    for (const { s, k } of okunan) if (k) denetimler[s.id] = kaynaklariDenetle(k, belgeler);
  }

  /*
    Kriter süzgeci (14.12.2026): temel alan, başvuru dönemi ve durum.
    Setler bellekte süzülüyor — bilerek: durum (dönem belgesi bekleniyor,
    uzman incelemesi…) kuralların ve belgenin içinden türetiliyor, SQL'de
    yoktur; bir kurumun seti alan × dönem × sürüm kadardır (onlarca), satır
    tavanına yaklaşmaz. Sekmenin sayısı süzgeçsiz toplamdır.
  */
  const kriterSuzgeci: KriterSuzgeci = {
    alan: (TEMEL_ALANLAR as readonly string[]).includes(parametreler.alan ?? "") ? parametreler.alan! : "",
    donem: /^\d{4}-(03|10)$/.test(parametreler.donem ?? "") ? parametreler.donem! : "",
    durum: (SET_DURUM_SIRASI as string[]).includes(parametreler.durum ?? "") ? (parametreler.durum as SetDurumKodu) : "",
  };
  const gorunumler = kriterSekmesi
    ? setler.map((s) => setGorunumu(s, denetimler[s.id] ?? null))
      .filter((g) => (!kriterSuzgeci.alan || g.s.temel_alan === kriterSuzgeci.alan) && (!kriterSuzgeci.donem || g.s.donem === kriterSuzgeci.donem) && (!kriterSuzgeci.durum || g.kod === kriterSuzgeci.durum))
      .sort((a, b) => SET_DURUM_SIRASI.indexOf(a.kod) - SET_DURUM_SIRASI.indexOf(b.kod) || a.s.temel_alan.localeCompare(b.s.temel_alan, "tr") || b.s.donem.localeCompare(a.s.donem) || b.s.surum - a.s.surum)
    : [];
  const cikar = kriterSekmesi && kimlikMi(parametreler.cikar ?? "") ? setler.find((s) => s.id === parametreler.cikar) ?? null : null;

  if (talepHatasi) throw new Error("Talepler okunamadı: " + talepHatasi.message);
  const talepler = (talepVerisi ?? []) as { id: string; title: string | null; customer_name: string | null; contact_email: string | null }[];
  const onSecili = kimlikMi(parametreler.talep ?? "") ? parametreler.talep! : "";
  const donemler = donemSecenekleri(todayInIstanbul());

  let kurumBilgisi = { ad: "Kurum", unvan: null as string | null };
  if (kvkkSekmesi) {
    if (orgHatasi) throw new Error("Kurum bilgisi okunamadı: " + orgHatasi.message);
    const o = (org ?? {}) as { name?: string | null; legal_name?: string | null };
    kurumBilgisi = { ad: o.name ?? "Kurum", unvan: o.legal_name ?? null };
  }

  const sekmeAdresi = (kod: FormSekmesi) => `/panel/docentlik${kod === "tumu" ? "" : `?durum=${kod}`}`;
  const anSayi = simdi();

  return (
    <main className="talep cari ekip talepler liste-sayfa dct">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">UYGULAMALAR · CRM&apos;E BAĞLI</small>
          <h1>Doçentlik Puan Hesaplayıcısı</h1>
          <p className="dct-alt">Adaya özel form bağlantısı gönderin; teslim edilen beyan bağlı CRM talebine yazılır; ön puan uzmanın onayladığı resmî setle, onaylı set yoksa ÜAK PDF’inden çıkarılan kurallarla ön hesaplama olarak otomatik hesaplanır.</p>
        </div>
        <div className="talep-bas-eylem">
          <YeniBaglantiCekmecesi
            talepler={talepler.map((t) => ({ id: t.id, baslik: t.title ?? "Talep", musteri: t.customer_name ?? "", eposta: t.contact_email ?? "" }))}
            temelAlanlar={[...TEMEL_ALANLAR]}
            donemler={donemler.map((d) => ({ deger: d, ad: donemAdi(d) }))}
            dogrulanmis={[...dogrulanmis]}
            demolar={[...demolar]}
            onHesaplar={onHesaplar}
            onSecili={onSecili}
            aydinlatmaOnayli={Boolean(ayar.onayAt)}
          />
        </div>
      </header>

      <SekmeBaglantilari etiket="Doçentlik hesaplayıcısı" sekmeler={[
        { kimlik: "formlar", etiket: "Aday formları", href: "/panel/docentlik", secili: !kriterSekmesi && !kvkkSekmesi, sayi: sayilar.tumu },
        { kimlik: "kriterler", etiket: "Kriter setleri", href: "/panel/docentlik?sekme=kriterler", secili: kriterSekmesi, sayi: setler.length },
        { kimlik: "aydinlatma", etiket: ayar.onayAt ? "Aydınlatma metni" : "Aydınlatma metni · onay bekliyor", href: "/panel/docentlik?sekme=aydinlatma", secili: kvkkSekmesi },
      ]} />

      {/* KVKK uyarısı yalnızca Aday formları sekmesinde ve bağlantı çekmecesinde (14.12.2026); kriter setleri adaya bağlantı açmıyor. */}
      {!kvkkSekmesi && !kriterSekmesi && !ayar.onayAt ? (
        <p className="dct-not" data-ton="bekliyor" role="status">
          KVKK aydınlatma metni onaylı değil: aday formları açılmaz ve yeni bağlantı oluşturulamaz. <Link href="/panel/docentlik?sekme=aydinlatma">Aydınlatma metnine git</Link>
        </p>
      ) : null}

      {kvkkSekmesi ? (
        <AydinlatmaAyariBolumu ayar={ayar} kurum={kurumBilgisi} duzenleyebilir={izin("crm.docentlik.kriter")} />
      ) : kriterSekmesi ? (
        <KriterSetleri gorunumler={gorunumler} toplamSet={setler.length} arvoai={arvoaiDurumu()} duzenleyebilir={izin("crm.docentlik.kriter")} onaylayabilir={uzmanlar.some((u) => u.user_id === userId)} uzmanlar={uzmanlar} atanabilir={atanabilir} temelAlanlar={[...TEMEL_ALANLAR]} donemler={kriterDonemSecenekleri(todayInIstanbul()).map((d) => ({ deger: d, ad: donemAdi(d) }))} suzgec={kriterSuzgeci} cikar={cikar} pdfYukleAcik={kriterSekmesi && parametreler.islem === "pdf-yukle"} acikSet={kimlikMi(parametreler.set ?? "") ? parametreler.set! : null} />
      ) : (
        <>
        {puansiz ? (
          <div className="dct-not dct-puansiz" data-ton="bekliyor" role="status">
            <span>{puansiz} teslimin puanı oluşmadı: teslim anında alanın kriter seti yoktu. ÜAK PDF&apos;i yüklendiyse adaydan yeni form istemeden hesaplayın.</span>
            <form action={bekleyenTeslimleriHesapla}>
              <GonderDugmesi className={dugmeSinifi({ boyut: "sik" })} bekleyenEtiket="Hesaplanıyor…">Puanı oluşmamış teslimleri hesapla</GonderDugmesi>
            </form>
          </div>
        ) : null}
        <section className="panel-card talep-bilgi" aria-label="Aday formları">
          <nav className="dct-durumlar" aria-label="Form durumu">
            {FORM_SEKMELERI.map((s) => (
              <Link key={s.kod} href={sekmeAdresi(s.kod)} className="dct-durum" aria-current={secili === s.kod ? "page" : undefined}>
                <span>{s.ad}</span><small className="dct-durum-sayi">{sayilar[s.kod]}</small>
              </Link>
            ))}
          </nav>
          {aralikDisi ? (
            <SayfaBulunamadi ilkSayfa={sayfasizAdres("/panel/docentlik", parametreler)} />
          ) : formlar.length ? (
            <div className="talep-tablo">
              {/*
                LİSTE DÜZENİ (14.12.2026): Aday sütunu geniş ve ad tek satırda;
                talebin müşteri adı aday adıyla aynıysa tekrar yazılmaz (eskiden
                her satırda iki kez "Dr. Ayşe Demir" vardı); oluşturan kişi
                tarihin altına indi. Puan sütunları sağa hizalı ve eşit genişlikte
                rakamlarla: ön puan ile uzman puanı alt alta karşılaştırılabilsin.
                Durum zaten "Teslim edildi" dediği için tarih yalnızca günü yazar.
              */}
              <table className="crm-data-table dct-liste">
                <colgroup><col className="dct-col-aday" /><col /><col className="dct-col-alan" /><col className="dct-col-durum" /><col className="dct-col-onpuan" /><col className="dct-col-puan" /><col className="dct-col-tarih" /><col className="dct-col-ok" /></colgroup>
                <TabloBasligi sutunlar={ADAY_SUTUNLARI} />
                <tbody>
                  {formlar.map((f) => {
                    const durum = formDurumu(f, anSayi);
                    const talep = Array.isArray(f.crm_opportunities) ? f.crm_opportunities[0] : f.crm_opportunities;
                    const musteri = talep?.customer_name && talep.customer_name.trim() !== f.aday_ad.trim() ? talep.customer_name : null;
                    const onPuan = (f.kriter_durumu === "dogrulandi" || f.kriter_durumu === "demo" || f.kriter_durumu === "on_hesap") && typeof f.on_puan?.toplam === "number" ? puanYazisi(f.on_puan.toplam) : null;
                    // Demo ve ön hesaplama rakamı tek başına yazılmaz: doğrulanmış puan sanılmasın (15.12.2026: ön hesaplama).
                    const hesap = sonucDurumu(f.kriter_durumu, f.on_puan);
                    const ek = f.kriter_durumu === "demo" ? "Demo" : hesap && hesap !== "dogrulandi" ? DURUM_ADI[hesap] : null;
                    /* 16.12.2026: puanı oluşmamış teslimin satırı NEDENİNİ yazar (alan, dönem, dışarıda kalan set). Eskiden yalnız "Kriter bekleniyor". */
                    const puansiz = durum === "teslim" && !onPuan && f.kriter_durumu === "bekleniyor" ? puansizNedeni(setler, f.temel_alan, f.donem) : null;
                    /*
                      17.12.2026: Ön puan hücresi iki katlı — puan üstte, hesap türü altında panelin
                      rozetiyle (DurumEtiketi; kısmi uyarı, ön hesaplama bilgi tonu, CRM özetindeki
                      dayanakla aynı DURUM_TONU). Eskiden puan ile küçük renkli yazı aynı satırda
                      bitişikti ("88Kısmi ön") ve dar sütunda etiket alta kırılıyordu. Puanı
                      oluşmamış teslim "Kriter bekleniyor" (uygun set var, hesap bekliyor) ya da
                      "Hesaplanamadı" + neden yazar; teslime ulaşmamış satır "—".
                    */
                    const puanEtiketi = ek ? { metin: ek, ton: f.kriter_durumu === "demo" ? "neutral" : DURUM_TONU[hesap!] } : null;
                    const puansizEtiketi = durum === "teslim" && !onPuan
                      ? puansiz ? { metin: "Hesaplanamadı", ton: "danger", neden: puansiz } : { metin: "Kriter bekleniyor", ton: "neutral", neden: f.kriter_durumu === "bekleniyor" ? "Uygun kriter seti var; şeritteki düğmeyle hesaplayın" : null }
                      : null;
                    const mobilPuan = durum !== "teslim" ? null : (
                      <span className="dct-mobil-puan">
                        {onPuan ? <b>Ön puan {onPuan}</b> : null}
                        {puanEtiketi ? <DurumEtiketi ton={puanEtiketi.ton}>{puanEtiketi.metin}</DurumEtiketi> : null}
                        {puansizEtiketi ? <DurumEtiketi ton={puansizEtiketi.ton}>{puansizEtiketi.metin}</DurumEtiketi> : null}
                        {puansizEtiketi?.neden ? <small>{puansizEtiketi.neden}</small> : null}
                      </span>
                    );
                    const tarihTuru = durum === "teslim" ? "teslim" : durum === "acik" ? "son gün" : "oluşturuldu";
                    const gun = istanbulDateTime(durum === "teslim" ? f.teslim_at! : durum === "acik" ? f.son_gecerlilik : f.created_at, { dateStyle: "medium" });
                    const tarih = `${tarihTuru === "oluşturuldu" ? "" : tarihTuru === "teslim" ? "Teslim " : "Son gün "}${gun}`;
                    const href = `/panel/docentlik/${f.id}`;
                    return (
                      <tr key={f.id} data-href={href}>
                        <td data-label="Aday"><span className="dct-aday-ad"><Link href={href} className="crm-table-title crm-row-link" data-tam-sayfa="">{f.aday_ad}</Link>{f.deneme ? <DurumEtiketi ton="neutral">Deneme</DurumEtiketi> : null}</span></td>
                        <td data-label="Talep"><span className="crm-table-title">{talep?.title ?? "Talep"}</span>{musteri ? <small>{musteri}</small> : null}</td>
                        <td data-label="Alan · dönem"><span className="crm-table-title">{f.temel_alan ?? "Aday seçecek"}</span><small>{donemAdi(f.donem)}</small></td>
                        <td data-label="Durum"><DurumEtiketi ton={FORM_DURUMU_TONLARI[durum]}>{FORM_DURUMU_ADLARI[durum]}</DurumEtiketi></td>
                        <td data-label="Ön puan" className="dct-sayi">
                          {durum !== "teslim" ? <span className="dct-bos">—</span>
                            : onPuan ? <span className="dct-puan-hucre"><span className="dct-puan">{onPuan}</span>{puanEtiketi ? <DurumEtiketi ton={puanEtiketi.ton}>{puanEtiketi.metin}</DurumEtiketi> : null}</span>
                            : <span className="dct-puan-hucre">{puansizEtiketi ? <DurumEtiketi ton={puansizEtiketi.ton}>{puansizEtiketi.metin}</DurumEtiketi> : null}{puansizEtiketi?.neden ? <small>{puansizEtiketi.neden}</small> : null}</span>}
                        </td>
                        <td data-label="Uzman puanı" className="dct-sayi">{f.uzman_puan != null ? <span className="dct-puan">{puanYazisi(Number(f.uzman_puan))}</span> : <span className="dct-bos">—</span>}</td>
                        <td className="crm-col-date" data-label="Tarih"><span>{gun}</span><small>{tarihTuru}{f.olusturan_ad ? ` · ${f.olusturan_ad}` : ""}</small></td>
                        <td className="crm-table-actions">
                          <KayitMenusu kayit={{ tur: "docentlik", id: f.id, no: f.aday_ad, musteri: f.aday_ad, konu: talep?.title ?? "Doçentlik formu", detay: href, talepId: f.opportunity_id }}
                            eylemler={[{ anahtar: "ac", etiket: "Aday detayını aç", ton: "normal", tamSayfa: true }, { anahtar: "talep", etiket: "Bağlı talebi aç", ton: "normal" }]} />
                        </td>
                        <MobilSatir tamSayfa href={href} baslik={f.aday_ad} durum={{ etiket: FORM_DURUMU_ADLARI[durum], ton: FORM_DURUMU_TONLARI[durum] }}
                          alt={[talep?.title ?? "Talep", tarih]} uyarilar={mobilPuan} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <SatirTiklama tamSayfa />
            </div>
          ) : (
            <div className="dct-bos-durum">
              <b>{secili === "tumu" ? "Henüz form bağlantısı yok" : "Bu durumda form yok"}</b>
              <p>“Yeni form bağlantısı” ile bir CRM talebi seçip adaya özel, süreli bir bağlantı oluşturun. Aday formu telefonundan adım adım doldurabilir.</p>
            </div>
          )}
          {sonSayfa > 1 ? (
            <nav className="dct-sayfalar" aria-label="Sayfalar">
              {sayfaNo > 1 ? <Link href={`${sekmeAdresi(secili)}${secili === "tumu" ? "?" : "&"}sayfa=${sayfaNo - 1}`}>‹ Önceki</Link> : <span />}
              <span>{sayfaNo} / {sonSayfa} · sayfa başına {SAYFA_BOYU}</span>
              {sayfaNo < sonSayfa ? <Link href={`${sekmeAdresi(secili)}${secili === "tumu" ? "?" : "&"}sayfa=${sayfaNo + 1}`}>Sonraki ›</Link> : <span />}
            </nav>
          ) : null}
        </section>
        </>
      )}
    </main>
  );
}
