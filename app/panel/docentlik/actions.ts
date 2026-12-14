"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { kimlikMi } from "@/lib/kimlik";
import { docentlikBaglami, kriterUzmanlari } from "@/lib/docentlik/erisim";
import { kaynaksizlar, kurallariDenetle } from "@/lib/docentlik/puan";

/*
  DOÇENTLİK HESAPLAYICISI · PANEL İŞLEMLERİ (13.12.2026, 20261213200910).

  Yetki üç yerde: buradaki kapı (CRM modülü + kurumda açık + yetenek),
  veritabanı işlevleri (talebi görebilen / rol) ve arayüz (düğme yalnızca
  yetkiliye). Bağlantı anahtarı burada üretilir: 24 rastgele bayt, URL'de
  güvenli base64 (32 karakter) — tahmin edilemez, süreli ve iptal edilebilir.
*/

const metin = (fd: FormData, ad: string, sinir = 300) => String(fd.get(ad) ?? "").trim().slice(0, sinir);

async function baglantiOlustur__impl(formData: FormData): Promise<void> {
  const { supabase } = await docentlikBaglami("crm.docentlik.kullan");
  const talep = metin(formData, "opportunity_id", 80);
  if (!kimlikMi(talep)) throw new Error("Bir CRM talebi seçin.");
  const aday = metin(formData, "aday_ad", 120);
  if (aday.length < 2) throw new Error("Adayın adını yazın.");
  const gun = Number(metin(formData, "gun", 3));
  if (!Number.isInteger(gun) || gun < 1 || gun > 60) throw new Error("Geçerlilik süresi 1 ile 60 gün arasında olmalı.");
  const donem = metin(formData, "donem", 7);
  const anahtar = randomBytes(24).toString("base64url");
  const { data, error } = await supabase.rpc("docentlik_formu_olustur", {
    p_opportunity: talep,
    p_aday_ad: aday,
    p_aday_eposta: metin(formData, "aday_eposta", 200) || null,
    p_temel_alan: metin(formData, "temel_alan", 120) || null,
    p_donem: /^\d{4}-(03|10)$/.test(donem) ? donem : null,
    p_gun: gun,
    p_anahtar: anahtar,
    // Deneme (test verisi): demo kriter setiyle puanlanabilir; gerçek aday için işaretlenmez.
    p_deneme: formData.get("deneme") === "on",
  });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
  await flashSuccess("Form bağlantısı oluşturuldu; adaya gönderebilirsiniz");
  redirect(`/panel/docentlik/${String(data)}`);
}
export async function baglantiOlustur(formData: FormData) {
  return runPanelAction(() => baglantiOlustur__impl(formData));
}

async function baglantiIptal__impl(formData: FormData): Promise<void> {
  const { supabase } = await docentlikBaglami("crm.docentlik.kullan");
  const form = metin(formData, "form_id", 80);
  if (!kimlikMi(form)) throw new Error("Form bulunamadı.");
  const { error } = await supabase.rpc("docentlik_formu_iptal", { p_form: form });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
  revalidatePath(`/panel/docentlik/${form}`);
}
export async function baglantiIptal(formData: FormData) {
  return runPanelAction(() => baglantiIptal__impl(formData), "Bağlantı iptal edildi; aday artık formu açamaz");
}

/* Uzman onaylı puan: ön puandan AYRI sütunlara yazılır; ön puan değişmez (tetikleyici). */
async function uzmanPuaniKaydet__impl(formData: FormData): Promise<void> {
  const { supabase } = await docentlikBaglami("crm.docentlik.uzman");
  const form = metin(formData, "form_id", 80);
  if (!kimlikMi(form)) throw new Error("Form bulunamadı.");
  const ham = metin(formData, "uzman_puan", 10).replace(",", ".");
  const puan = Number(ham);
  if (!ham || !Number.isFinite(puan) || puan < 0 || puan > 1000) throw new Error("Uzman puanını 0 ile 1000 arasında bir sayı olarak yazın.");
  const { error } = await supabase.rpc("docentlik_uzman_puani_kaydet", { p_form: form, p_puan: puan, p_notu: metin(formData, "uzman_notu", 2000) || null });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
  revalidatePath(`/panel/docentlik/${form}`);
}
export async function uzmanPuaniKaydet(formData: FormData) {
  return runPanelAction(() => uzmanPuaniKaydet__impl(formData), "Uzman onaylı puan kaydedildi; ön puan değişmedi");
}

