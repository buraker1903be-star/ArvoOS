import { istanbulMidnight, monthStartKey, todayInIstanbul } from "@/lib/istanbul-date";
import { kimliklerle, tumSatirlar } from "@/lib/rapor-okuma";
import { finansModeli, type FinansHareketi, type FinansModeli, type KasaHareketi, type Kirilim, type MaliyetKalemi, type SatisFaturasi, type TedarikciOdemesi } from "@/lib/rapor-finans";
import { raporAdresi } from "@/lib/rapor-tanimlari";
import { AY_ADLARI } from "@/lib/finans/donem-karsilastirma";
import Link from "next/link";
import { cssVar, Icon, money, percent, TutarlilikUyarisi } from "./rapor-parcalari";
import { Gosterge } from "./kokpit-raporu";
import { TumunuGor, ozetDisi } from "./dokum-ozeti";
import { ayYazisi, gunYazisi } from "@/lib/rapor-donemi";
import "./kokpit.css";
import { finansTutarliligi } from "@/lib/rapor-tutarlilik";
import type { RaporGirdisi } from "./rapor-girdisi";
import { GiderKarsilikBolumu } from "./gider-karsilik-bolumu";
import { birimde, dovizBirimleri, dovizKirilimi, dovizYaz, ESAS_PARA_BIRIMI, type DovizliModel, type DovizSatiri } from "@/lib/rapor-para-birimi";

/*
  FİNANSAL PERFORMANS (RPR-04) — sorgular.

  Karar `lib/rapor-finans.ts`'te ve testli.

  `billing_*` TABLOLARI BURADA YOK ve olmayacak: onlar Arvo'nun kendi
  tahsilatı, kiracının geliri değil. `billing_subscriptions` her kurum
  ödemesinin aktivasyon ikizi ve toplanınca her ödemeyi iki kez
  sayıyor (AGENTS.md "Rakam denetimi").
*/
/*
  DÖVİZ ÖLÇÜT ADLARI (10.12.2026): Excel "Döviz" sekmesi, kartların döviz notu ve
  ekrandaki döviz tablosu AYNI adları kullanır; adlar kartlarla aynı. Eskiden
  "Gelir (ciro)", "İş maliyeti (ödenen)" yazıyordu, kartlarda "Gelir", "İş maliyeti".
*/
export const DOVIZ_OLCUT = {
  gelir: "Dönem geliri", gider: "Genel gider", isMaliyeti: "Ödenmiş iş maliyeti", net: "Dönem net sonucu",
  geciken: "Güncel vadesi geçmiş gider", fatura: "Satış faturası", tahsilat: "Net tahsilat",
  gerceklesen: "Gerçekleşen iş maliyeti", odeme: "Tedarikçiye ödeme",
} as const;

