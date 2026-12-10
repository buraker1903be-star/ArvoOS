import Link from "next/link";
import { monthStartKey, todayInIstanbul } from "@/lib/istanbul-date";
import { ayYazisi, gunYazisi } from "@/lib/rapor-donemi";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { tahsilatModeli, takvimEtiketi, YAKLASAN_GUN, type ListeVadesiGecen, type TahsilatCarisi, type TahsilatHareketi, type TahsilatModeli } from "@/lib/rapor-tahsilat";
import { buildAccountBalances, netTahsilatToplamdan, type CariToplam } from "../account-balances";
import { cssVar, Icon, money, TutarlilikUyarisi } from "./rapor-parcalari";
import { Gosterge } from "./kokpit-raporu";
import "./kokpit.css";
import { alacaklariKur, finansVerisi, gecikenAlacaklar } from "@/lib/finans/veri";
import { musteriAdresi, tahsilatAdresi } from "../fn/adresler";
import { tahsilatTutarliligi } from "@/lib/rapor-tutarlilik";
import type { RaporGirdisi } from "./rapor-girdisi";
import { DokumSatiri, RaporDokumu } from "./rapor-dokumu";
import { TumunuGor } from "./dokum-ozeti";
import { DOKUM_SIRA_ANAHTARLARI } from "@/lib/rapor-dokum-sirasi";
import { TutarHucresi } from "../fn/liste/finans-tablosu";
import { DurumEtiketi } from "../../components/ui";
import { birimde, dovizBirimleri, dovizKirilimi, dovizYaz, ESAS_PARA_BIRIMI, paraBirimi, type DovizliModel, type DovizSatiri } from "@/lib/rapor-para-birimi";
import type { DagitilacakTaksit } from "@/lib/taksit-dagitimi";

/*
  TAHSİLAT VE ALACAK (RPR-03) — sorgular.

  Karar `lib/rapor-tahsilat.ts`'te ve testli; burada okuma var.
  BAKİYE KURALI BURADA DA YAZILMIYOR: `buildAccountBalances`
  (finance/account-balances.ts) tek kaynak — Cari Hesaplar sekmesi ve
  Finans genel bakış aynı işlevi çağırıyor. Raporun kendi bakiye
  hesabını yazması, aynı müşteri için üç ekranda üç ayrı rakam
  demekti.
*/

/** Bakiye ve taksit kalanı aynı kümeden bakıyor (genel bakışla aynı). */
const IMZALI = ["signed", "completed"] as const;

type CariSatiri = { id: string; name: string } & CariToplam;
type SozlesmeSatiri = { id: string; party_id: string | null; amount: number; currency: string | null; payment_plan_id: string | null };

/* Döviz bölümünün ölçüt adları: ekran tablosu bu adlarla eşleşiyor, Excel'in Döviz sekmesi de aynı adları yazıyor. */
export const DOVIZ_OLCUT = {
  /* 10.12.2026 (son kabul): üç ad ekranda, Excel'de ve RPR-04'te aynı: Brüt tahsilat − İade = Net tahsilat.
     Eskiden kart "Dönem tahsilatı", Excel "Dönem net tahsilatı", RPR-04 "Fiilî tahsilat (net)" diyordu; aynı rakama üç ad. */
  tahsilat: "Brüt tahsilat",
  iade: "İade",
  acik: "Güncel açık alacak",
  gecikmis: "Vadesi geçmiş taksitler",
  gelecek: "Gelecek ay beklenen tahsilat",
} as const;
type TaksitSatiri = DagitilacakTaksit & { payment_plan_id: string; installment_no: number };

