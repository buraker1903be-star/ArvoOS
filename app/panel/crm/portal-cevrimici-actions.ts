"use server";

import { getPanelContext } from "@/lib/panel-context";
import { cevrimiciMusteriler, PORTAL_CEVRIMICI_ESIGI_MS, type CevrimiciMusteri, type PortalDosyasi, type PortalOturumSatiri } from "@/lib/portal-cevrimici";
import { istanbulDateTime } from "@/lib/istanbul-date";

/*
  ÜST ÇUBUKTA ÇEVRİMİÇİ MÜŞTERİLER (16.12.2026). "Müşteri · N" sayacı
  ve Çevrimiçi menüsünün Müşteriler sekmesi.

  YETKİ VE KAPSAM SUNUCUDA, KİŞİNİN KENDİ OTURUMUYLA: CRM modülü kapalı
  kişiye null (sayaç hiç çizilmez). Açıksa okuma çağıranın istemcisiyle,
  yani RLS'iyle: crm_portal_oturumlari'nın politikası sözleşmeyi
  görebilene açık, crm_contracts ve crm_opportunities kendi kurallarını
  uyguluyor (satış temsilcisi yalnız kendi müşterisini görür). Kurum
  süzgeci ayrıca yazılı: birden çok kurumda üye olan kişi yalnız açık
  çalışma alanının müşterilerini görsün. service_role YOK — kapsamı kodda
  yeniden yazmak kuralın iki kopyası demek.

  Okunamayan sorgu "kimse yok" değildir: hata fırlatılır, üst çubuk eski
  listeyi bırakıp "okunamadı" yazar (os-cevrimici.tsx).
*/
export type CevrimiciMusteriler = { musteriler: (CevrimiciMusteri & { sonGorulmeSaat: string })[]; guncellendi: string };

export async function cevrimiciMusterilerOku(): Promise<CevrimiciMusteriler | null> {
  const { supabase, membership, modules } = await getPanelContext();
  if (!membership || !modules.some((m) => m.code === "crm")) return null;
  const org = membership.organization_id;
  const simdi = Date.now();
  const { data: oturumVerisi, error } = await supabase
    .from("crm_portal_oturumlari")
    .select("id,contract_id,last_seen_at,ended_at")
    .eq("organization_id", org)
    .is("ended_at", null)
    .gte("last_seen_at", new Date(simdi - PORTAL_CEVRIMICI_ESIGI_MS).toISOString())
    .order("last_seen_at", { ascending: false })
    .limit(500); // tuzak-tamam: açık sekme sayısı; 500'den fazlası aynı anda açık olsa bile sayaç bir sonraki turda güncellenir
  if (error) throw new Error("Portal oturumları okunamadı: " + error.message);
  const oturumlar = (oturumVerisi ?? []) as PortalOturumSatiri[];
  const dosyalar = new Map<string, PortalDosyasi>();
  const ids = [...new Set(oturumlar.map((o) => o.contract_id))];
  if (ids.length) {
    const { data: sozlesmeler, error: sHata } = await supabase
      .from("crm_contracts")
      .select("id,contract_no,title,crm_opportunities(customer_name,contact_phone,contact_email)")
      .eq("organization_id", org)
      .in("id", ids);
    if (sHata) throw new Error("Portal dosyaları okunamadı: " + sHata.message);
    for (const s of (sozlesmeler ?? []) as { id: string; contract_no: string | null; title: string | null; crm_opportunities: { customer_name: string | null; contact_phone: string | null; contact_email: string | null } | { customer_name: string | null; contact_phone: string | null; contact_email: string | null }[] | null }[]) {
      const f = Array.isArray(s.crm_opportunities) ? s.crm_opportunities[0] : s.crm_opportunities;
      dosyalar.set(s.id, { id: s.id, no: s.contract_no, baslik: s.title, musteri: f?.customer_name ?? null, telefon: f?.contact_phone ?? null, eposta: f?.contact_email ?? null });
    }
  }
  const saat = (iso: string) => istanbulDateTime(iso, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return {
    musteriler: cevrimiciMusteriler(oturumlar, dosyalar, simdi).map((m) => ({ ...m, sonGorulmeSaat: saat(m.sonGorulme) })),
    guncellendi: saat(new Date(simdi).toISOString()),
  };
}
