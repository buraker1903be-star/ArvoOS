import "server-only";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { todayInIstanbul } from "@/lib/istanbul-date";
import type { FinansBaglami } from "./veri";

/*
  İŞ MALİYETLERİ VE TEDARİKÇİ ÖDEMELERİ (08.12.2026, Finans yenilemesi).

  İki kaynak, tek satır biçimi:
    - işe bağlı maliyet: contract_cost_items (sözleşme → iş)
    - genel gider: finance_transactions (expense). İşe YÜKLENMEZ; iş
      kârlılığında görünmez.
  "Hizmet maliyeti" kategorili gider satırları sözleşmenin eski tek
  satırlık maliyet ÖZETİ (syncContractCostSummary); kalemlerle aynı parayı
  ikinci kez saydığı için burada da genel giderde de sayılmaz.

  Ödenen = tedarikci_odemeleri toplamı. Eski ekrandan "ödendi" işaretlenmiş
  ama ödeme satırı olmayan kayıt (geçiş öncesi ya da başka yoldan) tam
  ödenmiş sayılır: işaret kaybolmasın, ödeme de iki kez sayılmasın (max).
  Ödemeler ekranı ve maliyet detayı bu okumayı paylaşır.

  VADE: iş maliyeti kaleminin vade sütunu yok; cost_date gerçekleşme
  günüdür. İlk sürümde vade sayıldı ve sözleşmeden dört gün sonra
  girilen her ödenmemiş kalem "Vadesi geçti" görünüyordu. Kalem artık
  planlanan/kısmi; vadesi geçen yalnızca due_date'i olan genel gider.
*/
export const OZET_KATEGORISI = "Hizmet maliyeti";

/** Tedarikçi kaydı: kurumun carisi, türü supplier ya da both (müşteri de olan tedarikçi). */
export const tedarikciMi = (t: { party_type: string }) => t.party_type === "supplier" || t.party_type === "both";

type Kalem = { id: string; contract_id: string; category: string; description: string; supplier: string | null; tedarikci_id: string | null; amount: number; cost_date: string; status: string; musteriye_yansitilan: number | null; yansitma_hareketi_id: string | null; created_at: string };
type Gider = { id: string; title: string; counterparty: string | null; category: string | null; amount: number; currency: string; due_date: string | null; paid_at: string | null; status: string; tedarikci_id: string | null; created_at: string };
type Odeme = { id: string; maliyet_kalemi_id: string | null; gider_id: string | null; tutar: number; odeme_tarihi: string; odeme_yontemi: string; aciklama: string | null; created_at: string };
type SozlesmeOzet = { id: string; contract_no: string; title: string; party_id: string | null; workflow_id: string | null; amount: number; currency: string; status: string };
export type Taraf = { id: string; name: string; party_type: string; is_active: boolean; arsivlendi_at: string | null; tax_number: string | null; tax_office: string | null; email: string | null; phone: string | null; address: string | null; created_at: string };

export type MaliyetDurumu = "odendi" | "kismi" | "planlanan" | "vadesi_gecen";
export const MALIYET_DURUM_ADI: Record<MaliyetDurumu, string> = { odendi: "Ödendi", kismi: "Kısmi ödendi", planlanan: "Planlandı", vadesi_gecen: "Vadesi geçti" };

export type MaliyetSatiri = {
  kaynak: string; // "kalem:<id>" | "gider:<id>"
  id: string;
  kapsam: "is" | "genel";
  aciklama: string;
  kategori: string;
  tedarikci: string | null;
  tedarikciId: string | null;
  sozlesme: SozlesmeOzet | null;
  musteriAdi: string | null;
  vade: string | null;
  toplam: number;
  odenen: number;
  kalan: number;
  yansitilan: number;
  yansitmaHareketiId: string | null;
  durum: MaliyetDurumu;
  odemeler: Odeme[];
  paraBirimi: string;
  /** TCMB karşılığının günü (17.12.2026): listedeki Tarih; o da yoksa kaydın açıldığı gün (Türkiye). */
  kurGunu: string;
  /**
   * Kaydın günü (19.12.2026, tedarikçi ekstresinin borç tarihi): iş
   * maliyetinde maliyet tarihi, genel giderde kaydın açıldığı gün
   * (Türkiye). Vade DEĞİL: vade yalnızca gecikme kararında (durum).
   */
  kayitGunu: string;
};
export type OdemeSatiri = Odeme & { maliyet: MaliyetSatiri | null };

