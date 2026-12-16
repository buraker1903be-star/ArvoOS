import "server-only";
import type { getPanelContext } from "@/lib/panel-context";
import { istanbulDateTime, todayInIstanbul } from "@/lib/istanbul-date";
import type { OturumSatiri } from "@/lib/personel-oturumlari";
import { formatPersonName } from "@/lib/format-name";
import { roleNames } from "../role-names";

/*
  PERSONEL OTURUMLARI VERİSİNİN TEK OKUMA YOLU (16.12.2026).

  Personel Oturumları ekranı ve üst çubuktaki çevrimiçi ekip aynı
  satırları, aynı ekip listesini okur. İkisi ayrı yazılsaydı üst çubuk
  "3 kişi çevrimiçi" derken ekran "Oturum açık 2" diyebilirdi; eskiden
  üst çubuk user_presence'tan (kendini gizleyen düşülmüş) okuyordu ve
  tam olarak böyle ayrışıyordu.
*/

type Supabase = Awaited<ReturnType<typeof getPanelContext>>["supabase"];
type Uye = { user_id: string; role: string };
type Calisan = { user_id: string | null; full_name: string; job_title: string | null; employment_status: string };

export type EkipKisisi = { id: string; ad: string; unvan: string | null };

const SAYFA = 1000;

export const saatYaz = (d: Date | null) => istanbulDateTime(d, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const tarihSaatYaz = (d: Date | null, bugunAnahtari: string) => {
  if (!d) return "—";
  return todayInIstanbul(d) === bugunAnahtari ? `Bugün ${saatYaz(d)}` : istanbulDateTime(d, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
};

/*
  Ham satırlar sayfa sayfa (1000) okunur: süre bir TOPLAM, PostgREST'in
  satır tavanına çarpan tek sorgu onu sessizce eksik gösterirdi
  (AGENTS.md → Rakam denetimi). Kurum kapsamı AÇIKÇA (organization_id) —
  RLS'e ek olarak; birden fazla kurumu olan kişi yalnız bu çalışma
  alanının kayıtlarını görür.
*/
export async function oturumlariOku(supabase: Supabase, org: string, alt: Date, ust: Date) {
  const satirlar: OturumSatiri[] = [];
  for (let bas = 0; ; bas += SAYFA) {
    /*
      Aralığa DOKUNAN her oturum: girişi aralığın sonundan önce, ve son
      sinyali ya da çıkışı aralığın başından sonra. Dünden açık kalan
      oturum da bugüne girer.
    */
    const { data, error } = await supabase
      .from("user_session_logs")
      .select("id,user_id,login_at,last_seen_at,logout_at,logout_reason,user_agent")
      .eq("organization_id", org)
      .lt("login_at", ust.toISOString())
      .or(`last_seen_at.gte.${alt.toISOString()},logout_at.gte.${alt.toISOString()}`)
      .order("login_at", { ascending: false })
      .order("id")
      .range(bas, bas + SAYFA - 1);
    if (error) throw new Error("Oturum kayıtları okunamadı: " + error.message);
    satirlar.push(...((data ?? []) as OturumSatiri[]));
    if (!data || data.length < SAYFA) return satirlar;
  }
}

/*
  EKİP LİSTESİ ÜÇ KAYNAKTAN. Üyelik tablosunun RLS'i Kurum Sahibi ve
  Yönetici (admin) dışındakilere yalnızca KENDİ satırını okutuyor: bu
  yetki verilen Yönetici (manager) eskiden ekranda yalnız kendini
  görüyordu (16.12.2026 kabulü). Liste: okunabilen aktif üyelikler +
  panel hesabı olan çalışan personel (aktif/izinli) + dönemde oturumu
  olan herkes. Rol, üyelik okunabiliyorsa oradan.
*/
export async function ekipOku(supabase: Supabase, org: string, oturumlar: readonly OturumSatiri[]): Promise<EkipKisisi[]> {
  const [{ data: uyeVeri, error: uyeHata }, { data: calisanVeri, error: calisanHata }] = await Promise.all([
    supabase.from("organization_memberships").select("user_id,role").eq("organization_id", org).eq("is_active", true),
    supabase.from("hr_employees").select("user_id,full_name,job_title,employment_status").eq("organization_id", org).not("user_id", "is", null),
  ]);
  if (uyeHata) throw new Error("Panel üyelikleri okunamadı: " + uyeHata.message);
  if (calisanHata) throw new Error("Personel kayıtları okunamadı: " + calisanHata.message);
  const calisanlar = (calisanVeri ?? []) as Calisan[];
  const calisan = new Map(calisanlar.map((c) => [c.user_id!, c]));
  const rolu = new Map(((uyeVeri ?? []) as Uye[]).map((u) => [u.user_id, u.role]));
  const kimlikler = new Set<string>([
    ...rolu.keys(),
    ...calisanlar.filter((c) => c.employment_status === "active" || c.employment_status === "on_leave").map((c) => c.user_id!),
    ...oturumlar.map((o) => o.user_id),
  ]);
  /* Personel kaydı olmayan üye (ör. sonradan davet edilmiş Yönetici) için ad profilden. */
  const adsiz = [...kimlikler].filter((id) => !calisan.has(id));
  const { data: profilVeri, error: profilHata } = adsiz.length
    ? await supabase.from("profiles").select("id,full_name").in("id", adsiz)
    : { data: [] as { id: string; full_name: string | null }[], error: null };
  // hata-tamam: profil adı yalnızca görüntü; okunamazsa satır "Adı personel kaydında yok" yazar, sayılar etkilenmez.
  if (profilHata) console.error("[oturumlar] profil adları okunamadı", profilHata.message);
  const profilAdi = new Map(((profilVeri ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p.full_name]));
  return [...kimlikler].map((id) => {
    const c = calisan.get(id);
    const rol = rolu.get(id) ?? "";
    return {
      id,
      // Ad ne personel kaydında ne profilde: Yetkilendirme ekranıyla aynı cümle, altında rolü (aynı adsız iki kişi ayırt edilsin).
      ad: formatPersonName(c?.full_name ?? profilAdi.get(id) ?? "") || "Adı personel kaydında yok",
      unvan: c?.job_title ?? roleNames[rol] ?? null,
    };
  });
}

/** Kişi kimliğine göre oturum satırları. */
export function kisiyeGore(oturumlar: readonly OturumSatiri[]) {
  const m = new Map<string, OturumSatiri[]>();
  for (const s of oturumlar) m.set(s.user_id, [...(m.get(s.user_id) ?? []), s]);
  return m;
}
