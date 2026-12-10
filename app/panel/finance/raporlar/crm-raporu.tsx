import Link from "next/link";
import { istanbulMidnight, monthStartKey } from "@/lib/istanbul-date";
import { aralikYuklemi, ayYazisi, gunYazisi } from "@/lib/rapor-donemi";
import { kimliklerle, tumSatirlar } from "@/lib/rapor-okuma";
import { crmModeli, kayipTarihleri, type CrmModeli, type CrmSozlesmesi, type CrmTalebi, type CrmTeklifKarari } from "@/lib/rapor-crm";
import { cssVar, money, percent, TutarlilikUyarisi } from "./rapor-parcalari";
import { Gosterge } from "./kokpit-raporu";
import "./kokpit.css";
import { crmTutarliligi } from "@/lib/rapor-tutarlilik";
import type { RaporGirdisi } from "./rapor-girdisi";
import { DokumSatiri, RaporDokumu } from "./rapor-dokumu";
import { TumunuGor, ozetDisi } from "./dokum-ozeti";
import { DOKUM_SIRA_ANAHTARLARI, degerliMusteriler } from "@/lib/rapor-dokum-sirasi";
import { MetinHucresi, TutarHucresi } from "../fn/liste/finans-tablosu";
import { ImzaEksikSatiri } from "./imza-eksik";
import { imzaTarihiEksik } from "@/lib/imza-olcutu";
import { birimde, dovizBirimleri, dovizKirilimi, dovizYaz, ESAS_PARA_BIRIMI, type DovizliModel, type DovizSatiri } from "@/lib/rapor-para-birimi";

