import Link from "next/link";
import { istanbulMidnight, monthStartKey } from "@/lib/istanbul-date";
import { ayYazisi, gunYazisi } from "@/lib/rapor-donemi";
import { kimliklerle, tumSatirlar } from "@/lib/rapor-okuma";
import { satisModeli, type SatisModeli, type SatisSozlesmesi, type SatisTalebi, type SatisTeklifi } from "@/lib/rapor-satis";
import { cssVar, Icon, money, percent, TutarlilikUyarisi } from "./rapor-parcalari";
import { Gosterge } from "./kokpit-raporu";
import "./kokpit.css";
import { satisTutarliligi } from "@/lib/rapor-tutarlilik";
import type { RaporGirdisi } from "./rapor-girdisi";
import { DokumSatiri, RaporDokumu } from "./rapor-dokumu";
import { TumunuGor, ozetDisi } from "./dokum-ozeti";
import { DOKUM_SIRA_ANAHTARLARI } from "@/lib/rapor-dokum-sirasi";
import { MetinHucresi, TutarHucresi } from "../fn/liste/finans-tablosu";
import { ImzaEksikSatiri } from "./imza-eksik";
import { imzaTarihiEksik } from "@/lib/imza-olcutu";
import { birimde, dovizBirimleri, dovizKirilimi, dovizYaz, type DovizliModel, type DovizSatiri } from "@/lib/rapor-para-birimi";

/*
  SATIŞ ANALİTİĞİ (RPR-01) — sorgular.

  Karar `lib/rapor-satis.ts`'te ve testli; burada yalnızca okuma var.
  Excel rotası AYNI `satisVerisi` işlevini çağırıyor, yani dosyadaki
  sayı ekrandakiyle aynı sorgudan geliyor.

  SATIŞ ≠ TAHSİLAT. Bu rapor imzalanan sözleşmenin tutarını sayıyor,
  kasaya gireni değil; ekranda da böyle yazıyor
  (docs/RAPORLAMA-ASAMA-1.md §3.2).
*/

/*
  PENCERE: dönem ya da altı aylık eğilim, hangisi eskiyse. Kurumun
  bütün sözleşmelerini çekmek, tablo büyüdükçe yavaşlamakla kalmaz;
  PostgREST'in satır tavanına çarpıldığı gün satış toplamı SESSİZCE
  eksilirdi (AGENTS.md "Rakam denetimi"). Okuma yine sayfalanıyor —
  pencere içinde bile bin satır aşılabilir.
*/
/* Döviz satırlarının ölçüt adları (Excel "Döviz" sekmesi + ekrandaki tablo): kartlarla AYNI ad. Eskiden "Satış tutarı" / "Verilen teklif"ti. */
const DOVIZ_SATIS = "İmzalanan sözleşme tutarı";
const DOVIZ_TEKLIF = "Gönderilen teklif";

