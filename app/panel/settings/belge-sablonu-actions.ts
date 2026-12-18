"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runPanelAction } from "@/lib/panel-action";
import { getPanelContext } from "@/lib/panel-context";
import { assertYetki } from "@/lib/yetkiler";
import { kimlikMi } from "@/lib/kimlik";
import { SABLON_AD_SINIRI, bloklariDenetle, sablonCoz, varsayilanBloklar, type SablonTuru } from "@/lib/belge-sablonu";
import { kurumHizmetTurleri } from "@/lib/hizmet-turleri-oku";
import { belgeSablonlariAnligi, belgeSablonuSurumAnligi, denetimliCalistir, hizmetBelgeSablonAnligi } from "@/lib/ayar-denetimi-sunucu";
import { belgeSablonuAdresi } from "@/lib/belge-sablonu-adresi";

/*
  BELGE ŞABLONU İŞLEMLERİ (13.12.2026, 20261213131748). Kural saf modülde
  (lib/belge-sablonu) ve veritabanında (public.belge_sablonu_sorunu,
  belge_sablonu_yayinla); burada yetki, okuma ve yazma. Yetki üç yerde:
  RLS (owner/admin), burada settings.belge_metni.yonet (şablon) ve
  settings.hizmet_turu.yonet (hizmet bağı), ekranda düğmeleri gizleme.

  Önizleme damgası ve yayın yalnızca veritabanı işlevleriyle: istemci
  önizlemeden yayımlayamasın diye damga RLS ile yazılabilen bir sütun değil.
  Yayın ve hizmetin varsayılan şablonu Denetim'e düşer (modül "Belge
  Şablonları").
*/

async function sablonBaglami() {
  const ctx = await getPanelContext();
  assertYetki(ctx.yetkiler, "settings.belge_metni.yonet");
  return ctx;
}

const tazele = (id?: string) => {
  revalidatePath("/panel/settings");
  if (id) revalidatePath(belgeSablonuAdresi(id), "layout");
};

const turOku = (formData: FormData): SablonTuru => {
  const tur = String(formData.get("tur") ?? "");
  if (tur !== "proposal" && tur !== "contract") throw new Error("Belge türü seçilmedi.");
  return tur;
};

const adOku = (formData: FormData) => {
  const ad = String(formData.get("ad") ?? "").trim();
  if (ad.length < 2 || ad.length > SABLON_AD_SINIRI) throw new Error(`Şablon adı 2–${SABLON_AD_SINIRI} karakter olmalı.`);
  return ad;
};

function sablonKimligi(formData: FormData) {
  const id = String(formData.get("sablon_id") ?? "");
  if (!kimlikMi(id)) throw new Error("Şablon bulunamadı. Sayfayı yenileyip tekrar deneyin.");
  return id;
}

type Ctx = Awaited<ReturnType<typeof sablonBaglami>>;
/** Kurumun şablonu; başka kurumun kimliği "bulunamadı" ile aynı cevabı alır (RLS + kurum süzgeci). */
async function sablonuOku(ctx: Ctx, id: string) {
  const { data, error } = await ctx.supabase.from("organization_belge_sablonlari").select("id,tur,ad,taslak")
    .eq("id", id).eq("organization_id", ctx.membership.organization_id).maybeSingle();
  if (error) throw new Error("Şablon okunamadı: " + error.message);
  if (!data) throw new Error("Şablon bulunamadı. Sayfayı yenileyip tekrar deneyin.");
  return data as { id: string; tur: SablonTuru; ad: string; taslak: unknown };
}

