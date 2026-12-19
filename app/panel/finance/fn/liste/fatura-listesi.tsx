import { TembelBaglanti as Link } from "@/app/panel/components/tembel-baglanti";
import { tabloTercihiOku } from "../../../crm/tablo/tablo-tercih-sunucu";
import { gorunurSutunlar, kullaniciKatalogu, siralamaCoz } from "@/lib/tablo-tercihleri";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { finansBaglami, type FinansBaglami } from "@/lib/finans/veri";
import { aramayaUyar, birimToplamlari, finansGrubu, finansSirala, type SiraAnahtarlari } from "@/lib/finans/liste-motoru";
import { faturaEylemleri } from "@/lib/finans/satir-eylemleri";
import { duzeltmeEylemleri } from "@/lib/finans/duzeltme";
import { adresKur, duzeltmeAdresi, gunYaz, oku, tl } from "../ortak";
import { FATURALAR, MALIYETLER, musteriAdresi, tahsilatAdresi } from "../adresler";
import { FinansSatiri, MetinHucresi, TutarHucresi, listeParametreleri, type FinansGrubu, type FinansToplami } from "./finans-tablosu";

/*
  FİNANS → FATURALAR LİSTESİNİN SUNUCU PARÇASI (09.12.2026, ortak tablo,
  "finans_faturalar"). Okuma eskiden sayfadaydı (faturalar/page.tsx);
  sonraki grup işlemi de aynı okumayı ve süzgeci kullanmalı, buraya
  taşındı. Faturalar BELGE kaydıdır, bakiyeyi değiştirmez; toplam
  süzgece uyan bütün faturalardan, para birimi başına (KDV dahil).
*/
export type Fatura = {
  id: string; yon: "satis" | "alis"; fatura_no: string; party_id: string | null; contract_id: string | null; maliyet_kalemi_id: string | null; gider_id: string | null;
  gider_faturadan: boolean; belge_tarihi: string; vade_tarihi: string | null; ara_toplam: number; kdv_orani: number; kdv_tutari: number; toplam: number; para_birimi: string; pdf_yolu: string | null; aciklama: string | null;
};

export async function faturaVerisi(ctx: FinansBaglami) {
  const org = ctx.membership.organization_id;
  const [faturalar, taraflar, sozlesmeler, kalemler, giderler] = await Promise.all([
    tumSatirlar<Fatura>("faturalar", (a, b) => ctx.supabase.from("finans_faturalari")
      .select("id,yon,fatura_no,party_id,contract_id,maliyet_kalemi_id,gider_id,gider_faturadan,belge_tarihi,vade_tarihi,ara_toplam,kdv_orani,kdv_tutari,toplam,para_birimi,pdf_yolu,aciklama")
      .eq("organization_id", org).order("belge_tarihi", { ascending: false }).order("id").range(a, b)),
    tumSatirlar<{ id: string; name: string; party_type: string }>("taraflar", (a, b) => ctx.supabase.from("account_parties").select("id,name,party_type").eq("organization_id", org).order("name").order("id").range(a, b)),
    tumSatirlar<{ id: string; contract_no: string; title: string; party_id: string | null; status: string }>("sözleşmeler", (a, b) => ctx.supabase.from("crm_contracts").select("id,contract_no,title,party_id,status").eq("organization_id", org).order("id").range(a, b)),
    tumSatirlar<{ id: string; description: string; contract_id: string }>("maliyet kalemleri", (a, b) => ctx.supabase.from("contract_cost_items").select("id,description,contract_id").eq("organization_id", org).order("id").range(a, b)),
    tumSatirlar<{ id: string; title: string; category: string | null; amount: number; currency: string; status: string; tedarikci_id: string | null; due_date: string | null }>("giderler", (a, b) => ctx.supabase.from("finance_transactions").select("id,title,category,amount,currency,status,tedarikci_id,due_date").eq("organization_id", org).eq("transaction_type", "expense").order("id").range(a, b)),
  ]);
  return { faturalar, taraflar, sozlesmeler, kalemler, giderler: giderler.filter((g) => g.category !== "Hizmet maliyeti") };
}
export type FaturaVerisi = Awaited<ReturnType<typeof faturaVerisi>>;

