import type { getPanelContext } from "@/lib/panel-context";
import { bugununSonu, haftaninSonu, kayitTuruMu, type KayitTuru, type OncelikSekmesi, type TakipSuzgeci } from "@/lib/crm-takip";
import { proposalStatusLabel, contractStatusLabel } from "../status-labels";
import { TALEP_SERIT_ADI } from "@/lib/talep-asamalari";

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

export type GenelBakisTakibi = Takip & { musteri: string | null; sorumlu: string | null };

/*
  GENEL BAKIŞ: BUGÜN VE GECİKEN. Bugünün sonuna (Türkiye) kadar açık her
  takip, en eskisi üstte. Takvim'den kalan bağsız randevular da burada.
  Kapsam Takvim'le aynı: crm.takvim.tum yetkisi olan ekibin tamamını,
  diğerleri kendi takiplerini görür. Sayılar `count: exact` ile, listeden
  değil (sınırlı listeden sayı türetmek "bu sayfanın sayısı" olur).

  Süzgeç (02.12.2026, onaylı Genel Bakış): Tümü · Geciken · Bugün. Üç
  sekmenin sayısı süzgeçten BAĞIMSIZ, aynı kapsamdan: toplam, geciken
  (şimdiden önce) ve bugün = toplam − geciken. Liste süzgece göre.
  Eskiden altı satırdı ve yedinci takip hiçbir yerde görünmüyordu (Takvim
  da navigasyondan çıkmıştı); şimdi elli satır, tablo kendi içinde kayar,
  fazlası olursa tablo bunu söylüyor.
*/
/*
  KAPSAM (Takvim'le aynı): crm.takvim.tum yetkisi olan ekibin tamamını
  (null), diğerleri yalnızca kendi personel kaydının takiplerini görür.
  Personel kaydı olmayan kullanıcının takibi yok ("yok"). Genel Bakış ve
  ana ekranın Öncelikler bölümü aynı kuralı buradan alıyor (03.12.2026;
  eskiden kural bugunVeGecikenTakipler'in içindeydi).
*/
async function takipKapsami(context: PanelContext): Promise<string | null | "yok"> {
  const { supabase, membership, userId, izin } = context;
  if (izin("crm.takvim.tum")) return null;
  const { data: personel, error } = await supabase.from("hr_employees").select("id")
    .eq("organization_id", membership.organization_id).eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Personel kaydı okunamadı: " + error.message);
  return personel?.id ?? "yok";
}

export async function bugunVeGecikenTakipler(context: PanelContext, simdi: Date, { satir = 50, suzgec = "tumu" as TakipSuzgeci } = {}) {
  const { supabase, membership } = context;
  const kapsam = await takipKapsami(context);
  if (kapsam === "yok") return { takipler: [] as GenelBakisTakibi[], toplam: 0, gecikmis: 0 };
  const personelId = kapsam;
  const sinir = bugununSonu(simdi).toISOString();
  const an = simdi.toISOString();
  /*
    Sayımlar `head: true` ile (satır taşımadan). Eskiden `limit(0)` ile
    sayılıyordu: PostgREST'te doğru, ama önizlemenin istemcisi sayıyı
    dönen satırlardan çıkardığı için sekmeler önizlemede "0" yazıyordu —
    tabloda üç satır varken. head her iki tarafta da gerçek sayıyı veriyor.
  */
  const temel = (sayim = false) => {
    let q = sayim
      ? supabase.from("crm_appointments").select("id", { count: "exact", head: true })
      : supabase.from("crm_appointments").select(SUTUNLAR);
    q = q.eq("organization_id", membership.organization_id).eq("status", "planned");
    if (personelId) q = q.eq("employee_id", personelId);
    return q;
  };
  const liste = suzgec === "geciken" ? temel().lt("starts_at", an)
    : suzgec === "bugun" ? temel().gte("starts_at", an).lt("starts_at", sinir)
    : temel().lt("starts_at", sinir);
  const [{ data, error }, { count, error: toplamHatasi }, { count: gecikmis, error: gecikmeHatasi }] = await Promise.all([
    liste.order("starts_at", { ascending: true }).limit(satir),
    temel(true).lt("starts_at", sinir),
    temel(true).lt("starts_at", an),
  ]);
  const hata = error ?? toplamHatasi ?? gecikmeHatasi;
  if (hata) throw new Error("Takipler okunamadı: " + hata.message);
  const takipler = (data ?? []) as Takip[];
  const firsatlar = [...new Set(takipler.map((t) => t.opportunity_id).filter((id): id is string => Boolean(id)))];
  const personeller = [...new Set(takipler.map((t) => t.employee_id).filter(Boolean))];
  const musteri = new Map<string, string>();
  const sorumlu = new Map<string, string>();
  const [adSonucu, personelSonucu] = await Promise.all([
    firsatlar.length ? supabase.from("crm_opportunities").select("id,customer_name").in("id", firsatlar) : Promise.resolve({ data: [], error: null }),
    personeller.length ? supabase.from("hr_employees").select("id,full_name").eq("organization_id", membership.organization_id).in("id", personeller) : Promise.resolve({ data: [], error: null }),
  ]);
  // hata-tamam: müşteri adı yalnızca etiket; okunamazsa satır hatırlatıcının kendi başlığıyla çiziliyor.
  if (adSonucu.error) console.error("[takip] müşteri adları okunamadı", adSonucu.error.message);
  // hata-tamam: sorumlu adı yalnızca etiket; okunamazsa sütunda "—" yazar, takip ve sayılar etkilenmez.
  if (personelSonucu.error) console.error("[takip] sorumlu adları okunamadı", personelSonucu.error.message);
  for (const a of (adSonucu.data ?? []) as { id: string; customer_name: string | null }[]) if (a.customer_name) musteri.set(a.id, a.customer_name);
  for (const p of (personelSonucu.data ?? []) as { id: string; full_name: string | null }[]) if (p.full_name) sorumlu.set(p.id, p.full_name);
  return {
    takipler: takipler.map((t) => ({
      ...t,
      kayit_turu: kayitTuruMu(t.kayit_turu) ? t.kayit_turu : null,
      musteri: (t.opportunity_id && musteri.get(t.opportunity_id)) || t.contact_name,
      sorumlu: sorumlu.get(t.employee_id) ?? null,
    })),
    toplam: count ?? 0,
    gecikmis: gecikmis ?? 0,
  };
}

