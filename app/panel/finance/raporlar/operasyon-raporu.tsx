import Link from "next/link";
import { istanbulMidnight, monthStartKey, todayInIstanbul } from "@/lib/istanbul-date";
import { ayYazisi, gunYazisi } from "@/lib/rapor-donemi";
import { kimliklerle, tumSatirlar } from "@/lib/rapor-okuma";
import {
  operasyonModeli,
  type DagilimSatiri, type OperasyonAdimi, type OperasyonIsi, type OperasyonModeli,
} from "@/lib/rapor-operasyon";
import { cssVar, Icon, percent, TutarlilikUyarisi } from "./rapor-parcalari";
import { Gosterge } from "./kokpit-raporu";
import { TumunuGor, ozetDisi } from "./dokum-ozeti";
import "./kokpit.css";
import { operasyonTutarliligi } from "@/lib/rapor-tutarlilik";
import type { RaporGirdisi } from "./rapor-girdisi";
import { DokumSatiri, RaporDokumu } from "./rapor-dokumu";
import { DOKUM_SIRA_ANAHTARLARI } from "@/lib/rapor-dokum-sirasi";
import { MetinHucresi, TutarHucresi } from "../fn/liste/finans-tablosu";
import { DurumEtiketi } from "../../components/ui";

/*
  OPERASYON VE İŞ AKIŞI (RPR-06) — sorgular.

  Karar `lib/rapor-operasyon.ts`'te ve testli.

  BU RAPORDA TUTAR YOK. Operasyon departmanı üyeleri sözleşme/teklif
  tutarını ve müşteri bakiyesini hiçbir şekilde göremiyor (migration
  20261023183540 + 20261023184948); rapor da tutar okumuyor, bir
  birim testi sayfalarda para sütunu olmadığını sabitliyor. Buraya
  "iş değeri" eklemek üç katmanlı yetki kuralını rapor üzerinden
  atlatmak olurdu.

  AÇIK İŞLER TÜM ZAMANLAR okunuyor: "devam eden" ve "termini geçmiş"
  ŞU ANKİ durum ve iki ay önce açılmış bir iş hâlâ açık olabilir.
  Kapanmış işler pencereyle sınırlı — dönem akışı ve altı aylık seri
  için yeterli.
*/
export async function operasyonVerisi({ supabase, organizationId, donem }: RaporGirdisi): Promise<OperasyonModeli> {
  const bugun = todayInIstanbul();
  const [sonYil, sonAy] = donem.endKey.split("-").map(Number);
  const seriBasi = monthStartKey(sonYil, sonAy - 5);
  const pencereGunu = donem.startKey < seriBasi ? donem.startKey : seriBasi;
  const pencereBasi = istanbulMidnight(pencereGunu).toISOString();

  const IS_ALANLARI =
    "id,title,customer_name,status,priority,waiting_party,waiting_since,start_date,due_date,delivered_at,archived_at,assigned_employee_id,created_at,updated_at";
  const ACIK = ["planned", "in_progress", "blocked"];

  const [acikIsler, donemIsleri] = await Promise.all([
    tumSatirlar<OperasyonIsi>("açık işler", (bas, son) =>
      supabase.from("operation_workflows")
        .select(IS_ALANLARI)
        .eq("organization_id", organizationId)
        .in("status", ACIK)
        .order("id")
        .range(bas, son)),
    tumSatirlar<OperasyonIsi>("işler", (bas, son) =>
      supabase.from("operation_workflows")
        .select(IS_ALANLARI)
        .eq("organization_id", organizationId)
        /* Açılış, son hareket, teslim ya da arşiv pencerede; dördü de eski
           olan kapanmış bir iş hiçbir hesaba giremez. */
        .or(`created_at.gte.${pencereBasi},updated_at.gte.${pencereBasi},delivered_at.gte.${pencereBasi},archived_at.gte.${pencereBasi}`)
        .order("id")
        .range(bas, son)),
  ]);

  // Aynı iş iki okumadan da gelebilir; kimlikle tekilleştiriliyor.
  const isler = [...new Map([...acikIsler, ...donemIsleri].map((i) => [i.id, i])).values()];

  /*
    GÖREVLER YALNIZCA AÇIK İŞLERİN: adım tablosu iş tablosunun katı
    ve kapanmış işin görevleri bir karar gerektirmiyor. Kimlikle
    okunuyor, pencereyle değil — açık iş pencereden eski olabilir.
  */
  const adimlar = await kimliklerle<OperasyonAdimi>(
    "görevler",
    acikIsler.map((i) => i.id),
    (parca) => supabase.from("operation_steps")
      .select("workflow_id,status,is_completed,due_date,completed_at")
      .eq("organization_id", organizationId)
      .in("workflow_id", parca),
  );

  const personel = await kimliklerle<{ id: string; full_name: string }>(
    "personel",
    isler.map((i) => i.assigned_employee_id).filter((id): id is string => Boolean(id)),
    (parca) => supabase.from("hr_employees")
      .select("id,full_name").eq("organization_id", organizationId).in("id", parca),
  );

  return operasyonModeli({
    donem, bugun, isler, adimlar,
    personelAdi: new Map(personel.map((p) => [p.id, p.full_name])),
  });
}

