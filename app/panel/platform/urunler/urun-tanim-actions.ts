"use server";

import { revalidatePath } from "next/cache";
import { konsolAlaniniDogrula } from "../konsol-alani";
import { runPanelAction } from "@/lib/panel-action";
import { getPanelContext } from "@/lib/panel-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { PRODUCTS } from "@/lib/products";
import { urunTaniminiOku, URUN_BAGIMLILIKLARI } from "@/lib/urun-tanimi";

/*
  PANELDEN ÜRÜN TANIMLAMA (29.11.2026).

  Beşinci bir ürünü satışa açmak bugüne kadar üç işti: lib/products.ts'i
  değiştir, ürün kodunu tabloların `check` kısıtlarına ekleyen bir
  migration yaz, dağıt. Kısıtlar 29.11.2026'da `platform_urunleri`ne
  yabancı anahtara çevrildi (20261129195631), yani kataloğa satır
  eklemek yeterli — ad, rozet, açıklama, adres ve köprü ayarı birer veri.

  FORMUN DOĞRULAMASI VERİTABANI KISITLARININ İKİZİ (lib/urun-tanimi.ts,
  saf ve testli). İkisi de gerekiyor: kısıt son söz, buradaki doğrulama
  kurucuya Türkçe sebep veriyor — "violates check constraint
  platform_urunleri_rozet_check" bir hata mesajı değil.

  KODDA TANIMLI DÖRT ÜRÜN BURADAN DÜZENLENMEZ. Adı, rozeti ve açıklaması
  kodda (lib/products.ts) ve ekranda kod kazanıyor: arka plan işleri
  kataloğu okumadan ada ulaşıyor (lib/urun-katalogu-cekirdek.ts'teki
  birleştirme notu). Panelden yazılabilen tek şey o satırların
  LİSTEDE GÖRÜNÜP GÖRÜNMEYECEĞİ (`acik`) — satışı durdurulmuş bir ürünü
  listeden çekmek bir karar. Veritabanı da aynı sınırı uyguluyor
  (private.arvo_guard_platform_urunu: kod, kodda_tanimli ve cekirdek
  panelden değişmez, kodda tanımlı satır silinmez).
*/

async function kurucuBaglami() {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "urunler");
  return supabase;
}

/* Ürün tanımının göründüğü yüzeyler: kataloğu okuyan her ekran. */
function urunYuzeyleriniTazele(kod?: string) {
  revalidatePath("/panel/platform/urunler");
  if (kod) revalidatePath(`/panel/platform/urunler/${kod}`);
  revalidatePath("/panel/platform/licenses");
  revalidatePath("/panel/platform/tahsilat");
  revalidatePath("/panel/platform/musteriler");
  revalidatePath("/panel/platform");
}

const koddaTanimliMi = (kod: string) => PRODUCTS.some((u) => u.code === kod);

async function urunuTanimla__impl(formData: FormData) {
  const supabase = await kurucuBaglami();
  const tanim = urunTaniminiOku(formData);

  /*
    Kod çakışması: birincil anahtar zaten engelliyor ama hatası
    "duplicate key value violates unique constraint" diye çıkıyor.
    Kodda tanımlı bir kodu ayrıca yazıyoruz, çünkü kurucunun yapacağı
    iş farklı: o ürün ZATEN var, yeni kayıt değil düzenleme ister.
  */
  if (koddaTanimliMi(tanim.kod)) {
    throw new Error(`"${tanim.kod}" kodda tanımlı bir ürün (${PRODUCTS.find((u) => u.code === tanim.kod)!.name}); yeniden eklenemez.`);
  }

  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase.from("platform_urunleri").insert({
    ...tanim,
    olusturan: userData.user?.id ?? null,
    guncelleyen: userData.user?.id ?? null,
  });
  if (error) {
    /*
      HANGİ BENZERSİZLİK ÇİĞNENDİ: kısıtın ADINA bakılıyor, hata
      KODUNA değil. İkisi de 23505 döndürüyor; koda bakan bir kontrol
      kod çakışmasına "rozet kullanılıyor" derdi ve kurucu yanlış
      alanı düzeltmeye çalışırdı.
    */
    if (/platform_urunleri_rozet_key/.test(error.message)) {
      /* Rozet benzersiz: iki ürünün aynı iki harfi alması, 15.10.2026'da
         düzeltilen hatanın ta kendisi (lib/products.ts, urunSimgesi). */
      throw new Error(`"${tanim.rozet}" rozeti başka bir üründe kullanılıyor; iki ürün aynı simgeyle görünemez.`);
    }
    if (/platform_urunleri_pkey/.test(error.message)) {
      throw new Error(`"${tanim.kod}" kodu kullanılıyor; ürün kodu benzersiz olmalı.`);
    }
    throw new Error("Ürün tanımlanamadı: " + error.message);
  }

  urunYuzeyleriniTazele(tanim.kod);
}

