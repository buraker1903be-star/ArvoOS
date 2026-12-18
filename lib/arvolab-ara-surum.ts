import "server-only";
import { araPaylasimIstemcisi as arvolabClient } from "@/lib/arvolab-ara-istemci";
import { createAdminClient } from "@/lib/supabase/admin";

/*
  ArvoOS işi ↔ ArvoLab çalışması ve müşteriye yorumlu ara paylaşım
  (14.12.2026, ArvoLab migration 20261214083132).

  Bütün çağrılar ArvoLab'ın service_role anahtarıyla; ArvoLab tarafındaki
  işlevler kurum kimliğini ayrıca doğruluyor. Bu dosya YETKİ DENETLEMEZ:
  çağıran (iş sayfası işlemleri, takip portalı) işe erişimi kendisi
  doğrulamış olmalı.

  Hata çevirisi: ArvoLab'ın kendi Türkçe mesajları (ör. "Paylaşılacak metin
  yok") kullanıcıya olduğu gibi gösterilir; tanınmayan hata genel bir
  cümleye dönüşür ve ayrıntısı günlüğe yazılır.
*/

export type AraSurumYorumu = {
  id: string;
  paylasim_id: string;
  alinti: string;
  metin: string;
  yazan: string | null;
  created_at: string;
  etkin: boolean;
};

export type AraSurumPersonel = {
  calisma_id: string;
  baslik: string;
  canli_kelime: number;
  canli_guncellendi: string | null;
  canli_degisti: boolean;
  paylasim: { id: string; created_at: string; paylasan: string | null; kelime: number } | null;
  yorumlar: AraSurumYorumu[];
};

export type AraSurumMusteri = {
  calisma_id: string;
  paylasim: { id: string; created_at: string; content: unknown; kelime: number } | null;
  yorumlar: AraSurumYorumu[];
};

const BILINEN = [
  "Paylaşılacak metin yok",
  "Bu iş için ArvoLab çalışması yok",
  "artık paylaşımda değil",
  "paylaşılan sürümde bulunamadı",
  "Yorum için metinden",
  "Yorum 1–2000",
  "çok fazla yorum",
  "ArvoLab hesabı bulunamadı",
  "ArvoLab'a yansıtılmamış",
  "başka bir kuruma bağlı",
  "en az 3 karakter",
  "Kaydedilecek metin yok",
  "sürüm bu işin",
];

function hataMetni(baglam: string, error: { message: string; code?: string }, genel: string) {
  const bilinen = BILINEN.find((m) => error.message.includes(m));
  if (!bilinen) console.error(`[arvolab] ${baglam}`, { code: error.code, message: error.message });
  return bilinen ? error.message : genel;
}

type Sonuc<T> = { ok: true; veri: T } | { ok: false; hata: string };
const kapali = { ok: false as const, hata: "ArvoLab bağlantısı yapılandırılmamış." };

/**
 * Açan kişinin ArvoLab hesabı yoksa açar (çalışmanın sahibi o olacak).
 * Zaten varsa Supabase "already registered" der; beklenen durum.
 * email_confirm: true — kimliği ArvoOS oturumu doğrulamış durumda.
 */
async function hesabiHazirla(email: string): Promise<string | null> {
  const lab = arvolabClient();
  if (!lab) return kapali.hata;
  const { error } = await lab.auth.admin.createUser({ email, email_confirm: true });
  if (error && !/already|registered|exists/i.test(error.message)) {
    console.error("[arvolab] hesap açılamadı", error.message);
    return "ArvoLab hesabı açılamadı.";
  }
  return null;
}

