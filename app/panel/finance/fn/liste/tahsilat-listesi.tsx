import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { DurumEtiketi } from "../../../components/ui";
import { AnHucresi } from "../../../crm/tablo/ek-hucreler";
import { tabloTercihiOku } from "../../../crm/tablo/tablo-tercih-sunucu";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz } from "@/lib/tablo-tercihleri";
import {
  acikAlacaklar, alacaklariKur, bekleyenAlacaklar, finansBaglami, finansVerisi, gecikenAlacaklar, tahsilatDonemde, tahsilatlariKur, vadeUyar,
  type AlacakSatiri, type TahsilatDonemi, type TahsilatSatiri, type VadeSuzgeci,
} from "@/lib/finans/veri";
import { ALACAK_DURUM_ADI } from "@/lib/finans/alacak";
import { odemeYontemiAdi } from "@/lib/finans/odeme-yontemi";
import { aramayaUyar, birimToplamlari, finansGrubu, finansSirala, type SiraAnahtarlari } from "@/lib/finans/liste-motoru";
import { alacakEylemleri, tahsilatKaydiEylemleri } from "@/lib/finans/satir-eylemleri";
import { duzeltmeEylemleri } from "@/lib/finans/duzeltme";
import { elleGirilenTur } from "@/lib/cari-hareket";
import { adresKur, duzeltmeAdresi, durumTonu, gunYaz, oku, tl } from "../ortak";
import { musteriAdresi, TAHSILATLAR, type TahsilatSekmesi } from "../adresler";
import { FinansSatiri, MetinHucresi, TutarHucresi, durumEtiketTonu, listeParametreleri, mobilTon, type FinansGrubu, type FinansToplami } from "./finans-tablosu";

/*
  FİNANS → TAHSİLATLAR LİSTESİNİN SUNUCU PARÇASI (09.12.2026, ortak
  tablo). Açık / Bekleyen / Vadesi geçen sekmeleri alacak kalemlerini
  ("finans_alacaklar"), Tahsil edilen sekmesi tahsilat hareketlerini
  ("finans_tahsilatlar") gösteriyor; iki tablonun sütunları ve tercihi
  ayrı. Süzgeç (müşteri, vade/dönem, arama) ve sıralama TÜM kümede,
  gruplar ondan sonra (lib/finans/liste-motoru.ts); sekme sayıları aynı
  süzgeçten (Genel Bakış kartı = açtığı liste, 08.12.2026 kuralı).
*/

export const TAHSILAT_LISTE_DEGISKENLERI = ["sekme", "vade", "donem", "musteri", "ara", "sirala", "yon"] as const;
export type TahsilatListeParametreleri = Partial<Record<(typeof TAHSILAT_LISTE_DEGISKENLERI)[number], string>>;
export const tahsilatParametreleri = (ham: Record<string, string | string[] | undefined>) => listeParametreleri(ham, TAHSILAT_LISTE_DEGISKENLERI);

export const TAHSILAT_SEKMELERI: { kod: TahsilatSekmesi; ad: string }[] = [
  { kod: "acik", ad: "Açık" }, { kod: "bekleyen", ad: "Bekleyen" }, { kod: "vadesi-gecen", ad: "Vadesi geçen" }, { kod: "tahsil-edildi", ad: "Tahsil edilen" },
];
export const VADE_ADI: Record<VadeSuzgeci, string> = { tumu: "Tüm vadeler", "bu-hafta": "Bu hafta (pazara kadar)", "bu-ay": "Bu ay", gelecek: "Gelecek aylar" };
export const DONEM_ADI: Record<TahsilatDonemi, string> = { tumu: "Tüm zamanlar", "bu-ay": "Bu ay", "gecen-ay": "Geçen ay", "bu-yil": "Bu yıl" };

