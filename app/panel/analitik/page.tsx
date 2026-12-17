import { getPanelContext } from "@/lib/panel-context";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { kaynakAdi } from "@/lib/analitik-olay";
import { analitikSerisi, degisim, gunEkle, type GunSatiri } from "@/lib/analitik-seri";
import { GenelBakis } from "../os/genel-bakis";
import { PanelDrawer } from "../components/panel-drawer";
import { Kart } from "../components/ui/kart";
import { SekmeBaglantilari } from "../components/ui/sekme-baglantilari";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { CIHAZ_ADI, sayiYaz, siteleriOku, ulkeAdi, yuzde } from "./veri";
import { AralikSekmeleri, DagilimBolumu, DagilimKarti, KurulumUyarisi, OzetSeridi } from "./parcalar";
import { CihazSeridi, TrendGrafigi } from "./trend";

/*
  ANALİTİK · GENEL BAKIŞ. Bütün sayılar analitik_ozet'ten
  (20261022092820); sayfa ham olay okumuyor.

  DÜZEN (22.10.2026, kurum sahibinin altın kuralı: panel sayfası AŞAĞI
  KAYMAZ). Masaüstünde ekrana sabit: şerit → trend + kaynaklar → dört
  kart (konum, sayfalar, kampanyalar, cihazlar). Kartlar ilk birkaç
  satırı gösterir; şehirler, giriş/form sayfaları ve tarayıcılar
  "Tümü" penceresinde. Eskiden genel bakış şablonunun 14 çubukluk
  grafiği kullanılıyordu; 30 gün seçilince çubuklar iki satıra taşıp
  kartların üstüne biniyordu.

  İKİ ÇAĞRI: biri seçili pencere (listeler), biri iki katı (trend ve
  "önceki döneme göre"). Tek çağrıyla iki katı okuyup listeleri bellekte
  süzmek, listeleri önceki dönemle karıştırırdı.

  PANEL STANDARDI (17.12.2026). Başlık CRM genel bakışındaki gibi
  görünür ("Analitik" / "Genel Bakış"), tarih aralığı başlık satırının
  sağında panelin sekme bağlantılarıyla (7 · 14 · 30 gün). Eskiden
  başlıksızdı; site adı ve "Son N gün" hapları ayrı bir şerit, beş ayrı
  kenarlıklı sayı kutusu ve dört alt kart vardı (kampanyalar ayrı kart).
  Şimdi: tek özet şeridi (dört sayı; "ziyaret başına sayfa" ve "tek
  sayfada çıkan" bağlam satırında) → trend + kaynaklar → sayfalar, konum,
  cihazlar. Kampanyalar Kaynaklar'ın çekmecesinde (utm ipucuyla). Bütün
  sayılar ve çağrılar AYNI: iki analitik_ozet çağrısı, aynı alanlar.

  "ZİYARETÇİ" GÜNLÜK TEKİLLERİN TOPLAMI: karma her gün değişiyor (kişisel
  veri tutulmuyor), aynı kişinin iki gün gelmesi iki sayılır.
*/
type Ozet = {
  ziyaretci: number; sayfa: number; form: number; formZiyaretci: number; tekSayfa: number;
  gunluk: GunSatiri[];
  sayfalar: { ad: string; sayfa: number; ziyaretci: number }[];
  girisSayfalari: { ad: string; adet: number }[];
  kaynaklar: { ad: string; adet: number; form: number }[];
  kampanyalar: { ad: string; kaynak: string; adet: number }[];
  ulkeler: { ad: string; adet: number }[];
  sehirler: { ad: string; ulke: string | null; adet: number }[];
  cihazlar: { ad: string; adet: number }[];
  tarayicilar: { ad: string; adet: number }[];
  formSayfalari: { ad: string; adet: number }[];
};

const GUNLER = [7, 14, 30];

