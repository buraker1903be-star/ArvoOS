"use server";

import { konsolAlaniniDogrula, kendiKurumuysaTamYetki } from "./konsol-alani";
import { revalidatePath, updateTag } from "next/cache";
import { lisansOlcumEtiketi } from "@/lib/lisans-olcumleri";
import { flashSuccess, runPanelAction } from "@/lib/panel-action";
import { getPanelContext } from "@/lib/panel-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { urunKataloguOku } from "@/lib/urun-katalogu";
import { syncArcTenantQuietly } from "@/lib/arc-bridge";
import { urunLisansiniYansit } from "@/lib/urun-yansitma";
import { alanFarki, konsolKaydiYaz, URUN_LISANS_ALANLARI } from "./konsol-kaydi";

/* Önceki değer okunamazsa kayıt yazılmaz (licenses/actions.ts'teki gerekçe). */
async function oncekiLisans(admin: NonNullable<ReturnType<typeof createAdminClient>>, organizationId: string, product: string) {
  const { data, error } = await admin.from("organization_product_licenses").select("status,suspension_reason,integrated")
    .eq("organization_id", organizationId).eq("product", product).maybeSingle();
  if (error) {
    console.error("[konsol] modül için önceki değer okunamadı; işlem kaydı yazılmayacak", error.message);
    return undefined;
  }
  return (data as Record<string, unknown> | null) ?? null;
}

/*
  Modül matrisinin iki anahtarı.

  ERİŞİM ve KÖPRÜ ayrı tutuluyor, çünkü ayrı şeyler:

    status      — kiracı ürüne girebiliyor mu. Tahsilat aracı.
    integrated  — ArvoOS ile otomatik veri akışı var mı. Ürün tercihi.

  İkisi tek anahtara bindirilirse ödemesini yapmış ama bağımsız çalışmak
  isteyen kiracıya verilecek cevap kalmaz; ya senkronu zorlarız ya da
  ürününü kaparız.

  Yazma service_role ile: organization_product_licenses'ta authenticated
  için UPDATE politikası yok.
*/

async function kurucuVeUrun(formData: FormData) {
  const { supabase, userId, isPlatformOwner, konsolKapsami, organization } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "musteriler");

  const organizationId = String(formData.get("organization_id") ?? "").trim();
  kendiKurumuysaTamYetki(konsolKapsami, organizationId, organization.id);
  const product = String(formData.get("product") ?? "").trim();
  if (!organizationId) throw new Error("Kurum seçilmedi.");
  /*
    ÜRÜN KATALOGDAN (29.11.2026): panelden tanımlanan ürünün erişim
    anahtarı da bu işlemden geçiyor. Eskiden `isAddonProduct` ile kodda
    tanımlı üçe karşı sınanıyordu ve beşinci ürünün anahtarı "yalnızca
    ek ürünler için geçerli" diyordu.

    DENETİM BURADA ŞART: yazma service_role ile yapılıyor
    (organization_product_licenses'ta authenticated için UPDATE
    politikası yok), yani RLS bu yolda kapı değil (AGENTS.md).

    ArvoOS çekirdeği bu tabloda değil; onun lisansı
    organization_licenses'ta.
  */
  const katalog = await urunKataloguOku(supabase);
  const urunTanimi = katalog.bul(product);
  if (!urunTanimi || urunTanimi.cekirdek) throw new Error("Bu işlem yalnızca ek ürünler için geçerli.");

  const admin = createAdminClient();
  if (!admin) throw new Error("Sunucu anahtarı tanımlı değil.");

  return { admin, organizationId, product, urunAdi: urunTanimi.ad, userId };
}

const DURUMLAR = new Set(["active", "trialing", "past_due", "suspended", "inactive"]);

