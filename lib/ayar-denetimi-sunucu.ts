import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPanelContext } from "@/lib/panel-context";
import { formatPersonName } from "@/lib/format-name";
import { farkCikar, rolAdi, type DenetimModulu } from "@/lib/ayar-denetimi";
import { hizmetTurleriCoz } from "@/lib/hizmet-turleri";
import { hizmetAlanTuruAdi, sorumluRolAdi } from "@/lib/is-akisi";
import { blokAdi, sablonTuruAdi, type SablonTuru } from "@/lib/belge-sablonu";

/*
  AYAR DENETİM KAYDI: SUNUCU (12.12.2026, 20261212190724).

  Kurum ayarı ve yetki değişikliği yapan sunucu işlemleri
  `denetimliCalistir` ile sarılır: işlemden ÖNCE ve SONRA kaydın anlık
  görüntüsü alınır, yalnızca değişen alanlar (lib/ayar-denetimi → maskeli)
  "basarili" olarak yazılır; işlem hata verirse sebebiyle "basarisiz"
  yazılır ve hata aynen fırlatılır. Kim ve hangi kurum OTURUMDAN alınır,
  istemciden gelen hiçbir alan kayda kimlik olarak girmez.

  Yazan service_role: tabloda authenticated için INSERT yok, yani kayıt
  tarayıcıdan uydurulamaz. Anlık görüntü de service_role ile okunuyor —
  RLS'in kişiye göre süzdüğü bir okuma "önce" ve "sonra"yı farklı kümelerle
  karşılaştırabilirdi. Okuma her zaman oturumdaki kurumla sınırlı.

  Kayıt yazılamazsa (anahtar eksik, tablo henüz yok) işlem DÜŞMEZ:
  denetim kaydı ayarın kendisinden önemli değil, ama günlüğe yazılır.
*/

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
export type Anlik = (admin: Admin, kurumId: string) => Promise<Record<string, unknown> | null>;

/* Next'in yönlendirme/404 denetim akışı hata değil: başarı sayılır. */
const nextAkisiMi = (hata: unknown) =>
  Boolean(hata && typeof hata === "object" && "digest" in hata && String((hata as { digest: unknown }).digest).startsWith("NEXT_"));

/*
  Personel kaydı olmayan üye (davetle gelen yönetici gibi) eskiden denetimde
  "Bilinmeyen kullanıcı" görünüyordu; panel bu durumda adı rolden türetiyor,
  denetim de aynısını yapar ("Yönetici").
*/
async function aktorAdi(admin: Admin, kurumId: string, userId: string): Promise<string | null> {
  const [{ data, error }, { data: uye, error: uyeHatasi }] = await Promise.all([
    admin.from("hr_employees").select("full_name").eq("organization_id", kurumId).eq("user_id", userId).maybeSingle(),
    admin.from("organization_memberships").select("role").eq("organization_id", kurumId).eq("user_id", userId).maybeSingle(),
  ]);
  if (error || uyeHatasi) throw new Error((error ?? uyeHatasi)!.message);
  return formatPersonName((data as { full_name?: string | null } | null)?.full_name) || rolAdi((uye as { role?: string } | null)?.role) || null;
}

export async function denetimKaydiYaz(admin: Admin, kayit: {
  kurumId: string; userId: string | null; modul: DenetimModulu; islem: string; hedef?: string | null;
  sonuc: "basarili" | "basarisiz"; onceki?: Record<string, unknown> | null; yeni?: Record<string, unknown> | null; aciklama?: string | null;
}) {
  // Ad okunamazsa kayıt yine yazılır (ekranda üyelikten çözülür); hata günlüğe.
  const ad = kayit.userId ? await aktorAdi(admin, kayit.kurumId, kayit.userId).catch((hata: unknown) => { console.error("[ayar-denetimi] aktör adı okunamadı", kayit.islem, hata instanceof Error ? hata.message : hata); return null; }) : null;
  const { error } = await admin.from("ayar_denetim_kayitlari").insert({
    organization_id: kayit.kurumId,
    aktor_user_id: kayit.userId,
    aktor_adi: ad,
    modul: kayit.modul,
    islem: kayit.islem,
    hedef: kayit.hedef?.slice(0, 300) ?? null,
    sonuc: kayit.sonuc,
    onceki: kayit.onceki ?? null,
    yeni: kayit.yeni ?? null,
    aciklama: kayit.aciklama?.slice(0, 1000) ?? null,
  });
  if (error) console.error("[ayar-denetimi] kayıt yazılamadı", kayit.islem, error.message);
}

