"use server";

import { konsolAlaniniDogrula } from "../konsol-alani";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { konsolKaydiYaz } from "../konsol-kaydi";
import { para } from "../bicim";
import { getPanelContext } from "@/lib/panel-context";
import { createAdminClient } from "@/lib/supabase/admin";
import { flashError, flashSuccess, runPanelAction } from "@/lib/panel-action";
import { paraBirimiCoz } from "@/lib/para";
import { kurusOku } from "@/lib/turkish-amount";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { ibanHatasi, ibanTemizle } from "@/lib/iban";
import { proformayiUlastir } from "@/lib/otomatik-proforma-isi";
import { aliciAdi, aliciOku, kalemleriOku, kdvDahilProforma, PROFORMA_KALEM_SINIRI, proformaToplami, VARSAYILAN_KDV_ORANI } from "@/lib/proforma";
import { urunKataloguOku } from "@/lib/urun-katalogu";

/*
  PLATFORM FATURASI YÜKLEME (26.10.2026, migration 20261026191235).

  Fatura elle kesiliyor; kurucu PDF'i ilgili tahsilatın yanına yüklüyor.
  Müşteri (bireysel abone ya da kurum yöneticisi) onu ArvoLab'daki
  "Faturalar ve ödemeler" bölümünde görüyor.

  Yazma service_role ile, KURUCU denetiminden sonra: fatura müşteriye
  giden resmî belge; tablo ve depo istemciye kapalı. Yeniden yüklemek
  aynı ödemenin faturasını günceller (yanlış PDF'in düzeltilmesi); eski
  dosya silinir.
*/

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function faturaYukle__impl(formData: FormData) {
  const { isPlatformOwner, konsolKapsami, userId } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Fatura yalnızca platform kurucusu tarafından yüklenebilir.");
  konsolAlaniniDogrula(konsolKapsami, "finans");

  const tur = String(formData.get("tur") ?? "");
  const odemeId = String(formData.get("odeme_id") ?? "");
  const faturaNo = String(formData.get("fatura_no") ?? "").trim().slice(0, 60);
  const faturaTarihi = String(formData.get("fatura_tarihi") ?? "").trim();
  const dosya = formData.get("dosya");

  if (tur !== "abone" && tur !== "kurum") throw new Error("Ödeme türü tanınmadı.");
  if (!UUID.test(odemeId)) throw new Error("Ödeme bulunamadı.");
  if (!faturaNo) throw new Error("Fatura numarasını yazın.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(faturaTarihi)) throw new Error("Fatura tarihini seçin.");
  if (!(dosya instanceof File) || dosya.size === 0) throw new Error("Fatura PDF'ini seçin.");
  if (dosya.type !== "application/pdf") throw new Error("Fatura PDF olmalıdır.");
  if (dosya.size > 10 * 1024 * 1024) throw new Error("Fatura dosyası 10 MB sınırını aşıyor.");

  const admin = createAdminClient();
  if (!admin) throw new Error("Sunucu yapılandırması eksik; fatura yüklenemedi.");

  // Ödeme gerçekten var mı ve (kurumdaysa) onaylı mı: onaylanmamış havaleye fatura kesilmez.
  const alan = tur === "abone" ? "subscriber_payment_id" : "payment_request_id";
  if (tur === "abone") {
    const { data, error } = await admin.from("subscriber_payments").select("id").eq("id", odemeId).maybeSingle();
    if (error || !data) throw new Error("Ödeme kaydı bulunamadı.");
  } else {
    const { data, error } = await admin.from("organization_payment_requests").select("id,status").eq("id", odemeId).maybeSingle();
    if (error || !data) throw new Error("Ödeme kaydı bulunamadı.");
    if (data.status !== "approved") throw new Error("Yalnızca onaylanmış ödemeye fatura yüklenebilir.");
  }

  const { data: onceki } = await admin.from("platform_faturalari").select("id,dosya_yolu").eq(alan, odemeId).maybeSingle();

  const yol = `${tur}/${odemeId}/${Date.now()}.pdf`;
  const { error: yuklemeHatasi } = await admin.storage.from("platform-faturalari").upload(yol, dosya, {
    contentType: "application/pdf",
    upsert: false,
  });
  if (yuklemeHatasi) throw new Error(`Fatura yüklenemedi: ${yuklemeHatasi.message}`);

  const satir = {
    fatura_no: faturaNo,
    fatura_tarihi: faturaTarihi,
    dosya_yolu: yol,
    yukleyen: userId,
    updated_at: new Date().toISOString(),
  };
  const { error } = onceki
    ? await admin.from("platform_faturalari").update(satir).eq("id", onceki.id)
    : await admin.from("platform_faturalari").insert({ ...satir, [alan]: odemeId });
  if (error) {
    await admin.storage.from("platform-faturalari").remove([yol]);
    throw new Error(`Fatura kaydedilemedi: ${error.message}`);
  }
  // Eski PDF ancak yeni kayıt yazıldıktan sonra siliniyor: arada müşteri faturasız kalmasın.
  if (onceki?.dosya_yolu) await admin.storage.from("platform-faturalari").remove([onceki.dosya_yolu]);

  revalidatePath("/panel/platform/tahsilat");
}

export async function faturaYukle(...args: Parameters<typeof faturaYukle__impl>) {
  return runPanelAction(() => faturaYukle__impl(...args), "Fatura yüklendi; müşteri kendi panelinde (ArvoOS ya da ArvoLab) görebilir.");
}

/*
  PLATFORM PROFORMASI (27.10.2026, migration 20261027174258).

  Sıra: proforma → müşteri öder → tahsilat makbuzu → fatura. Proformayı
  kurucu burada hazırlıyor; müşteri ArvoLab'daki "Faturalar ve ödemeler"
  bölümünde görüp yazdırıyor. Ödeme bugünkü kanallardan (kart, havale)
  geliyor ve kurucu proformayı o ödemeyle EŞLİYOR. Eşleştirme ödeme
  kanallarının içine konmadı: PayTR bildirimi ve havale onayı lisans
  dönemini uzatıyor, proformayı oraya bağlamak aynı ödemenin dönemi iki
  kez uzatma riskini doğururdu.

  Toplamlar formdan alınmıyor, kalemlerden hesaplanıyor (lib/proforma).
*/

async function kurucuYoneticisi() {
  const { supabase, isPlatformOwner, konsolKapsami, userId } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Proforma yalnızca platform kurucusu tarafından düzenlenebilir.");
  konsolAlaniniDogrula(konsolKapsami, "finans");
  const admin = createAdminClient();
  if (!admin) throw new Error("Sunucu yapılandırması eksik; proforma kaydedilemedi.");
  /* `supabase` (çağıranın yetkisi) kataloğu okumak için: proforma
     kaydını admin yazıyor ama ürünün geçerliliği kurucunun kendi
     oturumuyla sorulabiliyor ve bu yolda RLS kapıyı tutuyor. */
  return { admin, supabase, userId };
}

async function proformaOlustur__impl(formData: FormData) {
  const { admin, supabase, userId } = await kurucuYoneticisi();

  // Müşteri "kurum:<id>" ya da "abone:<id>" olarak geliyor; tek seçim kutusu iki türü de taşıyor.
  const [tur, musteriId] = String(formData.get("musteri") ?? "").split(":");
  if ((tur !== "kurum" && tur !== "abone") || !UUID.test(musteriId ?? "")) throw new Error("Müşteriyi seçin.");

  /*
    ÜRÜN (28.10.2026). Eskiden sabit 'arvolab'tı: bir ArvoOS kurumuna
    kesilen proforma ArvoLab ürününe yazılıyor ve kurumun ArvoOS
    panelinde hiç görünmüyordu. Bireysel abone yalnızca ArvoLab'da var.
  */
  /*
    ÜRÜN KATALOGDAN DOĞRULANIYOR (29.11.2026): kod listesi yerine
    kataloğa bakılıyor, böylece panelden tanımlanan ürünün de
    proforması kesilebiliyor. Veritabanı kısıtı da artık kataloğa
    yabancı anahtar (20261129195631), yani ikisi ayrışamıyor — eskiden
    kodun kabul ettiği bir ürün veritabanında düşebiliyordu
    (30.10.2026, ArvoARC).
  */
  const urun = String(formData.get("urun") ?? "");
  const katalog = await urunKataloguOku(supabase);
  if (!katalog.bul(urun)) throw new Error("Ürünü seçin.");
  if (tur === "abone" && urun !== "arvolab") throw new Error("Bireysel aboneye yalnızca ArvoLab proforması kesilebilir.");

  if (tur === "kurum") {
    const { data, error } = await admin.from("organizations").select("id").eq("id", musteriId).maybeSingle();
    if (error || !data) throw new Error("Kurum bulunamadı.");
  } else {
    const { data, error } = await admin.from("product_subscribers").select("product").eq("id", musteriId).maybeSingle();
    if (error || !data) throw new Error("Abone bulunamadı.");
    if (data.product !== "arvolab") throw new Error("Proforma şimdilik yalnızca ArvoLab aboneleri için düzenlenebilir.");
  }

  const alici = aliciOku({
    adSoyad: String(formData.get("alici_ad_soyad") ?? ""),
    unvan: String(formData.get("alici_unvan") ?? ""),
    vergiDairesi: String(formData.get("alici_vergi_dairesi") ?? ""),
    vergiNo: String(formData.get("alici_vergi_no") ?? ""),
    adres: String(formData.get("alici_adres") ?? ""),
    eposta: String(formData.get("alici_eposta") ?? ""),
  }, tur);

  const satirlar = Array.from({ length: PROFORMA_KALEM_SINIRI }, (_, i) => ({
    aciklama: String(formData.get(`aciklama_${i}`) ?? ""),
    miktar: String(formData.get(`miktar_${i}`) ?? ""),
    birimFiyat: String(formData.get(`birim_fiyat_${i}`) ?? ""),
  }));
  const okunan = kalemleriOku(satirlar, (d) => kurusOku(d));
  const kdvMetni = String(formData.get("kdv_orani") ?? "").trim();
  const kdvOrani = kdvMetni ? Number(kdvMetni.replace(",", ".")) : VARSAYILAN_KDV_ORANI;
  if (!Number.isFinite(kdvOrani) || kdvOrani < 0 || kdvOrani > 100) throw new Error("KDV oranı 0 ile 100 arasında olmalı.");
  // Liste fiyatları KDV dahil (lib/site/pricing.ts): kutuya yazılan tutar toplamın kendisi olabiliyor.
  const { kalemler, araToplam, kdv, toplam } = formData.get("kdv_dahil") === "1"
    ? kdvDahilProforma(okunan, kdvOrani)
    : { kalemler: okunan, ...proformaToplami(okunan, kdvOrani) };

  const bugun = todayInIstanbul();
  const gecerlilik = String(formData.get("gecerlilik_tarihi") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(gecerlilik)) throw new Error("Geçerlilik tarihini seçin.");
  if (gecerlilik < bugun) throw new Error("Geçerlilik tarihi bugünden önce olamaz.");
  const notlar = String(formData.get("notlar") ?? "").trim().slice(0, 1000) || null;

  /*
    PARA BİRİMİ SUNUCUDA DOĞRULANIYOR (28.11.2026).

    Eskiden form birim sormuyordu ve insert `para_birimi` YAZMIYORDU:
    kayıt sütunun varsayılanını (TRY) alıyordu, yani elle USD proforma
    kesmek imkânsızdı. Belge, posta ve ödeme eşleştirmesi kayıttaki
    birimi okuduğu için eksik olan tek şey buydu.

    Doğrulama `paraBirimiCoz` ile: istemciden gelen değere güvenilmiyor
    (bu bir server action, dışarıdan doğrudan çağrılabilir) ve
    tanınmayan bir değer SESSİZCE TRY'ye düşmüyor — kayıt hiç
    oluşmuyor. Satılamayan bir birimde ('EUR') proforma kesmek, tutarı
    bir daha asla anlaşılmayacak bir belge üretirdi.
  */
  const paraBirimi = paraBirimiCoz(formData.get("para_birimi"));
  if (!paraBirimi) throw new Error("Para birimini seçin (TRY ya da USD).");

  const { data: yeni, error } = await admin.from("platform_proformalari").insert({
    para_birimi: paraBirimi,
    product: urun,
    organization_id: tur === "kurum" ? musteriId : null,
    subscriber_id: tur === "abone" ? musteriId : null,
    musteri_adi: aliciAdi(alici).slice(0, 200),
    alici,
    kalemler,
    ara_toplam: araToplam,
    kdv_orani: kdvOrani,
    kdv,
    toplam,
    // Düzenleme günü Türkiye takvimiyle: veritabanının current_date'i UTC, gece 00–03 arası dünü yazardı.
    duzenleme_tarihi: bugun,
    gecerlilik_tarihi: gecerlilik,
    notlar,
    olusturan: userId,
  }).select("id").single();
  if (error) throw new Error(`Proforma kaydedilemedi: ${error.message}`);

  /* Abonenin adı ArvoLab profilinde boşsa abone kaydı e-postayla kalıyordu
     ve konsolun her listesinde yalnızca e-posta görünüyordu. Proformada
     yazılan ad, boş olan yeri doldurur; dolu bir adın üstüne yazılmaz. */
  if (tur === "abone" && alici.adSoyad) {
    await admin.from("product_subscribers").update({ full_name: alici.adSoyad }).eq("id", musteriId).is("full_name", null);
  }

  /*
    OLUŞTURULUNCA MÜŞTERİYE GİDİYOR (02.11.2026). Eskiden proforma yalnızca
    kaydediliyordu; e-posta ve bildirim için belge sayfasındaki "Müşteriye
    gönder" düğmesine ayrıca basmak gerekiyordu ve kurucu "düzenledim ama
    müşteriye gitmedi" ile kaldı. Otomatik proformanın yolu (proformayiUlastir).
    Gönderim düşerse proforma geri alınmıyor: belge kesildi, müşteri panelinde
    görüyor; kurucu nedeni okuyup düğmeyle yeniden deniyor.
  */
  const sonuc = await proformayiUlastir(admin, (yeni as { id: string }).id);
  revalidatePath("/panel/platform/tahsilat");
  const hatalar = [sonuc.eposta && !sonuc.eposta.ok ? sonuc.eposta.hata : null, sonuc.bildirim && !sonuc.bildirim.ok ? sonuc.bildirim.hata : null].filter(Boolean);
  if (hatalar.length) await flashError(`Proforma oluşturuldu ama müşteriye gönderilemedi: ${hatalar.join(" · ")}`);
  else await flashSuccess("Proforma oluşturuldu ve müşteriye e-posta ve bildirimle gönderildi.");
}

export async function proformaOlustur(...args: Parameters<typeof proformaOlustur__impl>) {
  return runPanelAction(() => proformaOlustur__impl(...args));
}

async function proformaIptal__impl(formData: FormData) {
  const { admin } = await kurucuYoneticisi();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) throw new Error("Proforma bulunamadı.");
  // Yalnızca bekleyen proforma iptal edilir: ödenmiş olanın ödemesi ve faturası ona bağlı.
  const { data, error } = await admin.from("platform_proformalari")
    .update({ durum: "iptal", updated_at: new Date().toISOString() })
    .eq("id", id).eq("durum", "bekliyor").select("id");
  if (error) throw new Error(`Proforma iptal edilemedi: ${error.message}`);
  if (!data?.length) throw new Error("Proforma bulunamadı ya da artık beklemede değil.");
  revalidatePath("/panel/platform/tahsilat");
}