/*
  TONLAR (10.12.2026): kırmızı YALNIZCA dikkat gerektiren değerde (acil
  öncelik, gecikme). Eskiden dağılım çubuklarının hepsi kırmızıydı
  (.rpt-lost-track): "Tamamlandı" ve "Düşük" de tehlike rengindeydi.
*/
type DagilimTonu = "success" | "warning" | "danger" | undefined;
const DURUM_TONU: Record<string, DagilimTonu> = { completed: "success", blocked: "warning" };
const ONCELIK_TONU: Record<string, DagilimTonu> = { urgent: "danger", high: "warning" };

export async function OperasyonRaporu(girdi: RaporGirdisi) {
  const { supabase, organizationId, donem } = girdi;
  const m = await operasyonVerisi({ supabase, organizationId, donem });
  /* Raporun kendi toplamları birbirini tutuyor mu (lib/rapor-tutarlilik).
     Normal şartlarda boş; dolduğu gün ekran bunu söylüyor. */
  const bulgular = operasyonTutarliligi(m);
  const gorevOrani = m.adimToplam ? (m.adimTamamlanan / m.adimToplam) * 100 : null;
  const gecikmePayi = m.devamEden ? (m.geciken / m.devamEden) * 100 : null;
  const acikGorev = m.adimToplam - m.adimTamamlanan;
  const enUzunGecikme = Math.max(1, ...m.gecikenler.map((g) => g.gecikmeGun));
  const tarafAdet = (anahtar: string) => m.bekleyenTarafDagilimi.find((d) => d.anahtar === anahtar)?.adet ?? 0;

  /*
    YENİDEN DÜZEN (10.12.2026, önceki raporların kompakt düzeni RPR-06'ya).
    Eskiden beş kutu (her birinde rozet ve mini grafik), uzun tanım bandı,
    durum/öncelik, "Kim bekleniyor?" ile aylık grafik yan yana, ekip yükü
    ve termini geçmiş işler. Şimdi dört kart (güncel açık iş · dönemde
    tamamlanan · termini geçmiş açık iş · görev tamamlanma oranı) → aylık
    grafik → durumlar | öncelik → kim bekleniyor (listesiyle) → ekip yükü |
    ölçütlerin esas tarihleri → termini geçmiş işler (ilk 5 + Tümünü gör).
    "Bizde olmayan iş" kutusu "Kim bekleniyor?"a taşındı.
  */
  return <div className="rpk">
    <TutarlilikUyarisi bulgular={bulgular} />
    <section className="rpk-gostergeler" aria-label="Ana göstergeler">
      <Gosterge ad="Güncel açık iş" ikon="briefcase" ton="brand" deger={String(m.devamEden)}
        ek={<p className="rpk-marj">Tamamlanmamış, iptal ya da arşivlenmemiş iş{m.terminsizAcik ? <> · <b>{m.terminsizAcik}</b> termini girilmemiş</> : null}</p>}
        alt="Bugünkü durum · dönemden bağımsız" doviz={null} />
      <Gosterge ad="Dönemde tamamlanan iş" ikon="seal" ton="success" deger={String(m.tamamlanan)}
        ek={<>
          <p className="rpk-marj">{m.ortSureGun === null ? "Ortalama süre ölçülemedi · başlangıç tarihi yok" : <>Ortalama <b>{m.ortSureGun} gün</b> · başlangıç → teslim · {m.sureOlculen} işten</>}</p>
          <p className="rpk-marj">Asıl sorumlusu olan <b>{m.tamamlananAtanmis}</b> · Personel raporu bunları sayar</p>
        </>}
        alt={m.tamamlananTeslimsiz ? `Seçili dönem · teslim tarihi (${m.tamamlananTeslimsiz} işte boş · son hareket)` : "Seçili dönem · teslim tarihi"} doviz={null} />
      <Gosterge ad="Termini geçmiş açık iş" ikon="alert" ton={m.geciken ? "danger" : "success"} deger={String(m.geciken)}
        ek={<p className="rpk-marj">{gecikmePayi === null ? "Açık iş yok" : <>Güncel açık işin <b>{percent(gecikmePayi)}</b>’i = {m.geciken} ÷ {m.devamEden}</>}</p>}
        alt="Bugünkü durum · termine göre, duruma göre değil" doviz={null} />
      <Gosterge ad="Görev tamamlanma oranı" ikon="chart" ton="gold" deger={gorevOrani === null ? "—" : percent(gorevOrani)}
        ek={<p className="rpk-marj">{m.adimToplam ? <><b>{m.adimTamamlanan}</b> / <b>{m.adimToplam}</b> görev · {m.adimIsSayisi} açık işin görevleri</> : "Açık işlerde görev yok"}</p>}
        alt={!acikGorev ? "Bugünkü durum · açık görev yok"
          : m.adimTerminsiz === acikGorev ? `Görev gecikmesi ölçülemiyor · ${acikGorev} açık görevin hiçbirinde termin yok`
          : `Termini geçmiş görev ${m.adimGeciken} (görevin kendi termini)${m.adimTerminsiz ? ` · ${m.adimTerminsiz} görevde termin yok` : ""}`} doviz={null} />
    </section>

    <AnaGrafik m={m} />

    <div className="rapor-ikili">
      <DagilimBloku kimlik="rpr06-durum" baslik="İş durumları" altyazi={`${m.devamEden} güncel açık + ${m.kapananDonem} dönemde kapanan (tamamlanan ${m.kapananDonem - m.iptalDonem - m.arsivDonem}${m.iptalDonem ? `, iptal ${m.iptalDonem} · son hareket tarihiyle` : ""}${m.arsivDonem ? `, arşiv ${m.arsivDonem}` : ""})`}
        satirlar={m.durumDagilimi} bos="Açık ya da dönemde kapanan iş yok." tonlar={DURUM_TONU} />
      <DagilimBloku kimlik="rpr06-oncelik" baslik="Açık işlerin önceliği" altyazi="Yalnız açık işler · bugünkü durum"
        satirlar={m.oncelikDagilimi} bos="Açık iş yok." tonlar={ONCELIK_TONU} />
    </div>

    <section className="rapor-blok" aria-labelledby="rpr06-bekleyen">
      <div className="rapor-blok-bas">
        <h3 id="rpr06-bekleyen">Kim bekleniyor?</h3>
        <span>Açık işlerde top kimde · bugünkü durum · müşteri ya da üçüncü taraf bekleyen işler aşağıda</span>
      </div>
      <ul className="rpo-taraf" aria-label="Bekleyen taraf">
        <li>Bizde <b>{tarafAdet("us")}</b></li>
        <li>Müşteride <b>{tarafAdet("customer")}</b></li>
        <li>Üçüncü tarafta <b>{tarafAdet("third_party")}</b></li>
      </ul>
      {m.bekleyenIsler.length ? <>
        {bekleyenTablosu(m.bekleyenIsler, true)}
        <TumunuGor girdi={girdi} anahtar="operasyon_bekleyen" adet={m.bekleyenIsler.length} baslik="Müşteri ya da üçüncü taraf bekleyen işler" birim="iş" tam={() => bekleyenTablosu(m.bekleyenIsler, false)} />
      </> : <p className="rpt-empty-note">Müşteride ya da üçüncü tarafta bekleyen açık iş yok; açık işlerin hepsinde top bizde.</p>}
    </section>

    <div className="rapor-ikili">
      <section className="rapor-blok" aria-labelledby="rpr06-ekip">
        <div className="rapor-blok-bas">
          <h3 id="rpr06-ekip">Ekip yükü</h3>
          <span>İşin asıl sorumlusuna göre · en çok geciken üstte</span>
        </div>
        {m.kisiYuku.length ? <>
          {ekipTablosu(m, true)}
          <TumunuGor girdi={girdi} anahtar="operasyon_ekip" adet={m.kisiYuku.length} baslik="Ekip yükü" birim="satır" tam={() => ekipTablosu(m, false)} />
        </> : <p className="rpt-empty-note">Açık iş ve dönemde tamamlanan iş yok.</p>}
        <p className="rpk-panel-not">İş yalnız <b>asıl sorumluya</b> yazılır; ek sorumlular işi görür ama yük iki kişiye sayılmaz. Toplam iş sayısına eşittir.</p>
      </section>

      <section className="rapor-blok" aria-labelledby="rpr06-tarih">
        {/* ESAS TARİHLER (10.12.2026): her ölçütün kapsamı (seçili dönem / bugün) ve tarihi; eksik tarih alanında kullanılan kural (lib/rapor-operasyon). */}
        <div className="rapor-blok-bas"><h3 id="rpr06-tarih">Ölçütler ve esas tarihleri</h3><span>Seçili döneme göre değişen ↔ bugünkü durum</span></div>
        <div className="rpk-tablo-kap">
          <table className="rpk-tablo rpo-tarih" data-olcut="tarih">
            <thead><tr><th scope="col">Ölçüt</th><th scope="col">Kapsam</th><th scope="col">Esas tarih</th></tr></thead>
            <tbody>
              <tr><th scope="row">Açılan iş<small>Grafikte</small></th><td>Seçili dönem</td><td>Açılış tarihi</td></tr>
              <tr><th scope="row">Tamamlanan iş<small>Teslim tarihi boşsa son hareket{m.tamamlananTeslimsiz ? ` (${m.tamamlananTeslimsiz} iş)` : " (dönemde yok)"}</small></th><td>Seçili dönem</td><td>Teslim tarihi</td></tr>
              <tr><th scope="row">Kapanan iş (İş durumları)<small>İptal tarihi tutulmuyor, doğrulanamıyor: iptal edilen iş son hareket tarihine göre döneme yazılır — iptal tarihi doğrulanamayan kayıtlar için kural budur. Arşivde arşiv tarihi.</small></th><td>Seçili dönem</td><td>Teslim · son hareket · arşiv</td></tr>
              <tr><th scope="row">Güncel açık iş · öncelik · kim bekleniyor<small>Kapanmamış her iş, ne zaman açıldığından bağımsız</small></th><td>Bugün</td><td>—</td></tr>
              <tr><th scope="row">Termini geçmiş açık iş<small>Termini bugünden önce; termini olmayan iş gecikmeye girmez</small></th><td>Bugün</td><td>İş termini</td></tr>
              <tr><th scope="row">Görev tamamlanma · termini geçmiş görev<small>Açık işlerin görevleri; termini olmayan görev gecikmeye girmez</small></th><td>Bugün</td><td>Görev termini</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <section className="rapor-blok" aria-labelledby="rpr06-geciken">
      <div className="rapor-blok-bas">
        <h3 id="rpr06-geciken">Termini geçmiş işler</h3>
        <span>Bugünkü durum · en çok geciken üstte · en fazla 25 iş (Excel ile aynı)</span>
      </div>
      {m.gecikenler.length ? <>
        {gecikenDokumu(girdi, m, enUzunGecikme, true)}
        <TumunuGor girdi={girdi} anahtar="operasyon_geciken" adet={m.gecikenler.length} baslik="Termini geçmiş işler" birim="iş" tam={() => gecikenDokumu(girdi, m, enUzunGecikme, false)} />
      </> : <p className="rpt-empty-note">Termini geçmiş açık iş yok; açık işlerin hepsi termini içinde.</p>}
    </section>

    <p className="rapor-tanim">
      <Icon name="alert" size={15} />
      <span>Bu raporda <b>tutar yok</b>: operasyon ekibi sözleşme ve teklif tutarlarını görmez; rapor da tutar okumaz.</span>
    </p>
  </div>;
}

