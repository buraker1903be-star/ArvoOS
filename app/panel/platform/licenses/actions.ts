"use server";

import { alanAcik } from "@/lib/konsol-alanlari";
import { konsolAlaniniDogrula, kendiKurumuysaTamYetki } from "../konsol-alani";
import { runPanelAction } from "@/lib/panel-action";

import { revalidatePath, updateTag } from "next/cache";
import { lisansOlcumEtiketi } from "@/lib/lisans-olcumleri";
import { getPanelContext } from "@/lib/panel-context";
import { isAddonProduct, productName, type ProductCode } from "@/lib/products";
import { URUN_KOTALARI } from "@/lib/urun-kotasi";
import { urunLisansiniYansit } from "@/lib/urun-yansitma";
import { OZEL_ALAN_ADI_UYARISI, ozelAlanAdiAcikMi } from "@/lib/paket-adlari";
import { kurusOku } from "@/lib/turkish-amount";
import { kapanisNedeniOku } from "@/lib/kapanis-nedeni";
import { alanFarki, konsolKaydiYaz, LISANS_ALANLARI, URUN_LISANS_ALANLARI } from "../konsol-kaydi";

/*
  ÖNCEKİ DEĞER (02.11.2026): kaydın "önce → sonra"sı için. Okunamazsa
  işlem durmaz ama kayıt da YAZILMAZ: eski değeri bilmeden yazılan
  "— → 20" satırı, değerin hiç yokken açıldığını söyleyen yanlış bir kayıt.
*/
async function oncekiSatir(sorgu: PromiseLike<{ data: unknown; error: { message: string } | null }>, ne: string) {
  const { data, error } = await sorgu;
  if (error) {
    console.error(`[konsol] ${ne} için önceki değer okunamadı; işlem kaydı yazılmayacak`, error.message);
    return undefined;
  }
  return (data as Record<string, unknown> | null) ?? null;
}

const licenseStatuses = new Set(["trialing", "active", "past_due", "suspended", "canceled"]);
const productStatuses = new Set(["inactive", ...licenseStatuses]);
const planCodes = new Set(["starter", "professional", "enterprise"]);

function readPositiveInteger(formData: FormData, key: string) {
  const value = Number.parseInt(String(formData.get(key) ?? ""), 10);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${key} pozitif bir tam sayı olmalı.`);
  return value;
}

function readNonNegativeInteger(formData: FormData, key: string) {
  const value = Number.parseInt(String(formData.get(key) ?? ""), 10);
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${key} sıfır veya pozitif olmalı.`);
  return value;
}

// Kuruma özel aylık ücret (TL → kuruş). Boşsa kartla ödeme kapalı kalır.
function readOptionalMonthlyFee(formData: FormData, key = "monthly_fee") {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return null;
  const value = kurusOku(raw);
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error("Aylık ücret pozitif bir tutar olmalı.");
  return value;
}

/*
  ÜCRET ALANLARI FİNANS YETKİSİNE BAĞLI (30.11.2026).

  Lisans formu `musteriler` alanıyla açılıyor ve ücreti de o form
  yazıyordu: finans alanı kapalı bir kurucu fiyat değiştirebiliyordu.
  Ekranda alanı gizlemek YETMEZ — form doğrudan da gönderilebilir
  (AGENTS.md: yetki üç yerde). Kapalıyken alan OKUNMUYOR ve kayıttaki
  değer olduğu gibi korunuyor.

  ÖNCEKİ DEĞER OKUNAMAZSA İŞLEM DÜŞÜYOR. `?? null` yazmak, okuma
  düştüğünde kurumun ücretini sessizce SIFIRLARDI; bu, yetkisiz bir
  kullanıcının fiyatı silmesiyle aynı sonuç.
*/
function ucretKorumasi<T>(finansAcik: boolean, yeni: T, eski: T | undefined, alan: string): T {
  if (finansAcik) return yeni;
  if (eski === undefined) throw new Error(`${alan} korunamadı: lisansın önceki değeri okunamadı. Finans yetkisi olmadan ücret alanı değiştirilemez.`);
  return eski;
}