/** Faturanın bağlı kaynağı: satışta alacak detayı, alışta maliyet detayı. */
export function faturaKaynagi(v: FaturaVerisi) {
  const soz = new Map(v.sozlesmeler.map((s) => [s.id, s]));
  const kalem = new Map(v.kalemler.map((k) => [k.id, k]));
  const gider = new Map(v.giderler.map((g) => [g.id, g]));
  return (f: Fatura): { ad: string; href: string } | null => {
    if (f.contract_id) { const s = soz.get(f.contract_id); return s ? { ad: s.contract_no, href: tahsilatAdresi({ sekme: "acik", alacak: s.id }) } : null; }
    if (f.maliyet_kalemi_id) { const k = kalem.get(f.maliyet_kalemi_id); return k ? { ad: k.description, href: `${MALIYETLER}?maliyet=kalem:${k.id}` } : null; }
    if (f.gider_id) { const g = gider.get(f.gider_id); return g ? { ad: g.title, href: `${MALIYETLER}?maliyet=gider:${g.id}` } : null; }
    return null;
  };
}

const DEGISKENLER = ["yon", "ara", "sirala", "sira_yon"] as const;
export const FATURA_LISTE_DEGISKENLERI = DEGISKENLER;
export type FaturaListeParametreleri = Partial<Record<(typeof DEGISKENLER)[number], string>>;
export const faturaParametreleri = (ham: Record<string, string | string[] | undefined>) => listeParametreleri(ham, DEGISKENLER);

export async function faturaListesiBaglami(p: FaturaListeParametreleri) {
  const ctx = await finansBaglami();
  const kayitYonetir = ctx.isPlatformOwner || ctx.izin("finance.kayit.yonet");
  /* Fatura eklemek (finance.kayit.yonet) düzeltme/silme yetkisi vermez (18.12.2026). */
  const duzeltir = ctx.izin("finance.kayit.duzelt");
  /* Eski alış faturasını gidere bağlamak: fatura düzeltme + gider yazma (sunucu: faturayiGidereBagla). */
  const giderBaglar = duzeltir && ctx.izin("finance.maliyet.yonet");
  const yon = p.yon === "alis" ? "alis" : "satis";
  const ara = p.ara ?? "";
  const katalog = kullaniciKatalogu("finans_faturalar", null, ctx.izin);
  /* "yon" bu sayfada fatura türü (satış/alış); sıralama yönü bu yüzden "sira_yon" değişkeninde. */
  const siralama = siralamaCoz(katalog, p.sirala, p.sira_yon);
  const [veri, tercih] = await Promise.all([
    oku("fatura verisi", () => faturaVerisi(ctx)),
    tabloTercihiOku({ supabase: ctx.supabase, membership: ctx.membership, userId: ctx.userId }, "finans_faturalar", katalog),
  ]);
  const v = veri.hata ? null : veri.veri;
  const ad = new Map((v?.taraflar ?? []).map((t) => [t.id, t.name]));
  const soz = new Map((v?.sozlesmeler ?? []).map((s) => [s.id, s]));
  const kaynak = v ? faturaKaynagi(v) : () => null;
  const cari = (f: Fatura) => (f.party_id ? ad.get(f.party_id) ?? null : null);
  const uyar = (f: Fatura) => aramayaUyar(ara, [f.fatura_no, cari(f), f.aciklama, f.contract_id ? soz.get(f.contract_id)?.contract_no : null]);
  const yonFat = (y: string) => (v?.faturalar ?? []).filter((f) => f.yon === y && uyar(f));
  const SIRA: SiraAnahtarlari<Fatura> = {
    no: (f) => f.fatura_no, cari: (f) => cari(f), belge: (f) => f.belge_tarihi, vade: (f) => f.vade_tarihi, kaynak: (f) => kaynak(f)?.ad,
    tutar: (f) => Number(f.toplam), ara: (f) => Number(f.ara_toplam), kdv: (f) => Number(f.kdv_tutari), aciklama: (f) => f.aciklama,
  };
  const liste = finansSirala(yonFat(yon), siralama, SIRA, (a, b) => b.belge_tarihi.localeCompare(a.belge_tarihi));
  const toplam: FinansToplami = {
    etiket: `Toplam · ${liste.length} fatura (KDV dahil)`,
    sutunlar: {
      tutar: birimToplamlari(liste, (f) => f.para_birimi, (f) => Number(f.toplam)),
      ara: birimToplamlari(liste, (f) => f.para_birimi, (f) => Number(f.ara_toplam)),
      kdv: birimToplamlari(liste, (f) => f.para_birimi, (f) => Number(f.kdv_tutari)),
    },
  };
  const mevcut: Record<string, string | undefined> = { yon: yon === "alis" ? "alis" : undefined, ara: ara || undefined, sirala: siralama?.anahtar, sira_yon: siralama ? (siralama.artan ? "artan" : "azalan") : undefined };
  return {
    ctx, v, kayitYonetir, duzeltir, giderBaglar, yon, ara, katalog, siralama, tercih, gorunen: gorunurSutunlar(katalog, tercih),
    sayilar: { satis: yonFat("satis").length, alis: yonFat("alis").length }, liste, toplam, mevcut, ad, kaynak, cari,
  };
}
export type FaturaListesiBaglami = Awaited<ReturnType<typeof faturaListesiBaglami>>;