async function sablonOlustur__impl(formData: FormData) {
  const ctx = await sablonBaglami();
  const tur = turOku(formData);
  const ad = adOku(formData);
  const id = await denetimliCalistir({ modul: "sablon", islem: "belge_sablonu_olusturuldu", hedef: ad, anlik: belgeSablonlariAnligi }, async () => {
    const { data, error } = await ctx.supabase.from("organization_belge_sablonlari").insert({
      organization_id: ctx.membership.organization_id,
      tur,
      ad,
      // Başlangıç bugünkü belgenin yerleşimi: boş sayfadan değil, yayımlanabilir bir düzenden başlanır.
      taslak: varsayilanBloklar(tur),
      guncelleyen: ctx.userId,
    }).select("id").single();
    if (error) throw new Error("Şablon oluşturulamadı: " + error.message);
    return (data as { id: string }).id;
  });
  tazele();
  redirect(belgeSablonuAdresi(id));
}

async function taslakKaydet__impl(formData: FormData) {
  const ctx = await sablonBaglami();
  const sablon = await sablonuOku(ctx, sablonKimligi(formData));
  const ad = adOku(formData);
  let ham: unknown;
  try {
    ham = JSON.parse(String(formData.get("bloklar") ?? ""));
  } catch {
    throw new Error("Blok listesi okunamadı. Sayfayı yenileyip tekrar deneyin.");
  }
  const bloklar = sablonCoz(ham);
  if (!bloklar) throw new Error("Blok listesi geçersiz. Sayfayı yenileyip tekrar deneyin.");
  const sorun = bloklariDenetle(sablon.tur, bloklar);
  if (sorun) throw new Error(sorun);
  const { error } = await ctx.supabase.from("organization_belge_sablonlari")
    .update({ ad, taslak: bloklar, guncelleyen: ctx.userId })
    .eq("id", sablon.id).eq("organization_id", ctx.membership.organization_id);
  if (error) throw new Error("Taslak kaydedilemedi: " + error.message);
  tazele(sablon.id);
}

/** Önizleme damgasını veritabanı işlevi yazar; ardından tam sayfa A4 önizleme açılır. */
async function sablonOnizle__impl(formData: FormData) {
  const ctx = await sablonBaglami();
  const sablon = await sablonuOku(ctx, sablonKimligi(formData));
  const { error } = await ctx.supabase.rpc("belge_sablonu_onizlendi", { p_sablon: sablon.id });
  if (error) throw new Error(error.message);
  const kaynak = String(formData.get("kaynak") ?? "");
  tazele(sablon.id);
  redirect(belgeSablonuAdresi(sablon.id, "onizleme", kimlikMi(kaynak) ? { kaynak } : {}));
}

async function sablonYayinla__impl(formData: FormData) {
  const ctx = await sablonBaglami();
  const sablon = await sablonuOku(ctx, sablonKimligi(formData));
  // Yer tutucu denetimi yalnızca burada (veritabanı yapıya ve zorunlu bloklara bakar).
  const sorun = bloklariDenetle(sablon.tur, sablonCoz(sablon.taslak) ?? [], true);
  if (sorun) throw new Error(sorun);
  const not = String(formData.get("yayin_notu") ?? "").trim().slice(0, 300) || null;
  await denetimliCalistir({ modul: "sablon", islem: "belge_sablonu_yayini", hedef: sablon.ad, anlik: belgeSablonuSurumAnligi(sablon.id) }, async () => {
    const { error } = await ctx.supabase.rpc("belge_sablonu_yayinla", { p_sablon: sablon.id, p_not: not });
    if (error) throw new Error(error.message);
  });
  tazele(sablon.id);
}

async function sablonSil__impl(formData: FormData) {
  const ctx = await sablonBaglami();
  const sablon = await sablonuOku(ctx, sablonKimligi(formData));
  await denetimliCalistir({ modul: "sablon", islem: "belge_sablonu_silindi", hedef: sablon.ad, anlik: belgeSablonlariAnligi }, async () => {
    // Yayımlanmış şablonu tetikleyici reddeder (belgeler sürüme bağlı); mesajı olduğu gibi gösterilir.
    const { error } = await ctx.supabase.from("organization_belge_sablonlari").delete()
      .eq("id", sablon.id).eq("organization_id", ctx.membership.organization_id);
    if (error) throw new Error(error.message);
  });
  tazele();
  redirect("/panel/settings?bolum=belge-sablonlari");
}

