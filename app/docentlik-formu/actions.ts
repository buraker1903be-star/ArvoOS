"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { adayBeyaniniOku, BELGE_TURLERI, donemAdi, teslimEksikleri } from "@/lib/docentlik/beyan";
import { onPuanHesapla, teslimOzeti } from "@/lib/docentlik/puan";
import { puanlamaSeti, setinBelgeleri } from "@/lib/docentlik/erisim";
import { onHesapla, onHesapOzeti } from "@/lib/docentlik/on-hesap";

/*
  ADAY KAPISI · İŞLEMLER (13.12.2026, 20261213200910). Oturum yok; kimlik
  bağlantıdaki anahtardır. Her işlem veritabanında anahtarla formu
  kilitler ve açık değilse (teslim / iptal / süre doldu) reddeder
  (private.arvo_docentlik_acik_form). Yönetici istemcisi yalnızca bu
  işlevleri çağırır; anahtarı olmayan hiçbir kayda dokunmaz.

  Ön puan SUNUCUDA, teslim anında hesaplanır (lib/docentlik/puan.ts):
  eskiden AkademikMerkez'in HTML formu puanı adayın tarayıcısında
  hesaplıyordu ve sonuç JSON dosyasıyla e-postaya gidiyordu.
*/

const ANAHTAR = /^[A-Za-z0-9_-]{32,128}$/;
const BELGE_EN_BUYUK = 5 * 1024 * 1024;
const IZINLI_TURLER = new Map([
  ["application/pdf", "pdf"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
]);

export type AdayIslemDurumu = { durum: "bos" | "kaydedildi" | "hata"; mesaj: string | null; eksikler: string[]; an: string | null };
export type BelgeDurumu = { durum: "bos" | "yuklendi" | "silindi" | "hata"; mesaj: string | null; belgeler: { id: string; tur: string; ad: string; boyut: number }[] | null };

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

const YAPILANDIRMA_EKSIK = "Form şu anda kullanılamıyor. Lütfen danışmanınızla iletişime geçin.";
/** Sunucu anahtarı yoksa null; çağıran adaya YAPILANDIRMA_EKSIK yazar, sebep günlükte. */
function yonetici(): Admin | null {
  const admin = createAdminClient();
  if (!admin) console.error("[docentlik-aday] SUPABASE_SERVICE_ROLE_KEY tanımlı değil; aday işlemi yapılamadı.");
  return admin;
}

/** Veritabanının Türkçe hata metni adaya aynen gösterilir; başka bir şey "tekrar deneyin" olur ve günlüğe yazılır. */
function adayHatasi(hata: { message?: string } | null, baglam: string): string {
  const mesaj = hata?.message ?? "";
  if (/teslim edildi|iptal edildi|süresi doldu|geçersiz|En çok 40|doğrulanmış değil|seçilmeli|aydınlatma|yayımlanmadı|rıza|güncellendi/.test(mesaj)) return mesaj;
  console.error(`[docentlik-aday] ${baglam}:`, mesaj);
  return "İşlem tamamlanamadı. Lütfen birkaç dakika sonra tekrar deneyin.";
}

async function formuBul(admin: Admin, anahtar: string): Promise<{ id: string; organization_id: string; aday_ad: string; deneme: boolean } | null> {
  const { data, error } = await admin.rpc("arvo_docentlik_aday_formu", { p_anahtar: anahtar });
  if (error) throw new Error("Form okunamadı: " + error.message);
  const f = data as { id: string; durum: string; aday_ad: string } | null;
  if (!f || f.durum !== "acik") return null;
  const { data: satir, error: e2 } = await admin.from("docentlik_formlari").select("organization_id,deneme").eq("id", f.id).maybeSingle();
  if (e2) throw new Error("Form okunamadı: " + e2.message);
  // Deneme işareti aday kapısının yanıtında YOK (aday görmez); satırdan okunur.
  const r = satir as { organization_id: string; deneme: boolean } | null;
  return r ? { id: f.id, organization_id: r.organization_id, aday_ad: f.aday_ad, deneme: r.deneme === true } : null;
}

export async function taslakKaydet(anahtar: string, _onceki: AdayIslemDurumu, formData: FormData): Promise<AdayIslemDurumu> {
  if (!ANAHTAR.test(anahtar)) return { durum: "hata", mesaj: "Form bağlantısı geçersiz.", eksikler: [], an: null };
  const beyan = adayBeyaniniOku(formData);
  const admin = yonetici();
  if (!admin) return { durum: "hata", mesaj: YAPILANDIRMA_EKSIK, eksikler: [], an: null };
  const { data, error } = await admin.rpc("arvo_docentlik_taslak_kaydet", { p_anahtar: anahtar, p_veri: beyan });
  if (error) return { durum: "hata", mesaj: adayHatasi(error, "taslak"), eksikler: [], an: null };
  return { durum: "kaydedildi", mesaj: "Taslağınız kaydedildi. Bağlantıyla daha sonra kaldığınız yerden devam edebilirsiniz.", eksikler: [], an: String(data) };
}

export async function formuTeslimEt(anahtar: string, _onceki: AdayIslemDurumu, formData: FormData): Promise<AdayIslemDurumu> {
  if (!ANAHTAR.test(anahtar)) return { durum: "hata", mesaj: "Form bağlantısı geçersiz.", eksikler: [], an: null };
  const beyan = adayBeyaniniOku(formData);
  const eksikler = teslimEksikleri(beyan);
  const admin = yonetici();
  if (!admin) return { durum: "hata", mesaj: YAPILANDIRMA_EKSIK, eksikler: [], an: null };
  if (eksikler.length) {
    // Eksik varken yazdıkları kaybolmasın: taslak olarak saklanır.
    const { error } = await admin.rpc("arvo_docentlik_taslak_kaydet", { p_anahtar: anahtar, p_veri: beyan });
    if (error) return { durum: "hata", mesaj: adayHatasi(error, "teslim-taslak"), eksikler, an: null };
    return { durum: "hata", mesaj: "Formu göndermeden önce şu alanları tamamlayın:", eksikler, an: null };
  }
  const form = await formuBul(admin, anahtar);
  if (!form) return { durum: "hata", mesaj: "Bu form bağlantısı artık açık değil.", eksikler: [], an: null };
  /* Ad CRM kaydından gelir ve formda yeniden sorulmaz (14.12.2026); gizli alan elle değiştirilse de kayıt CRM'dekidir. */
  beyan.kisisel.ad = form.aday_ad;

  const secim = await puanlamaSeti(admin, form.organization_id, beyan.basvuru.temel_alan, beyan.basvuru.donem, form.deneme);
  const set = secim?.set ?? null;
  /*
    Onaylı set yoksa PDF'ten çıkarılmış taslakla OTOMATİK ön hesaplama
    (15.12.2026, lib/docentlik/on-hesap.ts): kaynak denetimini geçen
    kurallar kullanılır, geçmeyenler "İnceleme gerekli". Eskiden bu
    durumda puan hiç hesaplanmıyordu.
  */
  const hedef = { temel_alan: beyan.basvuru.temel_alan, donem: beyan.basvuru.donem };
  const sonuc = !set ? null
    : secim?.onHesap ? onHesapla(beyan, secim.onHesap, await setinBelgeleri(admin, form.organization_id, secim.onHesap.kurallar), hedef)
    : onPuanHesapla(beyan, set);
  const ozet = secim?.onHesap && sonuc
    ? onHesapOzeti(beyan.kisisel.ad || form.aday_ad, beyan.basvuru.donem, beyan.basvuru.temel_alan, sonuc)
    : teslimOzeti(beyan.kisisel.ad || form.aday_ad, donemAdi(beyan.basvuru.donem), beyan.basvuru.temel_alan, sonuc, secim?.demo ?? false);
  const { error } = await admin.rpc("arvo_docentlik_teslim", {
    p_anahtar: anahtar,
    p_veri: beyan,
    p_temel_alan: beyan.basvuru.temel_alan,
    p_donem: beyan.basvuru.donem,
    p_kriter_set: set?.id ?? null,
    p_on_puan: sonuc,
    p_ozet: ozet,
  });
  if (error) return { durum: "hata", mesaj: adayHatasi(error, "teslim"), eksikler: [], an: null };
  redirect(`/docentlik-formu/${anahtar}`);
}

async function belgeListesi(admin: Admin, anahtar: string): Promise<BelgeDurumu["belgeler"]> {
  const { data, error } = await admin.rpc("arvo_docentlik_aday_formu", { p_anahtar: anahtar });
  if (error) throw new Error("Belgeler okunamadı: " + error.message);
  return ((data as { belgeler?: BelgeDurumu["belgeler"] } | null)?.belgeler ?? []) as BelgeDurumu["belgeler"];
}

async function belgeYukle(anahtar: string, _onceki: BelgeDurumu, formData: FormData): Promise<BelgeDurumu> {
  if (!ANAHTAR.test(anahtar)) return { durum: "hata", mesaj: "Form bağlantısı geçersiz.", belgeler: null };
  const dosya = formData.get("belge");
  const tur = String(formData.get("belge_tur") ?? "");
  if (!BELGE_TURLERI.some(([k]) => k === tur)) return { durum: "hata", mesaj: "Belge türünü seçin.", belgeler: null };
  if (!(dosya instanceof File) || dosya.size === 0) return { durum: "hata", mesaj: "Yüklenecek dosyayı seçin.", belgeler: null };
  if (dosya.size > BELGE_EN_BUYUK) return { durum: "hata", mesaj: "Dosya en çok 5 MB olabilir. Büyük dosyaları bölerek ya da sıkıştırarak yükleyin.", belgeler: null };
  const uzanti = IZINLI_TURLER.get(dosya.type);
  if (!uzanti) return { durum: "hata", mesaj: "Yalnızca PDF, JPG, PNG ya da Word (DOCX) yüklenebilir.", belgeler: null };

  const admin = yonetici();
  if (!admin) return { durum: "hata", mesaj: YAPILANDIRMA_EKSIK, belgeler: null };
  const form = await formuBul(admin, anahtar);
  if (!form) return { durum: "hata", mesaj: "Bu form bağlantısı artık açık değil.", belgeler: null };
  const ad = dosya.name.replace(/[\\/]/g, "_").slice(0, 200) || `belge.${uzanti}`;
  const yol = `${form.organization_id}/${form.id}/${randomUUID()}.${uzanti}`;
  const { error: yukleme } = await admin.storage.from("docentlik-belgeleri").upload(yol, dosya, { contentType: dosya.type, upsert: false });
  if (yukleme) return { durum: "hata", mesaj: adayHatasi(yukleme, "belge-yukle"), belgeler: null };
  const { error } = await admin.rpc("arvo_docentlik_belge_ekle", { p_anahtar: anahtar, p_tur: tur, p_ad: ad, p_yol: yol, p_boyut: dosya.size, p_mime: dosya.type });
  if (error) {
    // Kayıt düşerse depodaki dosya sahipsiz kalmasın.
    const { error: silme } = await admin.storage.from("docentlik-belgeleri").remove([yol]);
    if (silme) console.error("[docentlik-aday] sahipsiz belge silinemedi:", yol, silme.message);
    return { durum: "hata", mesaj: adayHatasi(error, "belge-kayit"), belgeler: null };
  }
  return { durum: "yuklendi", mesaj: `“${ad}” yüklendi.`, belgeler: await belgeListesi(admin, anahtar) };
}

async function belgeSil(anahtar: string, _onceki: BelgeDurumu, formData: FormData): Promise<BelgeDurumu> {
  if (!ANAHTAR.test(anahtar)) return { durum: "hata", mesaj: "Form bağlantısı geçersiz.", belgeler: null };
  // Eskiden "belge_id" okunuyordu; düğme kimliği `sil` adıyla taşıyor (belgeIslemi de ona bakıyor).
  const belge = String(formData.get("sil") ?? "");
  const admin = yonetici();
  if (!admin) return { durum: "hata", mesaj: YAPILANDIRMA_EKSIK, belgeler: null };
  const { data, error } = await admin.rpc("arvo_docentlik_belge_sil", { p_anahtar: anahtar, p_belge: belge });
  if (error) return { durum: "hata", mesaj: adayHatasi(error, "belge-sil"), belgeler: null };
  const { error: silme } = await admin.storage.from("docentlik-belgeleri").remove([String(data)]);
  if (silme) console.error("[docentlik-aday] belge depodan silinemedi:", String(data), silme.message);
  return { durum: "silindi", mesaj: "Belge kaldırıldı.", belgeler: await belgeListesi(admin, anahtar) };
}

/* Belge formunun tek girişi: "Kaldır" düğmesi `sil` adıyla belgenin kimliğini taşır, yoksa yükleme. */
export async function belgeIslemi(anahtar: string, onceki: BelgeDurumu, formData: FormData): Promise<BelgeDurumu> {
  return formData.get("sil") ? belgeSil(anahtar, onceki, formData) : belgeYukle(anahtar, onceki, formData);
}

export type RizaDurumu = { durum: "bos" | "tamam" | "hata"; mesaj: string | null; rizaVar: boolean | null };

/*
  KVKK (14.12.2026, 20261214175317). Aday aydınlatma metnini okuduğunu
  onaylamadan form alanları hiç çizilmez ve veritabanı taslak/belge/teslimi
  reddeder. `surum` ekranda gösterilen metnin sürümü: arada kurum metni
  değiştirdiyse aday görmediği metni onaylamış olmaz.
*/
export async function aydinlatmaOkundu(anahtar: string, surum: number): Promise<AdayIslemDurumu> {
  if (!ANAHTAR.test(anahtar) || !Number.isInteger(surum)) return { durum: "hata", mesaj: "Form bağlantısı geçersiz.", eksikler: [], an: null };
  const admin = yonetici();
  if (!admin) return { durum: "hata", mesaj: YAPILANDIRMA_EKSIK, eksikler: [], an: null };
  const { error } = await admin.rpc("arvo_docentlik_aydinlatma_okundu", { p_anahtar: anahtar, p_surum: surum });
  if (error) return { durum: "hata", mesaj: adayHatasi(error, "aydinlatma"), eksikler: [], an: null };
  redirect(`/docentlik-formu/${anahtar}`);
}

/** Açık rıza AYRI eylem: formun gönderilmesinin şartı değil; verilebilir ve geri alınabilir. */
export async function acikRizaIslemi(anahtar: string, _onceki: RizaDurumu, fd: FormData): Promise<RizaDurumu> {
  if (!ANAHTAR.test(anahtar)) return { durum: "hata", mesaj: "Form bağlantısı geçersiz.", rizaVar: null };
  const ver = fd.get("riza") === "ver";
  const admin = yonetici();
  if (!admin) return { durum: "hata", mesaj: YAPILANDIRMA_EKSIK, rizaVar: null };
  const { data, error } = await admin.rpc("arvo_docentlik_acik_riza", { p_anahtar: anahtar, p_ver: ver });
  if (error) return { durum: "hata", mesaj: adayHatasi(error, "acik-riza"), rizaVar: null };
  const rizaVar = data === true;
  return { durum: "tamam", mesaj: rizaVar ? "Açık rızanız kaydedildi. İstediğiniz zaman geri alabilirsiniz." : "Açık rızanızı geri aldınız. Bu, formun gönderilmesine engel değildir.", rizaVar };
}