/*
  Kriter taslağı: kurallar JSON olarak girilir ve kaydetmeden önce
  denetlenir — bozuk bir set doğrulanırsa hesap sessizce eksik çıkar.
*/
async function kriterTaslagiKaydet__impl(formData: FormData): Promise<void> {
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kriter");
  const id = metin(formData, "set_id", 80);
  const temelAlan = metin(formData, "temel_alan", 120);
  const donem = metin(formData, "donem", 7);
  const ad = metin(formData, "ad", 200);
  if (temelAlan.length < 2) throw new Error("Temel alanı seçin.");
  if (!/^\d{4}-(03|10)$/.test(donem)) throw new Error("Başvuru dönemini seçin.");
  if (ad.length < 3) throw new Error("Kriter setine bir ad verin.");
  let kurallar: unknown;
  try {
    kurallar = JSON.parse(String(formData.get("kurallar") ?? ""));
  } catch (e) {
    throw new Error("Kurallar geçerli bir JSON değil: " + (e instanceof Error ? e.message : String(e)));
  }
  const { hatalar } = kurallariDenetle(kurallar);
  if (hatalar.length) throw new Error("Kurallar eksik ya da hatalı: " + hatalar.slice(0, 4).join(" "));
  // Boş: başvuru döneminin resmî belgesi henüz yayımlanmadı (set onaylanamaz).
  const belge = metin(formData, "donem_belgesi_url", 500);
  if (belge && !/^https:\/\/\S+\.\S+/.test(belge)) throw new Error("Dönem belgesinin adresi https ile başlamalı.");
  const { error } = await supabase.rpc("docentlik_kriter_taslagi_kaydet", {
    p_organization: membership.organization_id, p_id: kimlikMi(id) ? id : null, p_temel_alan: temelAlan, p_donem: donem, p_ad: ad, p_kurallar: kurallar,
    p_donem_belgesi_url: belge || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
}
export async function kriterTaslagiKaydet(formData: FormData) {
  return runPanelAction(() => kriterTaslagiKaydet__impl(formData), "Kriter seti taslak olarak kaydedildi; ön puanda kullanılması için yetkili uzman onaylamalı");
}

/*
  Kriter seti onayı. Eskiden önce kriter düzenleme yetkisi (owner/admin),
  sonra rol (crm.docentlik.uzman: owner/admin/manager) yetiyordu. Artık
  YALNIZCA kurumun açıkça atadığı kriter onay uzmanı onaylar (Kurum Sahibi
  dahil, atanmadıkça). Kontrol burada ve veritabanında
  (private.arvo_docentlik_kriter_uzmani_mi); demo set, dönem belgesi
  girilmemiş set ve kaynağı eksik maddesi olan set ikisinde de reddedilir.
*/
async function kriterSetiniDogrula__impl(formData: FormData): Promise<void> {
  const { supabase, membership, userId } = await docentlikBaglami("crm.docentlik.kullan");
  if (!(await kriterUzmanlari(supabase, membership.organization_id)).some((u) => u.user_id === userId)) {
    throw new Error("Kriter setini yalnızca kurumun atadığı kriter onay uzmanı onaylayabilir.");
  }
  const id = metin(formData, "set_id", 80);
  if (!kimlikMi(id)) throw new Error("Kriter seti bulunamadı.");
  const { data: set, error: okumaHatasi } = await supabase.from("docentlik_kriter_setleri").select("tur,durum,donem_belgesi_url,kurallar")
    .eq("id", id).eq("organization_id", membership.organization_id).maybeSingle();
  if (okumaHatasi) throw new Error("Kriter seti okunamadı: " + okumaHatasi.message);
  const s = set as { tur: string; durum: string; donem_belgesi_url: string | null; kurallar: unknown } | null;
  if (!s) throw new Error("Kriter seti bulunamadı.");
  if (s.tur === "demo") throw new Error("Demo kriter seti onaylanamaz; resmî ÜAK belgesinden bir set hazırlayın.");
  if (!s.donem_belgesi_url) throw new Error("Bu başvuru döneminin resmî belgesi henüz yayımlanmadı; set taslakta kalır.");
  const { kurallar } = kurallariDenetle(s.kurallar);
  const eksik = kurallar ? kaynaksizlar(kurallar) : ["kurallar"];
  if (eksik.length) throw new Error(`Her madde ve koşulun kaynak bağlantısı ve sayfası olmalı (eksik: ${eksik.slice(0, 6).join(", ")}).`);
  if (formData.get("karsilastirdim") !== "on") throw new Error("Resmî metinle madde madde karşılaştırdığınızı onaylayın.");
  const url = metin(formData, "kaynak_url", 500);
  if (!/^https:\/\/\S+\.\S+/.test(url)) throw new Error("Resmî kaynağın https ile başlayan adresini yazın.");
  const tarih = metin(formData, "kaynak_tarihi", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarih)) throw new Error("Resmî metnin yayım tarihini seçin.");
  const kaynak = metin(formData, "kaynak_adi", 300);
  if (kaynak.length < 3) throw new Error("Resmî kaynağın adını yazın.");
  const { error } = await supabase.rpc("docentlik_kriter_setini_dogrula", {
    p_id: id, p_kaynak_adi: kaynak, p_kaynak_url: url, p_kaynak_tarihi: tarih, p_notu: metin(formData, "notu", 1000) || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
}
export async function kriterSetiniDogrula(formData: FormData) {
  return runPanelAction(() => kriterSetiniDogrula__impl(formData), "Kriter seti onaylandı; bu alan ve dönemin teslimleri artık ön puan alır");
}

/* Kriter onay uzmanı ata / kaldır: yönetim kararı (crm.docentlik.kriter, RLS'te owner/admin). */
async function kriterUzmaniAta__impl(formData: FormData): Promise<void> {
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kriter");
  const kisi = metin(formData, "user_id", 80);
  if (!kimlikMi(kisi)) throw new Error("Atanacak kişiyi seçin.");
  const ata = formData.get("islem") !== "kaldir";
  const { error } = await supabase.rpc("docentlik_kriter_uzmani_ata", { p_organization: membership.organization_id, p_user: kisi, p_ata: ata });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
  await flashSuccess(ata ? "Kriter onay uzmanı atandı" : "Kriter onay uzmanlığı kaldırıldı");
}
export async function kriterUzmaniAta(formData: FormData) {
  return runPanelAction(() => kriterUzmaniAta__impl(formData));
}
