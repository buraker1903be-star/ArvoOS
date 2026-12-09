import Link from "next/link";
import { istanbulMidnight, todayInIstanbul } from "@/lib/istanbul-date";
import { gunYazisi } from "@/lib/rapor-donemi";
import { kimliklerle, tumSatirlar } from "@/lib/rapor-okuma";
import { teklifModeli, type TeklifModeli, type TeklifSatiri, type TeklifSozlesmesi } from "@/lib/rapor-teklif";
import { cssVar, DovizBolumu, Icon, money, percent, TutarlilikUyarisi, WidgetCard, type Tone, type Widget } from "./rapor-parcalari";
import { teklifTutarliligi } from "@/lib/rapor-tutarlilik";
import type { RaporGirdisi } from "./rapor-girdisi";
import { DokumSatiri, RaporDokumu } from "./rapor-dokumu";
import { DOKUM_SIRA_ANAHTARLARI } from "@/lib/rapor-dokum-sirasi";
import { MetinHucresi, TutarHucresi } from "../fn/liste/finans-tablosu";
import { DurumEtiketi } from "../../components/ui";
import { birimde, dovizBirimleri, dovizKirilimi, type DovizliModel } from "@/lib/rapor-para-birimi";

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
  "id,proposal_no,title,root_proposal_id,revision_no,amount,currency,status,archive_reason,sent_at,responded_at,customer_responded_at,opportunity_id";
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
        /* Gönderim ya da oluşturulma pencerede; ikisi de eski olan bir
           teklif dönem akışına giremez. */
        .or(`sent_at.gte.${donemBasi},created_at.gte.${donemBasi}`)
        .order("id")
        .range(bas, son)),
    tumSatirlar<SozlesmeHam>("sözleşmeler", (bas, son) =>
      supabase.from("crm_contracts")
        .select(SOZLESME_ALANLARI)
        .eq("organization_id", organizationId)
        .or(`sent_at.gte.${donemBasi},created_at.gte.${donemBasi}`)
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
      { olcut: "İmza bekleyen sözleşme", adet: m.bekleyenler.length, tutar: m.bekleyenTutar },
      { olcut: "Aktif sözleşme", adet: m.aktifAdet, tutar: m.aktifTutar },
    ],
  );
  return { ...kur("TRY"), doviz };
}

/** Durum rengi: kabul yeşil, ret/süre kırmızı, bekleyen altın. */
const DURUM_TONU: Record<string, Tone> = {
  accepted: "success", rejected: "danger", expired: "warning",
  sent: "gold", draft: "info", archived: "info",
};

