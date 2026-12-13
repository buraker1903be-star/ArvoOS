import { cache } from "react";
import { getPanelContext } from "@/lib/panel-context";
import { kimlikMi } from "@/lib/kimlik";
import { sablonCoz, type SablonBlogu, type SablonTuru } from "@/lib/belge-sablonu";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { loadPanelDocument, type PanelDocument } from "@/app/panel/documents/[type]/[id]/load";
import type { DocumentRow } from "@/app/_components/legal/format";

/*
  TASARIMCI VERİSİ (13.12.2026). Düzenleyici, tam sayfa önizleme ve PDF
  sayfası aynı okumayı yapar: şablon (kurumla sınırlı), yayımlanan
  sürümler ve önizlemede kullanılacak KAYNAK belge.

  Kaynak, kurumun gerçek bir teklifi/sözleşmesidir (müşteri adı, numara,
  tutar ondan gelir) ve belge ekranlarının yükleyicisinden
  (loadPanelDocument) okunur — önizleme belgeyle aynı veriyi çizsin diye.
  Kurumun hiç belgesi yoksa açıkça "örnek veri" yazan bir satır çizilir.
*/

export type SablonKaydi = { id: string; tur: SablonTuru; ad: string; taslak: SablonBlogu[]; taslakDegistiAt: string; onizlendiAt: string | null };
export type SurumKaydi = { id: string; surum: number; yayinNotu: string | null; yayinlayanAdi: string | null; yayinlandiAt: string; bloklar: SablonBlogu[] | null };
export type KaynakSecenegi = { id: string; no: string; baslik: string; tarih: string };

export const sablonVerisi = cache(async (id: string) => {
  if (!kimlikMi(id)) return null;
  const { supabase, membership } = await getPanelContext();
  const kurum = membership.organization_id;
  const { data, error } = await supabase.from("organization_belge_sablonlari").select("id,tur,ad,taslak,taslak_degisti_at,onizlendi_at").eq("id", id).eq("organization_id", kurum).maybeSingle();
  if (error) throw new Error("Şablon okunamadı: " + error.message);
  if (!data) return null;
  const s = data as { id: string; tur: SablonTuru; ad: string; taslak: unknown; taslak_degisti_at: string; onizlendi_at: string | null };
  const tablo = s.tur === "proposal" ? "crm_proposals" : "crm_contracts";
  const noSutunu = s.tur === "proposal" ? "proposal_no" : "contract_no";
  const [surumler, kaynaklar, baglar] = await Promise.all([
    supabase.from("organization_belge_sablon_surumleri").select("id,surum,yayin_notu,yayinlayan_adi,yayinlandi_at,bloklar").eq("sablon_id", id).eq("organization_id", kurum).order("surum", { ascending: false }),
    supabase.from(tablo).select(`id,${noSutunu},title,created_at`).eq("organization_id", kurum).order("created_at", { ascending: false }).limit(15),
    supabase.from("organization_hizmet_belge_sablonlari").select("hizmet_adi").eq("sablon_id", id).eq("organization_id", kurum).order("hizmet_adi"),
  ]);
  const hata = surumler.error ?? kaynaklar.error ?? baglar.error;
  if (hata) throw new Error("Şablonun sürümleri okunamadı: " + hata.message);
  const sablon: SablonKaydi = {
    id: s.id, tur: s.tur, ad: s.ad,
    // Taslak veritabanında denetlenerek yazıldı; çözülemiyorsa boş liste (düzenleyici yeniden kurar).
    taslak: sablonCoz(s.taslak) ?? [],
    taslakDegistiAt: s.taslak_degisti_at, onizlendiAt: s.onizlendi_at,
  };
  return {
    sablon,
    surumler: ((surumler.data ?? []) as { id: string; surum: number; yayin_notu: string | null; yayinlayan_adi: string | null; yayinlandi_at: string; bloklar: unknown }[])
      .map((v): SurumKaydi => ({ id: v.id, surum: v.surum, yayinNotu: v.yayin_notu, yayinlayanAdi: v.yayinlayan_adi, yayinlandiAt: v.yayinlandi_at, bloklar: sablonCoz(v.bloklar) })),
    kaynaklar: ((kaynaklar.data ?? []) as unknown as Record<string, string>[]).map((k): KaynakSecenegi => ({ id: k.id, no: k[noSutunu] ?? "", baslik: k.title ?? "", tarih: k.created_at })),
    hizmetler: ((baglar.data ?? []) as { hizmet_adi: string }[]).map((b) => b.hizmet_adi),
  };
});

/** Önizlemenin taslağı son hâliyle görüp görmediği (yayın düğmesinin kuralı; asıl kural veritabanında). */
export const onizlemeGuncelMi = (s: SablonKaydi) => Boolean(s.onizlendiAt && s.onizlendiAt >= s.taslakDegistiAt);

/** Önizlemede çizilecek belge: seçilen kaynak, yoksa en yeni belge, o da yoksa örnek veri. */
export async function onizlemeBelgesi(tur: SablonTuru, kaynakId: string | undefined, kaynaklar: KaynakSecenegi[]): Promise<{ belge: PanelDocument; ornek: boolean; kaynakId: string | null }> {
  const secilen = kimlikMi(kaynakId) && kaynaklar.some((k) => k.id === kaynakId) ? kaynakId! : kaynaklar[0]?.id ?? null;
  if (secilen) {
    const belge = await loadPanelDocument(tur, secilen);
    if (belge) return { belge, ornek: false, kaynakId: secilen };
  }
  return { belge: await ornekBelge(tur), ornek: true, kaynakId: null };
}

async function ornekBelge(tur: SablonTuru): Promise<PanelDocument> {
  const { organization, supabase, membership } = await getPanelContext();
  // Koşullar bloğu kurumun güncel metnini çizsin (gerçek belgede de öyle); okunamazsa Arvo'nun metni.
  const metin = await supabase.from("organization_document_texts").select("content").eq("organization_id", membership.organization_id).eq("document_type", tur).maybeSingle();
  if (metin.error) console.error("[tasarimci] kurum metni okunamadı", metin.error.message);
  const kurum = metin.error ? null : (metin.data as { content?: unknown } | null)?.content ?? null;
  const bugun = todayInIstanbul();
  const ortak: DocumentRow = {
    title: "Örnek hizmet",
    scope: "Örnek kapsam satırı 1\nÖrnek kapsam satırı 2",
    amount: 1200000,
    currency: "TRY",
    created_at: `${bugun}T09:00:00+03:00`,
    customer_name: "Örnek Müşteri (kurumda henüz belge yok)",
    organization_name: organization.display_name || organization.name,
    organization_slug: organization.slug,
    organization_logo_url: organization.logo_url,
    organization_primary_color: organization.brand_color,
    payment_schedule: [],
  };
  if (tur === "proposal") return { type: "proposal", row: { ...ortak, proposal_no: "TKF-ÖRNEK", status: "draft", valid_until: bugun }, decision: null, verificationUrl: null, number: "TKF-ÖRNEK", kurum, sablon: null, sablonSurumId: null };
  return { type: "contract", row: { ...ortak, contract_no: "SZL-ÖRNEK", status: "draft" }, audit: {}, auditAvailable: true, verificationUrl: null, verificationHash: null, number: "SZL-ÖRNEK", workPlan: null, addenda: [], kurum, sablon: null, sablonSurumId: null };
}