export async function calismaAc(organizationId: string, isId: string, baslik: string, sahipEposta: string): Promise<Sonuc<{ projectId: string; yeni: boolean }>> {
  const lab = arvolabClient();
  if (!lab) return kapali;
  const temiz = sahipEposta.trim().toLocaleLowerCase("tr-TR");
  const hesapHatasi = await hesabiHazirla(temiz);
  if (hesapHatasi) return { ok: false, hata: hesapHatasi };
  const { data, error } = await lab.rpc("arvoos_calisma_ac", {
    p_organization_id: organizationId, p_is_id: isId, p_baslik: baslik, p_sahip_eposta: temiz,
  });
  if (error) return { ok: false, hata: hataMetni("çalışma açılamadı", error, "ArvoLab çalışması açılamadı.") };
  const satir = (Array.isArray(data) ? data[0] : data) as { project_id: string; yeni: boolean } | null;
  if (!satir?.project_id) return { ok: false, hata: "ArvoLab çalışması açılamadı." };
  return { ok: true, veri: { projectId: satir.project_id, yeni: Boolean(satir.yeni) } };
}

export async function araSurumPaylas(organizationId: string, isId: string, paylasan: string): Promise<Sonuc<{ kelime: number }>> {
  const lab = arvolabClient();
  if (!lab) return kapali;
  const { data, error } = await lab.rpc("arvoos_ara_surum_paylas", { p_organization_id: organizationId, p_is_id: isId, p_paylasan: paylasan });
  if (error) return { ok: false, hata: hataMetni("ara sürüm paylaşılamadı", error, "Ara sürüm paylaşılamadı.") };
  const satir = (Array.isArray(data) ? data[0] : data) as { kelime: number } | null;
  return { ok: true, veri: { kelime: Number(satir?.kelime ?? 0) } };
}

export async function araSurumKaldir(organizationId: string, isId: string): Promise<Sonuc<number>> {
  const lab = arvolabClient();
  if (!lab) return kapali;
  const { data, error } = await lab.rpc("arvoos_ara_surum_kaldir", { p_organization_id: organizationId, p_is_id: isId });
  if (error) return { ok: false, hata: hataMetni("paylaşım kaldırılamadı", error, "Paylaşım kaldırılamadı.") };
  return { ok: true, veri: Number(data ?? 0) };
}

/** Personel kipi: canlı metin dönmez, yalnızca "paylaşılandan sonra değişti mi". null → çalışma yok. */
export async function araSurumPersonel(organizationId: string, isId: string): Promise<Sonuc<AraSurumPersonel | null>> {
  const lab = arvolabClient();
  if (!lab) return kapali;
  const { data, error } = await lab.rpc("arvoos_ara_surum", { p_organization_id: organizationId, p_is_id: isId, p_musteri: false });
  if (error) return { ok: false, hata: hataMetni("ara sürüm durumu okunamadı", error, "ArvoLab çalışması okunamadı.") };
  return { ok: true, veri: (data ?? null) as AraSurumPersonel | null };
}

/** Müşteri kipi: yalnızca etkin paylaşımın donmuş içeriği ve ona yazılmış yorumlar. */
export async function araSurumMusteri(organizationId: string, isId: string): Promise<Sonuc<AraSurumMusteri | null>> {
  const lab = arvolabClient();
  if (!lab) return kapali;
  const { data, error } = await lab.rpc("arvoos_ara_surum", { p_organization_id: organizationId, p_is_id: isId, p_musteri: true });
  if (error) return { ok: false, hata: hataMetni("müşteri ara sürümü okunamadı", error, "Ara sürüm okunamadı.") };
  return { ok: true, veri: (data ?? null) as AraSurumMusteri | null };
}

export async function araSurumYorumla(organizationId: string, isId: string, paylasimId: string, alinti: string, metin: string, yazan: string | null): Promise<Sonuc<string>> {
  const lab = arvolabClient();
  if (!lab) return kapali;
  const { data, error } = await lab.rpc("arvoos_ara_surum_yorumla", {
    p_organization_id: organizationId, p_is_id: isId, p_paylasim: paylasimId, p_alinti: alinti, p_metin: metin, p_yazan: yazan,
  });
  if (error) return { ok: false, hata: hataMetni("müşteri yorumu kaydedilemedi", error, "Yorumunuz kaydedilemedi, lütfen tekrar deneyin.") };
  return { ok: true, veri: String(data) };
}

