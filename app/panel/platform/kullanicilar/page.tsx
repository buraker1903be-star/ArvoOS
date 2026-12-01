import { konsolAlaniniAc } from "../konsol-alani";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { ikincil } from "../konsol-oku";
import { createAdminClient } from "@/lib/supabase/admin";
import { getMemberDirectory } from "@/lib/member-directory";
import { kisilereTopla, kisininRolu, rolAdi, type Kisi } from "./kisiler";
import { KNot } from "../konsol-ui";
import { basHarfleri, sayi, tarih, tarihSaat } from "../bicim";
import { MobilSatir } from "../../crm/table-cells";
import { KonsolListeKaydirma } from "../konsol-liste-kaydirma";
import { KonsolArac, KonsolPanelAlanlar, KonsolPanelBas } from "../konsol-liste";
import { kaydirmaAnahtari, listeAdresi } from "@/lib/konsol/liste-secimi";
import "../konsol-liste.css";
import { SatirTiklama } from "../../crm/satir-tiklama";
import { IstatistikKarti } from "../../crm/istatistik-karti";
import { TalepAkis } from "../../crm/kayit-detay/kayit-akis";
import "../platform.css";
import "../../hr/hr.css";
import "../../crm/crm.css";
import "../../crm/kayit-detay/kayit-detay.css";
import "../finans.css";
import { KArama, KDugmeBaglanti } from "../../components/konsol-kontrol";
import { SimgeGrafik } from "../../components/konsol-simgeler";

/*
  KULLANICILAR (14.10.2026, kurum sahibinin tarifi).

  Üç yaşam evresi, üç ayrı soru:

    1. Aktif  — bugün giriş yapabilen kişiler; iletişim bilgisiyle.
    2. Pasif  — girmişti, artık giremiyor. ASIL SORU "NEDEN": kurumu
                pasife mi aldı, lisans mı askıda, ödeme mi gecikti,
                aboneliğini mi iptal etti. Sebebi yazmayan bir pasif
                listesi, aranacak kişiyi değil yalnızca sayıyı verir.
    3. Davet edilmiş, hiç girmemiş — kurum sahibinin sormadığı ama
                bence gereken üçüncüsü. Bunlar ne aktif ne pasif: davet
                gitti, kişi hiç gelmedi. Bugün hiçbir ekranda yoklar ve
                kurulumun en sık takıldığı yer tam burası.

  "Hareketsizler" (girmiş ama uzun süredir uğramayan) BİLEREK YOK:
  elimizdeki son görülme kaydı yalnızca panel varlığından geliyor
  (user_presence) ve ArvoLab ile ARC'ı kapsamıyor. Üç üründen birini
  ölçüp "hareketsiz" demek, iki ürünü hiç kullanmayan birini de aktif
  göstermek olurdu.
*/

type Evre = "aktif" | "pasif" | "davet";
const EVRELER: { kod: Evre; ad: string }[] = [
  { kod: "aktif", ad: "Aktif kullanıcı" },
  { kod: "pasif", ad: "Pasif kullanıcı" },
  { kod: "davet", ad: "Davet bekleyen" },
];

type Davet = {
  id: string; email: string; role: string | null; status: string;
  created_at: string; sent_at: string | null; expires_at: string | null; organization_id: string;
};

/* Şimdiki zaman bileşen DIŞINDA okunuyor (react-hooks/purity): sunucu
   bileşeninin gövdesinde Date.now() çağırmak saf olmayan bir çağrı. */
const davetleriIsaretle = (davetler: Davet[]) => {
  const simdi = Date.now();
  return davetler.map((davet) => ({
    ...davet,
    suresiGecti: Boolean(davet.expires_at && Date.parse(davet.expires_at) < simdi),
  }));
};