/* Rapor da okur (Finans → Raporlar, Excel): finansBaglami'nın tamamını değil, istemciyi ve kurumu ister. */
export async function maliyetVerisi(ctx: Pick<FinansBaglami, "supabase"> & { membership: { organization_id: string } }) {
  const { supabase, membership } = ctx;
  const org = membership.organization_id;
  const [kalemler, giderler, odemeler, sozlesmeler, taraflar] = await Promise.all([
    tumSatirlar<Kalem>("maliyet kalemleri", (a, b) => supabase.from("contract_cost_items")
      .select("id,contract_id,category,description,supplier,tedarikci_id,amount,cost_date,status,musteriye_yansitilan,yansitma_hareketi_id,created_at")
      .eq("organization_id", org).order("cost_date", { ascending: false }).order("id").range(a, b)),
    /* finance_transactions iptali TEK L ile 'canceled' (kısıt: planned | paid | canceled).
       Eskiden burada 'cancelled' yazıyordu: süzgeç hiçbir satırı elemiyor, iptal
       edilen genel gider Maliyetler ve Ödemeler listesinde kalıyordu (check:schema yakaladı). */
    tumSatirlar<Gider>("genel giderler", (a, b) => supabase.from("finance_transactions")
      .select("id,title,counterparty,category,amount,currency,due_date,paid_at,status,tedarikci_id,created_at")
      .eq("organization_id", org).eq("transaction_type", "expense").neq("status", "canceled").order("due_date", { ascending: false }).order("id").range(a, b)),
    tumSatirlar<Odeme>("tedarikçi ödemeleri", (a, b) => supabase.from("tedarikci_odemeleri")
      .select("id,maliyet_kalemi_id,gider_id,tutar,odeme_tarihi,odeme_yontemi,aciklama,created_at")
      .eq("organization_id", org).order("odeme_tarihi", { ascending: false }).order("id").range(a, b)),
    tumSatirlar<SozlesmeOzet>("sözleşmeler", (a, b) => supabase.from("crm_contracts")
      .select("id,contract_no,title,party_id,workflow_id,amount,currency,status").eq("organization_id", org).order("id").range(a, b)),
    tumSatirlar<Taraf>("taraflar", (a, b) => supabase.from("account_parties").select("id,name,party_type,is_active,arsivlendi_at,tax_number,tax_office,email,phone,address,created_at").eq("organization_id", org).order("id").range(a, b)),
  ]);
  const bugun = todayInIstanbul();
  const sozlesme = new Map(sozlesmeler.map((s) => [s.id, s]));
  const ad = new Map(taraflar.map((t) => [t.id, t.name]));
  const odemeKalem = new Map<string, Odeme[]>();
  const odemeGider = new Map<string, Odeme[]>();
  for (const o of odemeler) {
    const [m, k] = o.maliyet_kalemi_id ? [odemeKalem, o.maliyet_kalemi_id] : [odemeGider, o.gider_id!];
    const l = m.get(k) ?? []; l.push(o); m.set(k, l);
  }
  const durum = (kalan: number, odenen: number, vade: string | null): MaliyetDurumu =>
    kalan <= 0 ? "odendi" : vade && vade < bugun ? "vadesi_gecen" : odenen > 0 ? "kismi" : "planlanan";
  const satirlar: MaliyetSatiri[] = [];
  for (const k of kalemler) {
    const od = odemeKalem.get(k.id) ?? [];
    const toplam = Number(k.amount);
    const odenen = Math.min(toplam, Math.max(od.reduce((t, o) => t + Number(o.tutar), 0), k.status === "paid" ? toplam : 0));
    const s = sozlesme.get(k.contract_id) ?? null;
    satirlar.push({
      kaynak: `kalem:${k.id}`, id: k.id, kapsam: "is", aciklama: k.description, kategori: k.category, tedarikci: (k.tedarikci_id && ad.get(k.tedarikci_id)) || k.supplier, tedarikciId: k.tedarikci_id,
      sozlesme: s, musteriAdi: s?.party_id ? ad.get(s.party_id) ?? null : null, vade: k.cost_date, toplam, odenen, kalan: toplam - odenen,
      yansitilan: Number(k.musteriye_yansitilan ?? 0), yansitmaHareketiId: k.yansitma_hareketi_id, durum: durum(toplam - odenen, odenen, null), odemeler: od, paraBirimi: "TRY",
      kurGunu: k.cost_date || todayInIstanbul(new Date(k.created_at)),
      kayitGunu: k.cost_date || todayInIstanbul(new Date(k.created_at)),
    });
  }
  for (const g of giderler) {
    if (g.category === OZET_KATEGORISI) continue;
    const od = odemeGider.get(g.id) ?? [];
    const toplam = Number(g.amount);
    const odenen = Math.min(toplam, Math.max(od.reduce((t, o) => t + Number(o.tutar), 0), g.status === "paid" ? toplam : 0));
    const vade = g.due_date ?? (g.paid_at ? todayInIstanbul(new Date(g.paid_at)) : null);
    satirlar.push({
      kaynak: `gider:${g.id}`, id: g.id, kapsam: "genel", aciklama: g.title, kategori: g.category ?? "Genel gider", tedarikci: (g.tedarikci_id && ad.get(g.tedarikci_id)) || g.counterparty, tedarikciId: g.tedarikci_id,
      sozlesme: null, musteriAdi: null, vade, toplam, odenen, kalan: toplam - odenen, yansitilan: 0, yansitmaHareketiId: null,
      durum: durum(toplam - odenen, odenen, vade), odemeler: od, paraBirimi: g.currency || "TRY",
      kurGunu: vade ?? todayInIstanbul(new Date(g.created_at)),
      kayitGunu: todayInIstanbul(new Date(g.created_at)),
    });
  }
  satirlar.sort((a, b) => (b.vade ?? "").localeCompare(a.vade ?? "") || a.aciklama.localeCompare(b.aciklama, "tr"));
  const kaynakla = new Map(satirlar.map((s) => [s.kaynak, s]));
  const odemeSatirlari: OdemeSatiri[] = odemeler.map((o) => ({ ...o, maliyet: kaynakla.get(o.maliyet_kalemi_id ? `kalem:${o.maliyet_kalemi_id}` : `gider:${o.gider_id}`) ?? null }));
  /*
    Maliyet formunun tedarikçi listesi: kurumun AKTİF tedarikçi kayıtları
    (party_type supplier/both, pasif ya da arşivli değil). Eskiden formdaki
    "+ Yeni tedarikçi" kayıt açmıyor, adı yalnızca metin olarak maliyete
    yazıyordu: hiçbir kurumda tedarikçi kaydı oluşmadı ve bu liste hep boş
    kaldı (18.12.2026, canlıda AkademikMerkez: 45 carinin 45'i müşteri).
    Yeni tedarikçi artık kayıt olarak açılıyor (tedarikciEkle).
  */
  const tumTedarikciler = taraflar.filter(tedarikciMi).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  const tedarikciler = tumTedarikciler.filter((t) => t.is_active && !t.arsivlendi_at).map((t) => ({ id: t.id, name: t.name }));
  const isler = sozlesmeler.filter((s) => ["signed", "completed"].includes(s.status)).sort((a, b) => b.contract_no.localeCompare(a.contract_no, "tr"))
    .map((s) => ({ ...s, musteriAdi: s.party_id ? ad.get(s.party_id) ?? null : null }));
  return { satirlar, odemeler: odemeSatirlari, tedarikciler, tumTedarikciler, isler, bugun };
}
export type MaliyetVerisi = Awaited<ReturnType<typeof maliyetVerisi>>;

export const tryToplam = <T extends { paraBirimi?: string }>(l: T[], f: (x: T) => number) => l.filter((x) => (x.paraBirimi ?? "TRY") === "TRY").reduce((t, x) => t + f(x), 0);

/** Maliyet detayının adresteki anahtarı: "kalem:<id>", "gider:<id>" ya da eski bağlantılardaki çıplak kalem kimliği. */
export const maliyetAnahtari = (deger: string) => (deger.includes(":") ? deger : `kalem:${deger}`);
