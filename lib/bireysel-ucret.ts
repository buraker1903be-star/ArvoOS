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
  const listeFiyati = bireyselListeFiyatiKurus(product, fiyatlar);
  const aylik = listeFiyati !== undefined
    ? (listeFiyati && listeFiyati > 0 ? listeFiyati : null)
    : plan?.individual_monthly_fee ? Number(plan.individual_monthly_fee) : null;
  /*
    PARA BİRİMİ DE DÖNÜYOR (28.11.2026). Eskiden yalnızca rakam
    dönüyordu ve çağıranlar onu ₺ ile yazıyordu.

    İki kaynak, iki cevap:
     - YAYIMLANMIŞ LİSTE: `yayimlananFiyatlar` yalnızca TRY satırlarını
       okuyor (lib/site/fiyat-oku), yani o yoldan gelen rakam tanım
       gereği TRY. Bireysel aboneliğin USD'ye geçmesi için önce o
       okuyucunun birim seçmesi gerekiyor — bugün öyle bir yol yok.
     - PRODUCT_PLANS: sütunun kendi birimi (20261128170819).

    Varsayım yok: hangi kaynaktan geldiyse onun birimi dönüyor.
  */
  const paraBirimi: ParaBirimi | null = listeFiyati !== undefined
    ? "TRY"
    : paraBirimiCoz(plan?.para_birimi);
  return { aylik, paraBirimi, denemeGunu: plan?.trial_days ?? 0 };
}