/*
  ANA GRAFİK (10.12.2026): bitiş ayından geriye altı ay; açılan iş (açılış
  ayı) ve tamamlanan iş (teslim ayı) yan yana. Atanmamış işler dahil;
  kartlarla aynı kapsam. Eskiden "Kim bekleniyor?"un yanında, sayfanın
  ortasındaydı.
*/
function AnaGrafik({ m }: { m: OperasyonModeli }) {
  const enYuksek = Math.max(1, ...m.aylik.map((a) => Math.max(a.acilan, a.tamamlanan)));
  const ilk = m.aylik[0]?.ay, son = m.aylik[m.aylik.length - 1]?.ay;
  const buAy = todayInIstanbul().slice(0, 7);
  return (
    <section className="rpk-panel" aria-labelledby="rpo-grafik">
      <header className="rpk-panel-bas">
        <div>
          <h2 id="rpo-grafik">Aylara göre açılan ve tamamlanan işler</h2>
          <p>{ilk && son ? `${ayYazisi(ilk)} – ${ayYazisi(son)}` : ""} · açılan (açılış tarihi) ve tamamlanan (teslim tarihi) · atanmamış işler dahil{son === buAy ? <> · <b className="rpf-kapsam">{ayYazisi(buAy)} devam ediyor</b></> : null}</p>
        </div>
        <div className="rpk-panel-ozet" data-tone="success">{/* 10.12.2026: "66 · 7" çıplak sayıydı; adlar sayının yanında. */}
          <b>{m.aylik.reduce((t, a) => t + a.acilan, 0)} açılan · {m.aylik.reduce((t, a) => t + a.tamamlanan, 0)} tamamlanan</b><span>{m.aylik.length} ay · açılış / teslim tarihi</span></div>
      </header>
      {m.aylik.some((a) => a.acilan || a.tamamlanan) ? <>
        <div className="rapor-aylik rpo-aylik" role="img" aria-label={`Aylık: ${m.aylik.map((a) => `${ayYazisi(a.ay)} ${a.acilan} açılan, ${a.tamamlanan} tamamlanan iş`).join("; ")}`}>
          {m.aylik.map((a) => {
            const devam = a.ay === buAy;
            return <div key={a.ay} className={`rapor-aylik-sutun${devam ? " is-current" : ""}`}>
              <span className="rpo-adet">{a.acilan} · {a.tamamlanan}</span>
              <div className="rapor-aylik-cubuk is-ikili">
                <i className="is-gelir" style={cssVar("--h", `${a.acilan ? Math.max(3, (a.acilan / enYuksek) * 100) : 0}%`)} title={`${a.acilan} açılan`} />
                <i className="is-cikis" style={cssVar("--h", `${a.tamamlanan ? Math.max(3, (a.tamamlanan / enYuksek) * 100) : 0}%`)} title={`${a.tamamlanan} tamamlanan`} />
              </div>
              <b>{a.etiket} {a.ay.slice(0, 4)}</b>
              <small>{devam ? "devam ediyor" : "açılan · biten"}</small>
            </div>;
          })}
        </div>
        <div className="rpt-legend rpo-legend"><span><i className="is-acilan" />Açılan iş (açılış ayı)</span><span><i className="is-tamam" />Tamamlanan iş (teslim ayı)</span></div>
      </> : <p className="rpt-empty-note">{ilk && son ? `${ayYazisi(ilk)} – ${ayYazisi(son)} arasında açılan ya da tamamlanan iş yok.` : "Kayıt yok."}</p>}
    </section>
  );
}

