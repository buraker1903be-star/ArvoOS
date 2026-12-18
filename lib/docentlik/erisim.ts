import "server-only";
import { denemeSetiMi } from "./deneme-seti";
import { onHesapAdaylari, puansizNedeni } from "./set-secimi";
import { notFound } from "next/navigation";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import type { KriterKurallari, KriterSeti } from "./puan";
import { kurallariDenetle } from "./puan";
import { kurallarinKaynaklari } from "./kaynak-denetimi";
import type { OnHesapSeti } from "./on-hesap";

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

export const OZET_SUTUNLARI = "id,aday_ad,temel_alan,donem,teslim_at,kriter_durumu,on_puan,uzman_puan,uzman_ad,deneme,teslim";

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
  tur: "resmi" | "demo"; donem_belgesi_url: string | null;
  kaynak_adi: string | null; kaynak_url: string | null; kaynak_tarihi: string | null;
  dogrulayan_ad: string | null; dogrulama_at: string | null; dogrulama_notu: string | null; created_at: string;
  /** Kural kural uzman incelemesi (20261214201205): yer → karar. Okurken lib/docentlik/kriter-durumu → incelemeleriOku. */
  kural_incelemeleri: unknown;
  /* PDF'ten taslak (20261215090859): tablo no, PDF özeti, dönemin nereden geldiği, önceki dönem seti, personelin gönderimi, uzman düzeltmeleri. */
  tablo_no: number | null; kaynak_sha256: string | null; donem_durumu: "pdf" | "dogrulanacak" | "dogrulandi" | null; donem_kaniti: unknown;
  onceki_set_id: string | null; incelemeye_gonderildi_at: string | null; incelemeye_gonderen_ad: string | null; duzeltmeler: unknown;
};
export const KRITER_SUTUNLARI = "id,temel_alan,donem,surum,ad,kurallar,durum,tur,donem_belgesi_url,kaynak_adi,kaynak_url,kaynak_tarihi,dogrulayan_ad,dogrulama_at,dogrulama_notu,created_at,kural_incelemeleri,tablo_no,kaynak_sha256,donem_durumu,donem_kaniti,onceki_set_id,incelemeye_gonderildi_at,incelemeye_gonderen_ad,duzeltmeler";

/* Demo setin ekrandaki adı: örnek tablo hiçbir yerde resmî kriter gibi görünmesin. */
export const DEMO_ETIKETI = "Demo · Resmî doğrulama bekliyor";

function setiOku(s: KriterSetiSatiri): KriterSeti | null {
  const { kurallar, hatalar } = kurallariDenetle(s.kurallar);
  if (!kurallar) {
    console.error(`[docentlik] kriter seti ${s.id} kuralları bozuk:`, hatalar.join(" "));
    return null;
  }
  return { id: s.id, ad: s.ad, surum: s.surum, temel_alan: s.temel_alan, donem: s.donem, kurallar: kurallar as KriterKurallari };
}

/*
  Alan + dönem için yetkili uzmanın ONAYLADIĞI resmî set. Yoksa null
  ("Kriter doğrulaması bekleniyor"). Set var ama kuralları bozuksa da null
  döner ve sebep günlüğe yazılır: bozuk bir setle hesaplanan puan sıfır ya
  da eksik çıkar ve doğru gibi görünürdü.
*/
export async function dogrulanmisKriterSeti(supabase: Supabase, kurumId: string, temelAlan: string, donem: string): Promise<KriterSeti | null> {
  const { data, error } = await supabase.from("docentlik_kriter_setleri").select(KRITER_SUTUNLARI)
    .eq("organization_id", kurumId).eq("temel_alan", temelAlan).eq("donem", donem).eq("tur", "resmi").eq("durum", "dogrulandi").maybeSingle();
  if (error) throw new Error("Kriter seti okunamadı: " + error.message);
  // Deneme seti (başka dönemin tablosu) gerçek adayı puanlamaz; veritabanı onayı da puanlamayı da reddeder, bu ikinci kapı.
  if (data && denemeSetiMi(data as KriterSetiSatiri)) return null;
  return data ? setiOku(data as KriterSetiSatiri) : null;
}