export async function satisVerisi({ supabase, organizationId, donem }: RaporGirdisi): Promise<DovizliModel<SatisModeli>> {
  const [sonYil, sonAy] = donem.endKey.split("-").map(Number);
  const egilimBasi = monthStartKey(sonYil, sonAy - 5);
  const pencereGunu = donem.startKey < egilimBasi ? donem.startKey : egilimBasi;
  const pencereBasi = istanbulMidnight(pencereGunu).toISOString();
  const donemBasi = istanbulMidnight(donem.startKey).toISOString();

  const [sozlesmeler, teklifler] = await Promise.all([
    tumSatirlar<SatisSozlesmesi & { currency: string | null }>("sözleşmeler", (bas, son) =>
      supabase.from("crm_contracts")
        .select("id,contract_no,title,amount,currency,status,signed_at,created_at,opportunity_id")
        .eq("organization_id", organizationId)
        /* İmza anı ya da oluşturulma anı pencerede: ikisi de
           pencereden eski olan bir sözleşme hiçbir hesaba giremez. */
        .or(`signed_at.gte.${pencereBasi},created_at.gte.${pencereBasi}`)
        .order("id")
        .range(bas, son)),
    tumSatirlar<SatisTeklifi & { currency: string | null }>("teklifler", (bas, son) =>
      supabase.from("crm_proposals")
        /* `archive_reason` ŞART: kabul edilen teklifin status'ü
           'archived' oluyor, gerçek durum burada (lib/teklif-durumu). */
        .select("id,root_proposal_id,amount,currency,status,archive_reason,sent_at")
        .eq("organization_id", organizationId)
        /* Teklif yalnızca DÖNEM için sayılıyor (eğilim serisi satıştan
           çiziliyor), o yüzden pencere dönemin başı. */
        .gte("sent_at", donemBasi)
        .order("id")
        .range(bas, son)),
  ]);

  /*
    TALEPLER KİMLİKLE OKUNUYOR, pencereyle değil: sekiz ay önce gelen
    aday bu ay imzalanabiliyor. Pencereyle okumak o talebi
    getirmezdi ve satış hiçbir personele yazılmazdı — kırılım sessizce
    eksilirdi.
  */
  const talepKimlikleri = sozlesmeler.map((s) => s.opportunity_id).filter((id): id is string => Boolean(id));
  const talepSatirlari = await kimliklerle<{ id: string; assigned_employee_id: string | null; customer_name: string; request_details: { service_type?: unknown } | null }>(
    "talepler",
    talepKimlikleri,
    (parca) => supabase.from("crm_opportunities")
      .select("id,assigned_employee_id,customer_name,request_details")
      .eq("organization_id", organizationId)
      .in("id", parca),
  );

  const talepler = new Map<string, SatisTalebi>(talepSatirlari.map((t) => [t.id, {
    assigned_employee_id: t.assigned_employee_id,
    customer_name: t.customer_name,
    /* Hizmet türü JSON içinde serbest metin; sayı ya da nesne gelirse
       "belirtilmemiş" sayılıyor (docs/RAPORLAMA-ASAMA-1.md §2.2). */
    service_type: typeof t.request_details?.service_type === "string" ? t.request_details.service_type : null,
  }]));

  const personelSatirlari = await kimliklerle<{ id: string; full_name: string }>(
    "personel",
    [...talepler.values()].map((t) => t.assigned_employee_id).filter((id): id is string => Boolean(id)),
    (parca) => supabase.from("hr_employees")
      .select("id,full_name")
      .eq("organization_id", organizationId)
      .in("id", parca),
  );
  const personelAdi = new Map(personelSatirlari.map((p) => [p.id, p.full_name]));

  /* Para birimi (09.12.2026, lib/rapor-para-birimi): model TRY kayıtlarıyla;
     her döviz için aynı model ayrıca kurulur, tutarlar "Döviz" bölümünde.
     Eskiden USD sözleşme satış tutarına ₺ olarak karışıyordu. */
  const kur = (birim: string) => satisModeli({
    donem, talepler, personelAdi,
    sozlesmeler: birimde(sozlesmeler, (s) => s.currency, birim),
    teklifler: birimde(teklifler, (t) => t.currency, birim),
  });
  const doviz = dovizKirilimi(
    dovizBirimleri(sozlesmeler.map((s) => ({ pb: s.currency })), teklifler.map((t) => ({ pb: t.currency }))),
    kur,
    (m) => [
      { olcut: DOVIZ_SATIS, adet: m.adet, tutar: m.toplam },
      { olcut: DOVIZ_TEKLIF, adet: m.teklifAdet, tutar: m.teklifTutari },
    ],
  );
  /* İmza tarihi eksik olanlar tüm para birimlerinden, toplamların dışında (lib/imza-olcutu). */
  return { ...kur("TRY"), doviz, imzaEksik: imzaTarihiEksik(sozlesmeler, donem) };
}

