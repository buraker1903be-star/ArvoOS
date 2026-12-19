import "server-only";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { maliyetVerisi, type MaliyetSatiri, type Taraf } from "./maliyet-verisi";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { faturaMaliyeti, metinEslesmeleri, tedarikciOzeti, tekBasinaFaturaMi, type AlisFaturasi, type MetinEslesmesi, type TedarikciMaliyeti, type TedarikciOzeti } from "./tedarikci-cari";
import type { FinansBaglami } from "./veri";

/*
  TEDARİKÇİLER (18.12.2026). Finans → Tedarikçiler listesi, tedarikçi
  çekmecesi (bilgiler, cari ekstre, bağlı kayıtlar) ve Giderler'deki
  tedarikçi adının açtığı aynı çekmece bu okumayı paylaşır.

  İkinci bir okuma YOK: maliyetler, genel giderler ve ödemeler
  Giderler/Ödemeler ekranlarının okumasından (maliyetVerisi) geliyor;
  yalnızca alış faturaları ayrıca okunuyor. Böylece Tedarikçi ekstresi,
  Giderler'in "Kalan"ı ve Ödemeler'in tutarları aynı satırlardan
  hesaplanıyor — ayrı bir sorgu, ayrı bir sayı demek olurdu.

  Kurum kapsamı her sorguda açıkça (organization_id) ve RLS'te
  (maliyet ve fatura tabloları kurum sahibi/yöneticiye açık). Bir
  tedarikçi kimliği yalnızca bu kurumun kayıtları arasında aranır;
  başka kurumun kimliği "bulunamadı" olur.
*/

export type TedarikciSatiri = Taraf & { ozet: TedarikciOzeti };

const tedarikciMaliyeti = (s: MaliyetSatiri): TedarikciMaliyeti => ({
  kaynak: s.kaynak, aciklama: s.aciklama, tarih: s.vade ?? s.kurGunu, toplam: s.toplam, odenen: s.odenen, kalan: s.kalan, durum: s.durum,
  paraBirimi: s.paraBirimi || "TRY", odemeler: s.odemeler.map((o) => ({ id: o.id, tutar: Number(o.tutar), odeme_tarihi: o.odeme_tarihi, odeme_yontemi: o.odeme_yontemi })),
});

export async function tedarikciVerisi(ctx: Pick<FinansBaglami, "supabase"> & { membership: { organization_id: string } }) {
  const org = ctx.membership.organization_id;
  const [v, faturalar] = await Promise.all([
    maliyetVerisi(ctx),
    tumSatirlar<AlisFaturasi & { party_id: string | null; aciklama: string | null; pdf_yolu: string | null }>("alış faturaları", (a, b) => ctx.supabase.from("finans_faturalari")
      .select("id,fatura_no,party_id,maliyet_kalemi_id,gider_id,belge_tarihi,vade_tarihi,toplam,para_birimi,aciklama,pdf_yolu")
      .eq("organization_id", org).eq("yon", "alis").order("belge_tarihi", { ascending: false }).order("id").range(a, b)),
  ]);
  const maliyetleri = new Map<string, MaliyetSatiri[]>();
  for (const s of v.satirlar) {
    if (!s.tedarikciId) continue;
    const l = maliyetleri.get(s.tedarikciId) ?? [];
    l.push(s);
    maliyetleri.set(s.tedarikciId, l);
  }
  /* Tek başına (maliyete bağlı olmayan) alış faturası, carisi olan tedarikçinin borcudur. */
  const tekBasina = new Map<string, AlisFaturasi[]>();
  for (const f of faturalar) {
    if (!f.party_id || !tekBasinaFaturaMi(f)) continue;
    const l = tekBasina.get(f.party_id) ?? [];
    l.push(f);
    tekBasina.set(f.party_id, l);
  }
  const bugun = todayInIstanbul();
  const tedarikciler: TedarikciSatiri[] = v.tumTedarikciler.map((t) => ({ ...t, ozet: tedarikciOzeti((maliyetleri.get(t.id) ?? []).map(tedarikciMaliyeti), tekBasina.get(t.id) ?? [], bugun) }));
  /* Metin olarak kalmış adlar: tedarikçiye bağlı OLMAYAN maliyet satırlarının adları
     (Giderler'deki "Tedarikçi" sütunu bu satırlarda metinden geliyor). */
  const metinKayitlari = v.satirlar.filter((s) => !s.tedarikciId && s.tedarikci).map((s) => ({ kaynak: s.kaynak, ad: s.tedarikci! }));
  return { ...v, faturalar, tedarikciSatirlari: tedarikciler, metinKayitlari };
}
export type TedarikciVerisi = Awaited<ReturnType<typeof tedarikciVerisi>>;

/** Tek tedarikçinin her şeyi: maliyetleri, faturaları, metin eşleşmeleri. Kimlik bu kurumun tedarikçileri arasında aranır. */
export function tedarikciDetayi(v: TedarikciVerisi, id: string) {
  const tedarikci = v.tedarikciSatirlari.find((t) => t.id === id) ?? null;
  if (!tedarikci) return null;
  const satirlar = v.satirlar.filter((s) => s.tedarikciId === id);
  const kaynaklar = new Set(satirlar.map((s) => s.kaynak));
  /* Fatura carisi bu tedarikçi OLAN ya da bu tedarikçinin maliyetine bağlı alış faturaları. */
  const faturalar = v.faturalar.filter((f) => f.party_id === id || (faturaMaliyeti(f) && kaynaklar.has(faturaMaliyeti(f)!)));
  const bagliFaturalar = faturalar.filter((f) => { const m = faturaMaliyeti(f); return m && kaynaklar.has(m); });
  /* Tek başına fatura borçtur; başka (bu tedarikçinin olmayan) maliyete bağlı fatura borç yazmaz, borcu o maliyette. */
  const tekBasinaFaturalar = faturalar.filter((f) => f.party_id === id && tekBasinaFaturaMi(f));
  const digerFaturalar = faturalar.filter((f) => !bagliFaturalar.includes(f) && !tekBasinaFaturalar.includes(f));
  const eslesmeler: MetinEslesmesi[] = metinEslesmeleri(v.metinKayitlari, v.tumTedarikciler).filter((e) => e.adaylar.some((a) => a.id === id));
  return { tedarikci, satirlar, maliyetler: satirlar.map(tedarikciMaliyeti), faturalar, bagliFaturalar, tekBasinaFaturalar, digerFaturalar, eslesmeler };
}
export type TedarikciDetayi = NonNullable<ReturnType<typeof tedarikciDetayi>>;
