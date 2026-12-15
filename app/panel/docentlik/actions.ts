"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { denemeSetiAciklamasi } from "@/lib/docentlik/deneme-seti";
import { dogrulamaOzeti, incelemeleriOku, onayEngeli } from "@/lib/docentlik/kriter-durumu";
import { kimlikMi } from "@/lib/kimlik";
import { createAdminClient } from "@/lib/supabase/admin";
import { aydinlatmaAyari, docentlikBaglami, dogrulanmisKriterSeti, kriterBelgeleri, kriterUzmanlari, setinBelgeleri } from "@/lib/docentlik/erisim";
import { onayliHesapla } from "@/lib/docentlik/on-hesap";
import { bekleyenleriHesapla, teslimiYenidenHesapla, YENILENECEK_SUTUNLAR, type YenilenecekForm } from "@/lib/docentlik/yeniden-hesap";
import { kaynaksizlar, kurallariDenetle, type KriterKurallari, type OnPuan } from "@/lib/docentlik/puan";
import { kaynaklariDenetle, kurallarinKaynaklari } from "@/lib/docentlik/kaynak-denetimi";
import { uzmanHesabiniOku } from "@/lib/docentlik/karsilastirma";
import { arvoaiDurumu, ekSorulariTaslakla, kriterTaslagiCikar, type ArvoaiBelgesi } from "@/lib/docentlik/arvoai";
import { raporVerisi } from "@/lib/docentlik/rapor-verisi";
import { ekSoruGirdisi } from "@/lib/docentlik/rapor";
import { pdfSayfaMetinleri } from "@/lib/pdf/sayfa-metni";
import type { AdayBeyani } from "@/lib/docentlik/beyan";
import { donemAdi } from "@/lib/docentlik/beyan";
import { aydinlatmaFormunuOku } from "@/lib/docentlik/aydinlatma";

/*
  DOÇENTLİK HESAPLAYICISI · PANEL İŞLEMLERİ (13.12.2026, 20261213200910).

  Yetki üç yerde: buradaki kapı (CRM modülü + kurumda açık + yetenek),
  veritabanı işlevleri (talebi görebilen / rol) ve arayüz (düğme yalnızca
  yetkiliye). Bağlantı anahtarı burada üretilir: 24 rastgele bayt, URL'de
  güvenli base64 (32 karakter) — tahmin edilemez, süreli ve iptal edilebilir.
*/

const metin = (fd: FormData, ad: string, sinir = 300) => String(fd.get(ad) ?? "").trim().slice(0, sinir);