export async function tahsilatVerisi({ supabase, organizationId, donem }: RaporGirdisi): Promise<DovizliModel<TahsilatModeli>> {
  const bugun = todayInIstanbul();
  /*
    HAREKET PENCERESİ: dönem ya da altı aylık seri, hangisi eskiyse.
    Defter hiç küçülmüyor; tamamını çekmek PostgREST'in satır
    tavanına çarptığı gün tahsilat rakamını SESSİZCE eksiltirdi.
  */
  const [sonYil, sonAy] = donem.endKey.split("-").map(Number);
  const seriBasi = monthStartKey(sonYil, sonAy - 5);
  const pencereGunu = donem.startKey < seriBasi ? donem.startKey : seriBasi;

  const [cariSatirlari, sozlesmeler, taksitler, hareketler] = await Promise.all([
    /* Cariler TOPLAMLARIYLA (cari_liste görünümü): her carinin bütün
       hareketlerini dört toplam için taşımak, defter büyüdükçe en
       pahalı okuma oluyor. */
    tumSatirlar<CariSatiri>("cari hesaplar", (bas, son) =>
      supabase.from("cari_liste")
        .select("id,name,defter_borc,ek_hizmet,tahsilat,iade")
        .eq("organization_id", organizationId)
        .eq("is_active", true)
        .in("party_type", ["customer", "both"])
        .order("id")
        .range(bas, son)),
    tumSatirlar<SozlesmeSatiri>("sözleşmeler", (bas, son) =>
      supabase.from("crm_contracts")
        .select("id,party_id,amount,currency,payment_plan_id")
        .eq("organization_id", organizationId)
        .in("status", [...IMZALI])
        .order("id")
        .range(bas, son)),
    /*
      TAKSİTLER TÜM ZAMANLAR ve bu bilerek: taksit merdiveni bir
      DURUM, dönem değil. Pencereyle daraltmak, vadesi geçmiş eski
      taksitleri alacaktan düşürüp borcu olduğundan küçük
      gösterirdi (AGENTS.md "Her sınırsız okuma hata değil").
    */
    tumSatirlar<TaksitSatiri>("ödeme taksitleri", (bas, son) =>
      supabase.from("payment_installments")
        .select("id,payment_plan_id,installment_no,due_date,amount,status")
        .eq("organization_id", organizationId)
        .order("id")
        .range(bas, son)),
    tumSatirlar<TahsilatHareketi & { currency: string | null }>("cari hareketleri", (bas, son) =>
      supabase.from("account_entries")
        .select("entry_type,source_type,amount,currency,transaction_date")
        .eq("organization_id", organizationId)
        .gte("transaction_date", pencereGunu)
        .order("id")
        .range(bas, son)),
  ]);

  /* Para birimi (09.12.2026, lib/rapor-para-birimi). Carinin para birimi İMZALI
     sözleşmelerinden: sözleşmesi yoksa TRY (ek hizmet ve düzeltme varsayılanı),
     tek para birimindeyse o. Bakiyeler cari_liste toplamlarından geldiği ve görünüm
     para birimini ayırmadığı için BİRDEN ÇOK para biriminde sözleşmesi olan cari
     ayrıştırılamaz: hiçbir toplama katılmaz, döviz bölümünde adıyla sayılır.
     Hareketler (dönem tahsilatı, iade, seri) kendi para birimiyle. Eskiden USD
     sözleşmenin borcu ve tahsilatı TRY açık alacağına ₺ olarak karışıyordu. */
  const sozlesmeBirimleri = new Map<string, Set<string>>();
  for (const s of sozlesmeler) {
    if (!s.party_id) continue;
    const set = sozlesmeBirimleri.get(s.party_id) ?? new Set<string>();
    set.add(paraBirimi(s.currency));
    sozlesmeBirimleri.set(s.party_id, set);
  }
  const cariBirimi = (id: string): string | null => {
    const set = sozlesmeBirimleri.get(id);
    if (!set || set.size === 0) return ESAS_PARA_BIRIMI;
    return set.size === 1 ? [...set][0] : null;
  };
  const karisik = cariSatirlari.filter((c) => cariBirimi(c.id) === null);

  /*
    TAHSİLATLAR → VADESİ GEÇEN KARŞILAŞTIRMASI (10.12.2026). Liste alacak
    kalemlerini aynı kuralla kuruyor (lib/finans/veri → alacaklariKur);
    burada aynı işlev aynı istemciyle çağrılıyor ki karttaki "Vadesi geçmiş
    taksitler" ile listenin daha geniş toplamı arasındaki fark kalem türüyle
    söylenebilsin. Okunamazsa karşılaştırma gösterilmiyor (rapor düşmüyor);
    "fark yok" denmiyor.
  */
  let listeVadesiGecen: ListeVadesiGecen | null = null;
  try {
    const v = await finansVerisi({ supabase, membership: { organization_id: organizationId } });
    const bos = () => ({ tutar: 0, adet: 0 });
    const l: ListeVadesiGecen = { tutar: 0, adet: 0, taksit: bos(), plansiz: bos(), ekHizmet: bos(), borc: bos() };
    for (const a of gecikenAlacaklar(alacaklariKur(v)).filter((x) => x.paraBirimi === ESAS_PARA_BIRIMI)) {
      const kova = a.tur === "taksit" ? l.taksit : a.tur === "plansiz" ? l.plansiz : a.tur === "ek_hizmet" ? l.ekHizmet : l.borc;
      kova.tutar += a.kalan; kova.adet += 1;
      l.tutar += a.kalan; l.adet += 1;
    }
    listeVadesiGecen = l;
  } catch (hata) {
    // hata-tamam: karşılaştırma yardımcı bilgi; okunamazsa satır gizlenir, ana göstergeler kendi okumalarından geliyor.
    console.error("RPR-03 Tahsilatlar karşılaştırması okunamadı", hata);
  }

  const kur = (birim: string) => {
    const soz = birimde(sozlesmeler, (s) => s.currency, birim);
    const { accounts } = buildAccountBalances(cariSatirlari.filter((c) => cariBirimi(c.id) === birim), soz);

    /* Taksit yalnızca İMZALI sözleşmenin planından sayılıyor: taslak
       sözleşmenin planı henüz bir alacak değil. */
    const planinCarisi = new Map<string, string>();
    for (const s of soz) if (s.payment_plan_id && s.party_id) planinCarisi.set(s.payment_plan_id, s.party_id);

    const cariTaksitleri = new Map<string, DagitilacakTaksit[]>();
    for (const t of taksitler) {
      const cariId = planinCarisi.get(t.payment_plan_id);
      if (!cariId) continue;
      const liste = cariTaksitleri.get(cariId);
      if (liste) liste.push(t);
      else cariTaksitleri.set(cariId, [t]);
    }

    /* Tek imzalı sözleşmesi olan müşterinin satırı alacak detayını açar; birden çoksa hangisi olduğu belli değil → müşteri ekstresi. */
    const cariSozlesmeleri = new Map<string, string[]>();
    for (const s of soz) if (s.party_id) cariSozlesmeleri.set(s.party_id, [...(cariSozlesmeleri.get(s.party_id) ?? []), s.id]);
    const cariler: TahsilatCarisi[] = accounts.map((a) => ({
      id: a.id,
      ad: a.name?.trim() || "Adsız müşteri",
      bakiye: a.balance,
      netTahsilat: netTahsilatToplamdan(a),
      taksitler: cariTaksitleri.get(a.id) ?? [],
      sozlesmeId: cariSozlesmeleri.get(a.id)?.length === 1 ? cariSozlesmeleri.get(a.id)![0] : null,
    }));

    return tahsilatModeli({
      donem, bugun, hareketler: birimde(hareketler, (h) => h.currency, birim), cariler,
      listeVadesiGecen: birim === ESAS_PARA_BIRIMI ? listeVadesiGecen : null,
    });
  };

  const doviz: DovizSatiri[] = dovizKirilimi(
    dovizBirimleri(sozlesmeler.map((s) => ({ pb: s.currency })), hareketler.map((h) => ({ pb: h.currency }))),
    kur,
    (m) => [
      { olcut: DOVIZ_OLCUT.tahsilat, adet: m.donemAdet, tutar: m.donemTahsilat },
      { olcut: DOVIZ_OLCUT.iade, adet: null, tutar: m.donemIade },
      { olcut: DOVIZ_OLCUT.acik, adet: m.musteriler.length, tutar: m.acikBakiye },
      { olcut: DOVIZ_OLCUT.gecikmis, adet: m.gecikmisAdet, tutar: m.gecikmisKalan },
      { olcut: DOVIZ_OLCUT.gelecek, adet: m.onumuzdekiAy?.adet ?? 0, tutar: m.onumuzdekiAy?.tutar ?? 0 },
    ],
  );
  if (karisik.length) {
    doviz.push({
      olcut: "Ayrıştırılamayan cari", paraBirimi: "Karışık", adet: karisik.length, tutar: null,
      not: `Birden çok para biriminde sözleşmesi var; bakiyesi hiçbir toplama katılmadı: ${karisik.map((c) => c.name).join(", ")}`,
    });
  }
  return { ...kur(ESAS_PARA_BIRIMI), doviz };
}

