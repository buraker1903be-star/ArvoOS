"use server";

import { runPanelAction } from "@/lib/panel-action";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getPanelContextErisimdenBagimsiz as getPanelContext } from "@/lib/panel-context";
import { parseTurkishAmount } from "@/lib/turkish-amount";
import { paraBirimiCoz, paraYaz, tutar as paraTutari } from "@/lib/para";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { PRODUCTS, productName } from "@/lib/products";
import { kurucuyaUyar } from "@/lib/kurucu-uyarisi";
import { beklentiHesapla, hesapIstegeUyuyorMu } from "@/lib/odeme-istegi";
import { KART_DOGRULANDI, USD_VARSAYILAN_ADAYLARI, urunParaDurumu } from "@/lib/satis-para-birimi";
import { SATIS_PARA_BIRIMLERI, type ParaBirimi } from "@/lib/para";
import { cokParaliBirlestir, birimliPlanTutari, urunFiyatliBirimleri, type CokParaliSatir } from "@/lib/site/fiyat-kaynagi";
import { planlar, type PricedProduct } from "@/lib/site/pricing";
import { YAYIN_KODU } from "@/lib/paket-ucreti";

/*
  BASAMAK → plan_code ENUM'U.

  `organization_payment_requests.plan_code` kaba bir enum
  (starter/professional/enterprise) ve lisans işlevleri onu yazıyor;
  basamak kodu ("arvolab-arastirmaci") oraya sığmıyor. ArvoOS'ta
  eşleme YAYIN_KODU'nun tersi. ÖTEKİ ÜRÜNLERDE eşleme YOK: canlıda
  (28.11.2026, salt okunur sayım) arc/arvolab/randevu lisanslarının
  hepsi 'enterprise' — yani enum o ürünlerde bir ayrım taşımıyor.
  Uydurma bir eşleme yazmak yerine aynı değeri koruyoruz; hangi
  basamaktan satın alındığı `fiyat_basamagi` sütununda duruyor.
*/
function planKoduEnum(urun: string, basamak: string): "starter" | "professional" | "enterprise" {
  if (urun !== "arvoos") return "enterprise";
  const giris = Object.entries(YAYIN_KODU).find(([, kod]) => kod === basamak)?.[0];
  return (giris === "starter" || giris === "professional" ? giris : "enterprise");
}

/** Ürünün para birimi durumu: yayımlanmış fiyatlar + aktif hesaplar + anahtar. */
async function urunDurumu(supabase: Awaited<ReturnType<typeof getPanelContext>>["supabase"], urun: string) {
  const [fiyatSonucu, hesapSonucu, ayarSonucu] = await Promise.all([
    /* sınırsız-tamam: fiyat kataloğu: ürün × paket, elle yönetilen onlarca satır */
    supabase.from("platform_fiyat_listesi").select("kod,para_birimi,aylik_kurus").not("yayimlandi_at", "is", null),
    supabase.from("platform_bank_accounts").select("currency").eq("is_active", true),
    supabase.from("platform_urun_para_ayarlari").select("usd_satis_acik").eq("product", urun).maybeSingle(),
  ]);
  /* Okunamayan bir girdi "yok" demek değil: fiyat ya da hesap listesi
     düşerse istek AÇILMIYOR, çünkü beklenen tutar uydurulamaz. */
  if (fiyatSonucu.error) throw new Error("Yayımlanmış fiyatlar okunamadı: " + fiyatSonucu.error.message);
  if (hesapSonucu.error) throw new Error("Banka hesapları okunamadı: " + hesapSonucu.error.message);
  if (ayarSonucu.error) throw new Error("Ürünün para birimi ayarı okunamadı: " + ayarSonucu.error.message);

  const tablo = cokParaliBirlestir(
    ((fiyatSonucu.data ?? []) as { kod: string; para_birimi: string | null; aylik_kurus: number | null }[])
      .map((r): CokParaliSatir => ({
        kod: r.kod,
        paraBirimi: (r.para_birimi === "USD" ? "USD" : "TRY") as ParaBirimi,
        aylikKurus: r.aylik_kurus === null ? null : Number(r.aylik_kurus),
      })),
  );
  const hesapBirimleri = new Set(((hesapSonucu.data ?? []) as { currency: string | null }[]).map((h) => h.currency));
  const basamaklar = planlar(urun as PricedProduct);
  const durum = urunParaDurumu({
    urun,
    fiyatliBirimler: urunFiyatliBirimleri(basamaklar.map((p) => p.code), tablo),
    kanal: Object.fromEntries(SATIS_PARA_BIRIMLERI.map((pb) => [pb, {
      havaleHesabiVar: hesapBirimleri.has(pb),
      kartDogrulandi: KART_DOGRULANDI[pb],
    }])) as Record<ParaBirimi, { havaleHesabiVar: boolean; kartDogrulandi: boolean }>,
    usdAcik: Boolean((ayarSonucu.data as { usd_satis_acik: boolean } | null)?.usd_satis_acik),
    usdVarsayilanAday: USD_VARSAYILAN_ADAYLARI.includes(urun),
  });
  return { durum, tablo, basamaklar };
}

