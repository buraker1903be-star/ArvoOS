import { ImzaEksikSatiri } from "./imza-eksik";
import { imzaTarihiEksik } from "@/lib/imza-olcutu";
import Link from "next/link";
import { monthStartKey, istanbulMidnight } from "@/lib/istanbul-date";
import { Icon, TutarlilikUyarisi, money, percent, type Tone } from "./rapor-parcalari";
import type { IkonAdi } from "@/lib/rapor-ikonlari";
import { kokpitImzaliSozlesmeler, kokpitModeli, type KokpitModeli } from "@/lib/rapor-kokpit";
import { kokpitTutarliligi } from "@/lib/rapor-tutarlilik";
import type { RaporGirdisi } from "./rapor-girdisi";
import { birimde, dovizBirimleri, dovizYaz, ESAS_PARA_BIRIMI, paraBirimi } from "@/lib/rapor-para-birimi";
import { kimliklerle } from "@/lib/rapor-okuma";
import { kokpitDikkat, type DikkatListesi } from "./kokpit-dikkat";
import { kazanimTarihleri, kayipTarihleri, type CrmTeklifKarari } from "@/lib/rapor-crm";
import { kazanildi } from "@/lib/talep-asamalari";
import "./kokpit.css";

/*
  YÖNETİCİ KOKPİTİ (RPR-00).

  Bu içerik 2026-10'a kadar Raporlar SAYFASININ kendisiydi. Sayfa artık
  sekiz raporun merkezi; kokpit onlardan biri ve kendi penceresinde
  açılıyor. Hesaplar bire bir taşındı — taşıma sırasında bir sayıyı
  "iyileştirmek", raporun daha önce doğrulanmış rakamını sessizce
  değiştirmek olurdu.
*/
type PB = { currency: string | null };
type Opportunity = { id: string; stage: string; estimated_value: number; source: string | null; lost_reason: string | null; created_at: string; updated_at: string };
type Proposal = PB & { id: string; opportunity_id: string; amount: number; status: string; superseded_by: string | null; created_at: string };
type Contract = PB & { id: string; opportunity_id: string | null; amount: number; status: string; signed_at: string | null; created_at: string };
type Transaction = PB & { transaction_type: "income" | "expense"; status: string; amount: number; category:string|null;paid_at: string | null; created_at: string };
type CostItem={contract_id:string;amount:number;status:string;cost_date:string};
type AccountEntry=PB&{entry_type:"debit"|"credit";source_type:string;amount:number;transaction_date:string};

