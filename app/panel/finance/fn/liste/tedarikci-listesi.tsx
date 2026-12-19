import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { DurumEtiketi } from "../../../components/ui";
import { AnHucresi } from "../../../crm/tablo/ek-hucreler";
import { tabloTercihiOku } from "../../../crm/tablo/tablo-tercih-sunucu";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz } from "@/lib/tablo-tercihleri";
import { telefonAnahtari } from "@/lib/liste-arama";
import { finansBaglami } from "@/lib/finans/veri";
import { tedarikciVerisi, type TedarikciSatiri } from "@/lib/finans/tedarikci-verisi";
import { aramaMetni, finansGrubu, finansSirala, type SiraAnahtarlari } from "@/lib/finans/liste-motoru";
import { adresKur, gunYaz, oku, tl } from "../ortak";
import { TEDARIKCILER } from "../adresler";
import { FinansSatiri, MetinHucresi, TutarHucresi, listeParametreleri, type FinansGrubu, type FinansToplami } from "./finans-tablosu";

/*
  FİNANS → TEDARİKÇİLER LİSTESİNİN SUNUCU PARÇASI (18.12.2026). Müşteriler
  listesiyle (musteri-listesi.tsx) aynı bölünme: bağlam + bir grup
  satırın çizimi; ilk grup sayfadan, sonrakiler liste-actions.ts'ten.

  Sayılar Giderler'in maliyet satırlarından (lib/finans/tedarikci-verisi.ts):
  açık borç = tedarikçiye bağlı maliyetlerin kalanı, gecikmiş = vadesi
  geçmiş olanların kalanı, son ödeme tarihi = tedarikçiye yazılmış son
  ödemenin günü. Para birimleri ayrı (kur çevrimi yok).

  Yetki: Giderler ile aynı anahtar (finance.maliyet.yonet). Yetkisiz
  kullanıcıda bağlam veri OKUMAZ; sayfa uyarı gösterir, sonraki grup
  işlemi reddeder. Okuma kurum kapsamlı (organization_id + RLS).
*/

export const TEDARIKCI_LISTE_DEGISKENLERI = ["ara", "durum", "sirala", "yon"] as const;
export type TedarikciListeParametreleri = Partial<Record<(typeof TEDARIKCI_LISTE_DEGISKENLERI)[number], string>>;
export const tedarikciParametreleri = (ham: Record<string, string | string[] | undefined>) => listeParametreleri(ham, TEDARIKCI_LISTE_DEGISKENLERI);

const tryTutar = (l: { birim: string; tutar: number }[]) => l.find((x) => x.birim === "TRY")?.tutar ?? 0;
const toplamTutar = (l: { tutar: number }[]) => l.reduce((t, x) => t + x.tutar, 0);
const pasifMi = (t: TedarikciSatiri) => !t.is_active || Boolean(t.arsivlendi_at);

const SIRA: SiraAnahtarlari<TedarikciSatiri> = {
  ad: (t) => t.name,
  /* Sıra TRY tutarıyla; yalnızca dövizli borcu olan TRY 0 sayılır. Borcu olmayan "—" sona gider. */
  acik: (t) => (toplamTutar(t.ozet.acik) > 0 ? tryTutar(t.ozet.acik) : null),
  gecikmis: (t) => (toplamTutar(t.ozet.gecikmis) > 0 ? tryTutar(t.ozet.gecikmis) : null),
  sonOdeme: (t) => t.ozet.sonOdeme,
  iletisim: (t) => t.phone ?? t.email,
  vergi: (t) => t.tax_number,
  kayit: (t) => t.created_at,
};

export async function tedarikciListesiBaglami(p: TedarikciListeParametreleri) {
  const ctx = await finansBaglami();
  const yetkili = ctx.isPlatformOwner || ctx.izin("finance.maliyet.yonet");
  const ara = (p.ara ?? "").slice(0, 80);
  const durum = p.durum === "pasif" ? "pasif" : "aktif";
  const katalog = kullaniciKatalogu("finans_tedarikciler", null, ctx.izin);
  const siralama = siralamaCoz(katalog, p.sirala, p.yon);
  const bosTercih = { gizli: [], acik: [], sira: [], genislik: {} };
  const [veri, tercih] = yetkili
    ? await Promise.all([oku("tedarikçi verisi", () => tedarikciVerisi(ctx)), tabloTercihiOku({ supabase: ctx.supabase, membership: ctx.membership, userId: ctx.userId }, "finans_tedarikciler", katalog)])
    : [{ veri: null, hata: true } as const, null];
  const v = veri.hata ? null : veri.veri;
  const araN = aramaMetni(ara);
  const araTel = telefonAnahtari(ara);
  const uyar = (t: TedarikciSatiri) => !araN || aramaMetni(t.name).includes(araN) || (t.email ?? "").toLowerCase().includes(araN) || (t.tax_number ?? "").includes(araN)
    || Boolean(araTel && t.phone && (telefonAnahtari(t.phone) ?? "").includes(araTel));
  const tumu = v ? v.tedarikciSatirlari.filter(uyar) : [];
  const aktifler = tumu.filter((t) => !pasifMi(t));
  const pasifler = tumu.filter(pasifMi);
  const liste = finansSirala((durum === "pasif" ? pasifler : aktifler).map((t) => ({ ...t })), siralama, SIRA, (a, b) => a.name.localeCompare(b.name, "tr"));
  const toplam: FinansToplami = {
    etiket: `Toplam · ${liste.length} tedarikçi`,
    sutunlar: { acik: birlestir(liste.map((t) => t.ozet.acik)), gecikmis: birlestir(liste.map((t) => t.ozet.gecikmis)) },
  };
  const mevcut: Record<string, string | undefined> = {
    ara: ara || undefined, durum: durum === "pasif" ? "pasif" : undefined,
    sirala: siralama?.anahtar, yon: siralama ? (siralama.artan ? "artan" : "azalan") : undefined,
  };
  return {
    ctx, v, yetkili, ara, durum, katalog, siralama, tercih: tercih ?? bosTercih, gorunen: gorunurSutunlar(katalog, tercih ?? bosTercih),
    aktifSayi: aktifler.length, pasifSayi: pasifler.length, liste, toplam, mevcut,
  };
}
export type TedarikciListesiBaglami = Awaited<ReturnType<typeof tedarikciListesiBaglami>>;