async function updateOrganizationLicense__impl(formData: FormData) {
  const { supabase, isPlatformOwner, konsolKapsami, organization } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "musteriler");
  const finansAcik = alanAcik(konsolKapsami, "finans");

  const organizationId = String(formData.get("organization_id") ?? "").trim();
  kendiKurumuysaTamYetki(konsolKapsami, organizationId, organization.id);
  const planCode = String(formData.get("plan_code") ?? "").trim();
  const licenseStatus = String(formData.get("license_status") ?? "").trim();
  const userLimit = readPositiveInteger(formData, "user_limit");
  const storageLimitMb = readPositiveInteger(formData, "storage_limit_mb");
  const aiCreditLimit = readNonNegativeInteger(formData, "ai_credit_limit");
  const trialEndsAt = String(formData.get("trial_ends_at") ?? "").trim();
  const currentPeriodEnd = String(formData.get("current_period_end") ?? "").trim();
  const suspensionReason = String(formData.get("suspension_reason") ?? "").trim();
  const monthlyFee = readOptionalMonthlyFee(formData);
  /* Ek koltuk: bedeli TL girilir (kuruşa çevrilir), tavan adettir.
     Bedel boşsa 0 — "bu kurumdan ek koltuk için ücret alınmaz". */
  const extraUserFee = readOptionalMonthlyFee(formData, "extra_user_fee") ?? 0;
  const extraUserCap = readNonNegativeInteger(formData, "extra_user_cap");

  if (!organizationId) throw new Error("Kurum seçilmedi.");
  if (!planCodes.has(planCode)) throw new Error("Geçerli bir paket seçin.");
  if (!licenseStatuses.has(licenseStatus)) throw new Error("Geçerli bir lisans durumu seçin.");

  /* Özel alan adı olan kurum Özel kurum paketinden düşürülemez (lib/paket-adlari). */
  if (!ozelAlanAdiAcikMi(planCode)) {
    const { data: kurum, error: kurumHatasi } = await supabase.from("organizations").select("custom_domain").eq("id", organizationId).maybeSingle();
    if (kurumHatasi) throw new Error(`Kurum okunamadı: ${kurumHatasi.message}`);
    if (kurum?.custom_domain) throw new Error(`${OZEL_ALAN_ADI_UYARISI} Bu kurumun alan adı (${kurum.custom_domain}) var; paketi değiştirmek için önce Kurum Ayarları'ndan kaldırın.`);
  }

  const { data: userData } = await supabase.auth.getUser();
  const once = await oncekiSatir(
    supabase.from("organization_licenses").select(Object.keys(LISANS_ALANLARI).join(",")).eq("organization_id", organizationId).maybeSingle(),
    "ArvoOS lisansı",
  );
  /* Kayıp nedeni (02.11.2026, lib/kapanis-nedeni): açıktan İptal'e geçerken zorunlu.
     Önceki durum okunamadıysa (once === undefined) kapanış sayılır ve neden istenir. */
  const kapanis = kapanisNedeniOku({
    yeniDurum: licenseStatus,
    eskiDurum: once ? String((once as { license_status?: string }).license_status ?? "") || null : null,
    neden: String(formData.get("kapanis_nedeni") ?? ""),
    not: String(formData.get("kapanis_notu") ?? ""),
  });
  const now = new Date().toISOString();
  const eskiLisans = once as { monthly_fee?: number | null; extra_user_fee?: number | null } | undefined;
  const payload = {
    organization_id: organizationId,
    kapanis_nedeni: kapanis.neden,
    kapanis_notu: kapanis.not,
    plan_code: planCode,
    license_status: licenseStatus,
    trial_ends_at: trialEndsAt ? new Date(trialEndsAt).toISOString() : null,
    current_period_end: currentPeriodEnd ? new Date(currentPeriodEnd).toISOString() : null,
    user_limit: userLimit,
    storage_limit_mb: storageLimitMb,
    ai_credit_limit: aiCreditLimit,
    monthly_fee: ucretKorumasi(finansAcik, monthlyFee, eskiLisans?.monthly_fee ?? null, "Aylık ücret"),
    extra_user_fee: ucretKorumasi(finansAcik, extraUserFee, eskiLisans?.extra_user_fee ?? 0, "Ek koltuk bedeli"),
    extra_user_cap: extraUserCap,
    suspended_at: licenseStatus === "suspended" ? now : null,
    suspension_reason: licenseStatus === "suspended" ? suspensionReason || "Kurucu tarafından askıya alındı" : null,
    updated_by: userData.user?.id ?? null,
    updated_at: now,
  };

  const { error: licenseError } = await supabase.from("organization_licenses").upsert(payload, { onConflict: "organization_id" });
  if (licenseError) throw new Error(`Lisans kaydedilemedi: ${licenseError.message}`);

  const organizationStatus = licenseStatus === "suspended" || licenseStatus === "canceled" ? "suspended" : "active";
  const { error: organizationError } = await supabase.from("organizations").update({
    plan_code: planCode,
    status: organizationStatus,
    provisioning_state: licenseStatus === "suspended" ? "suspended" : undefined,
    updated_at: now,
  }).eq("id", organizationId);
  if (organizationError) throw new Error(`Kurum durumu güncellenemedi: ${organizationError.message}`);

  if (once !== undefined) {
    await konsolKaydiYaz({
      organizationId, userId: userData.user?.id ?? null, entityType: "organization_license", entityId: organizationId,
      baslik: once ? "ArvoOS lisansı değişti" : "ArvoOS lisansı açıldı",
      degisiklikler: alanFarki(once, payload, LISANS_ALANLARI),
    });
  }

  revalidatePath("/panel", "layout");
  // Müşteri detayının Lisanslar penceresi aynı bileşeni gösteriyor.
  revalidatePath(`/panel/platform/musteriler/${organizationId}`);
  // Kopya ve kullanım önbelleği: kayıttan hemen sonra doğru görünmeli.
  updateTag(lisansOlcumEtiketi(organizationId));
}

