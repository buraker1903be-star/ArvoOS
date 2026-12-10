import Link from "next/link";
import { dugmeSinifi } from "@/lib/arayuz/os5-bilesen";
import { Secici } from "../../components/ui";
import { PrintReportButton } from "./print-report-button";
import { Icon } from "./rapor-parcalari";
import { DonemSecici } from "./donem-secici";
import { kapatmaAdresi, raporAdresi, type RaporTanimi } from "@/lib/rapor-tanimlari";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { donemAraligiYazisi } from "@/lib/rapor-donemi";
import "./rapor-yalin.css";

/*
  RAPOR DETAYI TAM SAYFA (09.12.2026, Finans son düzenlemeleri).

  Eskiden rapor Raporlar merkezinin üstünde ortada açılan bir pencereydi
  (rapor-penceresi.tsx): başlığında yalnızca Excel/Yazdır vardı, dönem
  pencerenin ARKASINDAKİ merkezde seçiliyordu ve öteki raporlara
  pencerenin dibindeki "Diğer raporlar" düğme sırasıyla geçiliyordu.
  Şimdi rapor Finans → Raporlar altında kendi sayfası (adres aynı:
  ?rapor=…, kayıtlı bağlantılar çalışıyor). Başlıkta rapor adı, tek
  "Rapor seç" kontrolü (ortak Secici), dönem seçici, Excel ve Yazdır;
  Finansal Performans'ta Aylık / Yıllık geçişi de başlıkta.

  Rapor değişince dönem korunur: Rapor seç formu taşınan değişkenleri
  (aralik, baslangic, bitis, personel, musteri — lib/rapor-tanimlari →
  raporAdresi) gizli alanla gönderir. Ekran, Excel ve yazdırma aynı
  dönemi, aynı döküm sırasını ve aynı para birimi ayrımını kullanır
  (indirme adresi bunları taşıyor; yazdırma bu DOM'un kendisi).

  KÜNYE yazdırma için var ve ekranda da duruyor (kurum markası, rapor,
  dönem, alındığı an).
*/
export function RaporSayfasi({
  rapor,
  donem,
  donemEtiket,
  taban,
  params,
  kurum,
  raporlar,
  indirmeAdresi,
  gorunum,
  children,
}: {
  rapor: RaporTanimi;
  donem: { key: string; startKey: string; endKey: string };
  donemEtiket: string;
  taban: string;
  params: Record<string, string | undefined>;
  /** Markanın adı (ticari unvan değil). */
  kurum: string;
  /** Kullanıcının açabildiği raporlar (Rapor seç). */
  raporlar: RaporTanimi[];
  /** Excel adresi; yetkisi yoksa verilmiyor ve düğme hiç çizilmiyor. */
  indirmeAdresi?: string;
  /** Finansal Performans: Aylık / Yıllık. */
  gorunum?: "aylik" | "yillik";
  children: React.ReactNode;
}) {
  const geri = kapatmaAdresi(taban, params);
  // Dönem değişince rapor ve rapora özel süzgeçler (Aylık/Yıllık) kalır; döküm sırası yeni dönemde baştan.
  const donemAdresi = (aralik: string) => raporAdresi(taban, rapor.anahtar, { ...params, aralik, baslangic: undefined, bitis: undefined }, rapor.anahtar === "finans" && gorunum ? { gorunum } : {});
  const tasinan = (["aralik", "baslangic", "bitis", "personel", "musteri"] as const).filter((ad) => params[ad]);
  const gorunumKalanGizli: [string, string][] = rapor.anahtar === "finans" && gorunum ? [["gorunum", gorunum]] : [];
  /*
    YALIN BAŞLIK (10.12.2026; RPR-00 Yönetici Kokpiti ve RPR-01 Satış
    Analitiği). Başlık yalnızca rapor adı (ikon, kod ve açıklama yok; kod
    künyede), içerikteki "Raporlar › …" konum satırı yok (üst çubukta
    Finans › Raporlar zaten yazıyor), dönem ekranda BİR KEZ, filtre
    satırının sonundaki hapta tarih aralığıyla; künye yalnızca baskıda.
    Eskiden dönem hapta, künyede ve her göstergenin "Dönem" rozetinde
    yazıyordu. 10.12.2026: RPR-02 CRM, RPR-03 Tahsilat ve RPR-04 Finansal
    Performans da yalın (RPR-04'te Aylık / Yıllık aynı araç çubuğunda);
    RPR-05 Personel Performansı ve RPR-06 Operasyon ve İş Akışı da.
  */
  const yalin = rapor.anahtar === "kokpit" || rapor.anahtar === "satis" || rapor.anahtar === "crm" || rapor.anahtar === "tahsilat" || rapor.anahtar === "finans" || rapor.anahtar === "personel" || rapor.anahtar === "operasyon" || rapor.anahtar === "teklif";
  return (
    <div className={`rpt rpt-tonlar rapor-sayfa${yalin ? " rapor-sayfa--yalin" : ""}`}>
      {yalin ? null : (
        <nav className="rapor-sayfa-iz" aria-label="Konum">
          <Link href={geri}>Raporlar</Link>
          <span aria-hidden="true">›</span>
          <span aria-current="page">{rapor.baslik}</span>
        </nav>
      )}
      <header className="talep-bas rapor-sayfa-bas">
        <div className="rapor-sayfa-kimlik">
          {yalin ? null : <span className="rapor-pencere-ikon" data-tone="brand" aria-hidden="true"><Icon name={rapor.ikon} size={20} /></span>}
          <div className="talep-bas-metin">
            {yalin ? null : <small className="panel-kicker">FİNANS · {rapor.kod}</small>}
            <h1>{rapor.baslik}</h1>
            {yalin ? null : <p>{rapor.aciklama}</p>}
          </div>
        </div>
        <div className="talep-bas-eylem rapor-sayfa-eylem">
          {/* Rapor seç: ortak süzgeç seçicisi (os5 Secici) GET formunda; dönem gizli alanlarla taşınır. */}
          <form action={taban} method="get" className="rapor-sec" aria-label="Rapor seç">
            {tasinan.map((ad) => <input key={ad} type="hidden" name={ad} value={params[ad]} />)}
            <Secici name="rapor" etiket="Rapor seç" deger={rapor.anahtar} otomatikGonder secenekler={raporlar.map((r) => ({ deger: r.anahtar, etiket: r.baslik }))} />
            <noscript><button type="submit">Aç</button></noscript>
          </form>
          {indirmeAdresi ? (
            /* Dışa aktarma bir GEZİNME: sunucu dosyayı ekrandaki dönem, sıra ve görünümle üretip indiriyor. */
            <a className={dugmeSinifi({ tur: "ikincil", ek: "rapor-indir" })} href={indirmeAdresi} download>
              <Icon name="indir" size={16} />
              <span>Excel</span>
            </a>
          ) : null}
          <PrintReportButton />
        </div>
      </header>

      <div className="rapor-sayfa-arac">
        <DonemSecici
          secili={donem.key}
          baslangic={donem.startKey}
          bitis={donem.endKey}
          rapor={rapor.anahtar}
          gizli={gorunumKalanGizli}
          adres={{ bu_ay: donemAdresi("bu_ay"), gecen_ay: donemAdresi("gecen_ay"), bu_yil: donemAdresi("bu_yil") }}
        />
        {rapor.anahtar === "finans" ? (
          <nav className="rpt-segment rapor-gorunum" aria-label="Görünüm">
            <Link className={gorunum !== "yillik" ? "is-active" : undefined} aria-current={gorunum !== "yillik" ? "page" : undefined} href={raporAdresi(taban, "finans", params, { gorunum: "aylik" })} scroll={false}>Aylık</Link>
            <Link className={gorunum === "yillik" ? "is-active" : undefined} aria-current={gorunum === "yillik" ? "page" : undefined} href={raporAdresi(taban, "finans", params, { gorunum: "yillik" })} scroll={false}>Yıllık</Link>
          </nav>
        ) : null}
        <span className="status-pill rpt-range-pill" data-tone="gold">{yalin ? donemAraligiYazisi(donemEtiket, donem) : donemEtiket}</span>
      </div>

      {/* Künye yalnızca baskıda genişliyor; ekranda tek satır. */}
      <p className={`rapor-kunye${yalin ? " rapor-kunye--baski" : ""}`}>
        <b>{kurum}</b>
        <span>{rapor.kod} · {rapor.baslik}</span>
        <span>Dönem: {donemEtiket}</span>
        <span>Alındığı an: {istanbulDateTime(new Date(), { dateStyle: "short", timeStyle: "short" })}</span>
      </p>

      <div className="rapor-sayfa-govde">{children}</div>
    </div>
  );
}
