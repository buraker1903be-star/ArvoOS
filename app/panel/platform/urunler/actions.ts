"use server";

import { konsolAlaniniDogrula } from "../konsol-alani";
import { revalidatePath } from "next/cache";
import { runPanelAction } from "@/lib/panel-action";
import { getPanelContext } from "@/lib/panel-context";
import { parseTurkishAmount } from "@/lib/turkish-amount";
import { ADD_ONS, PLANS } from "@/lib/site/pricing";
import { PRODUCTS } from "@/lib/products";
import { ROUTES } from "@/lib/site/routes";
import { cokParaliBirlestir, type CokParaliSatir } from "@/lib/site/fiyat-kaynagi";
import { SATIS_PARA_BIRIMLERI, paraBirimiCoz, type ParaBirimi } from "@/lib/para";
import { bekleyenDegisiklikler, fiyatDenetimi, fiyatKaydi, yayimSonrasi } from "@/lib/fiyat-dogrulama";

/*
  Fiyat taslağı ve yayımlama.

  İki adım bilerek ayrı: tek adım olsaydı yanlış yazılan bir rakam
  yazıldığı anda sitede görünürdü. Bugün fiyat değişikliği bir
  commit'ten ve gözden geçirmeden geçiyor; o emniyeti büsbütün
  bırakmıyoruz, kurucunun kendi onayına çeviriyoruz.

  TOPLU YAYIM (14.10.2026). Eskiden her basamak ayrı yayımlanıyordu:
  üç basamaklı bir zam üç ayrı yayımdı ve arada site yarı güncel bir
  liste gösteriyordu. Artık bekleyen bütün taslaklar önizlemeden sonra
  tek seferde yayımlanıyor (platform_fiyatlari_yayimla — tek UPDATE).
  Denetim (lib/fiyat-dogrulama) burada da çalışıyor: önizlemeyi atlayan
  bir istek de merdiveni bozan bir listeyi yayımlayamasın. Her değişiklik
  platform_fiyat_gecmisi'ne tetikleyiciyle yazılıyor.
*/

const BILINEN = new Set<string>([...PLANS.map((p) => p.code), ...ADD_ONS.map((a) => a.code)]);
const TUR = new Map<string, "plan" | "ek">([
  ...PLANS.map((p) => [p.code, "plan"] as const),
  ...ADD_ONS.map((a) => [a.code, "ek"] as const),
]);

/*
  PARA BİRİMİ FORMDAN GELİYOR ve tanınmayan değer REDDEDİLİYOR.
  Varsayılana düşmek (TRY) bir USD taslağını sessizce TL satırına
  yazmak olurdu; o yüzden hata.
*/
function paraBirimiOku(formData: FormData): ParaBirimi {
  const ham = String(formData.get("para_birimi") ?? "TRY").trim();
  const birim = paraBirimiCoz(ham);
  if (!birim) throw new Error(`Tanınmayan para birimi: ${ham}. Geçerli olanlar: ${SATIS_PARA_BIRIMLERI.join(", ")}.`);
  return birim;
}

function kodOku(formData: FormData) {
  const kod = String(formData.get("kod") ?? "").trim();
  /* Kod kodda tanımlı olmalı: basamağın adı, birimi ve hangi üründe
     olduğu lib/site/pricing'te duruyor. Orada yoksa yayımlanacak bir
     şey de yok. */
  if (!BILINEN.has(kod)) throw new Error("Tanınmayan basamak kodu.");
  return kod;
}

