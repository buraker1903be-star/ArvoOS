import type { SupabaseClient } from "@supabase/supabase-js";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { todayInIstanbul } from "@/lib/istanbul-date";
import type { KaynakTuru, MHedef, MIs, MOnayli, MPersonel, MSozlesme, MTahsilat, PrimEkip, PrimGirdisi, PrimKurali } from "@/lib/prim-motoru";
import { isAtamaOlaylari, type AtamaSatiri } from "@/lib/is-atama-olaylari";

/*
  PRİM KAYNAKLARI (10.12.2026): Prim Hesaplama'nın girdisi. Personel ve
  departman İK'dan, imza ve imza anındaki temsilci CRM'den, atama ve
  tamamlanma Operasyon'dan, tahsilat ve iade Finans'tan
  (prim_tahsilat_hareketleri — yalnız hr.prim.gor, yetkisizde HATA).

  Okumalar BİLEREK tüm zamanları kapsıyor ve sayfalı (tumSatirlar): önceki
  dönemlerin düzeltmesi geçmiş kaynaklara bakıyor, tahsilat dağıtımı da
  müşterinin bütün ödemelerini istiyor. PostgREST'in satır tavanı sessizce
  keserse prim eksik çıkar.

  Okunamayan her kaynak HATA: "tahsilat okunamadı"yı "tahsilat yok" saymak
  personele eksik prim demek (AGENTS.md "Engelin sorgusu hata yutmaz").
*/

type Satir = Record<string, unknown>;
const gunu = (damga: unknown) => (typeof damga === "string" && damga ? todayInIstanbul(new Date(damga)) : null);
const sayi = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

export type PrimDepartmani = { id: string; ad: string };
export type PrimKaynaklari = PrimGirdisi & { departmanlar: PrimDepartmani[]; kisiAdi: Map<string, string> };

export function kuralCoz(r: Satir): PrimKurali {
  return {
    id: String(r.id), ad: String(r.ad), ekip: r.ekip as PrimEkip, tur: r.tur as PrimKurali["tur"], olay: r.olay as PrimKurali["olay"],
    kapsamPersonel: (r.kapsam_personel as string[] | null) ?? [], kapsamDepartman: (r.kapsam_departman as string[] | null) ?? [],
    gecerliBas: String(r.gecerli_bas), gecerliBit: (r.gecerli_bit as string | null) ?? null, matrah: r.matrah as PrimKurali["matrah"],
    oran: sayi(r.oran), sabitTutar: sayi(r.sabit_tutar), paraBirimi: String(r.para_birimi ?? "TRY"),
    kademeler: ((r.kademeler as { esik: number; oran?: number | null; tutar?: number | null }[] | null) ?? []).map((k) => ({ esik: Number(k.esik), oran: sayi(k.oran), tutar: sayi(k.tutar) })),
    kademeYontemi: (r.kademe_yontemi as PrimKurali["kademeYontemi"]) ?? null, hedefEsigi: Number(r.hedef_esigi ?? 100),
    hedefIdleri: (r.hedef_idleri as string[] | null) ?? [], birlikte: (r.birlikte_kurallar as string[] | null) ?? [],
    oncelik: Number(r.oncelik ?? 100), aktif: r.aktif !== false, olusturuldu: String(r.olusturuldu ?? ""),
  };
}
export const KURAL_SUTUNLARI = "id,ad,ekip,tur,olay,kapsam_personel,kapsam_departman,gecerli_bas,gecerli_bit,matrah,oran,sabit_tutar,para_birimi,kademeler,kademe_yontemi,hedef_esigi,hedef_idleri,birlikte_kurallar,oncelik,aktif,aciklama,olusturuldu";

/** Teklifin vergi bilgisinden sözleşmenin KDV hariç tutarı; doğrulanamıyorsa null. */
export function netTutar(sozlesmeTutari: number, teklif: Satir | undefined): number | null {
  if (!teklif) return null;
  const durum = String(teklif.tax_status ?? "");
  const brut = Number(teklif.gross_amount ?? teklif.amount ?? 0);
  const net = durum === "exempt" ? brut : sayi(teklif.net_amount);
  if (net === null || !brut) return null;
  return brut === sozlesmeTutari ? net : Math.round((sozlesmeTutari * net) / brut);
}

