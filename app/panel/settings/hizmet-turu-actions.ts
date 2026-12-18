"use server";

import { revalidatePath } from "next/cache";
import { runPanelAction } from "@/lib/panel-action";
import { getPanelContext } from "@/lib/panel-context";
import { assertYetki } from "@/lib/yetkiler";
import { hizmetTurleriCoz, turEkle, turuAdlandir, turuSil, turuTasi, type Sonuc } from "@/lib/hizmet-turleri";
import { alanTanimiDenetle } from "@/lib/is-akisi";
import { denetimliCalistir, hizmetKatalogAnligi } from "@/lib/ayar-denetimi-sunucu";

/*
  HİZMET KATALOĞU İŞLEMLERİ. Kural saf modüllerde (lib/hizmet-turleri,
  lib/is-akisi); burada yalnızca yetki, okuma ve yazma. Yetki üç yerde:
  RLS (owner/admin, 20261012110702 + 20261212235711), burada
  settings.hizmet_turu.yonet ve ekranda düğmeleri gizleme.

  Denetim (12.12.2026): her değişiklik denetimliCalistir ile
  ayar_denetim_kayitlari'na yazılır (modül "Hizmet Kataloğu"); anlık
  görüntü listeyi, varsayılan akışları ve özel alanları birlikte taşır.
*/

type Baglam = Awaited<ReturnType<typeof baglam>>;

async function baglam() {
  const { supabase, membership, userId, yetkiler } = await getPanelContext();
  assertYetki(yetkiler, "settings.hizmet_turu.yonet");
  const { data, error } = await supabase
    .from("organization_service_types").select("turler")
    .eq("organization_id", membership.organization_id).maybeSingle();
  // Okunamayan liste "yok" sayılmaz: varsayılanın üstüne yazmak kurumun listesini silerdi.
  if (error) throw new Error("Hizmet türleri okunamadı: " + error.message);
  // Satır yoksa varsayılan liste: ilk değişiklik onun üstüne uygulanıp kaydediliyor.
  return { supabase, membership, userId, liste: hizmetTurleriCoz(data ? data.turler : null) };
}

const tazele = () => {
  revalidatePath("/panel/settings");
  revalidatePath("/panel/crm");
  revalidatePath("/panel/operations", "layout");
};

async function kaydet(b: Baglam, sonuc: Sonuc) {
  if ("hata" in sonuc) throw new Error(sonuc.hata);
  const { error } = await b.supabase.from("organization_service_types").upsert({
    organization_id: b.membership.organization_id,
    turler: sonuc,
    updated_at: new Date().toISOString(),
    updated_by: b.userId,
  }, { onConflict: "organization_id" });
  if (error) throw new Error("Hizmet türleri kaydedilemedi: " + error.message);
}

const ad = (formData: FormData, alan: string) => String(formData.get(alan) ?? "").slice(0, 200);
const sira = (formData: FormData) => Number(formData.get("sira"));
const denetle = <T,>(islem: string, hedef: string | null, is: () => Promise<T>) =>
  denetimliCalistir({ modul: "hizmet", islem, hedef, anlik: hizmetKatalogAnligi }, is);

/*
  Hizmetin varsayılan akışı çalışma türündeki ad listesinde
  (organization_step_template_sets.hizmet_turleri), özel alanları da adla
  bağlı. Eskiden hizmet yeniden adlandırılınca akış eşlemesi eski adda
  kalıyordu: talep formu yeni adla açılan talebe türü seçemiyor, iş
  öntanımlı listeyle açılıyordu. Ad değişince ikisi de taşınır, hizmet
  silinince ikisi de temizlenir.
*/
async function adBaglariniTasi(b: Baglam, eski: string, yeni: string | null) {
  const kurum = b.membership.organization_id;
  const kucuk = eski.toLocaleLowerCase("tr");
  const { data: setler, error } = await b.supabase.from("organization_step_template_sets").select("code,hizmet_turleri").eq("organization_id", kurum);
  if (error) throw new Error("İş akışı eşlemesi okunamadı: " + error.message);
  for (const set of (setler ?? []) as { code: string; hizmet_turleri: string[] | null }[]) {
    const liste = set.hizmet_turleri ?? [];
    if (!liste.some((h) => h.toLocaleLowerCase("tr") === kucuk)) continue;
    const kalan = liste.filter((h) => h.toLocaleLowerCase("tr") !== kucuk);
    const { error: yazma } = await b.supabase.from("organization_step_template_sets")
      .update({ hizmet_turleri: yeni ? [...kalan, yeni] : kalan, updated_at: new Date().toISOString() })
      .eq("organization_id", kurum).eq("code", set.code);
    if (yazma) throw new Error("İş akışı eşlemesi güncellenemedi: " + yazma.message);
  }
  const alanlar = b.supabase.from("organization_hizmet_alanlari");
  const { error: alanHatasi } = yeni
    ? await alanlar.update({ hizmet_adi: yeni, updated_at: new Date().toISOString() }).eq("organization_id", kurum).eq("hizmet_adi", eski)
    : await alanlar.delete().eq("organization_id", kurum).eq("hizmet_adi", eski);
  if (alanHatasi) throw new Error("Hizmetin özel alanları güncellenemedi: " + alanHatasi.message);
  /* Varsayılan belge şablonları da adla bağlı (20261213131748): ad değişince
     taşınır, hizmet silinince bağ kalkar. Tablo henüz yoksa (migration
     canlıya uygulanmadı) taşınacak bir şey de yok; günlüğe yazılır. */
  const sablonBagi = b.supabase.from("organization_hizmet_belge_sablonlari");
  const { error: sablonHatasi } = yeni
    ? await sablonBagi.update({ hizmet_adi: yeni, updated_at: new Date().toISOString() }).eq("organization_id", kurum).eq("hizmet_adi", eski)
    : await sablonBagi.delete().eq("organization_id", kurum).eq("hizmet_adi", eski);
  if (sablonHatasi && ["42P01", "PGRST205"].includes(sablonHatasi.code)) console.error("[hizmet-katalogu] şablon bağı tablosu yok", sablonHatasi.message);
  else if (sablonHatasi) throw new Error("Hizmetin belge şablonları güncellenemedi: " + sablonHatasi.message);
}