async function taslagiKaydet__impl(formData: FormData) {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "urunler");
  const kod = kodOku(formData);
  const paraBirimi = paraBirimiOku(formData);

  const ham = String(formData.get("tutar") ?? "").trim();
  /*
    Boş = "teklif usulü yap". Sıfır ile boş aynı şey değil: sıfır
    "ücretsiz", boş "fiyatı yayımlanmıyor" demek.

    parseTurkishAmount LİRA döndürüyor ("1.500" → 1500); para kuruş
    cinsinden tamsayı (AGENTS.md), çevirme burada.
  */
  let kurus: number | null = null;
  if (ham) {
    const lira = parseTurkishAmount(ham);
    if (!Number.isFinite(lira) || lira < 0) throw new Error("Tutar geçerli bir rakam olmalı.");
    kurus = Math.round(lira * 100);
    if (!Number.isSafeInteger(kurus)) throw new Error("Tutar çok büyük.");
  }

  /* Yayındaki tutarın aynısı yazıldıysa bekleyen bir değişiklik yok:
     önizlemede "1.990 → 1.990" satırı çıkmasın. */
  const { data: mevcut } = await supabase.from("platform_fiyat_listesi")
    .select("aylik_kurus,yayimlandi_at").eq("kod", kod).eq("para_birimi", paraBirimi).maybeSingle();
  const degismedi = Boolean(mevcut?.yayimlandi_at) && (mevcut?.aylik_kurus === null ? null : Number(mevcut?.aylik_kurus)) === kurus;

  const { data: userData } = await supabase.auth.getUser();
  /*
    ÖNCE GÜNCELLE, YOKSA EKLE — `upsert` DEĞİL (28.11.2026).

    `upsert` bir ÇATIŞMA HEDEFİ ister ve hedef, o anki birincil
    anahtarla birebir eşleşmek zorunda: `on conflict (kod)` bileşik
    anahtarlı şemada, `on conflict (kod, para_birimi)` ise anahtarın
    henüz genişlemediği şemada "no unique or exclusion constraint" ile
    düşüyor. Yani upsert, uygulamayı TEK bir şema sürümüne çiviliyordu
    ve dağıtımla migration arasındaki her aralıkta fiyat taslağı
    kaydedilemiyordu (ölçüldü: tests/db/fiyat-surum-araligi.test.mjs).

    Güncelle-yoksa-ekle iki şemada da çalışıyor. Yarış koşulu burada
    zararsız: aynı (kod, birim) satırını yalnızca kurucu yazıyor ve
    ikinci ekleme benzersizlik hatası verir, sessizce ikinci satır
    açılmaz.
  */
  const satir = {
    tur: TUR.get(kod) ?? "plan",
    taslak_kurus: kurus,
    taslak_bekliyor: !degismedi,
    updated_by: userData.user?.id ?? null,
    updated_at: new Date().toISOString(),
  };
  const { data: guncellenen, error: guncelleHatasi } = await supabase
    /* sınırsız-tamam: liste okuması değil YAZMA; select("kod") yalnızca
       "satır var mıydı" sorusunu cevaplıyor, (kod, birim) anahtarıyla
       en çok bir satır. */
    .from("platform_fiyat_listesi")
    .update(satir)
    .eq("kod", kod)
    .eq("para_birimi", paraBirimi)
    .select("kod");
  if (guncelleHatasi) throw new Error("Taslak kaydedilemedi: " + guncelleHatasi.message);
  if (!guncellenen?.length) {
    const { error: eklemeHatasi } = await supabase
      .from("platform_fiyat_listesi")
      .insert({ kod, para_birimi: paraBirimi, ...satir });
    /*
      DAĞITIM ARALIĞINDA İKİNCİ BİRİM AÇILAMIYOR (28.11.2026).
      20261128122145 uygulanmadan önce birincil anahtar hâlâ tek
      sütunlu: aynı kodun ikinci satırı benzersizliği çiğniyor ve
      Postgres "duplicate key value" diyor. Kurucuya ham veritabanı
      hatası göstermek yerine nedenini yazıyoruz — bu bir veri hatası
      değil, geçişin henüz tamamlanmamış olması.
    */
    if (eklemeHatasi) {
      const anahtarCakismasi = eklemeHatasi.code === "23505" || /duplicate key/i.test(eklemeHatasi.message);
      throw new Error(
        anahtarCakismasi
          ? `${paraBirimi} fiyatı henüz açılamıyor: fiyat listesinin para birimi geçişi tamamlanmadı ` +
            "(bekleyen veritabanı güncellemesi). TRY fiyatları etkilenmiyor."
          : "Taslak kaydedilemedi: " + eklemeHatasi.message,
      );
    }
  }

  revalidatePath("/panel/platform/urunler");
  revalidatePath("/panel/platform/fiyatlar");
}

/* Fiyatı okuyan yüzeyler: yayımlanan fiyat oralarda hemen görünmeli.
   llms-full.txt'nin CDN önbelleği on dakika (rotada yazılı). */