async function modulErisimiDegistir__impl(formData: FormData) {
  const { admin, organizationId, product, urunAdi, userId } = await kurucuVeUrun(formData);
  const durum = String(formData.get("status") ?? "").trim();
  const sebep = String(formData.get("reason") ?? "").trim();
  if (!DURUMLAR.has(durum)) throw new Error("Geçersiz erişim durumu.");

  /*
    Dondurmanın sebebi zorunlu. Sebepsiz bir dondurmayı üç ay sonra kimse
    açıklayamıyor; müşteri arayınca "neden kapalı" sorusunun yanıtı
    kayıtta olmalı.
  */
  if (durum === "suspended" && !sebep) {
    throw new Error("Askıya alma sebebi zorunlu. Müşteri sorduğunda yanıtın kayıtta olması gerekiyor.");
  }

  const once = await oncekiLisans(admin, organizationId, product);
  const simdi = new Date().toISOString();
  const { error } = await admin
    .from("organization_product_licenses")
    .update({
      status: durum,
      suspended_at: durum === "suspended" ? simdi : null,
      suspension_reason: durum === "suspended" ? sebep : null,
      updated_by: userId,
      updated_at: simdi,
    })
    .eq("organization_id", organizationId)
    .eq("product", product);
  if (error) throw new Error(`Erişim güncellenemedi: ${error.message}`);
  if (once !== undefined) {
    await konsolKaydiYaz({
      organizationId, userId, entityType: "product_license", entityId: product,
      baslik: `${urunAdi} erişimi değişti`,
      degisiklikler: alanFarki(once, { status: durum, suspension_reason: durum === "suspended" ? sebep : null }, URUN_LISANS_ALANLARI),
    });
  }

  /*
    Lisans değişikliği ürün tarafına yansımalı. Eskiden yalnızca ArvoARC'a
    yansıtılıyordu (sessizce): ArvoLab'ı ya da Randevu'yu buradan
    dondurmak konsolda "Askıda" yazıp ürünün içinde hiçbir şeyi
    değiştirmiyordu. Artık lisans formuyla aynı yol ve hata görünür.
  */
  await urunLisansiniYansit(organizationId, product);
  revalidatePath("/panel/platform/musteriler", "layout");
  // Kopya önbelleği (lib/lisans-olcumleri): değişiklik hemen görünmeli.
  updateTag(lisansOlcumEtiketi(organizationId));
  await flashSuccess(
    durum === "suspended"
      ? `${urunAdi} donduruldu`
      : durum === "inactive"
        ? `${urunAdi} kapatıldı`
        : `${urunAdi} açıldı`,
  );
}

export async function modulErisimiDegistir(formData: FormData): Promise<void> {
  await runPanelAction(() => modulErisimiDegistir__impl(formData));
}

async function modulKoprusuDegistir__impl(formData: FormData) {
  const { admin, organizationId, product, urunAdi, userId } = await kurucuVeUrun(formData);
  const entegre = String(formData.get("integrated") ?? "") === "1";
  const once = await oncekiLisans(admin, organizationId, product);

  const { error } = await admin
    .from("organization_product_licenses")
    .update({ integrated: entegre, updated_by: userId, updated_at: new Date().toISOString() })
    .eq("organization_id", organizationId)
    .eq("product", product);
  if (error) throw new Error(`Köprü modu güncellenemedi: ${error.message}`);
  if (once !== undefined) {
    await konsolKaydiYaz({
      organizationId, userId, entityType: "product_bridge", entityId: product,
      baslik: `${urunAdi} köprü modu değişti`,
      degisiklikler: alanFarki(once, { integrated: entegre }, URUN_LISANS_ALANLARI),
    });
  }

  /*
    Senkron hemen çalıştırılıyor: bağımsıza çekilen kiracı kapsam dışına
    düşer, entegreye alınan kiracının kopyası anında oluşur. Bir sonraki
    zamanlanmış turu beklemek, anahtarı çevirip hiçbir şey olmamasını
    izlemek demekti.
  */
  await syncArcTenantQuietly(organizationId);
  revalidatePath("/panel/platform/musteriler", "layout");
  // Kopya önbelleği (lib/lisans-olcumleri): değişiklik hemen görünmeli.
  updateTag(lisansOlcumEtiketi(organizationId));
  await flashSuccess(
    entegre
      ? `${urunAdi} ArvoOS ile entegre çalışacak`
      : `${urunAdi} bağımsız çalışacak; otomatik veri akışı durdu`,
  );
}

export async function modulKoprusuDegistir(formData: FormData): Promise<void> {
  await runPanelAction(() => modulKoprusuDegistir__impl(formData));
}
