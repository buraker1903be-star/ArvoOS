import type { getPanelContext } from "@/lib/panel-context";
import { eylemEtiketi, varlikEtiketi } from "@/lib/kayit-etiketleri";
import { kisiAdlari } from "@/lib/kisi-adlari";
import { formatPersonName } from "@/lib/format-name";
import { relativeTime } from "../crm/last-contact";

/*
  ANA EKRAN: SON ETKİNLİKLER (03.12.2026, AkademikMerkez mockup'ı).
  Kaynak kayıt geçmişi (activity_logs; detay sayfalarındaki "Kayıt
  geçmişi" ile aynı tablo ve aynı etiketler, lib/kayit-etiketleri).
  Eskiden ana ekranda kurumda en son ne olduğunu gösteren bir yer yoktu;
  geçmiş yalnızca tek tek kaydın içinde okunabiliyordu.

  YETKİ: satırları RLS süzüyor — CRM zinciri olayları yalnızca kişinin
  erişebildiği talebin zincirinden (arvo_can_access_opportunity),
  operasyon olayları yalnızca görebildiği işlerden. Ayrıca menüdeki
  kuralla aynı: CRM'i görmeyen kişiye CRM olayı, operasyonu görmeyen
  kişiye iş olayı hiç istenmiyor (üç yerden biri). Kayıt adı ve
  bağlantı için yapılan okumalar da kişinin oturumuyla: görmediği kaydın
  adı gelmez, satırı bağlantı olmaz.

  Bağlantı yalnızca kayıt gerçekten okunabildiyse (silinmiş kaydın ya da
  RLS'in gizlediği kaydın açılacak sayfası yok). Olayların kendisi
  okunamazsa FIRLATILIR: bölüm "etkinlik yok" demesin.
*/
type Supabase = Awaited<ReturnType<typeof getPanelContext>>["supabase"];

export type EtkinlikTuru = "talep" | "teklif" | "sozlesme" | "is";
export type EtkinlikSatiri = {
  id: string;
  tur: EtkinlikTuru;
  /** "Teklif · Müşteriye gönderildi" */
  baslik: string;
  /** "Ayşe Çelik – Tez önerisi değerlendirme raporu" */
  ilgili: string | null;
  kim: string;
  zaman: string;
  zamanIso: string;
  href: string | null;
};

const TUR: Record<string, EtkinlikTuru> = { crm_opportunity: "talep", crm_proposal: "teklif", crm_contract: "sozlesme", operation_workflow: "is" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Olay = { id: number; actor_user_id: string | null; action: string; entity_type: string; entity_id: string | null; created_at: string; metadata: { opportunity_id?: string | null; step_title?: string | null } | null };
type Adli = { id: string; title: string | null; customer_name?: string | null; opportunity_id?: string | null };

export async function sonEtkinlikler(supabase: Supabase, orgId: string, { crm, operasyon, satir = 8 }: { crm: boolean; operasyon: boolean; satir?: number }): Promise<EtkinlikSatiri[]> {
  const turler = [...(crm ? ["crm_opportunity", "crm_proposal", "crm_contract"] : []), ...(operasyon ? ["operation_workflow"] : [])];
  if (!turler.length) return [];
  const { data, error } = await supabase.from("activity_logs")
    .select("id,actor_user_id,action,entity_type,entity_id,created_at,metadata")
    .eq("organization_id", orgId).in("entity_type", turler)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(satir);
  if (error) throw new Error("Kayıt geçmişi okunamadı: " + error.message);
  const olaylar = (data ?? []) as Olay[];
  if (!olaylar.length) return [];

  const idler = (tip: string) => [...new Set(olaylar.filter((o) => o.entity_type === tip && o.entity_id && UUID.test(o.entity_id)).map((o) => o.entity_id as string))];
  const firsatIdleri = [...new Set(olaylar.map((o) => o.metadata?.opportunity_id ?? (o.entity_type === "crm_opportunity" ? o.entity_id : null)).filter((x): x is string => Boolean(x) && UUID.test(x!)))];
  const teklifIdleri = idler("crm_proposal");
  const sozlesmeIdleri = idler("crm_contract");
  const isIdleri = idler("operation_workflow");
  const bos = Promise.resolve({ data: [] as Adli[], error: null });
  const [firsat, teklif, sozlesme, is, adlar] = await Promise.all([
    firsatIdleri.length ? supabase.from("crm_opportunities").select("id,title,customer_name").eq("organization_id", orgId).in("id", firsatIdleri) : bos,
    teklifIdleri.length ? supabase.from("crm_proposals").select("id,title,opportunity_id").eq("organization_id", orgId).in("id", teklifIdleri) : bos,
    sozlesmeIdleri.length ? supabase.from("crm_contracts").select("id,title,opportunity_id").eq("organization_id", orgId).in("id", sozlesmeIdleri) : bos,
    isIdleri.length ? supabase.from("operation_workflows").select("id,title,customer_name").eq("organization_id", orgId).in("id", isIdleri) : bos,
    kisiAdlari(supabase, orgId, olaylar.map((o) => o.actor_user_id)),
  ]);
  // hata-tamam: kayıt adı ve bağlantı yalnızca etiket; okunamazsa satır olayın kendisiyle (tür, işlem, kişi, zaman) bağlantısız çizilir.
  for (const [ad, sonuc] of [["talepler", firsat], ["teklifler", teklif], ["sözleşmeler", sozlesme], ["işler", is]] as const) if (sonuc.error) console.error(`[son-etkinlikler] ${ad} okunamadı`, sonuc.error.message);
  const harita = (s: { data: unknown }) => new Map(((s.data ?? []) as Adli[]).map((x) => [x.id, x]));
  const firsatlar = harita(firsat), teklifler = harita(teklif), sozlesmeler = harita(sozlesme), isler = harita(is);

  return olaylar.map((o) => {
    const tur = TUR[o.entity_type] ?? "talep";
    const kayit = o.entity_id ? (tur === "talep" ? firsatlar : tur === "teklif" ? teklifler : tur === "sozlesme" ? sozlesmeler : isler).get(o.entity_id) : undefined;
    const firsatId = o.metadata?.opportunity_id ?? kayit?.opportunity_id ?? (tur === "talep" ? o.entity_id : null);
    const firsatKaydi = firsatId ? firsatlar.get(firsatId) : undefined;
    const musteri = formatPersonName(tur === "is" ? kayit?.customer_name : firsatKaydi?.customer_name) || null;
    const ad = kayit?.title ?? null;
    const adim = o.metadata?.step_title ? ` · ${o.metadata.step_title}` : "";
    const href = kayit && o.action !== "delete" && o.entity_id
      ? (tur === "talep" ? `/panel/crm/requests/${o.entity_id}` : tur === "teklif" ? `/panel/crm/proposals/${o.entity_id}` : tur === "sozlesme" ? `/panel/crm/contracts/${o.entity_id}` : `/panel/operations/${o.entity_id}`)
      : null;
    return {
      id: String(o.id),
      tur,
      baslik: `${varlikEtiketi(o.entity_type)} · ${eylemEtiketi(o.action, "edilgen")}${adim}`,
      ilgili: [musteri, ad].filter(Boolean).join(" – ") || null,
      kim: (o.actor_user_id && adlar.get(o.actor_user_id)) || "Bilinmeyen kullanıcı",
      zaman: relativeTime(o.created_at),
      zamanIso: o.created_at,
      href,
    };
  });
}
