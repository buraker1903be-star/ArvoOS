import Link from "next/link";
import { MobilSatir } from "../crm/table-cells";
import { notFound } from "next/navigation";
import { modulGerekKosullu } from "@/lib/modul-kapisi";
import { kimlikMi } from "@/lib/kimlik";
import { getPanelContext } from "@/lib/panel-context";
import { formatPhone } from "@/lib/format-phone";
import { formatPersonName } from "@/lib/format-name";
import { waMeAdresi } from "@/lib/wa-me";
import { postaDurumu } from "@/lib/posta-hesabi";
import { ILETISIM_ALANLARI, KUNYE_ALANLARI, KUNYE_EN_UZUN, doluAlanlar, type Kunye } from "@/lib/musteri-kunyesi";
import { PostaAkisi, WhatsappAkisi, musteriPostalari, musteriWhatsapp, type PostaKonusmasi } from "../crm/musteri-yazismalari";
import { findCustomerHistory, LOOKUP_MAX_ITEMS, formatHistoryDate, type CustomerHistoryResult, type HistoryKind } from "../crm/customer-history-query";
import { buildAccountBalances, hareketToplamlari } from "../finance/account-balances";
import { KanalDugmesi } from "../crm/kayit-detay/kanal-dugmesi";
import { ozetZamani } from "../crm/kayit-detay/akis-kanallari";
import { getWhatsappStatus } from "@/lib/whatsapp-status";
import { PanelModal } from "../components/panel-modal";
import { PanelDrawer } from "../components/panel-drawer";
import { CariHesapIcerigi } from "../accounts/cari-hesap";
import { musteriBilgileriniKaydet } from "./actions";
import { SatirTiklama } from "../crm/satir-tiklama";
import "../crm/crm.css";
import "../crm/kayit-detay/kayit-detay.css";
import "../components/kayit-formu.css";
import "../finance/finance.css";

/*
  MÜŞTERİ DETAYI (2026-10): CRM'in müşteri sayfası ile Finans'ın
  "Müşteriler" detayı TEK sayfa. İki adresten açılıyor, içerik aynı:

    /panel/crm/musteri/[talep]   müşterinin bir talebinden
    /panel/finance/musteri/[cari] müşterinin carisinden (Müşteriler listesi)

  İki adres modül kapısı yüzünden: /panel/crm altı CRM'i, /panel/finance
  altı finansı istiyor; yalnızca finansı olan biri de müşteriyi
  görebilmeli. Adreste telefon ya da ad yazmıyor (kişisel veri URL'ye
  girmez): kayıt kimlikleri var.

  Eskiden cari hesap ayrı bir sayfaydı (/panel/accounts/[id]) ve müşteri
  sayfasıyla arasında gidip gelmek gerekiyordu; artık "Cari hesap"
  düğmesi ortada bir pencere açıyor ("Müşteri sorgula" gibi). Eski adres
  bu sayfaya, pencere açık olarak yönleniyor (?pencere=cari).

  Müşterinin bilgileri ve künyesi buradan düzenleniyor ("Bilgileri
  düzenle"): iletişim ve künye en son talebe, vergi/adres bilgisi cariye
  yazılıyor (bkz. ./actions.ts).
*/

type Mesaj = { id: string; sender_type: "customer" | "staff"; sender_name: string; body: string; created_at: string; read_at: string | null; contract_id: string | null; workflow_id: string | null };
type Talep = { id: string; customer_name: string; contact_phone: string | null; contact_email: string | null; request_details: Record<string, unknown> | null; source: string | null; created_at: string };
type Cari = { id: string; name: string; phone: string | null; email: string | null; tax_number: string | null; tax_office: string | null; address: string | null };