async function baglantiOlustur__impl(formData: FormData): Promise<void> {
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kullan");
  /*
    KVKK kapısı (14.12.2026): kurumun aydınlatma metni onaylı değilse
    bağlantı AÇILMAZ. Eskiden bağlantı açılabiliyordu ve aday veri
    girmeden önce okuyacağı metni hiç görmüyordu; veritabanı da artık
    onaysız metinle formu açmıyor (arvo_docentlik_acik_form), satışçı bunu
    adaydan değil buradan öğrenir.
  */
  const ayar = await aydinlatmaAyari(supabase, membership.organization_id);
  if (!ayar.onayAt) throw new Error("Önce kurumun KVKK aydınlatma metni onaylanmalı: Doçentlik → Aydınlatma metni sekmesi (Kurum Sahibi ya da yönetici).");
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
  revalidatePath("/panel/docentlik", "layout"); // inceleme sayfası (/panel/docentlik/kriter/[id]) da tazelensin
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
  const { data: set, error: okumaHatasi } = await supabase.from("docentlik_kriter_setleri").select("tur,durum,temel_alan,donem,donem_belgesi_url,kurallar,kural_incelemeleri")
    .eq("id", id).eq("organization_id", membership.organization_id).maybeSingle();
  if (okumaHatasi) throw new Error("Kriter seti okunamadı: " + okumaHatasi.message);
  const s = set as { tur: string; durum: string; temel_alan: string; donem: string; donem_belgesi_url: string | null; kurallar: unknown; kural_incelemeleri: unknown } | null;
  if (!s) throw new Error("Kriter seti bulunamadı.");
  if (s.tur === "demo") throw new Error("Demo kriter seti onaylanamaz; resmî ÜAK belgesinden bir set hazırlayın.");
  // Başka dönemin tablosundan hazırlanan set Deneme'dir (veritabanı da reddeder: arvo_docentlik_deneme_seti_mi).
  const deneme = denemeSetiAciklamasi(s);
  if (deneme) throw new Error(`Deneme seti onaylanamaz: ${deneme}`);
  if (!s.donem_belgesi_url) throw new Error("Bu başvuru döneminin resmî belgesi henüz yayımlanmadı; set taslakta kalır.");
  const { kurallar } = kurallariDenetle(s.kurallar);
  const eksik = kurallar ? kaynaksizlar(kurallar) : ["kurallar"];
  if (eksik.length) throw new Error(`Her madde ve koşulun kaynak bağlantısı ve sayfası olmalı (eksik: ${eksik.slice(0, 6).join(", ")}).`);
  /*
    Kaynak denetimi (14.12.2026): her kural yüklenen ÜAK PDF'inin
    sayfasına, bendine ve o sayfada geçen bir alıntıya bağlı olmalı; kuralın
    SAYISI da alıntıda geçmeli. Veritabanı sayfa + bent + alıntıyı yeniden
    denetler; sayı denetimi (Türkçe yazıyla sayılar dahil) yalnızca burada.
  */
  const sonuc = kaynaklariDenetle(kurallar!, await kriterBelgeleri(supabase, membership.organization_id, kurallarinKaynaklari(kurallar!).map((y) => y.kaynak?.url ?? "")));
  const sorunlu = sonuc.sonuclar.filter((r) => r.durum !== "tamam");
  if (sorunlu.length) throw new Error(`Kaynak denetimi geçmedi (${sorunlu.length} kural): ${sorunlu.slice(0, 4).map((r) => `${r.etiket} — ${r.aciklama}`).join("; ")}.`);
  /*
    Kural kural uzman incelemesi (14.12.2026, 20261214201205): her kural
    atanmış uzmanca "uygun" işaretlenmiş olmalı. Veritabanı tetikleyicisi
    aynı kuralı onay anında uygular; burada nedeni Türkçe ve sayıyla.
  */
  const engel = onayEngeli(s, dogrulamaOzeti(sonuc.sonuclar, incelemeleriOku(s.kural_incelemeleri)));
  if (engel) throw new Error(`Onaylanamaz: ${engel}`);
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
  const d = await onHesaplariDogrula(supabase, membership.organization_id, s.temel_alan, s.donem, userId);
  revalidatePath("/panel/docentlik", "layout"); // inceleme sayfası (/panel/docentlik/kriter/[id]) da tazelensin
  await flashSuccess("Kriter seti onaylandı; bu alan ve dönemin teslimleri artık ön puan alır"
    + (d.tamam ? ` · ${d.tamam} ön hesaplama doğrulandı` : "")
    + (d.hata ? ` · ${d.hata} form doğrulanamadı, formdan “Onaylı setle puanla” ile yeniden deneyin` : ""));
}
export async function kriterSetiniDogrula(formData: FormData) {
  return runPanelAction(() => kriterSetiniDogrula__impl(formData));
}

