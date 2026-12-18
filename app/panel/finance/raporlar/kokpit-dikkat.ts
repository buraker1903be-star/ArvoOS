import { alacaklariKur, finansBaglami, finansVerisi, gecikenAlacaklar } from "@/lib/finans/veri";
import { maliyetVerisi } from "@/lib/finans/maliyet-verisi";
import { alacakKaynagi } from "../fn/adresler";
import { gunYazisi } from "@/lib/rapor-donemi";
import { dovizYaz, ESAS_PARA_BIRIMI } from "@/lib/rapor-para-birimi";
import { money } from "@/lib/rapor-bicim";
import type { RaporGirdisi } from "./rapor-girdisi";

/*
  YÖNETİCİ KOKPİTİ · DİKKAT GEREKTİREN KAYITLAR (10.12.2026, RPR-00).

  Üç liste, üçü de BUGÜNÜN durumu (dönem süzgecinden bağımsız; geçen ayı
  incelerken de bugün geciken alacak geciken alacaktır):

   - Gecikmiş alacaklar: Tahsilatlar → Vadesi geçen sekmesinin kümesi
     (lib/finans/veri → gecikenAlacaklar). Aynı işlevden okunuyor ki
     "Tümünü gör" ile açılan liste aynı sayıyı göstersin (08.12.2026
     kuralı: kartın sayısı açtığı listeden).
   - Vadesi geçmiş giderler: Ödemeler → Vadesi geçen (maliyet verisinin
     "vadesi_gecen" durumu). Maliyet yetkisi (finance.maliyet.yonet)
     yoksa sütun hiç çizilmez; maliyet ekranlarıyla aynı kapı.
   - İmza bekleyen sözleşmeler: CRM sözleşme listesinin "sent" grubu
     (crm_sozlesme_liste.sozlesme_grubu; RLS çağıranın yetkisiyle).

  Bağlantılar kaydın kendi adresi; panelin kayıt yakalayıcısı onları
  rapor üzerinde ortak çekmecede açar (lib/arayuz/kayit-acilisi).

  OKUMA HATASI "kayıt yok" DEĞİL (AGENTS.md "Okunamayan sorgu"): düşen
  okuma "hata" döner ve ekranda "yüklenemedi" yazar.
*/

export type DikkatSatiri = { anahtar: string; ad: string; alt: string; tutar: string; tarih: string; adres: string };
export type DikkatListesi =
  | { durum: "tamam"; satirlar: DikkatSatiri[]; toplam: number }
  | { durum: "hata" }
  | { durum: "yetkisiz" };

const ILK = 5;
const tutarYaz = (kurus: number, birim: string) => (birim === ESAS_PARA_BIRIMI ? money(kurus) : dovizYaz(kurus, birim));
const gun = (g: string | null) => (g ? gunYazisi(g.slice(0, 10)) : "—");

export async function kokpitDikkat(supabase: RaporGirdisi["supabase"], organizationId: string) {
  const [sozlesmeler, finans] = await Promise.all([imzaBekleyenler(supabase, organizationId), finansListeleri()]);
  return { sozlesmeler, ...finans };
}

async function imzaBekleyenler(supabase: RaporGirdisi["supabase"], organizationId: string): Promise<DikkatListesi> {
  const [liste, sayi] = await Promise.all([
    supabase.from("crm_sozlesme_liste").select("id,contract_no,title,customer_name,amount,currency,sent_at,view_count")
      .eq("organization_id", organizationId).eq("sozlesme_grubu", "sent")
      .order("sent_at", { ascending: true, nullsFirst: false }).order("id").limit(ILK),
    supabase.from("crm_sozlesme_liste").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).eq("sozlesme_grubu", "sent"),
  ]);
  if (liste.error || sayi.error) return { durum: "hata" };
  type Satir = { id: string; contract_no: string | null; title: string | null; customer_name: string | null; amount: number | null; currency: string | null; sent_at: string | null; view_count: number | null };
  const satirlar = ((liste.data ?? []) as Satir[]).map((s) => ({
    anahtar: s.id,
    ad: s.customer_name || s.title || "Sözleşme",
    alt: [s.contract_no, (s.view_count ?? 0) > 0 ? "Müşteri görüntüledi" : "Henüz açılmadı"].filter(Boolean).join(" · "),
    tutar: tutarYaz(Number(s.amount ?? 0), s.currency || ESAS_PARA_BIRIMI),
    tarih: s.sent_at ? `Gönderim ${gun(s.sent_at)}` : "Gönderim tarihi yok",
    adres: `/panel/crm/contracts/${s.id}`,
  }));
  return { durum: "tamam", satirlar, toplam: sayi.count ?? satirlar.length };
}