export async function primKaynaklari(supabase: SupabaseClient, org: string): Promise<PrimKaynaklari> {
  const okunamadi = (ad: string) => (e: { message: string }) => { throw new Error(`${ad} okunamadı: ${e.message}`); };
  const [kurallar, personel, departmanlar, sozlesmeler, teklifler, firsatlar, isler, atamalar, tahsilatlar, hedefler, onaylilar] = await Promise.all([
    tumSatirlar<Satir>("prim kuralları", (b, s) => supabase.from("hr_prim_kurallari").select(KURAL_SUTUNLARI).eq("organization_id", org).order("olusturuldu").order("id").range(b, s)),
    tumSatirlar<Satir>("personel", (b, s) => supabase.from("hr_employees").select("id,full_name,department_id").eq("organization_id", org).order("full_name").order("id").range(b, s)),
    tumSatirlar<Satir>("departmanlar", (b, s) => supabase.from("hr_departments").select("id,name").eq("organization_id", org).order("name").order("id").range(b, s)),
    tumSatirlar<Satir>("sözleşmeler", (b, s) => supabase.from("crm_contracts").select("id,contract_no,party_id,opportunity_id,proposal_id,amount,currency,status,signed_at,imza_temsilcisi_id").eq("organization_id", org).order("id").range(b, s)),
    tumSatirlar<Satir>("teklifler", (b, s) => supabase.from("crm_proposals").select("id,amount,tax_status,net_amount,gross_amount").eq("organization_id", org).order("id").range(b, s)),
    tumSatirlar<Satir>("fırsatlar", (b, s) => supabase.from("crm_opportunities").select("id,customer_name").eq("organization_id", org).order("id").range(b, s)),
    tumSatirlar<Satir>("işler", (b, s) => supabase.from("operation_workflows").select("id,title,contract_id,status,assigned_employee_id,delivered_at").eq("organization_id", org).order("id").range(b, s)),
    tumSatirlar<Satir>("atama geçmişi", (b, s) => supabase.from("operasyon_atama_gecmisi").select("workflow_id,employee_id,basladi,bitti,kaynak").eq("organization_id", org).order("basladi").order("id").range(b, s)),
    tumSatirlar<Satir>("tahsilatlar", (b, s) => supabase.rpc("prim_tahsilat_hareketleri", { p_org: org }).order("id").range(b, s)),
    tumSatirlar<Satir>("hedefler", (b, s) => supabase.from("hr_personel_hedefleri").select("id,employee_id,donem,tutar").eq("organization_id", org).order("id").range(b, s)),
    tumSatirlar<Satir>("onaylı prim satırları", (b, s) => supabase.from("hr_prim_satirlari")
      .select("anahtar,employee_id,donem,ekip,kural_id,kural_ozeti,kaynak_turu,kaynak_id,kaynak_ref,olay_tarihi,matrah,oran,sabit_tutar,para_birimi,tutar,surum,hakedis_id")
      .eq("organization_id", org).order("anahtar").order("surum").range(b, s)),
  ]).catch((e: Error) => okunamadi("Prim kaynakları")(e));

  const teklifMap = new Map(teklifler.map((t) => [String(t.id), t]));
  const musteri = new Map(firsatlar.map((f) => [String(f.id), String(f.customer_name ?? "Müşteri")]));
  const gecmis = new Map<string, AtamaSatiri[]>();
  for (const a of atamalar) {
    const liste = gecmis.get(String(a.workflow_id)) ?? [];
    liste.push({ personelId: (a.employee_id as string | null) ?? null, basladi: String(a.basladi), bitti: (a.bitti as string | null) ?? null, kaynak: a.kaynak as AtamaSatiri["kaynak"] });
    gecmis.set(String(a.workflow_id), liste);
  }

  const mPersonel: MPersonel[] = personel.map((p) => ({ id: String(p.id), ad: String(p.full_name), departmanId: (p.department_id as string | null) ?? null }));
  const mSozlesme: MSozlesme[] = sozlesmeler.map((s) => {
    const tutar = Number(s.amount ?? 0);
    return {
      id: String(s.id), no: String(s.contract_no ?? ""), partyId: (s.party_id as string | null) ?? null, musteri: musteri.get(String(s.opportunity_id)) ?? "Müşteri",
      tutar, net: netTutar(tutar, s.proposal_id ? teklifMap.get(String(s.proposal_id)) : undefined), paraBirimi: String(s.currency ?? "TRY"), durum: String(s.status),
      imzaTarihi: gunu(s.signed_at), imzaTemsilcisi: (s.imza_temsilcisi_id as string | null) ?? null,
    };
  });
  const mIs: MIs[] = isler.map((w) => {
    const sorumlu = (w.assigned_employee_id as string | null) ?? null;
    const olaylar = isAtamaOlaylari(gecmis.get(String(w.id)) ?? [], sorumlu, (w.delivered_at as string | null) ?? null);
    return {
      id: String(w.id), baslik: String(w.title ?? "İş"), sozlesmeId: (w.contract_id as string | null) ?? null, durum: String(w.status),
      sorumlu, tamamlanma: gunu(w.delivered_at), ...olaylar,
    };
  });
  const mTahsilat: MTahsilat[] = tahsilatlar.map((t) => ({
    id: String(t.id), partyId: (t.party_id as string | null) ?? null, sozlesmeId: (t.contract_id as string | null) ?? null,
    tur: t.entry_type === "credit" ? "odeme" : "iade", tutar: Number(t.amount), tarih: String(t.transaction_date), paraBirimi: String(t.currency ?? "TRY"),
    iadeKaynakId: (t.iade_kaynak_id as string | null) ?? null,
  }));
  const mHedef: MHedef[] = hedefler.map((h) => ({ id: String(h.id), personelId: String(h.employee_id), donem: String(h.donem), tutar: Number(h.tutar) }));
  const mOnayli: MOnayli[] = onaylilar.map((o) => ({
    anahtar: String(o.anahtar), personelId: String(o.employee_id), donem: String(o.donem), ekip: o.ekip as PrimEkip, kuralId: (o.kural_id as string | null) ?? null,
    kuralOzeti: (o.kural_ozeti as Record<string, unknown>) ?? {}, kaynakTuru: o.kaynak_turu as KaynakTuru, kaynakId: (o.kaynak_id as string | null) ?? null,
    kaynakRef: (o.kaynak_ref as string | null) ?? null, olayTarihi: (o.olay_tarihi as string | null) ?? null, matrah: Number(o.matrah ?? 0),
    oran: sayi(o.oran), sabitTutar: sayi(o.sabit_tutar), paraBirimi: String(o.para_birimi ?? "TRY"), tutar: Number(o.tutar), surum: Number(o.surum),
    hakedisId: (o.hakedis_id as string | null) ?? null,
  }));
  return {
    kurallar: kurallar.map(kuralCoz), personel: mPersonel, sozlesmeler: mSozlesme, isler: mIs, tahsilatlar: mTahsilat, hedefler: mHedef, onaylilar: mOnayli,
    departmanlar: departmanlar.map((d) => ({ id: String(d.id), ad: String(d.name) })),
    kisiAdi: new Map(mPersonel.map((p) => [p.id, p.ad])),
  };
}