/*
  ÖDEME İSTEĞİNİ SUNUCU AÇAR (28.11.2026).

  Eskiden ilk adım dekonttu: müşteri tutarı kendisi yazıyor, bildirim o
  tutarla kütüğe giriyordu ve "beklenen" diye bir kayıt hiç yoktu —
  kurucunun ekranındaki karşılaştırma O ANKİ fiyattan yeniden
  hesaplanıyordu. Arada bir zam yayımlanırsa karşılaştırılan rakam
  müşterinin gördüğü rakam değildi.

  Artık sıra tersine döndü: müşteri ÜRÜN ve BASAMAK seçiyor, sunucu
  yayımlanmış fiyattan tutarı ve para birimini hesaplayıp isteğe
  yazıyor (`beklenen_tutar`, `beklenen_para_birimi`, `fiyat_basamagi`,
  `beklenen_adet`) ve beklenti veritabanında KİLİTLİ
  (arvo_guard_odeme_beklentisi). Dekont bu isteğe bağlanıyor.
*/
async function odemeIstegiAc__impl(formData: FormData) {
  const { supabase, organization, membership, hiddenModuleKeys, yetkiler } = await getPanelContext();
  if (!membership || !yetkiler.has("finance.lisans.yonet")) {
    throw new Error("Ödeme isteği yalnızca kurum sahibi veya yöneticisi tarafından açılabilir.");
  }
  assertModuleKeyAccess(membership.role, "finance", hiddenModuleKeys);

  const product = String(formData.get("product") ?? "").trim();
  const basamak = String(formData.get("basamak") ?? "").trim();
  const secilenHam = String(formData.get("para_birimi") ?? "").trim();
  const adet = Number(String(formData.get("adet") ?? "1").trim() || "1");
  if (!PRODUCTS.some((p) => p.code === product)) throw new Error("Geçerli bir ürün seçin.");

  const { durum, tablo, basamaklar } = await urunDurumu(supabase, product);
  const plan = basamaklar.find((p) => p.code === basamak);
  if (!plan) throw new Error("Geçerli bir fiyat basamağı seçin.");

  const secilenBirim = secilenHam ? paraBirimiCoz(secilenHam) : null;
  if (secilenHam && !secilenBirim) throw new Error("Tanınmayan para birimi.");

  const beklenti = beklentiHesapla({
    planKodu: plan.code,
    secilenBirim: secilenBirim ?? undefined,
    durum,
    birimliTutar: (birim) => birimliPlanTutari(plan.code, birim, tablo),
    adet,
    kisiBasi: Boolean(plan.kisiBasi),
  });
  /* Sessiz TRY'ye düşüş yok: karşılanamayan seçim sebebiyle
     reddediliyor (kurum sahibinin kararı). */
  if (!beklenti.acilabilir) throw new Error(beklenti.neden);

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Oturum doğrulanamadı.");

  /* Aynı ürün için açık bir istek varsa ikincisi açılmıyor: iki açık
     istek, dekontun hangisine ait olduğunu belirsiz bırakırdı. */
  const { data: acik, error: acikHatasi } = await supabase
    .from("organization_payment_requests")
    .select("id")
    .eq("organization_id", organization.id)
    .eq("product", product)
    .eq("status", "awaiting_receipt")
    .maybeSingle();
  if (acikHatasi) throw new Error("Açık ödeme isteği okunamadı: " + acikHatasi.message);
  if (acik) throw new Error("Bu ürün için zaten açık bir ödeme isteği var; önce onu tamamlayın ya da iptal edin.");

  const { error } = await supabase.from("organization_payment_requests").insert({
    organization_id: organization.id,
    product,
    plan_code: planKoduEnum(product, plan.code),
    fiyat_basamagi: plan.code,
    /* `amount` müşterinin bildireceği tutar; istek açılırken beklenenle
       aynı başlıyor ve dekontta değişebiliyor (yanlış tutar yatırıldıysa
       kurucu farkı görmeli). Beklenti ayrı sütunda ve kilitli. */
    amount: beklenti.tutar.altBirim,
    currency: beklenti.tutar.paraBirimi,
    beklenen_tutar: beklenti.tutar.altBirim,
    beklenen_para_birimi: beklenti.tutar.paraBirimi,
    beklenen_adet: beklenti.adet,
    beklenti_sabitlendi: new Date().toISOString(),
    payment_method: "bank_transfer",
    status: "awaiting_receipt",
    submitted_by: userData.user.id,
  });
  if (error) throw new Error("Ödeme isteği açılamadı: " + error.message);

  revalidatePath("/panel/billing");
}