// ArvoLab / ArvoARC aboneliği: ArvoOS'un kendi lisansından ayrı, ürün başına ücret
// ve dönem. Kurum yalnızca aldığı ürüne öder; ücreti boş bırakılan üründe
// kartla ödeme açılmaz.
async function updateProductLicense__impl(formData: FormData) {
  const { supabase, isPlatformOwner, konsolKapsami, organization } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "musteriler");

  const organizationId = String(formData.get("organization_id") ?? "").trim();
  kendiKurumuysaTamYetki(konsolKapsami, organizationId, organization.id);
  const product = String(formData.get("product") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();
  const planCode = String(formData.get("plan_code") ?? "").trim();
  const currentPeriodEnd = String(formData.get("current_period_end") ?? "").trim();
  const suspensionReason = String(formData.get("suspension_reason") ?? "").trim();
  const monthlyFee = readOptionalMonthlyFee(formData);

  /*
    Ürün kotaları. Yalnızca ölçümü yazılmış alanlar okunuyor
    (lib/urun-kotasi.ts); tanımsız bir anahtarı kaydetmek, karşılığı
    olmayan bir limit saklamak olurdu — ArvoOS'ta storage_limit_mb ile
    tam olarak bunu yaşadık.

    Boş bırakılan alan SİLİNİYOR, sıfır yazılmıyor: sıfır limit "hak yok"
    demek ve boş bırakan kurucu bunu kastetmiyor.
  */
  const limits: Record<string, number> = {};
  for (const alan of URUN_KOTALARI[product as ProductCode] ?? []) {
    const ham = String(formData.get(`kota_${alan.anahtar}`) ?? "").trim();
    if (!ham) continue;
    const sayi = Number(ham.replace(/\./g, ""));
    if (!Number.isFinite(sayi) || sayi <= 0) continue;
    limits[alan.anahtar] = Math.round(sayi);
  }

  if (!organizationId) throw new Error("Kurum seçilmedi.");
  if (!isAddonProduct(product)) throw new Error("Geçerli bir ürün seçin.");
  if (!productStatuses.has(status)) throw new Error("Geçerli bir lisans durumu seçin.");
  if (planCode && !planCodes.has(planCode)) throw new Error("Geçerli bir paket seçin.");

  const { data: userData } = await supabase.auth.getUser();
  const once = await oncekiSatir(
    supabase.from("organization_product_licenses").select(Object.keys(URUN_LISANS_ALANLARI).join(","))
      .eq("organization_id", organizationId).eq("product", product).maybeSingle(),
    `${productName(product)} lisansı`,
  );
  const kapanis = kapanisNedeniOku({
    yeniDurum: status,
    eskiDurum: once ? String((once as { status?: string }).status ?? "") || null : null,
    neden: String(formData.get("kapanis_nedeni") ?? ""),
    not: String(formData.get("kapanis_notu") ?? ""),
  });
  const now = new Date().toISOString();
  const yeni = {
    organization_id: organizationId,
    product,
    status,
    kapanis_nedeni: kapanis.neden,
    kapanis_notu: kapanis.not,
    plan_code: planCode || null,
    monthly_fee: monthlyFee,
    limits,
    current_period_end: currentPeriodEnd ? new Date(currentPeriodEnd).toISOString() : null,
    suspended_at: status === "suspended" ? now : null,
    suspension_reason: status === "suspended" ? suspensionReason || "Kurucu tarafından askıya alındı" : null,
    updated_by: userData.user?.id ?? null,
    updated_at: now,
  };
  const { error } = await supabase.from("organization_product_licenses").upsert(yeni, { onConflict: "organization_id,product" });
  if (error) throw new Error(`${productName(product)} lisansı kaydedilemedi: ${error.message}`);

  /* Kayıt yansıtmadan ÖNCE: yansıtma düşüp fırlatsa da lisans
     veritabanında değişti ve bunun izi kalmalı. */
  if (once !== undefined) {
    await konsolKaydiYaz({
      organizationId, userId: userData.user?.id ?? null, entityType: "product_license", entityId: product,
      baslik: `${productName(product)} lisansı ${once ? "değişti" : "açıldı"}`,
      degisiklikler: alanFarki(once, yeni, URUN_LISANS_ALANLARI),
    });
  }

  await urunLisansiniYansit(organizationId, product);

  // Müşteri detayının Lisanslar penceresi aynı bileşeni gösteriyor.
  revalidatePath(`/panel/platform/musteriler/${organizationId}`);
  // Kopya ve kullanım önbelleği: kayıttan hemen sonra doğru görünmeli.
  updateTag(lisansOlcumEtiketi(organizationId));
  revalidatePath("/panel/billing");
}