export async function TahsilatRaporu(girdi: RaporGirdisi) {
  const { supabase, organizationId, donem } = girdi;
  const m = await tahsilatVerisi({ supabase, organizationId, donem });
  /* Raporun kendi toplamları birbirini tutuyor mu (lib/rapor-tutarlilik).
     Normal şartlarda boş; dolduğu gün ekran bunu söylüyor. */
  const bulgular = tahsilatTutarliligi(m);
  const aylar = m.takvim.filter((a) => a.tur === "ay");
  const enYuksekAy = Math.max(1, ...aylar.map((a) => a.tutar));
  const gecmis = m.takvim.find((a) => a.tur === "gecmis") ?? null;
  const vadesiz = m.takvim.find((a) => a.tur === "vadesiz") ?? null;
  const takvim12 = aylar.reduce((t, a) => t + a.tutar, 0);
  const takvimAdet = aylar.reduce((t, a) => t + a.adet, 0);
  const dovizler = dovizOzeti(m.doviz);
  const dovizYazisi = (al: (d: DovizOzeti) => number) => dovizler.filter((d) => al(d)).map((d) => dovizYaz(al(d), d.birim)).join(" · ") || null;
  const sonrakiAy = m.onumuzdekiAy ? ayYazisi(m.onumuzdekiAy.ay) : "Sonraki ay";
  const lv = m.listeVadesiGecen;

  /*
    YENİDEN DÜZEN (10.12.2026, ilk üç raporun yerleşimi RPR-03'e).
    Eskiden beş kutu (her birinde mini grafik ve "Dönem/Şimdi" rozeti),
    "Planı olmayan alacak" ayrı bir kutuydu, aylık takvim hem kutuda hem
    panelde çiziliyordu; altında uzun bir tanım bandı ve "Dönemin dengesi"
    listesi aynı sayıları cümleyle tekrarlıyordu. Şimdi dört kompakt kart;
    planlı/plansız kırılımı açık alacak kartında ve yan panelde, takvim tek
    panelde, gecikmiş taksitler aylara dağıtılmadan ayrı satırda.

    DÖNEM ↔ GÜNCEL DURUM: yalnızca "Dönem tahsilatı" seçili aralığa bakar.
    Açık alacak ve vadesi geçmiş taksitler BUGÜNÜN durumu, gelecek ay kartı
    bugüne göre sonraki takvim ayı; dönem değişince değişmezler ve bunu
    kendi alt metinleri söylüyor. Hesaplar değişmedi (lib/rapor-tahsilat).
  */
  /* Aynı döküm iki yerde: ekranda ilk 5 (ozet), çekmecede 20'nin tamamı. Satır, bağlantı ve dişli ikisinde de aynı. */
  const musteriDokumu = (ozet: boolean) => (
    <RaporDokumu
      ozet={ozet}
      tablo="rapor_tahsilat_musteri"
      girdi={girdi}
      kayitlar={m.musteriler}
      siraAnahtarlari={DOKUM_SIRA_ANAHTARLARI.rapor_tahsilat_musteri}
      satir={(x, gorunen) => {
        /* KAYIT AÇILIŞI (10.12.2026): müşteri ve alacak detayı BU SAYFADA ortak çekmecede açılır (lib/arayuz/kayit-acilisi →
           kayit_ac; panelin kayıt gezinmesi bağlantıyı yakalıyor). Kapanınca dönem, kaydırma ve odak yerinde kalır.
           Eskiden Finans → Müşteriler sayfasına gidiliyordu. Tek imzalı sözleşmesi olan müşteride satır alacak detayını açar. */
        const ac = x.sozlesmeId
          ? { etiket: "Alacağı aç", href: tahsilatAdresi({ sekme: "acik", alacak: x.sozlesmeId }) }
          : { etiket: "Müşteriyi aç", href: musteriAdresi(x.id, "ekstre") };
        const eski = x.enEskiVade ? `En eski geçmiş vade ${gunYazisi(x.enEskiVade)}` : null;
        return <DokumSatiri id={x.id} gorunen={gorunen} ac={ac} baslik={x.ad} konu="Açık bakiye" cariId={x.id}
          alt={[eski]} durum={x.gecikmis ? { etiket: "Gecikmiş", ton: "danger" } : null}
          isaretler={[{ metin: `Bakiye ${money(x.bakiye)}`, ton: "guclu" }, x.gecikmis ? { metin: `${money(x.gecikmis)} gecikmiş`, ton: "tehlike" } : null, x.yaklasan ? { metin: `${money(x.yaklasan)} yaklaşan`, ton: "sessiz" } : null]}
          hucreler={{
            musteri: <td data-label="Müşteri"><Link className="crm-row-link" href={ac.href} scroll={false}><span className="crm-table-title">{x.ad}</span></Link>{eski ? <span className="crm-table-sub">{eski}</span> : null}</td>,
            acik: <TutarHucresi etiket="Açık bakiye" guclu>{money(x.bakiye)}</TutarHucresi>,
            geciken: <TutarHucresi etiket="Vadesi geçmiş taksit">{x.gecikmis ? <DurumEtiketi ton="danger">{money(x.gecikmis)}</DurumEtiketi> : "—"}</TutarHucresi>,
            yaklasan: <TutarHucresi etiket={`Yaklaşan (${YAKLASAN_GUN} gün)`}>{x.yaklasan ? money(x.yaklasan) : "—"}</TutarHucresi>,
          }} />;
      }}
    />
  );
  return <div className="rpk">
    <TutarlilikUyarisi bulgular={bulgular} />

    <section className="rpk-gostergeler" aria-label="Ana göstergeler">
      <Gosterge ad="Brüt tahsilat" ikon="wallet" ton="success" deger={money(m.donemTahsilat)}
        ek={<p className="rpk-marj" data-tahsilat="net">İade <b>{money(m.donemIade)}</b> · Net tahsilat <b>{money(m.donemNet)}</b></p>}
        alt={`Seçili dönemde gerçekleşen · ${m.donemAdet} kayıt · TRY`} doviz={dovizYazisi((d) => d.tahsilat)} />
      <Gosterge ad="Güncel açık alacak" ikon="briefcase" ton="brand" deger={money(m.acikBakiye)}
        ek={<p className="rpk-marj">Planlı <b>{money(m.planliKalan)}</b> · Plansız <b>{money(m.plansizKalan)}</b></p>}
        alt="Bugünkü durum · dönemden bağımsız" doviz={dovizYazisi((d) => d.acik)} />
      {/* KAPSAM (09.12.2026): yalnızca ödeme planındaki vadesi geçmiş TAKSİTLERİN kalanı. Tahsilatlar → Vadesi geçen
          daha geniş (plansız sözleşme tutarı, ek hizmet, defter borcu da); fark aşağıdaki kırılım panelinde kalem türüyle. */}
      <Gosterge ad="Vadesi geçmiş taksitler" ikon="alert" ton={m.gecikmisKalan ? "danger" : "success"} deger={money(m.gecikmisKalan)}
        ek={<p className="rpk-marj">{m.gecikmisAdet ? <><b>{m.gecikmisAdet}</b> taksit</> : "Gecikmiş taksit yok"}</p>}
        alt="Bugünkü durum · ödeme planı taksitleri" doviz={dovizYazisi((d) => d.gecikmis)} />
      <Gosterge ad="Gelecek ay beklenen tahsilat" ikon="flow" ton="gold" deger={money(m.onumuzdekiAy?.tutar ?? 0)}
        ek={<p className="rpk-marj"><b>{m.onumuzdekiAy?.adet ?? 0}</b> taksit · {sonrakiAy}</p>}
        alt="Bugüne göre sonraki takvim ayı" doviz={dovizYazisi((d) => d.gelecek)} />
    </section>

    <div className="rpk-analiz rpt-tahsilat-analiz">
      <section className="rpk-panel" aria-labelledby="rpt-takvim">
        <header className="rpk-panel-bas">
          <div><h2 id="rpt-takvim">Aylara göre beklenen tahsilat</h2><p>Bu ay dahil 12 ay ({ayYazisi(m.takvimIlkAy)} – {ayYazisi(m.takvimSonAy)}) · ödeme planı taksitlerinin kalanı · bugüne göre (TRY)</p></div>
          <div className="rpk-panel-ozet"><b>{money(takvim12)}</b><span>{takvimAdet} taksit · bu ay dahil 12 ay</span></div>
        </header>
        {m.planliKalan ? <>
          <div className="rapor-aylik rpt-takvim-aylik" role="img" aria-label={`Beklenen tahsilat: ${aylar.map((a) => `${ayYazisi(a.ay)} ${money(a.tutar)}, ${a.adet} taksit`).join("; ")}`}>
            {aylar.map((a, i) => <div key={a.ay} className={`rapor-aylik-sutun${i === 0 ? " is-current" : ""}`}>
              <span className="rpt-takvim-tutar">{a.tutar ? money(a.tutar) : "—"}</span>
              <div className="rapor-aylik-cubuk"><i style={cssVar("--h", `${a.tutar ? Math.max(3, (a.tutar / enYuksekAy) * 100) : 0}%`)} /></div>
              <b>{a.etiket}</b>
              <small>{a.adet} taksit</small>
            </div>)}
          </div>
          {/* Takvim dışı kalanlar ayrı satırda: gecikmiş taksit gelecek aylara dağıtılmıyor, vadesiz olan bir aya uydurulmuyor. */}
          {gecmis || vadesiz || m.ufkunOtesi.adet ? (
            <ul className="rpt-takvim-disi">
              {gecmis ? <li data-tone="danger"><span>{takvimEtiketi(gecmis)}</span> <b>{money(gecmis.tutar)}</b> <small>{gecmis.adet} taksit</small></li> : null}
              {vadesiz ? <li data-tone="warning"><span>{takvimEtiketi(vadesiz)}</span> <b>{money(vadesiz.tutar)}</b> <small>{vadesiz.adet} taksit</small></li> : null}
              {m.ufkunOtesi.adet ? <li><span>{ayYazisi(m.takvimSonAy)} sonrası</span> <b>{money(m.ufkunOtesi.tutar)}</b> <small>{m.ufkunOtesi.adet} taksit</small></li> : null}
            </ul>
          ) : null}
        </> : <p className="rpt-empty-note">Ödeme planına bağlı kalan taksit yok; açık alacağın tamamı ({money(m.acikBakiye)}) plansız.</p>}
      </section>

      <section className="rpk-panel" aria-labelledby="rpt-kirilim">
        <header className="rpk-panel-bas">
          <div><h2 id="rpt-kirilim">Açık alacak kırılımı <span className="rpk-kapsam">Bugünkü durum</span></h2><p>Dönem filtresinden bağımsız (TRY)</p></div>
        </header>
        <table className="rpk-tablo rpt-kirilim">
          <tbody>
            <tr><th scope="row">Planlı <small>ödeme planına bağlı</small></th><td className="rpk-sag">{money(m.planliKalan)}</td></tr>
            <tr className="rpt-kirilim-alt"><th scope="row">vadesi geçmiş</th><td className="rpk-sag" data-tone={m.gecikmisKalan ? "danger" : undefined}>{money(m.gecikmisKalan)}</td></tr>
            <tr className="rpt-kirilim-alt"><th scope="row">bu ay dahil 12 ay <small>{ayYazisi(m.takvimIlkAy)} – {ayYazisi(m.takvimSonAy)}</small></th><td className="rpk-sag">{money(takvim12)}</td></tr>
            {/* 10.12.2026: ufkun ötesi ile vadesiz ayrı satır (eskiden tek satırda toplanıyordu; hangisinin ne kadar olduğu görünmüyordu). */}
            {m.ufkunOtesi.adet ? <tr className="rpt-kirilim-alt" data-kirilim="ufuk-otesi"><th scope="row">{ayYazisi(m.takvimSonAy)} sonrası vade <small>{m.ufkunOtesi.adet} taksit</small></th><td className="rpk-sag">{money(m.ufkunOtesi.tutar)}</td></tr> : null}
            {vadesiz ? <tr className="rpt-kirilim-alt"><th scope="row">vadesiz <small>{vadesiz.adet} taksit</small></th><td className="rpk-sag">{money(vadesiz.tutar)}</td></tr> : null}
            <tr><th scope="row">Plansız <small>ödeme planı yok</small></th><td className="rpk-sag">{money(m.plansizKalan)}</td></tr>
            <tr className="rpt-kirilim-toplam"><th scope="row">Güncel açık alacak</th><td className="rpk-sag">{money(m.acikBakiye)}</td></tr>
          </tbody>
        </table>
        {lv ? (
          <p className="rpk-panel-not">
            Finans → Tahsilatlar → <Link href={tahsilatAdresi({ sekme: "vadesi-gecen" })}>Vadesi geçen</Link>: <b>{money(lv.tutar)}</b> ({lv.adet} kalem).
            {" "}Kapsamı daha geniş: taksit <b>{money(lv.taksit.tutar)}</b>
            {lv.plansiz.adet ? <> · plansız sözleşme <b>{money(lv.plansiz.tutar)}</b></> : null}
            {lv.ekHizmet.adet ? <> · ek hizmet <b>{money(lv.ekHizmet.tutar)}</b></> : null}
            {lv.borc.adet ? <> · defter borcu <b>{money(lv.borc.tutar)}</b></> : null}.
          </p>
        ) : null}
      </section>
    </div>

    {/* SIRA (10.12.2026, ilk dört raporun kompakt düzeni): gerçekleşen tahsilat grafiği müşteri listesinin ÜSTÜNDE;
        liste ekranda ilk 5 müşteri, 20'lik liste "Tümünü gör" çekmecesinde (dokum-ozeti.tsx). Eskiden grafiğe
        ulaşmak için 20 satırlık tabloyu (~1.200 px) geçmek gerekiyordu. */}
    <section className="rpk-panel" aria-labelledby="rpt-gerceklesen">
      <header className="rpk-panel-bas">
        <div><h2 id="rpt-gerceklesen">Gerçekleşen tahsilat</h2><p>{ayYazisi(m.aylikTahsilat[0]?.ay ?? m.takvimIlkAy)} – {ayYazisi(m.aylikTahsilat[m.aylikTahsilat.length - 1]?.ay ?? m.takvimIlkAy)} · dönem bitişinden geriye altı ay (TRY)</p></div>
        <div className="rpk-panel-ozet"><b>{money(m.aylikTahsilat.reduce((t, a) => t + a.tutar, 0))}</b><span>6 ay</span></div>
      </header>
      {m.aylikTahsilat.some((a) => a.tutar > 0) ? (
        <div className="rapor-aylik rpt-takvim-aylik is-gerceklesen" role="img" aria-label={`Gerçekleşen tahsilat: ${m.aylikTahsilat.map((a) => `${ayYazisi(a.ay)} ${money(a.tutar)}`).join("; ")}`}>
          {m.aylikTahsilat.map((a, i) => <div key={a.ay} className={`rapor-aylik-sutun${i === m.aylikTahsilat.length - 1 ? " is-current" : ""}`}>
            <span className="rpt-takvim-tutar">{a.tutar ? money(a.tutar) : "—"}</span>
            <div className="rapor-aylik-cubuk"><i style={cssVar("--h", `${a.tutar ? Math.max(3, (a.tutar / Math.max(1, ...m.aylikTahsilat.map((x) => x.tutar))) * 100) : 0}%`)} /></div>
            <b>{a.etiket}</b>
          </div>)}
        </div>
      ) : <p className="rpt-empty-note">Bu altı ayda tahsilat kaydı yok.</p>}
    </section>

    <section className="rapor-blok">
      <div className="rapor-blok-bas">
        <h3>Müşteri alacakları</h3>
        <span>Bugünkü durum · en çok geciken üstte · ilk 20 müşteri</span>
      </div>
      {m.musteriler.length ? (
        <>
          {musteriDokumu(true)}
          <TumunuGor girdi={girdi} anahtar="tahsilat_musteri" adet={m.musteriler.length} baslik="Müşteri alacakları" birim="müşteri" tam={() => musteriDokumu(false)} />
        </>
      ) : <p className="rpt-empty-note">Açık alacağı olan müşteri yok.</p>}
    </section>


    <DovizTablosu dovizler={dovizler} karisik={m.doviz?.find((d) => d.paraBirimi === "Karışık") ?? null} />

    {/* KPI tanımı: beklenen tutar taksitin TUTARI değil KALANI; bu bilinmezse takvim "fazla" sanılır. */}
    <p className="rapor-tanim">
      <Icon name="alert" size={15} />
      <span>
        Beklenen tutar taksitin <b>kalanıdır</b>: cari dökümündeki tahsilat en eski vadeden başlayarak taksitlere dağıtılır.
        Takvim yalnızca <b>ödeme planı olan</b> sözleşmeleri sayar; bir tahmin değildir.
      </span>
    </p>
  </div>;
}

