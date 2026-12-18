import Link from "next/link";
import { istanbulMidnight, todayInIstanbul } from "@/lib/istanbul-date";
import { gunYazisi } from "@/lib/rapor-donemi";
import { kimliklerle, tumSatirlar } from "@/lib/rapor-okuma";
import { teklifModeli, type TeklifModeli, type TeklifSatiri, type TeklifSozlesmesi } from "@/lib/rapor-teklif";
import { cssVar, DovizBolumu, money, percent, TutarlilikUyarisi } from "./rapor-parcalari";
import { Gosterge } from "./kokpit-raporu";
import { TumunuGor } from "./dokum-ozeti";
import "./kokpit.css";
import { teklifTutarliligi } from "@/lib/rapor-tutarlilik";
import type { RaporGirdisi } from "./rapor-girdisi";
import { DokumSatiri, RaporDokumu } from "./rapor-dokumu";
import { DOKUM_SIRA_ANAHTARLARI } from "@/lib/rapor-dokum-sirasi";
import { MetinHucresi, TutarHucresi } from "../fn/liste/finans-tablosu";
import { DurumEtiketi } from "../../components/ui";
import { ImzaEksikSatiri } from "./imza-eksik";
import { imzaTarihiEksik } from "@/lib/imza-olcutu";
import { birimde, dovizBirimleri, dovizKirilimi, dovizYaz, type DovizSatiri, type DovizliModel } from "@/lib/rapor-para-birimi";

/*
  TEKLİF VE SÖZLEŞME (RPR-07) — sorgular.

  Karar `lib/rapor-teklif.ts`'te ve testli.

  ZİNCİRİN TAMAMI OKUNUYOR, PENCERENİN İÇİ DEĞİL. Teklif süreci
  revizyonlardan oluşuyor ve dönemde gönderilen bir revizyonun
  önceki halkaları pencereden ESKİ olabilir. Yalnızca pencereyi
  okumak süreci yarım görmek demekti: revizyon sayısı eksik çıkar,
  "yanıtı alan revizyon" bulunamaz ve kabul edilmiş bir süreç
  "yanıt bekliyor" görünebilirdi. O yüzden iki adım: pencere →
  kökler → zincirin kalanı.
*/

type TeklifHam = TeklifSatiri & { currency: string | null };
type SozlesmeHam = TeklifSozlesmesi & { currency: string | null };

const TEKLIF_ALANLARI =
  "id,proposal_no,title,root_proposal_id,revision_no,amount,currency,status,archive_reason,sent_at,responded_at,customer_responded_at,opportunity_id,created_at";
const SOZLESME_ALANLARI =
  "id,contract_no,title,amount,currency,status,sent_at,signed_at,created_at,first_viewed_at,view_count,opportunity_id";

