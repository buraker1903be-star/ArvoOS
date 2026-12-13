import "server-only";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import type { KriterKurallari, KriterSeti } from "./puan";
import { kurallariDenetle } from "./puan";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { DocentlikOzetVerisi } from "@/app/panel/components/docentlik-ozeti";

/* Panelin oturum istemcisi ya da aday kapısının yönetici istemcisi. */
type Supabase = SupabaseClient;

/*
  DOÇENTLİK HESAPLAYICISI KURUMDA AÇIK MI (13.12.2026). İlk aşamada
  yalnızca AkademikMerkez (docentlik_kurum_ayarlari, platform yazar).

  Okuma düşerse "kapalı" döner ve sebep günlüğe yazılır: panel kabuğunun
  her sayfada çağırdığı bir okumanın düşmesi bütün paneli düşürmemeli.
  Migration canlıya uygulanmadan önce tablo yok; o durumda uygulama
  penceresinde görünmez, adresi de 404 verir.
*/
export async function docentlikAcikMi(supabase: Supabase, kurumId: string): Promise<boolean> {
  const { data, error } = await supabase.from("docentlik_kurum_ayarlari").select("acik").eq("organization_id", kurumId).maybeSingle();
  if (error) {
    // Tablo yoksa (migration henüz uygulanmadı) bu beklenen bir hâl: panel
    // kabuğu bunu HER sayfada soruyor ve günlüğü her istekte aynı satırla
    // doldurmak gerçek hataları gömerdi. Başka her hata yazılır.
    if (error.code !== "PGRST205" && error.code !== "42P01") console.error("[docentlik] kurum ayarı okunamadı:", error.message);
    return false;
  }
  return Boolean((data as { acik: boolean } | null)?.acik);
}

export const OZET_SUTUNLARI = "id,aday_ad,temel_alan,donem,teslim_at,kriter_durumu,on_puan,uzman_puan,uzman_ad";

/*
  Talebin SON teslim edilmiş doçentlik formu (13.12.2026): talep detayı ve
  Operasyona aktar çekmecesi aynı özeti gösterir. RLS talebi görebilene
  açar; kurumda kapalıysa okuma yapılmaz. Okuma düşerse sebep günlüğe
  yazılır ve özet çizilmez: özet karar veren bir sayı değil, devri ya da
  talebi engellemesi gerekmiyor. Ama "form yok" diye de yazılmaz —
  çağıran null'u "gösterme" diye okur, "teslim yok" diye değil.
*/
export async function talepDocentlikOzeti(supabase: Supabase, kurumId: string, talepId: string, acik?: boolean): Promise<DocentlikOzetVerisi | null> {
  // Çağıran açık olduğunu zaten sorduysa (talep detayı) ikinci kez sorulmaz.
  if (!(acik ?? (await docentlikAcikMi(supabase, kurumId)))) return null;
  const { data, error } = await supabase.from("docentlik_formlari").select(OZET_SUTUNLARI)
    .eq("organization_id", kurumId).eq("opportunity_id", talepId).not("teslim_at", "is", null)
    .order("teslim_at", { ascending: false }).limit(1).maybeSingle();
  if (error) {
    console.error("[docentlik] talep özeti okunamadı:", error.message);
    return null;
  }
  return (data as DocentlikOzetVerisi | null) ?? null;
}

/*
  Sayfa ve işlem kapısı: CRM modülü + kurumda açık + yetenek. Yetki üç
  yerde (AGENTS.md): burada, RLS'te (talebi görebilen) ve uygulama
  penceresinde (yalnızca yetkiliye görünür). Kapalıysa adres yokmuş gibi
  404 — hesaplayıcının varlığı başka kurumlara sızmasın.
*/
export async function docentlikBaglami(yetenek: "crm.docentlik.kullan" | "crm.docentlik.uzman" | "crm.docentlik.kriter" = "crm.docentlik.kullan") {
  const context = await getPanelContext();
  if (!context.modules.some((m) => m.code === "crm")) notFound();
  assertModuleKeyAccess(context.membership.role, "crm", context.hiddenModuleKeys);
  if (!context.izin(yetenek)) notFound();
  if (!(await docentlikAcikMi(context.supabase, context.membership.organization_id))) notFound();
  return context;
}

export type KriterSetiSatiri = {
  id: string; temel_alan: string; donem: string; surum: number; ad: string; kurallar: unknown; durum: "taslak" | "dogrulandi" | "geri_cekildi";
  kaynak_adi: string | null; kaynak_url: string | null; kaynak_tarihi: string | null;
  dogrulayan_ad: string | null; dogrulama_at: string | null; dogrulama_notu: string | null; created_at: string;
};
export const KRITER_SUTUNLARI = "id,temel_alan,donem,surum,ad,kurallar,durum,kaynak_adi,kaynak_url,kaynak_tarihi,dogrulayan_ad,dogrulama_at,dogrulama_notu,created_at";

/*
  Alan + dönem için DOĞRULANMIŞ set. Yoksa null ("Kriter doğrulaması
  bekleniyor"). Set var ama kuralları bozuksa da null döner ve sebep
  günlüğe yazılır: bozuk bir setle hesaplanan puan sıfır ya da eksik
  çıkar ve doğru gibi görünürdü.
*/
export async function dogrulanmisKriterSeti(supabase: Supabase, kurumId: string, temelAlan: string, donem: string): Promise<KriterSeti | null> {
  const { data, error } = await supabase.from("docentlik_kriter_setleri").select(KRITER_SUTUNLARI)
    .eq("organization_id", kurumId).eq("temel_alan", temelAlan).eq("donem", donem).eq("durum", "dogrulandi").maybeSingle();
  if (error) throw new Error("Kriter seti okunamadı: " + error.message);
  if (!data) return null;
  const s = data as KriterSetiSatiri;
  const { kurallar, hatalar } = kurallariDenetle(s.kurallar);
  if (!kurallar) {
    console.error(`[docentlik] doğrulanmış kriter seti ${s.id} kuralları bozuk:`, hatalar.join(" "));
    return null;
  }
  return { id: s.id, ad: s.ad, surum: s.surum, temel_alan: s.temel_alan, donem: s.donem, kurallar: kurallar as KriterKurallari };
}