export default async function AnalitikGenelBakis({ searchParams }: { searchParams: Promise<{ site?: string; gun?: string }> }) {
  const sorgu = await searchParams;
  const { izin } = await getPanelContext();
  const { supabase, siteler, secili } = await siteleriOku(sorgu.site);
  const yonetebilir = izin("analitik.yonet");

  if (!secili) {
    return (
      <GenelBakis ust="Analitik" baslik="Genel Bakış">
        <KurulumUyarisi baslik="Henüz takip edilen site yok" yonetebilir={yonetebilir}
          metin="Sitenizi ekleyin, size verilen tek satırlık kodu sitenize yapıştırın; ziyaretçiler birkaç dakika içinde burada görünmeye başlar." />
      </GenelBakis>
    );
  }

  const gun = GUNLER.includes(Number(sorgu.gun)) ? Number(sorgu.gun) : 14;
  const bugun = todayInIstanbul();
  const [pencere, cift] = await Promise.all([
    supabase.rpc("analitik_ozet", { p_site: secili.id, p_bas: gunEkle(bugun, -(gun - 1)), p_bit: bugun }),
    supabase.rpc("analitik_ozet", { p_site: secili.id, p_bas: gunEkle(bugun, -(2 * gun - 1)), p_bit: bugun }),
  ]);
  if (pencere.error) throw new Error("Analitik özeti okunamadı: " + pencere.error.message);
  if (cift.error) throw new Error("Analitik grafiği okunamadı: " + cift.error.message);
  const ozet = pencere.data as Ozet;
  const { gunler, onceki, enCok } = analitikSerisi((cift.data as Ozet).gunluk, bugun, gun);
  const sayfaBasina = ozet.ziyaretci ? (ozet.sayfa / ozet.ziyaretci).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) : "—";

  const kampanyaBos = "Paylaştığınız bağlantıya ?utm_source=instagram&utm_campaign=ad ekleyin; burada görünür.";
  const kaynakSatirlari = ozet.kaynaklar.map((k) => ({ anahtar: k.ad, ad: k.ad, adet: k.adet, ek: k.form ? `${sayiYaz(k.form)} · ${yuzde(k.form, k.adet)}` : undefined }));
  const kampanyaSatirlari = ozet.kampanyalar.map((k) => ({ anahtar: `${k.ad}|${k.kaynak}`, ad: <>{k.ad} <small>{kaynakAdi(k.kaynak)}</small></>, adet: k.adet }));
  const sayfaSatirlari = ozet.sayfalar.map((s) => ({ anahtar: s.ad, ad: <code>{s.ad}</code>, adet: s.sayfa }));
  const ulkeSatirlari = ozet.ulkeler.map((u) => ({ anahtar: u.ad, ad: ulkeAdi(u.ad), adet: u.adet }));
  const site = siteler.length > 1 ? secili.id : undefined;

  return (
    <GenelBakis ust="Analitik" baslik="Genel Bakış" sinif="an-ekran an-ekran--genel"
      durum={siteler.length > 1
        ? <SekmeBaglantilari etiket="Site" className="an-site-sekme" sekmeler={siteler.map((x) => ({ kimlik: x.id, etiket: x.ad, href: `/panel/analitik?site=${x.id}&gun=${gun}`, secili: x.id === secili.id }))} />
        : <p className="an-site-adi">{secili.ad} <small>{secili.alan_adi}</small></p>}
      eylem={<AralikSekmeleri yol="/panel/analitik" site={site} gun={gun} gunler={GUNLER} />}>
      {!secili.ilk_olay_at ? (
        <KurulumUyarisi baslik="Takip kodundan henüz veri gelmedi" yonetebilir={yonetebilir}
          metin={`${secili.alan_adi} için kod sitenize eklendiyse sitenizi bir kez açın; ilk ziyaret birkaç saniye içinde görünür. Eklenmediyse Ayarlar → Analitik Kurulumu’ndaki adımları izleyin.`} />
      ) : null}

      <OzetSeridi etiket={`Son ${gun} gün`} kutular={[
        { etiket: "Ziyaretçi", deger: sayiYaz(ozet.ziyaretci), degisimYuzde: degisim(ozet.ziyaretci, onceki.ziyaretci) },
        { etiket: "Sayfa görüntüleme", deger: sayiYaz(ozet.sayfa), degisimYuzde: degisim(ozet.sayfa, onceki.sayfa), alt: [`ziyaret başına ${sayfaBasina} sayfa`] },
        { etiket: "Form gönderimi", deger: sayiYaz(ozet.form), degisimYuzde: degisim(ozet.form, onceki.form), ton: ozet.form ? "success" : undefined },
        { etiket: "Dönüşüm oranı", deger: yuzde(ozet.formZiyaretci, ozet.ziyaretci), alt: ["formu dolduran ziyaretçi", `tek sayfada çıkan ${yuzde(ozet.tekSayfa, ozet.ziyaretci)}`] },
      ]} />

      <section className="an-orta" aria-label="Trend ve kaynaklar">
        <Kart id="an-trend" className="an-trend-kart"
          baslik={<>Günlük ziyaretçi<small className="an-kart-alt">Son {gun} gün</small></>}
          eylem={<span className="an-lejant"><i aria-hidden="true" />Form gönderilen gün</span>}>
          <TrendGrafigi gunler={gunler} enCok={enCok} />
        </Kart>
        <DagilimKarti baslik="Kaynaklar" alt="Nereden geldi" bos="Bu aralıkta ziyaret yok." toplam={ozet.ziyaretci} ekSutun="Form" sinir={4}
          satirlar={kaynakSatirlari}
          ayrinti={<>
            <DagilimBolumu baslik="Kaynaklar" alt="Ziyaretçi nereden geldi · formu dolduran ve oranı" bos="Bu aralıkta ziyaret yok." toplam={ozet.ziyaretci} ekSutun="Form" satirlar={kaynakSatirlari} />
            <DagilimBolumu baslik="Kampanyalar" alt="utm_campaign ile işaretli bağlantılar" bos={kampanyaBos} toplam={ozet.ziyaretci} satirlar={kampanyaSatirlari} />
          </>} />
      </section>

      <section className="an-alt" aria-label="Ayrıntılar">
        <DagilimKarti baslik="Sayfalar" alt="En çok bakılan" bos="Bu aralıkta ziyaret yok." toplam={ozet.sayfa} sinir={4}
          satirlar={sayfaSatirlari}
          ayrinti={<>
            <DagilimBolumu baslik="En çok bakılan sayfalar" alt="Sayfa görüntüleme" bos="Bu aralıkta ziyaret yok." toplam={ozet.sayfa} satirlar={sayfaSatirlari} />
            <DagilimBolumu baslik="Giriş sayfaları" alt="Ziyaretçinin ilk açtığı sayfa" bos="Bu aralıkta ziyaret yok." toplam={ozet.ziyaretci}
              satirlar={ozet.girisSayfalari.map((s) => ({ anahtar: s.ad, ad: <code>{s.ad}</code>, adet: s.adet }))} />
            <DagilimBolumu baslik="Form gönderilen sayfalar" alt="Dönüşüm" bos="Bu aralıkta form gönderilmedi." toplam={ozet.form}
              satirlar={ozet.formSayfalari.map((s) => ({ anahtar: s.ad, ad: <code>{s.ad}</code>, adet: s.adet }))} />
          </>} />
        <DagilimKarti baslik="Konum" alt="Ülke" bos="Konum bilgisi yok." toplam={ozet.ziyaretci} sinir={4}
          satirlar={ulkeSatirlari}
          ayrinti={<>
            <DagilimBolumu baslik="Ülkeler" alt="Ziyaretçinin bağlandığı ülke" bos="Konum bilgisi yok." toplam={ozet.ziyaretci} satirlar={ulkeSatirlari} />
            <DagilimBolumu baslik="Şehirler" alt="Yaklaşık konum" bos="Konum bilgisi yok." toplam={ozet.ziyaretci}
              satirlar={ozet.sehirler.map((s) => ({ anahtar: `${s.ad}|${s.ulke}`, ad: <>{s.ad} <small>{ulkeAdi(s.ulke)}</small></>, adet: s.adet }))} />
          </>} />
        <Kart id="an-cihazlar" className="an-dagilim"
          baslik={<>Cihazlar<small className="an-kart-alt">Ziyaretçinin cihazı</small></>}
          eylem={ozet.tarayicilar.length ? (
            <PanelDrawer yerlesim="sag" genis triggerLabel="Tarayıcılar" triggerClassName={dugmeSinifi({ tur: "ikincil", boyut: "sik" })} title="Tarayıcılar" description="Uygulama içi tarayıcılar (Instagram, Facebook) ayrı">
              <div className="an-pencere">
                <DagilimBolumu baslik="Tarayıcılar" alt="Ziyaretçinin kullandığı" bos="Bu aralıkta ziyaret yok." toplam={ozet.ziyaretci}
                  satirlar={ozet.tarayicilar.map((t) => ({ anahtar: t.ad, ad: t.ad, adet: t.adet }))} />
              </div>
            </PanelDrawer>
          ) : undefined}>
          {ozet.cihazlar.length ? <CihazSeridi cihazlar={ozet.cihazlar} adlar={CIHAZ_ADI} /> : <p className="an-bos">Bu aralıkta ziyaret yok.</p>}
        </Kart>
      </section>
    </GenelBakis>
  );
}