export async function teklifVerisi({ supabase, organizationId, donem }: RaporGirdisi): Promise<DovizliModel<TeklifModeli>> {
  const bugun = todayInIstanbul();
  const donemBasi = istanbulMidnight(donem.startKey).toISOString();

  const [pencereTeklifleri, donemSozlesmeleri, acikSozlesmeler] = await Promise.all([
    tumSatirlar<TeklifHam>("teklifler", (bas, son) =>
      supabase.from("crm_proposals")
        .select(TEKLIF_ALANLARI)
        .eq("organization_id", organizationId)
        /* Gönderim, oluşturulma ya da yanıt pencerede. Yanıt (10.12.2026):
           önceki dönemde gönderilip bu dönemde kabul edilen süreç ayrıca
           sayılıyor; eskiden pencereye hiç girmiyordu. */
        .or(`sent_at.gte.${donemBasi},created_at.gte.${donemBasi},responded_at.gte.${donemBasi},customer_responded_at.gte.${donemBasi}`)
        .order("id")
        .range(bas, son)),
    tumSatirlar<SozlesmeHam>("sözleşmeler", (bas, son) =>
      supabase.from("crm_contracts")
        .select(SOZLESME_ALANLARI)
        .eq("organization_id", organizationId)
        /* İmza da pencerede sayılır (10.12.2026): eskiden yalnız gönderim ya
           da oluşturma bakılıyordu; önceki ay gönderilip bu ay imzalanan
           sözleşme "Dönemde imzalanan"a giremiyordu. RPR-01 de imzayla okur. */
        .or(`sent_at.gte.${donemBasi},created_at.gte.${donemBasi},signed_at.gte.${donemBasi}`)
        .order("id")
        .range(bas, son)),
    /*
      AÇIK SÖZLEŞMELER DÖNEMSİZ ve ayrı bir sorgu: "imza bekleyen" ile
      "devam eden" ŞU ANKİ durum. İki ay önce gönderilip hâlâ
      imzalanmamış bir sözleşme bu ayın raporunda da görünmeli.
      Durumu `or` içine gömmek yerine ikinci bir okuma: zincirin
      içindeki `in` yazımı kolay bozuluyor ve bozulduğunda hata
      vermiyor, sessizce satır eksiltiyor.
    */
    tumSatirlar<SozlesmeHam>("açık sözleşmeler", (bas, son) =>
      supabase.from("crm_contracts")
        .select(SOZLESME_ALANLARI)
        .eq("organization_id", organizationId)
        .in("status", ["sent", "signed"])
        .order("id")
        .range(bas, son)),
  ]);

  /*
    ZİNCİRİN KALANI: pencerede görülen tekliflerin kökleri üzerinden.
    Hem `root_proposal_id` eşleşenler (sonraki revizyonlar) hem de
    kökün KENDİSİ (ilk revizyonun `root_proposal_id`'si boş).
  */
  const kokler = [...new Set(pencereTeklifleri.map((t) => t.root_proposal_id ?? t.id))];
  const [zincirRevizyonlari, kokSatirlari] = await Promise.all([
    kimliklerle<TeklifHam>("teklif revizyonları", kokler, (parca) =>
      supabase.from("crm_proposals").select(TEKLIF_ALANLARI)
        .eq("organization_id", organizationId).in("root_proposal_id", parca)),
    kimliklerle<TeklifHam>("kök teklifler", kokler, (parca) =>
      supabase.from("crm_proposals").select(TEKLIF_ALANLARI)
        .eq("organization_id", organizationId).in("id", parca)),
  ]);

  // Aynı satır üç okumadan da gelebilir; kimlikle tekilleştiriliyor.
  const teklifler = [...new Map(
    [...pencereTeklifleri, ...zincirRevizyonlari, ...kokSatirlari].map((t) => [t.id, t]),
  ).values()];
  const sozlesmeler = [...new Map(
    [...donemSozlesmeleri, ...acikSozlesmeler].map((c) => [c.id, c]),
  ).values()];

  const musteriSatirlari = await kimliklerle<{ id: string; customer_name: string }>(
    "müşteriler",
    sozlesmeler.map((c) => c.opportunity_id).filter((id): id is string => Boolean(id)),
    (parca) => supabase.from("crm_opportunities")
      .select("id,customer_name").eq("organization_id", organizationId).in("id", parca),
  );
  const musteriAdi = new Map(musteriSatirlari.map((o) => [o.id, o.customer_name]));

  /* Para birimi (09.12.2026, lib/rapor-para-birimi): model TRY kayıtlarıyla, döviz ayrı. */
  const kur = (birim: string) => teklifModeli({
    donem, bugun, musteriAdi,
    teklifler: birimde(teklifler, (t) => t.currency, birim),
    sozlesmeler: birimde(sozlesmeler, (c) => c.currency, birim),
  });
  const doviz = dovizKirilimi(
    dovizBirimleri(teklifler.map((t) => ({ pb: t.currency })), sozlesmeler.map((c) => ({ pb: c.currency }))),
    kur,
    (m) => [
      { olcut: "Teklif süreçleri", adet: m.surecAdet, tutar: m.surecTutar },
      { olcut: "Kabul edilen teklif", adet: m.kabul, tutar: m.kabulTutar },
      { olcut: "İmzalanan sözleşme", adet: m.imzalananSozlesme, tutar: m.imzalananTutar },
      { olcut: "İmza bekleyen sözleşme", adet: m.bekleyenAdet, tutar: m.bekleyenTutar },
      { olcut: "İmzalı, tamamlanmamış sözleşme", adet: m.aktifAdet, tutar: m.aktifTutar },
    ],
  );
  /* İmza tarihi eksik olanlar tüm para birimlerinden, toplamların dışında (lib/imza-olcutu). */
  return { ...kur("TRY"), doviz, imzaEksik: imzaTarihiEksik(sozlesmeler, donem) };
}