export async function SatisRaporu(girdi: RaporGirdisi) {
  const { supabase, organizationId, donem } = girdi;
  const m = await satisVerisi({ supabase, organizationId, donem });
  /* Raporun kendi toplamları birbirini tutuyor mu (lib/rapor-tutarlilik).
     Normal şartlarda boş; dolduğu gün ekran bunu söylüyor. */
  const bulgular = satisTutarliligi(m);
  const enYuksekAy = Math.max(1, ...m.aylik.map((a) => a.tutar));
  const dovizler = dovizOzeti(m.doviz);
  const dovizSatis = dovizler.filter((d) => d.tutar).map((d) => dovizYaz(d.tutar, d.birim)).join(" · ") || null;
  const dovizAdet = dovizler.filter((d) => d.adet).map((d) => `${d.adet} ${d.birim} sözleşme`).join(" · ") || null;
  const ilkAy = m.aylik[0]?.ay, sonAy = m.aylik[m.aylik.length - 1]?.ay;

  /*
    YENİDEN DÜZEN (10.12.2026, Yönetici Kokpiti yerleşimi RPR-01'e).
    Eskiden beş kutu (her birinde "Dönem" rozeti ve mini grafik) vardı;
    "Verilen teklif" ile "Teklif → satış" ayrı kutulardı ve aylık seri üç
    yerde (iki kutunun grafiği + panel) çiziliyordu. Şimdi dört kompakt
    kart; teklif adetleri dönüşüm kartında, aylık seri tek panelde.

    ORTALAMA AYNI KÜMEDEN: tutar, adet ve ortalama aynı TRY sözleşmelerinden
    (satisModeli → satislar; ortalama = toplam ÷ adet). Döviz sözleşmeler
    TRY adedine de tutarına da girmez; her döviz kendi tutarı ve adediyle
    aşağıdaki tabloda, ortalaması kendi biriminde.
  */
  /* Aynı döküm iki yerde (10.12.2026, dokum-ozeti.tsx): ekranda ilk 5, çekmecede dönemin ilk onu. */
  const buyukDokumu = (ozet: boolean) => (
    <RaporDokumu
      ozet={ozet}
      tablo="rapor_satis_buyuk"
      girdi={girdi}
      kayitlar={m.enBuyuk}
      siraAnahtarlari={DOKUM_SIRA_ANAHTARLARI.rapor_satis_buyuk}
      satir={(x, gorunen) => {
        /* Rapordan KAYDA geçiş: sözleşme detayına gidiyor. Rakamı görüp
           "hangi sözleşmeydi" diye aramak zorunda kalmak, raporu yarım bırakmaktı. */
        const ac = { etiket: "Sözleşmeyi aç", href: `/panel/crm/contracts/${x.id}` };
        return <DokumSatiri id={x.id} gorunen={gorunen} ac={ac} baslik={x.no} konu={x.baslik}
          alt={[x.musteri, gunYazisi(x.gun)]} isaretler={[{ metin: money(x.tutar), ton: "guclu" }]}
          hucreler={{
            sozlesme: <td data-label="Sözleşme"><Link className="crm-row-link" href={ac.href}><span className="crm-table-title">{x.no}</span></Link><span className="crm-table-sub">{x.baslik}</span></td>,
            musteri: <MetinHucresi etiket="Müşteri">{x.musteri}</MetinHucresi>,
            imza: <MetinHucresi etiket="İmza tarihi">{gunYazisi(x.gun)}</MetinHucresi>,
            tutar: <TutarHucresi etiket="Tutar" guclu>{money(x.tutar)}</TutarHucresi>,
          }} />;
      }}
    />
  );
  return <div className="rpk">
    <TutarlilikUyarisi bulgular={bulgular} />

    <section className="rpk-gostergeler" aria-label="Ana göstergeler">
      {/* ETİKET DENETİMİ (10.12.2026): üç kart aynı kayıt kümesi — dönemde İMZA tarihi düşen TRY sözleşmeler (satisModeli → satislar).
          "Ortalama sözleşme tutarı" → "Sözleşme başına ortalama tutar"; "Tekliften satışa dönüşüm" yalnızca kabul edilen teklifi
          ölçüyordu (kabul ÷ dönemde gönderilen; sözleşme imzasına bakmaz), adı "Teklif kabul oranı" oldu. */}
      <Gosterge ad="İmzalanan sözleşme tutarı" ikon="seal" ton="success" deger={money(m.toplam)} alt="Dönemde imzalanan · TRY · tahsilat değil" doviz={dovizSatis} />
      <Gosterge ad="İmzalanan sözleşme adedi" ikon="doc" ton="brand" deger={String(m.adet)}
        alt="Dönemde imzalanan · TRY" doviz={dovizAdet} />
      <Gosterge ad="Sözleşme başına ortalama tutar" ikon="chart" ton="gold" deger={m.adet ? money(m.ortalama) : "—"} alt={m.adet ? `${money(m.toplam)} ÷ ${m.adet} sözleşme (aynı TRY kümesi)` : "Dönemde imzalanan TRY sözleşme yok"} doviz={null} />
      <Gosterge ad="Teklif kabul oranı" ikon="spark" ton="info" deger={m.donusum === null ? "—" : percent(m.donusum)}
        ek={<p className="rpk-marj">Gönderilen <b>{m.teklifAdet}</b> teklif · kabul edilen <b>{m.kabulAdet}</b></p>}
        alt={m.donusum === null ? "Dönemde müşteriye teklif gönderilmedi" : "Payda: dönemde gönderilen · revizyonlar tek (TRY)"} doviz={null} />
    </section>
    <ImzaEksikSatiri eksik={m.imzaEksik} />

    <section className="rpk-panel" aria-labelledby="rps-aylik">
      <header className="rpk-panel-bas">
        <div><h2 id="rps-aylik">Aylara göre satış</h2><p>{ilkAy && sonAy ? `${ayYazisi(ilkAy)} – ${ayYazisi(sonAy)} · dönem bitişinden geriye altı ay · imza tarihine göre (TRY)` : "Son altı ay"}</p></div>
        <div className="rpk-panel-ozet"><b>{money(m.aylik.reduce((t, a) => t + a.tutar, 0))}</b><span>{m.aylik.reduce((t, a) => t + a.adet, 0)} sözleşme · 6 ay</span></div>
      </header>
      {m.aylik.some((a) => a.tutar > 0) ? (
        <div className="rapor-aylik rps-aylik" role="img" aria-label={`Aylık satış: ${m.aylik.map((a) => `${ayYazisi(a.ay)} ${money(a.tutar)}, ${a.adet} sözleşme`).join("; ")}`}>
          {m.aylik.map((a, i) => <div key={a.ay} className={`rapor-aylik-sutun${i === m.aylik.length - 1 ? " is-current" : ""}`}>
            <span className="rps-aylik-tutar">{a.tutar ? money(a.tutar) : "—"}</span>
            <div className="rapor-aylik-cubuk"><i style={cssVar("--h", `${a.tutar ? Math.max(3, (a.tutar / enYuksekAy) * 100) : 0}%`)} /></div>
            <b>{a.etiket} {a.ay.slice(0, 4)}</b>
            <small>{a.adet} sözleşme</small>
          </div>)}
        </div>
      ) : <p className="rpt-empty-note">{ilkAy && sonAy ? `${ayYazisi(ilkAy)} – ${ayYazisi(sonAy)} arasında imzalanmış TRY sözleşme yok.` : "Son altı ayda imzalanmış sözleşme yok."}</p>}
    </section>

    <div className="rapor-ikili rps-ikili">
      <Kirilim
        girdi={girdi}
        anahtar="satis_personel"
        baslik="Personele göre satış"
        altyazi={m.atanmamisAdet ? `${m.atanmamisAdet} satışın talebi bir personele atanmamış` : "Satış, talebin atandığı personele yazılır"}
        birimBasligi="Personel"
        satirlar={m.personel}
        bos="Dönemde satış yok."
      />
      <Kirilim
        girdi={girdi}
        anahtar="satis_hizmet"
        baslik="Hizmet türüne göre satış"
        altyazi="Tür talep kaydındaki serbest metinden; yazım farkları birleştirilir"
        birimBasligi="Hizmet türü"
        satirlar={m.hizmet}
        bos="Dönemde satış yok."
      />
    </div>

    <section className="rapor-blok">
      <div className="rapor-blok-bas"><h3>En büyük satışlar</h3><span>Dönemin ilk on sözleşmesi</span></div>
      {m.enBuyuk.length ? (
        <>
          {buyukDokumu(true)}
          <TumunuGor girdi={girdi} anahtar="satis_buyuk" adet={m.enBuyuk.length} baslik="En büyük satışlar" birim="sözleşme" tam={() => buyukDokumu(false)} />
        </>
      ) : <p className="rpt-empty-note">Bu dönemde imzalanmış sözleşme yok.</p>}
    </section>

    <DovizTablosu dovizler={dovizler} />

    {/* KPI tanımı: "satış" ile "tahsilat" aynı sanılırsa rapor doğru sayıyı yanlış soruya cevap olarak verir. */}
    <p className="rapor-tanim">
      <Icon name="alert" size={15} />
      <span>
        Bu rapor <b>satışı</b> sayar: sözleşmenin imzalandığı andaki tutar.
        Kasaya giren para <b>Tahsilat ve Alacak</b> raporunda; muhasebesel gelir <b>Finansal Performans</b>’ta.
      </span>
    </p>
  </div>;
}