export default async function KullanicilarPage({ searchParams }: {
  searchParams: Promise<{ evre?: string; ara?: string; secili?: string; ozet?: string }>;
}) {
  const { isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) notFound();
  konsolAlaniniAc(konsolKapsami, "musteriler");
  const admin = createAdminClient();

  const { evre, ara, secili: seciliParam, ozet } = await searchParams;
  const seciliKimlik = seciliParam?.trim() || null;
  /*
    İSTATİSTİKLER ADRESTEN AÇILIYOR (`?ozet=1`, 30.11.2026) —
    Müşteriler'deki kalıbın aynısı. Sağ sütun seçim yokken zaten
    istatistik kartını gösteriyordu, ama bir kayıt seçiliyken karta
    dönmenin yolu yoktu: telefonda hiç, geniş ekranda ancak seçimi
    bırakarak. Durum adreste olduğu için paylaşılabiliyor ve yenileme
    aynı ekranı getiriyor.
  */
  const ozetAcik = ozet === "1" && !seciliParam?.trim();
  const secili: Evre = EVRELER.some((e) => e.kod === evre) ? (evre as Evre) : "aktif";
  const aranan = (ara ?? "").trim().slice(0, 80);

  const [{ rows, arvolabReachable, kullanicilarTam }, davetSonucu] = await Promise.all([
    getMemberDirectory(),
    /*
      Davetler yalnızca sunucu anahtarıyla okunuyor. Anahtar yoksa bölüm
      "davet yok" demiyor, okunamadığını yazıyor — bir onboarding
      ekranında söylenebilecek en yanlış şey "kimse beklemiyor"dur.
    */
    admin
      ? admin.from("organization_invitations")
          .select("id,email,role,status,created_at,sent_at,expires_at,organization_id")
          .is("accepted_at", null).order("created_at", { ascending: false }).limit(100)
      : Promise.resolve({ data: null }),
  ]);

  const kisiler = kisilereTopla(rows);
  const aktifler = kisiler.filter((k) => k.acik);
  const pasifler = kisiler.filter((k) => !k.acik);
  /*
    Sorgu DÜŞERSE de "davet yok" denmiyor. Anahtar yokluğu zaten
    ayrılmıştı ama hata hâlâ boş listeye düşüyordu: ikisi de aynı
    sessizliği üretiyor (konsol-oku.ts → ikincil).
  */
  const davetOkumasi = ikincil(davetSonucu as { data: Davet[] | null; error: { message: string } | null }, "Davetler");
  const davetler = davetleriIsaretle(davetOkumasi.veri ?? []);

  const kurumAdlari = new Map(rows.filter((r) => r.organizationId).map((r) => [r.organizationId!, r.scope]));

  const desen = aranan.toLocaleLowerCase("tr-TR");
  const suz = (liste: Kisi[]) => desen
    ? liste.filter((k) => `${k.ad} ${k.email ?? ""} ${k.telefon ?? ""} ${k.uyelikler.map((u) => u.kapsam).join(" ")}`.toLocaleLowerCase("tr-TR").includes(desen))
    : liste;

  const gosterilen = secili === "aktif" ? suz(aktifler) : secili === "pasif" ? suz(pasifler) : [];
  /*
    Seçili kişi BÜTÜN kişilerden çözülüyor, gösterilen listeden değil:
    paylaşılan bir adres başka bir evreden gelebilir. Listede yoksa
    panel bunu yazıyor — sessizce boşalmıyor.
  */
  const seciliKisi = seciliKimlik ? kisiler.find((k) => k.kimlik === seciliKimlik) ?? null : null;
  const listedeki = Boolean(seciliKisi && gosterilen.some((k) => k.kimlik === seciliKisi.kimlik));
  const sayim: Record<Evre, number> = { aktif: aktifler.length, pasif: pasifler.length, davet: davetler.length };
  /* Seçim adresin parçası (öteki liste ekranlarıyla aynı kural):
     paylaşılabilir, yenilemeye dayanıklı, geri/ileri çalışıyor. */
  const adres = (kod: Evre, secim?: string | null) =>
    listeAdresi("/panel/platform/kullanicilar", { evre: kod, ara: aranan, secili: secim === undefined ? seciliKimlik : secim });
  /* İstatistik düğmesinin adresi: seçimi bırakıp `ozet`i çeviriyor.
     `ozet` ile `secili` birlikte anlamsız — ikisi de sağ sütunu
     istiyor; seçim kazanıyor (ozetAcik tanımına bak). */
  const ozetAdresi = (() => {
    const taban = listeAdresi("/panel/platform/kullanicilar", { evre: secili, ara: aranan, secili: null });
    return ozetAcik ? taban : `${taban}${taban.includes("?") ? "&" : "?"}ozet=1`;
  })();

  /* Sağ kartın dağılımları zaten okunmuş kişilerden sayılıyor; yeni sorgu
     yok. Arama ve evre süzgecinden bağımsız: kart her zaman bütün
     kullanıcıları anlatır. */
  const dagilim = (degerler: string[]) => {
    const sayac = new Map<string, number>();
    for (const deger of degerler) sayac.set(deger, (sayac.get(deger) ?? 0) + 1);
    return [...sayac.entries()].sort((a, b) => b[1] - a[1]).map(([ad, adet]) => ({ ad, adet }));
  };
  const sebepDagilimi = dagilim(pasifler.map((k) => k.sebep ?? "Erişim kapalı"));
  const urunDagilimi = dagilim(aktifler.flatMap((k) => [...new Set(k.uyelikler.filter((u) => u.acik).flatMap((u) => u.urunler))]));
  const suresiGecenDavet = davetler.filter((d) => d.suresiGecti).length;

  const bos = (baslik: string, aciklama: string) => (
    <div className="crm-empty-state talep-bos-kutu ek-bos"><h2>{baslik}</h2><p>{aciklama}</p></div>
  );
  const kisiYazisi = (kisi: Kisi) => [kisi.email && kisi.email !== kisi.ad ? kisi.email : null, kisi.unvan].filter(Boolean).join(" · ");

  /*
    PANELİN TABLOSU (29.10.2026, konsol yeniden kurulurken). Kişi satırı
    iOS satırıydı: e-posta, telefon, unvan, kurum rozetleri ve rol aynı
    satırın altına ve sonuna dağılıyordu; kalabalık bir kişide kurum
    rozetleri ikinci, üçüncü satıra taşıp listeyi okunmaz yapıyordu.
    Artık Ekip ve Müşteriler listesiyle aynı tablo: kişi, kurumlar,
    telefon, rol ve durum ayrı sütunlarda. Evre seçimi segment.

    Kişi satırı kişi sayfasını açıyor (29.10.2026'dan beri; o güne kadar
    açılacak bir ekranı yoktu ve ok bilerek konmamıştı). E-posta ve
    telefon satırda yine tıklanır bağlantı.
  */
  return <main className="plt talep cari ekip talepler teklifler liste-sayfa kisi-sayfa">
    {/*
      ÖZET ŞERİDİ KALKTI, BAŞLIK LİSTE SÜTUNUNA GİRDİ (30.11.2026,
      #341'in kalıbı).

      Şerit evre sayılarını (aktif · pasif · davet) ikinci kez
      yazıyordu: aynı üç sayı hemen altındaki sekme rayında zaten
      var ve seçili evreyi de o gösteriyor. Şeritte yalnız olan tek
      şey "Kişi" kutusuydu; o sağdaki İstatistikler kartına bir
      kutu olarak taşındı. Başlığın altındaki özet cümlesi de aynı
      sayıları üçüncü kez yazıyordu.

      Ölçüm (390×667, aynı veri): ilk satıra ulaşmak için gereken
      kaydırma 49 px → 0 px.
    */}
    <div className="kl-duzen" data-secim={seciliKisi ? "var" : "yok"} data-ozet={ozetAcik ? "acik" : "kapali"}>
      <section className="kl-liste" aria-label={EVRELER.find((e) => e.kod === secili)!.ad}>
        <header className="talep-bas">
          <div className="talep-bas-metin">
            <small className="panel-kicker"><Link href="/panel/platform/musteriler">MÜŞTERİLER</Link></small>
            <h1>Kullanıcılar</h1>
          </div>
          <div className="talep-bas-eylem">
            {/* Müşteriler bağlantısı ÜSTTEKİ etiketten de gidiyor; düğme
                dar ekranda ikinci bir satır açtığı için kaldırıldı ve
                hedef aynı kaldı. */}
            <KDugmeBaglanti tur="ikincil" href={ozetAdresi} aria-pressed={ozetAcik} className="mu-istatistik">
              <SimgeGrafik boyut={15} />İstatistikler
            </KDugmeBaglanti>
          </div>
        </header>
        <KonsolArac
          segment={
            <nav className="kl-sekme" aria-label="Evre">
              {EVRELER.map((e) => (
                <Link key={e.kod} href={adres(e.kod)} className={secili === e.kod ? "is-active" : undefined} aria-current={secili === e.kod ? "page" : undefined}>
                  {e.ad} <small>{sayi(sayim[e.kod])}</small>
                </Link>
              ))}
            </nav>
          }
          ara={
            /* Davet evresinde arama YOK: davetler ayrı bir tablo ve
               arama alanları (ad, telefon, kurum) orada karşılıksız. */
            secili !== "davet" ? (
              <form action="/panel/platform/kullanicilar" className="kl-arac-form" role="search">
                <input type="hidden" name="evre" value={secili} />
                {/* Yer tutucu kısa, erişilebilir ad tam: dar ekranda uzun ipucu kesiliyor (29.11.2026, Müşteriler'de ölçüldü). */}
                <KArama etiket="Kullanıcı ara (ad, e-posta, telefon ya da kurum)" name="ara" defaultValue={aranan} placeholder="Kullanıcı ara" maxLength={100} />
              </form>
            ) : null
          }
        />

        {/* Eksik veriyle dolu bir liste, dolu bir liste gibi görünür. */}
        {!arvolabReachable || !kullanicilarTam ? (
          <KNot ton="uyari">
            <b>Liste eksik olabilir.</b>
            {!arvolabReachable ? " ArvoLab'a ulaşılamadı; oradaki kullanıcılar listede yok." : ""}
            {!kullanicilarTam ? " Kullanıcı listesi sayfa sınırına takıldı." : ""}
          </KNot>
        ) : null}

        <KonsolListeKaydirma anahtar={kaydirmaAnahtari("/panel/platform/kullanicilar", { evre: secili, ara: aranan })} adres={adres(secili)} />
        <div className="kl-liste-govde">
        {secili === "davet" ? (
          admin ? (
            davetOkumasi.okunamadi ? (
              bos("Davetler okunamadı", "Sorgu yanıt vermedi; “bekleyen davet yok” demek değil. Sayfayı yenileyin.")
            ) : davetler.length ? (
              <div className="talep-tablo">
                <table className="crm-data-table" data-cols="ku-davet">
                  <thead><tr><th>E-posta</th><th>Kurum</th><th>Rol</th><th className="crm-col-date">Davet</th><th className="crm-col-date">Son geçerlilik</th><th>Durum</th><th></th></tr></thead>
                  <tbody>
                    {davetler.map((davet) => {
                      const { suresiGecti } = davet;
                      const kurumAdi = kurumAdlari.get(davet.organization_id) ?? "Kurum";
                      /* Satır kurumun Kurulum sekmesine gider: davet orada yeniden gönderilir. */
                      const kurumAdresi = `/panel/platform/musteriler/${davet.organization_id}?pencere=ayarlar`;
                      const durum = {
                        etiket: suresiGecti ? "Süresi geçti" : davet.status === "failed" ? "Gönderilemedi" : "Bekliyor",
                        ton: suresiGecti ? "danger" : davet.status === "failed" ? "danger" : "warning",
                      };
                      return (
                        <tr key={davet.id}>
                          <td data-label="E-posta">
                            <Link className="crm-row-link ek-kisi" href={kurumAdresi}>
                              <span className="ek-avatar" data-tur="bireysel" aria-hidden="true">{basHarfleri(davet.email)}</span>
                              <span className="ek-kisi-metin"><span className="crm-table-title" title={davet.email}>{davet.email}</span><span className="crm-table-sub">davet edildi</span></span>
                            </Link>
                          </td>
                          <td data-label="Kurum"><span className="crm-table-title">{kurumAdi}</span></td>
                          <td data-label="Rol"><span className="crm-table-sub">{davet.role ? rolAdi(davet.role, "arvoos") : "—"}</span></td>
                          <td className="crm-col-date" data-label="Davet">{tarihSaat(davet.sent_at ?? davet.created_at)}</td>
                          <td className="crm-col-date" data-label="Son geçerlilik">{tarih(davet.expires_at)}</td>
                          <td data-label="Durum"><span className="status-pill" data-tone={durum.ton}>{durum.etiket}</span></td>
                          <td className="crm-table-actions"><span className="crm-row-chevron" aria-hidden="true">›</span></td>
                          <MobilSatir href={kurumAdresi} baslik={davet.email} durum={durum}
                            alt={[kurumAdi, davet.role ? rolAdi(davet.role, "arvoos") : null, `son gün ${tarih(davet.expires_at)}`]} />
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <SatirTiklama />
              </div>
            ) : bos("Bekleyen davet yok", "Davet edilip hiç giriş yapmamış kimse yok.")
          ) : bos("Davetler okunamıyor", "Sunucu anahtarı tanımlı olmadığı için davetler okunamıyor — “davet yok” demek değil.")
        ) : gosterilen.length ? (
          <div className="talep-tablo">
            <table className="crm-data-table" data-cols="ku-kisi">
              <thead><tr><th>Kişi</th><th>Kurumlar</th><th>Telefon</th><th>Rol</th><th>Durum</th><th></th></tr></thead>
              <tbody>
                {gosterilen.map((kisi) => {
                  const kurumSayisi = kisi.uyelikler.filter((u) => !u.bireysel).length;
                  const rol = kisininRolu(kisi);
                  const durum = kisi.acik ? { etiket: "Aktif", ton: "success" } : { etiket: kisi.sebep ?? "Erişim kapalı", ton: "danger" };
                  const alt = kisiYazisi(kisi);
                  /* Satır SEÇİYOR; tam kart panelden bir tık uzakta. */
                  const kisiAdresi = adres(secili, kisi.kimlik);
                  return (
                    <tr key={kisi.anahtar} className={[kisi.kimlik === seciliKimlik ? "is-secili" : "", kisi.acik ? "" : "is-pasif"].filter(Boolean).join(" ") || undefined}>
                      <td data-label="Kişi">
                        <span className="ek-kisi">
                          <span className="ek-avatar" data-tur="bireysel" aria-hidden="true">{basHarfleri(kisi.ad)}</span>
                          <span className="ek-kisi-metin">
                            <Link className="crm-row-link crm-table-title" href={kisiAdresi} title={kisi.ad}>{kisi.ad}</Link>
                            {kisi.email && kisi.email !== kisi.ad
                              ? <a className="crm-table-sub" href={`mailto:${kisi.email}`} title={alt}>{alt}</a>
                              : alt ? <span className="crm-table-sub">{alt}</span> : null}
                          </span>
                        </span>
                      </td>
                      <td data-label="Kurumlar">
                        <span className="fn-urunler">
                          {kisi.uyelikler.map((u) => (
                            /* Kurum adı ürün adıyla aynıysa (ArvoOS kurumu · ArvoOS) tekrar yazılmaz. */
                            <span key={u.kapsam} data-tone={u.acik ? "success" : "neutral"} title={u.urunler.join(", ")}>
                              {u.urunler.every((urun) => urun === u.kapsam) ? u.kapsam : `${u.kapsam} · ${u.urunler.join(", ")}`}
                            </span>
                          ))}
                        </span>
                      </td>
                      {/* Telefon yalnızca ArvoOS profilinde var; ArvoLab ayrı veritabanında ve orada tutulmuyor. */}
                      <td data-label="Telefon">{kisi.telefon ? <a className="crm-table-title" href={`tel:${kisi.telefon}`}>{kisi.telefon}</a> : <span className="crm-table-sub">—</span>}</td>
                      <td data-label="Rol"><span className="crm-table-title">{rol}</span>{kurumSayisi > 1 ? <small>{kurumSayisi} kurumda</small> : kisi.bireysel ? <small>bireysel</small> : null}</td>
                      <td data-label="Durum"><span className="status-pill" data-tone={durum.ton}>{durum.etiket}</span></td>
                      <td className="crm-table-actions"><span className="crm-row-chevron" aria-hidden="true">›</span></td>
                      <MobilSatir href={kisiAdresi} baslik={kisi.ad} durum={durum}
                        alt={[kisi.email !== kisi.ad ? kisi.email : null, rol, kisi.uyelikler.map((u) => u.kapsam).join(", ")]} />
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <SatirTiklama />
          </div>
        ) : bos(aranan ? `“${aranan}” ile eşleşen kullanıcı yok` : "Bu evrede kullanıcı yok", "Aramayı ya da evreyi değiştirip yeniden deneyin.")}
        </div>
      </section>

      <aside className="kl-panel" aria-label={seciliKisi ? `${seciliKisi.ad} önizlemesi` : "Kullanıcı istatistikleri"}>
        {seciliKisi ? (
          <>
            <Link className="kl-geri" href={adres(secili, null)}><span aria-hidden="true">‹</span> Listeye dön</Link>
            {!listedeki ? (
              <KNot ton="uyari">
                Bu kişi geçerli evrede ya da aramada görünmüyor.{" "}
                <Link href={`/panel/platform/kullanicilar?evre=tumu&secili=${encodeURIComponent(seciliKisi.kimlik)}`}>Süzgeci temizle →</Link>
              </KNot>
            ) : null}
            <KonsolPanelBas
              baslik={seciliKisi.ad}
              durum={seciliKisi.acik
                ? { etiket: "Aktif", ton: "success" }
                : { etiket: seciliKisi.sebep ?? "Erişim kapalı", ton: "danger" }}
              kapatAdresi={adres(secili, null)}
            />
            <KonsolPanelAlanlar
              alanlar={[
                ...(seciliKisi.email ? [{ ad: "E-posta", deger: seciliKisi.email }] : []),
                ...(seciliKisi.telefon ? [{ ad: "Telefon", deger: seciliKisi.telefon }] : []),
                { ad: "Rol", deger: kisininRolu(seciliKisi) },
                { ad: "Kurum", deger: seciliKisi.uyelikler.filter((u) => !u.bireysel).length || "—" },
                { ad: "Tür", deger: seciliKisi.bireysel ? "Bireysel abone" : "Kurum kullanıcısı" },
              ]}
            />
            <div className="kl-panel-eylem">
              <Link className="panel-primary" href={`/panel/platform/kullanicilar/${seciliKisi.kimlik}`}>Kullanıcı kartını aç</Link>
            </div>
          </>
        ) : (
        <TalepAkis kimlik="kullanici-sag" sinif="ek-sag" etiket="Kullanıcı istatistikleri" sekmeler={["İstatistikler"]}>
          <IstatistikKarti
            kapsam={`bütün kullanıcılar${!arvolabReachable || !kullanicilarTam ? " · liste eksik olabilir" : ""}`}
            kutular={[
              { ad: "Aktif", deger: sayi(aktifler.length), alt: "en az bir kurumda girebiliyor" },
              { ad: "Pasif", deger: sayi(pasifler.length), alt: "hiçbir yere giremiyor", ton: pasifler.length ? "uyari" : undefined },
              { ad: "Bekleyen davet", deger: admin ? sayi(davetler.length) : "—", alt: admin ? "en yeni 100 kayıttan" : "sunucu anahtarı yok" },
              { ad: "Süresi geçen davet", deger: admin ? sayi(suresiGecenDavet) : "—", alt: "yeniden gönderilmeli", ton: suresiGecenDavet ? "uyari" : undefined },
              /* Özet şeridinin tek kendine ait kutusu buraya taşındı
                 (30.11.2026): şerit kalktı, bu sayı başka hiçbir yerde
                 yazmıyordu. */
              { ad: "Kişi", deger: sayi(kisiler.length), alt: `${sayi(kisiler.filter((k) => k.bireysel).length)} bireysel · ArvoOS ve ArvoLab birlikte` },
            ]}
            gruplar={[
              { baslik: "Aktiflerin ürünleri", satirlar: urunDagilimi },
              { baslik: "Pasiflik sebebi", satirlar: sebepDagilimi },
            ]}
          />
        </TalepAkis>
        )}
      </aside>
    </div>
  </main>;
}