async function hizmetTuruEkle__impl(formData: FormData) {
  const b = await baglam();
  await denetle("hizmet_eklendi", ad(formData, "ad").trim() || null, () => kaydet(b, turEkle(b.liste, ad(formData, "ad"))));
  tazele();
}

async function hizmetTuruAdlandir__impl(formData: FormData) {
  const b = await baglam();
  const eski = ad(formData, "eski");
  const sonuc = turuAdlandir(b.liste, sira(formData), eski, ad(formData, "ad"));
  await denetle("hizmet_adi_degisti", eski, async () => {
    await kaydet(b, sonuc);
    if (!("hata" in sonuc)) await adBaglariniTasi(b, eski, sonuc[sira(formData)]);
  });
  tazele();
}

async function hizmetTuruSil__impl(formData: FormData) {
  const b = await baglam();
  const eski = ad(formData, "eski");
  await denetle("hizmet_silindi", eski, async () => {
    await kaydet(b, turuSil(b.liste, sira(formData), eski));
    await adBaglariniTasi(b, eski, null);
  });
  tazele();
}

async function hizmetTuruTasi__impl(formData: FormData) {
  const b = await baglam();
  const yon = formData.get("yon") === "asagi" ? "asagi" : "yukari";
  await denetle("hizmet_sirasi", ad(formData, "eski"), () => kaydet(b, turuTasi(b.liste, sira(formData), ad(formData, "eski"), yon)));
  tazele();
}

/** Varsayılan listeye dön: satırı silmek yeterli (satır yoksa varsayılan geçerli). */
async function hizmetTurleriniSifirla__impl() {
  const b = await baglam();
  await denetle("hizmet_listesi_sifirlandi", null, async () => {
    const { error } = await b.supabase.from("organization_service_types").delete()
      .eq("organization_id", b.membership.organization_id);
    if (error) throw new Error("Hizmet türleri sıfırlanamadı: " + error.message);
  });
  tazele();
}

/** Formdaki hizmet adı kurumun listesinde olmalı (iki sekmede silinmiş olabilir). */
function hizmetiBul(b: Baglam, formData: FormData) {
  const hizmet = ad(formData, "hizmet");
  const bulunan = b.liste.find((h) => h === hizmet);
  if (!bulunan) throw new Error("Hizmet listede bulunamadı. Sayfayı yenileyip tekrar deneyin.");
  return bulunan;
}

/*
  VARSAYILAN İŞ AKIŞI: hizmetten açılan iş bu akışın son yayımlanan
  sürümüyle başlar. Bir hizmet TEK akışa bağlı (talep formu ve yeni iş
  formu hangisini seçeceğini bilmeli); başka akıştaysa oradan çıkarılır.
  Boş seçim = bağı kaldır (iş öntanımlı akışla açılır).
*/
async function hizmetAkisiSec__impl(formData: FormData) {
  const b = await baglam();
  const hizmet = hizmetiBul(b, formData);
  const setKodu = String(formData.get("set_code") ?? "").trim();
  const kurum = b.membership.organization_id;
  await denetle("hizmet_akisi", hizmet, async () => {
    const { data: setler, error } = await b.supabase.from("organization_step_template_sets").select("code,hizmet_turleri").eq("organization_id", kurum);
    if (error) throw new Error("İş akışları okunamadı: " + error.message);
    const liste = (setler ?? []) as { code: string; hizmet_turleri: string[] | null }[];
    if (setKodu && !liste.some((s) => s.code === setKodu)) throw new Error("Seçilen iş akışı bulunamadı. Sayfayı yenileyip tekrar deneyin.");
    const kucuk = hizmet.toLocaleLowerCase("tr");
    for (const set of liste) {
      const mevcut = set.hizmet_turleri ?? [];
      const bunda = mevcut.some((h) => h.toLocaleLowerCase("tr") === kucuk);
      const olmali = set.code === setKodu;
      if (bunda === olmali) continue;
      const yeni = olmali ? [...mevcut, hizmet] : mevcut.filter((h) => h.toLocaleLowerCase("tr") !== kucuk);
      if (yeni.length > 30) throw new Error("Bir iş akışına en fazla 30 hizmet bağlanabilir.");
      const { error: yazma } = await b.supabase.from("organization_step_template_sets")
        .update({ hizmet_turleri: yeni, updated_at: new Date().toISOString() })
        .eq("organization_id", kurum).eq("code", set.code);
      if (yazma) throw new Error("Varsayılan iş akışı kaydedilemedi: " + yazma.message);
    }
  });
  tazele();
}