type DovizOzeti = { birim: string; tutar: number; adet: number; teklifAdet: number; teklifTutari: number };
/* Excel'in "Döviz" sekmesi satırlarından (ölçüt × birim) ekranın birim başına tek satırı. */
function dovizOzeti(satirlar: readonly DovizSatiri[] | undefined): DovizOzeti[] {
  const harita = new Map<string, DovizOzeti>();
  for (const s of satirlar ?? []) {
    const d = harita.get(s.paraBirimi) ?? { birim: s.paraBirimi, tutar: 0, adet: 0, teklifAdet: 0, teklifTutari: 0 };
    if (s.olcut === DOVIZ_SATIS) { d.tutar = s.tutar ?? 0; d.adet = s.adet ?? 0; }
    if (s.olcut === DOVIZ_TEKLIF) { d.teklifTutari = s.tutar ?? 0; d.teklifAdet = s.adet ?? 0; }
    harita.set(s.paraBirimi, d);
  }
  return [...harita.values()];
}

/* Döviz kırılımı birim başına TEK SATIR; ortalama her birimin kendi tutarı ÷ kendi adedi. */
function DovizTablosu({ dovizler }: { dovizler: DovizOzeti[] }) {
  if (!dovizler.length) return null;
  return (
    <section className="rpk-doviz" aria-labelledby="rps-doviz">
      <header className="rpk-bolum-bas"><h2 id="rps-doviz">Döviz kırılımı</h2><span>TRY toplamlarına katılmaz · kura çevrilmez</span></header>
      <div className="rpk-tablo-kap">
        <table className="rpk-tablo">
          <thead><tr>
            <th scope="col">Para birimi</th><th scope="col" className="rpk-sag">İmzalanan sözleşme tutarı</th><th scope="col" className="rpk-sag">Adet</th>
            <th scope="col" className="rpk-sag">Sözleşme başına ortalama</th><th scope="col" className="rpk-sag">Gönderilen teklif</th><th scope="col" className="rpk-sag">Gönderilen teklif tutarı</th>
          </tr></thead>
          <tbody>
            {dovizler.map((d) => (
              <tr key={d.birim}>
                <th scope="row">{d.birim}</th>
                <td className="rpk-sag">{dovizYaz(d.tutar, d.birim)}</td>
                <td className="rpk-sag">{d.adet}</td>
                <td className="rpk-sag">{d.adet ? dovizYaz(Math.round(d.tutar / d.adet), d.birim) : "—"}</td>
                <td className="rpk-sag">{d.teklifAdet}</td>
                <td className="rpk-sag">{dovizYaz(d.teklifTutari, d.birim)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Pay çubuklu kırılım tablosu; iki kırılım da aynı biçimde. Uzunsa ekranda ilk 5 (dokum-ozeti.tsx), tamamı çekmecede ve baskıda. */
function Kirilim({
  girdi, anahtar, baslik, altyazi, birimBasligi, satirlar, bos,
}: {
  girdi: RaporGirdisi;
  anahtar: string;
  baslik: string;
  altyazi: string;
  birimBasligi: string;
  satirlar: { ad: string; adet: number; tutar: number; pay: number | null }[];
  bos: string;
}) {
  const tablo = (ozet: boolean) => (
    <div className="rpt-table-wrap">
      <table className="rpt-table">
        {/* "Pay" TUTAR payıdır (satır tutarı ÷ dönem toplamı); eskiden başlık adet mi tutar mı söylemiyordu. */}
        <thead><tr><th>{birimBasligi}</th><th className="rpt-money">Tutar</th><th className="rpt-money">Adet</th><th>Tutar payı</th></tr></thead>
        <tbody>
          {satirlar.map((k, i) => <tr key={k.ad} className={ozet ? ozetDisi(i) : undefined}>
            <th scope="row"><b>{k.ad}</b></th>
            <td className="rpt-money">{money(k.tutar)}</td>
            <td className="rpt-money">{k.adet}</td>
            <td className="rapor-pay">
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
        <TumunuGor girdi={girdi} anahtar={anahtar} adet={satirlar.length} baslik={baslik} birim="satır" tam={() => tablo(false)} />
      </> : <p className="rpt-empty-note">{bos}</p>}
    </section>
  );
}
