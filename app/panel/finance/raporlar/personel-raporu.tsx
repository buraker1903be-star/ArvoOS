import Link from "next/link";
import { istanbulMidnight, monthStartKey, todayInIstanbul } from "@/lib/istanbul-date";
import { kimliklerle, tumSatirlar } from "@/lib/rapor-okuma";
import { donemAylari, gerceklesme, type HedefKaydi } from "@/lib/personel-hedefi";
import {
  personelModeli,
  type PersonelIsi, type PersonelKaydi, type PersonelModeli, type PersonelPrimi,
  type PersonelSozlesmesi, type PersonelTalebi,
} from "@/lib/rapor-personel";
import { cssVar, money, percent, TutarlilikUyarisi } from "./rapor-parcalari";
import { Gosterge } from "./kokpit-raporu";
import { TumunuGor, ozetDisi } from "./dokum-ozeti";
import { ayYazisi } from "@/lib/rapor-donemi";
import "./kokpit.css";
import { personelTutarliligi } from "@/lib/rapor-tutarlilik";
import type { RaporGirdisi } from "./rapor-girdisi";
import { ImzaEksikSatiri, TemsilciEksikSatiri } from "./imza-eksik";
import { imzaTarihiEksik } from "@/lib/imza-olcutu";
import { birimde, dovizBirimleri, dovizKirilimi, dovizYaz, ESAS_PARA_BIRIMI, type DovizliModel, type DovizSatiri } from "@/lib/rapor-para-birimi";

