import type { ReactNode } from "react";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleAccess } from "@/lib/role-permissions";
import { CEKMECE_ISARETI, KAYIT_DEGISKENI, hedefMetni, kayitCoz, type KayitHedefi } from "@/lib/arayuz/kayit-acilisi";
import { KayitBaglami, KayitCekmecesi } from "../components/kayit-cekmecesi";
import RequestDetailPage from "../crm/requests/[id]/page";
import ProposalDetailPage from "../crm/proposals/[id]/page";
import ContractDetailPage from "../crm/contracts/[id]/page";
import OperationDetailPage from "../operations/[id]/page";
import { MusteriDetayi } from "../musteri/musteri-detayi";
import { MusteriCekmecesi } from "../finance/fn/musteri-cekmecesi";
import { AlacakCekmecesi } from "../finance/fn/alacak-cekmecesi";
import { FaturaCekmecesi } from "../finance/fn/fatura-cekmecesi";
import { MALIYET_OLAYI, MaliyetCekmecesi } from "../finance/fn/maliyet-cekmecesi";
import { maliyetListesiBaglami } from "../finance/fn/liste/maliyet-listesi";
import { maliyetAnahtari } from "@/lib/finans/maliyet-verisi";
import { musteriListesiBaglami } from "../finance/fn/liste/musteri-listesi";
import { tahsilatListesiBaglami } from "../finance/fn/liste/tahsilat-listesi";
import { faturaListesiBaglami } from "../finance/fn/liste/fatura-listesi";
import "../crm/crm.css";
import "../crm/kayit-detay/kayit-detay.css";

/*
  KAYIT YUVASI (09.12.2026, panel içi kayıt açılışı; lib/arayuz/kayit-acilisi.ts).
  Panelin her adresinde eşleşir (yuvanın page.tsx = /panel, [...yol] = alt yollar)
  ve yalnızca `?kayit_ac=<kaydın kendi adresi>` varken bir şey çizer.

  İçerik detayın MEVCUT bileşeni: CRM ve Operasyon için detay sayfasının
  kendisi (kendi okuması, yetki denetimi, işlemleri), Finans için
  Müşteriler/Tahsilatlar/Faturalar sayfasının çekmecesi. Okuma o
  sayfaların kendi bağlam işlevinden (musteriListesiBaglami…): tutar ve
  yetki kuralları ikinci kez yazılmıyor.

  Yetki: kaydın sayfasındaki kapılar burada da. Rota segmentinin düzeni
  (crm/layout.tsx, operations/layout.tsx, FinanceAccessGate) yuvada
  çalışmadığı için aynı denetim (assertModuleAccess + finance.gor) önce
  burada yapılır; geçemeyen kullanıcı çekmecede açıklamayı görür, kayıt
  okunmaz. Detay sayfalarının kendi denetimleri (RLS, modulGerek, izin)
  ayrıca geçerli.
*/
type Sorgu = Record<string, string | string[] | undefined>;

/*
  Detay bileşeni burada ÇAĞRILARAK (await) çizilir, öğe olarak verilmez:
  kaydın sayfası bozuk/silinmiş kimlikte notFound() atıyor ve yuvada bu
  hata en yakın sınır olan PANELİN 404'üne çıkıyordu. Eskiden
  `?kayit_ac=<olmayan sözleşme>` alttaki listeyi de götürüp bütün ekranı
  "Bu sayfa bulunamadı"ya çeviriyordu (09.12.2026 kabulünde ölçüldü).
  Erişim/bulunamadı hataları (notFound, forbidden, unauthorized: digest
  NEXT_HTTP_ERROR_FALLBACK) çekmecede açıklamaya döner; başka her hata
  olduğu gibi fırlar.
*/
async function guvenliCiz(ciz: () => Promise<ReactNode>): Promise<ReactNode> {
  try {
    return await ciz();
  } catch (hata) {
    const digest = (hata as { digest?: unknown } | null)?.digest;
    if (typeof digest === "string" && digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;")) {
      return <div className="panel-card panel-empty">Kayıt bulunamadı ya da görüntüleme yetkiniz yok.</div>;
    }
    throw hata;
  }
}

const BASLIK: Record<KayitHedefi["tur"], { baslik: string; yol: string }> = {
  talep: { baslik: "Talep", yol: "/panel/crm" },
  teklif: { baslik: "Teklif", yol: "/panel/crm" },
  sozlesme: { baslik: "Sözleşme", yol: "/panel/crm" },
  is: { baslik: "İş", yol: "/panel/operations" },
  "crm-musteri": { baslik: "Müşteri", yol: "/panel/crm" },
  musteri: { baslik: "Müşteri", yol: "/panel/finance" },
  alacak: { baslik: "Alacak", yol: "/panel/finance" },
  fatura: { baslik: "Fatura", yol: "/panel/finance" },
  maliyet: { baslik: "Maliyet", yol: "/panel/finance" },
};