export async function KokpitRaporu({ supabase, organizationId, donem }: RaporGirdisi) {
  const { startKey, endKey } = donem;
  const [sonYil, sonAy] = endKey.split("-").map(Number);
  const trendStartKey = monthStartKey(sonYil, sonAy - 5);
  const queryStartKey = startKey < trendStartKey ? startKey : trendStartKey;

  /*
    OKUMALAR PENCEREYLE SINIRLI (12.10.2026).

    Talep, sözleşme ve maliyet kalemleri kurumun TAMAMI için, zaman
    sınırı olmadan çekiliyordu. Defter ve talep tablosu hiç küçülmüyor:
    PostgREST'in satır tavanına çarpıldığı gün raporun sayıları
    sessizce eksilirdi — hem de paranın raporlandığı yerde (AGENTS.md
    "Rakam denetimi").

    Pencere `queryStartKey` (Türkiye gece yarısı): istenen aralık ya da altı aylık trend, hangisi
    eskiyse. Daraltma SAYIYI DEĞİŞTİRMİYOR, her kullanım tek tek
    izlendi:

    - Talepler: `incoming` created_at'e, `wonOpportunities`/`lost`
      olay tarihine (ilk imza / son ret, 10.12.2026; aşağıda ayrı okunuyor) ya da
      son hareketine (tarihsiz sayımı), trend dilimleri son altı aya bakıyor. İki tarihi de
      pencereden ESKİ olan bir kayıt hiçbirine giremez — `or` süzgeci
      tam olarak bunu söylüyor. "Satışa dönen" kümesi tüm zamanların
      kazanılmış taleplerinden kuruluyordu ama yalnızca aralık
      içindeki talepleri sınıflamak için kullanılıyor; onların kimliği
      zaten pencerede.
    - Sözleşmeler: aynı gerekçe (signed_at ya da created_at).
      Aralıktaki bir talebin sözleşmesi, talepten sonra açıldığı için
      pencerenin içinde kalır.
    - Maliyet kalemleri İKİ sorguya ayrıldı: tarihli kullanımlar
      (ödenen maliyet, maliyet serisi) pencereyle; "imzalı sözleşmenin
      maliyeti" ise KALEM TARİHİNE BAKMADAN sözleşme kimliğiyle —
      kalem sözleşmeden aylar sonra girilebiliyor, tarihle süzmek kârı
      yanlış hesaplardı.
  */
  const pencereBasi = istanbulMidnight(queryStartKey).toISOString();
  const [opportunityResult, proposalResult, contractResult, transactionResult,costResult,entryResult] = await Promise.all([
    supabase.from("crm_opportunities").select("id,stage,estimated_value,source,lost_reason,created_at,updated_at").eq("organization_id", organizationId)
      .or(`created_at.gte.${pencereBasi},updated_at.gte.${pencereBasi}`),
    supabase.from("crm_proposals").select("id,opportunity_id,amount,currency,status,superseded_by,created_at").eq("organization_id", organizationId).gte("created_at", pencereBasi),
    supabase.from("crm_contracts").select("id,opportunity_id,amount,currency,status,signed_at,created_at").eq("organization_id", organizationId)
      .or(`signed_at.gte.${pencereBasi},created_at.gte.${pencereBasi}`),
    supabase.from("finance_transactions").select("transaction_type,status,amount,currency,category,paid_at,created_at").eq("organization_id", organizationId).gte("created_at", pencereBasi),
    supabase.from("contract_cost_items").select("contract_id,amount,status,cost_date").eq("organization_id",organizationId).gte("cost_date",queryStartKey),
    supabase.from("account_entries").select("entry_type,source_type,amount,currency,transaction_date").eq("organization_id",organizationId).gte("transaction_date",queryStartKey),
  ]);
  if (opportunityResult.error) throw new Error(`CRM raporu okunamadı: ${opportunityResult.error.message}`);
  if(proposalResult.error||contractResult.error||transactionResult.error||costResult.error||entryResult.error)throw new Error("Finansal rapor verileri eksiksiz okunamadı.");
  const opportunities = (opportunityResult.data ?? []) as Opportunity[];
  const proposals = (proposalResult.data ?? []) as Proposal[];
  const contracts = (contractResult.data ?? []) as Contract[];
  const transactions = (transactionResult.data ?? []) as Transaction[];
  const costItems=(costResult.data??[]) as CostItem[];
  const accountEntries=(entryResult.data??[]) as AccountEntry[];
  /*
    HESAP MODELDE (lib/rapor-kokpit). Öteki yedi rapor saf bir modele
    taşınmışken kokpit tek istisnaydı ve bu yüzden tutarlılık
    denetimine de raporlar arası karşılaştırmaya da giremiyordu —
    satış tutarını RPR-01'den, tahsilatı RPR-03'ten bağımsız
    hesaplayıp onlarla ayrışabilirdi.

    Sözleşme maliyeti sorgusu imzalı sözleşme kimliklerine bağlı,
    yani hesabın ortasında bir okuma vardı: önce kimlikler
    çıkarılıyor, sonra okunuyor, sonra model çağrılıyor.
  */
  const imzaliKimlikler = [...new Set(kokpitImzaliSozlesmeler(contracts, donem).map((row) => row.id))];
  const { data: sozlesmeMaliyetleri, error: maliyetHatasi } = imzaliKimlikler.length
    ? await supabase.from("contract_cost_items").select("contract_id,amount")
        .eq("organization_id", organizationId).in("contract_id", imzaliKimlikler)
    : { data: [], error: null };
  if (maliyetHatasi) throw new Error("Sözleşme maliyetleri okunamadı: " + maliyetHatasi.message);

  const maliyetSatirlari = (sozlesmeMaliyetleri ?? []) as { contract_id: string; amount: number }[];
  /*
    PARA BİRİMİ (09.12.2026, lib/rapor-para-birimi). Eskiden USD sözleşme,
    teklif, tahsilat ve gider tutarları ₺ toplamlarına doğrudan
    ekleniyordu: 1.000 USD'lik sözleşme "₺1.000 satış" sayılıyordu.
    Artık iki model koşuyor: ADETLER (lead, huni, dönüşüm, kayıp, trend)
    bütün kayıtlardan — para birimi bir adayı aday olmaktan çıkarmaz;
    TUTARLAR yalnızca TRY kayıtlarından. Her döviz kendi modeliyle ayrı
    bölümde, kura çevrilmeden. Maliyet kaleminin birimi bağlı olduğu
    sözleşmeden (kalemin kendi para birimi sütunu yok); pencere dışında
    kalan sözleşmelerin birimi ayrıca okunuyor.
  */
  const sozlesmeBirimi = new Map(contracts.map((c) => [c.id, paraBirimi(c.currency)]));
  const eksikSozlesmeler = costItems.map((c) => c.contract_id).filter((id) => id && !sozlesmeBirimi.has(id));
  for (const c of await kimliklerle<{ id: string; currency: string | null }>("Maliyet sözleşmeleri", eksikSozlesmeler, (parca) =>
    supabase.from("crm_contracts").select("id,currency").eq("organization_id", organizationId).in("id", parca))) {
    sozlesmeBirimi.set(c.id, paraBirimi(c.currency));
  }
  /*
    OLAY TARİHLERİ (10.12.2026, son kabul turu): kazanım ilk imzalı sözleşmenin
    signed_at'i, kayıp müşterinin son reddi (RPR-02 ile aynı, lib/rapor-crm).
    Pencere okuması yetmiyor: ilk imza pencereden eski olabilir (dönemsel
    müşterinin yeni sözleşmesi kazanım sayılmamalı), ret teklifin açılışından
    sonra gelir. İkisi de talep kimliğiyle, tarihsiz okunuyor.
  */
  const kazanilanKimlikler = [...new Set([
    ...opportunities.filter((o) => kazanildi(o.stage)).map((o) => o.id),
    ...contracts.map((c) => c.opportunity_id).filter((id): id is string => Boolean(id)),
  ])];
  const kayipKimlikler = opportunities.filter((o) => o.stage === "lost").map((o) => o.id);
  const [imzaGecmisi, retKararlari] = await Promise.all([
    kimliklerle<{ opportunity_id: string | null; status: string; signed_at: string | null }>("Kazanım sözleşmeleri", kazanilanKimlikler, (parca) =>
      supabase.from("crm_contracts").select("opportunity_id,status,signed_at").eq("organization_id", organizationId).in("opportunity_id", parca)),
    kimliklerle<CrmTeklifKarari>("Kayıp kararları", kayipKimlikler, (parca) =>
      supabase.from("crm_proposals").select("opportunity_id,status,archive_reason,customer_responded_at,created_at").eq("organization_id", organizationId).in("opportunity_id", parca)),
  ]);
  const kazanimAni = kazanimTarihleri(imzaGecmisi);
  const kayipAni = kayipTarihleri(retKararlari);
  const talepBirimi = new Map(contracts.filter((c) => c.opportunity_id).map((c) => [c.opportunity_id as string, paraBirimi(c.currency)]));
  const maliyetBirimi = (id: string) => sozlesmeBirimi.get(id) ?? ESAS_PARA_BIRIMI;
  const kur = (birim: string) => kokpitModeli({
    donem,
    // Talepler de birime süzülür: sözleşmesiz kazanılmış talep satış ADEDİNE
    // giriyor ve yalnızca tutarı sıfırlamak USD işleri TRY satış adedine
    // katıyordu. Talepte para birimi sütunu yok: birimi sözleşmesinden,
    // sözleşmesi yoksa TRY. Aday ve huni adetleri bu modelden değil, bütün
    // kayıtlarla kurulan modelden okunur.
    opportunities: opportunities.filter((o) => (talepBirimi.get(o.id) ?? ESAS_PARA_BIRIMI) === birim),
    proposals: birimde(proposals, (p) => p.currency, birim),
    contracts: birimde(contracts, (c) => c.currency, birim),
    transactions: birimde(transactions, (t) => t.currency, birim),
    costItems: costItems.filter((c) => maliyetBirimi(c.contract_id) === birim),
    accountEntries: birimde(accountEntries, (e) => e.currency, birim),
    sozlesmeMaliyetleri: maliyetSatirlari.filter((c) => maliyetBirimi(c.contract_id) === birim),
    kazanimAni, kayipAni,
  });
  const model = kokpitModeli({
    donem, opportunities, proposals, contracts, transactions, costItems, accountEntries,
    sozlesmeMaliyetleri: maliyetSatirlari, kazanimAni, kayipAni,
  });
  const tl = kur(ESAS_PARA_BIRIMI);
  /* Raporun kendi toplamları birbirini tutuyor mu (lib/rapor-tutarlilik).
     Normal şartlarda boş; dolduğu gün ekran bunu söylüyor. TRY modeli
     üzerinde: tutar denetimleri karışık birimle anlamsız. */
  const bulgular = kokpitTutarliligi(tl);
  const dovizler = dovizBirimleri(
    contracts.map((c) => ({ pb: c.currency })), proposals.map((p) => ({ pb: p.currency })),
    transactions.map((t) => ({ pb: t.currency })), accountEntries.map((e) => ({ pb: e.currency })),
    costItems.map((c) => ({ pb: maliyetBirimi(c.contract_id) })),
  ).map((birim) => ({ birim, m: kur(birim) }))
    .filter(({ m }) => [m.salesValue, m.contractedCost, m.collections, m.paidJobCost, m.operatingExpense].some((x) => x !== 0) || m.signedContracts.length > 0);
  const dikkat = await kokpitDikkat(supabase, organizationId);

  return <div className="rpk">
    <TutarlilikUyarisi bulgular={bulgular} />
    <AnaGostergeler tl={tl} dovizler={dovizler} />
    {/* İmza tarihi eksik sözleşmeler satış tutarına girmiyor (lib/imza-olcutu); RPR-01/07 ile aynı satır. */}
    <ImzaEksikSatiri eksik={imzaTarihiEksik(contracts, donem)} />
    <div className="rpk-analiz">
      <SatisHunisi model={model} />
      <NakitHareketi tl={tl} />
    </div>
    <DikkatBolumu dikkat={dikkat} />
    <DovizTablosu dovizler={dovizler} />
  </div>;
}