export async function finansVerisi({ supabase, organizationId, donem, gorunum }: RaporGirdisi): Promise<DovizliModel<FinansModeli>> {
  const bugun = todayInIstanbul();
  /*
    PENCERE: dönem ya da altı aylık seri, hangisi eskiyse. Finans
    defteri hiç küçülmüyor; tamamını çekmek PostgREST'in satır
    tavanına çarptığı gün gelir rakamını SESSİZCE eksiltirdi.

    PLANLI KAYITLAR PENCEREDEN MUAF OLMAK ZORUNDA: vadesi geçmiş bir
    plan altı aydan eski olabilir ve "vadesi geçmiş gider" raporun
    aksiyon gerektiren satırı. O yüzden ikinci bir okuma.
  */
  const [sonYil, sonAy] = donem.endKey.split("-").map(Number);
  const seriBasi = monthStartKey(sonYil, sonAy - 5);
  /*
    KARŞILAŞTIRMA PENCERESİ (08.12.2026): Aylık/Yıllık görünüm önceki
    yılla karşılaştırıyor; okumalar bitiş yılından bir önceki yılın
    1 Ocak'ından başlar. Ödenmiş kayıt, maliyet, tahsilat, fatura ve
    tedarikçi ödemesi aynı pencereden.
  */
  const karsilastirmaBasi = `${sonYil - 1}-01-01`;
  const enEski = [donem.startKey, seriBasi, karsilastirmaBasi].sort()[0];
  const pencereGunu = enEski;
  const pencereBasi = istanbulMidnight(pencereGunu).toISOString();

  const ALANLAR = "id,transaction_type,status,amount,currency,category,title,counterparty,due_date,paid_at,created_at";

  const [odenmisler, planlilar, maliyetler, kasaHareketleri, faturalar, tedarikciOdemeleri] = await Promise.all([
    tumSatirlar<FinansHareketi & PB & { id: string }>("finans hareketleri", (bas, son) =>
      supabase.from("finance_transactions")
        .select(ALANLAR)
        .eq("organization_id", organizationId)
        .eq("status", "paid")
        /* Ödeme anı ya da oluşturulma anı pencerede; ikisi de eski
           olan bir kayıt hiçbir hesaba giremez. */
        .or(`paid_at.gte.${pencereBasi},created_at.gte.${pencereBasi}`)
        .order("id")
        .range(bas, son)),
    /* Planlı kayıtlar TÜM ZAMANLAR: sayıları azdır (ödenince
       "paid" oluyorlar) ve vadesi geçmiş olanı dönemle daraltmak
       raporun en çok işe yarayan satırını gizlerdi. */
    tumSatirlar<FinansHareketi & PB & { id: string }>("planlı hareketler", (bas, son) =>
      supabase.from("finance_transactions")
        .select(ALANLAR)
        .eq("organization_id", organizationId)
        .eq("status", "planned")
        .order("id")
        .range(bas, son)),
    tumSatirlar<MaliyetKalemi & { id: string; contract_id: string | null }>("iş maliyeti kalemleri", (bas, son) =>
      supabase.from("contract_cost_items")
        .select("id,contract_id,amount,status,cost_date,category")
        .eq("organization_id", organizationId)
        .gte("cost_date", pencereGunu)
        .order("id")
        .range(bas, son)),
    /*
      KASA HAREKETLERİ YALNIZCA REFERANS İÇİN okunuyor ve hiçbir
      toplama girmiyor. Gerekçe: kurum gelirini defterde tutmuyorsa
      (sözleşme + tahsilat olarak işliyorsa) rapor "gelir ₺0, net
      sonuç eksi" diyor ve bu bir zarar değil. Rakamı göstermek,
      kullanıcıya parasının NEREDE göründüğünü söylüyor.
      Pencere yalnızca DÖNEM: referans rakamı dönemseldir.
    */
    tumSatirlar<KasaHareketi & PB>("cari hareketleri", (bas, son) =>
      supabase.from("account_entries")
        .select("entry_type,source_type,amount,currency,transaction_date")
        .eq("organization_id", organizationId)
        .gte("transaction_date", pencereGunu)
        .order("id")
        .range(bas, son)),
    /* Satış faturası: belge kaydı, gelire ve bakiyeye EKLENMEZ; ayrı ölçüt. */
    tumSatirlar<SatisFaturasi>("satış faturaları", (bas, son) =>
      supabase.from("finans_faturalari")
        .select("belge_tarihi,toplam,para_birimi")
        .eq("organization_id", organizationId)
        .eq("yon", "satis")
        .gte("belge_tarihi", pencereGunu)
        .order("id")
        .range(bas, son)),
    tumSatirlar<TedarikciOdemesi & { maliyet_kalemi_id: string | null; gider_id: string | null }>("tedarikçi ödemeleri", (bas, son) =>
      supabase.from("tedarikci_odemeleri")
        .select("odeme_tarihi,tutar,maliyet_kalemi_id,gider_id")
        .eq("organization_id", organizationId)
        .gte("odeme_tarihi", pencereGunu)
        .order("id")
        .range(bas, son)),
  ]);

  /*
    PARA BİRİMİ (09.12.2026, lib/rapor-para-birimi). Ciro, gider, iş maliyeti,
    tahsilat ve tedarikçi ödemesi eskiden para birimine bakılmadan toplanıyordu.
    Maliyet kaleminin kendi para birimi sütunu yok: bağlı SÖZLEŞMENİN para birimi
    (sözleşmesiz kalem TRY). Tedarikçi ödemesi maliyet kaleminin ya da genel
    giderin para birimiyle. Kimlikler pencerenin dışında kalabildiği için ayrıca
    okunuyor (ödeme bu ay, kalem iki ay önce).
  */
  const sozlesmeKimlikleri = new Set(maliyetler.map((k) => k.contract_id).filter((id): id is string => Boolean(id)));
  const eksikKalemler = [...new Set(tedarikciOdemeleri.map((o) => o.maliyet_kalemi_id).filter((id): id is string => Boolean(id)))]
    .filter((id) => !maliyetler.some((k) => k.id === id));
  const ekKalemler = await kimliklerle<{ id: string; contract_id: string | null }>("ödemelerin maliyet kalemleri", eksikKalemler, (parca) =>
    supabase.from("contract_cost_items").select("id,contract_id").eq("organization_id", organizationId).in("id", parca));
  for (const k of ekKalemler) if (k.contract_id) sozlesmeKimlikleri.add(k.contract_id);
  const giderKimlikleri = [...new Set(tedarikciOdemeleri.map((o) => o.gider_id).filter((id): id is string => Boolean(id)))];
  const [sozlesmeBirimleri, giderBirimleri] = await Promise.all([
    kimliklerle<{ id: string; currency: string | null }>("maliyet sözleşmeleri", [...sozlesmeKimlikleri], (parca) =>
      supabase.from("crm_contracts").select("id,currency").eq("organization_id", organizationId).in("id", parca)),
    kimliklerle<{ id: string; currency: string | null }>("ödenen giderler", giderKimlikleri, (parca) =>
      supabase.from("finance_transactions").select("id,currency").eq("organization_id", organizationId).in("id", parca)),
  ]);
  const sozlesmeBirimi = new Map(sozlesmeBirimleri.map((c) => [c.id, c.currency]));
  const giderBirimi = new Map(giderBirimleri.map((g) => [g.id, g.currency]));
  const kalemSozlesmesi = new Map([...maliyetler, ...ekKalemler].map((k) => [k.id, k.contract_id]));
  const kalemBirimi = (kalemId: string | null) => {
    const sozlesme = kalemId ? kalemSozlesmesi.get(kalemId) : null;
    return sozlesme ? sozlesmeBirimi.get(sozlesme) ?? null : null;
  };
  const maliyetPb = (k: { contract_id: string | null }) => (k.contract_id ? sozlesmeBirimi.get(k.contract_id) ?? null : null);
  const odemePb = (o: { maliyet_kalemi_id: string | null; gider_id: string | null }) =>
    o.gider_id ? giderBirimi.get(o.gider_id) ?? null : kalemBirimi(o.maliyet_kalemi_id);
  const hareketler = [...odenmisler, ...planlilar];

  const kur = (birim: string) => finansModeli({
    donem, bugun, gorunum, paraBirimi: birim,
    hareketler: birimde(hareketler, (h) => h.currency, birim),
    maliyetler: birimde(maliyetler, maliyetPb, birim),
    kasaHareketleri: birimde(kasaHareketleri, (h) => h.currency, birim),
    faturalar,
    tedarikciOdemeleri: birimde(tedarikciOdemeleri, odemePb, birim),
  });
  const doviz = dovizKirilimi(
    dovizBirimleri(
      hareketler.map((h) => ({ pb: h.currency })),
      maliyetler.map((k) => ({ pb: maliyetPb(k) })),
      kasaHareketleri.map((h) => ({ pb: h.currency })),
      faturalar.map((f) => ({ pb: f.para_birimi })),
      tedarikciOdemeleri.map((o) => ({ pb: odemePb(o) })),
    ),
    kur,
    (m) => [
      { olcut: DOVIZ_OLCUT.gelir, adet: m.gelirAdet, tutar: m.gelir },
      { olcut: DOVIZ_OLCUT.gider, adet: m.giderAdet, tutar: m.gider },
      { olcut: DOVIZ_OLCUT.isMaliyeti, adet: null, tutar: m.isMaliyeti },
      { olcut: DOVIZ_OLCUT.net, adet: null, tutar: m.netSonuc },
      { olcut: DOVIZ_OLCUT.geciken, adet: m.gecikenGider.adet, tutar: m.gecikenGider.tutar },
      { olcut: DOVIZ_OLCUT.fatura, adet: m.satisFaturasiAdet, tutar: m.satisFaturasi },
      { olcut: DOVIZ_OLCUT.tahsilat, adet: null, tutar: m.tahsilatReferansi },
      { olcut: DOVIZ_OLCUT.gerceklesen, adet: null, tutar: m.isMaliyetiGerceklesen },
      { olcut: DOVIZ_OLCUT.odeme, adet: null, tutar: m.tedarikciOdemesi },
    ],
  );
  return { ...kur(ESAS_PARA_BIRIMI), doviz };
}