export async function denetimliCalistir<T>(
  tanim: { modul: DenetimModulu; islem: string; hedef?: string | null; anlik: Anlik; alanlar?: readonly string[] },
  is: () => Promise<T>,
): Promise<T> {
  const { userId, membership } = await getPanelContext();
  const kurumId = membership.organization_id;
  const admin = createAdminClient();
  if (!admin) {
    console.error("[ayar-denetimi] service_role yok; denetim kaydı yazılmadan devam ediliyor", tanim.islem);
    return is();
  }
  const oku = () => tanim.anlik(admin, kurumId).catch((hata: unknown) => {
    console.error("[ayar-denetimi] anlık görüntü okunamadı", tanim.islem, hata instanceof Error ? hata.message : hata);
    return null;
  });
  const once = await oku();
  const sonrasiniYaz = async () => {
    const sonra = await oku();
    if (!once || !sonra) return;
    const fark = farkCikar(once, sonra, tanim.alanlar);
    if (fark) await denetimKaydiYaz(admin, { kurumId, userId, modul: tanim.modul, islem: tanim.islem, hedef: tanim.hedef, sonuc: "basarili", ...fark });
  };
  try {
    const sonuc = await is();
    await sonrasiniYaz();
    return sonuc;
  } catch (hata) {
    if (nextAkisiMi(hata)) { await sonrasiniYaz(); throw hata; }
    const mesaj = hata instanceof Error ? hata.message : "Bilinmeyen hata";
    await denetimKaydiYaz(admin, { kurumId, userId, modul: tanim.modul, islem: tanim.islem, hedef: tanim.hedef, sonuc: "basarisiz", aciklama: mesaj });
    throw hata;
  }
}

/* ---- Anlık görüntüler ---- */

/** Kurum satırının verilen sütunları. */
export const kurumAnligi = (alanlar: readonly string[]): Anlik => async (admin, kurumId) => {
  const { data, error } = await admin.from("organizations").select(alanlar.join(",")).eq("id", kurumId).maybeSingle();
  if (error) throw new Error(error.message);
  return (data ?? {}) as unknown as Record<string, unknown>;
};

/** Rol tablosu: "rol.anahtar" → değer. */
export const rolTablosuAnligi = (tablo: "role_module_permissions" | "role_capability_permissions"): Anlik => async (admin, kurumId) => {
  const [anahtar, deger] = tablo === "role_module_permissions" ? ["module_key", "can_access"] : ["capability_key", "allowed"];
  const { data, error } = await admin.from(tablo).select(`role,${anahtar},${deger}`).eq("organization_id", kurumId);
  if (error) throw new Error(error.message);
  return Object.fromEntries(((data ?? []) as unknown as Record<string, unknown>[]).map((r) => [`${r.role}.${r[anahtar]}`, r[deger]]));
};

