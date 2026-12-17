import Link from "next/link";
import { DonemSecici } from "./donem-secici";
import { getPanelContext } from "@/lib/panel-context";
import { canSeeFinanceReports } from "../finance-navigation";
import { modulGerek, yetkiGerek } from "@/lib/modul-kapisi";
import { donemCoz, donemEtiketi } from "@/lib/rapor-donemi";
import { gorulebilenRaporlar, raporAdresi, raporBul, type RaporAnahtari } from "@/lib/rapor-tanimlari";
import { organizationBrandName } from "@/lib/kurum-adi";
import { Icon } from "./rapor-parcalari";
import { RaporSayfasi } from "./rapor-sayfasi";
import { KokpitRaporu } from "./kokpit-raporu";
import { SatisRaporu } from "./satis-raporu";
import { TahsilatRaporu } from "./tahsilat-raporu";
import { TeklifRaporu } from "./teklif-raporu";
import { FinansRaporu } from "./finans-raporu";
import { CrmRaporu } from "./crm-raporu";
import { OperasyonRaporu } from "./operasyon-raporu";
import { PersonelRaporu } from "./personel-raporu";
// Sayfa başlığı (talep-bas) öteki panel sayfalarıyla aynı düzen.
import "../../crm/kayit-detay/kayit-detay.css";
import "./reporting.css";

/*
  RAPOR MERKEZİ (2026-10-24, kurum sahibinin kuralı: "tek sayfa").

  Bu sayfa eskiden raporun KENDİSİYDİ: on KPI kutusu, beş kart ve
  defterler tek akışta duruyordu. Sekiz rapor aynı yere sığmaz —
  sayfa ekranın onlarca katına uzardı.

  Artık sayfa bir MERKEZ: hangi raporların olduğunu ve kullanıcının
  hangilerini açabildiğini gösteriyor; rapor adresten açılıyor
  (`?rapor=satis`) ve içeriği pencerede çiziliyor. Eski içerik
  silinmedi, "Yönetici Kokpiti" raporuna taşındı.

  ADRESTEN AÇILMANIN sebebi yerel bir durum değil: sorgular sunucuda
  kalıyor (RLS kendiliğinden uyguluyor), geri tuşu çalışıyor ve
  dönem/süzgeç raporlar arası geçişte taşınıyor. Bu depodaki
  `?pencere=` kalıbının aynısı.

  KAPI BURADA, GÖVDEDE DEĞİL. Modül + rol yetkisi bu sayfada
  soruluyor; rapor gövdeleri yalnızca veri okuyor. Her gövdeye kapı
  koymak, birinde unutulduğunda sessizce açık bir rapor bırakırdı
  (AGENTS.md "Yetki üç yerdedir").
*/

const TABAN = "/panel/finance/raporlar";

/*
  GÖVDESİ YAZILMIŞ RAPORLAR. Kart listesi sekiz raporun tamamını
  gösteriyor ama yalnızca gövdesi olan açılıyor: boş bir pencere
  açmak, kullanıcıya "rapor var" deyip hiçbir şey göstermemek olurdu.
  Bir rapor yazıldıkça buraya ekleniyor ve kart kendiliğinden
  tıklanabilir oluyor.
*/
/*
  SEKİZ RAPORUN HEPSİ HAZIR (24.10.2026). Liste yine duruyor: yeni bir
  rapor eklendiğinde gövdesi yazılana kadar kartı tıklanamaz kalsın
  diye. Boş pencere açmak, kusuru kullanıcının hatası gibi
  gösterirdi.
*/
const HAZIR = new Set<RaporAnahtari>([
  "kokpit", "satis", "crm", "tahsilat", "finans", "personel", "operasyon", "teklif",
]);

/*
  EXCEL'E AKTARILABİLEN RAPORLAR. Dışa aktarma, raporun modelini
  döndüren bir işlev gerektiriyor (ekranla dosyanın aynı sayıyı
  göstermesi için); o işlev yazılmadan düğmeyi göstermek, basınca
  hata veren bir düğme olurdu.

  Kokpit bilerek listede DEĞİL: özeti olduğu sekiz raporun kendi
  dosyaları var ve kokpitin tablosu yok, yorumu var — yorumu Excel'e
  dökmek bir hücreye paragraf yazmak olurdu.
*/
const INDIRILEBILIR = new Set<RaporAnahtari>([
  "satis", "crm", "tahsilat", "finans", "personel", "operasyon", "teklif",
]);