/*
  TESLİM PAKETİ SÜRÜMLERİ (14.12.2026, ArvoLab migration 20261214142451).
  Paket seçilen sürümden üretilir; liste paylaşılan sürümü ve canlı metnin
  son sürümden sonra değişip değişmediğini de söyler.
*/
export type TeslimSurumOzeti = { id: string; created_at: string; tur: string; etiket: string | null; kelime: number; paylasimda: boolean; ayarli: boolean };
export type TeslimSurumleri = {
  calisma_id: string;
  baslik: string;
  canli_kelime: number;
  canli_guncellendi: string | null;
  canli_bos: boolean;
  canli_kaydedilmedi: boolean;
  surumler: TeslimSurumOzeti[];
};
export type TeslimSurumIcerigi = { id: string; created_at: string; tur: string; etiket: string | null; kelime: number; baslik: string; content: unknown; settings: unknown };

/** null → çalışma yok. */
export async function teslimSurumleri(organizationId: string, isId: string): Promise<Sonuc<TeslimSurumleri | null>> {
  const lab = arvolabClient();
  if (!lab) return kapali;
  const { data, error } = await lab.rpc("arvoos_surumler", { p_organization_id: organizationId, p_is_id: isId });
  if (error) return { ok: false, hata: hataMetni("sürümler okunamadı", error, "ArvoLab sürümleri okunamadı.") };
  return { ok: true, veri: (data ?? null) as TeslimSurumleri | null };
}

export async function teslimSurumIcerigi(organizationId: string, isId: string, surumId: string): Promise<Sonuc<TeslimSurumIcerigi>> {
  const lab = arvolabClient();
  if (!lab) return kapali;
  const { data, error } = await lab.rpc("arvoos_surum_icerigi", { p_organization_id: organizationId, p_is_id: isId, p_surum: surumId });
  if (error) return { ok: false, hata: hataMetni("sürüm içeriği okunamadı", error, "Seçilen sürüm okunamadı.") };
  if (!data) return { ok: false, hata: "Seçilen sürüm okunamadı." };
  return { ok: true, veri: data as TeslimSurumIcerigi };
}

/** Güncel metni "Teslim için kaydedildi" sürümü yapar; son sürümle aynıysa onu döndürür (yeni: false). */
export async function teslimSurumuKaydet(organizationId: string, isId: string): Promise<Sonuc<{ surumId: string; yeni: boolean }>> {
  const lab = arvolabClient();
  if (!lab) return kapali;
  const { data, error } = await lab.rpc("arvoos_surum_kaydet", { p_organization_id: organizationId, p_is_id: isId });
  if (error) return { ok: false, hata: hataMetni("sürüm kaydedilemedi", error, "Güncel metin sürüm olarak kaydedilemedi.") };
  const satir = (Array.isArray(data) ? data[0] : data) as { surum_id: string; yeni: boolean } | null;
  if (!satir?.surum_id) return { ok: false, hata: "Güncel metin sürüm olarak kaydedilemedi." };
  return { ok: true, veri: { surumId: satir.surum_id, yeni: Boolean(satir.yeni) } };
}

const ACIK_LISANSLAR = new Set(["active", "trialing", "past_due"]);

/**
 * Kurumun ArvoLab lisansı açık mı. Okunamazsa FIRLATIR: "kapalı" demek
 * düğmeyi sessizce gizler, "açık" demek lisanssız kuruma çalışma açtırır.
 */
export async function arvolabLisansiAcik(organizationId: string): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) throw new Error("ArvoLab lisansı okunamadı: yönetici istemcisi yok.");
  const { data, error } = await admin.from("organization_product_licenses").select("status")
    .eq("organization_id", organizationId).eq("product", "arvolab").maybeSingle();
  if (error) throw new Error("ArvoLab lisansı okunamadı: " + error.message);
  return ACIK_LISANSLAR.has(data?.status ?? "inactive");
}