/*
  Set onaylanınca aynı alan + dönemin ÖN HESAPLAMALARI onaylı setle yeniden
  hesaplanır ve "Doğrulandı" olur (15.12.2026, 20261215103927). Beyan aynı;
  kullanılan kriter sürümü on_puan.kriter'de, ön hesabın özeti
  on_puan.hesap.onceki'de kalır. Onay geri alınmaz: bir formun yazılması
  düşerse sebep günlüğe yazılır, sayısı bildirime girer, form "Ön
  hesaplama"da kalır ve formdaki "Onaylı setle puanla" ile yeniden denenir.
  Formların okunması düşerse fırlatılır — "doğrulanacak form yok" demek
  yanlış olurdu.
*/
async function onHesaplariDogrula(supabase: Awaited<ReturnType<typeof docentlikBaglami>>["supabase"], kurum: string, temelAlan: string, donem: string, userId: string): Promise<{ tamam: number; hata: number }> {
  const set = await dogrulanmisKriterSeti(supabase, kurum, temelAlan, donem);
  if (!set) return { tamam: 0, hata: 0 };
  const { data, error } = await supabase.from("docentlik_formlari").select("id,teslim,on_puan")
    .eq("organization_id", kurum).eq("temel_alan", temelAlan).eq("donem", donem).eq("kriter_durumu", "on_hesap");
  if (error) throw new Error("Ön hesaplanmış formlar okunamadı: " + error.message);
  const formlar = (data ?? []) as { id: string; teslim: AdayBeyani | null; on_puan: OnPuan | null }[];
  if (!formlar.length) return { tamam: 0, hata: 0 };
  const admin = createAdminClient();
  if (!admin) {
    console.error("[docentlik] SUPABASE_SERVICE_ROLE_KEY yok; ön hesaplamalar doğrulanamadı.");
    return { tamam: 0, hata: formlar.length };
  }
  const belgeler = await setinBelgeleri(supabase, kurum, set.kurallar);
  let tamam = 0, hata = 0;
  for (const f of formlar) {
    if (!f.teslim) { hata++; continue; }
    const { error: e } = await admin.rpc("docentlik_onayli_setle_puanla", { p_form: f.id, p_kriter_set: set.id, p_on_puan: onayliHesapla(f.teslim, set, belgeler, f.on_puan), p_user: userId });
    if (e) { console.error(`[docentlik] ön hesaplama ${f.id} doğrulanamadı:`, e.message); hata++; } else tamam++;
  }
  return { tamam, hata };
}

/*
  Kural incelemesi (14.12.2026): atanmış kriter onay uzmanı bir ya da
  birkaç kuralı "uygun" / "uyuşmuyor" işaretler ya da kararı geri alır.
  Rol yetmez: uzman listesi burada ve veritabanında
  (docentlik_kriter_kurali_incele) ayrı ayrı sorulur; dönem eşleşmesi ve
  setin taslak olması da veritabanında. "Görünenlerin tümü uygun"
  yalnızca otomatik denetimi TAMAM olan kurallar için gönderilir (ekran).
*/
async function kuralIncele__impl(formData: FormData): Promise<void> {
  const { supabase, membership, userId } = await docentlikBaglami("crm.docentlik.kullan");
  if (!(await kriterUzmanlari(supabase, membership.organization_id)).some((u) => u.user_id === userId)) {
    throw new Error("Kuralları yalnızca kurumun atadığı kriter onay uzmanı inceleyebilir.");
  }
  const id = metin(formData, "set_id", 80);
  if (!kimlikMi(id)) throw new Error("Kriter seti bulunamadı.");
  const karar = metin(formData, "karar", 10);
  if (karar !== "uygun" && karar !== "uyusmaz" && karar !== "sil") throw new Error("Geçersiz karar.");
  const yerler = [...new Set(formData.getAll("yer").map((y) => String(y).trim().slice(0, 120)).filter(Boolean))];
  if (!yerler.length) throw new Error("İncelenecek kuralı seçin.");
  const notu = metin(formData, "notu", 500);
  if (karar === "uyusmaz" && notu.length < 3) throw new Error("Uyuşmazlığın nedenini yazın (belgede ne yazıyor?).");
  const { error } = await supabase.rpc("docentlik_kriter_kurali_incele", { p_id: id, p_yerler: yerler, p_karar: karar, p_notu: notu || null });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik", "layout"); // inceleme sayfası (/panel/docentlik/kriter/[id]) da tazelensin
  await flashSuccess(karar === "sil" ? "İnceleme kararı geri alındı"
    : karar === "uygun" ? (yerler.length > 1 ? `${yerler.length} kural uygun işaretlendi` : "Kural uygun işaretlendi")
    : "Kural uyuşmazlık olarak işaretlendi; düzeltilmiş yeni taslak gerekir");
}
export async function kuralIncele(formData: FormData) {
  return runPanelAction(() => kuralIncele__impl(formData));
}