/*
  CRM VE MÜŞTERİ ANALİTİĞİ (RPR-02) — sorgular.

  Karar `lib/rapor-crm.ts`'te ve testli.

  İMZALI SÖZLEŞMELER TÜM ZAMANLAR OKUNUYOR ve bu bilerek: "tekrar
  eden müşteri" ancak ömür boyu bakılarak bilinir. Pencereyle
  daraltmak, iki yıllık bir müşteriyi "yeni müşteri" göstermek
  olurdu. AGENTS.md'nin izin verdiği sınırsız okumalardan biri
  ("Her sınırsız okuma hata değil") — gerekçesi burada yazılı.
  Okuma yine sayfalanıyor.
*/
export async function crmVerisi({ supabase, organizationId, donem }: RaporGirdisi): Promise<DovizliModel<CrmModeli>> {
  const [sonYil, sonAy] = donem.endKey.split("-").map(Number);
  const seriBasi = monthStartKey(sonYil, sonAy - 5);
  const pencereGunu = donem.startKey < seriBasi ? donem.startKey : seriBasi;
  const pencereBasi = istanbulMidnight(pencereGunu).toISOString();

  const TALEP_SUTUNLARI = "id,stage,source,lost_reason,estimated_value,created_at,updated_at";
  const [pencereTalepleri, sozlesmeler, pencereRetleri] = await Promise.all([
    tumSatirlar<CrmTalebi>("talepler", (bas, son) =>
      supabase.from("crm_opportunities")
        .select(TALEP_SUTUNLARI)
        .eq("organization_id", organizationId)
        /* Açılış ya da son hareket pencerede: kayıp kararı
           `updated_at`'te ve talep eski olabilir. */
        .or(`created_at.gte.${pencereBasi},updated_at.gte.${pencereBasi}`)
        .order("id")
        .range(bas, son)),
    tumSatirlar<CrmSozlesmesi & { currency: string | null }>("imzalı sözleşmeler", (bas, son) =>
      supabase.from("crm_contracts")
        .select("id,opportunity_id,party_id,amount,currency,status,signed_at,created_at")
        .eq("organization_id", organizationId)
        .in("status", ["signed", "completed"])
        .order("id")
        .range(bas, son)),
    /* Pencerede müşteri reddi gelen teklifler: talebin kendisi pencere
       dışında kalmış olabilir (aşağıda kimlikle tamamlanıyor). */
    tumSatirlar<{ opportunity_id: string }>("reddedilen teklifler", (bas, son) =>
      supabase.from("crm_proposals")
        .select("opportunity_id")
        .eq("organization_id", organizationId)
        .gte("customer_responded_at", pencereBasi)
        .in("status", ["rejected", "archived"])
        .order("id")
        .range(bas, son)),
  ]);

  /*
    GEÇİŞ TARİHİ PENCEREDE, TALEP DEĞİL (10.12.2026, Faz 19). Kazanım ilk
    imza, kayıp müşteri reddi anına bağlandı (lib/rapor-crm → GEÇİŞ
    TARİHLERİ). Talep okuması açılışa ve son harekete bakıyor; Eskiden
    kazanımın ayı `updated_at` olduğu için bu yeterliydi. Şimdi imzası ya da
    reddi pencerede olup son hareketi daha eski görünen talep (örn. tohumdaki
    "Dönemsel hizmet" talepleri: updated_at 2025, imzalar 2026) eksik
    kalmasın diye kimlikle tamamlanıyor.
  */
  const okunan = new Set(pencereTalepleri.map((t) => t.id));
  const eksik = [
    ...sozlesmeler.filter((c) => c.signed_at && c.signed_at >= pencereBasi).map((c) => c.opportunity_id),
    ...pencereRetleri.map((p) => p.opportunity_id),
  ].filter((id): id is string => Boolean(id) && !okunan.has(id as string));
  const talepler = [
    ...pencereTalepleri,
    ...await kimliklerle<CrmTalebi>("geçişi pencerede olan talepler", eksik, (parca) =>
      supabase.from("crm_opportunities").select(TALEP_SUTUNLARI)
        .eq("organization_id", organizationId).in("id", parca)),
  ];

  /* Kokpitin "Teklif" kapsamı için dönemde açılan taleplerin geçerli
     teklifleri (lib/rapor-crm → teklifKaydiOlan). Yalnız kimlik okunuyor. */
  const aralikta = aralikYuklemi(donem);
  const [cariler, musteriler, teklifler, kararlar] = await Promise.all([
    kimliklerle<{ id: string; name: string }>(
      "cari hesaplar",
      sozlesmeler.map((c) => c.party_id).filter((id): id is string => Boolean(id)),
      (parca) => supabase.from("account_parties")
        .select("id,name").eq("organization_id", organizationId).in("id", parca),
    ),
    /* Cari kaydı OLMAYAN sözleşmenin müşteri adı talepten geliyor;
       serbest metin ve bu bir taviz — sayısı raporda yazıyor. */
    kimliklerle<{ id: string; customer_name: string }>(
      "talep müşterileri",
      sozlesmeler.filter((c) => !c.party_id).map((c) => c.opportunity_id).filter((id): id is string => Boolean(id)),
      (parca) => supabase.from("crm_opportunities")
        .select("id,customer_name").eq("organization_id", organizationId).in("id", parca),
    ),
    kimliklerle<{ opportunity_id: string }>(
      "talep teklifleri",
      talepler.filter((t) => aralikta(t.created_at)).map((t) => t.id),
      (parca) => supabase.from("crm_proposals")
        .select("opportunity_id").eq("organization_id", organizationId).is("superseded_by", null).in("opportunity_id", parca),
    ),
    /* Kaybedilen taleplerin BÜTÜN teklifleri: son ret ve ondan sonra açılan
       teklif var mı (lib/rapor-crm → kayipTarihleri). Parça küçük, çünkü bir
       talebin birden çok teklifi olabilir ve parça sayfalanmıyor. */
    kimliklerle<CrmTeklifKarari>(
      "kaybedilen taleplerin teklifleri",
      talepler.filter((t) => t.stage === "lost").map((t) => t.id),
      (parca) => supabase.from("crm_proposals")
        .select("opportunity_id,status,archive_reason,customer_responded_at,created_at")
        .eq("organization_id", organizationId).in("opportunity_id", parca),
      50,
    ),
  ]);
  const kayipTarihi = kayipTarihleri(kararlar);
  const teklifKayitli = new Set(teklifler.map((p) => p.opportunity_id));

  const musteriAdi = new Map(musteriler.map((o) => [o.id, o.customer_name]));
  const cariAdi = new Map(cariler.map((c) => [c.id, c.name]));
  /* Para birimi (09.12.2026, lib/rapor-para-birimi). Bu raporda ADETLER para
     değil: huni, kazanım ve tekrar eden müşteri bütün kayıtlardan (USD sözleşmesi
     olan müşteri de "tekrar eden" sayılır). TUTARLAR (tahmini talep değeri, en
     değerli müşteriler, müşteri başına ortalama) yalnız TRY kayıtlarından; döviz
     tutarları ayrı bölümde. Eskiden hepsi tek toplamda karışıyordu.
     Talebin para birimi sütunu YOK (crm_opportunities): tahmini değer TRY
     kabul edilir ve TRY modelinde kalır; döviz ayrımı sözleşmeden. */
  const kur = (birim: string | null) => crmModeli({
    donem, musteriAdi, cariAdi, teklifKayitli, kayipTarihi,
    talepler: birim && birim !== ESAS_PARA_BIRIMI ? [] : talepler,
    sozlesmeler: birim ? birimde(sozlesmeler, (c) => c.currency, birim) : sozlesmeler,
  });
  const tam = kur(null);
  const tl = kur(ESAS_PARA_BIRIMI);
  const doviz = dovizKirilimi(
    dovizBirimleri(sozlesmeler.map((c) => ({ pb: c.currency }))),
    (birim) => ({ imzali: birimde(sozlesmeler, (c) => c.currency, birim) }),
    ({ imzali }) => [
      { olcut: "İmzalı sözleşme tutarı (tüm zamanlar)", adet: imzali.length, tutar: imzali.reduce((t, c) => t + Number(c.amount), 0) },
    ],
  );
  return { ...tam, yeniTalepDegeri: tl.yeniTalepDegeri, enDegerli: tl.enDegerli, musteriBasina: tl.musteriBasina, musteriSayisi: tl.musteriSayisi, musteriToplam: tl.musteriToplam, doviz, imzaEksik: imzaTarihiEksik(sozlesmeler, donem) };
}