const TUR_SIRASI: HistoryKind[] = ["request", "proposal", "contract", "job"];
const TUR_ADLARI: Record<HistoryKind, string> = { request: "Talep", proposal: "Teklif", contract: "Sözleşme", job: "İş" };
const money = (kurus: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(kurus / 100);
const TALEP_ALANLARI = "id,customer_name,contact_phone,contact_email,request_details,source,created_at";

export async function MusteriDetayi({ talepId, cariId, pencere, adres, kayit }: {
  talepId?: string;
  cariId?: string;
  /** ?kayit=: kayıtlar tablosunun tür süzgeci (request, proposal, contract, job). */
  kayit?: string;
  /** ?pencere=cari: cari penceresi açık başlar (eski cari adresinden gelen). */
  pencere?: string;
  /** Sayfanın kendi adresi: pencere kapanınca parametresiz buraya dönülür. */
  adres: string;
}) {
  const context = await getPanelContext();
  const { supabase, membership, modules, izin } = context;
  const org = membership.organization_id;
  const crmVar = modules.some((m) => m.code === "crm");
  const cariModulu = modules.some((m) => m.code === "accounts");
  /* Cari tutarları (bakiye, borç, tahsilat) finans yetkisiyle (09.12.2026, 20261209035723):
     cari hareketleri artık yalnız finans yetkilisi okuyor. Eskiden bu kart herkese bakiye
     gösteriyordu; RLS daralınca yetkisiz kişide hareketler boş gelecek ve bakiye sözleşme
     borcunun TAMAMI görünecekti — tahsilat hiç düşülmeden, emin emin yanlış. */
  const cariTutarGorur = izin("finance.gor");

  /* Bozuk/kırpılmış kimlik "kayıt yok"tur (lib/kimlik). Bu bileşen eskiden
     okuma hatasını yutup notFound veriyordu, yani bozuk kimlik tesadüfen
     doğru davranıyordu; hata yutmayı kaldırırken (231ac64) biçim denetimi
     onun yerine konmamıştı ve üç adres birden çökmeye başladı
     (crm/musteri, finance/musteri ve oraya inen eski accounts/[id]). */
  if ((talepId && !kimlikMi(talepId)) || (cariId && !kimlikMi(cariId))) notFound();

  /* ---- Çapa: müşterinin bir talebi ve/veya carisi ---- */
  let talep: Talep | null = null;
  if (talepId) {
    /* Kapalı modül çökme ekranı değil: fırlatmak "Bir sorun oluştu · Hata
       kodu: …" veriyordu. Bu iki kapı, 28 SAYFAYI dönüştüren değişiklikte
       ortak bir BİLEŞENDE durduğu için gözden kaçmıştı. */
    modulGerekKosullu(crmVar, "crm");
    const { data, error } = await supabase.from("crm_opportunities").select(TALEP_ALANLARI).eq("id", talepId).eq("organization_id", org).maybeSingle();
    /* Okunamayan kayıt "kayıt yok" DEĞİL: hata yutulunca sayfa, var olan
       bir müşteri için "bulunamadı" diyordu — emin emin yanlış. */
    if (error) throw new Error("Müşteri talebi okunamadı: " + error.message);
    if (!data) notFound();
    talep = data as Talep;
  }
  let cariKaydi: Cari | null = null;
  if (cariId) {
    modulGerekKosullu(cariModulu, "accounts");
    const { data, error } = await supabase.from("account_parties").select("id,name,phone,email,tax_number,tax_office,address").eq("id", cariId).eq("organization_id", org).maybeSingle();
    if (error) throw new Error("Cari hesap okunamadı: " + error.message);
    if (!data) notFound();
    cariKaydi = data as Cari;
    /* Cariden açıldıysa CRM tarafı carinin en son sözleşmesinin talebinden:
       kayıtlar, künye ve yazışmalar oradan bulunuyor. */
    if (crmVar) {
      const { data: sozlesme } = await supabase.from("crm_contracts").select("opportunity_id").eq("organization_id", org).eq("party_id", cariId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (sozlesme?.opportunity_id) {
        const { data: t } = await supabase.from("crm_opportunities").select(TALEP_ALANLARI).eq("id", sozlesme.opportunity_id).eq("organization_id", org).maybeSingle();
        talep = (t as Talep | null) ?? null;
      }
    }
  }

  /* ---- Kayıtlar (CRM): sorgulama penceresiyle aynı sorgu ve yetki kuralı ---- */
  let gecmis: CustomerHistoryResult | null = null;
  if (crmVar && talep) {
    gecmis = await findCustomerHistory(context, { phone: talep.contact_phone, name: talep.customer_name }, { maxItems: LOOKUP_MAX_ITEMS });
  }
  const kayitlar = gecmis?.items ?? [];
  /* Tür süzgeci öteki listeler gibi (12.10.2026): çip ve şerit aynı süzgeç.
     Eskiden kayıtlar tek tabloda karışık listeleniyordu. */
  const seciliTur = TUR_SIRASI.includes(kayit as HistoryKind) ? (kayit as HistoryKind) : null;
  const gorunenKayitlar = seciliTur ? kayitlar.filter((k) => k.kind === seciliTur) : kayitlar;
  const turAdresi = (tur: HistoryKind | null) => (tur ? `${adres}?kayit=${tur}` : adres);
  const kimlikIleri = (anahtar: string) => kayitlar.filter((k) => k.key.startsWith(`${anahtar}:`)).map((k) => k.key.slice(anahtar.length + 1));
  const sozlesmeIdleri = kimlikIleri("contract");
  const isIdleri = kimlikIleri("job");

  /*
    MÜŞTERİNİN CARİLERİ: açılan cari ve müşterinin sözleşmelerinin bağlı
    olduğu bütün cariler. Aynı müşteri için birden çok cari açılmış
    olabiliyor (09.10.2026'da bir müşterinin üç sözleşmesi iki cariye
    dağılmıştı); eskiden yalnızca ilk sözleşmenin carisi alınıyordu ve
    talepten açılan sayfa ile cariden açılan sayfa farklı bakiye
    gösteriyordu. Şeritteki bakiye hepsinin toplamı, pencerede her cari
    ayrı bölüm.
  */
  let cariIdleri: string[] = cariId ? [cariId] : [];
  if (cariModulu && sozlesmeIdleri.length) {
    const { data: partyRows } = await supabase.from("crm_contracts").select("party_id").eq("organization_id", org).in("id", sozlesmeIdleri).not("party_id", "is", null);
    cariIdleri = [...new Set([...cariIdleri, ...((partyRows ?? []) as { party_id: string }[]).map((r) => r.party_id)])];
  }

  /* ---- Cari özeti (şeritteki açık bakiye, bütün carilerin toplamı) ---- */
  let bakiye: number | null = null;
  let cariToplam: { debt: number; collections: number } | null = null;
  let cariler: { id: string; name: string }[] = [];
  if (cariModulu && cariIdleri.length) {
    const [{ data: partyData }, { data: partyContracts }] = await Promise.all([
      supabase.from("account_parties").select(cariTutarGorur ? "id,name,phone,email,tax_number,tax_office,address,account_entries(id,entry_type,amount,source_type,transaction_date,description)" : "id,name,phone,email,tax_number,tax_office,address").eq("organization_id", org).in("id", cariIdleri),
      supabase.from("crm_contracts").select("party_id,amount").eq("organization_id", org).in("party_id", cariIdleri).in("status", ["signed", "completed"]),
    ]);
    // Açılan cari önce; sonra müşterinin diğer carileri.
    const partiler = ((partyData ?? []) as unknown as (Cari & { account_entries: unknown })[]).sort((a, b) => cariIdleri.indexOf(a.id) - cariIdleri.indexOf(b.id));
    if (partiler.length) {
      cariKaydi ??= partiler[0];
      cariler = partiler.map((p) => ({ id: p.id, name: p.name }));
    }
    if (partiler.length && cariTutarGorur) {
      /* Bakiye işlevi artık toplam alıyor; bu ekran hareketleri zaten
         okuyor (ayrıntı penceresinde gösteriliyor), toplamı aynı
         kuraldan çıkarıyor. */
      const { accounts, totals } = buildAccountBalances(
        partiler.map((p) => ({ id: p.id, ...hareketToplamlari((p as { account_entries?: never[] }).account_entries) })),
        (partyContracts ?? []) as { party_id: string | null; amount: number }[],
      );
      bakiye = (accounts as unknown as { balance: number }[]).reduce((toplam, a) => toplam + a.balance, 0);
      cariToplam = { debt: totals.debt, collections: totals.collections };
    }
  }
  const cariKimligi = cariKaydi?.id ?? null;

  /* ---- Takip ekranı mesajları (sözleşmeler ve işler üzerinden) ---- */
  const [sozlesmeMesajlari, isMesajlari] = await Promise.all([
    sozlesmeIdleri.length ? supabase.from("customer_file_messages").select("id,sender_type,sender_name,body,created_at,read_at,contract_id,workflow_id").eq("organization_id", org).in("contract_id", sozlesmeIdleri) : Promise.resolve({ data: [] }),
    isIdleri.length ? supabase.from("customer_file_messages").select("id,sender_type,sender_name,body,created_at,read_at,contract_id,workflow_id").eq("organization_id", org).in("workflow_id", isIdleri) : Promise.resolve({ data: [] }),
  ]);
  const mesajlar = [...new Map([...((sozlesmeMesajlari.data ?? []) as Mesaj[]), ...((isMesajlari.data ?? []) as Mesaj[])].map((m) => [m.id, m])).values()]
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  /* ---- Kimlik: en güncel talepten, yoksa cariden ---- */
  const hamAd = gecmis?.kunye?.name ?? talep?.customer_name ?? cariKaydi?.name ?? "Müşteri";
  const musteri = formatPersonName(hamAd) || hamAd;
  const telefon = gecmis?.kunye?.phone ?? talep?.contact_phone ?? cariKaydi?.phone ?? null;
  const eposta = gecmis?.kunye?.email ?? talep?.contact_email ?? cariKaydi?.email ?? null;
  /* Künye: en güncel taleplerden derlenmiş hali (sorgulama penceresiyle
     aynı); yoksa çapa talebinki. Düzenleme EN SON talebe yazılır. */
  const kunye: Kunye = gecmis?.kunye?.alanlar && Object.keys(gecmis.kunye.alanlar).length ? gecmis.kunye.alanlar : ((talep?.request_details ?? {}) as Kunye);
  const kunyeSatirlari = doluAlanlar(kunye);
  const enSonTalep = gecmis?.musteriSayfasiTalepId ?? talep?.id ?? null;

  /* ---- Yazışmalar: kayıt sayfalarıyla aynı kural ---- */
  const [{ numara: waNumara, mesajlar: whatsapp }, whatsappEntegre] = await Promise.all([
    crmVar ? musteriWhatsapp(org, telefon) : Promise.resolve({ numara: null, mesajlar: [] }),
    /* WhatsApp düğmesi yalnızca kurumun kendi hesabı bağlıysa (detay sayfalarıyla aynı kural). */
    crmVar ? getWhatsappStatus(org).then((durum) => durum.connected && durum.status !== "disabled") : Promise.resolve(false),
  ]);
  /* Posta sekmesinin koşulu menüdekiyle aynı (app/panel/layout.tsx):
     ortak kutuyu görebilen (posta.gor) ve kutu bağlı. */
  const postaGorur = izin("posta.gor") && (await postaDurumu(org)).durum === "bagli";
  const postalar: PostaKonusmasi[] = postaGorur
    ? await musteriPostalari(supabase, org, { talepIdleri: [...new Set([...(talep ? [talep.id] : []), ...kimlikIleri("request")])], eposta })
    : [];

  const ilkKayit = kayitlar.length ? kayitlar[kayitlar.length - 1]?.dateLabel : talep ? formatHistoryDate(talep.created_at) : null;
  const sonSatis = kayitlar.find((k) => k.personRole === "Satış")?.person ?? null;
  const sonOperasyon = kayitlar.find((k) => k.personRole === "Operasyon")?.person ?? null;

  /* ---- Düzenleme yetkisi: her kayıt kendi yetkisiyle ---- */
  const talepDuzenler = crmVar && Boolean(enSonTalep) && izin("crm.talep.yonet");
  const cariDuzenler = cariModulu && Boolean(cariKimligi) && izin("finance.cari.yonet");

  const sonMesajZamani = mesajlar.filter((m) => m.sender_type === "customer").map((m) => m.created_at).sort().at(-1) ?? null;
  const sonPostaZamani = postalar.map((posta) => posta.son_mesaj_at ?? "").sort().at(-1) || null;

  return (
    <main className="talep musteri-sayfa kd-tek-sayfa">
      <header className="talep-bas">
        <div className="talep-bas-metin">
          <small className="panel-kicker">MÜŞTERİ</small>
          <h1>{musteri}</h1>
        </div>
        <div className="talep-bas-eylem">
          {talepDuzenler || cariDuzenler ? (
            <PanelDrawer triggerLabel="Bilgileri düzenle" triggerClassName="panel-secondary" kicker={`MÜŞTERİ · ${musteri}`} title="Müşteri bilgilerini düzenle" description="İletişim bilgileri CRM ile Finans arasında ortak; tek yerden değişir.">
              {/* DÜZEN (2026-10): talep, teklif ve sözleşme formlarıyla aynı
                  ortak düzen (components/kayit-formu.css). Eskiden bölüm
                  başlıkları h3, girilen metin kalın ve zorunlu alan belirsizdi. */}
              <form className="panel-form kayit-formu" action={musteriBilgileriniKaydet}>
                {talepDuzenler && enSonTalep ? <input type="hidden" name="opportunity_id" value={enSonTalep} /> : null}
                {cariDuzenler && cariKimligi ? <input type="hidden" name="party_id" value={cariKimligi} /> : null}
                {talepDuzenler ? (
                  <>
                    <p className="wide kayit-formu-bolum">İletişim</p>
                    {ILETISIM_ALANLARI.map((alan) => (
                      <label key={alan.anahtar} className={alan.anahtar === "customer_name" ? "wide" : undefined}>
                        <span>{alan.etiket}{alan.zorunlu ? <b className="req" aria-hidden="true">*</b> : null}</span>
                        <input
                          name={alan.anahtar}
                          type={alan.tur ?? "text"}
                          required={alan.zorunlu}
                          maxLength={KUNYE_EN_UZUN}
                          defaultValue={(alan.anahtar === "customer_name" ? hamAd : alan.anahtar === "contact_phone" ? telefon : eposta) ?? ""}
                          placeholder={alan.ornek}
                        />
                      </label>
                    ))}
                    <p className="wide kayit-formu-bolum">Künye</p>
                    <p className="wide kayit-formu-not">En son talebe yazılır; müşterinin eski talepleri olduğu gibi kalır.</p>
                    {KUNYE_ALANLARI.map((alan) => (
                      <label key={alan.anahtar}>
                        {alan.etiket}
                        <input name={alan.anahtar} maxLength={KUNYE_EN_UZUN} defaultValue={kunye[alan.anahtar] ?? ""} placeholder={alan.ornek} />
                      </label>
                    ))}
                  </>
                ) : null}
                {cariDuzenler ? (
                  <>
                    {/* Ad, telefon ve e-posta talep ile cari arasında SENKRON
                        (20261009082529): talep yetkisi varsa yukarıdaki alanlar
                        cariye de yansır, burada yalnızca cariye özgü bilgiler.
                        Talep yetkisi yoksa bu üç alan cariden düzenlenir ve
                        taleplere yansır. */}
                    <p className="wide kayit-formu-bolum">Fatura bilgileri</p>
                    {!talepDuzenler ? (
                      <>
                        <label className="wide"><span>Ad soyad / unvan<b className="req" aria-hidden="true">*</b></span><input name="cari_ad" required minLength={2} maxLength={180} defaultValue={cariKaydi?.name ?? ""} /></label>
                        <label>Telefon<input name="cari_telefon" type="tel" maxLength={80} defaultValue={cariKaydi?.phone ?? ""} /></label>
                        <label>E-posta<input name="cari_eposta" type="email" maxLength={240} defaultValue={cariKaydi?.email ?? ""} /></label>
                      </>
                    ) : null}
                    <label>Vergi no<input name="tax_number" maxLength={40} placeholder="VKN / TCKN" defaultValue={cariKaydi?.tax_number ?? ""} /></label>
                    <label>Vergi dairesi<input name="tax_office" maxLength={120} defaultValue={cariKaydi?.tax_office ?? ""} /></label>
                    <label className="wide">Adres<textarea name="address" rows={2} maxLength={500} placeholder="Fatura adresi" defaultValue={cariKaydi?.address ?? ""} /></label>
                  </>
                ) : null}
                <p className="wide kayit-formu-not">
                  {talepDuzenler ? "Ad, telefon ve e-posta müşterinin taleplerinde, işlerinde ve carisinde birlikte güncellenir." : "Ad, telefon ve e-posta müşterinin taleplerinde ve işlerinde de güncellenir."}
                </p>
                <div className="wide panel-form-actions kayit-formu-eylem">
                  <p><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p>
                  <button className="panel-primary">Değişiklikleri kaydet</button>
                </div>
              </form>
            </PanelDrawer>
          ) : null}
          {talepId ? <Link className="panel-secondary" href={`/panel/crm/requests/${talepId}`}>Talebe dön</Link> : null}
          {cariId ? <Link className="panel-secondary" href="/panel/finance">Müşteriler</Link> : null}
        </div>
      </header>

      {/*
        DETAY DÜZENİ (03.11.2026, iş, talep, teklif ve sözleşme detayıyla
        aynı): solda üstte müşteri ve iletişim kartları, altlarında cari
        hesap ve özet; sağda müşterinin kayıtları. Eskiden üstte bir sayı
        şeridi, solda uzun bir bilgi listesi (vergi, adres, künye), sağda
        sekmeli bir yazışma sütunu vardı. Şerit Kayıtlar kartının
        süzgeçleriyle aynı işi görüyordu; künye ve fatura bilgileri artık
        "Müşteri ayrıntıları" penceresinde, yazışmalar ortada açılan
        pencerelerde (rozet okununca söner).
      */}
      <div className="kd-duzen-v4 kd-tek-ekran">
        <section className="panel-card opd-kart opd-musteri kd-musteri" aria-label="Müşteri">
          <div className="talep-musteri-kimlik">
            <span className="talep-avatar" aria-hidden="true">{musteri.split(/\s+/).slice(0, 2).map((p) => p[0]?.toLocaleUpperCase("tr")).join("")}</span>
            <div>
              <h2>{musteri}</h2>
              <small>{gecmis?.lastContactLabel ? `Son kayıt ${gecmis.lastContactLabel}` : cariKimligi ? "Müşteri · cari hesap" : "Müşteri"}</small>
            </div>
          </div>
          {telefon || eposta ? (
            <div className="opd-iletisim-dugmeleri">
              {telefon ? <a className="panel-secondary" href={`tel:${telefon}`}>Ara</a> : null}
              {telefon ? <a className="panel-secondary" href={waMeAdresi(telefon, `Merhaba ${musteri},`)} target="_blank" rel="noreferrer">WhatsApp</a> : null}
              {eposta ? <a className="panel-secondary" href={`mailto:${eposta}`}>E-posta</a> : null}
            </div>
          ) : null}
          <dl className="talep-liste opd-musteri-liste">
            <div><dt>Telefon</dt><dd>{formatPhone(telefon) || <em>Yok</em>}</dd></div>
            <div><dt>E-posta</dt><dd>{eposta || <em>Yok</em>}</dd></div>
            {crmVar ? <div className="is-grup"><dt>Satış temsilcisi</dt><dd>{sonSatis ?? <em>—</em>}</dd></div> : null}
            {sonOperasyon ? <div><dt>Operasyon</dt><dd>{sonOperasyon}</dd></div> : null}
          </dl>
          {gecmis?.matchedBy === "name" ? (
            <p className="talep-bos cari-not">Kayıtlar ad soyadla eşleşti; telefonu farklı kayıtlar başka bir kişiye ait olabilir.</p>
          ) : null}
          <PanelModal
            triggerClassName="panel-secondary opd-ayrinti-dugme"
            triggerLabel="Müşteri ayrıntıları"
            title={musteri}
            description="Fatura bilgileri, künye ve ilk kayıt."
            kicker="MÜŞTERİ"
            boy="buyuk"
          >
            <div className="opd-ayrinti">
              <section className="opd-ayrinti-bolum">
                <h3>İletişim</h3>
                <dl className="talep-liste">
                  <div><dt>Telefon</dt><dd>{formatPhone(telefon) || <em>Yok</em>}</dd></div>
                  <div><dt>E-posta</dt><dd>{eposta || <em>Yok</em>}</dd></div>
                  {ilkKayit ? <div><dt>İlk kayıt</dt><dd>{ilkKayit}</dd></div> : null}
                  {talep?.source ? <div><dt>Kaynak</dt><dd>{talep.source}</dd></div> : null}
                </dl>
              </section>
              <section className="opd-ayrinti-bolum">
                <h3>Fatura bilgileri</h3>
                {cariKaydi?.tax_number || cariKaydi?.tax_office || cariKaydi?.address ? (
                  <dl className="talep-liste">
                  {cariKaydi?.tax_number ? <div><dt>Vergi no</dt><dd>{cariKaydi.tax_number}</dd></div> : null}
                  {cariKaydi?.tax_office ? <div><dt>Vergi dairesi</dt><dd>{cariKaydi.tax_office}</dd></div> : null}
                  {cariKaydi?.address ? <div><dt>Adres</dt><dd>{cariKaydi.address}</dd></div> : null}
                  </dl>
                ) : <p className="talep-bos">Fatura bilgisi girilmemiş.</p>}
              </section>
              <section className="opd-ayrinti-bolum is-genis">
                <h3>Künye</h3>
                {kunyeSatirlari.length ? (
                  <dl className="talep-liste">
                    {kunyeSatirlari.map((alan) => <div key={alan.anahtar}><dt>{alan.etiket}</dt><dd>{alan.deger}</dd></div>)}
                  </dl>
                ) : <p className="talep-bos">Künye girilmemiş. “Bilgileri düzenle” ile eklenir.</p>}
              </section>
            </div>
          </PanelModal>
        </section>

        <section className="panel-card opd-kart kd-iletisim" aria-label="İletişim">
          <h2 className="opd-kart-baslik">İletişim</h2>
          <h3 className="opd-kanal-grup">Müşteri</h3>
          <p className="opd-kanal-ozet">
            {sonMesajZamani ? <>Son mesaj <time dateTime={sonMesajZamani}>{ozetZamani(sonMesajZamani)}</time></> : sonPostaZamani ? <>Son posta <time dateTime={sonPostaZamani}>{ozetZamani(sonPostaZamani)}</time></> : "Henüz yazışma yok"}
          </p>
          {crmVar ? (
            <KanalDugmesi
              anahtar={`kanal:musteri:${talepId ?? cariId}:mesaj`}
              etiket="Mesajlar"
              olaylar={mesajlar.filter((m) => m.sender_type === "customer" && !m.read_at).map((m) => m.created_at)}
              title={musteri}
              description="Müşterinin takip ekranından yazdıkları; yanıt için ilgili iş ya da sözleşmeyi açın."
              kicker="MÜŞTERİ MESAJLARI"
            >
            <div className="musteri-mesajlar">
              {mesajlar.length ? (
                <ul className="cari-hareketler">
                  {mesajlar.map((m) => {
                    const href = m.workflow_id ? `/panel/operations/${m.workflow_id}?pencere=mesajlar` : m.contract_id ? `/panel/crm/contracts/${m.contract_id}` : null;
                    const icerik = (
                      <span className="cari-hareket-metin">
                        <b>{m.sender_type === "customer" ? musteri : formatPersonName(m.sender_name)}{m.sender_type === "customer" && !m.read_at ? " · yeni" : ""}</b>
                        <small className="musteri-mesaj-govde">{m.body || "Bu mesaj silindi"}</small>
                        <small>{formatHistoryDate(m.created_at)}</small>
                      </span>
                    );
                    return <li key={m.id}>{href ? <Link href={href}>{icerik}</Link> : icerik}</li>;
                  })}
                </ul>
              ) : (
                <p className="ic-akis-bos">Müşteri takip ekranından mesaj yazmamış.</p>
              )}
            </div>
            </KanalDugmesi>
          ) : null}
          {crmVar && whatsappEntegre ? (
            <KanalDugmesi
              anahtar={`kanal:musteri:${talepId ?? cariId}:whatsapp`}
              etiket="WhatsApp"
              olaylar={whatsapp[0]?.direction === "inbound" ? [whatsapp[0].createdAt] : []}
              title={musteri}
              kicker="WHATSAPP"
            >
              <WhatsappAkisi mesajlar={whatsapp} numara={waNumara} musteri={musteri} />
            </KanalDugmesi>
          ) : null}
          {postaGorur ? (
            <KanalDugmesi
              anahtar={`kanal:musteri:${talepId ?? cariId}:posta`}
              etiket="Postalar"
              olaylar={postalar.filter((posta) => posta.okunmamis).map((posta) => posta.son_mesaj_at ?? "").filter(Boolean)}
              title={musteri}
              kicker="POSTALAR"
            >
              <PostaAkisi postalar={postalar} epostaVar={Boolean(eposta)} />
            </KanalDugmesi>
          ) : null}
          {!crmVar && !postaGorur ? <p className="talep-bos">Yazışmaları görmek için CRM modülü gerekiyor.</p> : null}
        </section>

        {/* CARİ HESAP: eskiden başlıktaki birincil düğmeydi; bakiye ve hesap aynı kartta. */}
        <section className="panel-card opd-kart kd-alt-sol" aria-label="Cari hesap">
          <h3 className="opd-kanal-grup">Cari hesap</h3>
          {cariKimligi && !cariTutarGorur ? (
            <p className="talep-bos">Cari tutarları finans yetkisiyle görünür.</p>
          ) : cariKimligi ? (
            <>
              <p className="kd-buyuk-rakam" data-tone={bakiye !== null && bakiye > 0 ? "warning" : "success"}>
                {bakiye !== null ? money(bakiye) : "—"}
                <small>{bakiye !== null && bakiye > 0 ? "açık bakiye" : "açık bakiye yok"}{cariler.length > 1 ? ` · ${cariler.length} cari` : ""}</small>
              </p>
              {/*
                Borç ve tahsilat kartta (03.11.2026): eskiden kartta yalnızca
                bakiye vardı ve kartın kalanı boş duruyordu; "ne kadarı
                ödendi" sorusu için cari penceresini açmak gerekiyordu.
                Sayılar bakiyeyle aynı hesaptan (buildAccountBalances).
              */}
              {cariToplam && cariToplam.debt > 0 ? (
                <>
                  <span className="kd-kutu-cubuk" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round((cariToplam.collections / cariToplam.debt) * 100))}%` }} /></span>
                  <dl className="talep-liste opd-musteri-liste">
                    <div><dt>Toplam borç</dt><dd>{money(cariToplam.debt)}</dd></div>
                    <div><dt>Tahsil edilen</dt><dd>{money(cariToplam.collections)}</dd></div>
                    <div><dt>Tahsilat oranı</dt><dd>%{Math.min(100, Math.round((cariToplam.collections / cariToplam.debt) * 100))}</dd></div>
                  </dl>
                </>
              ) : null}
            <PanelModal
              triggerLabel="Cari hesabı aç"
              triggerClassName="panel-secondary opd-ayrinti-dugme"
              kicker="CARİ HESAP"
              title={musteri}
                              description={bakiye !== null ? `Açık bakiye ${money(bakiye)}${cariler.length > 1 ? ` · ${cariler.length} cari` : ""}` : undefined}
              boy="ekran"
              baslangicAcik={pencere === "cari"}
              kapaninca={pencere === "cari" ? adres : undefined}
            >
              {cariler.length > 1 ? (
                <p className="cari-coklu-not">Bu müşterinin {cariler.length} cari hesabı var; bakiye hepsinin toplamı. Aynı kişiye ait ise tek cariye taşınması önerilir.</p>
              ) : null}
              {cariler.map((c) => (
                <section key={c.id} className="cari-pencere-bolum" aria-label={c.name}>
                  {cariler.length > 1 ? <h3 className="cari-pencere-ad">{c.name}</h3> : null}
                  <CariHesapIcerigi partyId={c.id} />
                </section>
              ))}
            </PanelModal>
            </>
          ) : <p className="talep-bos">{cariModulu ? "Bu müşterinin cari hesabı yok; ilk sözleşmeyle açılır." : "Cari hesap için Finans modülü gerekiyor."}</p>}
        </section>

        {/* ÖZET: eskiden sayfanın üstündeki şeritteydi (tür sayıları Kayıtlar kartının süzgeçlerinde). */}
        <section className="panel-card opd-kart kd-alt-sag" aria-label="Özet">
          <h3 className="opd-kanal-grup">Özet</h3>
          <dl className="talep-liste opd-musteri-liste">
            <div><dt>Kayıt</dt><dd>{gecmis?.total ?? 0}</dd></div>
            {gecmis?.contractedLabel ? <div><dt>Sözleşme değeri</dt><dd>{gecmis.contractedLabel}</dd></div> : null}
            {ilkKayit ? <div><dt>İlk kayıt</dt><dd>{ilkKayit}</dd></div> : null}
            {gecmis?.lastContactLabel ? <div><dt>Son kayıt</dt><dd>{gecmis.lastContactLabel}</dd></div> : null}
          </dl>
        </section>

        <section className="panel-card talep-bilgi kd-ana" aria-label="Müşterinin kayıtları">
          <div className="cari-baslik">
            <h2>Kayıtlar</h2>
            <small>{gecmis?.total ?? 0} kayıt{gecmis?.limited ? ` · son ${kayitlar.length}` : ""}</small>
          </div>
          {kayitlar.length ? (
            <div className="ekip-suzgec talep-suzgec">
              <Link href={turAdresi(null)} scroll={false} className={!seciliTur ? "is-active" : undefined}>Tümü <small>{kayitlar.length}</small></Link>
              {TUR_SIRASI.map((tur) => {
                const adet = kayitlar.filter((k) => k.kind === tur).length;
                return adet ? <Link key={tur} href={turAdresi(tur)} scroll={false} className={seciliTur === tur ? "is-active" : undefined}>{TUR_ADLARI[tur]} <small>{adet}</small></Link> : null;
              })}
            </div>
          ) : null}
          {gorunenKayitlar.length ? (
            <div className="talep-tablo">
              {/* Satırın boş alanına tıklama da kaydı açar (crm/satir-tiklama.tsx). */}
              <SatirTiklama />
              <table className="crm-data-table" data-cols="musteri">
                <thead>
                  <tr>
                    <th>Tür</th>
                    <th>Kayıt</th>
                    <th className="crm-col-amount">Tutar</th>
                    <th>Durum</th>
                    <th className="crm-col-date">Tarih</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {gorunenKayitlar.map((k) => (
                    <tr key={k.key}>
                      <td className="crm-table-mono" data-label="Tür">
                        {k.canOpen ? <Link className="crm-row-link" href={k.href} aria-label={`${k.kindLabel}: ${k.title}`}>{k.kindLabel}</Link> : k.kindLabel}
                      </td>
                      <td data-label="Kayıt">
                        <span className="crm-table-title" title={k.title}>{k.title}</span>
                        <span className="crm-table-sub">{[k.detail, k.person ? `${k.personRole ?? ""} ${k.person}`.trim() : null].filter(Boolean).join(" · ")}</span>
                      </td>
                      <td className="crm-col-amount" data-label="Tutar">{k.amountLabel ?? "—"}</td>
                      <td data-label="Durum"><span className="status-pill" data-tone={k.tone}>{k.statusLabel}</span></td>
                      <td className="crm-col-date" data-label="Tarih">{k.dateLabel}</td>
                      <td className="crm-table-actions">{k.canOpen ? <span className="crm-row-chevron" aria-hidden="true">›</span> : null}</td>
                      <MobilSatir
                        href={k.canOpen ? k.href : null}
                        baslik={k.title}
                        durum={{ etiket: k.statusLabel, ton: k.tone }}
                        alt={[k.kindLabel, k.detail, k.person ? `${k.personRole ?? ""} ${k.person}`.trim() : null]}
                        isaretler={[
                          k.amountLabel ? { metin: k.amountLabel, ton: "guclu" } : null,
                          k.dateLabel ? { metin: k.dateLabel, ton: "sessiz" } : null,
                        ]}
                      />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="ic-akis-bos">
              {!crmVar ? "Talep, teklif ve sözleşme kayıtlarını görmek için CRM modülü gerekiyor." : seciliTur && kayitlar.length ? `Bu müşterinin ${TUR_ADLARI[seciliTur].toLocaleLowerCase("tr")} kaydı yok.` : talep ? "Bu müşterinin görebildiğiniz başka kaydı yok." : "Bu cariye bağlı bir talep ya da sözleşme yok."}
            </p>
          )}
          {gecmis?.scopedToAssigned ? <p className="talep-bos cari-not">Yalnızca size atanmış kayıtlar listeleniyor.</p> : null}
        </section>
      </div>
    </main>
  );
}