/*
  PERSONEL PERFORMANSI (RPR-05) — sorgular.

  Karar `lib/rapor-personel.ts`'te ve testli.

  HEDEF 29.10.2026'dan beri `hr_personel_hedefleri`'nde; konmamışsa
  boş durum yazılıyor, uydurma hedef üretilmiyor
  (docs/RAPORLAMA-ASAMA-1.md §2.1).

  SATIŞ VE OPERASYON AYRI TABLOLAR: kişi yalnızca KENDİSİNE ATANAN
  kayıtlarla görünüyor, iki taraf tek bir "performans puanı"nda
  toplanmıyor. Şartnamenin kuralı da operasyon personelini satış
  rakamıyla değerlendirmemek.
*/
export async function personelVerisi({ supabase, organizationId, donem }: RaporGirdisi): Promise<DovizliModel<PersonelModeli>> {
  const bugun = todayInIstanbul();
  const [sonYil, sonAy] = donem.endKey.split("-").map(Number);
  const seriBasi = monthStartKey(sonYil, sonAy - 5);
  const pencereGunu = donem.startKey < seriBasi ? donem.startKey : seriBasi;
  const pencereBasi = istanbulMidnight(pencereGunu).toISOString();

  /*
    HEDEFLER YALNIZCA DÖNEMİN AYLARI İÇİN okunuyor. Tablo kişi × ay
    büyüyor; tamamını çekip bellekte süzmek PostgREST'in satır
    tavanına çarptığı gün hedefleri SESSİZCE eksiltirdi
    (AGENTS.md "Süzme, sayma ve sayfalama SUNUCUDA").

    Dönem tam aylara oturmuyorsa hiç okunmuyor: model zaten hedef
    hesaplamayacak, sorgu boşuna işlerdi.
  */
  const hedefKapsami = donemAylari(donem, bugun);

  const [personel, departmanlar, pencereTalepleri, sozlesmeler, isler, satisPrimleri, operasyonPrimleri, hedefler] = await Promise.all([
    /* Kadro TÜM personel: "ataması olmayan aktif personel" sayısı
       ancak tam kadroyla bilinir. Tablo kurum ölçeğinde küçük. */
    tumSatirlar<PersonelKaydi>("personel", (bas, son) =>
      supabase.from("hr_employees")
        .select("id,full_name,job_title,department_id,employment_status")
        .eq("organization_id", organizationId)
        .order("id")
        .range(bas, son)),
    tumSatirlar<{ id: string; name: string }>("departmanlar", (bas, son) =>
      supabase.from("hr_departments")
        .select("id,name")
        .eq("organization_id", organizationId)
        .order("id")
        .range(bas, son)),
    tumSatirlar<PersonelTalebi>("talepler", (bas, son) =>
      supabase.from("crm_opportunities")
        .select("id,assigned_employee_id,stage,created_at,updated_at")
        .eq("organization_id", organizationId)
        /* Açılış ya da son hareket pencerede. İmzası pencerede olup son
           hareketi eski görünen talep aşağıda kimlikle tamamlanıyor. */
        .or(`created_at.gte.${pencereBasi},updated_at.gte.${pencereBasi}`)
        .order("id")
        .range(bas, son)),
    /* İMZALI SÖZLEŞMELERİN TAMAMI (10.12.2026): kazanım anı talebin EN
       ERKEN imzası (lib/rapor-personel → ESAS TARİHLER). Pencereyle
       okumak, pencereden önce kazanılmış talebin pencerede imzalanan
       dönemsel sözleşmesini "ilk imza" sanıp kazanımı bu döneme
       yazardı. RPR-02 CRM de aynı okumayı yapıyor; tablo imzalı
       sözleşmelerle sınırlı ve tumSatirlar sayfalıyor. */
    tumSatirlar<PersonelSozlesmesi & { currency: string | null }>("sözleşmeler", (bas, son) =>
      supabase.from("crm_contracts")
        .select("opportunity_id,amount,currency,status,signed_at,created_at,imza_temsilcisi_id")
        .eq("organization_id", organizationId)
        .in("status", ["signed", "completed"])
        .order("id")
        .range(bas, son)),
    /* İşler: açık olanlar dönemden bağımsız gerekiyor ("devam eden",
       "termini geçmiş"), o yüzden durum süzgeci yok ve pencere
       `or` ile geniş. */
    tumSatirlar<PersonelIsi>("işler", (bas, son) =>
      supabase.from("operation_workflows")
        .select("assigned_employee_id,status,due_date,delivered_at,start_date,created_at,updated_at")
        .eq("organization_id", organizationId)
        .or(`created_at.gte.${pencereBasi},updated_at.gte.${pencereBasi},status.in.(planned,in_progress,blocked)`)
        .order("id")
        .range(bas, son)),
    tumSatirlar<PersonelPrimi>("satış primleri", (bas, son) =>
      supabase.from("hr_sales_commissions")
        .select("employee_id,commission_amount,status,accrued_at,paid_at")
        .eq("organization_id", organizationId)
        .or(`accrued_at.gte.${pencereBasi},paid_at.gte.${pencereBasi}`)
        .order("id")
        .range(bas, son)),
    tumSatirlar<PersonelPrimi>("operasyon primleri", (bas, son) =>
      supabase.from("hr_operation_commissions")
        .select("employee_id,commission_amount,status,accrued_at,paid_at")
        .eq("organization_id", organizationId)
        .or(`accrued_at.gte.${pencereBasi},paid_at.gte.${pencereBasi}`)
        .order("id")
        .range(bas, son)),
    hedefKapsami
      ? tumSatirlar<HedefKaydi>("hedefler", (bas, son) =>
          supabase.from("hr_personel_hedefleri")
            .select("employee_id,donem,tutar")
            .eq("organization_id", organizationId)
            .gte("donem", hedefKapsami.aylar[0])
            .lte("donem", hedefKapsami.aylar[hedefKapsami.aylar.length - 1])
            .order("id")
            .range(bas, son))
      : Promise.resolve([] as HedefKaydi[]),
  ]);

  /* Para birimi (09.12.2026, lib/rapor-para-birimi): satış bölümü (sözleşme adedi,
     tutarı, hedef gerçekleşmesi) TRY sözleşmeleriyle; hedefler TRY. Döviz sözleşmeleri
     kişi bazında ayrı bölümde. Eskiden USD sözleşme kişinin satışına ve hedefine ₺
     olarak giriyordu. Primler İK tablolarından ve TRY. */
  /*
    İMZASI PENCEREDE OLAN SÖZLEŞMENİN TALEBİ KİMLİKLE TAMAMLANIYOR
    (10.12.2026). Talep okuması açılışa ve son harekete bakıyor; son
    hareketi pencereden eski görünen talebin (tohumdaki "Dönemsel hizmet"
    talepleri: updated_at 2025, imzalar sonra) sözleşmesi kişiye
    bağlanamıyor, Eskiden sözleşme tutarından da kazanımdan da sessizce
    düşüyordu. RPR-02 CRM'deki tamamlamanın aynısı.
  */
  const okunan = new Set(pencereTalepleri.map((t) => t.id));
  const eksik = sozlesmeler
    .filter((c) => Boolean(c.signed_at) && (c.signed_at as string) >= pencereBasi)
    .map((c) => c.opportunity_id)
    .filter((id): id is string => Boolean(id) && !okunan.has(id as string));
  const talepler = [
    ...pencereTalepleri,
    ...await kimliklerle<PersonelTalebi>("imzası pencerede olan talepler", eksik, (parca) =>
      supabase.from("crm_opportunities").select("id,assigned_employee_id,stage,created_at,updated_at")
        .eq("organization_id", organizationId).in("id", parca)),
  ];

  const departmanAdi = new Map(departmanlar.map((d) => [d.id, d.name]));
  const kur = (birim: string) => personelModeli({
    donem, bugun, personel, talepler, isler, satisPrimleri, operasyonPrimleri, hedefler, departmanAdi,
    sozlesmeler: birimde(sozlesmeler, (c) => c.currency, birim),
    /* Kazanım anı para biriminden bağımsız: bütün imzalı sözleşmeler. */
    kazanimSozlesmeleri: sozlesmeler,
  });
  const doviz = dovizKirilimi(
    dovizBirimleri(sozlesmeler.map((c) => ({ pb: c.currency }))),
    kur,
    (m) => m.satis.filter((x) => x.sozlesmeAdet > 0).map((x) => ({ olcut: `Satış · ${x.ad}`, adet: x.sozlesmeAdet, tutar: x.sozlesmeTutari })),
  );
  return { ...kur(ESAS_PARA_BIRIMI), doviz, imzaEksik: imzaTarihiEksik(sozlesmeler, donem) };
}