export async function CrmRaporu(girdi: RaporGirdisi) {
  const { supabase, organizationId, donem } = girdi;
  const m = await crmVerisi({ supabase, organizationId, donem });
  /* Raporun kendi toplamları birbirini tutuyor mu (lib/rapor-tutarlilik).
     Normal şartlarda boş; dolduğu gün ekran bunu söylüyor. */
  const bulgular = crmTutarliligi(m);
  const enYuksekAy = Math.max(1, ...m.aylik.map((a) => Math.max(a.talep, a.kazanilan)));
  const enYuksekSebep = Math.max(1, ...m.kayipSebepleri.map((s) => s.adet));
  const ilkAy = m.aylik[0]?.ay, sonAy = m.aylik[m.aylik.length - 1]?.ay;
  const ayAraligi = ilkAy && sonAy ? `${ayYazisi(ilkAy)} – ${ayYazisi(sonAy)}` : "Son altı ay";

  /*
    YENİDEN DÜZEN (10.12.2026, Yönetici Kokpiti yerleşimi RPR-02'ye).
    Eskiden beş kutu (her birinde "Dönem" rozeti ve mini grafik), altında
    uzun bir açıklama bandı vardı; "Müşteri başına" kutusu tüm zamanları
    sayarken dönem kutularının arasında duruyordu. Şimdi dört kompakt kart
    (dönem ölçütleri), solda huni sağda kaynaklar; tüm zamanlar ölçütü
    "Müşteri değeri" bölümünde, kapsamı başlığında yazılı. Ölçüt tanımları
    ilgili bölümün altında kısa notta. Hesaplar değişmedi.
  */
  /* Aynı döküm iki yerde (10.12.2026, dokum-ozeti.tsx): ekranda ilk 5, çekmecede tamamı. */
  const degerliDokumu = (ozet: boolean) => (
    <RaporDokumu
      ozet={ozet}
      tablo="rapor_crm_degerli"
      girdi={girdi}
      kayitlar={degerliMusteriler(m.enDegerli)}
      siraAnahtarlari={DOKUM_SIRA_ANAHTARLARI.rapor_crm_degerli}
      aciklama={m.kimliksizSozlesme ? <>
        {m.kimliksizSozlesme} imzalı sözleşmenin cari kaydı yok; o müşteriler
        ADINDAN gruplandı. Aynı müşteri farklı yazımlarla girildiyse iki satır
        görünebilir — cari kaydı açıldığında birleşir.
      </> : null}
      satir={(x, gorunen) => {
        /* Cari kaydı varsa Finans'ın müşteri çekmecesi; yoksa satır
           bağlantısız (menüde "Cari ekstre" de yok) — tıklanıp boş sayfa
           açmak, kaydın olmadığını hata gibi göstermek olurdu. */
        const ac = x.cariId ? { etiket: "Müşteriyi aç", href: `/panel/finance?musteri=${x.cariId}` } : null;
        const alt = x.sozlesmeAdet > 1 ? "Tekrar eden müşteri" : x.cariId ? "Cari hesabı var" : "Cari kaydı yok";
        return <DokumSatiri id={x.id} gorunen={gorunen} ac={ac ?? { etiket: "Sözleşmeleri gör", href: `/panel/crm/contracts?search=${encodeURIComponent(x.ad)}` }}
          baslik={x.ad} konu={alt} cariId={x.cariId} alt={[alt, `${x.sozlesmeAdet} sözleşme`]} isaretler={[{ metin: money(x.tutar), ton: "guclu" }]}
          hucreler={{
            musteri: <td data-label="Müşteri">{ac ? <Link className="crm-row-link" href={ac.href} scroll={false}><span className="crm-table-title">{x.ad}</span></Link> : <span className="crm-table-title">{x.ad}</span>}<span className="crm-table-sub">{alt}</span></td>,
            adet: <TutarHucresi etiket="Sözleşme">{x.sozlesmeAdet}</TutarHucresi>,
            ilk: <MetinHucresi etiket="İlk imza">{gunYazisi(x.ilkIs)}</MetinHucresi>,
            son: <MetinHucresi etiket="Son imza">{gunYazisi(x.sonIs)}</MetinHucresi>,
            toplam: <TutarHucresi etiket="Toplam sözleşme değeri" guclu>{money(x.tutar)}</TutarHucresi>,
          }} />;
      }}
    />
  );
  /* Kayıp nedenleri uzunsa ekranda ilk 5 (en sık üstte), tamamı çekmecede ve baskıda. */
  const kayipListesi = (ozet: boolean) => (
    <ul className="rpt-lost">
      {m.kayipSebepleri.map((s, i) => <li key={s.ad} className={ozet ? ozetDisi(i) : undefined}>
        <div className="rpt-lost-top"><b>{s.ad}</b><span>{s.adet} talep</span></div>
        <div className="rpt-lost-track"><i style={cssVar("--w", `${(s.adet / enYuksekSebep) * 100}%`)} /></div>
      </li>)}
    </ul>
  );
  return <div className="rpk">
    <TutarlilikUyarisi bulgular={bulgular} />

    <section className="rpk-gostergeler" aria-label="Ana göstergeler">
      <Gosterge ad="Yeni talep" ikon="inbox" ton="brand" deger={String(m.yeniTalep)}
        alt={!m.yeniTalep ? "Dönemde açılan talep yok" : m.yeniTalepDegeri ? `${money(m.yeniTalepDegeri)} tahmini değer (TRY)` : "Tahmini değer girilmemiş"} doviz={null} />
      <Gosterge ad="Kazanılan talep" ikon="seal" ton="success" deger={String(m.kazanilan)}
        ek={<p className="rpk-marj">Kazanım oranı <b>{m.donusum === null ? "—" : percent(m.donusum)}</b></p>}
        alt={m.yeniTalep ? `Dönemde açılan ${m.yeniTalep} talepten (açılış tarihine göre)` : "Dönemde açılan talep yok"} doviz={null} />
      <Gosterge ad="Kaybedilen talep" ikon="alert" ton={m.kayip ? "warning" : "success"} deger={String(m.kayip)}
        ek={m.kayipTarihsiz ? <p className="rpk-marj">Tarihi doğrulanamayan <b>{m.kayipTarihsiz}</b> kayıp ayrıca</p> : undefined}
        alt={m.kayipSebepleri[0] ? `Müşteri reddi bu dönemde · en sık: ${m.kayipSebepleri[0].ad}` : m.kayipTarihsiz ? "Tarihi doğrulanan kayıp yok" : "Dönemde kaybedilen talep yok"} doviz={null} />
      <Gosterge ad="Tekrar eden müşteri" ikon="users" ton="gold" deger={String(m.tekrarEden)}
        ek={<p className="rpk-marj">İlk kez imzalayan <b>{m.yeniMusteri}</b> müşteri</p>}
        alt={m.tekrarOrani === null ? "Dönemde sözleşme imzalayan müşteri yok" : `Tekrar oranı ${percent(m.tekrarOrani)} · tüm zamanlarda birden fazla sözleşmesi olan`} doviz={null} />
    </section>
    <ImzaEksikSatiri eksik={m.imzaEksik} />

    <div className="rpk-analiz">
      <TalepHunisi m={m} />
      <TalepKaynaklari m={m} girdi={girdi} />
    </div>

    {/* SIRA (10.12.2026, ilk dört raporun kompakt düzeni): müşteri başına ortalama toplam sözleşme değeri ve kapsamı
        (Tüm zamanlar · TRY) huni ve kaynakların hemen altında, ilk ekranda; tablosu ilk 5 müşteri. Eskiden bölüm kayıp
        nedenleri ve aylık grafiğin altında, 1.000 px'in ötesinde başlıyordu. */}
    <section className="rapor-blok rpc-deger" aria-labelledby="rpc-deger">
      <header className="rpk-panel-bas">
        {/* Ad ölçütü söylüyor (10.12.2026): müşterinin TÜM ZAMANLARDAKİ imzalı TRY sözleşmelerinin toplamı, müşteri sayısına bölünür. Eskiden başlık yalnızca "Müşteri değeri"ydi. */}
        <div><h2 id="rpc-deger">Müşteri başına ortalama toplam sözleşme değeri <span className="rpk-kapsam">Tüm zamanlar</span> <span className="rpk-kapsam">TRY</span></h2><p>Dönem seçiminden bağımsız · imzalı sözleşmeler · tabloda en değerli 20 müşteri</p></div>
        <div className="rpk-panel-ozet">
          <b>{m.musteriSayisi ? money(m.musteriBasina) : "—"}</b>
          <span>{m.musteriSayisi ? `${money(m.musteriToplam)} ÷ ${m.musteriSayisi} müşteri` : "İmzalı TRY sözleşmesi olan müşteri yok"}</span>
        </div>
      </header>
      {m.enDegerli.length ? (
        <>
          {degerliDokumu(true)}
          <TumunuGor girdi={girdi} anahtar="crm_degerli" adet={m.enDegerli.length} baslik="En değerli müşteriler" birim="müşteri" tam={() => degerliDokumu(false)} />
        </>
      ) : <p className="rpt-empty-note">Henüz imzalanmış sözleşme yok.</p>}
    </section>
    <div className="rapor-ikili rps-ikili">
      <section className="rapor-blok">
        <div className="rapor-blok-bas"><h3>Neden kaybedildi?</h3><span>Müşterinin teklifi dönemde reddettiği talepler (ret tarihine göre)</span></div>
        {m.kayipSebepleri.length ? (
          <>
            {kayipListesi(true)}
            <TumunuGor girdi={girdi} anahtar="crm_kayip" adet={m.kayipSebepleri.length} baslik="Neden kaybedildi?" birim="neden" tam={() => kayipListesi(false)} />
          </>
        ) : <p className="rpt-empty-note">{m.kayipTarihsiz ? "Bu dönemde tarihi doğrulanan kayıp yok." : "Bu dönemde kaybedildi olarak işaretlenen talep yok."}</p>}
        {/* Tarih tahmin edilmiyor (Faz 19, lib/rapor-crm → GEÇİŞ TARİHLERİ): elle kaybedildi'ye alınan talebin anı korumalı bir yerde yok. */}
        {m.kayipTarihsiz ? <p className="rpk-panel-not">Ayrıca {m.kayipTarihsiz} talep panelden elle “Kaybedildi”ye alınmış; geçiş tarihi kayıtlı olmadığı için hiçbir döneme yazılmadı.</p> : null}
      </section>

      <section className="rapor-blok">
        {/* İKİ KAZANIM KAPSAMI (10.12.2026): üstteki "Kazanılan talep" kartı dönemde AÇILAN talepleri sayar (Aralık: 1);
            bu grafiğin kazanım sütunu talebin açıldığı aydan bağımsız, talebin İLK SÖZLEŞMESİNİN İMZALANDIĞI aya düşer
            (Aralık: 2 — Kasım'da açılan bir talep de). Faz 19'a kadar son güncelleme ayıydı ve düzenleme kazanımı taşıyordu. */}
        <div className="rapor-blok-bas"><h3>Aylara göre açılan ve kazanılan talep</h3><span>{ayAraligi} · dönem bitişinden geriye altı ay</span></div>
        {m.aylik.some((a) => a.talep || a.kazanilan) ? <>
          <div className="rapor-aylik rpc-aylik" role="img" aria-label={`Aylık: ${m.aylik.map((a) => `${ayYazisi(a.ay)} ${a.talep} açılan, ${a.kazanilan} kazanılan talep`).join("; ")}`}>
            {m.aylik.map((a, i) => <div key={a.ay} className={`rapor-aylik-sutun${i === m.aylik.length - 1 ? " is-current" : ""}`}>
              <div className="rapor-aylik-cubuk is-ikili">
                <i className="is-gelir" style={cssVar("--h", `${a.talep ? Math.max(3, (a.talep / enYuksekAy) * 100) : 0}%`)} title={`${a.talep} açılan talep`} />
                <i className="is-cikis" style={cssVar("--h", `${a.kazanilan ? Math.max(3, (a.kazanilan / enYuksekAy) * 100) : 0}%`)} title={`${a.kazanilan} kazanılan talep`} />
              </div>
              <b>{a.etiket} {a.ay.slice(0, 4)}</b>
              <span>{a.talep} · {a.kazanilan}</span>
            </div>)}
          </div>
          {/* Açıklama renkleri çubuklarla aynı (kokpit.css → .rpc-aylik). Eskiden açıklama mavi/yeşil, çubuklar yeşil/turuncuydu. */}
          <div className="rpt-legend rpc-legend"><span><i className="is-talep" />Açılan talep (açılış ayı)</span><span><i className="is-kazanim" />Kazanılan talep (ilk imza ayı)</span></div>
          <p className="rpk-panel-not">{/* 10.12.2026: dönem kazanımı kartta değil burada (kart kompakt kalsın); kokpitin dönem kazanımıyla aynı sayı. */}Kazanım tarihine göre seçili dönemde kazanılan: <b data-crm="donem-kazanim">{m.donemKazanim}</b> talep. Kazanılan sütunu talebin ilk sözleşmesinin imzalandığı aya göredir, açılış ayından bağımsızdır; üstteki kart yalnızca dönemde açılan talepleri sayar.{m.kazanimTarihsiz ? ` İmza tarihli sözleşmesi olmayan ${m.kazanimTarihsiz} kazanılmış talep hiçbir aya yazılmadı.` : ""}</p>
        </> : <p className="rpt-empty-note">{ayAraligi} arasında talep ya da kazanım kaydı yok.</p>}
      </section>
    </div>


    {/* Döviz en sonda: TRY toplamlarına katılmaz, kura çevrilmez (09.12.2026 kuralı). */}
    <DovizTablosu satirlar={m.doviz} />
  </div>;
}