/*
  Teslimde hangi setle puanlanacak (13.12.2026). Eskiden doğrulanmış her
  set kullanılıyordu ve önizlemenin örnek seti "doğrulanmış" tohumlandığı
  için gerçek adaya da puan veriyordu. Artık:
    - gerçek form → yalnızca onaylı resmî set, yoksa null (bekleniyor);
    - deneme formu → onaylı resmî set varsa o, yoksa alanın + dönemin
      SON demo seti ("demo" sonucu; veritabanı da yalnızca deneme formunda
      kabul eder).
*/
export async function puanlamaSeti(supabase: Supabase, kurumId: string, temelAlan: string, donem: string, deneme: boolean): Promise<{ set: KriterSeti; demo: boolean; onHesap: OnHesapSeti | null } | null> {
  const resmi = await dogrulanmisKriterSeti(supabase, kurumId, temelAlan, donem);
  if (resmi) return { set: resmi, demo: false, onHesap: null };
  /* 15.12.2026: onaylı set yoksa PDF'ten çıkarılmış taslakla ön hesaplama (deneme formunda da demo tablodan önce: gerçek PDF'in kuralları örnek tablodan iyidir). */
  const on = await onHesapSeti(supabase, kurumId, temelAlan, donem);
  if (on) return { set: on, demo: false, onHesap: on };
  if (!deneme) return null;
  const { data, error } = await supabase.from("docentlik_kriter_setleri").select(KRITER_SUTUNLARI)
    .eq("organization_id", kurumId).eq("temel_alan", temelAlan).eq("donem", donem).eq("tur", "demo").eq("durum", "taslak")
    .order("surum", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error("Demo kriter seti okunamadı: " + error.message);
  const set = data ? setiOku(data as KriterSetiSatiri) : null;
  return set ? { set, demo: true, onHesap: null } : null;
}

/*
  OTOMATİK ÖN HESAPLAMA SETİ (15.12.2026, 20261215103927). Alanın onaylı
  seti yoksa sırayla:
    1. aynı dönemin PDF'ten çıkarılmış taslağı (en yüksek sürüm),
    2. başka dönemin onaylı seti (en yeni dönem) — sonuç "İnceleme gerekli",
    3. başka dönemin PDF taslağı (en yeni dönem, en yüksek sürüm) — aynı.
  Elle girilmiş eski taslak (kaynak_sha256 yok) ve demo setler girmez.
  Şema denetiminden geçmeyen set atlanır (setiOku nedenini günlüğe yazar);
  okuma düşerse fırlatır: "set yok" demek adayı yanlışlıkla bekletirdi.
*/
export async function onHesapSeti(supabase: Supabase, kurumId: string, temelAlan: string, donem: string): Promise<OnHesapSeti | null> {
  const r = await onHesapSetiVeNedeni(supabase, kurumId, temelAlan, donem);
  return "set" in r ? r.set : null;
}

/* Seçim kuralı ve "neden yok" cümlesi tek yerde: lib/docentlik/set-secimi.ts (16.12.2026). */
export async function onHesapSetiVeNedeni(supabase: Supabase, kurumId: string, temelAlan: string, donem: string): Promise<{ set: OnHesapSeti } | { neden: string }> {
  const { data, error } = await supabase.from("docentlik_kriter_setleri").select(KRITER_SUTUNLARI)
    .eq("organization_id", kurumId).eq("temel_alan", temelAlan).eq("tur", "resmi").in("durum", ["taslak", "dogrulandi"]);
  if (error) throw new Error("Ön hesaplama kriter seti okunamadı: " + error.message);
  const satirlar = (data ?? []) as KriterSetiSatiri[];
  for (const s of onHesapAdaylari(satirlar, temelAlan, donem)) {
    const set = setiOku(s);
    if (set) return { set: { ...set, durum: s.durum === "dogrulandi" ? "dogrulandi" : "taslak", donem_durumu: s.donem_durumu } };
  }
  return { neden: puansizNedeni(satirlar, temelAlan, donem) ?? `${temelAlan} kriter setinin kuralları okunamadı` };
}

/** Setin kural kaynaklarının yüklenmiş PDF metinleri (ön hesaplamada kaynak denetimi için). */
export async function setinBelgeleri(supabase: Supabase, kurumId: string, k: KriterKurallari): Promise<KriterBelgesi[]> {
  return kriterBelgeleri(supabase, kurumId, kurallarinKaynaklari(k).map((y) => y.kaynak?.url ?? "").filter(Boolean));
}

export type KriterUzmani = { user_id: string; uzman_ad: string | null; atayan_ad: string | null; created_at: string };

/*
  Kriter onay uzmanları (14.12.2026, 20261214060010): onayı ROL değil
  açık atama verir. Eskiden owner/admin/manager olan herkes onaylayabiliyordu.
  Okuma düşerse fırlatır: "kimse atanmamış" sanılıp onay düğmesi gizlenmesi
  bir şey, atanmış biri varken "atanmamış" yazmak başka bir yanlış.
*/
export async function kriterUzmanlari(supabase: Supabase, kurumId: string): Promise<KriterUzmani[]> {
  const { data, error } = await supabase.from("docentlik_kriter_uzmanlari").select("user_id,uzman_ad,atayan_ad,created_at")
    .eq("organization_id", kurumId).order("created_at");
  if (error) throw new Error("Kriter onay uzmanları okunamadı: " + error.message);
  return (data ?? []) as KriterUzmani[];
}

export type KriterBelgesi = { url: string; ad: string; sha256: string; sayfalar: string[]; created_at: string };
/*
  Yüklenen ÜAK PDF'lerinin sayfa metni (14.12.2026, 20261214095849): kural
  kaynaklarının denetimi bu metinle yapılır. Adres başına EN SON yüklenen
  belge (veritabanının alıntı denetimi de böyle seçer; iki taraf aynı
  belgeye bakmazsa ekran "tamam" deyip onay reddedilebilirdi). Okuma
  düşerse fırlatır: "PDF yüklenmedi" demek yanlış bir yönlendirme olurdu.
*/
export async function kriterBelgeleri(supabase: Supabase, kurumId: string, urller: string[]): Promise<KriterBelgesi[]> {
  const tekil = [...new Set(urller)].filter(Boolean);
  if (!tekil.length) return [];
  const { data, error } = await supabase.from("docentlik_kriter_belgeleri").select("url,ad,sha256,sayfalar,created_at")
    .eq("organization_id", kurumId).in("url", tekil).order("created_at", { ascending: false });
  if (error) throw new Error("Kriter belgeleri okunamadı: " + error.message);
  const son = new Map<string, KriterBelgesi>();
  for (const b of (data ?? []) as KriterBelgesi[]) if (!son.has(b.url)) son.set(b.url, b);
  return [...son.values()];
}

/*
  KURUMUN KVKK AYDINLATMA METNİ (14.12.2026, 20261214175317). Panel sekmesi
  ve bağlantı oluşturma kapısı aynı okumayı kullanır: onaysız metinle
  bağlantı açılırsa aday "Form henüz yayımlanmadı" ekranına düşer; satışçıya
  bunu bağlantıyı AÇARKEN söylemek, adaydan dönen şikâyetle öğrenmekten iyi.
  Okuma düşerse fırlatılır — "metin yok" diye okumak kurumu boş bir formla
  yanıltır (AGENTS.md → Engelin sorgusu hata yutmaz).
*/
export type AydinlatmaAyari = {
  metin: unknown; acikRiza: string | null; surum: number;
  kaydedenAd: string | null; kayitAt: string | null;
  onayAt: string | null; onaylayanAd: string | null;
};
export async function aydinlatmaAyari(supabase: Supabase, kurumId: string): Promise<AydinlatmaAyari> {
  const { data, error } = await supabase.from("docentlik_kurum_ayarlari")
    .select("aydinlatma,acik_riza_metni,aydinlatma_surum,aydinlatma_kaydeden_ad,aydinlatma_kayit_at,aydinlatma_onay_at,aydinlatma_onaylayan_ad")
    .eq("organization_id", kurumId).maybeSingle();
  if (error) throw new Error("Aydınlatma metni okunamadı: " + error.message);
  const s = (data ?? {}) as Record<string, unknown>;
  return {
    metin: s.aydinlatma ?? null,
    acikRiza: (s.acik_riza_metni as string | null) ?? null,
    surum: Number(s.aydinlatma_surum ?? 0),
    kaydedenAd: (s.aydinlatma_kaydeden_ad as string | null) ?? null,
    kayitAt: (s.aydinlatma_kayit_at as string | null) ?? null,
    onayAt: (s.aydinlatma_onay_at as string | null) ?? null,
    onaylayanAd: (s.aydinlatma_onaylayan_ad as string | null) ?? null,
  };
}