const ALACAK_SIRA: SiraAnahtarlari<AlacakSatiri> = {
  vade: (a) => a.vade, musteri: (a) => a.musteriAdi, kalem: (a) => a.aciklama, tutar: (a) => a.tutar, odenen: (a) => a.odenen,
  kalan: (a) => a.kalan, durum: (a) => ALACAK_DURUM_ADI[a.durum], sozlesme: (a) => a.sozlesmeNo, birim: (a) => a.paraBirimi,
};
const TAHSILAT_SIRA: SiraAnahtarlari<TahsilatSatiri> = {
  tarih: (t) => t.transaction_date, musteri: (t) => t.musteriAdi, kaynak: (t) => t.sozlesmeNo, yontem: (t) => odemeYontemiAdi(t.odeme_yontemi),
  aciklama: (t) => t.description, tutar: (t) => Number(t.amount), kayit: (t) => t.created_at,
};

/*
  VARSAYILAN SIRA tek yerde (09.12.2026): liste ve Genel Bakış kartları
  aynı işlevle sıralıyor. Kartın "ilk üç"ü ile "Tümünü gör"ün açtığı
  listenin ilk üç satırı AYNI olmalı; eskiden kart alacaklariKur'un
  dizi sırasına güveniyordu, aynı vadedeki kalemlerde sıra ayrışabilirdi.
  Eşitlikte son söz kimlik (finansSirala).
*/
const ALACAK_VARSAYILAN = (a: AlacakSatiri, b: AlacakSatiri) => (a.vade ?? "9999").localeCompare(b.vade ?? "9999") || a.musteriAdi.localeCompare(b.musteriAdi, "tr");
const TAHSILAT_VARSAYILAN = (a: TahsilatSatiri, b: TahsilatSatiri) => b.transaction_date.localeCompare(a.transaction_date) || b.created_at.localeCompare(a.created_at);
/** Alacakları listenin varsayılan sırasıyla dizer (Genel Bakış kartları). */
export const alacakVarsayilanSirasi = (l: readonly AlacakSatiri[]) => finansSirala(l, null, ALACAK_SIRA, ALACAK_VARSAYILAN);
/** Tahsilatları listenin varsayılan sırasıyla dizer (Genel Bakış "Son tahsilatlar"). */
export const tahsilatVarsayilanSirasi = (l: readonly TahsilatSatiri[]) => finansSirala(l, null, TAHSILAT_SIRA, TAHSILAT_VARSAYILAN);