export async function KayitYuvasi({ searchParams }: { searchParams: Promise<Sorgu> }) {
  const q = await searchParams;
  const ham = typeof q[KAYIT_DEGISKENI] === "string" ? (q[KAYIT_DEGISKENI] as string) : "";
  const k = ham ? kayitCoz(ham) : null;
  if (!k) return null;
  const anahtar = `${k.tur}:${k.id}`;
  const { baslik, yol } = BASLIK[k.tur];
  const tamSayfa = hedefMetni(k);

  const ctx = await getPanelContext();
  let engel: string | null = null;
  try { assertModuleAccess(ctx.membership.role, yol, ctx.hiddenModuleKeys); } catch { engel = "Bu modüle erişim yetkiniz yok."; }
  if (!engel && yol === "/panel/finance") {
    if (!ctx.modules.some((m) => m.code === "finance")) engel = "Finans modülü bu kurumda kapalı.";
    else if (!ctx.isPlatformOwner && !ctx.izin("finance.gor")) engel = "Finans ve cari hesap bilgilerini görme yetkiniz yok.";
  }
  if (engel) return <KayitCekmecesi key={anahtar} baslik={baslik}><div className="panel-card panel-empty">{engel}</div></KayitCekmecesi>;

  const params = Promise.resolve({ id: k.id });
  const sorgu = Promise.resolve(k.sorgu);
  switch (k.tur) {
    case "talep": return <KayitCekmecesi key={anahtar} baslik={baslik} tamSayfa={tamSayfa}>{await guvenliCiz(() => RequestDetailPage({ params, searchParams: sorgu }))}</KayitCekmecesi>;
    case "teklif": return <KayitCekmecesi key={anahtar} baslik={baslik} tamSayfa={tamSayfa}>{await guvenliCiz(() => ProposalDetailPage({ params, searchParams: sorgu }))}</KayitCekmecesi>;
    /* Sözleşme çekmece görünümünü çizer (başlık, bilgi şeridi, alt bölümler; contracts/[id]/page.tsx): işaret adreste değil, yalnızca burada. */
    case "sozlesme": return <KayitCekmecesi key={anahtar} baslik={baslik} tamSayfa={tamSayfa} baslikDetayda>{await guvenliCiz(() => ContractDetailPage({ params, searchParams: Promise.resolve({ ...k.sorgu, [CEKMECE_ISARETI]: "1" }) }))}</KayitCekmecesi>;
    case "is": return <KayitCekmecesi key={anahtar} baslik={baslik} tamSayfa={tamSayfa}>{await guvenliCiz(() => OperationDetailPage({ params, searchParams: sorgu }))}</KayitCekmecesi>;
    case "crm-musteri": return <KayitCekmecesi key={anahtar} baslik={baslik} tamSayfa={tamSayfa}>{await guvenliCiz(() => MusteriDetayi({ talepId: k.id, pencere: k.sorgu.pencere, kayit: k.sorgu.kayit, adres: k.yol }))}</KayitCekmecesi>;
    case "musteri": {
      const b = await musteriListesiBaglami({});
      if (!b.v) return <KayitCekmecesi key={anahtar} baslik={baslik}><div className="panel-card panel-empty">Müşteri bilgileri yüklenemedi.</div></KayitCekmecesi>;
      return <KayitBaglami key={anahtar}><MusteriCekmecesi v={b.v} ozet={b.ozetler.find((m) => m.id === k.id) ?? null} q={{ ...k.sorgu, musteri: k.id }} mevcut={{}} cariYonetir={b.cariYonetir} ctx={b.ctx} /></KayitBaglami>;
    }
    case "alacak": {
      const b = await tahsilatListesiBaglami({});
      if (!b.v) return <KayitCekmecesi key={anahtar} baslik={baslik}><div className="panel-card panel-empty">Alacak bilgileri yüklenemedi.</div></KayitCekmecesi>;
      return <KayitBaglami key={anahtar}><AlacakCekmecesi v={b.v} alacaklar={b.alacaklar} q={{ ...k.sorgu, alacak: k.id }} mevcut={{}} cariYonetir={b.cariYonetir} /></KayitBaglami>;
    }
    case "fatura": {
      const b = await faturaListesiBaglami({});
      const secili = b.v?.faturalar.find((f) => f.id === k.id) ?? null;
      return <KayitBaglami key={anahtar}><FaturaCekmecesi secili={secili} ad={b.ad} kaynak={b.kaynak} v={b.v} giderBaglar={b.giderBaglar} /></KayitBaglami>;
    }
    /* Maliyet (09.12.2026): alış faturasının bağlı kaynağı ya da başka bir finans sayfasından; yetki maliyet ekranlarıyla aynı (finance.maliyet.yonet). */
    case "maliyet": {
      const b = await maliyetListesiBaglami({});
      if (!b.yetkili) return <KayitCekmecesi key={anahtar} baslik={baslik}><div className="panel-card panel-empty">Bu kayıt için maliyet yetkisi gerekli.</div></KayitCekmecesi>;
      if (!b.v) return <KayitCekmecesi key={anahtar} baslik={baslik}><div className="panel-card panel-empty">Maliyet bilgileri yüklenemedi.</div></KayitCekmecesi>;
      const kaynak = maliyetAnahtari(k.sorgu.maliyet ?? k.id);
      return <KayitBaglami key={anahtar}><MaliyetCekmecesi satir={b.v.satirlar.find((s) => s.kaynak === kaynak) ?? null} olay={MALIYET_OLAYI} bugun={b.v.bugun} cariYonetir={b.cariYonetir} q={{ ...k.sorgu, maliyet: kaynak }} taban={k.yol} mevcut={{}} /></KayitBaglami>;
    }
  }
}