function fiyatYuzeyleriniTazele() {
  revalidatePath("/panel/platform/urunler");
  revalidatePath("/panel/platform/fiyatlar");
  revalidatePath("/panel/platform/kurulumlar");
  revalidatePath("/panel/platform/subscribers");
  for (const yol of Object.values(ROUTES.pricing)) revalidatePath(yol);
  // Ana sayfa ve ürün sayfaları da başlangıç fiyatını gösteriyor (28.10.2026).
  // Listede olmayan sayfa, yeni fiyat yayımlandıktan sonra eski rakamı
  // bir sonraki dağıtıma kadar göstermeye devam ederdi.
  for (const id of ["home", "arvoos", "arvolab", "randevu"] as const) {
    for (const yol of Object.values(ROUTES[id])) revalidatePath(yol);
  }
}

/*
  KODDAKİ DEĞERLERİ TASLAĞA ALIR (14.10.2026).

  Liste ilk kurulduğunda hiçbir tutar yayımlı değil ve site koddaki
  yedek değerlerle çalışıyor. Rakamlar doğru ama liste konsolun
  sahipliğinde DEĞİL: bir fiyatı değiştirmek hâlâ dağıtım gerektiriyor,
  oysa bu ekranın bütün amacı bunu kaldırmak. Sahiplenmek için her
  basamağın bir kez yayımlanması gerekiyor, yayımlamak içinse taslak.

  On altı tutarı ekrana elle girmek, üretim fiyatlarında yazım hatası
  riskini boşuna almak demekti. Bu işlem TUTAR UYDURMUYOR: her kodun
  bugün GEÇERLİ olan değerini (lib/site/pricing) taslağa koyuyor, yani
  yayımlandığında sitedeki hiçbir rakam değişmiyor.

  YAYIMLAMIYOR. Taslak kalıyor; kurucu önizlemede önce→sonra listesini
  görüp kendisi yayımlıyor. Denetim (lib/fiyat-dogrulama) o adımda yine
  çalışıyor.

  DOKUNMADIKLARI: yayımlanmış bir basamak (üstüne yazmak, yayımdaki
  tutarı sessizce değiştirmek olurdu) ve bekleyen bir taslağı olan
  basamak (kurucunun hazırladığı zammı ezerdi).
*/
async function koddakiDegerleriTaslagaAl__impl() {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "urunler");

  /* sınırsız-tamam: fiyat kataloğu: ürün × paket, elle yönetilen onlarca satır */
  const { data, error } = await supabase.from("platform_fiyat_listesi").select("kod,para_birimi,yayimlandi_at,taslak_bekliyor");
  if (error) throw new Error("Fiyat listesi okunamadı: " + error.message);
  /* Anahtar kod+birim: aynı planın TRY satırı yayımlıyken USD satırı
     hiç açılmamış olabilir. */
  const mevcut = new Map(((data ?? []) as { kod: string; para_birimi: string | null; yayimlandi_at: string | null; taslak_bekliyor: boolean | null }[])
    .map((satir) => [`${satir.kod}|${paraBirimiCoz(satir.para_birimi) ?? "TRY"}`, satir]));

  const { data: userData } = await supabase.auth.getUser();
  const simdi = new Date().toISOString();
  /*
    KODDAKİ DEĞERLER HER İKİ BİRİMDE: TRY tutarları pricing.ts'te, USD
    tutarları doviz.ts'te (28.11.2026'dan beri ikisi de yayımlanabilir
    değer). Birimi olmayan basamak null ile açılıyor — "Teklif".
  */
  const kodVarsayilanlari = cokParaliBirlestir([]);
  const alinacaklar = SATIS_PARA_BIRIMLERI.flatMap((birim) =>
    [...PLANS.map((p) => p.code), ...ADD_ONS.map((a) => a.code)].map((kod) => ({
      kod,
      paraBirimi: birim,
      kurus: kodVarsayilanlari.get(`${kod}|${birim}`) ?? null,
    })),
  ).filter(({ kod, paraBirimi }) => {
    const satir = mevcut.get(`${kod}|${paraBirimi}`);
    return !satir?.yayimlandi_at && !satir?.taslak_bekliyor;
  });

  if (!alinacaklar.length) throw new Error("Taslağa alınacak basamak yok: hepsi ya yayımlı ya da taslağı bekliyor.");

  /* Aynı sebeple upsert yok: var olan satır güncelleniyor, olmayan
     ekleniyor. Liste onlarca satır; iki sorgu yetiyor. */
  const varOlanlar = new Set([...mevcut.keys()]);
  const guncellenecek = alinacaklar.filter(({ kod, paraBirimi }) => varOlanlar.has(`${kod}|${paraBirimi}`));
  const eklenecek = alinacaklar.filter(({ kod, paraBirimi }) => !varOlanlar.has(`${kod}|${paraBirimi}`));
  for (const { kod, paraBirimi, kurus } of guncellenecek) {
    const { error } = await supabase.from("platform_fiyat_listesi")
      .update({ tur: TUR.get(kod) ?? "plan", taslak_kurus: kurus, taslak_bekliyor: true, updated_by: userData.user?.id ?? null, updated_at: simdi })
      .eq("kod", kod).eq("para_birimi", paraBirimi);
    if (error) throw new Error("Taslaklar kaydedilemedi: " + error.message);
  }
  if (eklenecek.length) {
    const { error: yazmaHatasi } = await supabase.from("platform_fiyat_listesi").insert(
      eklenecek.map(({ kod, paraBirimi, kurus }) => ({
        kod,
        para_birimi: paraBirimi,
        tur: TUR.get(kod) ?? "plan",
        /* null = "Teklif": bu basamağın liste fiyatı yok ve olmayacak. */
        taslak_kurus: kurus,
        taslak_bekliyor: true,
        updated_by: userData.user?.id ?? null,
        updated_at: simdi,
      })),
    );
    if (yazmaHatasi) throw new Error("Taslaklar kaydedilemedi: " + yazmaHatasi.message);
  }

  revalidatePath("/panel/platform/fiyatlar");
  revalidatePath("/panel/platform/urunler");
}