/** Dağılım listesi (durum, öncelik): ad · adet · pay ve ince çubuk; ton yalnız dikkat gerektirende. */
function DagilimBloku({
  kimlik, baslik, altyazi, satirlar, bos, tonlar,
}: {
  kimlik: string;
  baslik: string;
  altyazi: string;
  satirlar: DagilimSatiri[];
  bos: string;
  tonlar: Record<string, DagilimTonu>;
}) {
  const enYuksek = Math.max(1, ...satirlar.map((s) => s.adet));
  const toplam = satirlar.reduce((t, s) => t + s.adet, 0);
  return (
    <section className="rapor-blok" aria-labelledby={kimlik}>
      <div className="rapor-blok-bas"><h3 id={kimlik}>{baslik}</h3><span>{altyazi}</span></div>
      {satirlar.length ? <>
        <ul className="rpo-dagilim" data-dagilim={kimlik}>
          {satirlar.map((s) => <li key={s.anahtar} data-tone={tonlar[s.anahtar]}>
            <b>{s.ad}</b>
            <span>{s.adet} iş{s.pay === null ? "" : ` · ${percent(s.pay)}`}</span>
            <i style={cssVar("--w", `${(s.adet / enYuksek) * 100}%`)} />
          </li>)}
        </ul>
        <p className="rpk-panel-not">Toplam <b>{toplam}</b> iş · pay bu toplama göre</p>
      </> : <p className="rpt-empty-note">{bos}</p>}
    </section>
  );
}