export async function PersonelRaporu(girdi: RaporGirdisi) {
  const { supabase, organizationId, donem } = girdi;
  const m = await personelVerisi({ supabase, organizationId, donem });
  /* Raporun kendi toplamları birbirini tutuyor mu (lib/rapor-tutarlilik).
     Normal şartlarda boş; dolduğu gün ekran bunu söylüyor. */
  const bulgular = personelTutarliligi(m);
  const enYuksekTutar = Math.max(1, ...m.satis.map((s) => s.sozlesmeTutari));
  const enYuksekIs = Math.max(1, ...m.operasyon.map((o) => o.aktifIs));
  /* Kurumun toplam gerçekleşmesi: payda yalnızca hedefi OLANLARIN
     hedefi, pay da yalnızca onların satışı (lib/rapor-personel). */
  const hedefOrani = gerceklesme(m.hedefGerceklesenToplam, m.hedefToplam);
  /* Hedef bölümünde yalnızca hedefi OLANLAR; hedefsiz kişiyi boş
     çubukla listelemek "hedefini tutturamadı" gibi okunurdu. */
  const hedefliler = m.satis.filter((s) => s.hedef !== null)
    .sort((a, b) => (b.hedefGerceklesme ?? 0) - (a.hedefGerceklesme ?? 0));
  /* "Açılan": sorgu talebin açılış tarihine (created_at) bakıyor, atanma tarihine değil (atama tarihi tutulmuyor).
     Eskiden kartta "Dönemde atanan" yazıyordu; 10.12.2026'dan beri tarih alanıyla aynı söz. */
  const acilanTalep = m.satis.reduce((t, s) => t + s.talep, 0);
  const acilanKazanilan = m.satis.reduce((t, s) => t + s.talepKazanilan, 0);
  /* İki işi de yapan kişi kadro notunda ayrıca: dilimler ayrık olmalı
     (eskiden yığın grafikte iki dilimde birden sayılıyordu). */
  const satisKimlikleri = new Set(m.satis.map((s) => s.id));
  const ikisiDe = m.operasyon.filter((o) => satisKimlikleri.has(o.id)).length;
  const sozlesmeDoviz = [...new Set((m.doviz ?? []).map((d) => d.paraBirimi))]
    .map((b) => ({ b, t: (m.doviz ?? []).filter((d) => d.paraBirimi === b).reduce((t, d) => t + (d.tutar ?? 0), 0) }))
    .filter((x) => x.t).map((x) => dovizYaz(x.t, x.b)).join(" · ") || null;

  /*
    YENİDEN DÜZEN (10.12.2026, ilk beş raporun kompakt düzeni RPR-05'e).
    Eskiden beş kutu (her birinde "Dönem"/"Şu an" rozeti ve mini grafik),
    altında uzun bir tanım bandı, satış ve operasyon tabloları, en altta
    aylık grafik ve hedef; aylık grafik 1.209 px'ten başlıyordu. Şimdi
    dört kompakt kart (imzalanan sözleşme · kazanılan talep · tamamlanan iş
    · tahakkuk eden prim) → aylık üretim grafiği → satış ve operasyon
    tabloları (ilk 5 + Tümünü gör) → hedef ve ölçütlerin esas tarihleri →
    döviz. Hedef gerçekleşmesi sözleşme kartının alt satırında; kadro
    sayıları ("aktif personel", "atamasız") tabloların altındaki notta.
    HESAPLARDAN değişen tek şey kazanımın tarihi: `updated_at` değil ilk
    imza (lib/rapor-personel → ESAS TARİHLER).
  */
  return <div className="rpk">
    <TutarlilikUyarisi bulgular={bulgular} />
    <section className="rpk-gostergeler" aria-label="Ana göstergeler">
      <Gosterge ad="İmzalanan sözleşme" ikon="seal" ton="brand" deger={money(m.sozlesmeTutarToplam)}
        ek={<p className="rpk-marj">{hedefOrani !== null
          ? <>Hedef gerçekleşmesi <b>{percent(hedefOrani)}</b> = {money(m.hedefGerceklesenToplam)} ÷ {money(m.hedefToplam)}{m.hedefSurenAy ? " · ay sürüyor" : ""}</>
          : !m.hedefDonemUygun ? "Hedef yok · dönem tam aylara oturmuyor" : "Hedef yok · bu döneme hedef konmamış"}</p>}
        alt={`${m.sozlesmeAdetToplam} sözleşme · imza tarihi · imza anındaki temsilci (TRY)`} doviz={sozlesmeDoviz} />
      <Gosterge ad="Kazanılan talep" ikon="flow" ton="success" deger={String(m.kazanilanToplam)}
        ek={<p className="rpk-marj">Dönemde açılan <b>{acilanTalep}</b> talepten <b>{acilanKazanilan}</b> kazanıldı{m.kazanimTarihsiz ? <> · <b>{m.kazanimTarihsiz}</b> kazanım tarihsiz</> : null}{m.kazanilanAtanmamis ? <> · atanmamış <b data-anahtar="kazanilan-atanmamis">{m.kazanilanAtanmamis}</b> talep kişiye yazılmadı</> : null}</p>}
        alt="Seçili dönem · ilk sözleşmenin imza tarihi" doviz={null} />
      <Gosterge ad="Tamamlanan iş" ikon="briefcase" ton="info" deger={String(m.tamamlananToplam)}
        ek={<p className="rpk-marj">Bugün devam eden <b>{m.aktifIsToplam}</b> · termini geçmiş <b>{m.gecikenToplam}</b></p>}
        alt="Seçili dönem · teslim tarihi" doviz={null} />
      <Gosterge ad="Tahakkuk eden prim" ikon="wallet" ton="gold" deger={money(m.primTahakkuk)}
        ek={<p className="rpk-marj">Dönemde ödenen <b>{money(m.primOdenen)}</b> · ödeme tarihi</p>}
        alt="Seçili dönem · tahakkuk tarihi (TRY)" doviz={null} />
    </section>
    <ImzaEksikSatiri eksik={m.imzaEksik} />
    <TemsilciEksikSatiri eksik={m.temsilcisizSozlesme} />

    <AnaGrafik m={m} />

    <section className="rapor-blok" aria-labelledby="rpr05-satis">
      <div className="rapor-blok-bas">
        <h3 id="rpr05-satis">Satış performansı</h3>
        <span>Talepler bugünkü sorumluya · sözleşmeler imza tarihine ve imza anındaki temsilciye göre</span>
      </div>
      {m.satis.length ? <>
        {satisTablosu(m, enYuksekTutar, true)}
        <TumunuGor girdi={girdi} anahtar="personel_satis" adet={m.satis.length} baslik="Satış performansı" birim="personel" tam={() => satisTablosu(m, enYuksekTutar, false)} />
      </> : <p className="rpt-empty-note">Bu dönemde üzerine talep atanmış ya da sözleşme imzalamış personel yok.</p>}
    </section>

    <section className="rapor-blok" aria-labelledby="rpr05-operasyon">
      <div className="rapor-blok-bas">
        <h3 id="rpr05-operasyon">Operasyon performansı</h3>
        <span>Üzerine iş atanmış personel · tamamlanan işe göre</span>
      </div>
      {m.operasyon.length ? <>
        {operasyonTablosu(m, enYuksekIs, true)}
        <TumunuGor girdi={girdi} anahtar="personel_operasyon" adet={m.operasyon.length} baslik="Operasyon performansı" birim="personel" tam={() => operasyonTablosu(m, enYuksekIs, false)} />
      </> : <p className="rpt-empty-note">Bu dönemde üzerine iş atanmış personel yok.</p>}
      <p className="rpk-panel-not">
        Kadro (bugün): <b>{m.aktifPersonel}</b> aktif personel · satış ve operasyonun ikisinde de kaydı olan <b>{ikisiDe}</b> kişi ·
        üzerine kayıt atanmamış <b>{m.atamasizPersonel}</b> kişi. Satış ve operasyon ayrı tablolar; iki taraf tek puanda toplanmaz.
      </p>
    </section>

    <div className="rapor-ikili">
      <section className="rapor-blok" aria-labelledby="rpr05-hedef">
        <div className="rapor-blok-bas">
          <h3 id="rpr05-hedef">Hedef gerçekleşmesi</h3>
          <span>{m.hedefDonemUygun && m.hedefVerisiVar ? `${m.hedefAyEtiketi} · aylık satış hedefi` : "Aylık satış hedefi"}</span>
        </div>
        {/*
          ÜÇ HÂL AYRI YAZILIYOR. "Dönem oturmuyor", "hedef konmamış"
          ve "hedef var" aynı boş kutuyla gösterilseydi yönetici
          hedefi koyduğu hâlde raporu boş görür ve nedenini
          bilemezdi. İlk ikisi ÇIKMAZ DEĞİL: ikisinde de ne
          yapılacağı yazıyor.
        */}
        {!m.hedefDonemUygun ? (
          <p className="rpt-empty-note">
            Hedef aylık konuyor; seçilen aralık bir ayın ortasında başlıyor ya da bitiyor. Aylık hedefi güne bölüp
            oran yazmak kimsenin koymadığı bir günlük hedefe dayanırdı. “Bu ay”, “Geçen ay” ya da “Bu yıl”da görünür.
          </p>
        ) : !m.hedefVerisiVar ? (
          <p className="rpt-empty-note">
            {m.hedefAyEtiketi} için hedef konmamış; ortalama ya da tahmin yazılmıyor.{" "}
            <Link href="/panel/hr/hedefler" className="rapor-kayit-link"><b>Hedef gir</b></Link>
          </p>
        ) : <>
          {hedefListesi(hedefliler, true)}
          <TumunuGor girdi={girdi} anahtar="personel_hedef" adet={hedefliler.length} baslik="Hedef gerçekleşmesi" birim="personel" tam={() => hedefListesi(hedefliler, false)} />
          {m.hedefSurenAy ? <p className="rpt-empty-note">Ölçülen ay henüz dolmadı; gerçekleşme ay sonuna kadar yükselmeye devam eder.</p> : null}
        </>}
      </section>

      <section className="rapor-blok" aria-labelledby="rpr05-tarih">
        {/* ESAS TARİHLER (10.12.2026): her ölçütün hangi olayı ve tarihi saydığı, sorguyla doğrulandığı şekliyle (lib/rapor-personel). */}
        <div className="rapor-blok-bas"><h3 id="rpr05-tarih">Ölçütler ve esas tarihleri</h3><span>Hangi olay, hangi tarihle sayılıyor</span></div>
        <div className="rpk-tablo-kap">
          <table className="rpk-tablo rpp-tarih" data-olcut="tarih">
            <thead><tr><th scope="col">Ölçüt</th><th scope="col" className="rpk-sag">Dönem</th><th scope="col">Esas tarih</th></tr></thead>
            <tbody>
              <tr><th scope="row">Açılan talep<small>Dönemde açılmış, bugün bir kişiye atanmış talep</small></th><td className="rpk-sag">{acilanTalep}</td><td>Açılış tarihi</td></tr>
              <tr><th scope="row">Dönüşüm<small>Dönemde açılan talepten bugün kazanılmış olan ÷ açılan talep · önceki dönem açılıp bu dönem kazanılan paya girmez</small></th><td className="rpk-sag" data-anahtar="donusum">{acilanKazanilan} ÷ {acilanTalep}</td><td>Açılış tarihi</td></tr>
              <tr><th scope="row">Kazanılan talep<small>Talebin ilk sözleşmesinin imzası · sonraki düzenleme kazanımı taşımaz · bugün bir kişiye atanmış talep{m.kazanilanAtanmamis ? ` · kimseye atanmamış ${m.kazanilanAtanmamis} kazanım kişiye yazılmadı` : ""}</small></th><td className="rpk-sag" data-anahtar="kazanilan">{m.kazanilanToplam}</td><td>İmza tarihi</td></tr>
              <tr><th scope="row">Sözleşme adedi · tutarı<small>İmza anındaki temsilciye yazılır; talep sonradan devredilse de kişisi değişmez · İK Hedefler ve satış primiyle aynı kural (TRY){m.temsilcisizSozlesme.adet ? ` · imza anındaki temsilcisi doğrulanamayan ${m.temsilcisizSozlesme.adet} sözleşme kişiye yazılmadı` : ""}</small></th><td className="rpk-sag" data-anahtar="sozlesme">{m.sozlesmeAdetToplam} · {money(m.sozlesmeTutarToplam)}</td><td>İmza tarihi · imza anındaki temsilci</td></tr>
              <tr><th scope="row">Tamamlanan iş<small>İşin teslimi · tamamlanınca sistem yazar{m.teslimTarihsiz ? ` · içinde teslim tarihi boş ${m.teslimTarihsiz} eski kayıt, son güncelleme tarihiyle` : " · teslim tarihi boş eski kayıt yok"}</small></th><td className="rpk-sag" data-anahtar="tamamlanan">{m.tamamlananToplam}</td><td>Teslim tarihi</td></tr>
              <tr><th scope="row">Devam eden · termini geçmiş<small>Dönemden bağımsız, bugünkü durum</small></th><td className="rpk-sag">{m.aktifIsToplam} · {m.gecikenToplam}</td><td>Bugün</td></tr>
              <tr><th scope="row">Prim (tahakkuk · ödenen)<small>İptal edilen prim girmez</small></th><td className="rpk-sag">{money(m.primTahakkuk)} · {money(m.primOdenen)}</td><td>Tahakkuk · ödeme tarihi</td></tr>
            </tbody>
          </table>
        </div>
        {m.kazanimTarihsiz ? (
          <p className="rpk-panel-not">
            İmza tarihli sözleşmesi olmayan <b>{m.kazanimTarihsiz}</b> kazanılmış talep dönemde kazanılmış olabilir ama hiçbir döneme yazılmadı:
            kazanım tarihi tahmin edilmiyor (talebin son güncellemesi kazanım anı değil).
          </p>
        ) : null}
      </section>
    </div>

    {/* Döviz en sonda: TRY toplamlarına katılmaz, kura çevrilmez (09.12.2026 kuralı). */}
    <DovizTablosu girdi={girdi} satirlar={m.doviz} />
  </div>;
}