/*
  HİZMETİN VARSAYILAN ŞABLONU. Bağ adla (hizmet adı kurumun listesinden
  doğrulanır; iki sekmede silinmiş olabilir). Boş seçim bağı kaldırır:
  o hizmetin yeni belgeleri eski düzenle oluşur.
*/
async function hizmetBelgeSablonuSec__impl(formData: FormData) {
  const { supabase, membership, yetkiler, userId } = await getPanelContext();
  assertYetki(yetkiler, "settings.hizmet_turu.yonet");
  const kurum = membership.organization_id;
  const { liste, hata } = await kurumHizmetTurleri(supabase, kurum);
  if (hata) throw new Error("Hizmet türleri okunamadı.");
  const hizmet = String(formData.get("hizmet") ?? "");
  if (!liste.includes(hizmet)) throw new Error("Hizmet listede bulunamadı. Sayfayı yenileyip tekrar deneyin.");
  const tur = turOku(formData);
  const sablonId = String(formData.get("sablon_id") ?? "");
  if (sablonId && !kimlikMi(sablonId)) throw new Error("Şablon bulunamadı.");
  await denetimliCalistir({ modul: "sablon", islem: "belge_sablonu_varsayilan", hedef: hizmet, anlik: hizmetBelgeSablonAnligi }, async () => {
    // Önce bu hizmetin bu türdeki bağı silinir: ad büyük/küçük harfle farklı yazılmış eski bir bağ da gitsin.
    const { data: eski, error: okuma } = await supabase.from("organization_hizmet_belge_sablonlari").select("hizmet_adi").eq("organization_id", kurum).eq("tur", tur);
    if (okuma) throw new Error("Hizmetin şablon bağı okunamadı: " + okuma.message);
    const kucuk = hizmet.toLocaleLowerCase("tr");
    for (const satir of (eski ?? []) as { hizmet_adi: string }[]) {
      if (satir.hizmet_adi.toLocaleLowerCase("tr") !== kucuk) continue;
      const { error } = await supabase.from("organization_hizmet_belge_sablonlari").delete().eq("organization_id", kurum).eq("tur", tur).eq("hizmet_adi", satir.hizmet_adi);
      if (error) throw new Error("Hizmetin şablon bağı kaldırılamadı: " + error.message);
    }
    if (!sablonId) return;
    const { error } = await supabase.from("organization_hizmet_belge_sablonlari").insert({ organization_id: kurum, hizmet_adi: hizmet, tur, sablon_id: sablonId, guncelleyen: userId });
    if (error) throw new Error("Hizmetin şablonu kaydedilemedi: " + error.message);
  });
  revalidatePath("/panel/settings");
}

export async function sablonOlustur(...args: Parameters<typeof sablonOlustur__impl>) {
  return runPanelAction(() => sablonOlustur__impl(...args), "Şablon oluşturuldu");
}
export async function taslakKaydet(...args: Parameters<typeof taslakKaydet__impl>) {
  return runPanelAction(() => taslakKaydet__impl(...args), "Taslak kaydedildi; yayımlamadan önce önizleyin");
}
export async function sablonOnizle(...args: Parameters<typeof sablonOnizle__impl>) {
  return runPanelAction(() => sablonOnizle__impl(...args));
}
export async function sablonYayinla(...args: Parameters<typeof sablonYayinla__impl>) {
  return runPanelAction(() => sablonYayinla__impl(...args), "Şablon yayımlandı; yeni belgeler bu sürümle oluşacak");
}
export async function sablonSil(...args: Parameters<typeof sablonSil__impl>) {
  return runPanelAction(() => sablonSil__impl(...args), "Şablon silindi");
}
export async function hizmetBelgeSablonuSec(...args: Parameters<typeof hizmetBelgeSablonuSec__impl>) {
  return runPanelAction(() => hizmetBelgeSablonuSec__impl(...args), "Hizmetin varsayılan şablonu kaydedildi");
}