export default async function ReportingPage({
  searchParams,
}: {
  searchParams: Promise<{ rapor?: string; aralik?: string; baslangic?: string; bitis?: string; personel?: string; musteri?: string; gorunum?: string; gider_kategori?: string; dokum_sirala?: string; dokum_yon?: string }>;
}) {
  const params = await searchParams;
  const { membership, organization, modules, yetkiler, izin, supabase, userId } = await getPanelContext();
  const tercihBaglami = { supabase, membership, userId };
  // Finans kapısı (sahip/yönetici) layout'ta; burada Raporlar modülü ve rol yetkisi
  const access = { modules, yetkiler };
  /* Kapı iki parçalı: Raporlama modülü kurumda açık mı, rolde rapor
     yetkisi var mı. Ekran hangisinin eksik olduğunu yazsın diye ayrı
     soruluyor — "modül kapalı" ile "yetkin yok" farklı iki cevap. */
  modulGerek(modules, "reporting");
  yetkiGerek(canSeeFinanceReports(access), "reporting");

  const donem = donemCoz(params.aralik, params.baslangic, params.bitis);
  const { startKey, endKey, key } = donem;
  const donemEtiket = donemEtiketi(donem);
  const gorunum = params.gorunum === "aylik" || params.gorunum === "yillik" ? params.gorunum : undefined;
  const organizationId = membership.organization_id;

  /*
    KÜNYEDE MARKA ADI, TİCARİ UNVAN DEĞİL (24.10.2026, kurum
    sahibinin kararı).

    Künye `organizations.name`i basıyordu, yani TİCARİ UNVANI. İki
    sorun birden vardı: yönetici hangi MARKANIN rakamlarına baktığını
    göremiyordu (aynı unvanı taşıyan iki kurum var) ve panel içi bir
    yönetim raporu, yasal belgelerin dilini konuşuyordu.

    Ticari unvan yerinde kalıyor — teklif, sözleşme ve gizlilik
    sözleşmesi onu basmaya devam ediyor; orası yasal taraf adının
    yeri. Rapor künyesi markayı gösteriyor (lib/kurum-adi).
  */
  const markaAdi = organizationBrandName({
    slug: organization.slug,
    displayName: organization.display_name,
    legalName: organization.name,
  });

  const acilabilir = gorulebilenRaporlar(izin);
  /*
    ADRESTEKİ RAPOR İKİ KEZ SÜZÜLÜYOR: önce gerçek bir rapor mu
    (`raporBul`), sonra bu kullanıcının yetkisi var mı. Yetkisiz
    anahtar için pencere açmamak yetmez — açılmayan pencere sessizce
    yok sayılırsa kullanıcı neden boş sayfa gördüğünü anlamaz; kart
    listesi zaten yalnızca açabildiklerini gösteriyor.
  */
  const istenen = raporBul(params.rapor);
  const acik = istenen && acilabilir.some((r) => r.anahtar === istenen.anahtar) ? istenen : null;

  const donemAdresi = (aralik: string) => `${TABAN}?aralik=${aralik}${params.rapor ? `&rapor=${params.rapor}` : ""}`;

  /* Dosya adresi dönemi TAŞIYOR: ekranda "geçen ay" açıkken inen
     dosyanın bu ayı göstermesi, kullanıcının fark etmeyeceği bir
     yanlışlık olurdu. */
  const indirmeAdresi = (anahtar: RaporAnahtari) => {
    const p = new URLSearchParams({ rapor: anahtar, aralik: key });
    if (key === "ozel") { p.set("baslangic", startKey); p.set("bitis", endKey); }
    // Finansal Performans'ın Aylık/Yıllık seçimi dosyaya da taşınır (ekran = Excel).
    if (anahtar === "finans" && gorunum) p.set("gorunum", gorunum);
    // Gider kategorisi süzgeci de (17.12.2026): ekrandaki gider karşılıkları dosyada aynı kümeyle.
    if (anahtar === "finans" && params.gider_kategori) p.set("gider_kategori", params.gider_kategori);
    /* Döküm ekranda başka sütuna göre dizilmişse dosya da o sırayla iner
       (09.12.2026; eskiden dosya hep varsayılan sıradaydı). */
    if (params.dokum_sirala) p.set("dokum_sirala", params.dokum_sirala);
    if (params.dokum_yon) p.set("dokum_yon", params.dokum_yon);
    return `${TABAN}/indir?${p.toString()}`;
  };

  /* Rapor seçiliyse TAM SAYFA (rapor-sayfasi.tsx); merkez kartları yalnızca seçim yokken. */
  if (acik) {
    return (
      <RaporSayfasi
        rapor={acik}
        donem={{ key, startKey, endKey }}
        donemEtiket={donemEtiket}
        taban={TABAN}
        params={params}
        kurum={markaAdi}
        raporlar={acilabilir.filter((r) => HAZIR.has(r.anahtar))}
        gorunum={gorunum}
        indirmeAdresi={INDIRILEBILIR.has(acik.anahtar) && izin("rapor.disa_aktar") ? indirmeAdresi(acik.anahtar) : undefined}
      >
        {acik.anahtar === "kokpit" ? <KokpitRaporu supabase={supabase} organizationId={organizationId} donem={donem} /> : null}
        {acik.anahtar === "satis" ? <SatisRaporu supabase={supabase} organizationId={organizationId} donem={donem} params={params} tercihBaglami={tercihBaglami} /> : null}
        {acik.anahtar === "tahsilat" ? <TahsilatRaporu supabase={supabase} organizationId={organizationId} donem={donem} params={params} tercihBaglami={tercihBaglami} /> : null}
        {acik.anahtar === "teklif" ? <TeklifRaporu supabase={supabase} organizationId={organizationId} donem={donem} params={params} tercihBaglami={tercihBaglami} /> : null}
        {acik.anahtar === "finans" ? <FinansRaporu supabase={supabase} organizationId={organizationId} donem={donem} gorunum={gorunum} params={params} /> : null}
        {acik.anahtar === "crm" ? <CrmRaporu supabase={supabase} organizationId={organizationId} donem={donem} params={params} tercihBaglami={tercihBaglami} /> : null}
        {acik.anahtar === "operasyon" ? <OperasyonRaporu supabase={supabase} organizationId={organizationId} donem={donem} params={params} tercihBaglami={tercihBaglami} /> : null}
        {acik.anahtar === "personel" ? <PersonelRaporu supabase={supabase} organizationId={organizationId} donem={donem} params={params} /> : null}
      </RaporSayfasi>
    );
  }

  return <div className="rpt rpt-tonlar">
    <header className="talep-bas rpt-bas">
      <div className="talep-bas-metin"><small className="panel-kicker">FİNANS</small><h1>Raporlar</h1></div>
      <div className="talep-bas-eylem"><span className="status-pill rpt-range-pill" data-tone="gold">{donemEtiket}</span></div>
    </header>

    {/* Dönem MERKEZDE seçiliyor ve pencereye adresle taşınıyor: her
        raporun kendi dönem çubuğu olsaydı kullanıcı sekiz kez aynı
        aralığı kurardı ve iki rapor farklı dönemle yan yana
        karşılaştırılabilirdi. */}
    <DonemSecici
      secili={key}
      baslangic={startKey}
      bitis={endKey}
      rapor={params.rapor}
      adres={{ bu_ay: donemAdresi("bu_ay"), gecen_ay: donemAdresi("gecen_ay"), bu_yil: donemAdresi("bu_yil") }}
    />

    <section className="rpt-merkez" aria-label="Raporlar">
      {acilabilir.map((rapor) => {
        const hazir = HAZIR.has(rapor.anahtar);
        /* KOMPAKT KART (09.12.2026): ikon solda, kod + başlık + tek satır
           açıklama sağda, ok en sağda. Eskiden kart dikey diziliyordu ve
           yalnızca alttaki "Raporu aç ›" bir bağlantı gibi duruyordu;
           kullanıcı kartın geri kalanını tıklanamaz sanıyordu. Kartın
           tamamı zaten tek bağlantıydı, artık öyle de görünüyor. */
        const govde = <>
          <span className="rapor-kart-ikon" aria-hidden="true"><Icon name={rapor.ikon} size={18} /></span>
          <span className="rapor-kart-metin">
            <small className="panel-kicker">{rapor.kod}</small>
            <b>{rapor.baslik}</b>
            <span className="rapor-kart-aciklama">{rapor.aciklama}</span>
          </span>
          <span className="rapor-kart-alt" aria-hidden={hazir || undefined}>
            {hazir ? "›" : "Hazırlanıyor"}
          </span>
        </>;
        return hazir
          ? <Link key={rapor.anahtar} className="rapor-kart" href={raporAdresi(TABAN, rapor.anahtar, params)}>{govde}</Link>
          /* Gövdesi olmayan rapor bağlantı DEĞİL: tıklanabilir
             görünüp boş pencere açmak, kullanıcıya kusuru kendi
             hatası gibi gösterirdi. */
          : <article key={rapor.anahtar} className="rapor-kart is-bekliyor">{govde}</article>;
      })}
      {acilabilir.length === 0 ? (
        <p className="rpt-empty-note">Rolünüzde açık bir rapor yetkisi yok. Ayarlar → Yetkilendirme’den rapor yetkileri verilebilir.</p>
      ) : null}
    </section>

  </div>;
}