/* Kriter onay uzmanı ata / kaldır: yönetim kararı (crm.docentlik.kriter, RLS'te owner/admin). */
async function kriterUzmaniAta__impl(formData: FormData): Promise<void> {
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kriter");
  const kisi = metin(formData, "user_id", 80);
  if (!kimlikMi(kisi)) throw new Error("Atanacak kişiyi seçin.");
  const ata = formData.get("islem") !== "kaldir";
  const { error } = await supabase.rpc("docentlik_kriter_uzmani_ata", { p_organization: membership.organization_id, p_user: kisi, p_ata: ata });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik", "layout"); // inceleme sayfası (/panel/docentlik/kriter/[id]) da tazelensin
  await flashSuccess(ata ? "Kriter onay uzmanı atandı" : "Kriter onay uzmanlığı kaldırıldı");
}
export async function kriterUzmaniAta(formData: FormData) {
  return runPanelAction(() => kriterUzmaniAta__impl(formData));
}

/*
  ArvoAI · ÜAK PDF'İNDEN KRİTER TASLAĞI (14.12.2026). Yönetici tablonun
  (ve isteğe bağlı kılavuzun) PDF'ini yükler; sunucu metni SAYFA SAYFA
  çıkarır (lib/pdf/sayfa-metni.ts, bağımlılıksız), belgeyi sha256 ile
  kaydeder, ArvoAI'dan her kuralı {url, sayfa, bent, alıntı} ile taslak
  ister ve taslağı HEMEN aynı metinle denetler. Taslak her zaman
  taslaktır: sorunlu kural ekranda işaretlenir, set bu hâlde onaylanamaz.
  PDF'in kendisi saklanmaz (adresi ÜAK'ta); saklanan, denetimin dayandığı
  sayfa metni ve özetidir.
*/
const PDF_TOPLAM_SINIR = 5 * 1024 * 1024; // sunucu işlemi gövdesi 6 MB (next.config.ts)