async function urunuDuzenle__impl(formData: FormData) {
  const supabase = await kurucuBaglami();
  const kod = String(formData.get("kod") ?? "").trim();
  if (!kod) throw new Error("Ürün kodu gerekiyor.");
  /*
    KOD DEĞİŞMİYOR, düzenlenen satırı seçiyor. Lisans, abonelik, ödeme
    isteği, proforma ve WhatsApp satırları bu kodu taşıyor; kodu
    değiştirmek hepsini kopuk bırakırdı (AGENTS.md: "metinde ArvoCal,
    kodda randevu"). Veritabanı da reddediyor.
  */
  if (koddaTanimliMi(kod)) {
    throw new Error("Kodda tanımlı ürünün adı, rozeti ve açıklaması kodda yazılı; buradan değiştirilemez.");
  }
  const tanim = urunTaniminiOku(formData);

  const { data: userData } = await supabase.auth.getUser();
  const { data: guncellenen, error } = await supabase.from("platform_urunleri")
    .update({ ...tanim, guncelleyen: userData.user?.id ?? null, updated_at: new Date().toISOString() })
    /* sınırsız-tamam: `kod` birincil anahtar, dönen satır en çok bir. */
    .eq("kod", kod).select("kod");
  if (error) {
    if (/platform_urunleri_rozet_key/.test(error.message)) {
      throw new Error(`"${tanim.rozet}" rozeti başka bir üründe kullanılıyor; iki ürün aynı simgeyle görünemez.`);
    }
    throw new Error("Ürün güncellenemedi: " + error.message);
  }
  if (!guncellenen?.length) throw new Error("Ürün bulunamadı; liste yenilenmiş olabilir.");

  urunYuzeyleriniTazele(kod);
}

/*
  LİSTEDE GÖRÜNSÜN / GÖRÜNMESİN. Satır silinmiyor: kapalı ürünün
  lisansı, ödemesi ve proforması yerinde kalıyor, yalnızca yeni satış
  yüzeylerinden çekiliyor. Kodda tanımlı ürün de kapatılabilir.
*/
async function urunuAcKapat__impl(formData: FormData) {
  const supabase = await kurucuBaglami();
  const kod = String(formData.get("kod") ?? "").trim();
  if (!kod) throw new Error("Ürün kodu gerekiyor.");
  const acik = String(formData.get("acik") ?? "") === "evet";

  const { data: userData } = await supabase.auth.getUser();
  /* sınırsız-tamam: `kod` birincil anahtar, dönen satır en çok bir. */
  const { data: guncellenen, error } = await supabase.from("platform_urunleri")
    .update({ acik, guncelleyen: userData.user?.id ?? null, updated_at: new Date().toISOString() })
    .eq("kod", kod).select("kod");
  if (error) throw new Error("Ürün durumu değiştirilemedi: " + error.message);
  if (!guncellenen?.length) throw new Error("Ürün bulunamadı; liste yenilenmiş olabilir.");

  urunYuzeyleriniTazele(kod);
}

