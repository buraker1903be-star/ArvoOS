import Link from "next/link";
import { duzeltmeEylemleri } from "@/lib/finans/duzeltme";
import { elleGirilenTur } from "@/lib/cari-hareket";
import { DurumEtiketi } from "../../components/ui";
import type { Sutun } from "@/lib/tablo-tercihleri";
import type { BirimToplami } from "@/lib/finans/liste-motoru";
import { alacakEylemleri, tahsilatKaydiEylemleri } from "@/lib/finans/satir-eylemleri";
import { OzetTablosu, type OzetSutunu } from "../fn/liste/ozet-tablosu";
import { FinansSatiri, MetinHucresi, TutarHucresi, durumEtiketTonu, mobilTon } from "../fn/liste/finans-tablosu";
import { alacakVarsayilanSirasi, tahsilatVarsayilanSirasi } from "../fn/liste/tahsilat-listesi";
import { acikAlacaklar, alacaklariKur, bekleyenAlacaklar, finansBaglami, finansVerisi, gecikenAlacaklar, kalanBirimleri, tahsilatDonemde, tahsilatlariKur, tahsilatBirimleri, vadeUyar } from "@/lib/finans/veri";
import { ALACAK_DURUM_ADI } from "@/lib/finans/alacak";
import { odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { FnBaslik, FnKartHatasi, FnSayi, FnTumu, adresKur, duzeltmeAdresi, durumTonu, gunKisa, oku, tl, type KartKarsiligi, type Okuma } from "../fn/ortak";
import { bultenGunu, gunlukKarsilikEslesme, karsilikHesapla } from "@/lib/finans/tcmb-kur";
import { guncelBulten, gunlerinBultenleri } from "@/lib/finans/tcmb-kur-oku";
import { TAHSILATLAR, alacakKaynagi, musteriAdresi, tahsilatAdresi } from "../fn/adresler";

/*
  FİNANS GENEL BAKIŞ (08.12.2026, Finans yenilemesi). Dört eşit kart ve
  üç liste. Eskiden 14 günlük grafik, kâr oranı ve dört liste vardı;
  kartlar ve listeler farklı okumalardan geliyordu.

  KART = LİSTE: her kartın sayısı açtığı Tahsilatlar sekmesinin KENDİ
  süzgecinden (lib/finans/veri.ts) hesaplanır; "açık alacak" kartı
  sekme=acik'i (bekleyen + vadesi geçen) açar, "bu hafta beklenen"
  bekleyen sekmesinde vade=bu-hafta'yı. Satırlar ve "Tümünü gör" de aynı
  süzgeçle. Tutarlar birim başına (₺ ve ayrıca USD), listenin toplam
  şeridiyle aynı işlevden; kur çevrimi yok. Eskiden TRY dışı kalemler
  kart toplamına girmiyordu ama kalem/tahsilat sayısına giriyordu.

  Okuma düşerse kartlar "Yüklenemedi · Tekrar dene" gösterir; boş cümle
  yalnızca başarılı ve boş okumadan sonra.
*/
/*
  KARTTA ÜÇ SATIR (09.12.2026): Yaklaşan vadeler ve Geciken alacaklar
  ilk üç kalemi gösterir; "Tümünü gör" aynı süzgeçle (bekleyen / vadesi
  geçen sekmesi) tam listeyi açar ve listenin ilk üç satırı kartınkiyle
  aynıdır (alacakVarsayilanSirasi). Eskiden altı satırdı: iki kart
  sayfanın yarısını kaplıyor, özet ekranı liste ekranına dönüyordu.
  Son tahsilatlar geniş kartta altı satır kalıyor.
*/
const KART_SATIRI = 3;

/*
  TCMB KARŞILIĞI (15.12.2026). Kurum kararı: döviz ALIŞ kuru (eskiden ilk sürümde satış); üç bakiye
  kartı güncel bültenle, "Bu ay tahsil edilen" her tahsilatın kendi
  gününün bülteniyle (hafta sonu → önceki iş günü). Kur alınamazsa son
  alınan bülten tarihiyle; o da yoksa "kur alınamadı". Kartın ana rakamı
  bu birleşik karşılık, özgün TL / USD dağılımı bilgi düğmesinde; kartın
  açtığı liste ve sayısı DEĞİŞMEZ (kart = liste kuralı).
*/
const kurYazisi = (n: number) => new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(n);
const KUR_YOK: KartKarsiligi = { yok: "TCMB kuru alınamadı" };

export default async function FinansGenelBakis() {
  const ctx = await finansBaglami();
  const veri = await oku("finans verisi", () => finansVerisi(ctx));
  const v = veri.hata ? null : veri.veri;
  const alacaklar = v ? alacaklariKur(v) : [];
  const tahsilatlar = v ? tahsilatlariKur(v) : [];
  const bugun = v?.bugun ?? "";
  const sonuc = (n: () => BirimToplami[]): Okuma<BirimToplami[]> => (v ? { veri: n(), hata: false } : { veri: null, hata: true });

  const bekleyen = alacakVarsayilanSirasi(bekleyenAlacaklar(alacaklar));
  const geciken = alacakVarsayilanSirasi(gecikenAlacaklar(alacaklar));
  const sonTahsilatlar = tahsilatVarsayilanSirasi(tahsilatlar);
  const buHafta = bekleyen.filter((a) => vadeUyar(a.vade, "bu-hafta", bugun));
  const buAy = tahsilatlar.filter((t) => tahsilatDonemde(t, "bu-ay", bugun));
  /* Satır menüsünde "Tahsilat kaydet" Tahsilatlar listesiyle aynı koşulda. */
  const [kur, gunluk] = v
    ? await Promise.all([guncelBulten(bugun), gunlerinBultenleri(buAy.map((t) => t.transaction_date.slice(0, 10)), bugun)])
    : [null, null];
  // Yedek (kaynak kesik): kur ve tarih SON DOĞRULANAN bültenin kendisi; eskiden "(son alınan kur)"
  // yazıyordu ve kaynağa şu an ulaşılamadığı söylenmiyordu.
  // "1 USD = ₺…" bölünmez boşlukla tek parça: bilgi balonunda "1 USD / = ₺51,1383" diye kırılıyordu.
  const bakiyeKarsiligi = (birimler: BirimToplami[]): KartKarsiligi | undefined => {
    if (!v || !birimler.some((x) => x.tutar)) return undefined;
    if (!kur?.bulten) return KUR_YOK;
    const k = karsilikHesapla(birimler, kur.bulten);
    return {
      tl: k.tl, usd: k.usd,
      kaynak: `TCMB döviz alış · 1\u00a0USD\u00a0=\u00a0₺${kurYazisi(kur.bulten.kur.USD)} · ${bultenGunu(kur.bulten.gun)}${kur.yedek ? " · son doğrulanan kur, TCMB'ye şu an ulaşılamıyor" : ""}${k.eksik.length ? ` · ${k.eksik.join(", ")} hariç` : ""}`,
    };
  };
  const tahsilatKarsiligi = ((): KartKarsiligi | undefined => {
    if (!v || !gunluk || !buAy.some((t) => Number(t.amount))) return undefined;
    if (!Object.keys(gunluk.eslesme).length) return KUR_YOK;
    const k = gunlukKarsilikEslesme(buAy.map((t) => ({ gun: t.transaction_date.slice(0, 10), birim: t.currency, tutar: Number(t.amount) })), gunluk.eslesme);
    // Bugünün bülteni yerine son doğrulanan kullanıldıysa söylenir (bakiye kartlarıyla aynı kural).
    const yedekGun = gunluk.yedek ? Object.entries(gunluk.eslesme).find(([g]) => g >= bugun)?.[1].gun : undefined;
    return { tl: k.tl, usd: k.usd, kaynak: `TCMB döviz alış · her tahsilat kendi gününün kuruyla${yedekGun ? ` · bugünkü tahsilat son doğrulanan kurla (${bultenGunu(yedekGun)}), TCMB'ye şu an ulaşılamıyor` : ""}${k.eksik.length ? ` · kuru alınamayan ${k.eksik.join(", ")} hariç` : ""}` };
  })();
  const cariYonetir = (ctx.isPlatformOwner || ctx.izin("finance.cari.yonet")) && ctx.modules.some((m) => m.code === "accounts");

  return (
    <main className="fn" aria-labelledby="fn-gb-baslik">
      <FnBaslik baslik="Genel Bakış" aciklama="Açık alacaklar, vadeler ve tahsilatlar" />
      <h2 id="fn-gb-baslik" className="fn-gizli">Finans özeti</h2>
      <section className="fn-ozet" aria-label="Özet">
        <FnSayi ad="Açık alacak" simge="alacak" sonuc={sonuc(() => kalanBirimleri(acikAlacaklar(alacaklar)))} karsilik={bakiyeKarsiligi(kalanBirimleri(acikAlacaklar(alacaklar)))} href={tahsilatAdresi({ sekme: "acik" })} alt={v ? `${new Set(acikAlacaklar(alacaklar).map((a) => a.partyId)).size} müşteri` : undefined} />
        <FnSayi ad="Vadesi geçen" simge="uyari" ton="tehlike" sonuc={sonuc(() => kalanBirimleri(geciken))} karsilik={bakiyeKarsiligi(kalanBirimleri(geciken))} href={tahsilatAdresi({ sekme: "vadesi-gecen" })} alt={v ? `${geciken.length} kalem` : undefined} />
        <FnSayi ad="Bu hafta beklenen" simge="takvim" ton="uyari" sonuc={sonuc(() => kalanBirimleri(buHafta))} karsilik={bakiyeKarsiligi(kalanBirimleri(buHafta))} href={tahsilatAdresi({ sekme: "bekleyen", vade: "bu-hafta" })} alt={v ? `${buHafta.length} kalem · pazara kadar` : undefined} />
        <FnSayi ad="Bu ay tahsil edilen" simge="tamam" ton="basari" sonuc={sonuc(() => tahsilatBirimleri(buAy))} karsilik={tahsilatKarsiligi} href={tahsilatAdresi({ sekme: "tahsil-edildi", donem: "bu-ay" })} alt={v ? `${buAy.length} tahsilat` : undefined} />
      </section>

      <div className="fn-izgara">
        <section className="fn-kart" aria-labelledby="fn-gb-yaklasan">
          <div className="fn-kart-bas"><h2 id="fn-gb-yaklasan">Yaklaşan vadeler</h2><FnTumu href={tahsilatAdresi({ sekme: "bekleyen" })} /></div>
          {!v ? <FnKartHatasi ad="Yaklaşan vadeler" /> : bekleyen.length === 0 ? <p className="fn-bos">Bekleyen alacak yok.</p> : (
            <AlacakListesi etiket="Yaklaşan vadeler" satirlar={bekleyen.slice(0, KART_SATIRI)} cariYonetir={cariYonetir} />
          )}
        </section>
        <section className="fn-kart" aria-labelledby="fn-gb-geciken">
          <div className="fn-kart-bas"><h2 id="fn-gb-geciken">Geciken alacaklar</h2><FnTumu href={tahsilatAdresi({ sekme: "vadesi-gecen" })} /></div>
          {!v ? <FnKartHatasi ad="Geciken alacaklar" /> : geciken.length === 0 ? <p className="fn-bos">Vadesi geçen alacak yok.</p> : (
            <AlacakListesi etiket="Geciken alacaklar" satirlar={geciken.slice(0, KART_SATIRI)} cariYonetir={cariYonetir} />
          )}
        </section>
        <section className="fn-kart fn-kart--genis" aria-labelledby="fn-gb-tahsilat">
          <div className="fn-kart-bas"><h2 id="fn-gb-tahsilat">Son tahsilatlar</h2><FnTumu href={tahsilatAdresi({ sekme: "tahsil-edildi" })} /></div>
          {!v ? <FnKartHatasi ad="Son tahsilatlar" /> : tahsilatlar.length === 0 ? <p className="fn-bos">Henüz tahsilat kaydı yok.</p> : (
            <OzetTablosu etiket="Son tahsilatlar" sutunlar={TAHSILAT_SUTUNLARI}>
              {sonTahsilatlar.slice(0, 6).map((t) => <TahsilatSatiriOzeti key={t.id} t={t} duzeltir={ctx.izin("finance.kayit.duzelt")} />)}
            </OzetTablosu>
          )}
        </section>
      </div>
    </main>
  );
}

const ALACAK_SUTUNLARI: OzetSutunu[] = [
  { anahtar: "vade", ad: "Vade" },
  { anahtar: "musteri", ad: "Müşteri · kalem" },
  { anahtar: "durum", ad: "Durum" },
  { anahtar: "kalan", ad: "Kalan", sag: true },
];
const TAHSILAT_SUTUNLARI: OzetSutunu[] = [
  { anahtar: "tarih", ad: "Tarih" },
  { anahtar: "musteri", ad: "Müşteri" },
  { anahtar: "kaynak", ad: "Kaynak" },
  { anahtar: "yontem", ad: "Yöntem" },
  { anahtar: "tutar", ad: "Tutar", sag: true },
];
/* FinansSatiri hücreleri görünen sütunların sırasıyla çiziyor; burada sütunlar sabit. */
const sabit = (l: OzetSutunu[]): Sutun[] => l.map((s) => ({ anahtar: s.anahtar, ad: s.ad, sag: s.sag }));
const ALACAK_GORUNEN = sabit(ALACAK_SUTUNLARI);
const TAHSILAT_GORUNEN = sabit(TAHSILAT_SUTUNLARI);

type Alacak = ReturnType<typeof alacaklariKur>[number];
type Tahsilat = ReturnType<typeof tahsilatlariKur>[number];

/*
  Satırlar Tahsilatlar listesinin satırıyla AYNI parçalardan: Müşteri
  başlık (crm-table-title), kalem altında (crm-table-sub), durum
  DurumEtiketi, Kalan sağa hizalı ve kalın, dişli aynı menü. Eskiden
  tarih "19 Ara" iki satıra kırılıyor, durum fn-durum ile CRM'den
  farklı renkte çiziliyordu.
*/
function AlacakListesi({ etiket, satirlar, cariYonetir }: { etiket: string; satirlar: Alacak[]; cariYonetir: boolean }) {
  return (
    <OzetTablosu etiket={etiket} sutunlar={ALACAK_SUTUNLARI}>
      {satirlar.map((a) => {
        const adres = alacakKaynagi(a);
        const ekstre = musteriAdresi(a.partyId, "ekstre");
        const ton = durumTonu(a.durum);
        return (
          <FinansSatiri
            key={a.id}
            id={a.id}
            gorunen={ALACAK_GORUNEN}
            hucreler={{
              vade: <MetinHucresi etiket="Vade">{gunKisa(a.vade)}</MetinHucresi>,
              musteri: (
                <td data-label="Müşteri">
                  <Link className="crm-row-link" href={adres} aria-label={`${a.musteriAdi} · ${a.aciklama} alacağını aç`}>
                    <span className="crm-table-title" title={a.musteriAdi}>{a.musteriAdi}</span>
                  </Link>
                  <span className="crm-table-sub" title={a.aciklama}>{a.aciklama}</span>
                </td>
              ),
              durum: <td data-label="Durum"><DurumEtiketi ton={durumEtiketTonu(ton)}>{ALACAK_DURUM_ADI[a.durum]}</DurumEtiketi></td>,
              kalan: <TutarHucresi etiket="Kalan" guclu>{tl(a.kalan, a.paraBirimi)}</TutarHucresi>,
            }}
            menu={{
              kayit: { tur: "finans", id: a.id, no: a.aciklama, musteri: a.musteriAdi, konu: ALACAK_DURUM_ADI[a.durum], detay: adres, talepId: "" },
              eylemler: alacakEylemleri({
                alacakAdresi: a.contractId ? adres : null, ekstreAdresi: ekstre, sozlesmeId: a.contractId,
                tahsilatAdresi: adresKur(TAHSILATLAR, { sekme: "acik" }, { yeni: "tahsilat", secilen: a.partyId, kalem: a.id }),
                cariYonetir, kalan: a.kalan, paraBirimi: a.paraBirimi,
              }),
            }}
            mobil={{
              href: adres,
              baslik: a.musteriAdi,
              durum: { etiket: ALACAK_DURUM_ADI[a.durum], ton: durumEtiketTonu(ton) },
              alt: [a.aciklama],
              isaretler: [
                { metin: `Kalan ${tl(a.kalan, a.paraBirimi)}`, ton: "guclu" },
                { metin: `Vade ${gunKisa(a.vade)}`, ton: a.durum === "vadesi_gecen" ? mobilTon(ton) : "sessiz" },
              ],
            }}
          />
        );
      })}
    </OzetTablosu>
  );
}

/*
  Genel Bakış özet tablosu: kayıt burada düzeltilmez, kaynağında (18.12.2026).
  Düzenle / Sil, Tahsilatlar → Tahsil edilen listesinin çekmecesini açar;
  yetki ve kilit kuralı orada (finance.kayit.duzelt, elle girilmiş tahsilat).
*/
function TahsilatSatiriOzeti({ t, duzeltir }: { t: Tahsilat; duzeltir: boolean }) {
  const ekstre = musteriAdresi(t.party_id, "ekstre");
  const alacak = t.contract_id ? tahsilatAdresi({ sekme: "tahsil-edildi", alacak: t.contract_id }) : null;
  const tutar = tl(t.amount, t.currency);
  const kaynak = t.sozlesmeNo ?? (t.contract_id ? "Sözleşme" : "Cari");
  return (
    <FinansSatiri
      id={t.id}
      gorunen={TAHSILAT_GORUNEN}
      hucreler={{
        tarih: <MetinHucresi etiket="Tarih">{gunKisa(t.transaction_date)}</MetinHucresi>,
        musteri: (
          <td data-label="Müşteri">
            <Link className="crm-row-link" href={ekstre} aria-label={`${t.musteriAdi} cari ekstresini aç`}>
              <span className="crm-table-title" title={t.musteriAdi}>{t.musteriAdi}</span>
            </Link>
          </td>
        ),
        kaynak: <MetinHucresi etiket="Kaynak">{kaynak}</MetinHucresi>,
        yontem: <MetinHucresi etiket="Yöntem">{odemeYontemiAdi(t.odeme_yontemi)}</MetinHucresi>,
        tutar: <TutarHucresi etiket="Tutar" guclu>{tutar}</TutarHucresi>,
      }}
      menu={{
        kayit: { tur: "finans", id: t.id, no: `${gunKisa(t.transaction_date)} · ${tutar}`, musteri: t.musteriAdi, konu: "Tahsilat", detay: ekstre, talepId: "" },
        eylemler: [
          ...tahsilatKaydiEylemleri({ ekstreAdresi: ekstre, alacakAdresi: alacak, sozlesmeId: t.contract_id }),
          ...duzeltmeEylemleri({
            duzeltir, kilitli: elleGirilenTur({ ...t, entry_type: "credit", description: t.description ?? "" }) !== "tahsilat",
            adres: duzeltmeAdresi(TAHSILATLAR, { sekme: "tahsil-edildi" }, "tahsilat", t.id),
          }),
        ],
      }}
      mobil={{
        href: ekstre,
        baslik: t.musteriAdi,
        alt: [kaynak, odemeYontemiAdi(t.odeme_yontemi)],
        isaretler: [{ metin: tutar, ton: "guclu" }, { metin: gunKisa(t.transaction_date), ton: "sessiz" }],
      }}
    />
  );
}