type DovizOzeti = { birim: string; tahsilat: number; tahsilatAdet: number; iade: number; acik: number; acikAdet: number; gecikmis: number; gecikmisAdet: number; gelecek: number; gelecekAdet: number };
/* Excel'in "Döviz" sekmesi satırlarından (ölçüt × birim) ekranın birim başına tek satırı. */
function dovizOzeti(satirlar: readonly DovizSatiri[] | undefined): DovizOzeti[] {
  const harita = new Map<string, DovizOzeti>();
  for (const s of satirlar ?? []) {
    if (s.paraBirimi === "Karışık") continue;
    const d = harita.get(s.paraBirimi) ?? { birim: s.paraBirimi, tahsilat: 0, tahsilatAdet: 0, iade: 0, acik: 0, acikAdet: 0, gecikmis: 0, gecikmisAdet: 0, gelecek: 0, gelecekAdet: 0 };
    const t = s.tutar ?? 0, n = s.adet ?? 0;
    if (s.olcut === DOVIZ_OLCUT.tahsilat) { d.tahsilat = t; d.tahsilatAdet = n; }
    if (s.olcut === DOVIZ_OLCUT.iade) d.iade = t;
    if (s.olcut === DOVIZ_OLCUT.acik) { d.acik = t; d.acikAdet = n; }
    if (s.olcut === DOVIZ_OLCUT.gecikmis) { d.gecikmis = t; d.gecikmisAdet = n; }
    if (s.olcut === DOVIZ_OLCUT.gelecek) { d.gelecek = t; d.gelecekAdet = n; }
    harita.set(s.paraBirimi, d);
  }
  return [...harita.values()];
}