/* ───────────────────────── Sunum ─────────────────────────

  YENİDEN TASARIM (10.12.2026, kurum sahibinin talimatı, RPR-00).
  Eskiden ekranda aynı ağırlıkta on kutu (her birinde "Dönem" rozeti ve
  mini grafik), altında beş özet kart vardı; satış hunisi hem "Satış
  hattı" kutularında hem aşağıdaki kartta tekrar ediyordu ve dönem
  bilgisi üç yerde (hap, künye, rozetler) yazıyordu. Yönetici satış,
  kârlılık, tahsilat ve nakdi okumak için ekranı taramak zorundaydı.

  Şimdi: dört ana gösterge → iki analiz paneli (huni · nakit) → dikkat
  gerektiren kayıtlar → döviz tablosu. HESAPLAR DEĞİŞMEDİ (model aynı,
  lib/rapor-kokpit); kaldırılan kartların (dönem yorumu, 6 aylık eğilim,
  kayıp nedenleri, kârlılık dökümü) içeriği RPR-01/RPR-02/RPR-04
  raporlarında duruyor.
*/

type Doviz = { birim: string; m: KokpitModeli };

/* Kartın döviz satırı: TRY'ye katılmayan tutarlar ayrı ve kura çevrilmeden. */
function dovizSatiri(dovizler: Doviz[], al: (m: KokpitModeli) => number) {
  const l = dovizler.map(({ birim, m }) => ({ birim, t: al(m) })).filter((x) => x.t !== 0);
  return l.length ? l.map((x) => dovizYaz(x.t, x.birim)).join(" · ") : null;
}