export async function TeklifRaporu(girdi: RaporGirdisi) {
  const { supabase, organizationId, donem } = girdi;
  const m = await teklifVerisi({ supabase, organizationId, donem });
  /* Raporun kendi toplamları birbirini tutuyor mu (lib/rapor-tutarlilik).
     Normal şartlarda boş; dolduğu gün ekran bunu söylüyor. */
  const bulgular = teklifTutarliligi(m);
  const enUzunBekleme = Math.max(1, ...m.bekleyenler.map((b) => b.beklemeGun ?? 0));

  const kutular: Widget[] = [
    {
      label: "Gönderilen teklif", value: String(m.surecAdet),
      note: `${money(m.surecTutar)} · revizyonlar tek süreç`,
      icon: "inbox", tone: "brand",
      grafik: { tur: "cubuk", bicim: "sayi", seri: m.dagilim.map((d) => ({ ad: d.ad, deger: d.adet, etiket: String(d.adet) })) },
    },
    {
      label: "Kabul edilen", value: String(m.kabul), note: `${money(m.kabulTutar)} kabul tutarı`,
      icon: "seal", tone: "success",
      grafik: { tur: "halka", oran: m.donusum, altyazi: "kabul oranı" },
    },
    {
      label: "Teklif → kabul", value: m.donusum === null ? "—" : percent(m.donusum),
      note: m.donusum === null ? "Dönemde teklif gönderilmedi" : `${m.red} ret · ${m.sureGecti} süresi geçti · ${m.yanitBekleyen} bekliyor`,
      icon: "spark", tone: "gold", toned: true,
      grafik: { tur: "gosterge", oran: m.donusum ?? 0 },
    },
    {
      label: "Ortalama yanıt", value: m.ortYanitGun === null ? "—" : `${m.ortYanitGun} gün`,
      note: m.ortYanitGun === null ? "Yanıtlanan teklif yok" : `${m.musteriKarari} kararı müşteri verdi`,
      icon: "chat", tone: "info",
      /* Süresi geçen süreçler önceden hiçbir dilime girmiyordu:
         yığın "yanıtlanan + bekleyen" diyordu ama toplamı süreç
         sayısını tutmuyordu. */
      grafik: { tur: "yigin", bicim: "sayi", parcalar: [
        { ad: "Yanıtlanan", deger: m.kabul + m.red, ton: "success" },
        { ad: "Bekleyen", deger: m.yanitBekleyen, ton: "warning" },
        { ad: "Süresi geçti", deger: m.sureGecti, ton: "danger" },
      ] },
    },
    {
      label: "İmza bekleyen", kapsam: "simdi", value: money(m.bekleyenTutar),
      note: m.bekleyenler.length ? `${m.bekleyenler.length} sözleşme · şu anki durum` : "Bekleyen imza yok",
      icon: "doc", tone: m.bekleyenTutar ? "warning" : "success", toned: true,
      grafik: { tur: "cubuk", bicim: "para", seri: m.bekleyenler.slice(0, 6).map((b) => ({ ad: b.no, deger: b.tutar, etiket: money(b.tutar) })) },
    },
  ];

  return <>
    <TutarlilikUyarisi bulgular={bulgular} />

    <div className="rpt-widgets">{kutular.map((k) => <WidgetCard key={k.label} widget={k} />)}</div>

    <p className="rapor-tanim">
      <Icon name="alert" size={15} />
      <span>
        Teklif <b>süreç</b> olarak sayılır: aynı işin revizyonları tek teklif.
        Durum <b>arşivlenme sebebinden</b> okunur — kabul edilen teklif de arşive
        alınır ve durumu “Arşivlendi” görünür. <b>İmza bekleyen</b> satırı dönemden bağımsızdır:
        iki ay önce gönderilmiş bir sözleşme de buraya girer.
      </span>
    </p>

    <div className="rapor-ikili">
      <section className="rapor-blok">
        <div className="rapor-blok-bas"><h3>Teklif durumları</h3><span>Dönemde gönderilen süreçlerin sonu</span></div>
        {m.dagilim.length ? (
          <div className="rpt-table-wrap">
            <table className="rpt-table">
              <thead><tr><th>Durum</th><th className="rpt-money">Süreç</th><th className="rpt-money">Tutar</th><th>Pay</th></tr></thead>
              <tbody>
                {m.dagilim.map((d) => <tr key={d.durum} data-tone={DURUM_TONU[d.durum]}>
                  <th scope="row"><b>{d.ad}</b></th>
                  <td className="rpt-money">{d.adet}</td>
                  <td className="rpt-money">{money(d.tutar)}</td>
                  <td className="rapor-pay">
                    <div className="rapor-pay-cubuk"><i style={cssVar("--w", `${Math.max(2, d.pay ?? 0)}%`)} /></div>
                    <span>{d.pay === null ? "—" : percent(d.pay)}</span>
                  </td>
                </tr>)}
              </tbody>
            </table>
          </div>
        ) : <p className="rpt-empty-note">Bu dönemde müşteriye gönderilmiş teklif yok.</p>}
      </section>

      <section className="rapor-blok">
        <div className="rapor-blok-bas"><h3>Sözleşme akışı</h3><span>Dönem hareketi ve şu anki durum</span></div>
        <ul className="rpt-insights">
          <li data-tone="brand">
            <span className="rpt-insight-icon"><Icon name="doc" size={17} /></span>
            <div><b>Dönemde</b><p>{`${m.gonderilenSozlesme} sözleşme gönderildi, ${m.imzalananSozlesme} tanesi imzalandı (${money(m.imzalananTutar)}).`}</p></div>
          </li>
          <li data-tone={m.ortImzaGun === null ? "info" : "gold"}>
            <span className="rpt-insight-icon"><Icon name="chart" size={17} /></span>
            <div><b>İmza süresi</b><p>{m.ortImzaGun === null
              ? "Gönderim ve imza tarihi birlikte bulunan sözleşme yok; süre ölçülemiyor."
              : `Gönderimden imzaya ortalama ${m.ortImzaGun} gün.`}</p></div>
          </li>
          <li data-tone={m.bekleyenTutar ? "warning" : "success"}>
            <span className="rpt-insight-icon"><Icon name="alert" size={17} /></span>
            <div><b>İmza bekleyen</b><p>{m.bekleyenler.length
              ? `${m.bekleyenler.length} sözleşmede ${money(m.bekleyenTutar)} imza bekliyor; en uzun bekleyen ${m.bekleyenler[0].beklemeGun} gün.`
              : "İmza bekleyen sözleşme yok."}</p></div>
          </li>
          <li data-tone="success">
            <span className="rpt-insight-icon"><Icon name="briefcase" size={17} /></span>
            <div><b>Devam eden iş</b><p>{m.aktifAdet
              ? `${m.aktifAdet} imzalı sözleşme (${money(m.aktifTutar)}) henüz tamamlanmadı.`
              : "Tamamlanmayı bekleyen imzalı sözleşme yok."}</p></div>
          </li>
          {m.revizeSurec ? (
            <li data-tone="info">
              <span className="rpt-insight-icon"><Icon name="flow" size={17} /></span>
              <div><b>Revizyon</b><p>{`${m.revizeSurec} süreç revize edildi; süreç başına ortalama ${m.ortRevizyon} teklif satırı.`}</p></div>
            </li>
          ) : null}
        </ul>
      </section>
    </div>

    <section className="rapor-blok">
      <div className="rapor-blok-bas">
        <h3>İmza bekleyen sözleşmeler</h3>
        <span>Şu anki durum · en uzun bekleyen üstte</span>
      </div>
      {m.bekleyenler.length ? (
        <RaporDokumu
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
              isaretler={[{ metin: money(b.tutar), ton: "guclu" }, b.beklemeGun !== null && !uzun ? { metin: `${b.beklemeGun} gün bekliyor`, ton: "sessiz" } : null]}
              hucreler={{
                sozlesme: <td data-label="Sözleşme"><Link className="crm-row-link" href={ac.href}><span className="crm-table-title">{b.no}</span></Link><span className="crm-table-sub">{gorulme}</span></td>,
                musteri: <MetinHucresi etiket="Müşteri">{b.musteri}</MetinHucresi>,
                gonderim: <MetinHucresi etiket="Gönderim">{b.gonderimGun ? gunYazisi(b.gonderimGun) : null}</MetinHucresi>,
                bekleme: (
                  <TutarHucresi etiket="Bekleme">
                    <div className="rapor-bekleme">
                      {b.beklemeGun === null ? <span>—</span> : uzun ? <DurumEtiketi ton="danger">{b.beklemeGun} gün</DurumEtiketi> : <span>{b.beklemeGun} gün</span>}
                      <div className="rapor-pay-cubuk"><i style={cssVar("--w", `${Math.max(4, ((b.beklemeGun ?? 0) / enUzunBekleme) * 100)}%`)} /></div>
                    </div>
                  </TutarHucresi>
                ),
                tutar: <TutarHucresi etiket="Tutar" guclu>{money(b.tutar)}</TutarHucresi>,
              }} />;
          }}
        />
      ) : <div className="rpt-empty" data-tone="success">
        <span className="rpt-insight-icon"><Icon name="heart" size={20} /></span>
        <b>İmza bekleyen sözleşme yok</b>
        <p>Gönderilmiş her sözleşme yanıtlanmış durumda.</p>
      </div>}
    </section>

    {/* Döviz dökümü en sonda (09.12.2026): yerleşim göstergeler → grafik ve tablolar → döviz. Eskiden göstergelerin üstündeydi. */}
    <DovizBolumu satirlar={m.doviz} kimlik="rpr07" />
  </>;
}