/** Tek kişinin rolü, erişimi ve kişiye özel modül/işlem istisnaları. */
export const kisiYetkiAnligi = (userId: string): Anlik => async (admin, kurumId) => {
  const [uyelik, moduller, yetkiler] = await Promise.all([
    admin.from("organization_memberships").select("role,is_active").eq("organization_id", kurumId).eq("user_id", userId).maybeSingle(),
    admin.from("member_module_permissions").select("module_key,can_access").eq("organization_id", kurumId).eq("user_id", userId),
    admin.from("member_capability_permissions").select("capability_key,allowed").eq("organization_id", kurumId).eq("user_id", userId),
  ]);
  const hata = uyelik.error ?? moduller.error ?? yetkiler.error;
  if (hata) throw new Error(hata.message);
  const u = (uyelik.data ?? {}) as { role?: string; is_active?: boolean };
  return {
    role: u.role ?? null,
    is_active: u.is_active ?? null,
    ...Object.fromEntries(((moduller.data ?? []) as { module_key: string; can_access: boolean }[]).map((r) => [`modul.${r.module_key}`, r.can_access])),
    ...Object.fromEntries(((yetkiler.data ?? []) as { capability_key: string; allowed: boolean }[]).map((r) => [`yetki.${r.capability_key}`, r.allowed])),
  };
};

/*
  Hizmet kataloğu (20261212235711): sıralı liste, her hizmetin varsayılan
  iş akışı ve özel alanları tek düz nesnede — fark yalnızca değişen
  hizmeti/alanı gösterir. Satır yoksa varsayılan liste geçerli (talep
  formuyla aynı kural, lib/hizmet-turleri).
*/
export const hizmetKatalogAnligi: Anlik = async (admin, kurumId) => {
  const [turler, setler, alanlar] = await Promise.all([
    admin.from("organization_service_types").select("turler").eq("organization_id", kurumId).maybeSingle(),
    admin.from("organization_step_template_sets").select("code,name,hizmet_turleri").eq("organization_id", kurumId),
    admin.from("organization_hizmet_alanlari").select("hizmet_adi,etiket,tur,zorunlu,secenekler,sira").eq("organization_id", kurumId).order("sira"),
  ]);
  const hata = turler.error ?? setler.error ?? alanlar.error;
  if (hata) throw new Error(hata.message);
  const liste = hizmetTurleriCoz(turler.data ? (turler.data as { turler: unknown }).turler : null);
  const anlik: Record<string, unknown> = { hizmetler: liste.join(" · ") };
  for (const s of (setler.data ?? []) as { name: string; hizmet_turleri: string[] | null }[])
    for (const h of s.hizmet_turleri ?? []) anlik[`akis.${h}`] = s.name;
  for (const a of (alanlar.data ?? []) as { hizmet_adi: string; etiket: string; tur: string; zorunlu: boolean; secenekler: string[] }[])
    anlik[`alan.${a.hizmet_adi}.${a.etiket}`] = [hizmetAlanTuruAdi(a.tur), a.zorunlu ? "zorunlu" : "isteğe bağlı", a.secenekler.length ? a.secenekler.join("/") : null].filter(Boolean).join(" · ");
  return anlik;
};