export async function proformaIptal(...args: Parameters<typeof proformaIptal__impl>) {
  return runPanelAction(() => proformaIptal__impl(...args), "Proforma iptal edildi.");
}

/*
  HATALI PROFORMAYI SİLMEK (02.11.2026, kurum sahibinin isteği).

  İptal belgeyi saklıyor ve numarasını koruyor; yanlış müşteriye ya da
  yanlış tutarla kesilmiş bir proformanın ise saklanacak bir anlamı yok.
  Silinebilenler: ödeme bekleyen ya da iptal edilmiş, ELLE kesilmiş
  proforma. Ödenmiş/eşlenmiş ve otomatik olanı veritabanı reddediyor
  (migration 20261102190813, gerekçe orada); buradaki ön denetim yalnızca
  anlaşılır mesaj için.

  Müşterinin ArvoOS panelindeki o proformaya giden bildirimler de siliniyor:
  kalırsa bildirime tıklayan müşteri "sayfa yok" ekranına düşer. E-posta
  geri alınamıyor; gönderilmişse ekran bunu silmeden önce söylüyor.
*/
async function proformaSil__impl(formData: FormData) {
  const { admin, userId } = await kurucuYoneticisi();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) throw new Error("Proforma bulunamadı.");
  if (String(formData.get("onay") ?? "") !== "evet") throw new Error("Silmeyi onaylamak için kutuyu işaretleyin.");

  const { data: p, error: okumaHatasi } = await admin.from("platform_proformalari")
    .select("id,proforma_no,durum,otomatik,organization_id,payment_request_id,subscriber_payment_id,toplam,musteri_adi")
    .eq("id", id).maybeSingle();
  if (okumaHatasi) throw new Error(`Proforma okunamadı: ${okumaHatasi.message}`);
  if (!p) throw new Error("Proforma bulunamadı.");
  if (p.durum === "odendi" || p.payment_request_id || p.subscriber_payment_id) throw new Error("Ödenmiş ya da ödemeyle eşlenmiş proforma silinemez: ödemesi ve faturası ona bağlı.");
  if (p.otomatik) throw new Error("Otomatik düzenlenen proforma silinemez, iptal edin: silinirse günlük iş aynısını yeniden keser.");

  const { data: silinen, error } = await admin.from("platform_proformalari").delete().eq("id", id).select("id");
  if (error) throw new Error(`Proforma silinemedi: ${error.message}`);
  if (!silinen?.length) throw new Error("Proforma silinemedi: kayıt bulunamadı.");

  /* Bildirim temizliği akışı düşürmez: proforma silindi, kalan bildirim yalnızca boş bir sayfaya gider. */
  const { error: bildirimHatasi } = await admin.from("notifications").delete().eq("action_url", `/panel/billing/proforma/${id}`);
  if (bildirimHatasi) console.error("[proforma] silinen proformanın bildirimleri temizlenemedi", id, bildirimHatasi.message);

  /* İz: kim, hangi numarayı, kimin için sildi (kurumun ya da Arvo'nun kaydına). */
  const { data: arvo } = p.organization_id ? { data: null } : await admin.from("organizations").select("id").eq("slug", "arvo-os").maybeSingle();
  const kurum = (p.organization_id as string | null) ?? (arvo as { id: string } | null)?.id ?? null;
  if (kurum) {
    await konsolKaydiYaz({
      organizationId: kurum, userId, entityType: "proforma", entityId: id,
      baslik: `Proforma ${p.proforma_no} silindi`,
      degisiklikler: [{ alan: "proforma", ad: "Proforma", once: `${p.proforma_no} · ${p.musteri_adi} · ${para(Number(p.toplam))}`, sonra: "Silindi" }],
    });
  }
  revalidatePath("/panel/platform/tahsilat");
  redirect("/panel/platform/tahsilat?kanal=proforma");
}