/*
  Köprüyü yeniden yansıtma.

  Konsolda durum "Aktif" görünürken ürün tarafı hâlâ "Deneme" gösteriyordu:
  yansıtma bir noktada başarısız olmuş ve bir daha denenmemişti. Yansıtma
  yalnızca lisans KAYDEDİLİRKEN çalışıyor, kurucunun elinde tekrar denemek
  için hiçbir düğme yoktu — üstelik form değişiklik olmadan kaydetmeye de
  izin vermiyor, yani "aynısını tekrar kaydet" bile yapılamıyordu.

  Veriye dokunmaz: yalnızca mevcut durumu ürün veritabanına yeniden yazar.
*/
async function urunuYenidenYansit__impl(formData: FormData) {
  const { isPlatformOwner, konsolKapsami, organization } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "musteriler");

  const organizationId = String(formData.get("organization_id") ?? "").trim();
  kendiKurumuysaTamYetki(konsolKapsami, organizationId, organization.id);
  const product = String(formData.get("product") ?? "").trim();
  if (!organizationId) throw new Error("Kurum seçilmedi.");
  if (!isAddonProduct(product)) throw new Error("Bu ürünün köprüsü yok.");

  /*
    YANSITMA TEK YERDEN (17.10.2026 düzeltmesi).

    Burada üç ürün dalı ELLE yeniden yazılıydı; oysa
    lib/urun-yansitma.ts tam bunu önlemek için var ("ikisi ayrı
    yazılsaydı birinin hata mesajı ötekinden sapardı"). Zaten
    sapmışlardı: mesajlar farklıydı ve ArvoARC dalında "köprü
    kapalı" hâli iki kopyada da hata sayılmıyordu. Lisans formu
    (updateProductLicense) ve modül erişim anahtarı bu yardımcıyı
    çağırıyor; yeniden yansıtma düğmesi de artık çağırıyor.
  */
  await urunLisansiniYansit(organizationId, product);

  // Müşteri detayının Lisanslar penceresi aynı bileşeni gösteriyor.
  revalidatePath(`/panel/platform/musteriler/${organizationId}`);
  // Kopya ve kullanım önbelleği: kayıttan hemen sonra doğru görünmeli.
  updateTag(lisansOlcumEtiketi(organizationId));
}

/*
  "AI kullanımını sıfırla" işlemi kaldırıldı. ai_credits_used sütununu
  hiçbir kod artırmıyor — ArvoLab asistanı tüketimi kendi veritabanında
  tutuyor — yani bu işlem hep 0 olan bir sayacı 0'a çekiyordu. Çalışır
  görünen ama hiçbir şey yapmayan bir düğme, kurucuya kotanın işlediğini
  düşündürüyordu. ArvoLab tüketimi buraya yazmaya başlayınca geri gelir.
*/

// Hata mesajlarını kullanıcıya ulaştıran sarmalayıcılar (lib/panel-action.ts).
export async function updateOrganizationLicense(...args: Parameters<typeof updateOrganizationLicense__impl>) {
  return runPanelAction(() => updateOrganizationLicense__impl(...args), "Lisans kaydedildi");
}
export async function updateProductLicense(...args: Parameters<typeof updateProductLicense__impl>) {
  return runPanelAction(() => updateProductLicense__impl(...args), "Ürün lisansı kaydedildi");
}
export async function urunuYenidenYansit(...args: Parameters<typeof urunuYenidenYansit__impl>) {
  return runPanelAction(() => urunuYenidenYansit__impl(...args), "Ürün veritabanına yeniden yansıtıldı");
}