async function finansListeleri(): Promise<{ alacaklar: DikkatListesi; giderler: DikkatListesi }> {
  let ctx: Awaited<ReturnType<typeof finansBaglami>>;
  /* Finans tutarlarını görme yetkisi (finance.gor) olmayan bir rapor
     kullanıcısında iki finans sütunu çizilmez; rapor yine açılır. */
  try { ctx = await finansBaglami(); } catch { return { alacaklar: { durum: "yetkisiz" }, giderler: { durum: "yetkisiz" } }; }
  const maliyetYetkili = ctx.isPlatformOwner || ctx.izin("finance.maliyet.yonet");
  const [alacaklar, giderler] = await Promise.all([
    finansVerisi(ctx).then((v): DikkatListesi => {
      const l = gecikenAlacaklar(alacaklariKur(v)).sort((a, b) => (a.vade ?? "").localeCompare(b.vade ?? "") || a.musteriAdi.localeCompare(b.musteriAdi, "tr") || a.id.localeCompare(b.id));
      return {
        durum: "tamam",
        toplam: l.length,
        satirlar: l.slice(0, ILK).map((a) => ({
          anahtar: a.id,
          ad: a.musteriAdi,
          /* Taksit açıklaması sözleşme numarasıyla başlıyorsa numara iki kez yazılmaz ("SZL-1049 · SZL-1049 · 1. taksit"). */
          alt: a.sozlesmeNo && !a.aciklama.includes(a.sozlesmeNo) ? `${a.sozlesmeNo} · ${a.aciklama}` : a.aciklama,
          tutar: tutarYaz(a.kalan, a.paraBirimi),
          tarih: `Vade ${gun(a.vade)}`,
          /* Kalem de adreste: alacak detayı taksiti belirginleştirir (Tahsilatlar satırıyla aynı). */
          adres: a.contractId ? `${alacakKaynagi(a)}&kalem=${encodeURIComponent(a.id)}` : alacakKaynagi(a),
        })),
      };
    }, (): DikkatListesi => ({ durum: "hata" })),
    maliyetYetkili
      ? maliyetVerisi(ctx).then((v): DikkatListesi => {
        const l = v.satirlar.filter((s) => s.durum === "vadesi_gecen" && s.kalan > 0).sort((a, b) => (a.vade ?? "").localeCompare(b.vade ?? "") || a.kaynak.localeCompare(b.kaynak));
        return {
          durum: "tamam",
          toplam: l.length,
          satirlar: l.slice(0, ILK).map((s) => ({
            anahtar: s.kaynak,
            ad: s.aciklama,
            alt: [s.tedarikci, s.kategori].filter(Boolean).join(" · ") || (s.kapsam === "genel" ? "Genel gider" : "İş maliyeti"),
            tutar: tutarYaz(s.kalan, s.paraBirimi),
            tarih: `Vade ${gun(s.vade)}`,
            adres: `/panel/finance/maliyetler?maliyet=${encodeURIComponent(s.kaynak)}`,
          })),
        };
      }, (): DikkatListesi => ({ durum: "hata" }))
      : Promise.resolve<DikkatListesi>({ durum: "yetkisiz" }),
  ]);
  return { alacaklar, giderler };
}