export async function proformaSil(...args: Parameters<typeof proformaSil__impl>) {
  return runPanelAction(() => proformaSil__impl(...args), "Proforma silindi.");
}

async function proformaEsle__impl(formData: FormData) {
  const { admin } = await kurucuYoneticisi();
  const id = String(formData.get("id") ?? "");
  const odemeId = String(formData.get("odeme_id") ?? "");
  if (!UUID.test(id)) throw new Error("Proforma bulunamadı.");
  if (!UUID.test(odemeId)) throw new Error("Eşlenecek ödemeyi seçin.");

  const { data: proforma, error: okumaHatasi } = await admin.from("platform_proformalari")
    .select("id,durum,organization_id,subscriber_id,product").eq("id", id).maybeSingle();
  if (okumaHatasi || !proforma) throw new Error("Proforma bulunamadı.");
  if (proforma.durum !== "bekliyor") throw new Error("Yalnızca ödeme bekleyen proforma eşlenebilir.");

  /*
    Ödeme AYNI MÜŞTERİNİN olmalı: seçim kutusu yalnızca onları listeliyor
    ama form değeri istemciden geliyor. Kurumun ödemesi ayrıca onaylı ve
    proformanın ürününde olmalı (onaylanmamış havale tahsilat değil).
  */
  if (proforma.organization_id) {
    const { data, error } = await admin.from("organization_payment_requests").select("organization_id,status,product").eq("id", odemeId).maybeSingle();
    if (error || !data || data.organization_id !== proforma.organization_id) throw new Error("Ödeme bu kurumun değil.");
    if (data.status !== "approved") throw new Error("Yalnızca onaylanmış ödeme eşlenebilir.");
    if (data.product !== proforma.product) throw new Error("Ödeme başka bir ürün için yapılmış.");
  } else {
    const { data, error } = await admin.from("subscriber_payments").select("subscriber_id").eq("id", odemeId).maybeSingle();
    if (error || !data || data.subscriber_id !== proforma.subscriber_id) throw new Error("Ödeme bu abonenin değil.");
  }

  const alan = proforma.organization_id ? "payment_request_id" : "subscriber_payment_id";
  const { data, error } = await admin.from("platform_proformalari")
    .update({ durum: "odendi", [alan]: odemeId, odendi_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", id).eq("durum", "bekliyor").select("id");
  if (error) {
    // Benzersizlik: bir ödeme yalnızca bir proformayı kapatır.
    if (/duplicate key|unique/i.test(error.message)) throw new Error("Bu ödeme zaten başka bir proformayla eşlenmiş.");
    throw new Error(`Proforma eşlenemedi: ${error.message}`);
  }
  if (!data?.length) throw new Error("Proforma artık beklemede değil.");
  revalidatePath("/panel/platform/tahsilat");
}

export async function proformaEsle(...args: Parameters<typeof proformaEsle__impl>) {
  return runPanelAction(() => proformaEsle__impl(...args), "Proforma ödemeyle eşlendi; müşteri ödendi olarak görür.");
}

/*
  MÜŞTERİYE GÖNDER (29.10.2026). Otomatik işin kullandığı yol
  (lib/otomatik-proforma-isi proformayiUlastir): e-posta kurumun Kurum
  Sahiplerine ya da bireysel aboneye, uygulama içi bildirim aynı
  kişilere. Elle kesilen proforma da böylece müşteriye gidiyor; otomatik
  olan gönderilemediyse kurucu buradan yeniden deniyor.

  Hata fırlatılıyor ama proforma geri alınmıyor: gönderimin düşmesi
  belgeyi geçersiz kılmaz, müşteri panelinde zaten görüyor.
*/
async function proformaGonder__impl(formData: FormData) {
  const { admin } = await kurucuYoneticisi();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) throw new Error("Proforma bulunamadı.");
  const sonuc = await proformayiUlastir(admin, id);
  revalidatePath(`/panel/platform/tahsilat/proforma/${id}`);
  revalidatePath("/panel/platform/tahsilat");
  const hatalar = [sonuc.eposta && !sonuc.eposta.ok ? sonuc.eposta.hata : null, sonuc.bildirim && !sonuc.bildirim.ok ? sonuc.bildirim.hata : null].filter(Boolean);
  if (hatalar.length) throw new Error(hatalar.join(" · "));
}

export async function proformaGonder(...args: Parameters<typeof proformaGonder__impl>) {
  return runPanelAction(() => proformaGonder__impl(...args), "Proforma müşteriye gönderildi: e-posta ve bildirim.");
}

/*
  GİTMEYENLERİ TOPLU GÖNDER (02.11.2026). 29.10–02.11.2026 arasında
  otomatik proforma migration'ı canlıda yoktu ve kesilen proformalar
  müşteriye hiç gitmedi; kurucu bunları tek tek açıp "Müşteriye gönder"e
  basmak zorundaydı. Ödeme bekleyen ve en az bir kanalı ulaşmamış
  proformalar YALNIZ EKSİK KANALDAN yeniden deneniyor: e-postası gitmiş
  müşteri aynı e-postayı ikinci kez almaz.

  Bir turda en çok TOPLU_SINIR proforma: her biri bir e-posta ve birkaç
  sorgu; sunucu işleminin süresi sınırsız değil. Kalan varsa ekran sayıyı
  yazar, düğmeye yeniden basılır.
*/
const TOPLU_SINIR = 20;

async function gitmeyenleriGonder__impl() {
  const { admin } = await kurucuYoneticisi();
  /*
    SIRA SON DENEMEYE GÖRE (inceleme bulgusu, 02.11.2026). Eskiden geçerlilik
    tarihine göre sıralanıyordu: hiç gönderilemeyecek proformalar (etkin Kurum
    Sahibi olmayan kurum, kapalı ArvoLab köprüsü) hep ilk yirmide kalıyor,
    düğme her basışta aynılarını deniyor ve yenilerine hiç sıra gelmiyordu.
    proformayiUlastir her denemede updated_at'i yazıyor; denenen sona gider.
    Süresi geçmiş proforma gönderilmiyor: müşteri "süresi dolmuş" bir belge alırdı.
  */
  const { data, error } = await admin.from("platform_proformalari").select("id")
    .eq("durum", "bekliyor").or("gonderildi_at.is.null,bildirildi_at.is.null")
    .gte("gecerlilik_tarihi", todayInIstanbul())
    .order("updated_at", { ascending: true }).limit(TOPLU_SINIR);
  if (error) throw new Error(`Proformalar okunamadı: ${error.message}`);
  const idler = ((data ?? []) as { id: string }[]).map((p) => p.id);
  if (!idler.length) {
    await flashSuccess("Gönderilecek proforma yok: ödeme bekleyenlerin hepsi müşteriye gitmiş.");
    return;
  }
  let giden = 0;
  const hatalar: string[] = [];
  /* Sırayla: aynı e-posta sağlayıcısına yirmi eşzamanlı istek hız sınırına takılabilir.
     tuzak-tamam: sayılan bu TURDA gönderilenler; tur bilerek TOPLU_SINIR'la sınırlı ve ekran "kalan olabilir" diyor. */
  for (const id of idler) {
    const sonuc = await proformayiUlastir(admin, id, true);
    const hata = [sonuc.eposta && !sonuc.eposta.ok ? sonuc.eposta.hata : null, sonuc.bildirim && !sonuc.bildirim.ok ? sonuc.bildirim.hata : null].filter(Boolean).join(" · ");
    if (hata) hatalar.push(hata); else giden += 1;
  }
  revalidatePath("/panel/platform/tahsilat");
  revalidatePath("/panel");
  const ozet = `${giden} proforma müşteriye gönderildi`;
  if (hatalar.length) await flashError(`${ozet}; ${hatalar.length} tanesi gönderilemedi: ${[...new Set(hatalar)].join(" · ")}`);
  else await flashSuccess(idler.length === TOPLU_SINIR ? `${ozet}. Kalan olabilir; düğmeye yeniden basın.` : `${ozet}.`);
}

export async function gitmeyenleriGonder(): Promise<void> {
  await runPanelAction(() => gitmeyenleriGonder__impl());
}

/*
  BANKA HESAPLARI (29.10.2026). Proformada ve Abonelik sayfasının
  Havale / EFT sekmesinde müşteriye giden hesaplar platform_bank_accounts
  tablosundan geliyor; ama tabloyu düzenleyen bir ekran yoktu — tek
  satır 02.08.2026'daki migration'la girilmişti ve hesap sahibi adı boştu.
  Yazma kurucunun oturumuyla (RLS: founder_manage_bank_accounts).

  IBAN denetim hanesinden geçiyor (lib/iban): biçimi tutan ama tek hanesi
  yanlış bir IBAN müşterinin parasını başka hesaba gönderir. Hesap
  SİLİNMİYOR, pasife alınıyor: geçmiş havale bildirimleri hangi hesaba
  yatırıldığını bu satırdan okuyor.
*/
const PARA_BIRIMLERI = ["TRY", "USD", "EUR", "GBP"];

async function bankaHesabiKaydet__impl(formData: FormData) {
  const { isPlatformOwner, konsolKapsami, supabase } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Banka hesaplarını yalnızca platform kurucusu düzenleyebilir.");
  konsolAlaniniDogrula(konsolKapsami, "finans");
  const id = String(formData.get("id") ?? "").trim();
  const bankName = String(formData.get("bank_name") ?? "").trim().slice(0, 120);
  const holder = String(formData.get("account_holder") ?? "").trim().slice(0, 160);
  const ibanHam = String(formData.get("iban") ?? "");
  const currency = String(formData.get("currency") ?? "TRY").trim().toUpperCase();
  const sira = Number.parseInt(String(formData.get("sort_order") ?? "10"), 10);
  if (id && !UUID.test(id)) throw new Error("Hesap bulunamadı.");
  if (bankName.length < 2) throw new Error("Banka adını yazın.");
  if (holder.length < 2) throw new Error("Hesap sahibinin adını yazın; müşteri havalede alıcı adını buradan yazıyor.");
  const ibanHata = ibanHatasi(ibanHam);
  if (ibanHata) throw new Error(ibanHata);
  if (!PARA_BIRIMLERI.includes(currency)) throw new Error("Para birimi tanınmadı.");
  const satir = { bank_name: bankName, account_holder: holder, iban: ibanTemizle(ibanHam), currency, sort_order: Number.isFinite(sira) ? sira : 10, updated_at: new Date().toISOString() };
  const { data, error } = id
    ? await supabase.from("platform_bank_accounts").update(satir).eq("id", id).select("id").maybeSingle()
    : await supabase.from("platform_bank_accounts").insert({ ...satir, is_active: true }).select("id").maybeSingle();
  if (error) throw new Error(error.code === "23505" ? "Bu IBAN zaten kayıtlı." : "Banka hesabı kaydedilemedi: " + error.message);
  if (!data) throw new Error("Banka hesabı kaydedilemedi; yetkiniz olmayabilir.");
  revalidatePath("/panel/platform/tahsilat");
  revalidatePath("/panel/billing", "layout");
}

async function bankaHesabiDurumu__impl(formData: FormData) {
  const { isPlatformOwner, konsolKapsami, supabase } = await getPanelContext();
  if (!isPlatformOwner) throw new Error("Banka hesaplarını yalnızca platform kurucusu düzenleyebilir.");
  konsolAlaniniDogrula(konsolKapsami, "finans");
  const id = String(formData.get("id") ?? "").trim();
  if (!UUID.test(id)) throw new Error("Hesap bulunamadı.");
  const aktif = formData.get("aktif") === "1";
  const { data, error } = await supabase.from("platform_bank_accounts").update({ is_active: aktif, updated_at: new Date().toISOString() }).eq("id", id).select("id").maybeSingle();
  if (error) throw new Error("Banka hesabı güncellenemedi: " + error.message);
  if (!data) throw new Error("Banka hesabı güncellenemedi; yetkiniz olmayabilir.");
  revalidatePath("/panel/platform/tahsilat");
  revalidatePath("/panel/billing", "layout");
}

export async function bankaHesabiKaydet(...args: Parameters<typeof bankaHesabiKaydet__impl>) {
  return runPanelAction(() => bankaHesabiKaydet__impl(...args), "Banka hesabı kaydedildi");
}
export async function bankaHesabiDurumu(...args: Parameters<typeof bankaHesabiDurumu__impl>) {
  return runPanelAction(() => bankaHesabiDurumu__impl(...args), "Banka hesabı güncellendi");
}