/*
  HUNİ: her basamağın adedi ve ÖNCEKİ basamaktan geçiş oranı aynı satırda
  (kokpitle aynı bileşen sınıfları). Eskiden oran basamağın altında ayrı bir
  "↓ %50 bir sonraki basamağa geçti" satırıydı ve huni iki kat yer tutuyordu.

  "Teklif aşamasında" talebin AŞAMASINA göre; kokpitin "Teklif kaydı olan"ı
  teklif KAYDINA göre (lib/rapor-crm → teklifKaydiOlan). Eskiden ikisi de
  yalnızca "Teklif" diyordu ve 2 ile 4 yan yana çelişki gibi görünüyordu.
*/
function TalepHunisi({ m }: { m: DovizliModel<CrmModeli> }) {
  const huni = [
    { ad: "Yeni talep", deger: m.yeniTalep },
    { ad: "Temas kurulan", deger: m.temas },
    { ad: "Nitelikli aday", deger: m.nitelikli },
    { ad: "Teklif aşamasında", deger: m.teklifli },
    { ad: "Kazanılan", deger: m.kazanilan },
  ];
  const enYuksek = Math.max(1, ...huni.map((h) => h.deger));
  const fark = m.teklifKaydiOlan !== null && m.teklifKaydiOlan !== m.teklifli;
  return (
    <section className="rpk-panel" aria-labelledby="rpc-huni">
      <header className="rpk-panel-bas">
        <div><h2 id="rpc-huni">Talep hunisi</h2><p>Dönemde açılan {m.yeniTalep} talebin bugünkü aşaması</p></div>
        <div className="rpk-panel-ozet"><b>{m.donusum === null ? "—" : percent(m.donusum)}</b><span>talepten kazanıma</span></div>
      </header>
      {m.yeniTalep ? (
        <ol className="rpk-huni rpc-huni">
          {huni.map((b, i) => {
            const onceki = i > 0 ? huni[i - 1].deger : 0;
            return <li key={b.ad}>
              <span className="rpk-huni-ad">{b.ad}</span>
              <span className="rpk-huni-iz" aria-hidden="true"><i style={{ width: `${b.deger ? Math.max(3, (b.deger / enYuksek) * 100) : 0}%` }} /></span>
              <b className="rpk-huni-adet">{b.deger}</b>
              <span className="rpk-huni-gecis" title={i > 0 ? `${huni[i - 1].ad} → ${b.ad}` : undefined}>
                {i > 0 && onceki ? <>{percent((b.deger / onceki) * 100)}<small> geçiş</small></> : <small>—</small>}
              </span>
            </li>;
          })}
        </ol>
      ) : <p className="rpt-empty-note">Bu dönemde yeni talep kaydı yok; huni ilk kayıtlarla oluşur.</p>}
      <p className="rpk-panel-not">
        Basamaklar talebin aşamasından. <b>Teklif aşamasında</b>: aşaması Teklif ve sonrası.
        {m.teklifKaydiOlan !== null ? <> Teklif kaydı olan nitelikli talep: <b>{m.teklifKaydiOlan}</b> (Yönetici Kokpiti hunisinde de bu ad){fark ? "; aşaması henüz Teklif'e ilerletilmemiş olanlar farkı oluşturur." : "."}</> : null}
      </p>
    </section>
  );
}

