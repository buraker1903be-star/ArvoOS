import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { DurumEtiketi } from "../../../components/ui";
import { AnHucresi } from "../../../crm/tablo/ek-hucreler";
import { tabloTercihiOku } from "../../../crm/tablo/tablo-tercih-sunucu";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz } from "@/lib/tablo-tercihleri";
import { telefonAnahtari } from "@/lib/liste-arama";
import { alacaklariKur, finansBaglami, finansVerisi, musteriOzetleri } from "@/lib/finans/veri";
import { aramaMetni, birimToplamlari, finansGrubu, finansSirala, type SiraAnahtarlari } from "@/lib/finans/liste-motoru";
import { musteriEylemleri } from "@/lib/finans/satir-eylemleri";
import { duzeltmeEylemleri } from "@/lib/finans/duzeltme";
import { adresKur, duzeltmeAdresi, gunYaz, oku, tl } from "../ortak";
import { MUSTERILER, tahsilatAdresi } from "../adresler";
import { musteriArsiv } from "../actions";
import { FinansSatiri, MetinHucresi, TutarHucresi, type FinansGrubu } from "./finans-tablosu";

/*
  FİNANS → MÜŞTERİLER LİSTESİNİN SUNUCU PARÇASI (09.12.2026, ortak tablo).
  İşler'deki is-listesi.tsx ile aynı bölünme: bağlam (oturum, süzgeç,
  sıralama, sütunlar, tüm küme) + bir grup satırın çizimi. İlk grup
  sayfadan, sonrakiler liste-actions.ts'ten; ikisi de AYNI süzgeçten,
  AYNI sıralamadan ve AYNI satır çiziminden geçiyor.

  Süzgeç ve sıralama hesaplanmış TÜM kümede (açık bakiye alacak
  dağıtımından geliyor, veritabanında sütunu yok), gruplar ondan sonra
  kesiliyor (lib/finans/liste-motoru.ts). Toplam da tüm kümeden ve para
  birimi başına.

  Yetki: finansBaglami (Finans modülü + finance.gor); yazma işlemleri
  finance.cari.yonet + accounts modülü (cariYonetir), menüde ve sunucu
  işleminde aynı anahtar.
*/

export type MusteriListeParametreleri = { ara?: string; tip?: string; durum?: string; sirala?: string; yon?: string };
/** Listenin baştan yüklenmesini belirleyen değişkenler (çekmece değişkenleri değil). */
export const MUSTERI_LISTE_DEGISKENLERI = ["ara", "tip", "durum", "sirala", "yon"] as const;

export function musteriParametreleri(ham: Record<string, string | string[] | undefined>): MusteriListeParametreleri {
  const sonuc: Record<string, string> = {};
  for (const ad of MUSTERI_LISTE_DEGISKENLERI) {
    const d = ham[ad];
    const tek = Array.isArray(d) ? d[0] : d;
    if (typeof tek === "string" && tek.trim()) sonuc[ad] = tek.trim().slice(0, 80);
  }
  return sonuc;
}

type Ozet = ReturnType<typeof musteriOzetleri>[number];

const SIRA: SiraAnahtarlari<Ozet> = {
  ad: (m) => m.name,
  tip: (m) => (m.musteri_tipi === "kurumsal" ? "Kurumsal" : "Bireysel"),
  iletisim: (m) => m.phone ?? m.email,
  bakiye: (m) => m.acikBakiye,
  /* Gecikmesi olmayan hücre "—" yazıyor: anahtar da boş (sona gider). Eskiden 0 dönüyordu ve artan
     sırada ilk sayfayı "—" satırları dolduruyordu, gecikmiş müşteriler en sona kalıyordu. */
  geciken: (m) => (m.geciken > 0 ? m.geciken : null),
  sonHareket: (m) => m.sonHareket,
  eposta: (m) => m.email,
  vergi: (m) => m.tax_number,
  kayit: (m) => m.created_at,
};