/** Kompakt gösterge kartı; Satış Analitiği (RPR-01) de aynı kartı kullanır. */
export function Gosterge({ ad, deger, ton, alt, ek, doviz, ikon }: { ad: string; deger: string; ton: Tone; alt: string; ek?: React.ReactNode; doviz: string | null; ikon: IkonAdi }) {
  return (
    <article className="rpk-gosterge" data-tone={ton}>
      <header><span className="rpk-gosterge-ikon" aria-hidden="true"><Icon name={ikon} size={16} /></span><h2>{ad}</h2></header>
      <strong className="rpk-tutar">{deger}</strong>
      {ek}
      <p>{alt}</p>
      {doviz ? <p className="rpk-doviz-not">Döviz ayrı: {doviz}</p> : null}
    </article>
  );
}

function AnaGostergeler({ tl, dovizler }: { tl: KokpitModeli; dovizler: Doviz[] }) {
  const imzaAdedi = tl.signedContracts.length;
  /* Satış tutarının kuralı modelde: imzalı sözleşme yoksa kazanılan
     taleplerin tahmini değeri. Etiket bu durumu söylüyor; aynı rakama
     "imzalanan sözleşme" demek yanlış olurdu. */
  const satisAlt = imzaAdedi ? `Dönemde imzalanan ${imzaAdedi} sözleşme (TRY)` : tl.salesValue ? "İmzalı sözleşme yok · kazanılan taleplerin tahmini değeri" : "Bu dönemde imzalanan sözleşme yok";
  return (
    <section className="rpk-gostergeler" aria-label="Ana göstergeler">
      <Gosterge ad="İmzalanan sözleşme tutarı" ikon="seal" ton="brand" deger={money(tl.salesValue)} alt={satisAlt} doviz={dovizSatiri(dovizler, (m) => m.salesValue)} />
      <Gosterge ad="Brüt iş kârı" ikon="chart" ton={tl.grossProfit >= 0 ? "success" : "danger"} deger={money(tl.grossProfit)}
        ek={<p className="rpk-marj">Brüt marj <b>{tl.salesValue ? percent(tl.grossMargin) : "—"}</b></p>}
        alt={`Bu sözleşmeler − iş maliyeti (${money(tl.contractedCost)})`} doviz={dovizSatiri(dovizler, (m) => m.grossProfit)} />
      <Gosterge ad="Tahsilat" ikon="wallet" ton="info" deger={money(tl.collections)} alt="Dönemde cari hesaplara giren ödeme (TRY)" doviz={dovizSatiri(dovizler, (m) => m.collections)} />
      <Gosterge ad="Net nakit hareketi" ikon="flow" ton={tl.realizedProfit >= 0 ? "success" : "danger"} deger={money(tl.realizedProfit)} alt="Tahsilat − dönemde ödenen maliyet ve gider (TRY)" doviz={dovizSatiri(dovizler, (m) => m.realizedProfit)} />
    </section>
  );
}