/*
  TONLAR (10.12.2026): renk yalnız sonucu söyleyen durumda — kabul yeşil,
  ret kırmızı, süresi geçen sarı. Bekleyen, revize ve arşiv nötr.
*/
type DurumTonu = "success" | "warning" | "danger" | undefined;
const DURUM_TONU: Record<string, DurumTonu> = { accepted: "success", rejected: "danger", expired: "warning" };

/* Ondalık gün Türkçe virgülle (10.12.2026): eskiden "3.5 gün" yazıyordu. */
const gunSayisi = (gun: number) => `${gun.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} gün`;

/** Bir ölçütün döviz karşılıkları kartın altında: "2.500,00 USD (1)". */
function dovizNotu(satirlar: readonly DovizSatiri[], olcut: string) {
  const l = satirlar.filter((s) => s.olcut === olcut);
  return l.length ? l.map((s) => `${dovizYaz(s.tutar, s.paraBirimi)}${s.adet === null ? "" : ` (${s.adet})`}`).join(" · ") : null;
}

export async function TeklifRaporu(girdi: RaporGirdisi) {
  const { supabase, organizationId, donem } = girdi;
  const m = await teklifVerisi({ supabase, organizationId, donem });
  /* Raporun kendi toplamları birbirini tutuyor mu (lib/rapor-tutarlilik).
     Normal şartlarda boş; dolduğu gün ekran bunu söylüyor. */
  const bulgular = teklifTutarliligi(m);
  const yanitlanan = m.kabul + m.red;

  /*
    YENİDEN DÜZEN (10.12.2026, önceki raporların kompakt düzeni RPR-07'ye).
    Eskiden beş kutu (her birinde rozet ve mini grafik), uzun tanım bandı,
    durumlar | sözleşme akışı, tam boy imza bekleyen listesi. Şimdi dört
    sade kart (gönderilen teklif süreci · teklif kabul oranı · ortalama
    teklif yanıt süresi · güncel imza bekleyen sözleşme) → teklif
    durumları | sözleşme akışı → imza bekleyenler (ilk 5 + Tümünü gör) |
    ölçütlerin esas tarihleri → döviz.
  */
  return <div className="rpk">
    <TutarlilikUyarisi bulgular={bulgular} />
    <section className="rpk-gostergeler" aria-label="Ana göstergeler">
      <Gosterge ad="Gönderilen teklif süreci" ikon="inbox" ton="brand" deger={String(m.surecAdet)}
        ek={<>
          <p className="rpk-marj"><b>{money(m.surecTutar)}</b> · son gönderilen revizyonun tutarı</p>
          <p className="rpk-marj">{m.surecAdet ? <>{m.gonderilenRevizyon} gönderilen revizyon → <b>{m.surecAdet}</b> süreç</> : "Dönemde müşteriye gönderilen teklif yok"}</p>
        </>}
        alt="Seçili dönem · gönderim tarihi" doviz={dovizNotu(m.doviz, "Teklif süreçleri")} />
      <Gosterge ad="Teklif kabul oranı" ikon="seal" ton="success" deger={m.donusum === null ? "—" : percent(m.donusum)}
        ek={<>
          <p className="rpk-marj">{m.surecAdet ? <><b>{m.kabul}</b> kabul ÷ <b>{m.surecAdet}</b> gönderilen süreç</> : <b>Gönderilen teklif yok</b>}</p>
          {m.gonderimsizKabul ? <p className="rpk-marj">{m.gonderimsizKabul} kabul gönderim tarihsiz · orana girmedi</p> : null}
        </>}
        alt="Seçili dönem · gönderim dönemine göre" doviz={dovizNotu(m.doviz, "Kabul edilen teklif")} />
      <Gosterge ad="Ortalama teklif yanıt süresi" ikon="chat" ton="info" deger={m.ortYanitGun === null ? "—" : gunSayisi(m.ortYanitGun)}
        ek={<>
          <p className="rpk-marj">{m.yanitOlculen
            ? <><b>{m.yanitOlculen}</b> yanıttan · gönderim → kabul/ret{m.yanitTarihsiz ? ` · ${m.yanitTarihsiz} yanıt tarihsiz` : ""}</>
            : yanitlanan ? <>Ölçülemiyor · <b>{yanitlanan}</b> kabul/ret var, hiçbirinde yanıt tarihi yok</>
            : <b>Yanıtlanan teklif yok</b>}</p>
          <p className="rpk-marj">Kabul {m.kabul} · ret {m.red} · süresi doldu {m.sureGecti} · bekliyor {m.yanitBekleyen}</p>
        </>}
        alt="Seçili dönem · yalnız kabul ve ret" doviz={null} />
      <Gosterge ad="Güncel imza bekleyen sözleşme" ikon="doc" ton={m.bekleyenAdet ? "warning" : "success"} deger={String(m.bekleyenAdet)}
        ek={<p className="rpk-marj">{m.bekleyenAdet ? <><b>{money(m.bekleyenTutar)}</b>{m.bekleyenGonderimsiz ? ` · ${m.bekleyenGonderimsiz} gönderim tarihsiz` : ""}</> : "İmza bekleyen sözleşme yok"}</p>}
        alt="Bugünkü durum · dönemden bağımsız" doviz={dovizNotu(m.doviz, "İmza bekleyen sözleşme")} />
    </section>
    <ImzaEksikSatiri eksik={m.imzaEksik} />

    <div className="rapor-ikili">
      <section className="rapor-blok" aria-labelledby="rpr07-durum">
        <div className="rapor-blok-bas"><h3 id="rpr07-durum">Teklif durumları</h3><span>Dönemde gönderilen süreçler · pay süreç adedine göre</span></div>
        {m.dagilim.length ? <>
          <div className="rpk-tablo-kap">
            <table className="rpk-tablo rpq-durum" data-tablo="durum">
              <thead><tr>
                <th scope="col">Durum</th>
                <th scope="col" className="rpk-sag">Süreç</th>
                <th scope="col" className="rpk-sag">Tutar</th>
                <th scope="col">Pay<small>süreç adedine göre</small></th>
              </tr></thead>
              <tbody>
                {m.dagilim.map((d) => <tr key={d.durum} data-tone={DURUM_TONU[d.durum]}>
                  <th scope="row">{d.ad}</th>
                  <td className="rpk-sag">{d.adet}</td>
                  <td className="rpk-sag">{money(d.tutar)}</td>
                  <td className="rapor-pay">
                    <div className="rapor-pay-cubuk"><i style={cssVar("--w", `${Math.max(2, d.pay ?? 0)}%`)} /></div>
                    <span>{d.pay === null ? "—" : percent(d.pay)}</span>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <p className="rpk-panel-not">Toplam <b>{m.surecAdet}</b> süreç · {money(m.surecTutar)}{m.revizeSurec ? ` · ${m.revizeSurec} süreç revize edildi (süreç başına ${m.ortRevizyon} revizyon)` : ""}</p>
        </> : <p className="rpt-empty-note">Gönderilen teklif yok: bu dönemde müşteriye gönderilmiş teklif süreci bulunmuyor.</p>}
      </section>

      <section className="rapor-blok" aria-labelledby="rpr07-akis">
        <div className="rapor-blok-bas"><h3 id="rpr07-akis">Sözleşme akışı</h3><span>Seçili dönem ↔ bugünkü durum · TRY</span></div>
        <div className="rpk-tablo-kap">
          <table className="rpk-tablo rpq-akis" data-tablo="akis">
            <thead><tr><th scope="col">Satır</th><th scope="col">Kapsam</th><th scope="col" className="rpk-sag">Adet</th><th scope="col" className="rpk-sag">Tutar</th></tr></thead>
            <tbody>
              <tr data-satir="gonderilen"><th scope="row">Dönemde gönderilen<small>Gönderim tarihine göre</small></th><td>Seçili dönem</td><td className="rpk-sag">{m.gonderilenSozlesme}</td><td className="rpk-sag">{money(m.gonderilenSozlesmeTutar)}</td></tr>
              <tr data-satir="imzalanan"><th scope="row">Dönemde imzalanan<small>İmza tarihine göre{m.imzaEksik?.adet ? ` · imza tarihi eksik ${m.imzaEksik.adet} sözleşme dahil değil` : ""}</small></th><td>Seçili dönem</td><td className="rpk-sag">{m.imzalananSozlesme}</td><td className="rpk-sag">{money(m.imzalananTutar)}</td></tr>
              <tr data-satir="sure"><th scope="row">İmza süresi<small>{m.imzaOlculen ? `Gönderim → imza · ${m.imzaOlculen} sözleşmeden` : "Gönderim ve imza tarihi birlikte olan sözleşme yok"}</small></th><td>Seçili dönem</td><td className="rpk-sag" colSpan={2}>{m.ortImzaGun === null ? "Ölçülemedi" : `Ortalama ${gunSayisi(m.ortImzaGun)}`}</td></tr>
              <tr data-satir="bekleyen" data-tone={m.bekleyenAdet ? "warning" : undefined}><th scope="row">Güncel imza bekleyen<small>Gönderildi, imzalanmadı</small></th><td>Bugün</td><td className="rpk-sag">{m.bekleyenAdet}</td><td className="rpk-sag">{money(m.bekleyenTutar)}</td></tr>
              <tr data-satir="aktif"><th scope="row">İmzalı, işi tamamlanmamış<small>Sözleşme durumu “İmzalandı”</small></th><td>Bugün</td><td className="rpk-sag">{m.aktifAdet}</td><td className="rpk-sag">{money(m.aktifTutar)}</td></tr>
            </tbody>
          </table>
        </div>
        <p className="rpk-panel-not">“Dönemde imzalanan” Satış Analitiği’ndeki imzalanan sözleşmeyle aynı küme. Döviz sözleşmeler TRY’ye katılmaz, aşağıda ayrı.</p>
      </section>
    </div>

    <div className="rapor-ikili">
      <section className="rapor-blok" aria-labelledby="rpr07-bekleyen">
        <div className="rapor-blok-bas">
          <h3 id="rpr07-bekleyen">İmza bekleyen sözleşmeler</h3>
          <span>Bugünkü durum · en uzun bekleyen üstte · en fazla 20 (Excel ile aynı)</span>
        </div>
        {m.bekleyenler.length ? <>
          {bekleyenDokumu(girdi, m, true)}
          <TumunuGor girdi={girdi} anahtar="teklif_bekleyen" adet={m.bekleyenler.length} baslik="İmza bekleyen sözleşmeler" birim="sözleşme" tam={() => bekleyenDokumu(girdi, m, false)} />
        </> : <p className="rpt-empty-note">İmza bekleyen sözleşme yok; gönderilmiş her sözleşme yanıtlanmış durumda.</p>}
      </section>

      <section className="rapor-blok" aria-labelledby="rpr07-tarih">
        {/* ESAS TARİHLER (10.12.2026): her ölçütün kapsamı ve tarihi; eksik tarihte kullanılan kural (lib/rapor-teklif). */}
        <div className="rapor-blok-bas"><h3 id="rpr07-tarih">Ölçütler ve esas tarihleri</h3><span>Seçili döneme göre değişen ↔ bugünkü durum</span></div>
        <div className="rpk-tablo-kap">
          <table className="rpk-tablo rpo-tarih" data-olcut="tarih">
            <thead><tr><th scope="col">Ölçüt</th><th scope="col">Kapsam</th><th scope="col">Esas tarih</th></tr></thead>
            <tbody>
              <tr><th scope="row">Teklif süreci<small>Revizyonlar tek süreç; tutar dönemde en son gönderilen revizyondan · Satış Analitiği ile aynı kural</small></th><td>Seçili dönem</td><td>Gönderim tarihi</td></tr>
              <tr data-olcut-satir="donemler-arasi"><th scope="row">Teklif kabulü<small>Önceki dönemde gönderilip bu dönemde kabul edilen gönderildiği dönemde sayılır ({m.oncekiGonderimKabul ? `bu dönemde ${m.oncekiGonderimKabul}` : "bu dönemde yok"}){m.gonderimsizKabul ? ` · gönderim tarihi olmayan ${m.gonderimsizKabul} kabul orana girmez` : ""}</small></th><td>Seçili dönem</td><td>Gönderim tarihi</td></tr>
              <tr><th scope="row">Teklif yanıt süresi<small>Yalnız kabul ve ret; süresi dolan ve elle arşivlenen yanıt değil{m.yanitTarihsiz ? ` · ${m.yanitTarihsiz} yanıtın tarihi yok, ortalamaya girmedi` : ""}</small></th><td>Seçili dönem</td><td>Gönderim → yanıt</td></tr>
              <tr><th scope="row">Sözleşme imzası<small>İmza tarihi boşsa hiçbir döneme yazılmaz, “İmza tarihi eksik” olarak ayrı gösterilir{m.imzaEksik?.adet ? ` (${m.imzaEksik.adet} sözleşme)` : " (dönemde yok)"}</small></th><td>Seçili dönem</td><td>İmza tarihi</td></tr>
              <tr><th scope="row">İmza bekleyen · imzalı tamamlanmamış<small>Gönderim tarihi boşsa bekleme süresi “Gönderim tarihi yok”{m.bekleyenGonderimsiz ? ` (${m.bekleyenGonderimsiz} sözleşme)` : ""}</small></th><td>Bugün</td><td>—</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    {/* Döviz dökümü en sonda (09.12.2026): yerleşim göstergeler → tablolar → döviz. */}
    <DovizBolumu satirlar={m.doviz} kimlik="rpr07" />
  </div>;
}

function bekleyenDokumu(girdi: RaporGirdisi, m: TeklifModeli, ozet: boolean) {
  const enUzunBekleme = Math.max(1, ...m.bekleyenler.map((b) => b.beklemeGun ?? 0));
  return (
    <RaporDokumu
      ozet={ozet}
      tablo="rapor_teklif_bekleyen"
      girdi={girdi}
      kayitlar={m.bekleyenler}
      siraAnahtarlari={DOKUM_SIRA_ANAHTARLARI.rapor_teklif_bekleyen}
      aciklama={<>
        “Müşteri açtı mı” sözleşme bağlantısının açılıp açılmadığını gösterir ve kararı değiştirir:
        açılmamış bir sözleşme için hatırlatma, açılıp imzalanmamış için telefon gerekir.
      </>}
      satir={(b, gorunen) => {
        const ac = { etiket: "Sözleşmeyi aç", href: `/panel/crm/contracts/${b.id}` };
        const gorulme = b.goruldu ? `Müşteri açtı · ${b.goruntuleme} görüntüleme` : "Müşteri henüz açmadı";
        const uzun = (b.beklemeGun ?? 0) > 14;
        return <DokumSatiri id={b.id} gorunen={gorunen} ac={ac} baslik={b.no} konu={gorulme}
          alt={[b.musteri, gorulme]} durum={uzun ? { etiket: `${b.beklemeGun} gün`, ton: "danger" } : null}
          isaretler={[{ metin: money(b.tutar), ton: "guclu" }, b.beklemeGun === null ? { metin: "Gönderim tarihi yok", ton: "sessiz" } : !uzun ? { metin: `${b.beklemeGun} gün bekliyor`, ton: "sessiz" } : null]}
          hucreler={{
            sozlesme: <td data-label="Sözleşme"><Link className="crm-row-link" href={ac.href}><span className="crm-table-title">{b.no}</span></Link><span className="crm-table-sub">{gorulme}</span></td>,
            musteri: <MetinHucresi etiket="Müşteri">{b.musteri}</MetinHucresi>,
            gonderim: <MetinHucresi etiket="Gönderim">{b.gonderimGun ? gunYazisi(b.gonderimGun) : "Gönderim tarihi yok"}</MetinHucresi>,
            bekleme: (
              <TutarHucresi etiket="Bekleme">
                <div className="rapor-bekleme">
                  {b.beklemeGun === null ? <span>Gönderim tarihi yok</span> : uzun ? <DurumEtiketi ton="danger">{b.beklemeGun} gün</DurumEtiketi> : <span>{b.beklemeGun} gün</span>}
                  {b.beklemeGun === null ? null : <div className="rapor-pay-cubuk"><i style={cssVar("--w", `${Math.max(4, (b.beklemeGun / enUzunBekleme) * 100)}%`)} /></div>}
                </div>
              </TutarHucresi>
            ),
            tutar: <TutarHucresi etiket="Tutar" guclu>{money(b.tutar)}</TutarHucresi>,
          }} />;
      }}
    />
  );
}