type PB = { currency: string | null };

export async function FinansRaporu(girdi: RaporGirdisi) {
  const { supabase, organizationId, donem, gorunum, params = {} } = girdi;
  const m = await finansVerisi({ supabase, organizationId, donem, gorunum });
  /* Rapor içi bağlantılar dönemi TAŞIR (eskiden "?rapor=tahsilat" yazıyordu ve dönem düşüyordu). */
  const adres = (rapor: "tahsilat" | "satis" | "finans", ek: Record<string, string | undefined> = {}) => raporAdresi("/panel/finance/raporlar", rapor, params, ek);
  const k = m.karsilastirma;
  /* Raporun kendi toplamları birbirini tutuyor mu (lib/rapor-tutarlilik).
     Normal şartlarda boş; dolduğu gün ekran bunu söylüyor. */
  const bulgular = finansTutarliligi(m);
  /* Gelir defteri boş ama para çıkmışsa "net sonuç" bir zarar değil,
     defterin boş olduğunun işareti. Rapor bunu söylemek zorunda. */
  const defterEksik = m.gelirDefteriBos && m.toplamCikis > 0;
  const doviz = (olcut: string) => (m.doviz ?? []).filter((d) => d.olcut === olcut && d.tutar).map((d) => dovizYaz(d.tutar ?? 0, d.paraBirimi)).join(" · ") || null;
  /* Dönem giderinin döviz notu birim başına TEK tutar (genel gider + ödenmiş iş maliyeti); eskiden iki etiketsiz tutar yan yana yazılabilirdi. */
  const donemGideriDoviz = [...new Set((m.doviz ?? []).map((d) => d.paraBirimi))]
    .map((b) => ({ b, t: (m.doviz ?? []).filter((d) => d.paraBirimi === b && (d.olcut === DOVIZ_OLCUT.gider || d.olcut === DOVIZ_OLCUT.isMaliyeti)).reduce((t, d) => t + (d.tutar ?? 0), 0) }))
    .filter((x) => x.t).map((x) => dovizYaz(x.t, x.b)).join(" · ") || null;
  /* Oranın paydası AÇIKÇA (10.12.2026): vadesi geçmiş ÷ ödenmemiş planlı giderin tamamı (lib/rapor-finans → acikPlanliGider). */
  const gecikmisPay = m.acikPlanliGider.tutar ? (m.gecikenGider.tutar / m.acikPlanliGider.tutar) * 100 : null;

  /*
    YENİDEN DÜZEN (10.12.2026, ilk dört raporun kompakt düzeni RPR-04'e).
    Eskiden beş kutu (her birinde "Dönem"/"Şu an" rozeti ve mini grafik:
    çubuk, şelale, halka), altında uzun bir uyarı bandı, ardından "Ayrı
    ölçütler", karşılaştırma tablosu, altı aylık grafik ve dört blok
    vardı; ana grafik 1.277 px'ten başlıyordu. Şimdi dört kompakt kart
    (dönem geliri · dönem gideri · dönem net sonucu · güncel vadesi geçmiş
    gider) → görünüme göre ana grafik → ayrı ölçütler ve planlı hareketler
    → karşılaştırma → kategoriler (ilk 5) → döviz. HESAPLAR DEĞİŞMEDİ
    (lib/rapor-finans); "İş maliyeti" kartı dönem giderinin alt kırılımı oldu
    (genel gider ve ödenmiş iş maliyeti aynı dönem ve aynı TRY modelinden,
    toplamları zaten net sonucun çıkışıydı: toplamCikis).
  */
  return <div className="rpk">
    <TutarlilikUyarisi bulgular={bulgular} />
    <section className="rpk-gostergeler" aria-label="Ana göstergeler">
      <Gosterge ad="Dönem geliri" ikon="wallet" ton="success" deger={money(m.gelir)}
        ek={<p className="rpk-marj">{m.gelirAdet ? <><b>{m.gelirAdet}</b> ödenmiş gelir kaydı</> : m.planliGelir.adet ? <>Ödenmiş kayıt yok · <b>{m.planliGelir.adet}</b> planlı kayıt bekliyor</> : "Ödenmiş gelir kaydı yok"}</p>}
        alt="Seçili dönem · gelir defteri · ödeme günü (TRY)" doviz={doviz(DOVIZ_OLCUT.gelir)} />
      <Gosterge ad="Dönem gideri" ikon="briefcase" ton="warning" deger={money(m.toplamCikis)}
        ek={<p className="rpk-marj">Genel gider <b>{money(m.gider)}</b> · ödenmiş iş maliyeti <b>{money(m.isMaliyeti)}</b></p>}
        alt="Seçili dönem · ödeme / maliyet tarihi (TRY)" doviz={donemGideriDoviz} />
      <Gosterge ad="Dönem net sonucu" ikon="chart" ton={m.netSonuc >= 0 ? "success" : "danger"} deger={money(m.netSonuc)}
        ek={<p className="rpk-marj">{m.marj === null ? "Net marj yok · dönemde gelir kaydı yok" : <>Net marj <b>{percent(m.marj)}</b> = net ÷ gelir ({money(m.gelir)})</>}</p>}
        alt={defterEksik ? "Gelir defteri boş · yalnızca çıkışlar · zarar değil" : "Dönem geliri − dönem gideri (TRY)"} doviz={doviz(DOVIZ_OLCUT.net)} />
      <Gosterge ad="Güncel vadesi geçmiş gider" ikon="alert" ton={m.gecikenGider.tutar ? "danger" : "success"} deger={money(m.gecikenGider.tutar)}
        ek={<p className="rpk-marj">{m.gecikenGider.adet ? <><b>{m.gecikenGider.adet}</b> planlı kayıt · ödenmemiş planlı giderde payı <b>{gecikmisPay === null ? "—" : percent(gecikmisPay)}</b></> : "Vadesi geçmiş planlı gider yok"}</p>}
        alt={m.acikPlanliGider.tutar ? `Bugünkü durum · dönemden bağımsız · payda ${money(m.acikPlanliGider.tutar)}` : "Bugünkü durum · dönemden bağımsız"} doviz={doviz(DOVIZ_OLCUT.geciken)} />
    </section>

    <AnaGrafik m={m} />

    <div className="rapor-ikili">
      <section className="rapor-blok" aria-labelledby="rpr04-ayri">
        {/*
          AYRI ÖLÇÜTLER (08.12.2026, Finans talimatı): satış faturası, fiilî
          tahsilat, gerçekleşen iş maliyeti ve tedarikçiye ödeme ciroyla ve
          net sonuçla TOPLANMAZ; yan yana durur. 10.12.2026: her satırın
          esas aldığı tarih ayrı sütunda.
        */}
        <div className="rapor-blok-bas"><h3 id="rpr04-ayri">Ayrı ölçütler</h3><span>Seçili dönem · gelire ve net sonuca eklenmez (TRY)</span></div>
        <div className="rpk-tablo-kap">
          <table className="rpk-tablo rpf-ayri" data-olcut="ayri">
            <thead><tr><th scope="col">Ölçüt</th><th scope="col" className="rpk-sag">Tutar</th><th scope="col">Esas tarih</th></tr></thead>
            <tbody>
              <tr><th scope="row">Satış faturası<small>KDV dahil · {m.satisFaturasiAdet} fatura · belge kaydı</small></th><td className="rpk-sag" data-anahtar="satisFaturasi">{money(m.satisFaturasi)}</td><td>Belge tarihi</td></tr>
              <tr><th scope="row">Net tahsilat<small>Brüt tahsilat − iade · <Link href={adres("tahsilat")} className="rapor-kayit-link">Tahsilat ve Alacak</Link> ile aynı</small></th><td className="rpk-sag" data-anahtar="tahsilat">{money(m.tahsilatReferansi)}</td><td>Tahsilat tarihi</td></tr>
              <tr><th scope="row">Gerçekleşen iş maliyeti<small>Ödenip ödenmediğinden bağımsız · ödenmiş kısmı {money(m.isMaliyeti)} (dönem giderinde)</small></th><td className="rpk-sag" data-anahtar="isMaliyetiGerceklesen">{money(m.isMaliyetiGerceklesen)}</td><td>Maliyet tarihi</td></tr>
              <tr><th scope="row">Tedarikçiye ödeme<small>Maliyet ve giderin ödemesi · dönem giderine ayrıca eklenmez</small></th><td className="rpk-sag" data-anahtar="tedarikciOdemesi">{money(m.tedarikciOdemesi)}</td><td>Ödeme tarihi</td></tr>
            </tbody>
          </table>
        </div>
        {/*
          RAKAMLARIN KAPSAMI (10.12.2026). Bu ay "Gelir ₺0 · satış faturası ₺10.500 · fiilî tahsilat ₺3.150"
          birbiriyle çelişiyor gibi görünüyordu. Üçü ayrı kaynaktan: gelir gelir/gider defterinde "ödendi"
          olan kayıtlar (sözleşme taksidinin defter kaydı taksit TAMAMEN tahsil edilince ödenir; kısmi
          tahsilat onu ödenmiş yapmaz), fatura belge kaydı, tahsilat cari hesaba giren para.
        */}
        <p className="rpk-panel-not">
          <b>Dönem geliri</b> gelir/gider defterinde “ödendi” olan kayıtlardır; sözleşme taksidinin defter kaydı taksit tamamen tahsil edilince ödenir,
          kısmi tahsilat fiilî tahsilata girer ama gelire girmez. Satış faturası gelire ve bakiyeye eklenmez.
          {m.planliGelir.adet ? <> Ödendi işaretlenmemiş planlı gelir: <b>{m.planliGelir.adet}</b> kayıt ({money(m.planliGelir.tutar)}).</> : null}
          {defterEksik && !m.planliGelir.adet ? <> Gelirleri burada görmek için ödemeleri <b>Finans → Gelir/Gider</b> defterine de kaydedin.</> : null}
          {" "}İmzalanan sözleşme tutarı <Link href={adres("satis")} className="rapor-kayit-link">Satış Analitiği</Link>’nde.
        </p>
      </section>

      <section className="rapor-blok" aria-labelledby="rpr04-planli">
        <div className="rapor-blok-bas"><h3 id="rpr04-planli">Planlı hareketler</h3><span>Henüz ödenmemiş kayıtlar</span></div>
        <div className="rpk-tablo-kap">
          <table className="rpk-tablo rpf-planli">
            <thead><tr><th scope="col">Kalem</th><th scope="col" className="rpk-sag">Tutar</th><th scope="col" className="rpk-sag">Kayıt</th></tr></thead>
            <tbody>
              <tr><th scope="row">Dönemde vadesi gelen gelir<small>Seçili dönem · vade tarihi</small></th><td className="rpk-sag">{money(m.bekleyenGelir.tutar)}</td><td className="rpk-sag">{m.bekleyenGelir.adet}</td></tr>
              <tr><th scope="row">Dönemde vadesi gelen gider<small>Seçili dönem · vade tarihi</small></th><td className="rpk-sag">{money(m.bekleyenGider.tutar)}</td><td className="rpk-sag">{m.bekleyenGider.adet}</td></tr>
              <tr><th scope="row">Vadesi geçmiş gelir<small>Bugünkü durum · tahsil edilmemiş</small></th><td className="rpk-sag" data-tone={m.gecikenGelir.tutar ? "warning" : undefined}>{money(m.gecikenGelir.tutar)}</td><td className="rpk-sag">{m.gecikenGelir.adet}</td></tr>
              <tr><th scope="row">Vadesi geçmiş gider<small>Bugünkü durum · karttaki rakam</small></th><td className="rpk-sag" data-tone={m.gecikenGider.tutar ? "danger" : undefined}>{money(m.gecikenGider.tutar)}</td><td className="rpk-sag">{m.gecikenGider.adet}</td></tr>
              {m.vadesizPlan.adet ? <tr><th scope="row">Vadesi girilmemiş plan<small>Hiçbir döneme düşmüyor</small></th><td className="rpk-sag">{money(m.vadesizPlan.tutar)}</td><td className="rpk-sag">{m.vadesizPlan.adet}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <Karsilastirma k={k} />

    <div className="rpf-uclu">
      <KategoriBloku girdi={girdi} anahtar="finans_gelir_kat" baslik="Gelir kategorileri" altyazi="Ödenmiş gelir kayıtları"
        satirlar={m.gelirKategorileri} bos="Dönemde ödenmiş gelir kaydı yok." ton="success" />
      <KategoriBloku girdi={girdi} anahtar="finans_gider_kat" baslik="Genel gider kategorileri" altyazi="İş maliyeti dışındaki ödenmiş giderler"
        satirlar={m.giderKategorileri} bos="Dönemde ödenmiş genel gider yok." ton="warning" />
      <KategoriBloku girdi={girdi} anahtar="finans_maliyet_kat" baslik="Ödenmiş iş maliyeti kategorileri" altyazi="Belirli işlere bağlı, ödenmiş"
        satirlar={m.maliyetKategorileri} bos="Dönemde ödenmiş iş maliyeti yok." ton="warning" />
    </div>

    {/* Gider karşılıkları (17.12.2026): her gider kendi gününün TCMB kuruyla TL ve USD'ye. */}
    <GiderKarsilikBolumu girdi={girdi} />

    {/* Döviz en sonda: TRY toplamlarına katılmaz, kura çevrilmez (09.12.2026 kuralı). */}
    <DovizTablosu satirlar={m.doviz} />

    <p className="rapor-tanim">
      <Icon name="alert" size={15} />
      <span>
        Bu rapor <b>gelir/gider defterine</b> bakar (gelir-gider kayıtları + iş maliyeti kalemleri): muhasebesel sonuç.
        Kasaya giren para <b>Tahsilat ve Alacak</b>, imzalanan sözleşme tutarı <b>Satış Analitiği</b> raporunda. Üçü ayrı kavramdır; toplanmaz.
      </span>
    </p>
  </div>;
}

/*
  ANA GRAFİK GÖRÜNÜME GÖRE (10.12.2026). Aylık: bitiş ayından geriye altı ay;
  Yıllık: bitiş yılının Ocak–Aralık on iki ayı (lib/rapor-finans → aylik).
  Her ayda gelir ve dönem gideri (genel gider + ödenmiş iş maliyeti) yan yana,
  üstte ayın net sonucu. Devam eden ay/yıl ve karşılaştırmanın gün kapsamı
  başlıkta: aşağıdaki karşılaştırma tablosu devam eden ayı önceki ay ve geçen
  yılın aynı ayıyla AYNI GÜN SAYISINA kadar kıyaslıyor.
*/
function AnaGrafik({ m }: { m: DovizliModel<FinansModeli> }) {
  const k = m.karsilastirma;
  const ilk = m.aylik[0]?.ay, son = m.aylik[m.aylik.length - 1]?.ay;
  const enYuksek = Math.max(1, ...m.aylik.flatMap((a) => [a.gelir, a.gider + a.maliyet]));
  /* Devam eden ay: Aylık'ta karşılaştırmanın bitiş günü (k.bit), Yıllık'ta önceki yılın eşdeğer gününün ayı bu yıla taşınmış hâli. */
  const devamAyi = !k.devamEden ? null : k.gorunum === "aylik" ? k.bit.slice(0, 7) : `${k.yil}${k.oncekiBitis.slice(4, 7)}`;
  const kapsam = k.gorunum === "yillik"
    ? (k.devamEden ? `${k.yil} devam ediyor · ${k.yil - 1} ile ${gunYazisi(k.oncekiBitis).slice(0, 5)}’e kadar karşılaştırılır` : `${k.yil - 1} yılının tamamıyla karşılaştırılır`)
    : (k.devamEden ? `${ayYazisi(k.bit.slice(0, 7))} devam ediyor · karşılaştırmalar ayın ilk ${Number(k.bit.slice(8, 10))} günüyle` : "Tam ay karşılaştırması");
  const toplamNet = m.aylik.reduce((t, a) => t + a.gelir - a.gider - a.maliyet, 0);
  return (
    <section className="rpk-panel" aria-labelledby="rpf-grafik">
      <header className="rpk-panel-bas">
        <div>
          <h2 id="rpf-grafik">{k.gorunum === "yillik" ? `Yıllık performans · ${k.yil}` : "Aylık performans"}</h2>
          <p>{ilk && son ? `${ayYazisi(ilk)} – ${ayYazisi(son)}` : ""} · gelir ve dönem gideri · ödeme / maliyet tarihine göre (TRY) · <b className="rpf-kapsam">{kapsam}</b></p>
        </div>
        <div className="rpk-panel-ozet" data-tone={toplamNet >= 0 ? "success" : "danger"}><b>{money(toplamNet)}</b><span>{m.aylik.length} ay net</span></div>
      </header>
      {m.aylik.some((a) => a.gelir || a.gider || a.maliyet) ? <>
        <div className="rapor-aylik rpf-aylik" role="img" aria-label={`Aylık: ${m.aylik.map((a) => `${ayYazisi(a.ay)} gelir ${money(a.gelir)}, dönem gideri ${money(a.gider + a.maliyet)}`).join("; ")}`}>
          {m.aylik.map((a) => {
            const cikis = a.gider + a.maliyet;
            const net = a.gelir - cikis;
            const bos = !a.gelir && !cikis;
            const devam = a.ay === devamAyi;
            return <div key={a.ay} className={`rapor-aylik-sutun${devam ? " is-current" : ""}`}>
              <span className="rpf-aylik-net" data-tone={bos ? undefined : net >= 0 ? "success" : "danger"}>{bos ? "—" : money(net)}</span>
              <div className="rapor-aylik-cubuk is-ikili">
                <i className="is-gelir" style={cssVar("--h", `${a.gelir ? Math.max(3, (a.gelir / enYuksek) * 100) : 0}%`)} title={`Gelir ${money(a.gelir)}`} />
                <i className="is-cikis" style={cssVar("--h", `${cikis ? Math.max(3, (cikis / enYuksek) * 100) : 0}%`)} title={`Dönem gideri ${money(cikis)}`} />
              </div>
              <b>{a.etiket} {a.ay.slice(0, 4)}</b>
              <small>{devam ? "devam ediyor" : "net"}</small>
            </div>;
          })}
        </div>
        <div className="rpt-legend rpf-legend"><span><i className="is-gelir" />Gelir</span><span><i className="is-cikis" />Dönem gideri (genel gider + ödenmiş iş maliyeti)</span></div>
      </> : <p className="rpt-empty-note">{ilk && son ? `${ayYazisi(ilk)} – ${ayYazisi(son)} arasında ödenmiş gelir, gider veya iş maliyeti kaydı yok.` : "Ödenmiş kayıt yok."}</p>}
    </section>
  );
}

/* Karşılaştırma tablosu: altı ölçüt ayrı ayrı (hiçbiri ötekine eklenmez); kapsam başlıkta. */
function Karsilastirma({ k }: { k: FinansModeli["karsilastirma"] }) {
  return (
    <section className="rapor-blok" aria-labelledby="rpr04-karsilastirma">
      <div className="rapor-blok-bas">
        <h3 id="rpr04-karsilastirma">{k.gorunum === "yillik" ? `Yıllık karşılaştırma · ${k.yil}` : `Aylık karşılaştırma · ${k.etiket}`}</h3>
        <span>{k.gorunum === "yillik"
          ? (k.devamEden ? `Devam eden yıl: ${k.yil - 1} yılı ${k.oncekiBitis.slice(8, 10)}.${k.oncekiBitis.slice(5, 7)}'e kadar` : `${k.yil - 1} yılının tamamıyla`)
          : (k.devamEden ? `Devam eden ay: önceki ay ve geçen yılın aynı ayı da ilk ${Number(k.bit.slice(8, 10))} günüyle` : "Tam ay · önceki ay ve geçen yılın aynı ayı")}</span>
      </div>
      {k.gorunum === "yillik" ? (
        <div className="rpt-table-wrap">
          <table className="rpt-table rpt-karsilastirma" data-gorunum="yillik">
            <thead><tr><th>Ölçüt</th>{AY_ADLARI.map((a) => <th key={a} className="rpt-money">{a.slice(0, 3)}</th>)}<th className="rpt-money">Toplam</th><th className="rpt-money">{k.yil - 1}</th><th className="rpt-money">Değişim</th></tr></thead>
            <tbody>
              {k.satirlar.map((s) => <tr key={s.anahtar} data-anahtar={s.anahtar}>
                <th scope="row">{s.ad}</th>
                {s.aylar.map((a) => <td key={a.ay} className="rpt-money" title={`${k.yil - 1}: ${money(a.onceki)}`}>{money(a.bu)}</td>)}
                <td className="rpt-money" data-alan="toplam"><b>{money(s.toplam)}</b></td>
                <td className="rpt-money" data-alan="onceki">{money(s.oncekiToplam)}</td>
                <td className="rpt-money" data-alan="degisim">{s.degisim === null ? "—" : percent(s.degisim * 100)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rpt-table-wrap">
          <table className="rpt-table rpt-karsilastirma" data-gorunum="aylik">
            <thead><tr><th>Ölçüt</th><th className="rpt-money">{k.etiket}</th><th className="rpt-money">Önceki ay</th><th className="rpt-money">Değişim</th><th className="rpt-money">Geçen yıl aynı ay</th><th className="rpt-money">Değişim</th></tr></thead>
            <tbody>
              {k.satirlar.map((s) => <tr key={s.anahtar} data-anahtar={s.anahtar}>
                <th scope="row">{s.ad}</th>
                <td className="rpt-money" data-alan="bu"><b>{money(s.bu)}</b></td>
                <td className="rpt-money" data-alan="oncekiAy">{money(s.oncekiAy)}</td>
                <td className="rpt-money">{s.oncekiAyDegisim === null ? "—" : percent(s.oncekiAyDegisim * 100)}</td>
                <td className="rpt-money" data-alan="gecenYil">{money(s.gecenYil)}</td>
                <td className="rpt-money">{s.gecenYilDegisim === null ? "—" : percent(s.gecenYilDegisim * 100)}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Kategori kırılımı; üç blok da aynı biçimde. Uzunsa ekranda ilk 5 (dokum-ozeti.tsx), tamamı çekmecede ve baskıda. */
function KategoriBloku({
  girdi, anahtar, baslik, altyazi, satirlar, bos, ton,
}: {
  girdi: RaporGirdisi;
  anahtar: string;
  baslik: string;
  altyazi: string;
  satirlar: Kirilim[];
  bos: string;
  ton: "success" | "warning";
}) {
  const tablo = (ozet: boolean) => (
    <div className="rpt-table-wrap">
      <table className="rpt-table">
        <thead><tr><th>Kategori</th><th className="rpt-money">Tutar</th><th className="rpt-money">Kayıt</th><th>Pay</th></tr></thead>
        <tbody>
          {satirlar.map((k, i) => <tr key={k.ad} className={ozet ? ozetDisi(i) : undefined}>
            <th scope="row"><b>{k.ad}</b></th>
            <td className="rpt-money">{money(k.tutar)}</td>
            <td className="rpt-money">{k.adet}</td>
            <td className="rapor-pay" data-tone={ton}>
              <div className="rapor-pay-cubuk"><i style={cssVar("--w", `${Math.max(2, k.pay ?? 0)}%`)} /></div>
              <span>{k.pay === null ? "—" : percent(k.pay)}</span>
            </td>
          </tr>)}
        </tbody>
      </table>
    </div>
  );
  return (
    <section className="rapor-blok">
      <div className="rapor-blok-bas"><h3>{baslik}</h3><span>{altyazi}</span></div>
      {satirlar.length ? <>
        {tablo(true)}
        <TumunuGor girdi={girdi} anahtar={anahtar} adet={satirlar.length} baslik={baslik} birim="kategori" tam={() => tablo(false)} />
      </> : <p className="rpt-empty-note">{bos}</p>}
    </section>
  );
}

/* Döviz kırılımı birim başına TEK SATIR (Excel "Döviz" sekmesiyle aynı ölçüt adları); kura çevrilmez, TRY toplamlarına katılmaz. */
function DovizTablosu({ satirlar }: { satirlar: readonly DovizSatiri[] | undefined }) {
  const birimler = [...new Set((satirlar ?? []).map((d) => d.paraBirimi))];
  if (!birimler.length) return null;
  const al = (birim: string, olcut: string) => (satirlar ?? []).find((d) => d.paraBirimi === birim && d.olcut === olcut)?.tutar ?? 0;
  const sutunlar: [string, (b: string) => number][] = [
    [DOVIZ_OLCUT.gelir, (b) => al(b, DOVIZ_OLCUT.gelir)],
    ["Dönem gideri", (b) => al(b, DOVIZ_OLCUT.gider) + al(b, DOVIZ_OLCUT.isMaliyeti)],
    [DOVIZ_OLCUT.net, (b) => al(b, DOVIZ_OLCUT.net)],
    [DOVIZ_OLCUT.geciken, (b) => al(b, DOVIZ_OLCUT.geciken)],
    [DOVIZ_OLCUT.fatura, (b) => al(b, DOVIZ_OLCUT.fatura)],
    [DOVIZ_OLCUT.tahsilat, (b) => al(b, DOVIZ_OLCUT.tahsilat)],
    [DOVIZ_OLCUT.odeme, (b) => al(b, DOVIZ_OLCUT.odeme)],
  ];
  return (
    <section className="rpk-doviz" aria-labelledby="rpf-doviz">
      <header className="rpk-bolum-bas"><h2 id="rpf-doviz">Döviz kırılımı</h2><span>TRY toplamlarına katılmaz · kura çevrilmez</span></header>
      <div className="rpk-tablo-kap">
        <table className="rpk-tablo">
          <thead><tr><th scope="col">Para birimi</th>{sutunlar.map(([ad]) => <th key={ad} scope="col" className="rpk-sag">{ad}</th>)}</tr></thead>
          <tbody>
            {birimler.map((b) => <tr key={b}>
              <th scope="row">{b}</th>
              {sutunlar.map(([ad, f]) => <td key={ad} className="rpk-sag">{dovizYaz(f(b), b)}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}