export async function musteriListesiBaglami(p: MusteriListeParametreleri) {
  const ctx = await finansBaglami();
  const cariYonetir = (ctx.isPlatformOwner || ctx.izin("finance.cari.yonet")) && ctx.modules.some((m) => m.code === "accounts");
  /* Düzenle / Sil (18.12.2026): finance.kayit.duzelt; müşteri silmek ayrıca finance.cari.sil. Mali geçmişi olan silinmez (çekmece nedenini yazar), arşivlenir. */
  const duzeltir = ctx.izin("finance.kayit.duzelt");
  const musteriSiler = duzeltir && ctx.izin("finance.cari.sil");
  const ara = (p.ara ?? "").slice(0, 80);
  const tip = p.tip === "bireysel" || p.tip === "kurumsal" ? p.tip : "";
  const durum = p.durum === "arsiv" ? "arsiv" : "aktif";
  const katalog = kullaniciKatalogu("finans_musteriler", null, ctx.izin);
  const siralama = siralamaCoz(katalog, p.sirala, p.yon);
  const [veri, tercih] = await Promise.all([
    oku("müşteri verisi", () => finansVerisi(ctx)),
    tabloTercihiOku({ supabase: ctx.supabase, membership: ctx.membership, userId: ctx.userId }, "finans_musteriler", katalog),
  ]);
  const v = veri.hata ? null : veri.veri;
  const ozetler = v ? musteriOzetleri(v, alacaklariKur(v)) : [];
  const araN = aramaMetni(ara);
  const araTel = telefonAnahtari(ara);
  const uyar = (m: Ozet) =>
    (!tip || m.musteri_tipi === tip) &&
    (!araN || aramaMetni(m.name).includes(araN) || (m.email ?? "").toLowerCase().includes(araN) || Boolean(araTel && m.phone && (telefonAnahtari(m.phone) ?? "").includes(araTel)));
  const aktifler = ozetler.filter((m) => !m.arsivlendi_at && uyar(m));
  const arsiv = ozetler.filter((m) => m.arsivlendi_at && uyar(m));
  /* Varsayılan sıra eskisi gibi: ad (Türkçe alfabe). */
  const liste = finansSirala(durum === "arsiv" ? arsiv : aktifler, siralama, SIRA, (a, b) => a.name.localeCompare(b.name, "tr"));
  const bakiyeler = liste.flatMap((m) => [{ birim: "TRY", tutar: m.acikBakiye }, ...m.dovizBakiye]);
  const toplam = {
    etiket: `Toplam · ${liste.length} müşteri`,
    sutunlar: {
      bakiye: birimToplamlari(bakiyeler, (x) => x.birim, (x) => x.tutar),
      geciken: birimToplamlari(liste, () => "TRY", (m) => m.geciken),
    },
  };
  const mevcut: Record<string, string | undefined> = {
    ara: ara || undefined, tip: tip || undefined, durum: durum === "arsiv" ? "arsiv" : undefined,
    sirala: siralama?.anahtar, yon: siralama ? (siralama.artan ? "artan" : "azalan") : undefined,
  };
  return {
    ctx, v, ozetler, cariYonetir, duzeltir, musteriSiler, ara, tip, durum, katalog, siralama, tercih, gorunen: gorunurSutunlar(katalog, tercih),
    aktifSayi: aktifler.length, arsivSayi: arsiv.length, liste, toplam, mevcut,
  };
}
export type MusteriListesiBaglami = Awaited<ReturnType<typeof musteriListesiBaglami>>;

export function musteriSatirlari(b: MusteriListesiBaglami, baslangic: number, secili?: string | null): FinansGrubu {
  const grup = finansGrubu(b.liste, baslangic);
  return { satirlar: grup.satirlar.map((m) => [m.id, <MusteriSatiri key={m.id} m={m} b={b} secili={secili === m.id} />]), devam: grup.devam };
}