/*
  ArvoOS ERİŞİMİNİ KAPAT / AÇ (14.10.2026, kurum sahibinin isteği:
  "müşteri ödeme yapmaz ise hemen kapatabilelim").

  Tam lisans formundan geçmeden tek dokunuşla: kapatınca çekirdek lisans
  'suspended' olur ve panel kurumun bütün sayfa ve işlemlerini kilit
  ekranına yönlendirir (lib/panel-context getPanelContext). Kurum sahibi
  oradan ödeme ekranına ulaşabiliyor; ödeme onaylanınca lisans yeniden
  'active' olur (payments/actions), erişim kendiliğinden açılır.

  Açınca 'active': kapatmadan önce 'past_due' idiyse de active'e döner;
  dönem sonu geçmişse sabah işi onu yine 'past_due' yapar (açık kalır).
  Ücret, dönem ve kota değişmez — yalnızca erişim.

  Lisans formundaki gibi kurumun durumu da eşleniyor (organizations.status,
  provisioning_state). Eskiden formdan yeniden açılan kurumda
  provisioning_state 'suspended' kalıyordu; burada açarken geri alınıyor.
*/
async function cekirdekErisimi__impl(formData: FormData) {
  const { supabase, isPlatformOwner, konsolKapsami, organization, userId } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "musteriler");

  const organizationId = String(formData.get("organization_id") ?? "").trim();
  kendiKurumuysaTamYetki(konsolKapsami, organizationId, organization.id);
  const ac = String(formData.get("ac") ?? "") === "true";
  // Sebep kilit ekranında kuruma gösteriliyor ve kayda geçiyor.
  const sebep = String(formData.get("reason") ?? "").trim().slice(0, 300);
  if (!organizationId) throw new Error("Kurum seçilmedi.");
  if (!ac && !sebep) throw new Error("Kapatma sebebi zorunlu. Müşteri sorduğunda yanıtın kayıtta olması gerekiyor.");

  const { data: kurum, error: kurumHatasi } = await supabase.from("organizations")
    .select("slug,provisioning_state").eq("id", organizationId).maybeSingle();
  if (kurumHatasi) throw new Error(`Kurum okunamadı: ${kurumHatasi.message}`);
  if (!kurum) throw new Error("Kurum bulunamadı.");
  // Konsol bu kurumdan çalışıyor; kapatmak kurucuyu dışarıda bırakırdı.
  if (kurum.slug === "arvo-os") throw new Error("Arvo'nun kendi kurumunun erişimi kapatılamaz.");

  const now = new Date().toISOString();
  const { data: guncellenen, error } = await supabase.from("organization_licenses").update({
    license_status: ac ? "active" : "suspended",
    suspended_at: ac ? null : now,
    suspension_reason: ac ? null : sebep,
    updated_by: userId,
    updated_at: now,
  }).eq("organization_id", organizationId).select("organization_id");
  if (error) throw new Error(`Erişim değiştirilemedi: ${error.message}`);
  if (!guncellenen?.length) throw new Error("Kurumun ArvoOS lisansı bulunamadı.");

  const { error: kurumGuncelleme } = await supabase.from("organizations").update({
    status: ac ? "active" : "suspended",
    ...(ac
      ? (kurum.provisioning_state === "suspended" ? { provisioning_state: "active" } : {})
      : { provisioning_state: "suspended" }),
    updated_at: now,
  }).eq("id", organizationId);
  if (kurumGuncelleme) throw new Error(`Kurum durumu güncellenemedi: ${kurumGuncelleme.message}`);

  revalidatePath("/panel", "layout");
  revalidatePath(`/panel/platform/musteriler/${organizationId}`);
  // Kopya ve kullanım önbelleği: kayıttan hemen sonra doğru görünmeli.
  updateTag(lisansOlcumEtiketi(organizationId));
}

export async function cekirdekErisimi(...args: Parameters<typeof cekirdekErisimi__impl>) {
  const [veri] = args;
  return runPanelAction(() => cekirdekErisimi__impl(...args),
    String(veri.get("ac") ?? "") === "true" ? "ArvoOS erişimi açıldı" : "ArvoOS erişimi kapatıldı");
}
