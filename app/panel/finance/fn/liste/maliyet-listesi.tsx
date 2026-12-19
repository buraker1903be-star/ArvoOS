import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { DurumEtiketi } from "../../../components/ui";
import { tabloTercihiOku } from "../../../crm/tablo/tablo-tercih-sunucu";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz } from "@/lib/tablo-tercihleri";
import { finansBaglami } from "@/lib/finans/veri";
import { MALIYET_DURUM_ADI, OZET_KATEGORISI, maliyetVerisi, type MaliyetSatiri, type OdemeSatiri } from "@/lib/finans/maliyet-verisi";
import { odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { aramayaUyar, birimToplamlari, finansGrubu, finansSirala, type SiraAnahtarlari } from "@/lib/finans/liste-motoru";
import { maliyetEylemleri } from "@/lib/finans/satir-eylemleri";
import { giderKarsiliklari } from "@/lib/finans/gider-karsiligi";
import { karsilikToplami, kategoriSecenekleri, kategoriyeUyar, kurNotu, type KarsilikToplami, type SatirKarsiligi } from "@/lib/finans/kur-karsilik";
import { adresKur, duzeltmeAdresi, gunYaz, oku, tl } from "../ortak";
import { maliyetTonu } from "../maliyet-cekmecesi";
import { MALIYETLER, ODEMELER } from "../adresler";
import { duzeltmeEylemleri } from "@/lib/finans/duzeltme";
import type { KayitEylemi } from "@/lib/crm-kayit-eylemleri";
import { FinansSatiri, MetinHucresi, TutarHucresi, durumEtiketTonu, listeParametreleri, mobilTon, type FinansGrubu, type FinansToplami } from "./finans-tablosu";

/*
  İŞ MALİYETLERİ VE ÖDEMELER LİSTELERİNİN SUNUCU PARÇASI (09.12.2026,
  ortak tablo). İkisi aynı okumadan (lib/finans/maliyet-verisi.ts) ve aynı
  maliyet çekmecesine açılıyor; tablolar ayrı: "finans_maliyetler",
  "finans_odemeler" (planlanan / vadesi geçen) ve "finans_odeme_kayitlari"
  (ödenenler). Süzgeç ve sıralama TÜM kümede, gruplar ondan sonra;
  toplamlar tüm kümeden, para birimi başına.

  Yetki: finance.maliyet.yonet (menüdeki maliyetGorur ile aynı anahtar).
  Yetkisiz kullanıcıda bağlam veri OKUMAZ (yetkili: false); sayfa uyarı
  gösterir, sonraki grup işlemi reddeder.
*/

const maliyetYetkisi = (ctx: Awaited<ReturnType<typeof finansBaglami>>) => ctx.isPlatformOwner || ctx.izin("finance.maliyet.yonet");
const maliyetAra = (s: MaliyetSatiri, ara: string) => aramayaUyar(ara, [s.aciklama, s.tedarikci, s.sozlesme?.contract_no, s.musteriAdi, s.kategori]);
/* Giderler listesindeki satır: TCMB karşılığı yalnız orada hesaplanır (Ödemeler'de yok). */
type KarsilikliSatir = MaliyetSatiri & { karsilik?: SatirKarsiligi };
const isAdi = (s: MaliyetSatiri | null | undefined) => (s?.sozlesme ? s.sozlesme.contract_no : s?.kapsam === "genel" ? "Genel gider" : null);

const MALIYET_SIRA: SiraAnahtarlari<KarsilikliSatir> = {
  tl_karsilik: (s) => s.karsilik?.tl ?? null, usd_karsilik: (s) => s.karsilik?.usd ?? null, kur_tarihi: (s) => s.karsilik?.kurGunu ?? null,
  tarih: (s) => s.vade, vade: (s) => s.vade, aciklama: (s) => s.aciklama, maliyet: (s) => s.aciklama, is: (s) => isAdi(s), tedarikci: (s) => s.tedarikci,
  toplam: (s) => s.toplam, odenen: (s) => s.odenen, kalan: (s) => s.kalan, yansitilan: (s) => (s.kapsam === "is" ? s.yansitilan : null),
  durum: (s) => MALIYET_DURUM_ADI[s.durum], kategori: (s) => s.kategori, kapsam: (s) => (s.kapsam === "is" ? "İşe bağlı" : "Genel gider"),
};
type OdemeKaydi = OdemeSatiri & { id: string };
const ODEME_SIRA: SiraAnahtarlari<OdemeKaydi> = {
  tarih: (o) => o.odeme_tarihi, maliyet: (o) => o.maliyet?.aciklama, tedarikci: (o) => o.maliyet?.tedarikci, yontem: (o) => odemeYontemiAdi(o.odeme_yontemi),
  tutar: (o) => Number(o.tutar), is: (o) => isAdi(o.maliyet),
};

/* ── İş Maliyetleri ─────────────────────────────────────────────── */

export const MALIYET_LISTE_DEGISKENLERI = ["kapsam", "kategori", "ara", "sirala", "yon"] as const;
export type MaliyetListeParametreleri = Partial<Record<(typeof MALIYET_LISTE_DEGISKENLERI)[number], string>>;
export const maliyetParametreleri = (ham: Record<string, string | string[] | undefined>) => listeParametreleri(ham, MALIYET_LISTE_DEGISKENLERI);

export async function maliyetListesiBaglami(p: MaliyetListeParametreleri) {
  const ctx = await finansBaglami();
  const yetkili = maliyetYetkisi(ctx);
  const cariYonetir = (ctx.isPlatformOwner || ctx.izin("finance.cari.yonet")) && ctx.modules.some((m) => m.code === "accounts");
  const duzeltir = ctx.izin("finance.kayit.duzelt");
  const kapsam = p.kapsam === "is" || p.kapsam === "genel" ? p.kapsam : "";
  const ara = p.ara ?? "";
  const katalog = kullaniciKatalogu("finans_maliyetler", null, ctx.izin);
  const siralama = siralamaCoz(katalog, p.sirala, p.yon);
  const [veri, tercih] = yetkili
    ? await Promise.all([oku("maliyet verisi", () => maliyetVerisi(ctx)), tabloTercihiOku({ supabase: ctx.supabase, membership: ctx.membership, userId: ctx.userId }, "finans_maliyetler", katalog)])
    : [{ veri: null, hata: true } as const, null];
  const v = veri.hata ? null : veri.veri;
  /* Kategori süzgeci (17.12.2026): seçenekler kurumun giderlerinden; süzgeç şerit
     sayılarına da girer (sekme sayısı listeyle aynı kümeden). */
  const kategoriler = v ? kategoriSecenekleri(v.satirlar.map((s) => s.kategori)) : [];
  const kategori = p.kategori && kategoriler.includes(p.kategori) ? p.kategori : "";
  const tumu = v ? v.satirlar.filter((s) => maliyetAra(s, ara) && kategoriyeUyar(s.kategori, kategori)) : [];
  const kapsamli = tumu.filter((s) => !kapsam || s.kapsam === kapsam);
  /* TCMB karşılıkları SÜZGEÇTEN SONRA, sayfalamadan ÖNCE: alt toplam süzgece uyan
     bütün kayıtları kapsar, kademeli yükleme toplamı değiştirmez. */
  const kur = await giderKarsiliklari(kapsamli);
  /* Varsayılan sıra eskisi gibi: okumanın sırası (en yeni üstte). */
  const sira = new Map(tumu.map((s, i) => [s.kaynak, i]));
  const liste = finansSirala(kapsamli.map((s) => ({ ...s, id: s.kaynak, karsilik: kur.karsilik.get(s.kaynak) })), siralama, MALIYET_SIRA, (a, b) => (sira.get(a.kaynak) ?? 0) - (sira.get(b.kaynak) ?? 0));
  const karsilikToplam = karsilikToplami(liste.map((s) => s.karsilik!).filter(Boolean));
  const toplam: FinansToplami = {
    etiket: `Toplam · ${liste.length} maliyet`,
    ek: {
      tl_karsilik: <KarsilikToplamHucresi t={karsilikToplam} birim="TRY" />,
      usd_karsilik: <KarsilikToplamHucresi t={karsilikToplam} birim="USD" />,
    },
    sutunlar: {
      toplam: birimToplamlari(liste, (s) => s.paraBirimi, (s) => s.toplam),
      odenen: birimToplamlari(liste, (s) => s.paraBirimi, (s) => s.odenen),
      kalan: birimToplamlari(liste, (s) => s.paraBirimi, (s) => s.kalan),
      /* Müşteriye yansıtma TRY cari hareketi yazar (maliyetiYansit). */
      yansitilan: birimToplamlari(liste.filter((s) => s.kapsam === "is"), () => "TRY", (s) => s.yansitilan),
    },
  };
  const mevcut: Record<string, string | undefined> = { kapsam: kapsam || undefined, kategori: kategori || undefined, ara: ara || undefined, sirala: siralama?.anahtar, yon: siralama ? (siralama.artan ? "artan" : "azalan") : undefined };
  return {
    ctx, v, yetkili, cariYonetir, duzeltir, kapsam, kategori, kategoriler, kurHatasi: kur.hata, kurYedek: kur.yedek, karsilikToplam, ara, katalog, siralama, tercih: tercih ?? { gizli: [], acik: [], sira: [], genislik: {} }, gorunen: gorunurSutunlar(katalog, tercih ?? { gizli: [], acik: [], sira: [], genislik: {} }),
    sayilar: { tumu: tumu.length, is: tumu.filter((s) => s.kapsam === "is").length, genel: tumu.filter((s) => s.kapsam === "genel").length },
    liste, toplam, mevcut,
  };
}
export type MaliyetListesiBaglami = Awaited<ReturnType<typeof maliyetListesiBaglami>>;

/*
  Düzenle / Sil (Genel gider'de "İptal et") — 18.12.2026, finance.kayit.duzelt.
  İş maliyeti contract_cost_items, genel gider finance_transactions; sözleşmenin
  eski "Hizmet maliyeti" özet satırı kalemlerden türetildiği için kilitli.
*/
function maliyetDuzeltme(duzeltir: boolean, s: MaliyetSatiri, yol: string, mevcut: Record<string, string | undefined>): KayitEylemi[] {
  const gider = s.kaynak.startsWith("gider:");
  /*
    Kimlik `kaynak`tan ("kalem:<id>" | "gider:<id>") çözülür, `s.id`'den
    değil: liste motoru sıralamadan önce `id`'yi satır anahtarıyla eziyor
    (finansSirala). Eskiden adres "maliyet:kalem:<id>" oluyor ve çekmece
    "Kayıt bulunamadı" ile hiç açılmıyordu (18.12.2026 kabulünde ölçüldü).
  */
  const kimlik = s.kaynak.slice(s.kaynak.indexOf(":") + 1);
  return duzeltmeEylemleri({
    duzeltir, kilitli: gider && s.kategori === OZET_KATEGORISI, silEtiketi: gider ? "İptal et" : undefined,
    adres: duzeltmeAdresi(yol, mevcut, gider ? "gider" : "maliyet", kimlik),
  });
}

export function maliyetSatirlari(b: MaliyetListesiBaglami, baslangic: number, secili?: string | null): FinansGrubu {
  const grup = finansGrubu(b.liste, baslangic);
  return { satirlar: grup.satirlar.map((s) => [s.kaynak, <MaliyetSatiriCizimi key={s.kaynak} s={s} gorunen={b.gorunen} adres={(k) => adresKur(MALIYETLER, b.mevcut, { maliyet: k })} tedarikciAdresi={(id) => adresKur(MALIYETLER, b.mevcut, { tedarikci: id })} secili={secili === s.kaynak} tablo="maliyet" ek={maliyetDuzeltme(b.duzeltir, s, MALIYETLER, b.mevcut)} />]), devam: grup.devam };
}

/* ── Ödemeler ───────────────────────────────────────────────────── */

export const ODEME_LISTE_DEGISKENLERI = ["sekme", "ara", "sirala", "yon"] as const;
export type OdemeListeParametreleri = Partial<Record<(typeof ODEME_LISTE_DEGISKENLERI)[number], string>>;
export const odemeParametreleri = (ham: Record<string, string | string[] | undefined>) => listeParametreleri(ham, ODEME_LISTE_DEGISKENLERI);
export const ODEME_SEKMELERI = [{ kod: "planlanan", ad: "Planlanan" }, { kod: "vadesi-gecen", ad: "Vadesi geçen" }, { kod: "odendi", ad: "Ödenen" }] as const;
export type OdemeSekmesi = (typeof ODEME_SEKMELERI)[number]["kod"];

export async function odemeListesiBaglami(p: OdemeListeParametreleri) {
  const ctx = await finansBaglami();
  const yetkili = maliyetYetkisi(ctx);
  const cariYonetir = (ctx.isPlatformOwner || ctx.izin("finance.cari.yonet")) && ctx.modules.some((m) => m.code === "accounts");
  const duzeltir = ctx.izin("finance.kayit.duzelt");
  const sekme: OdemeSekmesi = ODEME_SEKMELERI.find((s) => s.kod === p.sekme)?.kod ?? "planlanan";
  const ara = p.ara ?? "";
  const odenenSekmesi = sekme === "odendi";
  const tablo = odenenSekmesi ? "finans_odeme_kayitlari" as const : "finans_odemeler" as const;
  const katalog = kullaniciKatalogu(tablo, null, ctx.izin);
  const siralama = siralamaCoz(katalog, p.sirala, p.yon);
  const bos = { gizli: [], acik: [], sira: [], genislik: {} };
  const [veri, tercih] = yetkili
    ? await Promise.all([oku("ödeme verisi", () => maliyetVerisi(ctx)), tabloTercihiOku({ supabase: ctx.supabase, membership: ctx.membership, userId: ctx.userId }, tablo, katalog)])
    : [{ veri: null, hata: true } as const, null];
  const v = veri.hata ? null : veri.veri;
  const vadeSirasi = (a: MaliyetSatiri, b: MaliyetSatiri) => (a.vade ?? "9").localeCompare(b.vade ?? "9");
  const planlanan = v ? v.satirlar.filter((s) => s.kalan > 0 && s.durum !== "vadesi_gecen" && maliyetAra(s, ara)) : [];
  const geciken = v ? v.satirlar.filter((s) => s.durum === "vadesi_gecen" && maliyetAra(s, ara)) : [];
  const odenen: OdemeKaydi[] = v ? v.odemeler.filter((o) => !o.maliyet || maliyetAra(o.maliyet, ara)).map((o) => ({ ...o })) : [];
  const acikListe = odenenSekmesi ? [] : finansSirala((sekme === "planlanan" ? planlanan : geciken).map((s) => ({ ...s, id: s.kaynak })), siralama, MALIYET_SIRA, vadeSirasi);
  const odenenListe = odenenSekmesi ? finansSirala(odenen, siralama, ODEME_SIRA, (a, b) => b.odeme_tarihi.localeCompare(a.odeme_tarihi) || b.created_at.localeCompare(a.created_at)) : [];
  const toplam: FinansToplami = odenenSekmesi
    ? { etiket: `Toplam · ${odenenListe.length} ödeme`, sutunlar: { tutar: birimToplamlari(odenenListe, (o) => o.maliyet?.paraBirimi, (o) => Number(o.tutar)) } }
    : {
      etiket: `Toplam · ${acikListe.length} maliyet`,
      sutunlar: {
        toplam: birimToplamlari(acikListe, (s) => s.paraBirimi, (s) => s.toplam),
        odenen: birimToplamlari(acikListe, (s) => s.paraBirimi, (s) => s.odenen),
        kalan: birimToplamlari(acikListe, (s) => s.paraBirimi, (s) => s.kalan),
      },
    };
  const mevcut: Record<string, string | undefined> = { sekme: sekme === "planlanan" ? undefined : sekme, ara: ara || undefined, sirala: siralama?.anahtar, yon: siralama ? (siralama.artan ? "artan" : "azalan") : undefined };
  return {
    ctx, v, yetkili, cariYonetir, duzeltir, sekme, ara, tablo, katalog, siralama, tercih: tercih ?? bos, gorunen: gorunurSutunlar(katalog, tercih ?? bos),
    sayilar: { planlanan: planlanan.length, "vadesi-gecen": geciken.length, odendi: odenen.length } as Record<OdemeSekmesi, number>,
    acikListe, odenenListe, odenenSekmesi, toplam, mevcut,
  };
}
export type OdemeListesiBaglami = Awaited<ReturnType<typeof odemeListesiBaglami>>;

export function odemeSatirlari(b: OdemeListesiBaglami, baslangic: number, secili?: string | null): FinansGrubu {
  const adres = (k: string) => adresKur(ODEMELER, b.mevcut, { maliyet: k });
  const tedarikciAdresi = (id: string) => adresKur(ODEMELER, b.mevcut, { tedarikci: id });
  if (b.odenenSekmesi) {
    const grup = finansGrubu(b.odenenListe, baslangic);
    return { satirlar: grup.satirlar.map((o) => [o.id, <OdemeKaydiSatiri key={o.id} o={o} gorunen={b.gorunen} adres={adres} tedarikciAdresi={tedarikciAdresi} secili={Boolean(secili && o.maliyet?.kaynak === secili)} ek={duzeltmeEylemleri({ duzeltir: b.duzeltir, adres: duzeltmeAdresi(ODEMELER, b.mevcut, "odeme", o.id) })} />]), devam: grup.devam };
  }
  const grup = finansGrubu(b.acikListe, baslangic);
  return { satirlar: grup.satirlar.map((s) => [s.kaynak, <MaliyetSatiriCizimi key={s.kaynak} s={s} gorunen={b.gorunen} adres={adres} tedarikciAdresi={tedarikciAdresi} secili={secili === s.kaynak} tablo="odeme" ek={maliyetDuzeltme(b.duzeltir, s, ODEMELER, b.mevcut)} />]), devam: grup.devam };
}

/* ── Satırlar ───────────────────────────────────────────────────── */

/* Alt toplamdaki karşılık: çevrilen kayıtların toplamı; çevrilemeyen kayıt toplama
   girmez, yanında sayısı yazar (TL ve USD ayrı sayılır: TRY gider kursuz da TL'dir). */
function KarsilikToplamHucresi({ t, birim }: { t: KarsilikToplami; birim: "TRY" | "USD" }) {
  const eksik = birim === "TRY" ? t.tlEksik : t.usdEksik;
  return (
    <>
      <b>{tl(birim === "TRY" ? t.tl : t.usd, birim)}</b>
      {eksik ? <small className="fn-hucre-alt" data-kur-eksik="">{eksik} kayıt çevrilemedi · Kur bulunamadı</small> : null}
      {t.tahmini ? <small className="fn-hucre-alt">{t.tahmini} tahmini karşılık dahil</small> : null}
    </>
  );
}

/* Kur tarihinin altındaki not: günlük kurda boş; tam not (kurNotu) satırın başlığında. */
const KUR_ALT_NOTU: Record<SatirKarsiligi["durum"], string | null> = { gunluk: null, onceki: "Gider günü yayımlanmadı", tahmini: "Tahmini karşılık", yok: null };

function KarsilikHucresi({ k, birim, etiket }: { k: SatirKarsiligi | undefined; birim: "TRY" | "USD"; etiket: string }) {
  const deger = k ? (birim === "TRY" ? k.tl : k.usd) : null;
  if (deger === null) return <TutarHucresi etiket={etiket}><span className="fn-kur-yok">Kur bulunamadı</span></TutarHucresi>;
  return <TutarHucresi etiket={etiket} alt={k?.durum === "tahmini" ? "Tahmini karşılık" : null}>{tl(deger, birim)}</TutarHucresi>;
}

function MaliyetSatiriCizimi({ s, gorunen, adres, tedarikciAdresi, secili, tablo, ek }: { s: KarsilikliSatir; gorunen: Parameters<typeof FinansSatiri>[0]["gorunen"]; adres: (kaynak: string) => string; tedarikciAdresi: (id: string) => string; secili: boolean; tablo: "maliyet" | "odeme"; ek: KayitEylemi[] }) {
  const cekmece = adres(s.kaynak);
  const ton = maliyetTonu(s.durum);
  const baglanti = (
    <Link className="crm-row-link" href={cekmece} scroll={false} aria-label={`${s.aciklama} maliyetini aç`}>
      <span className="crm-table-title" title={s.aciklama}>{s.aciklama}</span>
    </Link>
  );
  const hucreler = {
    tarih: <MetinHucresi etiket="Tarih">{gunYaz(s.vade)}</MetinHucresi>,
    vade: <MetinHucresi etiket="Vade">{gunYaz(s.vade)}</MetinHucresi>,
    aciklama: <td data-label="Açıklama">{baglanti}<span className="crm-table-sub">{s.kategori}</span></td>,
    maliyet: <td data-label="Maliyet">{baglanti}<span className="crm-table-sub">{isAdi(s) ?? ""}</span></td>,
    is: <MetinHucresi etiket="Bağlı iş" alt={s.sozlesme ? s.musteriAdi : null}>{isAdi(s)}</MetinHucresi>,
    tedarikci: <TedarikciHucresi ad={s.tedarikci} id={s.tedarikciId} adres={tedarikciAdresi} />,
    toplam: <TutarHucresi etiket="Toplam">{tl(s.toplam, s.paraBirimi)}</TutarHucresi>,
    odenen: <TutarHucresi etiket="Ödenen">{tl(s.odenen, s.paraBirimi)}</TutarHucresi>,
    kalan: <TutarHucresi etiket="Kalan" guclu>{tl(s.kalan, s.paraBirimi)}</TutarHucresi>,
    yansitilan: <TutarHucresi etiket="Yansıtılan">{s.kapsam === "is" ? tl(s.yansitilan) : "—"}</TutarHucresi>,
    durum: <td data-label="Durum"><DurumEtiketi ton={durumEtiketTonu(ton)}>{MALIYET_DURUM_ADI[s.durum]}</DurumEtiketi></td>,
    kategori: <MetinHucresi etiket="Kategori">{s.kategori}</MetinHucresi>,
    tl_karsilik: <KarsilikHucresi k={s.karsilik} birim="TRY" etiket="TL Karşılığı" />,
    usd_karsilik: <KarsilikHucresi k={s.karsilik} birim="USD" etiket="USD Karşılığı" />,
    kur_tarihi: <MetinHucresi etiket="Kur tarihi" alt={s.karsilik ? KUR_ALT_NOTU[s.karsilik.durum] : null}>{s.karsilik?.kurGunu ? <span title={kurNotu(s.karsilik)}>{gunYaz(s.karsilik.kurGunu)}</span> : s.karsilik ? "Kur bulunamadı" : null}</MetinHucresi>,
    kapsam: <MetinHucresi etiket="Kapsam">{s.kapsam === "is" ? "İşe bağlı" : "Genel gider"}</MetinHucresi>,
  };
  return (
    <FinansSatiri
      id={s.kaynak}
      gorunen={gorunen}
      hucreler={hucreler}
      secili={secili}
      menu={{
        kayit: { tur: "finans", id: s.kaynak, no: s.aciklama, musteri: s.tedarikci ?? s.musteriAdi ?? "Maliyet", konu: MALIYET_DURUM_ADI[s.durum], detay: cekmece, talepId: "" },
        eylemler: [...maliyetEylemleri({ cekmece, kalan: s.kalan, isId: s.sozlesme?.workflow_id ?? null, sozlesmeId: s.sozlesme?.id ?? null }), ...ek],
      }}
      mobil={{
        href: cekmece,
        baslik: s.aciklama,
        durum: { etiket: MALIYET_DURUM_ADI[s.durum], ton: durumEtiketTonu(ton) },
        alt: [isAdi(s), s.tedarikci],
        isaretler: [
          { metin: `Kalan ${tl(s.kalan, s.paraBirimi)}`, ton: "guclu" },
          { metin: `${tablo === "odeme" ? "Vade" : "Tarih"} ${gunYaz(s.vade)}`, ton: s.durum === "vadesi_gecen" ? mobilTon(ton) : "sessiz" },
          { metin: `Toplam ${tl(s.toplam, s.paraBirimi)}`, ton: "sessiz" },
          ...(s.karsilik ? [{ metin: s.karsilik.tl === null || s.karsilik.usd === null ? "Kur bulunamadı" : `${tl(s.karsilik.tl)} · ${tl(s.karsilik.usd, "USD")}${s.karsilik.durum === "tahmini" ? " · Tahmini" : ""}`, ton: "sessiz" as const }] : []),
        ],
      }}
    />
  );
}

function OdemeKaydiSatiri({ o, gorunen, adres, tedarikciAdresi, secili, ek }: { o: OdemeKaydi; gorunen: Parameters<typeof FinansSatiri>[0]["gorunen"]; adres: (kaynak: string) => string; tedarikciAdresi: (id: string) => string; secili: boolean; ek: KayitEylemi[] }) {
  const cekmece = o.maliyet ? adres(o.maliyet.kaynak) : null;
  const birim = o.maliyet?.paraBirimi ?? "TRY";
  const ad = o.maliyet?.aciklama ?? "Maliyet";
  const hucreler = {
    tarih: <MetinHucresi etiket="Ödeme tarihi">{gunYaz(o.odeme_tarihi)}</MetinHucresi>,
    maliyet: (
      <td data-label="Maliyet">
        {cekmece ? <Link className="crm-row-link" href={cekmece} scroll={false} aria-label={`${ad} maliyetini aç`}><span className="crm-table-title" title={ad}>{ad}</span></Link> : <span className="crm-table-title">{ad}</span>}
        <span className="crm-table-sub">{isAdi(o.maliyet) ?? ""}</span>
      </td>
    ),
    tedarikci: <TedarikciHucresi ad={o.maliyet?.tedarikci ?? null} id={o.maliyet?.tedarikciId ?? null} adres={tedarikciAdresi} />,
    yontem: <MetinHucresi etiket="Yöntem">{odemeYontemiAdi(o.odeme_yontemi)}</MetinHucresi>,
    tutar: <TutarHucresi etiket="Tutar" guclu>{tl(Number(o.tutar), birim)}</TutarHucresi>,
    is: <MetinHucresi etiket="Bağlı iş">{isAdi(o.maliyet)}</MetinHucresi>,
  };
  return (
    <FinansSatiri
      id={o.id}
      gorunen={gorunen}
      hucreler={hucreler}
      secili={secili}
      menu={{
        kayit: { tur: "finans", id: o.id, no: ad, musteri: o.maliyet?.tedarikci ?? "Ödeme", konu: "Tedarikçi ödemesi", detay: cekmece ?? ODEMELER, talepId: "" },
        eylemler: [...(o.maliyet ? maliyetEylemleri({ cekmece: cekmece!, kalan: o.maliyet.kalan, isId: o.maliyet.sozlesme?.workflow_id ?? null, sozlesmeId: o.maliyet.sozlesme?.id ?? null }) : []), ...ek],
      }}
      mobil={{
        href: cekmece,
        baslik: ad,
        alt: [o.maliyet?.tedarikci, odemeYontemiAdi(o.odeme_yontemi)],
        isaretler: [{ metin: tl(Number(o.tutar), birim), ton: "guclu" }, { metin: gunYaz(o.odeme_tarihi), ton: "sessiz" }],
      }}
    />
  );
}

/*
  TEDARİKÇİ HÜCRESİ (18.12.2026). Kayıtlı tedarikçinin adı AYNI SAYFADA
  tedarikçi çekmecesini açar (?tedarikci=<id>; fn/tedarikci-cekmecesi.tsx);
  satır tıklaması hücredeki bağlantıya karışmaz (satir-tiklama.tsx →
  KENDI_ISI). Yalnızca metin olarak saklanmış eski ad bağlantısızdır:
  bir tedarikçi kaydına bağlı değil.
*/
function TedarikciHucresi({ ad, id, adres }: { ad: string | null; id: string | null; adres: (id: string) => string }) {
  if (!ad) return <MetinHucresi etiket="Tedarikçi">{null}</MetinHucresi>;
  return (
    <td data-label="Tedarikçi">
      {id ? <Link className="fn-kaynak" href={adres(id)} scroll={false} aria-label={`${ad} tedarikçisini aç`}>{ad}</Link> : <span title="Tedarikçi kaydına bağlı değil (yalnızca ad)">{ad}</span>}
    </td>
  );
}