export function faturaSatirlari(b: FaturaListesiBaglami, baslangic: number, secili?: string | null): FinansGrubu {
  const grup = finansGrubu(b.liste, baslangic);
  return { satirlar: grup.satirlar.map((f) => [f.id, <FaturaSatiri key={f.id} f={f} b={b} secili={secili === f.id} />]), devam: grup.devam };
}

function FaturaSatiri({ f, b, secili }: { f: Fatura; b: FaturaListesiBaglami; secili: boolean }) {
  const cekmece = adresKur(FATURALAR, b.mevcut, { fatura: f.id });
  const k = b.kaynak(f);
  const pdf = `/panel/finance/faturalar/${f.id}/pdf`;
  const cari = b.cari(f);
  const hucreler = {
    no: (
      <td data-label="Fatura no">
        <Link className="crm-row-link" href={cekmece} scroll={false} aria-label={`${f.fatura_no} faturasını aç`}><span className="crm-table-title">{f.fatura_no}</span></Link>
      </td>
    ),
    cari: <MetinHucresi etiket={b.yon === "satis" ? "Müşteri" : "Tedarikçi"}>{cari}</MetinHucresi>,
    belge: <MetinHucresi etiket="Belge tarihi">{gunYaz(f.belge_tarihi)}</MetinHucresi>,
    vade: <MetinHucresi etiket="Vade">{f.vade_tarihi ? gunYaz(f.vade_tarihi) : null}</MetinHucresi>,
    /* Hücre içi bağlantı: satır tıklaması bağlantıya karışmıyor (satir-tiklama.tsx, KENDI_ISI). */
    kaynak: <td data-label="Bağlı kaynak">{k ? <Link className="fn-kaynak" href={k.href}>{k.ad}</Link> : <span className="crm-table-sub">Bağlı değil</span>}</td>,
    tutar: <TutarHucresi etiket="Tutar" guclu>{tl(Number(f.toplam), f.para_birimi)}</TutarHucresi>,
    pdf: <td data-label="PDF">{f.pdf_yolu ? <a className="fn-kaynak" href={pdf} target="_blank" rel="noopener">PDF</a> : <span className="crm-table-sub">—</span>}</td>,
    ara: <TutarHucresi etiket="Ara toplam">{tl(Number(f.ara_toplam), f.para_birimi)}</TutarHucresi>,
    kdv: <TutarHucresi etiket="KDV" alt={`%${Number(f.kdv_orani).toLocaleString("tr-TR")}`}>{tl(Number(f.kdv_tutari), f.para_birimi)}</TutarHucresi>,
    aciklama: <MetinHucresi etiket="Açıklama">{f.aciklama}</MetinHucresi>,
  };
  return (
    <FinansSatiri
      id={f.id}
      gorunen={b.gorunen}
      hucreler={hucreler}
      secili={secili}
      menu={{
        kayit: { tur: "finans", id: f.id, no: f.fatura_no, musteri: cari ?? "Fatura", konu: f.yon === "satis" ? "Satış faturası" : "Alış faturası", detay: cekmece, talepId: "" },
        eylemler: [
          ...faturaEylemleri({ cekmece, pdfVar: Boolean(f.pdf_yolu), pdfAdresi: pdf, kaynak: k, ekstreAdresi: f.yon === "satis" && f.party_id ? musteriAdresi(f.party_id, "ekstre") : null }),
          /* PDF'li faturada belge bilgileri kilitli; Düzenle yine görünür (vade, açıklama), çekmece neyin kilitli olduğunu yazar. */
          ...duzeltmeEylemleri({ duzeltir: b.duzeltir, adres: duzeltmeAdresi(FATURALAR, b.mevcut, "fatura", f.id) }),
        ],
      }}
      mobil={{
        href: cekmece,
        baslik: f.fatura_no,
        alt: [cari, k?.ad],
        isaretler: [{ metin: tl(Number(f.toplam), f.para_birimi), ton: "guclu" }, { metin: gunYaz(f.belge_tarihi), ton: "sessiz" }, f.pdf_yolu ? { metin: "PDF", ton: "bilgi" } : null],
      }}
    />
  );
}
