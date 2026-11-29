import assert from "node:assert/strict";
import test from "node:test";
import { EK_URUN_KODLARI, KARTLA_ODENEBILEN, PRODUCTS } from "../../lib/products";

/*
  ÜRÜN LİSTESİ ÜÇ YERDE AYRI YAZILIYDI ve biri geride kaldı
  (30.10.2026): ürün kataloğu dört ürün tanımlıyor, proforma tarafı üç
  biliyordu. ArvoARC lisansı olan müşteriye ne elle proforma
  kesilebiliyordu (form seçeneği göstermiyor, sunucu reddediyor) ne de
  otomatik iş dönem sonunda onu kesiyordu — para akışında sessiz bir
  boşluk.

  29.11.2026'DA LİSTENİN KENDİSİ KALKTI. Proforma kesilebilen ürünler
  artık kataloğun tamamı (lib/urun-katalogu.ts) ve veritabanı kısıtı
  `platform_urunleri`ne yabancı anahtar (20261129195631). Yani
  karşılaştırılacak iki liste YOK: koddaki liste ile kısıttaki liste
  ayrışamıyor, çünkü ikisi de aynı tabloyu okuyor.

  Geriye kodda tanımlı ürünlerin kendi listelerinin kataloğa bağlı
  kalması kaldı (kart ve ek ürün listeleri) ve bir de kısıtın
  gerçekten yabancı anahtara DÖNÜŞTÜĞÜ — eski `check` migration'da
  duruyor ve yalnızca ondan sonra gelen bir dosya onu düşürüyor.
*/

/* organization_product_licenses çekirdeği TUTMUYOR: ArvoOS'un
   aboneliği organization_licenses'ta. O tabloyu okuyan sorgu
   çekirdeği istemez, ötekilerin HEPSİNİ ister. */
test("çekirdek dışı ürünler ArvoOS'u dışlıyor, ötekilerin hepsini kapsıyor", () => {
  assert.ok(!EK_URUN_KODLARI.includes("arvoos"));
  assert.deepEqual([...EK_URUN_KODLARI].sort(), PRODUCTS.map((u) => u.code).filter((k) => k !== "arvoos").sort());
});

test("katalog büyüyünce ek ürün listesi de büyüyor", () => {
  assert.equal(EK_URUN_KODLARI.length, PRODUCTS.length - 1);
});

/*
  KART DIŞLAMASI TEK YERDE. Aynı dışlama iki yerde yazılıydı
  (abonelik ekranındaki `product.code !== "arc"` ve kart işleminin
  listesi) ve tesadüfen tutuyordu; biri değişse müşteri "geçerli ürün
  seçilmedi" hatasına düşerdi. Sebebi hiçbir yerde yazmıyordu —
  lib/products'taki not durumu olduğu gibi kaydediyor.

  Kartla ödeme KODDA TANIMLI ürünlere özel kalıyor (29.11.2026):
  panelden tanımlanan ürün havale/EFT ve proformayla satılıyor,
  paytr_otomatik_yenileme kısıtı da o yüzden olduğu gibi bırakıldı.
*/
test("kartla ödenebilen ürünler listesi kataloğa bağlı", () => {
  for (const kod of KARTLA_ODENEBILEN) {
    assert.ok(PRODUCTS.some((u) => u.code === kod), `${kod} katalogda yok`);
  }
  /* Bugünün kararı: ArvoARC kartla ödenmiyor, havale/EFT açık. */
  assert.ok(!KARTLA_ODENEBILEN.includes("arc"));
  assert.equal(KARTLA_ODENEBILEN.length, PRODUCTS.length - 1);
});

/*
  PROFORMANIN ÜRÜN KISITI ARTIK YABANCI ANAHTAR.

  Eski `check (product = any (array[…]))` migration'larda duruyor
  (20261028155350, 20261030062700) ve bu test ONDAN SONRA gelen bir
  dosyanın onu düşürüp yabancı anahtarı eklediğini sabitliyor. Sıra
  önemli: eski dosya yeniden uygulanırsa (tests/db'nin bekleyen
  listesinde olabiliyor — AGENTS.md) kısıt geri gelir ve panelden
  tanımlanan ürünün proforması sessizce reddedilirdi.
*/
test("proforma ürün kısıtı: son söz yabancı anahtarda", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const klasor = path.resolve(import.meta.dirname, "../../supabase/migrations");
  const dosyalar = fs.readdirSync(klasor).sort();
  let sonCheck = -1;
  let sonDusurme = -1;
  let sonFk = -1;
  dosyalar.forEach((ad, sira) => {
    const metin = fs.readFileSync(path.join(klasor, ad), "utf8");
    if (/add constraint platform_proformalari_product_check/.test(metin)) sonCheck = sira;
    if (/drop constraint if exists platform_proformalari_product_check/.test(metin)) sonDusurme = sira;
    if (/platform_proformalari_urun_fkey[\s\S]*?references public\.platform_urunleri/.test(metin)) sonFk = sira;
  });
  assert.ok(sonCheck >= 0, "eski check kısıtı migration'larda bulunamadı");
  assert.ok(sonFk >= 0, "yabancı anahtar migration'ı bulunamadı");
  assert.ok(sonFk > sonCheck, "yabancı anahtar eski check kısıtından SONRA gelmeli");
  assert.ok(sonDusurme >= sonFk, "yabancı anahtarı ekleyen dosya eski check kısıtını da düşürmeli");
});