async function fiyatlariYayimla__impl(formData: FormData) {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "urunler");

  /* sınırsız-tamam: fiyat kataloğu: ürün × paket, elle yönetilen onlarca satır */
  const { data, error: okumaHatasi } = await supabase.from("platform_fiyat_listesi").select("*");
  if (okumaHatasi) throw new Error("Fiyat listesi okunamadı: " + okumaHatasi.message);
  const kayitlar = (data ?? []).map(fiyatKaydi);
  const gecerli = cokParaliBirlestir(
    kayitlar.filter((k) => k.yayimlandi_at).map((k): CokParaliSatir => ({ kod: k.kod, paraBirimi: k.para_birimi, aylikKurus: k.aylik_kurus })),
  );
  const degisiklikler = bekleyenDegisiklikler(kayitlar, gecerli);
  if (!degisiklikler.length) throw new Error("Yayımlanacak taslak yok.");

  /*
    ÖNİZLEMEDEN SONRA KAPSAM DEĞİŞTİYSE YAYIMLAMA (27.11.2026 ara
    kontrolü). Yayım bekleyen BÜTÜN taslakları alıyor; onayla
    gönderim arasında yeni bir taslak eklenirse kurucu GÖRMEDİĞİ bir
    değişikliği yayımlamış oluyordu.

    İMZAYI VERİTABANI ÜRETİYOR (28.11.2026). Eskiden burada
    `kapsamImzasi(degisiklikler)` ile yeniden hesaplanıyordu, yani
    biçim iki yerde yaşıyordu: uygulamada ve yayım işlevinde. Çok para
    birimine geçişte biçim değişiyor ("kod:tutar" → "kod:birim:tutar")
    ve uygulamanın yeni sürümü dağıtıldığı hâlde 20261128122145 henüz
    uygulanmadıysa iki taraf AYRIŞIYOR: işlev eski biçimi üretiyor,
    uygulama yenisini gönderiyor, imza hiç tutmuyor ve yayım o aralıkta
    hiç çalışmıyordu (ölçüm: tests/db/fiyat-surum-araligi.test.mjs).
    Artık imza tek kaynaktan — işlevin kendisinden — okunuyor:
    önizlemeye giden değer de, buraya gelen değer de, RPC'ye gönderilen
    değer de aynı metin. Hangi migration aşamasında olursa olsun biçim
    sorusu ortadan kalkıyor.

    İmza YOKSA da geçilmiyor: eski bir sekmeden ya da doğrudan
    çağrılan bir istek, onayı hiç almamış demektir.
  */
  const { data: imza, error: imzaHatasi } = await supabase.rpc("platform_fiyat_kapsam_imzasi");
  if (imzaHatasi) throw new Error("Yayım kapsamı doğrulanamadı: " + imzaHatasi.message);
  const beklenenKapsam = typeof imza === "string" ? imza : "";
  const gelenKapsam = String(formData.get("kapsam") ?? "");
  if (!beklenenKapsam || gelenKapsam !== beklenenKapsam) {
    throw new Error(
      "Taslak listesi önizlemeden sonra değişti; yayımlanmadı. " +
      "Ekranı yenileyip etkilenen ürünleri yeniden gözden geçirin.",
    );
  }

  const { hatalar, uyarilar } = fiyatDenetimi(yayimSonrasi(gecerli, degisiklikler), degisiklikler);
  if (hatalar.length) throw new Error("Yayımlanmadı: " + hatalar.join(" "));
  // Uyarılar önizlemede gösteriliyor; kurucu kutuyu işaretlemeden geçmiyor.
  if (uyarilar.length && formData.get("onay") !== "evet") {
    throw new Error("Önizlemedeki uyarıları okuyup onay kutusunu işaretleyin.");
  }

  /*
    İMZA VERİTABANINA DA GİDİYOR. Buradaki karşılaştırma kullanıcıya
    anlaşılır bir mesaj veriyor ama tek başına YETMİYOR: okuma ile
    RPC arasında da bir aralık var ve o aralıkta eklenen bir taslak
    yine görülmeden yayımlanırdı. İşlev satırları kilitleyip imzayı
    kendi içinde yeniden hesaplıyor (20261127182525), yani kontrol
    ile yazma aynı işlemde.
  */
  const { error } = await supabase.rpc("platform_fiyatlari_yayimla", { p_kapsam: beklenenKapsam });
  if (error) throw new Error("Yayımlanamadı: " + error.message);
  fiyatYuzeyleriniTazele();
}