function bekleyenTablosu(satirlar: OperasyonModeli["bekleyenIsler"], ozet: boolean) {
  return (
    <div className="rpk-tablo-kap">
      <table className="rpk-tablo rpo-tablo" data-tablo="bekleyen">
        <thead><tr><th scope="col">İş</th><th scope="col">Kim bekleniyor</th><th scope="col">Bekliyor<small>tarihinden beri</small></th><th scope="col">Asıl sorumlu</th><th scope="col">Termin</th></tr></thead>
        <tbody>
          {satirlar.map((x, i) => <tr key={x.id} className={ozet ? ozetDisi(i) : undefined}>
            <th scope="row"><Link href={`/panel/operations/${x.id}`} className="rapor-kayit-link"><b>{x.baslik}</b></Link><small>{x.musteri}</small></th>
            <td>{x.taraf}</td>
            <td>{x.bekliyorSince ? gunYazisi(x.bekliyorSince) : "Girilmemiş"}</td>
            <td>{x.sorumlu}</td>
            <td data-tone={x.gecikmeGun ? "danger" : undefined}>{x.termin ? `${gunYazisi(x.termin)}${x.gecikmeGun ? ` · ${x.gecikmeGun} gün geçti` : ""}` : "—"}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  );
}

function ekipTablosu(m: OperasyonModeli, ozet: boolean) {
  return (
    <div className="rpk-tablo-kap">
      <table className="rpk-tablo rpo-tablo" data-tablo="ekip">
        <thead><tr>
          <th scope="col">Asıl sorumlu</th>
          <th scope="col" className="rpk-sag">Açık iş<small>bugün</small></th>
          <th scope="col" className="rpk-sag">Termini geçmiş<small>bugün</small></th>
          <th scope="col" className="rpk-sag">Tamamlanan<small>seçili dönem</small></th>
        </tr></thead>
        <tbody>
          {m.kisiYuku.map((k, i) => <tr key={k.id ?? "atanmamis"} className={ozet ? ozetDisi(i) : undefined}>
            <th scope="row"><b>{k.ad}</b>{k.id ? null : <small>Sorumlusu girilmemiş işler</small>}</th>
            <td className="rpk-sag">{k.aktif}</td>
            <td className="rpk-sag" data-tone={k.geciken ? "danger" : undefined}>{k.geciken || "—"}</td>
            <td className="rpk-sag">{k.tamamlanan || "—"}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  );
}

function gecikenDokumu(girdi: RaporGirdisi, m: OperasyonModeli, enUzunGecikme: number, ozet: boolean) {
  return (
    <RaporDokumu
      ozet={ozet}
      tablo="rapor_operasyon_geciken"
      girdi={girdi}
      kayitlar={m.gecikenler}
      siraAnahtarlari={DOKUM_SIRA_ANAHTARLARI.rapor_operasyon_geciken}
      aciklama={<>
        “Kim bekleniyor” sütunu kararı değiştirir: bizde bekleyen iş için plan,
        müşteride bekleyen iş için hatırlatma gerekir.
      </>}
      satir={(g, gorunen) => {
        /* Rapordan işin kendisine geçiş. */
        const ac = { etiket: "İşi aç", href: `/panel/operations/${g.id}` };
        return <DokumSatiri id={g.id} gorunen={gorunen} ac={ac} baslik={g.baslik} konu={g.musteri}
          alt={[g.musteri, g.sorumlu, g.bekleyenTaraf]} durum={{ etiket: `${g.gecikmeGun} gün gecikme`, ton: "danger" }}
          isaretler={[{ metin: `Termin ${gunYazisi(g.termin)}`, ton: "sessiz" }]}
          hucreler={{
            is: <td data-label="İş"><Link className="crm-row-link" href={ac.href}><span className="crm-table-title">{g.baslik}</span></Link><span className="crm-table-sub">{g.musteri} · {g.durum} · {g.oncelik}</span></td>,
            sorumlu: <MetinHucresi etiket="Sorumlu">{g.sorumlu}</MetinHucresi>,
            bekleyen: <MetinHucresi etiket="Kim bekleniyor">{g.bekleyenTaraf}</MetinHucresi>,
            termin: <MetinHucresi etiket="Termin">{gunYazisi(g.termin)}</MetinHucresi>,
            gecikme: (
              <TutarHucresi etiket="Gecikme">
                <div className="rapor-bekleme">
                  {/* Gecikme her zaman dikkat gerektirir: kırmızı. Eskiden 14 günün altı sarıydı. */}
                  <DurumEtiketi ton="danger">{g.gecikmeGun} gün</DurumEtiketi>
                  <div className="rapor-pay-cubuk"><i style={cssVar("--w", `${Math.max(4, (g.gecikmeGun / enUzunGecikme) * 100)}%`)} /></div>
                </div>
              </TutarHucresi>
            ),
          }} />;
      }}
    />
  );
}