async function pdfOku(fd: FormData, alan: string, urlAlani: string, zorunlu: boolean): Promise<ArvoaiBelgesi | null> {
  const dosya = fd.get(alan);
  const url = metin(fd, urlAlani, 500);
  if (!(dosya instanceof File) || dosya.size === 0) {
    if (zorunlu) throw new Error("ÜAK tablosunun PDF'ini seçin.");
    if (url) throw new Error("Kılavuz adresi yazıldı ama PDF'i seçilmedi.");
    return null;
  }
  if (!/^https:\/\/\S+\.\S+/.test(url)) throw new Error(`${dosya.name}: belgenin ÜAK'taki https adresini yazın (kurallar bu adrese bağlanır).`);
  const veri = new Uint8Array(await dosya.arrayBuffer());
  // pdfSayfaMetinleri başlığı da denetliyor; burada dosya adıyla daha anlaşılır bir hata için.
  if (new TextDecoder("latin1").decode(veri.subarray(0, 1024)).indexOf("%PDF-") < 0) throw new Error(`${dosya.name} bir PDF değil.`);
  let sayfalar: string[];
  try {
    ({ sayfalar } = pdfSayfaMetinleri(veri));
  } catch (e) {
    throw new Error(`${dosya.name}: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { url, ad: dosya.name.slice(0, 200), sha256: createHash("sha256").update(veri).digest("hex"), sayfalar };
}

async function kriterTaslagiPdften__impl(formData: FormData): Promise<void> {
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kriter");
  const durum = arvoaiDurumu();
  if (!durum.acik) throw new Error(durum.neden ?? "ArvoAI kapalı.");
  const temelAlan = metin(formData, "temel_alan", 120);
  const donem = metin(formData, "donem", 7);
  const ad = metin(formData, "ad", 200);
  if (temelAlan.length < 2) throw new Error("Temel alanı seçin.");
  if (!/^\d{4}-(03|10)$/.test(donem)) throw new Error("Başvuru dönemini seçin.");
  if (ad.length < 3) throw new Error("Kriter setine bir ad verin.");
  const donemBelgesi = metin(formData, "donem_belgesi_url", 500);
  if (donemBelgesi && !/^https:\/\/\S+\.\S+/.test(donemBelgesi)) throw new Error("Dönem belgesinin adresi https ile başlamalı.");
  /* Tablonun ait olduğu dönem (14.12.2026): başvuru döneminden farklıysa set Deneme olur (lib/docentlik/deneme-seti). */
  const tabloDonemiDegeri = metin(formData, "tablo_donemi", 7) || donem;
  if (!/^\d{4}-(03|10)$/.test(tabloDonemiDegeri)) throw new Error("Tablonun ait olduğu dönemi seçin.");
  const toplam = ["tablo_pdf", "kilavuz_pdf"].reduce((t, a) => t + ((formData.get(a) as File | null)?.size ?? 0), 0);
  if (toplam > PDF_TOPLAM_SINIR) throw new Error("PDF'lerin toplamı 5 MB'ı geçmemeli.");
  const belgeler = [await pdfOku(formData, "tablo_pdf", "tablo_url", true), await pdfOku(formData, "kilavuz_pdf", "kilavuz_url", false)]
    .filter((b): b is ArvoaiBelgesi => b !== null);
  if (new Set(belgeler.map((b) => b.url)).size !== belgeler.length) throw new Error("Tablo ve kılavuzun adresleri farklı olmalı.");

  for (const b of belgeler) {
    const { error } = await supabase.rpc("docentlik_kriter_belgesi_kaydet", {
      p_organization: membership.organization_id, p_url: b.url, p_ad: b.ad, p_sha256: b.sha256, p_sayfalar: b.sayfalar,
    });
    if (error) throw new Error(`${b.ad} kaydedilemedi: ${error.message}`);
  }

  const cikti = await kriterTaslagiCikar({ temelAlan, belgeler });
  const { kurallar, hatalar } = kurallariDenetle(cikti.kurallar);
  if (!kurallar) throw new Error("ArvoAI'nın taslağı eksik ya da hatalı; kaydedilmedi: " + hatalar.slice(0, 4).join(" "));
  const denetim = kaynaklariDenetle(kurallar, belgeler);
  const tablo = belgeler[0];
  const kilavuz = belgeler[1];
  const taslak: KriterKurallari = {
    ...kurallar,
    belge: { ad: tablo.ad, tablo_url: tablo.url, ...(kilavuz ? { kilavuz_url: kilavuz.url } : {}), hazirlanan_donem: tabloDonemiDegeri, not: `ArvoAI ile ${belgeler.length} PDF'ten çıkarıldı; uzman her kuralı sayfasındaki alıntıyla karşılaştırmalı.` },
    cikarim: {
      saglayici: cikti.saglayici, model: cikti.model, tarih: new Date().toISOString(),
      pdfler: belgeler.map((b) => ({ url: b.url, ad: b.ad, sha256: b.sha256, sayfa_sayisi: b.sayfalar.length })),
      tamam: denetim.tamam, sorunlu: denetim.sorunlu,
    },
  };
  const { error } = await supabase.rpc("docentlik_kriter_taslagi_kaydet", {
    p_organization: membership.organization_id, p_id: null, p_temel_alan: temelAlan, p_donem: donem, p_ad: ad, p_kurallar: taslak,
    p_donem_belgesi_url: donemBelgesi || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
  const denemeNotu = tabloDonemiDegeri !== donem ? ` · ${donemAdi(tabloDonemiDegeri)} tablosundan: Deneme seti, gerçek adayda kullanılmaz` : "";
  await flashSuccess((denetim.sorunlu
    ? `Taslak çıkarıldı: ${denetim.tamam} kural doğrulandı, ${denetim.sorunlu} kural işaretli (onaydan önce düzeltin)`
    : `Taslak çıkarıldı: ${denetim.tamam} kuralın hepsi sayfa, bent ve alıntıyla doğrulandı; uzman onayı bekliyor`) + denemeNotu);
}
export async function kriterTaslagiPdften(formData: FormData) {
  return runPanelAction(() => kriterTaslagiPdften__impl(formData));
}

type PuanlanacakForm = { id: string; organization_id: string; teslim_at: string | null; kriter_durumu: string | null; temel_alan: string | null; donem: string | null; teslim: AdayBeyani | null; on_puan: OnPuan | null };

async function formuOku(supabase: Awaited<ReturnType<typeof docentlikBaglami>>["supabase"], kurum: string, id: string): Promise<PuanlanacakForm> {
  const { data, error } = await supabase.from("docentlik_formlari").select("id,organization_id,teslim_at,kriter_durumu,temel_alan,donem,teslim,on_puan")
    .eq("id", id).eq("organization_id", kurum).maybeSingle();
  if (error) throw new Error("Form okunamadı: " + error.message);
  if (!data) throw new Error("Form bulunamadı.");
  return data as PuanlanacakForm;
}

/*
  Kriter doğrulaması bekleyen teslimi ONAYLI setle puanla (14.12.2026).
  Puan yalnızca sunucuda hesaplanır (onPuanHesapla; ön hesaplanmışsa onayliHesapla) ve yalnızca
  service_role'ün çağırabildiği işlevle yazılır: istemci kendi puanını
  kaydedemez. Set: bu formun alanı + dönemi için atanmış kriter onay
  uzmanının onayladığı resmî set; veritabanı aynı koşulu yeniden sınar.
*/
async function onayliSetlePuanla__impl(formData: FormData): Promise<void> {
  const { supabase, membership, userId } = await docentlikBaglami("crm.docentlik.uzman");
  const id = metin(formData, "form_id", 80);
  if (!kimlikMi(id)) throw new Error("Form bulunamadı.");
  const f = await formuOku(supabase, membership.organization_id, id);
  // 15.12.2026: ön hesaplanmış ('on_hesap') teslim de onaylı setle yeniden puanlanır (→ Doğrulandı).
  if (!f.teslim_at || (f.kriter_durumu !== "bekleniyor" && f.kriter_durumu !== "on_hesap") || !f.teslim || !f.temel_alan || !f.donem) throw new Error("Yalnızca kriter doğrulaması bekleyen ya da ön hesaplanmış teslim puanlanır.");
  const set = await dogrulanmisKriterSeti(supabase, membership.organization_id, f.temel_alan, f.donem);
  if (!set) throw new Error("Bu alan ve dönem için atanmış uzmanın onayladığı kriter seti yok.");
  const admin = createAdminClient();
  if (!admin) throw new Error("Sunucu anahtarı (SUPABASE_SERVICE_ROLE_KEY) tanımlı değil; puanlama yapılamıyor.");
  const onPuan = onayliHesapla(f.teslim, set, await setinBelgeleri(supabase, membership.organization_id, set.kurallar), f.kriter_durumu === "on_hesap" ? f.on_puan : null);
  const { error } = await admin.rpc("docentlik_onayli_setle_puanla", { p_form: f.id, p_kriter_set: set.id, p_on_puan: onPuan, p_user: userId });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
  revalidatePath(`/panel/docentlik/${f.id}`);
}
export async function onayliSetlePuanla(formData: FormData) {
  return runPanelAction(() => onayliSetlePuanla__impl(formData), "Ön puan onaylı kriter setiyle hesaplandı; uzman hesabını madde madde girin");
}

/*
  Ön hesaplamayı yenile (15.12.2026, 20261215204959): tek form (form
  detayı ve CRM talebindeki özet) ya da kurumun puanı oluşmamış bütün
  teslimleri. Adaydan formu yeniden istemeden; lib/docentlik/yeniden-hesap.ts.
*/
async function onHesabiYenile__impl(formData: FormData): Promise<void> {
  const { supabase, membership, userId } = await docentlikBaglami("crm.docentlik.kullan");
  const id = metin(formData, "form_id", 80);
  if (!kimlikMi(id)) throw new Error("Form bulunamadı.");
  const { data, error } = await supabase.from("docentlik_formlari").select(`${YENILENECEK_SUTUNLAR},opportunity_id`).eq("id", id).eq("organization_id", membership.organization_id).maybeSingle();
  if (error) throw new Error("Form okunamadı: " + error.message);
  if (!data) throw new Error("Form bulunamadı.");
  const f = data as YenilenecekForm & { opportunity_id: string | null };
  const r = await teslimiYenidenHesapla(supabase, membership.organization_id, f, userId);
  if (!r.tamam) throw new Error(r.neden);
  revalidatePath("/panel/docentlik");
  revalidatePath(`/panel/docentlik/${f.id}`);
  if (f.opportunity_id) revalidatePath(`/panel/crm/requests/${f.opportunity_id}`);
  await flashSuccess(`Ön hesaplama yenilendi: ${r.puan.toplam.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} puan${r.puan.disarida?.length ? ` · ${r.puan.disarida.length} madde dışarıda (Kısmi)` : ""}`);
}
export async function onHesabiYenile(formData: FormData) {
  return runPanelAction(() => onHesabiYenile__impl(formData));
}

async function bekleyenleriHesapla__impl(): Promise<void> {
  const { supabase, membership, userId } = await docentlikBaglami("crm.docentlik.kullan");
  const r = await bekleyenleriHesapla(supabase, membership.organization_id, userId);
  revalidatePath("/panel/docentlik", "layout");
  if (!r.tamam && !r.hata) { await flashSuccess("Puanı oluşmamış teslim yok"); return; }
  if (!r.tamam) throw new Error(`Hiçbir teslim hesaplanamadı: ${r.nedenler.slice(0, 2).join(" · ")}`);
  await flashSuccess(`${r.tamam} teslim adaydan yeni form istenmeden hesaplandı${r.hata ? ` · ${r.hata} teslim hesaplanamadı (${r.nedenler.slice(0, 2).join(" · ")})` : ""}`);
}
export async function bekleyenTeslimleriHesapla() {
  return runPanelAction(() => bekleyenleriHesapla__impl());
}

/* Uzman hesabı: madde madde puan + fark gerekçesi. Toplamı veritabanı maddelerden yazar. */
async function uzmanHesabiKaydet__impl(formData: FormData): Promise<void> {
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.uzman");
  const id = metin(formData, "form_id", 80);
  if (!kimlikMi(id)) throw new Error("Form bulunamadı.");
  const f = await formuOku(supabase, membership.organization_id, id);
  if (!f.on_puan) throw new Error("Form puanlanmadan uzman hesabı girilemez.");
  const { hesap, hatalar } = uzmanHesabiniOku(f.on_puan.maddeler.map((m) => m.kod), (ad) => String(formData.get(ad) ?? ""));
  if (hatalar.length) {
    const adlar = hatalar.map((k) => f.on_puan!.maddeler.find((m) => m.kod === k)?.ad ?? k);
    throw new Error(`Her maddeye 0 ile 1000 arasında bir puan yazın (eksik ya da hatalı: ${adlar.slice(0, 4).join(", ")}).`);
  }
  const { error } = await supabase.rpc("docentlik_uzman_hesabi_kaydet", {
    p_form: f.id, p_maddeler: hesap.maddeler, p_gerekceler: hesap.gerekceler, p_notu: metin(formData, "uzman_notu", 2000) || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
  revalidatePath(`/panel/docentlik/${f.id}`);
}
export async function uzmanHesabiKaydet(formData: FormData) {
  return runPanelAction(() => uzmanHesabiKaydet__impl(formData), "Uzman hesabı kaydedildi; sistemle madde madde karşılaştırıldı");
}

/* Değerlendirmeyi kabul et: puan farkı açıkken veritabanı reddeder (docentlik_degerlendirmeyi_kapat). */
async function degerlendirmeyiKapat__impl(formData: FormData): Promise<void> {
  const { supabase } = await docentlikBaglami("crm.docentlik.uzman");
  const id = metin(formData, "form_id", 80);
  if (!kimlikMi(id)) throw new Error("Form bulunamadı.");
  const { error } = await supabase.rpc("docentlik_degerlendirmeyi_kapat", { p_form: id });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
  revalidatePath(`/panel/docentlik/${id}`);
}
export async function degerlendirmeyiKapat(formData: FormData) {
  return runPanelAction(() => degerlendirmeyiKapat__impl(formData), "Değerlendirme kabul edildi; uzman hesabı artık değiştirilemez");
}

/*
  KVKK AYDINLATMA METNİ (14.12.2026). Kaydetmek onayı SIFIRLAR (veritabanı
  işlevi): onaylanmış metnin üstüne yazılan her değişiklik yeniden
  incelenir. Onay sürüm numarasıyla verilir — inceleyen ekranı açıkken
  başka biri metni değiştirdiyse onay reddedilir ("siz incelerken
  değişti"). Yalnızca Kurum Sahibi/yönetici: veritabanı rolü de denetler.
*/
async function aydinlatmaKaydet__impl(formData: FormData): Promise<void> {
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kriter");
  const okuma = aydinlatmaFormunuOku((ad) => { const v = formData.get(ad); return typeof v === "string" ? v : null; });
  if (okuma.sorunlar.length) throw new Error(okuma.sorunlar[0]);
  const { error } = await supabase.rpc("docentlik_aydinlatma_kaydet", {
    p_organization: membership.organization_id, p_metin: okuma.metin, p_acik_riza: okuma.acikRiza,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
}
export async function aydinlatmaKaydet(formData: FormData) {
  return runPanelAction(() => aydinlatmaKaydet__impl(formData), "Aydınlatma metni kaydedildi; yayımlamak için inceleyip onaylayın");
}

async function aydinlatmaOnayla__impl(formData: FormData): Promise<void> {
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kriter");
  const surum = Number(metin(formData, "surum", 6));
  if (!Number.isInteger(surum) || surum < 1) throw new Error("Onaylanacak metin sürümü okunamadı; sayfayı yenileyin.");
  const { error } = await supabase.rpc("docentlik_aydinlatma_onayla", { p_organization: membership.organization_id, p_surum: surum });
  if (error) throw new Error(error.message);
  revalidatePath("/panel/docentlik");
}
export async function aydinlatmaOnayla(formData: FormData) {
  return runPanelAction(() => aydinlatmaOnayla__impl(formData), "Aydınlatma metni onaylandı; aday formları bu metinle açılır");
}

/*
  EK SORULARI ArvoAI İLE YENİDEN YAZ (14.12.2026). Sorular istemciden
  ALINMAZ: rapor sunucuda kayıttan yeniden kurulur ve ArvoAI'a yalnızca
  ekSoruGirdisi ({madde, eksik}) gider. Sonuç yalnızca ekrandaki kutuları
  doldurur; satışçı düzenleyip mevcut müşteri soru akışıyla gönderir.
  Hata yutulmaz, kutuların altında yazar (hazır sorular yerinde kalır).
*/
export type EkSoruTaslagi = { sorular?: string[]; saglayici?: string; hata?: string; kimlik: number };
export async function ekSoruTaslagi(formId: string, onceki: EkSoruTaslagi): Promise<EkSoruTaslagi> {
  const kimlik = onceki.kimlik + 1;
  // Kapı try'ın DIŞINDA: yetkisizlikte notFound() Next'in kendi akışıyla 404 olmalı, hata metnine dönmemeli.
  const { supabase, membership } = await docentlikBaglami("crm.docentlik.kullan");
  try {
    if (!kimlikMi(formId)) return { hata: "Form bulunamadı.", kimlik };
    const veri = await raporVerisi(supabase, membership.organization_id, formId);
    if (!veri) return { hata: "Rapor yalnızca teslim edilmiş formda üretilir.", kimlik };
    if (!veri.rapor.ekSorular.length) return { hata: "Eksik bilgi yok; sorulacak soru kalmadı.", kimlik };
    const sonuc = await ekSorulariTaslakla(ekSoruGirdisi(veri.rapor.ekSorular));
    return { sorular: sonuc.sorular, saglayici: sonuc.saglayici, kimlik };
  } catch (e) {
    return { hata: e instanceof Error ? e.message : "ArvoAI çağrısı başarısız.", kimlik };
  }
}