/* Bekleyen taslağı yayımlamadan bırakır: taslak yayındaki tutara döner. */
async function taslagiGeriAl__impl(formData: FormData) {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "urunler");
  const kod = kodOku(formData);
  /*
    BİRİM DE ANAHTARIN PARÇASI (28.11.2026). Eskiden yalnızca `kod` ile
    süzülüyordu; aynı planın TRY ve USD satırı birlikte varken bu sorgu
    İKİ satır döndürüyor (maybeSingle hata veriyor) ve güncelleme
    İKİSİNİ birden geri alıyordu — kurucunun dokunmadığı birimin
    taslağı da sessizce kapanırdı.
  */
  const paraBirimi = paraBirimiOku(formData);

  const { data: satir } = await supabase.from("platform_fiyat_listesi")
    .select("aylik_kurus").eq("kod", kod).eq("para_birimi", paraBirimi).maybeSingle();
  if (!satir) throw new Error("Bu basamağın taslağı yok.");
  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase.from("platform_fiyat_listesi")
    .update({ taslak_kurus: satir.aylik_kurus, taslak_bekliyor: false, updated_by: userData.user?.id ?? null, updated_at: new Date().toISOString() })
    .eq("kod", kod).eq("para_birimi", paraBirimi);
  if (error) throw new Error("Taslak geri alınamadı: " + error.message);
  revalidatePath("/panel/platform/urunler");
  revalidatePath("/panel/platform/fiyatlar");
}

async function yayindanKaldir__impl(formData: FormData) {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "urunler");
  const kod = kodOku(formData);
  /* Yalnızca istenen birim yayından kalkıyor: TRY'yi kaldırmak USD
     fiyatını da düşürmemeli. */
  const paraBirimi = paraBirimiOku(formData);

  const { data: userData } = await supabase.auth.getUser();
  /*
    Satır SİLİNMİYOR, yayından kaldırılıyor: basamak koddaki değerine
    dönüyor. Silmek, bir sonraki okumada "bu kodu hiç fiyatlamadık"
    demek olurdu ve taslak da birlikte giderdi.
  */
  const { error } = await supabase.from("platform_fiyat_listesi")
    /* Bekleyen taslak da kapanıyor: yoksa bir sonraki toplu yayım, koda
       dönen basamağın eski taslağını istemeden yeniden yayımlardı. */
    .update({ aylik_kurus: null, taslak_kurus: null, taslak_bekliyor: false, yayimlandi_at: null, updated_by: userData.user?.id ?? null, updated_at: new Date().toISOString() })
    .eq("kod", kod).eq("para_birimi", paraBirimi);
  if (error) throw new Error("Yayından kaldırılamadı: " + error.message);
  fiyatYuzeyleriniTazele();
}