/*
  SİLME ENGELİ, KASKAT YÜZEYİ KADAR GENİŞ (AGENTS.md).

  Yabancı anahtarlar silmeyi zaten durduruyor ama hatası
  "violates foreign key constraint …_urun_fkey" diye çıkıyor ve hangi
  kayıt yüzünden durduğunu söylemiyor. Engel burada ADIYLA sayılıyor:
  kurucu "önce lisansı kapat" ile "önce proformayı iptal et" arasındaki
  farkı görmeli.

  ENGELİN SORGUSU HATA YUTMUYOR (AGENTS.md): sayım düşerse "bağlı kayıt
  yok" denmiyor, fırlatılıyor. Okunamayan bir engel, olmayan bir engel
  değildir.
*/
async function urunuSil__impl(formData: FormData) {
  const supabase = await kurucuBaglami();
  const kod = String(formData.get("kod") ?? "").trim();
  if (!kod) throw new Error("Ürün kodu gerekiyor.");
  if (koddaTanimliMi(kod)) {
    throw new Error("Kodda tanımlı ürün silinemez; satışını durdurmak için listeden kapatın.");
  }

  /*
    SAYIM service_role İLE. Kurucunun kendi oturumu bu tabloların
    hepsini GÖRMÜYOR: `payment_links`'te authenticated için SELECT
    politikası hiç yok, `whatsapp_messages` yalnızca KURUMUN yetkili
    üyesine açık ve kurucu müşteri kurumun üyesi değil. O istemciyle
    sayılsa iki tablo için RLS satırları sessizce eler ve engel "bağlı
    kayıt yok" derdi — görünmeyen bir kayıt, olmayan bir kayıt değildir
    (AGENTS.md: engelin sorgusu hata yutmaz).

    Yetki zaten doğrulandı (kurucuBaglami); service_role'ü kullanan her
    yol yetkiyi kendisi doğrulamak zorunda ve bu yol doğruluyor.
  */
  const admin = createAdminClient();
  if (!admin) throw new Error("Sunucu anahtarı tanımlı değil; silme durduruldu.");
  const sayimlar = await Promise.all(URUN_BAGIMLILIKLARI.map(async (bagimlilik) => {
    const { count, error } = await admin.from(bagimlilik.tablo)
      .select("product", { count: "exact", head: true }).eq("product", kod);
    if (error) throw new Error(`${bagimlilik.ad} okunamadı, silme durduruldu: ${error.message}`);
    return { ad: bagimlilik.ad, sayi: count ?? 0 };
  }));
  const bagli = sayimlar.filter((s) => s.sayi > 0);
  if (bagli.length) {
    throw new Error(`Ürün silinemez; bağlı kayıt var: ${bagli.map((b) => `${b.ad} (${b.sayi})`).join(", ")}. Satışı durdurmak için listeden kapatın.`);
  }

  const { error } = await supabase.from("platform_urunleri").delete().eq("kod", kod);
  if (error) throw new Error("Ürün silinemedi: " + error.message);

  urunYuzeyleriniTazele(kod);
}

// Hata mesajlarını kullanıcıya ulaştıran sarmalayıcılar (lib/panel-action.ts).
export async function urunuTanimla(...args: Parameters<typeof urunuTanimla__impl>) {
  return runPanelAction(() => urunuTanimla__impl(...args), "Ürün tanımlandı");
}
export async function urunuDuzenle(...args: Parameters<typeof urunuDuzenle__impl>) {
  return runPanelAction(() => urunuDuzenle__impl(...args), "Ürün güncellendi");
}
export async function urunuAcKapat(...args: Parameters<typeof urunuAcKapat__impl>) {
  return runPanelAction(() => urunuAcKapat__impl(...args), "Ürünün liste durumu güncellendi");
}
export async function urunuSil(...args: Parameters<typeof urunuSil__impl>) {
  return runPanelAction(() => urunuSil__impl(...args), "Ürün silindi");
}