/*
  ANA GRAFİK: AYLIK ÜRETİM (10.12.2026). Bitiş ayından geriye altı ay;
  her ayda kazanılan talep (ilk imza ayı) ve tamamlanan iş (teslim ayı)
  yan yana. Eskiden sayfanın altındaydı ve kazanım `updated_at` ayıydı.
*/
function AnaGrafik({ m }: { m: PersonelModeli }) {
  const enYuksek = Math.max(1, ...m.aylik.map((a) => Math.max(a.kazanilan, a.tamamlanan)));
  const ilk = m.aylik[0]?.ay, son = m.aylik[m.aylik.length - 1]?.ay;
  const buAy = todayInIstanbul().slice(0, 7);
  const toplamKazanim = m.aylik.reduce((t, a) => t + a.kazanilan, 0);
  const toplamTamam = m.aylik.reduce((t, a) => t + a.tamamlanan, 0);
  return (
    <section className="rpk-panel" aria-labelledby="rpp-grafik">
      <header className="rpk-panel-bas">
        <div>
          <h2 id="rpp-grafik">Aylık üretim</h2>
          <p>{ilk && son ? `${ayYazisi(ilk)} – ${ayYazisi(son)}` : ""} · kazanılan talep (ilk imza ayı) ve tamamlanan iş (teslim ayı) · kişiye atanmış kayıtlar{son === buAy ? <> · <b className="rpf-kapsam">{ayYazisi(buAy)} devam ediyor</b></> : null}</p>
        </div>
        <div className="rpk-panel-ozet" data-tone="success"><b>{toplamKazanim} · {toplamTamam}</b><span>{m.aylik.length} ay kazanım · iş</span></div>
      </header>
      {m.aylik.some((a) => a.kazanilan || a.tamamlanan) ? <>
        <div className="rapor-aylik rpp-aylik" role="img" aria-label={`Aylık: ${m.aylik.map((a) => `${ayYazisi(a.ay)} ${a.kazanilan} kazanım, ${a.tamamlanan} tamamlanan iş`).join("; ")}`}>
          {m.aylik.map((a) => {
            const devam = a.ay === buAy;
            return <div key={a.ay} className={`rapor-aylik-sutun${devam ? " is-current" : ""}`}>
              <span className="rpp-adet">{a.kazanilan} · {a.tamamlanan}</span>
              <div className="rapor-aylik-cubuk is-ikili">
                <i className="is-gelir" style={cssVar("--h", `${a.kazanilan ? Math.max(3, (a.kazanilan / enYuksek) * 100) : 0}%`)} title={`${a.kazanilan} kazanım`} />
                <i className="is-cikis" style={cssVar("--h", `${a.tamamlanan ? Math.max(3, (a.tamamlanan / enYuksek) * 100) : 0}%`)} title={`${a.tamamlanan} tamamlanan iş`} />
              </div>
              <b>{a.etiket} {a.ay.slice(0, 4)}</b>
              <small>{devam ? "devam ediyor" : "kazanım · iş"}</small>
            </div>;
          })}
        </div>
        <div className="rpt-legend rpp-legend"><span><i className="is-kazanim" />Kazanılan talep (ilk imza ayı)</span><span><i className="is-tamam" />Tamamlanan iş (teslim ayı)</span></div>
      </> : <p className="rpt-empty-note">{ilk && son ? `${ayYazisi(ilk)} – ${ayYazisi(son)} arasında kazanılan talep ya da tamamlanan iş yok.` : "Kayıt yok."}</p>}
    </section>
  );
}