export async function tahsilatListesiBaglami(p: TahsilatListeParametreleri) {
  const ctx = await finansBaglami();
  const cariYonetir = (ctx.isPlatformOwner || ctx.izin("finance.cari.yonet")) && ctx.modules.some((m) => m.code === "accounts");
  /* Düzenle / Sil ayrı yetki (18.12.2026): görmek ya da tahsilat girmek yetmez (lib/finans/duzeltme.ts). */
  const duzeltir = ctx.izin("finance.kayit.duzelt");
  const sekme: TahsilatSekmesi = TAHSILAT_SEKMELERI.some((s) => s.kod === p.sekme) ? (p.sekme as TahsilatSekmesi) : "acik";
  const vade: VadeSuzgeci = p.vade && p.vade in VADE_ADI ? (p.vade as VadeSuzgeci) : "tumu";
  const donem: TahsilatDonemi = p.donem && p.donem in DONEM_ADI ? (p.donem as TahsilatDonemi) : "tumu";
  const musteri = p.musteri ?? "";
  const ara = p.ara ?? "";
  const tahsilSekmesi = sekme === "tahsil-edildi";
  const tablo = tahsilSekmesi ? "finans_tahsilatlar" as const : "finans_alacaklar" as const;
  const katalog = kullaniciKatalogu(tablo, null, ctx.izin);
  const siralama = siralamaCoz(katalog, p.sirala, p.yon);
  const [veri, tercih] = await Promise.all([
    oku("tahsilat verisi", () => finansVerisi(ctx)),
    tabloTercihiOku({ supabase: ctx.supabase, membership: ctx.membership, userId: ctx.userId }, tablo, katalog),
  ]);
  const v = veri.hata ? null : veri.veri;
  const alacaklar = v ? alacaklariKur(v) : [];
  const tahsilatlar = v ? tahsilatlariKur(v) : [];
  const bugun = v?.bugun ?? "";
  const musteriUyar = (id: string) => !musteri || id === musteri;
  const kume = (s: TahsilatSekmesi) => (s === "acik" ? acikAlacaklar(alacaklar) : s === "bekleyen" ? bekleyenAlacaklar(alacaklar) : gecikenAlacaklar(alacaklar))
    .filter((a) => musteriUyar(a.partyId) && vadeUyar(a.vade, vade, bugun) && aramayaUyar(ara, [a.musteriAdi, a.aciklama, a.sozlesmeNo]));
  const tahsilKumesi = tahsilatlar.filter((t) => musteriUyar(t.party_id) && tahsilatDonemde(t, donem, bugun) && aramayaUyar(ara, [t.musteriAdi, t.sozlesmeNo, t.description, t.reference_no]));
  const sayilar = Object.fromEntries(TAHSILAT_SEKMELERI.map((s) => [s.kod, s.kod === "tahsil-edildi" ? tahsilKumesi.length : kume(s.kod).length])) as Record<TahsilatSekmesi, number>;
  const alacakListesi = tahsilSekmesi ? [] : finansSirala(kume(sekme), siralama, ALACAK_SIRA, ALACAK_VARSAYILAN);
  const tahsilListesi = tahsilSekmesi ? finansSirala(tahsilKumesi, siralama, TAHSILAT_SIRA, TAHSILAT_VARSAYILAN) : [];
  const toplam: FinansToplami = tahsilSekmesi
    ? { etiket: `Toplam · ${tahsilListesi.length} tahsilat`, sutunlar: { tutar: birimToplamlari(tahsilListesi, (t) => t.currency, (t) => Number(t.amount)) } }
    : {
      etiket: `Toplam · ${alacakListesi.length} kalem`,
      sutunlar: {
        tutar: birimToplamlari(alacakListesi, (a) => a.paraBirimi, (a) => a.tutar),
        odenen: birimToplamlari(alacakListesi, (a) => a.paraBirimi, (a) => a.odenen),
        kalan: birimToplamlari(alacakListesi, (a) => a.paraBirimi, (a) => a.kalan),
      },
    };
  const mevcut: Record<string, string | undefined> = {
    sekme: sekme === "acik" ? undefined : sekme, vade: vade === "tumu" ? undefined : vade, donem: donem === "tumu" ? undefined : donem,
    musteri: musteri || undefined, ara: ara || undefined,
    sirala: siralama?.anahtar, yon: siralama ? (siralama.artan ? "artan" : "azalan") : undefined,
  };
  const musteriSecenekleri = v ? v.musteriler.filter((m) => m.party_type !== "supplier").sort((a, b) => a.name.localeCompare(b.name, "tr")) : [];
  return {
    ctx, v, alacaklar, cariYonetir, duzeltir, sekme, vade, donem, musteri, ara, tablo, katalog, siralama, tercih, gorunen: gorunurSutunlar(katalog, tercih),
    sayilar, alacakListesi, tahsilListesi, toplam, mevcut, musteriSecenekleri, tahsilSekmesi,
  };
}
export type TahsilatListesiBaglami = Awaited<ReturnType<typeof tahsilatListesiBaglami>>;

export function tahsilatSatirlari(b: TahsilatListesiBaglami, baslangic: number, seciliAlacak?: string | null): FinansGrubu {
  if (b.tahsilSekmesi) {
    const grup = finansGrubu(b.tahsilListesi, baslangic);
    return { satirlar: grup.satirlar.map((t) => [t.id, <TahsilatKaydiSatiri key={t.id} t={t} b={b} />]), devam: grup.devam };
  }
  const grup = finansGrubu(b.alacakListesi, baslangic);
  return { satirlar: grup.satirlar.map((a) => [a.id, <AlacakSatiriCizimi key={a.id} a={a} b={b} secili={Boolean(seciliAlacak && a.contractId === seciliAlacak)} />]), devam: grup.devam };
}