function MusteriSatiri({ m, b, secili }: { m: Ozet; b: MusteriListesiBaglami; secili: boolean }) {
  const cekmece = (sekme?: "ekstre" | "kayitlar") => adresKur(MUSTERILER, b.mevcut, { musteri: m.id, sekme: sekme ?? null });
  const kurumsal = m.musteri_tipi === "kurumsal";
  const arsivde = Boolean(m.arsivlendi_at);
  const doviz = m.dovizBakiye.map((d) => tl(d.tutar, d.birim));
  const hucreler = {
    /* Satıra tıklama bu bağlantıyı açar (satir-tiklama.tsx): sağ çekmecede müşteri detayı, sayfa kaymadan. */
    ad: (
      <td data-label="Ad / unvan">
        <Link className="crm-row-link" href={cekmece()} scroll={false} aria-label={`${m.name} müşterisini aç`}>
          <span className="crm-table-title" title={m.name}>{m.name}</span>
        </Link>
        {arsivde ? <DurumEtiketi ton="neutral">Arşivde</DurumEtiketi> : null}
      </td>
    ),
    tip: <MetinHucresi etiket="Tip">{kurumsal ? "Kurumsal" : "Bireysel"}</MetinHucresi>,
    iletisim: (
      <td data-label="İletişim" data-bos={m.phone || m.email ? undefined : ""}>
        {m.phone || m.email ? <><span className="crm-table-title">{m.phone ?? m.email}</span>{m.phone && m.email ? <span className="crm-table-sub">{m.email}</span> : null}</> : "—"}
      </td>
    ),
    bakiye: (
      <TutarHucresi etiket="Açık bakiye" guclu={m.acikBakiye > 0} alt={m.geciken > 0 ? <DurumEtiketi ton="danger">{tl(m.geciken)} gecikmiş</DurumEtiketi> : null}>
        {tl(m.acikBakiye)}{doviz.map((d) => <span key={d} className="fn-birimli"><br />{d}</span>)}
      </TutarHucresi>
    ),
    geciken: <TutarHucresi etiket="Gecikmiş">{m.geciken > 0 ? tl(m.geciken) : "—"}</TutarHucresi>,
    sonHareket: <MetinHucresi etiket="Son hareket">{m.sonHareket ? gunYaz(m.sonHareket) : null}</MetinHucresi>,
    eposta: <MetinHucresi etiket="E-posta">{m.email}</MetinHucresi>,
    vergi: <MetinHucresi etiket="Vergi no">{m.tax_number}</MetinHucresi>,
    kayit: <AnHucresi etiket="Kayıt tarihi" an={m.created_at} />,
  };
  return (
    <FinansSatiri
      id={m.id}
      gorunen={b.gorunen}
      hucreler={hucreler}
      secili={secili}
      menu={{
        kayit: { tur: "finans", id: m.id, no: m.name, musteri: m.name, konu: kurumsal ? "Kurumsal müşteri" : "Bireysel müşteri", detay: cekmece(), talepId: "" },
        eylemler: [
          ...musteriEylemleri({
            partyId: m.id, cekmece, cariYonetir: b.cariYonetir, acikBakiye: m.acikBakiye, arsivde,
            tahsilatAdresi: `${tahsilatAdresi({ musteri: m.id })}&yeni=tahsilat&secilen=${m.id}`,
          }),
          ...duzeltmeEylemleri({ duzeltir: b.duzeltir, adres: duzeltmeAdresi(MUSTERILER, b.mevcut, "musteri", m.id) }).filter((e) => e.anahtar !== "sil" || b.musteriSiler),
        ],
      }}
      sunucuIslemleri={b.cariYonetir ? { arsivle: musteriArsiv, geri: musteriArsiv } : undefined}
      mobil={{
        href: cekmece(),
        baslik: m.name,
        durum: arsivde ? { etiket: "Arşivde", ton: "neutral" } : m.geciken > 0 ? { etiket: "Gecikmiş", ton: "danger" } : null,
        alt: [kurumsal ? "Kurumsal" : "Bireysel", m.phone ?? m.email],
        isaretler: [
          { metin: `Bakiye ${tl(m.acikBakiye)}`, ton: m.acikBakiye > 0 ? "guclu" : "sessiz" },
          ...doviz.map((d) => ({ metin: d, ton: "guclu" as const })),
          m.geciken > 0 ? { metin: `${tl(m.geciken)} gecikmiş`, ton: "tehlike" } : null,
          m.sonHareket ? { metin: `Son hareket ${gunYaz(m.sonHareket)}`, ton: "sessiz" } : null,
        ],
      }}
    />
  );
}