async function hizmetAlaniEkle__impl(formData: FormData) {
  const b = await baglam();
  const hizmet = hizmetiBul(b, formData);
  const kurum = b.membership.organization_id;
  const { data: mevcut, error } = await b.supabase.from("organization_hizmet_alanlari").select("etiket,sira").eq("organization_id", kurum).eq("hizmet_adi", hizmet);
  if (error) throw new Error("Hizmetin alanları okunamadı: " + error.message);
  const liste = (mevcut ?? []) as { etiket: string; sira: number }[];
  const tanim = alanTanimiDenetle({
    etiket: ad(formData, "etiket"), tur: ad(formData, "tur"), secenekler: String(formData.get("secenekler") ?? "").slice(0, 2000),
    zorunlu: formData.get("zorunlu") === "1",
  }, liste);
  if ("hata" in tanim) throw new Error(tanim.hata);
  await denetle("hizmet_alani_eklendi", `${hizmet} · ${tanim.etiket}`, async () => {
    const { error: yazma } = await b.supabase.from("organization_hizmet_alanlari").insert({
      organization_id: kurum, hizmet_adi: hizmet, ...tanim, sira: (Math.max(0, ...liste.map((a) => a.sira)) + 10),
    });
    if (yazma) throw new Error("Alan eklenemedi: " + yazma.message);
  });
  tazele();
}

async function hizmetAlaniSil__impl(formData: FormData) {
  const b = await baglam();
  const id = String(formData.get("alan_id") ?? "");
  const kurum = b.membership.organization_id;
  const { data: alan, error } = await b.supabase.from("organization_hizmet_alanlari").select("hizmet_adi,etiket").eq("organization_id", kurum).eq("id", id).maybeSingle();
  if (error) throw new Error("Alan okunamadı: " + error.message);
  if (!alan) throw new Error("Alan bulunamadı. Sayfayı yenileyip tekrar deneyin.");
  await denetle("hizmet_alani_silindi", `${alan.hizmet_adi} · ${alan.etiket}`, async () => {
    // Girilmiş değerler işlerde anlık görüntü olarak kalır (operation_workflows.hizmet_alanlari).
    const { error: silme } = await b.supabase.from("organization_hizmet_alanlari").delete().eq("organization_id", kurum).eq("id", id);
    if (silme) throw new Error("Alan silinemedi: " + silme.message);
  });
  tazele();
}

export async function hizmetTuruEkle(...args: Parameters<typeof hizmetTuruEkle__impl>) {
  return runPanelAction(() => hizmetTuruEkle__impl(...args), "Hizmet türü eklendi");
}
export async function hizmetTuruAdlandir(...args: Parameters<typeof hizmetTuruAdlandir__impl>) {
  return runPanelAction(() => hizmetTuruAdlandir__impl(...args), "Hizmet türü kaydedildi");
}
export async function hizmetTuruSil(...args: Parameters<typeof hizmetTuruSil__impl>) {
  return runPanelAction(() => hizmetTuruSil__impl(...args), "Hizmet türü listeden çıkarıldı");
}
export async function hizmetTuruTasi(...args: Parameters<typeof hizmetTuruTasi__impl>) {
  return runPanelAction(() => hizmetTuruTasi__impl(...args));
}
export async function hizmetTurleriniSifirla() {
  return runPanelAction(() => hizmetTurleriniSifirla__impl(), "Varsayılan listeye dönüldü");
}
export async function hizmetAkisiSec(...args: Parameters<typeof hizmetAkisiSec__impl>) {
  return runPanelAction(() => hizmetAkisiSec__impl(...args), "Varsayılan iş akışı kaydedildi");
}
export async function hizmetAlaniEkle(...args: Parameters<typeof hizmetAlaniEkle__impl>) {
  return runPanelAction(() => hizmetAlaniEkle__impl(...args), "Özel alan eklendi");
}
export async function hizmetAlaniSil(...args: Parameters<typeof hizmetAlaniSil__impl>) {
  return runPanelAction(() => hizmetAlaniSil__impl(...args), "Özel alan silindi");
}