/* Satır menüsünün Tahsilat kaydet'i satırın kalemini de taşır (?kalem=): form o kalemle hazır açılır. Eskiden yalnızca müşteri geçiyordu, form müşterinin ilk açık kalemiyle açılıyordu. */
const yeniTahsilat = (b: TahsilatListesiBaglami, partyId: string, kalem?: string) => adresKur(TAHSILATLAR, b.mevcut, { yeni: "tahsilat", secilen: partyId, kalem: kalem ?? null });

function AlacakSatiriCizimi({ a, b, secili }: { a: AlacakSatiri; b: TahsilatListesiBaglami; secili: boolean }) {
  /* Kalem de adreste (?kalem=): alacak detayı listeden açılan taksiti belirginleştirir ve tahsilat formunda hazır getirir. */
  const alacakAdresi = a.contractId ? adresKur(TAHSILATLAR, b.mevcut, { alacak: a.contractId, kalem: a.id }) : null;
  /* Sözleşmesi olmayan kalemin (elle borç) detayı müşterinin cari ekstresi. */
  const satirAdresi = alacakAdresi ?? musteriAdresi(a.partyId, "ekstre");
  const ton = durumTonu(a.durum);
  const hucreler = {
    vade: <MetinHucresi etiket="Vade">{gunYaz(a.vade)}</MetinHucresi>,
    musteri: <td data-label="Müşteri"><span className="crm-table-title" title={a.musteriAdi}>{a.musteriAdi}</span></td>,
    kalem: (
      <td data-label="Kalem">
        <Link className="crm-row-link" href={satirAdresi} scroll={false} aria-label={`${a.musteriAdi} · ${a.aciklama} alacağını aç`}>
          <span className="crm-table-title" title={a.aciklama}>{a.aciklama}</span>
        </Link>
      </td>
    ),
    tutar: <TutarHucresi etiket="Tutar">{tl(a.tutar, a.paraBirimi)}</TutarHucresi>,
    odenen: <TutarHucresi etiket="Tahsil edilen">{tl(a.odenen, a.paraBirimi)}</TutarHucresi>,
    kalan: <TutarHucresi etiket="Kalan" guclu>{tl(a.kalan, a.paraBirimi)}</TutarHucresi>,
    durum: <td data-label="Durum"><DurumEtiketi ton={durumEtiketTonu(ton)}>{ALACAK_DURUM_ADI[a.durum]}</DurumEtiketi></td>,
    sozlesme: <MetinHucresi etiket="Sözleşme">{a.sozlesmeNo}</MetinHucresi>,
    birim: <MetinHucresi etiket="Para birimi">{a.paraBirimi}</MetinHucresi>,
  };
  return (
    <FinansSatiri
      id={a.id}
      gorunen={b.gorunen}
      hucreler={hucreler}
      secili={secili}
      menu={{
        kayit: { tur: "finans", id: a.id, no: a.aciklama, musteri: a.musteriAdi, konu: ALACAK_DURUM_ADI[a.durum], detay: satirAdresi, talepId: "" },
        eylemler: [
          ...alacakEylemleri({
            alacakAdresi, ekstreAdresi: musteriAdresi(a.partyId, "ekstre"), sozlesmeId: a.contractId, tahsilatAdresi: yeniTahsilat(b, a.partyId, a.id),
            cariYonetir: b.cariYonetir, kalan: a.kalan, paraBirimi: a.paraBirimi,
          }),
          /* Yalnızca ek hizmet kalemi kendi kaydı; taksit ve plansız tutar sözleşmenin ödeme planından düzeltilir ("Sözleşmeyi aç"). */
          ...(a.tur === "ek_hizmet" ? duzeltmeEylemleri({ duzeltir: b.duzeltir, adres: duzeltmeAdresi(TAHSILATLAR, b.mevcut, "ek-hizmet", a.id.slice("hareket:".length)) }) : []),
        ],
      }}
      mobil={{
        href: satirAdresi,
        baslik: a.musteriAdi,
        durum: { etiket: ALACAK_DURUM_ADI[a.durum], ton: durumEtiketTonu(ton) },
        alt: [a.aciklama],
        isaretler: [
          { metin: `Kalan ${tl(a.kalan, a.paraBirimi)}`, ton: "guclu" },
          { metin: `Vade ${gunYaz(a.vade)}`, ton: a.durum === "vadesi_gecen" ? mobilTon(ton) : "sessiz" },
          a.odenen > 0 ? { metin: `Tahsil ${tl(a.odenen, a.paraBirimi)}`, ton: "sessiz" } : null,
        ],
      }}
    />
  );
}