/* Satış tablosu: ekranda ilk 5 satır (ozet), çekmecede tamamı; Excel her zaman tamamı. */
function satisTablosu(m: PersonelModeli, enYuksekTutar: number, ozet: boolean) {
  return (
    <div className="rpt-table-wrap">
      <table className="rpt-table rpp-tablo" data-tablo="satis">
        <caption>
          Dönüşüm, kişiye atanmış ve bu dönemde açılmış talepten bugün kazanılmış olanların oranıdır; önceki dönemde açılıp bu dönemde kazanılan talep Kazanılan sütununda sayılır, dönüşüme girmez. Sözleşme tutarı, bu dönemde
          imzalanmış ve imza anında temsilcisi o kişi olan sözleşmelerin toplamıdır; talep sonradan başkasına devredilse de satış imzalayan temsilcide kalır (İK Hedefler ve satış primiyle aynı kural).
        </caption>
        {/* Hedef sütunu yalnızca hesaplanabilen dönemde: boş bir sütun, hedefin konmadığını değil tutturulmadığını
            düşündürürdü. Excel çıktısı da aynı koşula bakıyor (lib/rapor-personel, personelSayfalari). */}
        <thead><tr>
          <th>Personel</th>
          <th className="rpt-money">Açılan talep<small>açılış tarihi</small></th>
          <th className="rpt-money">Kazanılan<small>ilk imza tarihi</small></th>
          <th>Dönüşüm<small>açılandan kazanılan</small></th>
          <th className="rpt-money">Sözleşme<small>imza tarihi · imza anındaki temsilci</small></th>
          {m.hedefDonemUygun ? <th className="rpt-money">Hedef</th> : null}
          <th className="rpt-money">Prim<small>tahakkuk</small></th>
        </tr></thead>
        <tbody>
          {m.satis.map((s, i) => <tr key={s.id} className={ozet ? ozetDisi(i) : undefined}>
            <th scope="row">
              {/* Rapordan personel kaydına geçiş: satır zaten bir kişi. */}
              <Link href={`/panel/hr/${s.id}`} className="rapor-kayit-link"><b>{s.ad}</b></Link>
              <small>{s.unvan} · {s.departman}</small>
            </th>
            <td className="rpt-money">{s.talep}</td>
            <td className="rpt-money">{s.kazanilan}</td>
            <td className="rapor-pay">
              <div className="rapor-pay-cubuk"><i style={cssVar("--w", `${Math.max(2, s.donusum ?? 0)}%`)} /></div>
              <span>{s.donusum === null ? "—" : percent(s.donusum)}</span>
            </td>
            <td className="rpt-money">
              <div className="rapor-bekleme">
                <span>{money(s.sozlesmeTutari)}</span>
                <div className="rapor-pay-cubuk"><i style={cssVar("--w", `${Math.max(2, (s.sozlesmeTutari / enYuksekTutar) * 100)}%`)} /></div>
              </div>
              {s.sozlesmeAdet ? <small className="rapor-alt-not">{s.sozlesmeAdet} sözleşme</small> : null}
            </td>
            {m.hedefDonemUygun ? (
              <td className="rpt-money">
                {s.hedef === null ? <span className="rapor-alt-not">Hedef konmamış</span> : <>
                  {money(s.hedef)}
                  <small className="rapor-alt-not">{s.hedefGerceklesme === null ? "—" : percent(s.hedefGerceklesme)}</small>
                </>}
              </td>
            ) : null}
            <td className="rpt-money">
              {money(s.primTahakkuk)}
              {s.primOdenen ? <small className="rapor-alt-not">{money(s.primOdenen)} ödendi</small> : null}
            </td>
          </tr>)}
        </tbody>
      </table>
    </div>
  );
}