/** Açık isteği iptal eder; dekont gelmeden vazgeçilebilmeli. */
async function odemeIstegiIptal__impl(formData: FormData) {
  const { supabase, organization, membership, hiddenModuleKeys, yetkiler } = await getPanelContext();
  if (!membership || !yetkiler.has("finance.lisans.yonet")) {
    throw new Error("Bu işlem için ödeme yetkisi gerekiyor.");
  }
  assertModuleKeyAccess(membership.role, "finance", hiddenModuleKeys);
  const istekId = String(formData.get("istek_id") ?? "").trim();
  if (!istekId) throw new Error("İstek seçilmedi.");
  const { error } = await supabase.from("organization_payment_requests")
    .update({ status: "canceled", updated_at: new Date().toISOString() })
    .eq("id", istekId).eq("organization_id", organization.id).eq("status", "awaiting_receipt");
  if (error) throw new Error("İstek iptal edilemedi: " + error.message);
  revalidatePath("/panel/billing");
}


const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

function sanitizeFileName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-120) || "dekont";
}

async function submitBankTransferPayment__impl(formData: FormData) {
  const { supabase, organization, membership, hiddenModuleKeys, yetkiler } = await getPanelContext();
  if (!membership || !yetkiler.has("finance.lisans.yonet")) {
    throw new Error("Ödeme bildirimi yalnızca kurum sahibi veya yöneticisi tarafından gönderilebilir.");
  }
  assertModuleKeyAccess(membership.role, "finance", hiddenModuleKeys);

  const bankAccountId = String(formData.get("bank_account_id") ?? "").trim();
  /*
    DEKONT AÇIK İSTEĞE BAĞLANIR (28.11.2026). Ürün, basamak ve beklenen
    tutar artık formdan DEĞİL, isteğin kendisinden geliyor: müşteri
    bunları isteği açarken seçti ve beklenti o anda donduruldu.
    Formdan yalnızca gerçekten bildirilen tutar, hesap, referans,
    dekont ve not alınıyor.
  */
  const istekId = String(formData.get("istek_id") ?? "").trim();
  const amountTl = parseTurkishAmount(String(formData.get("amount") ?? ""));
  const referenceNo = String(formData.get("reference_no") ?? "").trim().slice(0, 120);
  const customerNote = String(formData.get("customer_note") ?? "").trim().slice(0, 1000);
  const receipt = formData.get("receipt");

  if (!bankAccountId) throw new Error("Banka hesabı seçilmedi.");
  if (!istekId) throw new Error("Dekont bir ödeme isteğine bağlı olmalı; önce ödeme isteği açın.");
  if (!Number.isFinite(amountTl) || amountTl <= 0 || amountTl > 10000000) throw new Error("Geçerli bir ödeme tutarı girin.");
  if (!(receipt instanceof File) || receipt.size === 0) throw new Error("Dekont dosyası zorunludur.");
  if (!allowedTypes.has(receipt.type)) throw new Error("Dekont PDF, JPG, PNG veya WEBP olmalıdır.");
  if (receipt.size > 10 * 1024 * 1024) throw new Error("Dekont dosyası 10 MB sınırını aşıyor.");

  /*
    İSTEK SUNUCUDAN OKUNUYOR. Ürün, basamak ve beklenen tutar
    müşterinin gönderdiği alanlardan değil, kütükteki açık istekten
    geliyor; müşteri bunları dekont adımında değiştiremiyor.
  */
  const { data: istek, error: istekHatasi } = await supabase
    .from("organization_payment_requests")
    .select("id,product,plan_code,fiyat_basamagi,beklenen_tutar,beklenen_para_birimi,beklenen_adet,status")
    .eq("id", istekId)
    .eq("organization_id", organization.id)
    .maybeSingle();
  if (istekHatasi) throw new Error("Ödeme isteği okunamadı: " + istekHatasi.message);
  if (!istek) throw new Error("Ödeme isteği bulunamadı.");
  if ((istek as { status: string }).status !== "awaiting_receipt") {
    /* Aynı isteğe ikinci dekont yüklenemiyor: ikinci bir bildirim,
       ikinci bir tahsilat ve ikinci bir dönem uzatması demekti. */
    throw new Error("Bu ödeme isteği dekont beklemiyor; yeni bir istek açın.");
  }
  const product = (istek as { product: string }).product;

  /*
    PARA BİRİMİ SUNUCUDAN, SEÇİLEN HESAPTAN (28.11.2026). Eskiden
    satıra `currency: "TRY"` SABİT yazılıyordu: USD bir hesaba yapılan
    havale kütüğe TL diye giriyor, onay ekranı 850 USD'yi 850 TL ile
    karşılaştırıyordu. İstemciden para birimi ALINMIYOR.
  */
  const { data: account, error: accountError } = await supabase
    .from("platform_bank_accounts")
    .select("id,currency")
    .eq("id", bankAccountId)
    .eq("is_active", true)
    .maybeSingle();
  if (accountError || !account) throw new Error("Aktif banka hesabı bulunamadı.");
  const hesapBirimi = paraBirimiCoz((account as { currency?: string | null }).currency);

  /*
    HESAP İSTEĞİN BİRİMİYLE KARŞILAŞTIRILIYOR (lisansınkiyle değil):
    istek açıldığı andaki fiyatı taşıyor ve dekont o isteğin karşılığı.
    Uyuşmuyorsa HİÇBİR ŞEY yazılmıyor — ne satır güncelleniyor ne
    dekont yükleniyor.
  */
  const istekBirimi = paraBirimiCoz((istek as { beklenen_para_birimi?: string | null }).beklenen_para_birimi);
  const uyum = hesapIstegeUyuyorMu(istekBirimi, hesapBirimi);
  if (!uyum.uygun) throw new Error(uyum.neden);
  const paraBirimi = istekBirimi ?? hesapBirimi;
  if (!paraBirimi) {
    throw new Error("Seçilen banka hesabının para birimi tanımlı değil; bu hesapla ödeme bildirimi alınamıyor.");
  }

  /*
    ABONELİĞİN BİRİMİ DE DENETLENİYOR. İstek ile lisans ayrışabilir
    (lisans TRY, istek USD açılmış olabilir); o durumda onay zaten
    düşerdi, ama bildirim alınmadan söylemek daha dürüst.
    Lisans satırı yoksa (ilk satın alma) beklenen birim yok sayılıyor.
  */
  const lisansSorgusu = product === "arvoos"
    ? supabase.from("organization_licenses").select("para_birimi").eq("organization_id", organization.id).maybeSingle()
    : supabase.from("organization_product_licenses").select("para_birimi").eq("organization_id", organization.id).eq("product", product).maybeSingle();
  const { data: lisans, error: lisansHatasi } = await lisansSorgusu;
  if (lisansHatasi) throw new Error(`Abonelik para birimi okunamadı: ${lisansHatasi.message}`);
  const beklenenBirim = paraBirimiCoz((lisans as { para_birimi?: string | null } | null)?.para_birimi);
  if (beklenenBirim && beklenenBirim !== paraBirimi) {
    throw new Error(
      `Bu aboneliğin para birimi ${beklenenBirim}; ödeme isteği ${paraBirimi}. ` +
      `${beklenenBirim} ile yeni bir istek açın — bildirim kaydedilmedi.`,
    );
  }

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Oturum doğrulanamadı.");

  const receiptPath = `${organization.id}/${userData.user.id}/${Date.now()}-${sanitizeFileName(receipt.name)}`;
  const { error: uploadError } = await supabase.storage.from("payment-receipts").upload(receiptPath, receipt, {
    contentType: receipt.type,
    upsert: false,
  });
  if (uploadError) throw new Error(`Dekont yüklenemedi: ${uploadError.message}`);

  const amount = Math.round(amountTl * 100);
  /*
    YENİ SATIR AÇILMIYOR, AÇIK İSTEK GÜNCELLENİYOR. Beklenen tutar ve
    birim yazılmıyor: veritabanı onları zaten kilitliyor
    (arvo_guard_odeme_beklentisi) ve dekont beklentiyi değiştirmemeli.
    `status` koşulu yarıştan koruyor: iki sekmeden aynı anda gönderilen
    iki dekonttan yalnızca biri geçiyor.
  */
  const { data: guncellenen, error: updateError } = await supabase
    .from("organization_payment_requests")
    .update({
      bank_account_id: bankAccountId,
      amount,
      currency: paraBirimi,
      receipt_path: receiptPath,
      reference_no: referenceNo || null,
      customer_note: customerNote || null,
      status: "pending",
      updated_at: new Date().toISOString(),
    })
    .eq("id", istekId)
    .eq("organization_id", organization.id)
    .eq("status", "awaiting_receipt")
    .select("id");

  if (updateError || !guncellenen?.length) {
    await supabase.storage.from("payment-receipts").remove([receiptPath]);
    throw new Error(`Ödeme bildirimi kaydedilemedi: ${updateError?.message ?? "istek bu sırada kapandı"}`);
  }

  /* Kurucuya anında e-posta (lib/kurucu-uyarisi): dekont onaylanmadan
     lisans açılmıyor ve bildirim eskiden yalnızca konsolun ziline
     düşüyordu. Akışı düşürmez. */
  await kurucuyaUyar({
    baslik: `Yeni dekont: ${organization.display_name || organization.name}`,
    satirlar: [
      ["Kurum", organization.display_name || organization.name],
      ["Ürün", productName(product as Parameters<typeof productName>[0])],
      ["Tutar", paraYaz(paraTutari(amount, paraBirimi))],
      ["Referans", referenceNo || null],
    ],
    not: customerNote || null,
    yol: "/panel/platform/payments",
    dugme: "Ödeme onaylarını aç",
  });

  revalidatePath("/panel/billing");
  redirect("/panel/billing?submitted=1");
}

// Hata mesajlarını kullanıcıya ulaştıran sarmalayıcılar (lib/panel-action.ts).
export async function submitBankTransferPayment(...args: Parameters<typeof submitBankTransferPayment__impl>) {
  return runPanelAction(() => submitBankTransferPayment__impl(...args), "Ödeme bildiriminiz alındı");
}

export async function odemeIstegiAc(...args: Parameters<typeof odemeIstegiAc__impl>) {
  return runPanelAction(() => odemeIstegiAc__impl(...args), "Ödeme isteği açıldı; tutar ve para birimi sabitlendi");
}
export async function odemeIstegiIptal(...args: Parameters<typeof odemeIstegiIptal__impl>) {
  return runPanelAction(() => odemeIstegiIptal__impl(...args), "Ödeme isteği iptal edildi");
}
