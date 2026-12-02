import type { getPanelContext } from "@/lib/panel-context";
import { bugununSonu, kayitTuruMu, type KayitTuru } from "@/lib/crm-takip";

/*
  TAKİP OKUMALARI (02.12.2026, CRM 2. etap). Hatırlatıcı crm_appointments
  satırı (20261202113602). Hepsi kullanıcının oturumuyla, RLS içinde:
  personel kendi hatırlatıcısını, owner/admin/manager kurumunkileri görür
  (tablonun okuma politikası). "use server" DEĞİL: bağlam alan yardımcılar
  dışa açılınca tarayıcıdan çağrılabilen bir uç olurdu.

  Okuma düşerse FIRLATILIR: liste ya da Genel Bakış "takip yok" demesin
  (AGENTS.md "Okunamayan sorgu denetimi").
*/
type PanelContext = Awaited<ReturnType<typeof getPanelContext>>;
type Supabase = PanelContext["supabase"];

export type Takip = {
  id: string;
  title: string;
  note: string | null;
  starts_at: string;
  employee_id: string;
  contact_name: string | null;
  opportunity_id: string | null;
  kayit_turu: KayitTuru | null;
  kayit_id: string | null;
};

const SUTUNLAR = "id,title,note,starts_at,employee_id,contact_name,opportunity_id,kayit_turu,kayit_id";

/** Listedeki kayıtların EN YAKIN açık hatırlatıcısı (kayıt kimliği → takip). */
export async function sonrakiTakipler(supabase: Supabase, organizationId: string, tur: KayitTuru, kayitIdleri: string[]) {
  const sonuc = new Map<string, Takip>();
  const idler = [...new Set(kayitIdleri.filter(Boolean))];
  if (!idler.length) return sonuc;
  /* Sayfa başına en çok elli kayıt; her kaydın açık hatırlatıcısı birkaç
     tane. Sınırsız okuma bilerek: sınır koymak bir kaydın en yakın
     takibini başka bir kaydın uzak takipleri arkasında düşürebilirdi. */
  const { data, error } = await supabase
    .from("crm_appointments")
    .select(SUTUNLAR)
    .eq("organization_id", organizationId)
    .eq("status", "planned")
    .eq("kayit_turu", tur)
    .in("kayit_id", idler)
    .order("starts_at", { ascending: true });
  if (error) throw new Error("Takipler okunamadı: " + error.message);
  for (const satir of (data ?? []) as Takip[]) if (satir.kayit_id && !sonuc.has(satir.kayit_id)) sonuc.set(satir.kayit_id, satir);
  return sonuc;
}

/** Bir kaydın açık hatırlatıcıları (detaydaki çekmece). */
export async function kayitTakipleri(supabase: Supabase, organizationId: string, tur: KayitTuru, kayitId: string) {
  const { data, error } = await supabase
    .from("crm_appointments")
    .select(SUTUNLAR)
    .eq("organization_id", organizationId)
    .eq("status", "planned")
    .eq("kayit_turu", tur)
    .eq("kayit_id", kayitId)
    .order("starts_at", { ascending: true })
    .limit(20);
  if (error) throw new Error("Hatırlatıcılar okunamadı: " + error.message);
  return (data ?? []) as Takip[];
}

export type GenelBakisTakibi = Takip & { musteri: string | null };

/*
  GENEL BAKIŞ: BUGÜN VE GECİKEN. Bugünün sonuna (Türkiye) kadar açık her
  takip, en eskisi üstte. Takvim'den kalan bağsız randevular da burada.
  Kapsam Takvim'le aynı: crm.takvim.tum yetkisi olan ekibin tamamını,
  diğerleri kendi takiplerini görür. Sayı `count: exact` ile, listeden
  değil (altı satırlık listeden sayı türetmek "bu sayfanın sayısı" olur).
*/
export async function bugunVeGecikenTakipler(context: PanelContext, simdi: Date, satir = 6) {
  const { supabase, membership, userId, izin } = context;
  let personelId: string | null = null;
  if (!izin("crm.takvim.tum")) {
    const { data: personel, error: personelHatasi } = await supabase.from("hr_employees").select("id")
      .eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle();
    if (personelHatasi) throw new Error("Personel kaydı okunamadı: " + personelHatasi.message);
    personelId = personel?.id ?? null;
    if (!personelId) return { takipler: [] as GenelBakisTakibi[], toplam: 0, gecikmis: 0 };
  }
  const sinir = bugununSonu(simdi).toISOString();
  const temel = () => {
    let q = supabase.from("crm_appointments").select(SUTUNLAR, { count: "exact" })
      .eq("organization_id", membership.organization_id).eq("status", "planned");
    if (personelId) q = q.eq("employee_id", personelId);
    return q;
  };
  const [{ data, error, count }, { count: gecikmis, error: gecikmeHatasi }] = await Promise.all([
    temel().lt("starts_at", sinir).order("starts_at", { ascending: true }).limit(satir),
    temel().lt("starts_at", simdi.toISOString()).limit(0),
  ]);
  if (error || gecikmeHatasi) throw new Error("Takipler okunamadı: " + (error ?? gecikmeHatasi)!.message);
  const takipler = (data ?? []) as Takip[];
  const firsatlar = [...new Set(takipler.map((t) => t.opportunity_id).filter((id): id is string => Boolean(id)))];
  const musteri = new Map<string, string>();
  if (firsatlar.length) {
    const { data: adlar, error: adHatasi } = await supabase.from("crm_opportunities").select("id,customer_name").in("id", firsatlar);
    // hata-tamam: müşteri adı yalnızca etiket; okunamazsa satır hatırlatıcının kendi başlığıyla çiziliyor.
    if (adHatasi) console.error("[takip] müşteri adları okunamadı", adHatasi.message);
    for (const a of (adlar ?? []) as { id: string; customer_name: string | null }[]) if (a.customer_name) musteri.set(a.id, a.customer_name);
  }
  return {
    takipler: takipler.map((t) => ({ ...t, kayit_turu: kayitTuruMu(t.kayit_turu) ? t.kayit_turu : null, musteri: (t.opportunity_id && musteri.get(t.opportunity_id)) || t.contact_name })),
    toplam: count ?? takipler.length,
    gecikmis: gecikmis ?? 0,
  };
}
