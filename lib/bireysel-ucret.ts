import type { createAdminClient } from "@/lib/supabase/admin";
import { bireyselListeFiyatiKurus } from "@/lib/paket-ucreti";
import { yayimlananFiyatlar } from "@/lib/site/fiyat-oku";
import { paraBirimiCoz, type ParaBirimi } from "@/lib/para";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;

/*
  Bireysel abonenin aylık ücreti (28.10.2026'da köprüden ayrıldı). Abonelik
  köprüsü (ödeme bağlantısı, kartla ödeme) ile otomatik yenileme işi aynı
  rakamı görmeli: karttan çekilen tutar ekranda gösterilenle aynı olmalı.

  Listede karşılığı olan ürünün (ArvoLab → Araştırmacı) fiyatı YAYIMLANMIŞ
  listeden; öteki ürün product_plans'tan. Teklif usulüne çevrilmiş basamak
  (null) kartla satılmaz.
*/
export async function bireyselAylikUcret(
  admin: Admin,
  product: string,
): Promise<{ aylik: number | null; paraBirimi: ParaBirimi | null; denemeGunu: number }> {
  const [{ data: plan }, fiyatlar] = await Promise.all([
    admin.from("product_plans").select("individual_monthly_fee,trial_days,para_birimi").eq("product", product).maybeSingle(),
    yayimlananFiyatlar(),
  ]);
  /*
    PARA BİRİMİ DE DÖNÜYOR (28.11.2026). Eskiden yalnızca rakam
    dönüyordu ve çağıranlar onu ₺ ile yazıyordu. Kural `urunUcreti`de,
    tek yerde: ürün başına okuyan ikizi (`bireyselAylikUcretler`) de
    aynı cevabı vermeli.
  */
  return urunUcreti(product, plan ?? null, fiyatlar);
}

/*
  ÜRÜN BAŞINA (28.11.2026). Takvim ve toplu hatırlatma tek bir
  `bireyselAylikUcret(admin, "arvolab")` çağırıp o tutarı BÜTÜN
  bireysel abonelere uyguluyordu: ArvoARC abonesi ArvoLab'ın fiyatıyla
  görünüyordu. Para birimi eklenince bu açıkça yanlış oldu — ArvoARC
  planı USD, ArvoLab'ınki TRY ve ekran ikisine de ₺4.990,00 yazıyordu
  (önizlemede ölçüldü).

  Okuma tek turda: planların tamamı ve yayımlanmış liste bir kez
  okunuyor, ürün başına çağrı yapılmıyor.
*/
export async function bireyselAylikUcretler(
  admin: Admin,
): Promise<Map<string, { aylik: number | null; paraBirimi: ParaBirimi | null; denemeGunu: number }>> {
  const [{ data: planlar }, fiyatlar] = await Promise.all([
    admin.from("product_plans").select("product,individual_monthly_fee,trial_days,para_birimi"),
    yayimlananFiyatlar(),
  ]);
  const harita = new Map<string, { aylik: number | null; paraBirimi: ParaBirimi | null; denemeGunu: number }>();
  const satirlar = (planlar ?? []) as { product: string; individual_monthly_fee: number | null; trial_days: number | null; para_birimi?: string | null }[];
  for (const plan of satirlar) harita.set(plan.product, urunUcreti(plan.product, plan, fiyatlar));
  return harita;
}

/** Tek ürünün ücreti; iki okuyucu da (tek ürün / tüm ürünler) aynı kuralı kullanıyor. */
function urunUcreti(
  product: string,
  plan: { individual_monthly_fee: number | null; trial_days: number | null; para_birimi?: string | null } | null,
  fiyatlar: Awaited<ReturnType<typeof yayimlananFiyatlar>>,
): { aylik: number | null; paraBirimi: ParaBirimi | null; denemeGunu: number } {
  const listeFiyati = bireyselListeFiyatiKurus(product, fiyatlar);
  const aylik = listeFiyati !== undefined
    ? (listeFiyati && listeFiyati > 0 ? listeFiyati : null)
    : plan?.individual_monthly_fee ? Number(plan.individual_monthly_fee) : null;
  const paraBirimi: ParaBirimi | null = listeFiyati !== undefined ? "TRY" : paraBirimiCoz(plan?.para_birimi);
  return { aylik, paraBirimi, denemeGunu: plan?.trial_days ?? 0 };
}