function TahsilatKaydiSatiri({ t, b }: { t: TahsilatSatiri; b: TahsilatListesiBaglami }) {
  const alacakAdresi = t.contract_id ? adresKur(TAHSILATLAR, b.mevcut, { alacak: t.contract_id }) : null;
  const ekstre = musteriAdresi(t.party_id, "ekstre");
  const satirAdresi = alacakAdresi ?? ekstre;
  const tutar = tl(Number(t.amount), t.currency || "TRY");
  const hucreler = {
    tarih: <MetinHucresi etiket="Tarih">{gunYaz(t.transaction_date)}</MetinHucresi>,
    musteri: (
      <td data-label="Müşteri">
        <Link className="crm-row-link" href={satirAdresi} scroll={false} aria-label={`${t.musteriAdi} tahsilatını aç`}>
          <span className="crm-table-title" title={t.musteriAdi}>{t.musteriAdi}</span>
        </Link>
      </td>
    ),
    kaynak: <MetinHucresi etiket="Kaynak">{t.sozlesmeNo ?? (t.contract_id ? "Sözleşme" : "Cari")}</MetinHucresi>,
    yontem: <MetinHucresi etiket="Yöntem">{odemeYontemiAdi(t.odeme_yontemi)}</MetinHucresi>,
    aciklama: <MetinHucresi etiket="Açıklama">{t.description}</MetinHucresi>,
    tutar: <TutarHucresi etiket="Tutar" guclu>{tutar}</TutarHucresi>,
    kayit: <AnHucresi etiket="Kayıt zamanı" an={t.created_at} />,
  };
  return (
    <FinansSatiri
      id={t.id}
      gorunen={b.gorunen}
      hucreler={hucreler}
      menu={{
        kayit: { tur: "finans", id: t.id, no: `${gunYaz(t.transaction_date)} · ${tutar}`, musteri: t.musteriAdi, konu: "Tahsilat", detay: satirAdresi, talepId: "" },
        eylemler: [
          ...tahsilatKaydiEylemleri({ ekstreAdresi: ekstre, alacakAdresi, sozlesmeId: t.contract_id }),
          /* PayTR, taksit tahsili ve fatura tahsilatı kaynağına bağlı: menüde yok (veritabanı da reddeder). */
          ...duzeltmeEylemleri({ duzeltir: b.duzeltir, kilitli: elleGirilenTur({ ...t, entry_type: "credit", description: t.description ?? "" }) !== "tahsilat", adres: duzeltmeAdresi(TAHSILATLAR, b.mevcut, "tahsilat", t.id) }),
        ],
      }}
      mobil={{
        href: satirAdresi,
        baslik: t.musteriAdi,
        alt: [t.sozlesmeNo ?? "Cari", odemeYontemiAdi(t.odeme_yontemi)],
        isaretler: [{ metin: tutar, ton: "guclu" }, { metin: gunYaz(t.transaction_date), ton: "sessiz" }],
      }}
    />
  );
}
