import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { katalogKur, type Katalog, type UrunKatalogSatiri } from "@/lib/urun-katalogu-cekirdek";

/*
  ÜRÜN KATALOĞUNU OKUR (29.11.2026).

  Birleştirme kuralı ve gerekçesi saf çekirdekte
  (lib/urun-katalogu-cekirdek.ts); burada yalnızca okuma var.

  OKUMA DÜŞERSE AKIŞ DÜŞMEZ: katalog kodda tanımlı dört ürünle
  kurulur ve `okunabildi` yanlış olur. İki gerçek sebep var —
  migration canlıya uygulanmadan önce tablo HİÇ YOK (bu depoda
  migration'lar elle uygulanıyor, AGENTS.md) ve geçici bir sorgu
  hatası. İkisinde de ekranı ürünsüz bırakmak, panelin bütün ürün
  yollarını (lisans, proforma, ödeme isteği) kapatmak olurdu.
  Hata yutulmuyor, günlüğe yazılıyor.

  İSTEK BAŞINA BİR KEZ (`cache`): bir sayfa kataloğu birkaç yerden
  soruyor (liste, lisans kartları, proforma formu) ve her biri ayrı
  sorgu açarsa aynı dört satır dört kez okunurdu.
*/

const ALANLAR = "kod,ad,rozet,aciklama,adres,kopru_adresi,kopru_sir_degiskeni,kodda_tanimli,cekirdek,acik,sira";

/**
 * Kataloğu VERİLEN istemciyle okur (çağıranın yetkisiyle; RLS okumayı
 * her oturuma açıyor). Zaten bir istemcisi olan sayfalar bunu çağırır.
 */
export async function urunKataloguOku(supabase: SupabaseClient): Promise<Katalog> {
  /* sınırsız-tamam: ürün kataloğu elle yönetilen onlarca satır; sayfalanamaz
     çünkü ekranların tamamı bütün listeyi istiyor. */
  const { data, error } = await supabase.from("platform_urunleri").select(ALANLAR).order("sira").order("kod");
  if (error) {
    /* hata-tamam: katalog okunamazsa kodda tanımlı dört ürünle devam
       ediyoruz (dosya başındaki not); `okunabildi` ile ekrana da
       bildiriliyor. */
    console.error("Ürün kataloğu okunamadı: " + error.message);
    return katalogKur(null);
  }
  return katalogKur((data ?? []) as unknown as UrunKatalogSatiri[]);
}

/** Kendi istemcisini kuran, istek başına önbellekli hâli. */
export const urunKatalogu = cache(async (): Promise<Katalog> => {
  const supabase = await createClient();
  return urunKataloguOku(supabase);
});