export type OncelikTakibi = Takip & {
  /** Müşteri (talebin müşteri adı; bağsız randevuda kişi adı). */
  musteri: string | null;
  /** İlgili kaydın başlığı (talep / teklif / sözleşme adı). */
  kayitBasligi: string | null;
  /** İlgili kaydın durum etiketi ("İnceleniyor", "Gönderildi", "İmza bekliyor"). */
  kayitDurumu: string | null;
};
export type OncelikListesi = { takipler: OncelikTakibi[]; toplam: number };

/*
  ANA EKRAN: ÖNCELİKLER (03.12.2026, AkademikMerkez mockup'ı). Üç sekme
  (lib/crm-takip.ts · OncelikSekmesi) aynı kapsamdan, her biri en yakın
  `satir` takip + süzgeçten bağımsız gerçek sayı (`head: true`; sınırlı
  listeden sayı türetmek "bu sayfanın sayısı" olurdu). Sekmeler
  tarayıcıda değişiyor, bu yüzden üçü de bir turda okunuyor.

  Satır: işlem (takibin başlığı), ilgili kayıt (müşteri – kayıt adı),
  saat ve ilgili kaydın DURUMU. Kayıt adları ve durumları kullanıcının
  oturumuyla, RLS içinde okunuyor: görmediği kaydın adı gelmez. Bunlar
  yalnızca etiket; okunamazsa satır takibin kendi bilgisiyle çizilir.
  Takiplerin kendisi okunamazsa FIRLATILIR: bölüm "takip yok" demesin.
*/
export async function oncelikTakipleri(context: PanelContext, simdi: Date, { satir = 20 } = {}): Promise<Record<OncelikSekmesi, OncelikListesi>> {
  const { supabase, membership } = context;
  const orgId = membership.organization_id;
  const kapsam = await takipKapsami(context);
  if (kapsam === "yok") return { bugun: { takipler: [], toplam: 0 }, geciken: { takipler: [], toplam: 0 }, hafta: { takipler: [], toplam: 0 } };
  const an = simdi.toISOString();
  const gunSonu = bugununSonu(simdi).toISOString();
  const haftaSonu = haftaninSonu(simdi).toISOString();
  const temel = (sayim = false) => {
    let q = sayim
      ? supabase.from("crm_appointments").select("id", { count: "exact", head: true })
      : supabase.from("crm_appointments").select(SUTUNLAR);
    q = q.eq("organization_id", orgId).eq("status", "planned");
    if (kapsam) q = q.eq("employee_id", kapsam);
    return q;
  };
  /* Geciken en eskisi üstte (en çok bekleyen); Bugün ve Bu hafta en yakını üstte. Hepsi artan zaman. */
  const [bugun, bugunSayi, geciken, gecikenSayi, hafta, haftaSayi] = await Promise.all([
    temel().gte("starts_at", an).lt("starts_at", gunSonu).order("starts_at", { ascending: true }).limit(satir),
    temel(true).gte("starts_at", an).lt("starts_at", gunSonu),
    temel().lt("starts_at", an).order("starts_at", { ascending: true }).limit(satir),
    temel(true).lt("starts_at", an),
    temel().gte("starts_at", an).lt("starts_at", haftaSonu).order("starts_at", { ascending: true }).limit(satir),
    temel(true).gte("starts_at", an).lt("starts_at", haftaSonu),
  ]);
  const hata = bugun.error ?? bugunSayi.error ?? geciken.error ?? gecikenSayi.error ?? hafta.error ?? haftaSayi.error;
  if (hata) throw new Error("Takipler okunamadı: " + hata.message);

  const hepsi = [...(bugun.data ?? []), ...(geciken.data ?? []), ...(hafta.data ?? [])] as Takip[];
  const turdeki = (tur: KayitTuru) => [...new Set(hepsi.filter((t) => t.kayit_turu === tur && t.kayit_id).map((t) => t.kayit_id as string))];
  const firsatIdleri = [...new Set(hepsi.map((t) => t.opportunity_id).filter((id): id is string => Boolean(id)))];
  const teklifIdleri = turdeki("teklif");
  const sozlesmeIdleri = turdeki("sozlesme");
  const bos = Promise.resolve({ data: [], error: null });
  const [firsatSonucu, teklifSonucu, sozlesmeSonucu] = await Promise.all([
    firsatIdleri.length ? supabase.from("crm_opportunities").select("id,title,customer_name,stage").eq("organization_id", orgId).in("id", firsatIdleri) : bos,
    teklifIdleri.length ? supabase.from("crm_proposals").select("id,title,status").eq("organization_id", orgId).in("id", teklifIdleri) : bos,
    sozlesmeIdleri.length ? supabase.from("crm_contracts").select("id,title,status").eq("organization_id", orgId).in("id", sozlesmeIdleri) : bos,
  ]);
  // hata-tamam: müşteri, kayıt adı ve durumu yalnızca etiket; okunamazsa satır takibin başlığı ve kişi adıyla çizilir, sayılar etkilenmez.
  if (firsatSonucu.error) console.error("[oncelikler] talepler okunamadı", firsatSonucu.error.message);
  // hata-tamam: teklif adı/durumu yalnızca etiket (yukarıdaki gibi).
  if (teklifSonucu.error) console.error("[oncelikler] teklifler okunamadı", teklifSonucu.error.message);
  // hata-tamam: sözleşme adı/durumu yalnızca etiket (yukarıdaki gibi).
  if (sozlesmeSonucu.error) console.error("[oncelikler] sözleşmeler okunamadı", sozlesmeSonucu.error.message);
  const firsatlar = new Map(((firsatSonucu.data ?? []) as { id: string; title: string | null; customer_name: string | null; stage: string }[]).map((f) => [f.id, f]));
  const teklifler = new Map(((teklifSonucu.data ?? []) as { id: string; title: string | null; status: string }[]).map((k) => [k.id, k]));
  const sozlesmeler = new Map(((sozlesmeSonucu.data ?? []) as { id: string; title: string | null; status: string }[]).map((k) => [k.id, k]));

  const zenginlestir = (t: Takip): OncelikTakibi => {
    const tur = kayitTuruMu(t.kayit_turu) ? t.kayit_turu : null;
    const firsat = t.opportunity_id ? firsatlar.get(t.opportunity_id) : undefined;
    let kayitBasligi: string | null = null;
    let kayitDurumu: string | null = null;
    if (tur === "talep" && firsat) { kayitBasligi = firsat.title; kayitDurumu = TALEP_SERIT_ADI[firsat.stage] ?? null; }
    if (tur === "teklif" && t.kayit_id && teklifler.has(t.kayit_id)) { const k = teklifler.get(t.kayit_id)!; kayitBasligi = k.title; kayitDurumu = proposalStatusLabel(k.status) || null; }
    if (tur === "sozlesme" && t.kayit_id && sozlesmeler.has(t.kayit_id)) { const k = sozlesmeler.get(t.kayit_id)!; kayitBasligi = k.title; kayitDurumu = contractStatusLabel(k.status) || null; }
    return { ...t, kayit_turu: tur, musteri: firsat?.customer_name || t.contact_name, kayitBasligi, kayitDurumu };
  };
  return {
    bugun: { takipler: ((bugun.data ?? []) as Takip[]).map(zenginlestir), toplam: bugunSayi.count ?? 0 },
    geciken: { takipler: ((geciken.data ?? []) as Takip[]).map(zenginlestir), toplam: gecikenSayi.count ?? 0 },
    hafta: { takipler: ((hafta.data ?? []) as Takip[]).map(zenginlestir), toplam: haftaSayi.count ?? 0 },
  };
}