function TalepKaynaklari({ m, girdi }: { m: DovizliModel<CrmModeli>; girdi: RaporGirdisi }) {
  /* Uzun kaynak listesi ekranda ilk 5 (dokum-ozeti.tsx); sıra modelin sırası, tamamı çekmecede ve baskıda. */
  const tablo = (ozet: boolean) => (
    <div className="rpk-tablo-kap">
      <table className="rpk-tablo rpc-kaynak">
        <thead><tr><th scope="col">Kaynak</th><th scope="col" className="rpk-sag">Talep</th><th scope="col" className="rpk-sag">Kazanılan</th><th scope="col" className="rpk-sag">Dönüşüm</th></tr></thead>
        <tbody>
          {m.kaynaklar.map((k, i) => <tr key={k.ad} className={ozet ? ozetDisi(i) : undefined}>
            <th scope="row">{k.ad}</th>
            <td className="rpk-sag">{k.adet}</td>
            <td className="rpk-sag">{k.kazanilan}</td>
            <td className="rpk-sag">{percent(k.donusum)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  );
  return (
    <section className="rpk-panel" aria-labelledby="rpc-kaynak">
      <header className="rpk-panel-bas">
        <div><h2 id="rpc-kaynak">Talep kaynakları</h2><p>Dönemde açılan talepler · kaynak başına dönüşüm</p></div>
      </header>
      {m.kaynaklar.length ? <>
        {tablo(true)}
        <TumunuGor girdi={girdi} anahtar="crm_kaynak" adet={m.kaynaklar.length} baslik="Talep kaynakları" birim="kaynak" tam={() => tablo(false)} />
      </> : <p className="rpt-empty-note">Bu dönemde yeni talep kaydı yok.</p>}
      <p className="rpk-panel-not">
        Dönüşüm: kaynaktan gelen talebin kazanılan payı. Kaynak serbest metin; yazım farkları birleştirilir.
        {m.kaynakBelirtilmemis ? <> {m.kaynakBelirtilmemis} talebin kaynağı girilmemiş.</> : null}
      </p>
    </section>
  );
}

/* Döviz: ömür boyu imzalı sözleşme tutarı birim başına tek satır, kura çevrilmez. */
function DovizTablosu({ satirlar }: { satirlar: readonly DovizSatiri[] | undefined }) {
  if (!satirlar?.length) return null;
  return (
    <section className="rpk-doviz" aria-labelledby="rpc-doviz">
      <header className="rpk-bolum-bas"><h2 id="rpc-doviz">Döviz kırılımı</h2><span>Tüm zamanlar · TRY toplamlarına katılmaz · kura çevrilmez</span></header>
      <div className="rpk-tablo-kap">
        <table className="rpk-tablo">
          <thead><tr><th scope="col">Para birimi</th><th scope="col" className="rpk-sag">İmzalı sözleşme tutarı</th><th scope="col" className="rpk-sag">Adet</th></tr></thead>
          <tbody>
            {satirlar.map((d) => <tr key={`${d.paraBirimi}-${d.olcut}`}>
              <th scope="row">{d.paraBirimi}</th>
              <td className="rpk-sag">{dovizYaz(d.tutar ?? 0, d.paraBirimi)}</td>
              <td className="rpk-sag">{d.adet ?? 0}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}