function operasyonTablosu(m: PersonelModeli, enYuksekIs: number, ozet: boolean) {
  return (
    <div className="rpt-table-wrap">
      <table className="rpt-table rpp-tablo" data-tablo="operasyon">
        <caption>
          Devam eden ve termini geçmiş iş sayıları bugünkü durumu gösterir, dönemden bağımsızdır. Tamamlanan iş teslim tarihine
          göre sayılır. İş asıl sorumlusuna sayılır; ek sorumluya da saymak toplamı şişirirdi.
        </caption>
        <thead><tr>
          <th>Personel</th>
          <th className="rpt-money">Devam eden<small>bugün</small></th>
          <th className="rpt-money">Tamamlanan<small>teslim tarihi</small></th>
          <th className="rpt-money">Termini geçmiş<small>bugün</small></th>
          <th className="rpt-money">Ortalama süre<small>başlangıç → teslim</small></th>
          <th className="rpt-money">Prim<small>tahakkuk</small></th>
        </tr></thead>
        <tbody>
          {m.operasyon.map((o, i) => <tr key={o.id} data-tone={o.geciken ? "danger" : undefined} className={ozet ? ozetDisi(i) : undefined}>
            <th scope="row">
              <Link href={`/panel/hr/${o.id}`} className="rapor-kayit-link"><b>{o.ad}</b></Link>
              <small>{o.unvan} · {o.departman}</small>
            </th>
            <td className="rpt-money">
              <div className="rapor-bekleme">
                <span>{o.aktifIs}</span>
                <div className="rapor-pay-cubuk"><i style={cssVar("--w", `${Math.max(4, (o.aktifIs / enYuksekIs) * 100)}%`)} /></div>
              </div>
            </td>
            <td className="rpt-money">{o.tamamlanan || "—"}</td>
            <td className="rpt-money">{o.geciken || "—"}</td>
            <td className="rpt-money">{o.ortSureGun === null ? "—" : `${o.ortSureGun} gün`}</td>
            <td className="rpt-money">
              {money(o.primTahakkuk)}
              {o.primOdenen ? <small className="rapor-alt-not">{money(o.primOdenen)} ödendi</small> : null}
            </td>
          </tr>)}
        </tbody>
      </table>
    </div>
  );
}