// Hata mesajlarını kullanıcıya ulaştıran sarmalayıcılar (lib/panel-action.ts).
export async function taslagiKaydet(...args: Parameters<typeof taslagiKaydet__impl>) {
  return runPanelAction(() => taslagiKaydet__impl(...args), "Taslak kaydedildi");
}
export async function koddakiDegerleriTaslagaAl() {
  return runPanelAction(() => koddakiDegerleriTaslagaAl__impl(), "Koddaki değerler taslağa alındı; önizlemeden yayımlayın");
}
export async function fiyatlariYayimla(...args: Parameters<typeof fiyatlariYayimla__impl>) {
  return runPanelAction(() => fiyatlariYayimla__impl(...args), "Fiyatlar yayımlandı");
}
export async function taslagiGeriAl(...args: Parameters<typeof taslagiGeriAl__impl>) {
  return runPanelAction(() => taslagiGeriAl__impl(...args), "Taslak geri alındı");
}
export async function yayindanKaldir(...args: Parameters<typeof yayindanKaldir__impl>) {
  return runPanelAction(() => yayindanKaldir__impl(...args), "Fiyat yayından kaldırıldı; koddaki değer geçerli");
}

/*
  ÜRÜN BAŞINA USD SATIŞ ANAHTARI (28.11.2026).

  ArvoLab koşullar sağlanınca kendiliğinden USD'ye geçiyor
  (USD_VARSAYILAN_ADAYLARI, kodda); öteki ürünlerde yetkili yönetici
  açıkça açıyor. Anahtar veritabanında, çünkü dağıtım beklemeden
  değişebilmeli ve kimin ne zaman açtığı iz bırakmalı.

  Anahtarın açık olması TEK BAŞINA satış açmıyor: yayımlanmış USD
  fiyatı ve doğrulanmış USD kanalı da gerekiyor (lib/satis-para-birimi).
  Ekran bunu sebebiyle yazıyor, yoksa "açtım ama satılmıyor" diye
  anlaşılmaz bir hâl çıkardı.
*/
async function usdSatisiniAyarla__impl(formData: FormData) {
  const { supabase, isPlatformOwner, konsolKapsami } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Bu işlem için kurucu yetkisi gerekiyor.");
  konsolAlaniniDogrula(konsolKapsami, "urunler");

  const urun = String(formData.get("urun") ?? "").trim();
  if (!PRODUCTS.some((p) => p.code === urun)) throw new Error("Geçerli bir ürün seçin.");
  const acik = String(formData.get("acik") ?? "") === "evet";

  const { data: userData } = await supabase.auth.getUser();
  /* Önce güncelle, yoksa ekle: tek satırlık tabloda da upsert'ten
     kaçınıyoruz (çatışma hedefi şemaya bağımlılık yaratıyor). */
  const satir = { usd_satis_acik: acik, guncelleyen: userData.user?.id ?? null, guncellendi: new Date().toISOString() };
  /* sınırsız-tamam: liste okuması değil YAZMA; `product` birincil
     anahtar, dönen satır sayısı en çok bir. */
  const { data: guncellenen, error: guncelleHatasi } = await supabase
    .from("platform_urun_para_ayarlari").update(satir).eq("product", urun).select("product");
  if (guncelleHatasi) throw new Error("USD satış anahtarı değiştirilemedi: " + guncelleHatasi.message);
  if (!guncellenen?.length) {
    const { error: eklemeHatasi } = await supabase
      .from("platform_urun_para_ayarlari").insert({ product: urun, ...satir });
    if (eklemeHatasi) throw new Error("USD satış anahtarı değiştirilemedi: " + eklemeHatasi.message);
  }

  revalidatePath("/panel/platform/urunler");
  revalidatePath(`/panel/platform/urunler/${urun}`);
}

export async function usdSatisiniAyarla(...args: Parameters<typeof usdSatisiniAyarla__impl>) {
  return runPanelAction(() => usdSatisiniAyarla__impl(...args), "USD satış anahtarı güncellendi");
}