/* Döviz birim başına TEK SATIR; TRY toplamlarına katılmaz, kura çevrilmez. Sütun adları kartlarla aynı. */
function DovizTablosu({ dovizler, karisik }: { dovizler: DovizOzeti[]; karisik: DovizSatiri | null }) {
  if (!dovizler.length && !karisik) return null;
  return (
    <section className="rpk-doviz" aria-labelledby="rpt-doviz">
      <header className="rpk-bolum-bas"><h2 id="rpt-doviz">Döviz kırılımı</h2><span>TRY toplamlarına katılmaz · kura çevrilmez</span></header>
      {dovizler.length ? (
        <div className="rpk-tablo-kap">
          <table className="rpk-tablo">
            <thead><tr>
              <th scope="col">Para birimi</th><th scope="col" className="rpk-sag">{DOVIZ_OLCUT.tahsilat}</th><th scope="col" className="rpk-sag">{DOVIZ_OLCUT.acik}</th>
              <th scope="col" className="rpk-sag">{DOVIZ_OLCUT.gecikmis}</th><th scope="col" className="rpk-sag">{DOVIZ_OLCUT.gelecek}</th>
            </tr></thead>
            <tbody>
              {dovizler.map((d) => <tr key={d.birim}>
                <th scope="row">{d.birim}</th>
                <td className="rpk-sag">{dovizYaz(d.tahsilat, d.birim)} <small>{d.tahsilatAdet} kayıt{d.iade ? ` · iade ${dovizYaz(d.iade, d.birim)}` : ""}</small></td>
                <td className="rpk-sag">{dovizYaz(d.acik, d.birim)} <small>{d.acikAdet} müşteri</small></td>
                <td className="rpk-sag" data-tone={d.gecikmis ? "danger" : undefined}>{dovizYaz(d.gecikmis, d.birim)} <small>{d.gecikmisAdet} taksit</small></td>
                <td className="rpk-sag">{dovizYaz(d.gelecek, d.birim)} <small>{d.gelecekAdet} taksit</small></td>
              </tr>)}
            </tbody>
          </table>
        </div>
      ) : null}
      {karisik ? <p className="rpk-panel-not">{karisik.adet} müşteri ayrıştırılamadı: {karisik.not}</p> : null}
    </section>
  );
}