function hedefListesi(hedefliler: PersonelModeli["satis"], ozet: boolean) {
  return (
    <ul className="rpt-hedef">
      {hedefliler.map((s, i) => (
        <li key={s.id} className={ozet ? ozetDisi(i) : undefined}>
          <div className="rpt-hedef-top">
            <Link href={`/panel/hr/${s.id}`} className="rapor-kayit-link"><b>{s.ad}</b></Link>
            <span>{s.hedefGerceklesme === null ? "—" : percent(s.hedefGerceklesme)}</span>
          </div>
          {/* Çubuk %100'de duruyor ama yazı gerçeği söylüyor: hedefi iki katı aşan satırı ekranın dışına
              taşan bir çubukla çizmek listeyi okunmaz yapardı. */}
          <div className="rpt-hedef-track" data-tuttu={(s.hedefGerceklesme ?? 0) >= 100 ? "evet" : undefined}>
            <i style={cssVar("--w", `${Math.max(2, Math.min(100, s.hedefGerceklesme ?? 0))}%`)} />
          </div>
          <div className="rpt-hedef-alt">{money(s.sozlesmeTutari)} / {money(s.hedef ?? 0)}</div>
        </li>
      ))}
    </ul>
  );
}

/* Döviz: kişi başına imzalanan döviz sözleşmesi; kura çevrilmez, TRY toplamlarına katılmaz. Excel "Döviz" sekmesiyle aynı satırlar. */
function DovizTablosu({ girdi, satirlar }: { girdi: RaporGirdisi; satirlar: readonly DovizSatiri[] | undefined }) {
  const l = (satirlar ?? []).filter((d) => d.tutar);
  if (!l.length) return null;
  const tablo = (ozet: boolean) => (
    <div className="rpk-tablo-kap">
      <table className="rpk-tablo">
        <thead><tr><th scope="col">Para birimi</th><th scope="col">Personel</th><th scope="col" className="rpk-sag">Sözleşme</th><th scope="col" className="rpk-sag">Tutar</th></tr></thead>
        <tbody>
          {l.map((d, i) => <tr key={`${d.paraBirimi}-${d.olcut}`} className={ozet ? ozetDisi(i) : undefined}>
            <th scope="row">{d.paraBirimi}</th>
            <td>{d.olcut.replace(/^Satış · /, "")}</td>
            <td className="rpk-sag">{d.adet ?? "—"}</td>
            <td className="rpk-sag">{dovizYaz(d.tutar ?? 0, d.paraBirimi)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  );
  return (
    <section className="rpk-doviz" aria-labelledby="rpp-doviz">
      <header className="rpk-bolum-bas"><h2 id="rpp-doviz">Döviz sözleşmeleri</h2><span>İmza tarihi · TRY toplamlarına katılmaz · kura çevrilmez</span></header>
      {tablo(true)}
      <TumunuGor girdi={girdi} anahtar="personel_doviz" adet={l.length} baslik="Döviz sözleşmeleri" birim="satır" tam={() => tablo(false)} />
    </section>
  );
}