function birlestir(listeler: { birim: string; tutar: number }[][]) {
  const t = new Map<string, number>();
  for (const l of listeler) for (const x of l) t.set(x.birim, (t.get(x.birim) ?? 0) + x.tutar);
  return [...t.entries()].sort(([a], [b]) => (a === "TRY" ? -1 : b === "TRY" ? 1 : a.localeCompare(b))).map(([birim, tutar]) => ({ birim, tutar }));
}

export function tedarikciSatirlari(b: TedarikciListesiBaglami, baslangic: number, secili?: string | null): FinansGrubu {
  const grup = finansGrubu(b.liste, baslangic);
  return { satirlar: grup.satirlar.map((t) => [t.id, <TedarikciSatir key={t.id} t={t} b={b} secili={secili === t.id} />]), devam: grup.devam };
}

const tutarlar = (l: { birim: string; tutar: number }[]) => (l.length ? l.map((x, i) => <span key={x.birim} className={i ? "fn-birimli" : undefined}>{i ? <br /> : null}{tl(x.tutar, x.birim)}</span>) : "—");

function TedarikciSatir({ t, b, secili }: { t: TedarikciSatiri; b: TedarikciListesiBaglami; secili: boolean }) {
  const cekmece = (sekme?: "ekstre" | "kayitlar") => adresKur(TEDARIKCILER, b.mevcut, { tedarikci: t.id, tsekme: sekme ?? null });
  const { acik, gecikmis, sonOdeme } = t.ozet;
  const borclu = acik.length > 0;
  const hucreler = {
    ad: (
      <td data-label="Unvan">
        <Link className="crm-row-link" href={cekmece()} scroll={false} aria-label={`${t.name} tedarikçisini aç`}>
          <span className="crm-table-title" title={t.name}>{t.name}</span>
        </Link>
        {t.party_type === "both" ? <DurumEtiketi ton="neutral">Müşteri de</DurumEtiketi> : null}
        {pasifMi(t) ? <DurumEtiketi ton="neutral">Pasif</DurumEtiketi> : null}
      </td>
    ),
    acik: <TutarHucresi etiket="Açık borç" guclu={borclu}>{tutarlar(acik)}</TutarHucresi>,
    gecikmis: <TutarHucresi etiket="Gecikmiş borç" alt={gecikmis.length ? <DurumEtiketi ton="danger">gecikmiş</DurumEtiketi> : null}>{tutarlar(gecikmis)}</TutarHucresi>,
    sonOdeme: <MetinHucresi etiket="Son ödeme tarihi">{sonOdeme ? gunYaz(sonOdeme) : null}</MetinHucresi>,
    iletisim: (
      <td data-label="İletişim" data-bos={t.phone || t.email ? undefined : ""}>
        {t.phone || t.email ? <><span className="crm-table-title">{t.phone ?? t.email}</span>{t.phone && t.email ? <span className="crm-table-sub">{t.email}</span> : null}</> : "—"}
      </td>
    ),
    vergi: <MetinHucresi etiket="Vergi no">{t.tax_number}</MetinHucresi>,
    kayit: <AnHucresi etiket="Kayıt tarihi" an={t.created_at} />,
  };
  return (
    <FinansSatiri
      id={t.id}
      gorunen={b.gorunen}
      hucreler={hucreler}
      secili={secili}
      menu={{
        kayit: { tur: "finans", id: t.id, no: t.name, musteri: t.name, konu: "Tedarikçi", detay: cekmece(), talepId: "" },
        eylemler: [
          { anahtar: "ac", etiket: "Tedarikçi bilgileri", ton: "normal", href: cekmece() },
          { anahtar: "ekstre", etiket: "Cari ekstre", ton: "normal", href: cekmece("ekstre") },
          { anahtar: "kayitlar", etiket: "Bağlı kayıtlar", ton: "normal", href: cekmece("kayitlar") },
        ],
      }}
      mobil={{
        href: cekmece(),
        baslik: t.name,
        durum: gecikmis.length ? { etiket: "Gecikmiş", ton: "danger" } : pasifMi(t) ? { etiket: "Pasif", ton: "neutral" } : null,
        alt: [t.phone ?? t.email, t.tax_number ? `VKN ${t.tax_number}` : null],
        isaretler: [
          ...(acik.length ? acik.map((x) => ({ metin: `Borç ${tl(x.tutar, x.birim)}`, ton: "guclu" as const })) : [{ metin: "Açık borç yok", ton: "sessiz" as const }]),
          ...gecikmis.map((x) => ({ metin: `${tl(x.tutar, x.birim)} gecikmiş`, ton: "tehlike" as const })),
          sonOdeme ? { metin: `Son ödeme ${gunYaz(sonOdeme)}`, ton: "sessiz" as const } : null,
        ],
      }}
    />
  );
}