/*
  HUNİ: BU DÖNEMDE GELEN ADAYLARIN YOLCULUĞU. "Satış" iki kapsamda
  sayılıyor ve eskiden ikisi de yalnızca "Satış" diye yazıyordu: kutu
  dönemde kazanılan BÜTÜN satışları (önceki aylarda gelmiş adaylar
  dahil, ör. 3), huni yalnızca bu dönemin adaylarından satışa dönenleri
  (ör. "Görüşülen 4 adaydan 1 satış") sayıyordu. Etiketler artık
  kapsamı söylüyor; iki sayı da modelden, değişmeden.
*/
function SatisHunisi({ model }: { model: KokpitModeli }) {
  const { funnel, maxFunnel, transitionRates, weakestStep, incoming, reached, huniSatis, conversion, sales, kazanimTarihsiz, tekrarImzaTalep } = model;
  const bos = incoming.length === 0;
  return (
    <section className="rpk-panel" aria-labelledby="rpk-huni">
      <header className="rpk-panel-bas">
        <div><h2 id="rpk-huni">Satış hunisi</h2><p>Talebin açılış tarihine göre: dönemde açılan {incoming.length} talebin bugünkü aşaması</p></div>
        {/* Oranın paydası "Temas kurulan" basamağı (huniSatis ÷ reached). Eskiden "görüşmeden satışa dönüşüm" yazıyordu; basamağın adı "Ulaşılan"dı, iki ad aynı kümeyi anlatıyordu. */}
        <div className="rpk-panel-ozet"><b>{reached.length ? percent(conversion) : "—"}</b><span>temas kurulan talepten satışa</span></div>
      </header>
      <ol className="rpk-huni">
        {funnel.map((row, i) => {
          /* Önceki aşama boşsa geçiş oranı yok ("—"); eskiden boş dönemde "%0 geçiş" yazıyordu. */
          const gecis = i > 0 && funnel[i - 1].value > 0 ? transitionRates[i - 1] : null;
          const zayif = !bos && gecis !== null && gecis === weakestStep;
          return (
            <li key={row.label} className={zayif ? "is-zayif" : undefined}>
              <span className="rpk-huni-ad">{i === funnel.length - 1 ? "Satışa dönen" : row.label}</span>
              <span className="rpk-huni-iz" aria-hidden="true"><i style={{ width: `${row.value ? Math.max(3, (row.value / maxFunnel) * 100) : 0}%` }} /></span>
              <b className="rpk-huni-adet">{row.value}</b>
              <span className="rpk-huni-gecis" title={gecis ? `${gecis.from} → ${gecis.to}` : undefined}>
                {gecis ? <>{percent(gecis.rate)}<small>{zayif ? " en zayıf" : " geçiş"}</small></> : <small>—</small>}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="rpk-panel-not">
        {/* "Satışa dönen" iki kapsamda: huni yalnızca dönemde AÇILAN talepleri, alttaki sayı dönemde satışa dönen BÜTÜN talepleri (önceki dönemlerde açılanlar dahil) sayar. Sözleşme adedi değil talep adedi: aynı talebe iki sözleşme bir sayılır. */}
        {/* İKİ KAPSAM (10.12.2026, son kabul turu): huni talebin AÇILIŞINA göre, dönem kazanımı KAZANIM TARİHİNE (ilk imza) göre. Eskiden ikinci sayı dönemde sözleşme imzalayan her talebi sayıyordu (dönemsel müşterinin tekrar sözleşmesi dahil) ve kazanım updated_at'ten okunuyordu. */}
        {bos ? "Bu dönemde yeni talep yok; huni ilk kayıtlarla oluşur." : <>Temas kurulan {reached.length} talepten satışa dönen: <b>{huniSatis.length}</b>.</>}
        {" "}Kazanım tarihine göre dönemde kazanılan talep (ilk imza tarihi, açılış tarihinden bağımsız): <b data-kokpit="donem-kazanim">{sales}</b>.
        {tekrarImzaTalep ? <> İlk kazanımı önceki dönemde olan {tekrarImzaTalep} talep bu dönemde yeniden sözleşme imzaladı; satış tutarında var, kazanımda yok.</> : null}
        {kazanimTarihsiz ? <> Kazanım tarihi doğrulanamayan {kazanimTarihsiz} talep (imza tarihli sözleşmesi yok) hiçbir döneme yazılmadı.</> : null}
      </p>
    </section>
  );
}

/*
  NAKİT HAREKETİ TEK GRAFİKTE: şelale. Tahsilat sıfırdan yükselir, ödenen
  iş maliyeti ve genel gider ondan düşer, net nakit kalan çubuktur. Ölçek
  en düşük ve en yüksek ara toplamdan: ödemeler tahsilatı aşınca net
  çubuğu sıfırın soluna uzanır (eksi nakit, muhasebe zararı değil).
*/
function NakitHareketi({ tl }: { tl: KokpitModeli }) {
  const { collections, paidJobCost, operatingExpense, realizedProfit, realizedMargin } = tl;
  const adimlar = [
    { ad: "Tahsilat", bas: 0, son: collections, yazi: money(collections), ton: "info" },
    { ad: "Ödenen iş maliyeti", bas: collections, son: collections - paidJobCost, yazi: paidJobCost ? `−${money(paidJobCost)}` : money(0), ton: "warning" },
    { ad: "Ödenen genel gider", bas: collections - paidJobCost, son: realizedProfit, yazi: operatingExpense ? `−${money(operatingExpense)}` : money(0), ton: "warning" },
    { ad: "Net nakit hareketi", bas: 0, son: realizedProfit, yazi: money(realizedProfit), ton: realizedProfit >= 0 ? "success" : "danger", toplam: true },
  ];
  const alt = Math.min(0, ...adimlar.flatMap((a) => [a.bas, a.son]));
  const ust = Math.max(0, ...adimlar.flatMap((a) => [a.bas, a.son]));
  const aralik = ust - alt || 1;
  const yuzde = (x: number) => ((x - alt) / aralik) * 100;
  const bos = collections === 0 && paidJobCost === 0 && operatingExpense === 0;
  return (
    <section className="rpk-panel" aria-labelledby="rpk-nakit">
      <header className="rpk-panel-bas">
        <div><h2 id="rpk-nakit">Nakit hareketi</h2><p>Dönemde tahsil edilen ve ödenen · ödeme tarihine göre (TRY)</p></div>
        <div className="rpk-panel-ozet" data-tone={realizedProfit >= 0 ? "success" : "danger"}><b>{collections ? percent(realizedMargin) : "—"}</b><span>tahsilattan kalan</span></div>
      </header>
      <ol className="rpk-selale" role="img" aria-label={adimlar.map((a) => `${a.ad} ${a.yazi}`).join(", ")} style={{ ["--sifir" as string]: `${yuzde(0)}%` }}>
        {adimlar.map((a) => {
          const sol = yuzde(Math.min(a.bas, a.son));
          const en = Math.abs(yuzde(a.son) - yuzde(a.bas));
          return (
            <li key={a.ad} className={a.toplam ? "is-toplam" : undefined} data-tone={a.ton}>
              <span className="rpk-selale-ad">{a.ad}</span>
              <span className="rpk-selale-iz"><i style={{ left: `${sol}%`, width: `${bos ? 0 : Math.max(en, a.son === a.bas ? 0 : 0.8)}%` }} /></span>
              <b className="rpk-tutar-kucuk">{a.yazi}</b>
            </li>
          );
        })}
      </ol>
      <p className="rpk-panel-not">{bos ? "Bu dönemde tahsilat ya da ödeme yok." : realizedProfit >= 0 ? "Ödemeler tahsilattan karşılandı." : "Ödemeler tahsilatı aştı; bu dönemsel nakit farkıdır, muhasebe zararı değil."}</p>
    </section>
  );
}

function DikkatSutunu({ baslik, liste, tumu, bosMetin }: { baslik: string; liste: DikkatListesi; tumu: string; bosMetin: string }) {
  if (liste.durum === "yetkisiz") return null;
  return (
    <section className="rpk-dikkat-sutun" aria-label={baslik}>
      <header>
        <h3>{baslik}</h3>
        {liste.durum === "tamam" ? <span className="rpk-dikkat-sayi" data-tone={liste.toplam ? "danger" : "success"}>{liste.toplam}</span> : null}
      </header>
      {liste.durum === "hata" ? <p className="rpk-dikkat-bos">Kayıtlar yüklenemedi.</p>
        : liste.satirlar.length === 0 ? <p className="rpk-dikkat-bos">{bosMetin}</p>
        : <ul>
          {liste.satirlar.map((r) => (
            <li key={r.anahtar}>
              <Link href={r.adres} scroll={false} className="rpk-dikkat-kayit">
                <span className="rpk-dikkat-ad"><b>{r.ad}</b><small>{r.alt}</small></span>
                <span className="rpk-dikkat-tutar"><b>{r.tutar}</b><small>{r.tarih}</small></span>
              </Link>
            </li>
          ))}
        </ul>}
      {liste.durum === "tamam" && liste.toplam > liste.satirlar.length ? <Link className="rpk-dikkat-tumu" href={tumu}>Tümünü gör ({liste.toplam}) ›</Link> : null}
    </section>
  );
}

function DikkatBolumu({ dikkat }: { dikkat: Awaited<ReturnType<typeof kokpitDikkat>> }) {
  return (
    <section className="rpk-dikkat" aria-labelledby="rpk-dikkat-baslik">
      {/* Kapsam bir etiketle: bu bölüm dönem seçimiyle DEĞİŞMEZ (bugünün durumu). Eskiden yalnızca sağda soluk bir yazıydı. */}
      <header className="rpk-bolum-bas"><h2 id="rpk-dikkat-baslik">Dikkat gerektiren kayıtlar <span className="rpk-kapsam">Bugünkü durum</span></h2><span>Dönem filtresinden bağımsız</span></header>
      <div className="rpk-dikkat-izgara">
        <DikkatSutunu baslik="Gecikmiş alacaklar" liste={dikkat.alacaklar} tumu="/panel/finance/tahsilatlar?sekme=vadesi-gecen" bosMetin="Vadesi geçmiş alacak yok." />
        <DikkatSutunu baslik="Vadesi geçmiş giderler" liste={dikkat.giderler} tumu="/panel/finance/odemeler?sekme=vadesi-gecen" bosMetin="Vadesi geçmiş gider yok." />
        <DikkatSutunu baslik="İmza bekleyen sözleşmeler" liste={dikkat.sozlesmeler} tumu="/panel/crm/contracts?status=sent" bosMetin="İmza bekleyen sözleşme yok." />
      </div>
    </section>
  );
}

/* Döviz kırılımı para birimi başına TEK SATIR: eskiden her ölçüt ayrı satırdı
   (yedi satır × birim), tablo ekranın altını dolduruyordu. Tutarlar kura
   çevrilmez ve TRY toplamlarına katılmaz. */
function DovizTablosu({ dovizler }: { dovizler: Doviz[] }) {
  if (!dovizler.length) return null;
  return (
    <section className="rpk-doviz" aria-labelledby="rpk-doviz-baslik">
      <header className="rpk-bolum-bas"><h2 id="rpk-doviz-baslik">Döviz kırılımı</h2><span>TRY toplamlarına katılmaz · kura çevrilmez</span></header>
      <div className="rpk-tablo-kap">
        <table className="rpk-tablo">
          <thead><tr>
            <th scope="col">Para birimi</th><th scope="col" className="rpk-sag">İmzalanan sözleşme</th><th scope="col" className="rpk-sag">İş maliyeti</th>
            <th scope="col" className="rpk-sag">Brüt iş kârı</th><th scope="col" className="rpk-sag">Tahsilat</th><th scope="col" className="rpk-sag">Ödenen iş maliyeti</th>
            <th scope="col" className="rpk-sag">Ödenen genel gider</th><th scope="col" className="rpk-sag">Net nakit</th>
          </tr></thead>
          <tbody>
            {dovizler.map(({ birim, m }) => (
              <tr key={birim}>
                <th scope="row">{birim}</th>
                <td className="rpk-sag">{dovizYaz(m.salesValue, birim)}{m.signedContracts.length ? <small> · {m.signedContracts.length} adet</small> : null}</td>
                <td className="rpk-sag">{dovizYaz(m.contractedCost, birim)}</td>
                <td className="rpk-sag">{dovizYaz(m.grossProfit, birim)}</td>
                <td className="rpk-sag">{dovizYaz(m.collections, birim)}</td>
                <td className="rpk-sag">{dovizYaz(m.paidJobCost, birim)}</td>
                <td className="rpk-sag">{dovizYaz(m.operatingExpense, birim)}</td>
                <td className="rpk-sag" data-tone={m.realizedProfit >= 0 ? undefined : "danger"}>{dovizYaz(m.realizedProfit, birim)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