/** Bir iş akışının son yayımlanan sürümü: numara, not ve görevler (rol · süre · zorunlu). */
export const akisSurumuAnligi = (setKodu: string): Anlik => async (admin, kurumId) => {
  const [set, surum] = await Promise.all([
    admin.from("organization_step_template_sets").select("name").eq("organization_id", kurumId).eq("code", setKodu).maybeSingle(),
    admin.from("organization_akis_surumleri").select("surum,yayin_notu,adimlar").eq("organization_id", kurumId).eq("set_code", setKodu).order("surum", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const hata = set.error ?? surum.error;
  if (hata) throw new Error(hata.message);
  const v = surum.data as { surum: number; yayin_notu: string | null; adimlar: { title: string; sorumlu_rol: string | null; hedef_sure_gun: number | null; zorunlu: boolean }[] } | null;
  return {
    akis: (set.data as { name?: string } | null)?.name ?? setKodu,
    surum: v?.surum ?? null,
    yayin_notu: v?.yayin_notu ?? null,
    gorevler: v ? v.adimlar.map((a, i) => `${i + 1}. ${a.title}${[sorumluRolAdi(a.sorumlu_rol), a.hedef_sure_gun !== null ? `${a.hedef_sure_gun} gün` : null, a.zorunlu ? "zorunlu" : null].filter(Boolean).map((x) => ` · ${x}`).join("")}`).join(" | ") : null,
  };
};

/*
  Belge şablonları (20261213131748). Yayında fark: sürüm numarası, not ve
  blok sırası ("Logo · Başlık · Koşullar · İmza"); blokların metni kayda
  girmez — uzun ve sürümün kendisinde zaten değişmez olarak duruyor.
*/
export const belgeSablonuSurumAnligi = (sablonId: string): Anlik => async (admin, kurumId) => {
  const [sablon, surum] = await Promise.all([
    admin.from("organization_belge_sablonlari").select("ad,tur").eq("organization_id", kurumId).eq("id", sablonId).maybeSingle(),
    admin.from("organization_belge_sablon_surumleri").select("surum,yayin_notu,bloklar").eq("organization_id", kurumId).eq("sablon_id", sablonId).order("surum", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const hata = sablon.error ?? surum.error;
  if (hata) throw new Error(hata.message);
  const s = sablon.data as { ad: string; tur: SablonTuru } | null;
  const v = surum.data as { surum: number; yayin_notu: string | null; bloklar: { tur: string }[] } | null;
  return {
    sablon: s ? `${sablonTuruAdi(s.tur)} · ${s.ad}` : null,
    surum: v?.surum ?? null,
    yayin_notu: v?.yayin_notu ?? null,
    bloklar: v ? v.bloklar.map((b) => blokAdi(b.tur)).join(" · ") : null,
  };
};

/** Kurumun şablon listesi (oluşturma/silme farkı). */
export const belgeSablonlariAnligi: Anlik = async (admin, kurumId) => {
  const { data, error } = await admin.from("organization_belge_sablonlari").select("ad,tur").eq("organization_id", kurumId).order("created_at");
  if (error) throw new Error(error.message);
  const liste = (data ?? []) as { ad: string; tur: SablonTuru }[];
  return { sablonlar: liste.map((s) => `${sablonTuruAdi(s.tur)}: ${s.ad}`).join(" · ") || null };
};

/** Hizmetlerin varsayılan teklif/sözleşme şablonları: "teklif_sablonu.<hizmet>" → şablon adı. */
export const hizmetBelgeSablonAnligi: Anlik = async (admin, kurumId) => {
  const [baglar, sablonlar] = await Promise.all([
    admin.from("organization_hizmet_belge_sablonlari").select("hizmet_adi,tur,sablon_id").eq("organization_id", kurumId),
    admin.from("organization_belge_sablonlari").select("id,ad").eq("organization_id", kurumId),
  ]);
  const hata = baglar.error ?? sablonlar.error;
  if (hata) throw new Error(hata.message);
  const ad = new Map(((sablonlar.data ?? []) as { id: string; ad: string }[]).map((s) => [s.id, s.ad]));
  return Object.fromEntries(((baglar.data ?? []) as { hizmet_adi: string; tur: SablonTuru; sablon_id: string }[])
    .map((b) => [`${b.tur === "proposal" ? "teklif" : "sozlesme"}_sablonu.${b.hizmet_adi}`, ad.get(b.sablon_id) ?? b.sablon_id]));
};

/** Kayıtta "hedef" olarak yazılacak kişi adı (yoksa e-posta, o da yoksa "Kullanıcı"). */
export async function kisiAdi(userId: string): Promise<string> {
  const admin = createAdminClient();
  const { membership } = await getPanelContext();
  if (!admin || !/^[0-9a-f-]{36}$/i.test(userId)) return "Kullanıcı";
  const ad = await aktorAdi(admin, membership.organization_id, userId).catch(() => null);
  return ad || "Kullanıcı";
}
