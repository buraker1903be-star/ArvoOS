import { getPanelContextErisimdenBagimsiz as getPanelContext } from "@/lib/panel-context";
import { getPaytrStatus, getPlatformOrganizationId } from "@/lib/paytr-status";
import { paketAdi } from "@/lib/paket-adlari";
import { KARTLA_ODENEBILEN, PRODUCTS, productLicenseLabels, productName } from "@/lib/products";
import { ekKullaniciSayisi, ekKullaniciUcretiKurus } from "@/lib/kota-durumu";
import { istanbulDateTime } from "@/lib/istanbul-date";
import { submitBankTransferPayment, odemeIstegiAc, odemeIstegiIptal } from "./actions";
import { paraBirimiCoz, paraIsareti, paraYaz, topla, toplamYaz, tutar as paraTutari } from "@/lib/para";
import { planlar, type PricedProduct } from "@/lib/site/pricing";
import { liraYazisi } from "@/lib/turkish-amount";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { kurumBelgeleri } from "@/lib/faturalama-koprusu";
import { kartSaklamaAcik, otomatikYenilemeAcik } from "@/lib/paytr-kart-akisi";
import { kartlaOdemeyeBasla, kayitliKartiKaldir, otomatikYenilemeyiKapat } from "./kart-actions";
import { proformaGorunumu, PROFORMA_DURUM_ADI } from "@/lib/proforma";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { gunFarki } from "@/lib/is-adimlari";
import { turkiyeGunu } from "@/lib/otomatik-yenileme";
import { TalepAkis } from "../crm/kayit-detay/kayit-akis";
import { abonelikDonemi, enYakinBitis, ODEME_UZAMA_KURALI } from "@/lib/abonelik-donemi";
import { formatPersonName } from "@/lib/format-name";
import { TEKLIF_ADIMLARI, TEKLIF_DURUM_ADI, TEKLIF_ONEKI, konudanOku, teklifDurumu, teklifNo } from "@/lib/abonelik/teklif-talebi";
import { AbonelikPaketleri, type PaketUrunu } from "./abonelik-paketleri";
import { SATIN_ALMA_ONEKI, mevcutUsdPaketi, satinAlmaKonusundanOku, satinAlmaNo } from "@/lib/abonelik/satin-alma-talebi";
import { PAKET_ADI, USD_URUNLER } from "@/lib/abonelik/usd-katalog";
import { TeklifCekmecesi } from "./teklif-cekmecesi";
import "../crm/kayit-detay/kayit-detay.css";
import "../hr/hr.css";

/* Ödeme bildiriminin durumu kurumun dilinde (eskiden ham kod: "pending"). */
const ODEME_DURUMU: Record<string, string> = { awaiting_receipt: "Dekont bekleniyor", pending: "İnceleniyor", approved: "Onaylandı", rejected: "Reddedildi", canceled: "İptal" };
const ODEME_TONU: Record<string, string> = { awaiting_receipt: "neutral", pending: "warning", approved: "success", rejected: "danger", canceled: "neutral" };
import { payLicenseWithCard } from "./paytr-actions";
import "../team.css";
import "./abonelik.css";
// Ortak kayıt formu düzeni (zorunlu alan işareti, kaydet çubuğu).
import "../components/kayit-formu.css";

function formatTry(value: number) {
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" }).format(value / 100);
}

const sayi = (value: number) => new Intl.NumberFormat("tr-TR").format(value);

function formatIban(iban: string) {
  return iban.replace(/\s+/g, "").replace(/(.{4})/g, "$1 ").trim();
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ submitted?: string; kart?: string }> }) {
  const { supabase, organization, membership, izin, userId } = await getPanelContext();
  const params = await searchParams;

  const [
    { data: bankAccounts, error: bankaHatasi },
    { data: payments, error: odemeHatasi },
    { data: license, error: lisansHatasi },
    { data: productLicenses, error: urunHatasi },
    { count: aktifKullanici },
  ] = await Promise.all([
    supabase.from("platform_bank_accounts").select("id,bank_name,account_holder,iban,currency").eq("is_active", true).order("sort_order"),
    supabase.from("organization_payment_requests").select("id,plan_code,product,amount,currency,status,reference_no,review_note,created_at,fiyat_basamagi,beklenen_tutar,beklenen_para_birimi,beklenen_adet").eq("organization_id", organization.id).order("created_at", { ascending: false }).limit(20),
    supabase.from("organization_licenses").select("plan_code,license_status,current_period_end,trial_ends_at,monthly_fee,para_birimi,user_limit,extra_user_fee,extra_user_cap").eq("organization_id", organization.id).maybeSingle(),
    supabase.from("organization_product_licenses").select("product,status,monthly_fee,para_birimi,current_period_end,trial_ends_at").eq("organization_id", organization.id),
    supabase.from("organization_memberships").select("user_id", { count: "exact", head: true })
      .eq("organization_id", organization.id).eq("is_active", true),
  ]);
  /*
    TEKLİF TALEPLERİM (13.12.2026): destek kuyruğundaki teklif kayıtları
    (lib/abonelik/teklif-talebi: konu öneki). Kişinin iletişim bilgisi
    çekmecedeki salt okunur özet için. İkisi de yalnızca teklif isteyebilen
    kişiye okunuyor; okunamazsa sayfa "talep yok" demesin diye hata fırlar.
  */
  const teklifGorur = Boolean(membership) && izin("finance.lisans.yonet");
  const [teklifSonucu, kisiSonucu] = teklifGorur ? await Promise.all([
    supabase.from("support_tickets").select("id,subject,status,created_at,last_message_at")
      .eq("organization_id", organization.id).or(`subject.like.${TEKLIF_ONEKI}*,subject.like.${SATIN_ALMA_ONEKI}*`)
      .order("created_at", { ascending: false }).limit(20),
    supabase.from("hr_employees").select("full_name,email,phone").eq("organization_id", organization.id).eq("user_id", userId).maybeSingle(),
  ]) : [{ data: [], error: null }, { data: null, error: null }];
  const teklifHatasi = teklifSonucu.error ?? kisiSonucu.error;
  if (teklifHatasi) throw new Error("Teklif talepleri okunamadı: " + teklifHatasi.message);
  const teklifler = (teklifSonucu.data ?? []) as { id: string; subject: string; status: string; created_at: string; last_message_at: string }[];
  const kisi = kisiSonucu.data as { full_name?: string | null; email?: string | null; phone?: string | null } | null;

  /*
    MÜŞTERİ BU EKRANDAN ÖDÜYOR; SESSİZ BOŞLUK BURADA PAHALI (15.10.2026).
    Dördünün de hatası alınmıyordu. Lisans okunamazsa paket ve ek koltuk
    ücreti kaybolur (ekKullaniciSayisi limit null gelince 0 döner), banka
    hesapları okunamazsa müşteri parayı nereye yollayacağını göremez,
    ödeme geçmişi okunamazsa "hiç ödeme yapmamışsınız" gibi görünür.
    Hiçbiri sessizce boş kalmamalı.
  */
  const okumaHatasi = bankaHatasi ?? odemeHatasi ?? lisansHatasi ?? urunHatasi;
  if (okumaHatasi) throw new Error("Abonelik bilgileri okunamadı: " + okumaHatasi.message);

  /*
    EK KULLANICI (13.10.2026). Dahil kullanıcı sayısını aşan her koltuk
    aylık ücretli; sayı türetilmiş (aktif üye − dahil limit), ayrı sayaç
    yok (lib/kota-durumu). Ekranda göstermek şart: tutar ödeme
    bağlantısına da giriyor (lib/license-checkout) ve müşterinin paket
    fiyatından fazlasını ilk kez ödeme sayfasında görmesi doğru olmazdı.
  */
  const uyeSayisi = aktifKullanici ?? 0;
  const dahilLimit = license?.user_limit ?? null;
  const ekKoltuk = ekKullaniciSayisi(uyeSayisi, dahilLimit);
  const ekUcret = ekKullaniciUcretiKurus(uyeSayisi, dahilLimit, license?.extra_user_fee ?? 0);

  const canSubmit = membership && izin("finance.lisans.yonet");
  // Kartla ödeme: ürünün aylık ücreti girilmiş + ArvoOS'un PayTR mağazası bağlı olmalı
  /*
    AÇIK İSTEK: dekont bekleyen tek kayıt. Sunucu aynı ürün için
    ikinci bir açık istek açmıyor; ekran da bu yüzden tek kayıt
    gösteriyor. Okuma düşerse istek "yok" sayılmıyor — liste zaten
    `odemeHatasi` ile birlikte okunuyor ve sayfa onu bildiriyor.
  */
  /*
    SATIN ALINABİLİR ÜRÜNLER ≠ ABONE OLUNAN ÜRÜNLER (28.11.2026).

    `subscriptions` yalnızca ücreti olan ya da lisans satırı bulunan
    ürünleri gösteriyor — durum kartları için doğru. Ama ödeme isteği
    formu onu kullanınca HİÇ ALINMAMIŞ bir ürün listede çıkmıyordu:
    ArvoLab'ı ilk kez satın almak isteyen bir kurum ürünü seçemiyordu.
    İstek formu fiyat kataloğunda basamağı olan her ürünü gösteriyor;
    satılabilirliğe sunucu karar veriyor.
  */
  const satinAlinabilir = PRODUCTS.filter((p) => planlar(p.code as PricedProduct).length > 0);

  const acikIstek = ((payments ?? []) as {
    id: string; product: string; status: string; amount: number; currency: string;
    fiyat_basamagi: string | null; beklenen_tutar: number | null;
    beklenen_para_birimi: string | null; beklenen_adet: number | null;
  }[]).find((o) => o.status === "awaiting_receipt") ?? null;

  const platformId = canSubmit ? await getPlatformOrganizationId() : null;
  const platformPaytr = platformId && platformId !== organization.id ? await getPaytrStatus(platformId) : null;
  const storeReady = Boolean(platformPaytr?.available && platformPaytr.connected && platformPaytr.enabled);

  const productRows = new Map(((productLicenses ?? []) as { product: string; status: string; monthly_fee: number | null; para_birimi: string | null; current_period_end: string | null; trial_ends_at: string | null }[]).map((row) => [row.product, row]));
  const subscriptions = PRODUCTS.map((product) => {
    const row = product.code === "arvoos" ? null : productRows.get(product.code);
    /* ArvoOS'un tutarına ek koltuklar DAHİL: düğmede yazan rakam ile
       PayTR'ye giden rakam aynı olmalı (lib/license-checkout aynı hesabı
       bağlantıyı açarken yeniden yapıyor). */
    const fee = Number((product.code === "arvoos" ? license?.monthly_fee : row?.monthly_fee) ?? 0)
      + (product.code === "arvoos" ? ekUcret : 0);
    /*
      ÜCRET KENDİ BİRİMİNDE (28.11.2026). `formatTry` her tutarı ₺ ile
      yazıyordu: ArvoLab'ı USD satın alan kurumun kartında "₺29,80"
      görünüyordu — ölçüldü, ilk USD satın alma akışı. Birim lisans
      satırından geliyor; yazılmamışsa TRY.
    */
    const feeBirimi = paraBirimiCoz((product.code === "arvoos" ? license?.para_birimi : row?.para_birimi) ?? "TRY") ?? "TRY";
    /*
      Durum ve bitiş lib/abonelik-donemi'nden (OS-05): denemede bitiş
      trial_ends_at, diğerlerinde current_period_end (platform yenileme
      takviminin kuralı). Eskiden yalnızca current_period_end okunuyor,
      deneme sürecindeki kurumda "—" çıkıyordu; ArvoOS lisans satırı hiç
      yoksa da durum "Deneme" varsayılıyordu. Satır yoksa durum null:
      "bilinmiyor" diye yazılır, uydurulmaz.
    */
    const durum: string | null = product.code === "arvoos" ? (license?.license_status ?? null) : (row?.status ?? "inactive");
    const kaynak = product.code === "arvoos" ? license : row;
    return {
      ...product,
      fee,
      feeBirimi,
      feeYazisi: paraYaz(paraTutari(fee, feeBirimi)),
      status: durum,
      donem: abonelikDonemi({ durum, donemSonu: kaynak?.current_period_end ?? null, denemeSonu: kaynak?.trial_ends_at ?? null }),
      /* ArvoOS, ArvoLab ve ArvoCal her zaman (13.12.2026, USD kataloğunun üç ürünü): abone olunmayan ürün
         "Abonelik yok" diye görünür ve karşılaştırmaya götürür. Eskiden ücreti girilmemiş ek ürün hiç
         gösterilmiyordu; ArvoARC (satıştan kalktı) hâlâ o kuralla. */
      visible: product.code !== "arc" || fee > 0 || Boolean(row),
      abone: product.code === "arvoos" ? Boolean(license) : Boolean(row),
    };
  }).filter((product) => product.visible);

  /*
    ArvoLab asistan kredisi bu sayfada YOK (28.10.2026, kurum sahibinin
    kararı): ArvoOS'ta yalnızca abonelik ve faturalama. Kurumun kredisini
    ArvoLab'daki kurum yöneticisi ArvoLab'ın "Abonelik ve kredi" ekranından
    alıyor (köprü: org_credit_checkout). Kredi ödemeleri yine buradaki
    ödeme geçmişinde ve faturalarda görünür — para ArvoOS'un mağazasından geçiyor.
  */

  /*
    PROFORMA VE FATURALAR (28.10.2026). Tablolar istemciye kapalı (RLS
    yalnızca kurucuya açık): belge resmî ve kurumlar arası sızmamalı.
    Okuma servis rolüyle, kurumun KENDİ kimliğiyle ve yalnızca lisans
    yönetme yetkisi olana — dekont gönderebilen kişi, ödeyecek kişi.
  */
  const admin = canSubmit ? createAdminClient() : null;
  const belgeler = admin ? await kurumBelgeleri(admin, organization.id) : null;

  /*
    KAYITLI KART VE OTOMATİK YENİLEME (28.10.2026). Özellik bayrağı açık
    değilse hiç okunmuyor (lib/paytr-kart-akisi). Son kartla ödeme
    denemesi de okunuyor: müşteri PayTR'den döndüğünde sonucu ve
    başarısızlığın nedenini görsün — neden adrese yazılmıyor, kayıttan.
  */
  const kartAcik = kartSaklamaAcik() && Boolean(admin) && platformId !== organization.id;
  type KayitliKart = { id: string; son4: string; banka: string | null; sema: string | null; son_kullanma_ay: string | null; son_kullanma_yil: string | null };
  type Yenileme = { product: string; aktif: boolean; kart_id: string; son_hata: string | null; onay_at: string };
  let kartlar: KayitliKart[] = [];
  let yenilemeler: Yenileme[] = [];
  let sonDeneme: { durum: string; hata_mesaji: string | null } | null = null;
  if (kartAcik && admin) {
    const [k, y, d] = await Promise.all([
      admin.from("paytr_kayitli_kartlar").select("id,son4,banka,sema,son_kullanma_ay,son_kullanma_yil").eq("organization_id", organization.id).order("created_at", { ascending: false }),
      admin.from("paytr_otomatik_yenileme").select("product,aktif,kart_id,son_hata,onay_at").eq("organization_id", organization.id),
      params.kart
        ? admin.from("paytr_kart_islemleri").select("durum,hata_mesaji,payment_links!inner(payer_organization_id)").eq("payment_links.payer_organization_id", organization.id).order("created_at", { ascending: false }).limit(1).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    const kartHatasi = k.error ?? y.error ?? d.error;
    if (kartHatasi) throw new Error("Kayıtlı kart bilgileri okunamadı: " + kartHatasi.message);
    kartlar = (k.data ?? []) as KayitliKart[];
    yenilemeler = (y.data ?? []) as Yenileme[];
    sonDeneme = d.data as { durum: string; hata_mesaji: string | null } | null;
  }
  const bugun = todayInIstanbul();

  /*
    ABONELİK VE FATURALAMA DÜZENİ. 28.10.2026'da ArvoLab'ın "Abonelik ve
    kredi" iskeletine geçti; 29.10.2026'da (kurum sahibinin isteği)
    personel sayfasının diliyle yenilendi: üstte özet şeridi, solda ürün
    kartları (aylık tutar büyük, dönem sonuna kalan gün renkli), sağda
    sekmeli kart — Faturalar, Ödemeler, Kart, Havale/EFT. Eskiden havale
    ve dekont formu sayfanın en altında ayrı iki kutuydu ve kartla
    ödemeyen müşteri onları kaydırarak arıyordu; sağ sütunun kendisi de
    üç başlığı alt alta dizip uzuyordu.
  */
  /* Otomatik yenileme kapalıyken (29.10.2026) eski bir "aktif" satır
     çekim yapılacakmış gibi gösterilmez; iş hiçbir karttan çekmiyor. */
  const yenilemeAcik = otomatikYenilemeAcik();
  const aktifYenilemeler = yenilemeAcik ? yenilemeler.filter((y) => y.aktif) : [];
  const disari = platformId === organization.id;
  const kalanGun = (bitis: string | null) => (bitis ? gunFarki(bugun, turkiyeGunu(bitis)) : null);
  const durumAdi = (durum: string | null) => (durum === null ? "Bilinmiyor" : productLicenseLabels[durum] ?? durum);
  const kalanYazisi = (gun: number | null) => gun === null ? null : gun < 0 ? `${-gun} gün gecikti` : gun === 0 ? "bugün bitiyor" : `${gun} gün kaldı`;
  const kalanTonu = (gun: number | null) => gun === null ? "neutral" : gun < 0 ? "danger" : gun <= 7 ? "warning" : "success";
  const acikAbonelikler = subscriptions.filter((p) => p.status !== null && ["active", "trialing", "past_due"].includes(p.status));
  // Sol karttaki ortak notlar için (14.12.2026): eskiden bu cümleler her ürün kartında ayrı ayrı yazıyordu.
  const aboneOlunan = subscriptions.filter((p) => p.abone);
  const kartlaOdenemeyen = canSubmit && !disari && !storeReady ? aboneOlunan.filter((p) => p.fee > 0) : [];
  const ucretsiz = canSubmit && !disari ? aboneOlunan.filter((p) => !(p.fee > 0)) : [];
  // Tutar ve tarihler bellekteki ürün listesinden (en çok dört ürün); sınırlı bir sorgudan değil.
  /* BİRİM BİRİM: bir kurumun ArvoOS'u TRY, ArvoLab'ı USD olabilir;
     ikisini toplamak "₺x" diye yanlış bir rakam üretiyordu. */
  const aylikToplam = topla(acikAbonelikler.filter((p2) => p2.fee > 0).map((p2) => paraTutari(p2.fee, p2.feeBirimi)));
  /* Özet, kartlarla aynı türetilmiş tarihlerden ve yalnızca açık aboneliklerden (OS-05):
     eskiden iptal/kapalı bir ürünün eski dönem sonu "en yakın" diye çıkabiliyordu. */
  const enYakin = enYakinBitis(subscriptions.map((p) => ({ ...p, durum: p.status })));
  const enYakinGun = kalanGun(enYakin?.donem.tarih ?? null);
  const bekleyenProforma = belgeler ? belgeler.proformalar.filter((pr) => proformaGorunumu(pr.durum, pr.gecerlilikTarihi, bugun) === "bekliyor").length : 0;
  const kartSekmesi = kartAcik && Boolean(canSubmit);
  /* TL ve USD AYRI (13.12.2026): iki birimi tek rakamda toplamak yok; her biri kendi satırında. */
  const tlToplam = aylikToplam.filter((t) => t.paraBirimi === "TRY");
  const usdToplam = aylikToplam.filter((t) => t.paraBirimi === "USD");
  const bekleyenOdeme = acikIstek
    ? paraYaz(acikIstek.beklenen_tutar !== null
      ? paraTutari(Number(acikIstek.beklenen_tutar), paraBirimiCoz(acikIstek.beklenen_para_birimi) ?? "TRY")
      : paraTutari(Number(acikIstek.amount), paraBirimiCoz(acikIstek.currency) ?? "TRY"))
    : null;
  /* Ürün başına mevcut paket yazısı: kartlarda, karşılaştırmada ve teklif çekmecesinde aynı cümle. */
  const paketYazisi = (p: (typeof subscriptions)[number]) => !p.abone ? null
    : p.code === "arvoos" ? `${paketAdi(license?.plan_code ?? organization.plan_code)}${p.fee > 0 ? ` · ${paraYaz(paraTutari(Number(license?.monthly_fee ?? 0), p.feeBirimi))} / ay` : ""}`
    : p.fee > 0 ? `${p.feeYazisi} / ay` : "Ücret belirlenmedi";
  const mevcutPaketler = Object.fromEntries(subscriptions.map((p) => [p.code, paketYazisi(p)]).filter((x): x is [string, string] => Boolean(x[1])));
  /* Sağ kartın ürünleri: abonelik durumu ve USD kataloğundaki paket karşılığı (yalnızca ArvoOS'ta bilinir). */
  const paketUrunleri: PaketUrunu[] = USD_URUNLER.map((kod) => {
    const p = subscriptions.find((x) => x.code === kod);
    const abone = Boolean(p?.abone);
    const planKodu = license?.plan_code ?? organization.plan_code;
    const mevcut = abone ? mevcutUsdPaketi(kod, planKodu) : null;
    // ArvoOS'ta mevcut paketin ADI sol karttaki gibi kendi TL paketinden ("Özel kurum"); USD karşılığı yalnız varsa kullanılır.
    const mevcutAd = abone && kod === "arvoos" ? paketAdi(planKodu) : null;
    const durum = !p || !abone ? "Abone değil"
      : `${mevcutAd ?? (mevcut ? PAKET_ADI[mevcut] : "Abone")} · ${durumAdi(p.status)}${p.feeBirimi === "TRY" ? " · TL" : ""}`;
    return { kod, ad: p?.name ?? productName(kod), rozet: p?.badge ?? kod.slice(0, 2).toUpperCase(), abone, durum, mevcut, mevcutAd };
  });
  const paketBedeli = Number(license?.monthly_fee ?? 0);
  const arvoosBirimi = paraBirimiCoz(license?.para_birimi ?? "TRY") ?? "TRY";
  const sekmeler = [
    ...(belgeler ? [bekleyenProforma ? `Faturalar ve Proformalar · ${bekleyenProforma}` : "Faturalar ve Proformalar"] : []),
    "Ödemeler",
    ...(kartSekmesi ? ["Kart ve yenileme"] : []),
    "Havale / EFT",
  ];
  const baslangicSekmesi = params.submitted === "1" ? sekmeler.length - 1 : 0;

  /*
    13.12.2026: sayfa sabit yükseklikli liste düzeninden (liste-sayfa) çıktı. Altına paket karşılaştırması,
    teklif alanı ve teklif talepleri eklendi; sabit yükseklikte bunlar kartın içinde kayan ikinci bir alana
    sıkışıyordu. Sayfa artık kendisi kayıyor.
  */
  return <main className="talep cari abk">
    <header className="talep-bas">
      <div className="talep-bas-metin">
        <small className="panel-kicker">FİNANS · ABONELİK</small>
        <h1>Abonelik ve Faturalama</h1>
        <p className="ek-alt">{organization.display_name || organization.name} · {acikAbonelikler.length} aktif abonelik</p>
      </div>
      <div className="talep-bas-eylem">
        {license ? (
          <span className="status-pill" data-tone={["active", "trialing"].includes(license.license_status) ? "success" : "warning"}>{durumAdi(license.license_status)}</span>
        ) : <span className="status-pill" data-tone="neutral" title="Lisans kaydı bulunamadı">Lisans durumu bilinmiyor</span>}
      </div>
    </header>

    {params.kart === "tamam" ? <div className="team-notice">{sonDeneme?.durum === "basarili" ? "Ödemeniz alındı; lisansınız uzatıldı." : "Ödemeniz işleniyor. Banka onayı geldiğinde lisansınız otomatik olarak uzar; bu sayfayı birkaç saniye sonra yenileyebilirsiniz."}</div> : null}
    {params.kart === "hata" ? <div className="team-notice" data-tone="danger">Ödeme tamamlanamadı{sonDeneme?.hata_mesaji ? `: ${sonDeneme.hata_mesaji}` : ". Kart bilgilerinizi kontrol edip yeniden deneyin ya da havale/EFT ile ödeyin."}</div> : null}
    {params.submitted === "1" ? <div className="team-notice">Dekontunuz alındı. Kurucu onayından sonra lisansınız otomatik etkinleştirilecek.</div> : null}

    {/*
      İKİ ANA KART (14.12.2026, kurum sahibinin isteği): solda Faturalama ve
      Ödeme (özet, abonelikler, faturalar, ödemeler, kart, havale), sağda
      Abonelik ve Paketler (ürün seç → o ürünün paketleri). Eskiden özet
      şeridi, abonelik kartları ve sekmeli faturalama yan yana, dokuz paketlik
      karşılaştırma ise sayfanın altındaydı: 1440×900'de ilk ekranda tek bir
      paket ya da satın alma düğmesi görünmüyordu. Telefonda kartlar alt alta.
    */}
    <div className="abk-ana">
      <section className="panel-card abk-kart abk-fatura" aria-labelledby="abk-fatura-baslik">
        <header className="phr-bas abk-bas">
          <h2 id="abk-fatura-baslik">Faturalama ve Ödeme</h2>
          <small>{kartAcik && yenilemeAcik ? "kartla ya da havaleyle · otomatik yenileme isteğe bağlı" : "kartla ya da havaleyle"}</small>
        </header>
        <dl className="abk-ozet-izgara" aria-label="Abonelik özeti">
          {/* Aktif ürünler, en yakın yenileme, kullanıcı kotası, bekleyen ödeme; dönem ücretleri TL ve USD AYRI (13.12.2026). */}
          <div><dt>Aktif ürünler</dt><dd>{acikAbonelikler.length}<small>{acikAbonelikler.length ? acikAbonelikler.map((p) => p.name).join(" · ") : "Açık abonelik yok"}</small></dd></div>
          <div><dt>En yakın yenileme</dt><dd data-ton={kalanTonu(enYakinGun)}>{enYakin?.donem.tarih
            ? <>{istanbulDateTime(enYakin.donem.tarih, { dateStyle: "medium" })}<small>{enYakin.name} · {enYakin.donem.etiket.toLocaleLowerCase("tr")}</small></>
            : <small>{acikAbonelikler.length ? "Bitiş tarihi kayıtlı değil" : "Açık abonelik yok"}</small>}</dd></div>
          <div><dt>Kullanıcı kotası</dt><dd>{dahilLimit ? `${sayi(uyeSayisi)} / ${sayi(dahilLimit)}` : sayi(uyeSayisi)}<small>{ekKoltuk > 0 ? `${sayi(ekKoltuk)} ek kullanıcı` : "ArvoOS · etkin / dahil"}</small></dd></div>
          <div><dt>Bekleyen ödeme</dt><dd data-ton={bekleyenOdeme ? "warning" : undefined}>{bekleyenOdeme ?? "Yok"}<small>{acikIstek ? "Havale / EFT isteği açık" : bekleyenProforma ? `${bekleyenProforma} proforma bekliyor` : "Açık ödeme isteği yok"}</small></dd></div>
          <div><dt>Aylık · TL</dt><dd>{tlToplam.length ? toplamYaz(tlToplam) : "—"}</dd></div>
          <div><dt>Aylık · USD</dt><dd>{usdToplam.length ? toplamYaz(usdToplam) : "—"}</dd></div>
          {kartSekmesi && yenilemeAcik ? <div><dt>Otomatik yenileme</dt><dd data-ton={aktifYenilemeler.length ? "success" : undefined}>{aktifYenilemeler.length ? `${aktifYenilemeler.length} açık` : "Kapalı"}</dd></div> : null}
        </dl>
        <h3 className="abk-alt">Aboneliklerim <small className="pu-sayi">{subscriptions.filter((p) => p.abone).length}</small></h3>
        <ul className="abk-urunler">
          {/*
            KOMPAKT DÜZEN (14.12.2026): abone olunan ürünler önce ve kart
            olarak; abone olunmayanlar tek satır (rozet · ad · "Abone değil" ·
            Paketler). Eskiden her biri ayrı bir kart ve iki satırlık aynı
            açıklamayı taşıyordu; ArvoOS'tan sonra ekran iki boş kartla uzuyordu.
          */}
          {/* Abone olunmayan ürün burada yok: sağdaki Abonelik ve Paketler kartında "Abone değil" olarak seçilir (14.12.2026). */}
          {subscriptions.filter((p) => p.abone).map((product) => {
            const yenileme = aktifYenilemeler.find((y) => y.product === product.code);
            const yenilemeKarti = yenileme ? kartlar.find((k) => k.id === yenileme.kart_id) : null;
            const acik = product.status !== null && ["active", "trialing"].includes(product.status);
            const gun = kalanGun(product.donem.tarih);
            /*
              TEK SATIR ÖZET (14.12.2026, iki ana kart): ad, paket, dönem sonu,
              kalan gün, tutar ve durum aynı satırda. Eskiden ayrı bir fiyat
              kutusu, TL notu, kota satırı ve "kartla ödeme kullanılamıyor"
              cümlesi her ürünü ~260 px'e çıkarıyordu; sol kart 1440×900'de
              ekranın iki katıydı. Kota zaten özet ızgarasında; ortak notlar
              listenin altında BİR kez yazılıyor.
            */
            return <li key={product.code} className="abk-urun" data-urun={product.code}>
              <div className="abk-urun-bas">
                <span className="abk-rozet" aria-hidden="true">{product.badge}</span>
                <div>
                  <b>{product.name}</b>
                  <small>
                    {product.code === "arvoos" ? `${paketAdi(license?.plan_code ?? organization.plan_code)} paketi` : product.description}
                    {product.donem.tarih ? ` · ${product.donem.etiket} ${istanbulDateTime(product.donem.tarih, { dateStyle: "medium" })}` : ""}
                  </small>
                </div>
                <span className="abk-urun-tutar">
                  <b>{product.fee > 0 ? product.feeYazisi : "—"}</b>
                  <small>{product.fee > 0 ? "aylık" : "ücret belirlenmedi"}</small>
                </span>
                <span className="abk-urun-durum">
                  <span className="status-pill" data-tone={acik ? "success" : product.status === "past_due" ? "warning" : "neutral"}>{durumAdi(product.status)}</span>
                  {product.donem.tarih ? <em data-tone={kalanTonu(gun)}>{kalanYazisi(gun)}</em> : null}
                </span>
              </div>
              {/* Tarih yoksa yalnızca "—" değil, bilinen neden (OS-05). */}
              {product.donem.aciklama ? <p className="abk-satir-not" data-tone={product.donem.bilinmiyor ? "warning" : undefined}>{product.donem.aciklama}</p> : null}
              {product.code === "arvoos" && ekKoltuk > 0 ? (
                <p className="abk-satir-not">{sayi(ekKoltuk)} ek kullanıcı × {formatTry(Number(license?.extra_user_fee ?? 0))} tutara dahil</p>
              ) : null}
              {yenileme ? <p className="abk-not" data-tone={yenileme.son_hata ? "warning" : "success"}>
                Otomatik yenileme açık · {yenilemeKarti ? `•••• ${yenilemeKarti.son4}` : "kayıtlı kart"}{yenileme.son_hata ? ` · son deneme başarısız: ${yenileme.son_hata}` : " · her çekimden 3 gün önce bildirim gelir"}
              </p> : null}
              {canSubmit && !disari ? (
                /* Hangi ürünün kartla ödenebildiği tek yerde
                   (lib/products · KARTLA_ODENEBILEN); burada ayrıca
                   `!== "arc"` yazmak, iki listenin sessizce sapmasıydı. */
                kartAcik && storeReady && product.fee > 0 && KARTLA_ODENEBILEN.includes(product.code) ? (
                  <form action={kartlaOdemeyeBasla} className="abk-eylem">
                    <input type="hidden" name="product" value={product.code} />
                    <button className="panel-primary" type="submit">Kartla öde · {product.feeYazisi}</button>
                    <small>{yenileme ? "Şimdi öderseniz dönem uzar; otomatik yenileme sonraki dönemde devam eder." : yenilemeAcik ? "Dilerseniz kartınızı kaydedip otomatik yenilemeyi seçebilirsiniz." : "Ödemeyi bankanızın 3D Secure ekranında onaylarsınız; kartınızdan otomatik çekim yapılmaz."}</small>
                  </form>
                ) : storeReady && product.fee > 0 ? (
                  <form action={payLicenseWithCard} className="abk-eylem">
                    <input type="hidden" name="product" value={product.code} />
                    <button className="panel-primary" type="submit">Kartla öde · {product.feeYazisi}</button>
                    <small>Güvenli PayTR ödeme sayfasına yönlendirilirsiniz. {ODEME_UZAMA_KURALI}</small>
                  </form>
                ) : null
              ) : null}
            </li>;
          })}
        </ul>
        {subscriptions.every((p) => !p.abone) ? <p className="pu-bos">Henüz aboneliğiniz yok. Sağdaki kartta ürün ve paket seçin.</p> : null}
        {/* Ürün başına tekrar eden cümleler burada bir kez (14.12.2026). Mevcut TL abonelik USD kataloğuna OTOMATİK geçmez (13.12.2026, kurum sahibinin kararı). */}
        {aboneOlunan.some((p) => p.feeBirimi === "TRY" && p.fee > 0) || kartlaOdenemeyen.length || ucretsiz.length ? (
          <p className="abk-ortak-not">
            {aboneOlunan.some((p) => p.feeBirimi === "TRY" && p.fee > 0) ? "TL abonelikler kendi fiyatı, dönemi ve kullanıcı kotasıyla sürer; yeni USD fiyatları otomatik uygulanmaz." : ""}
            {kartlaOdenemeyen.length ? ` Kartla ödeme şu an kullanılamıyor; Havale / EFT sekmesinden ödeyebilirsiniz.` : ""}
            {ucretsiz.length ? ` ${ucretsiz.map((p) => p.name).join(", ")} için aylık ücret henüz belirlenmedi; ArvoOS ile iletişime geçin.` : ""}
          </p>
        ) : null}
        {/*
          ÖDEME ÖZETİ (13.12.2026): ArvoOS'un dönem tutarı satır satır — paket bedeli, ek kullanıcı, kurulum.
          Eskiden ek koltuk ücreti ürün kartındaki tek rakama gömülüydü (lib/license-checkout aynı toplamı çekiyor).
        */}
        {license ? (
          /* Kapalı gelir, özet satırında dönem toplamı (14.12.2026): dört satırlık döküm sol kartı ilk ekrandan taşırıyordu. */
          <details className="abk-ozet" aria-label="Ödeme özeti">
            <summary className="abk-alt">Ödeme özeti · ArvoOS · aylık<b>{paraYaz(paraTutari(paketBedeli + ekUcret, arvoosBirimi))}</b></summary>
            <dl>
              <div><dt>Paket bedeli <small>{paketAdi(license.plan_code)}</small></dt><dd>{paketBedeli > 0 ? paraYaz(paraTutari(paketBedeli, arvoosBirimi)) : "Belirlenmedi"}</dd></div>
              <div><dt>Ek kullanıcı <small>{ekKoltuk > 0 ? `${sayi(ekKoltuk)} × ${paraYaz(paraTutari(Number(license.extra_user_fee ?? 0), arvoosBirimi))}` : `${dahilLimit ? sayi(dahilLimit) : "—"} kullanıcı dahil`}</small></dt><dd>{paraYaz(paraTutari(ekUcret, arvoosBirimi))}</dd></div>
              <div><dt>Kurulum <small>bu dönemde kurulum kalemi yok</small></dt><dd>{paraYaz(paraTutari(0, arvoosBirimi))}</dd></div>
              <div className="abk-ozet-toplam"><dt>Dönem toplamı</dt><dd>{paraYaz(paraTutari(paketBedeli + ekUcret, arvoosBirimi))}</dd></div>
            </dl>
          </details>
        ) : null}
        {dahilLimit && ekKoltuk === 0 && uyeSayisi >= dahilLimit ? (
          <p className="ek-not">Dahil kullanıcı hakkınız dolu. Yeni kullanıcı davet edebilirsiniz; her biri aylık {formatTry(Number(license?.extra_user_fee ?? 0))} olarak faturanıza eklenir (en çok {sayi(Number(license?.extra_user_cap ?? 0))} ek kullanıcı).</p>
        ) : null}
        {subscriptions.some((p) => p.code === "arvolab") ? <p className="ek-not">ArvoLab asistan kredisi ArvoLab&apos;da alınır; kredi ödemeleri Ödemeler sekmesinde görünür.</p> : null}

      <TalepAkis kimlik="abonelik" sinif="abk-sekmeler" standart etiket="Faturalama" sekmeler={sekmeler} baslangic={baslangicSekmesi}>
        {belgeler ? (
          <div className="abk-panel">
            {belgeler.proformalar.length || belgeler.faturalar.length ? <ul className="pu-liste abk-belgeler">
              {belgeler.proformalar.map((p) => {
                const durum = proformaGorunumu(p.durum, p.gecerlilikTarihi, bugun);
                return <li key={p.id}>
                  <Link href={`/panel/billing/proforma/${p.id}`}>
                    <span className="abk-belge-tur" data-tur="proforma" aria-hidden="true">PF</span>
                    <span className="pu-govde"><b>Proforma {p.no} · {productName(p.urun)}</b><small>Geçerlilik {istanbulDateTime(`${p.gecerlilikTarihi}T12:00:00Z`, { dateStyle: "medium" })}</small></span>
                    <span className="abk-tutar"><strong>{formatTry(p.toplam)}</strong><span className="status-pill" data-tone={durum === "odendi" ? "success" : durum === "bekliyor" ? "warning" : "neutral"}>{PROFORMA_DURUM_ADI[durum]}</span></span>
                  </Link>
                </li>;
              })}
              {belgeler.faturalar.map((f) => <li key={`${f.no}-${f.tarih}`}>
                {f.url ? <a href={f.url} target="_blank" rel="noreferrer">
                  <span className="abk-belge-tur" data-tur="fatura" aria-hidden="true">FT</span>
                  <span className="pu-govde"><b>Fatura {f.no} · {productName(f.urun)}</b><small>{istanbulDateTime(`${f.tarih}T12:00:00Z`, { dateStyle: "medium" })} · PDF</small></span>
                  <span className="abk-tutar"><strong>{formatTry(f.tutar)}</strong></span>
                </a> : <span className="abk-satir-ici">
                  <span className="abk-belge-tur" data-tur="fatura" aria-hidden="true">FT</span>
                  <span className="pu-govde"><b>Fatura {f.no} · {productName(f.urun)}</b><small>{istanbulDateTime(`${f.tarih}T12:00:00Z`, { dateStyle: "medium" })} · bağlantı üretilemedi</small></span>
                  <span className="abk-tutar"><strong>{formatTry(f.tutar)}</strong></span>
                </span>}
              </li>)}
            </ul> : <p className="pu-bos">Henüz proforma ya da fatura yok. Kesilen belgeler burada görünür.</p>}
          </div>
        ) : null}

        <div className="abk-panel">
          {payments?.length ? <ul className="pu-liste">
            {payments.map((payment) => <li key={payment.id}>
              <span className="abk-satir-ici">
                <span className="abk-belge-tur" data-tur="odeme" aria-hidden="true">₺</span>
                <span className="pu-govde"><b>{productName(payment.product ?? "arvoos")}</b><small>{istanbulDateTime(payment.created_at)}{payment.reference_no ? ` · ${payment.reference_no}` : ""}{payment.review_note ? ` · ${payment.review_note}` : ""}</small></span>
                {/* Tutar KENDİ biriminde: TRY ve USD ödemeler aynı listede
                    duruyor ve `formatTry` hepsini ₺ diye yazıyordu. */}
                <span className="abk-tutar"><strong>{paraYaz(paraTutari(Number(payment.amount), paraBirimiCoz(payment.currency) ?? "TRY"))}</strong><span className="status-pill" data-tone={ODEME_TONU[payment.status] ?? "neutral"}>{ODEME_DURUMU[payment.status] ?? payment.status}</span></span>
              </span>
            </li>)}
          </ul> : <p className="pu-bos">Henüz ödeme bulunmuyor.</p>}
          {payments && payments.length >= 20 ? <p className="ek-not">Son 20 ödeme gösteriliyor.</p> : null}
        </div>

        {kartSekmesi ? (
          <div className="abk-panel">
            {aktifYenilemeler.length || kartlar.length ? <ul className="pu-liste">
              {aktifYenilemeler.map((y) => {
                const kart = kartlar.find((k) => k.id === y.kart_id);
                return <li key={y.product}>
                  <span className="abk-satir-ici">
                    <span className="abk-belge-tur" data-tur="yenileme" aria-hidden="true">↻</span>
                    <span className="pu-govde"><b>{productName(y.product)} · {kart ? `•••• ${kart.son4}` : "kart"} ile otomatik yenileniyor</b>
                      <small>Onay {istanbulDateTime(y.onay_at, { dateStyle: "short", timeStyle: "short" })}{y.son_hata ? ` · Son deneme başarısız: ${y.son_hata}` : ""}</small></span>
                    <form action={otomatikYenilemeyiKapat}><input type="hidden" name="product" value={y.product} /><button className="panel-secondary" type="submit">Kapat</button></form>
                  </span>
                </li>;
              })}
              {kartlar.map((k) => <li key={k.id}>
                <span className="abk-satir-ici">
                  <span className="abk-belge-tur" data-tur="kart" aria-hidden="true">••</span>
                  <span className="pu-govde"><b>{k.sema ?? "Kart"} •••• {k.son4}</b><small>{[k.banka, k.son_kullanma_ay && k.son_kullanma_yil ? `son kullanma ${k.son_kullanma_ay.padStart(2, "0")}/${k.son_kullanma_yil}` : null].filter(Boolean).join(" · ")}</small></span>
                  <form action={kayitliKartiKaldir}><input type="hidden" name="kart_id" value={k.id} /><button className="panel-secondary" type="submit">Kartı sil</button></form>
                </span>
              </li>)}
            </ul> : yenilemeAcik
              ? <p className="pu-bos">Kayıtlı kartınız yok. Kartla öderken &quot;Kartımı kaydet&quot; seçeneğini işaretlerseniz aboneliğiniz her dönem otomatik yenilenir; istediğiniz zaman buradan kapatabilirsiniz.</p>
              : <p className="pu-bos">Kayıtlı kartınız yok. Her dönemin ödemesi ayrı ayrı, bankanızın 3D Secure onayıyla alınır; kartınızdan otomatik çekim yapılmaz.</p>}
            <p className="ek-not">{yenilemeAcik
              ? "Kart bilgileriniz bizde tutulmaz; PayTR'nin güvenli kasasında saklanır. Onayınız olmadan çekim yapılmaz ve her çekimden 3 gün önce bildirim gelir."
              : "Kart bilgileriniz bizde tutulmaz; ödeme PayTR'nin güvenli sayfasında, bankanızın onayıyla yapılır."}</p>
          </div>
        ) : null}

        <div className="abk-panel">
          <h3 className="abk-alt">Banka hesapları</h3>
          {(bankAccounts ?? []).length ? <ul className="pu-liste">
            {(bankAccounts ?? []).map((account) => <li key={account.id}>
              <span className="abk-satir-ici">
                {/* İşaret hesabın KENDİ birimi (28.11.2026): USD hesabın
                    yanında da ₺ yazıyordu. */}
                <span className="abk-belge-tur" data-tur="banka" aria-hidden="true">{paraIsareti(paraBirimiCoz(account.currency) ?? "TRY")}</span>
                <span className="pu-govde"><b>{account.bank_name}</b><small>{account.account_holder ?? "Hesap sahibi"} · {account.currency ?? "TRY"}</small></span>
                <code className="abk-iban">{formatIban(account.iban)}</code>
              </span>
            </li>)}
          </ul> : <p className="pu-bos">Tanımlı banka hesabı yok; kartla ödeyin ya da ArvoOS ile iletişime geçin.</p>}
          <p className="ek-not">Açıklama alanına kurum adınızı ve ürün adını (ya da proforma numarasını) yazın. Ödemeden sonra dekontu aşağıdan gönderin.</p>
          {/*
            SATIN ALMA İKİ ADIM (28.11.2026).

            Eskiden tek adım vardı: müşteri tutarı KENDİSİ yazıp dekontu
            gönderiyordu. "Beklenen tutar" diye bir kayıt yoktu; kurucunun
            onay ekranındaki karşılaştırma o anki fiyattan yeniden
            hesaplanıyordu, yani arada bir zam yayımlanırsa karşılaştırılan
            rakam müşterinin gördüğü rakam olmuyordu. Üstelik para birimi
            yalnızca seçilen hesaptan türüyordu: neye karşı doğru olduğu
            sorulamıyordu.

            1. ÖDEME İSTEĞİ: müşteri ürün ve basamak seçiyor, SUNUCU
               yayımlanmış fiyattan tutarı ve para birimini hesaplayıp
               isteğe yazıyor. Beklenti veritabanında kilitli.
            2. DEKONT: açık isteğe bağlanıyor; banka hesabının birimi
               isteğin birimiyle karşılaştırılıyor.
          */}
          <h3 className="abk-alt">Ödeme isteği</h3>
          {acikIstek ? (
            <div className="abk-istek">
              <p>
                <b>{productName(acikIstek.product as Parameters<typeof productName>[0])}</b>
                {/* Konsolun `plt-mono` sınıfı bu rotaya yüklenmiyor (check:css);
    basamak kodu için düz `code` yeterli. */}
                {acikIstek.fiyat_basamagi ? <> · <code>{acikIstek.fiyat_basamagi}</code></> : null}
              </p>
              <p className="abk-istek-tutar">
                <strong>{acikIstek.beklenen_tutar !== null
                  ? paraYaz(paraTutari(Number(acikIstek.beklenen_tutar), paraBirimiCoz(acikIstek.beklenen_para_birimi) ?? "TRY"))
                  : paraYaz(paraTutari(Number(acikIstek.amount), paraBirimiCoz(acikIstek.currency) ?? "TRY"))}</strong>
                {Number(acikIstek.beklenen_adet ?? 1) > 1 ? <small>{sayi(Number(acikIstek.beklenen_adet))} kullanıcı</small> : null}
              </p>
              <p className="ek-not">
                Bu tutar ve para birimi isteğin açıldığı andaki yayımlanmış fiyattan hesaplandı ve <b>sabit</b>:
                fiyat sonradan değişse de bu isteğin karşılığı değişmez. Ödemeyi{" "}
                <b>{paraBirimiCoz(acikIstek.beklenen_para_birimi) ?? "TRY"}</b> hesabına yapın.
              </p>
              <form action={odemeIstegiIptal}>
                <input type="hidden" name="istek_id" value={acikIstek.id} />
                <button className="panel-secondary" type="submit">İsteği iptal et</button>
              </form>
            </div>
          ) : canSubmit ? (
            <form className="panel-form kayit-formu" action={odemeIstegiAc}>
              <label><span>Ürün<b className="req" aria-hidden="true">*</b></span>
                <select name="product" defaultValue="arvoos" required>
                  {satinAlinabilir.map((product) => <option key={product.code} value={product.code}>{product.name}</option>)}
                </select>
              </label>
              {/* Basamaklar bütün ürünler için tek listede: sunucu seçilen
                  ürünle eşleşmeyen basamağı reddediyor. */}
              <label><span>Fiyat basamağı<b className="req" aria-hidden="true">*</b></span>
                <select name="basamak" required defaultValue="">
                  <option value="" disabled>Seçin</option>
                  {satinAlinabilir.flatMap((urun) => planlar(urun.code as PricedProduct).map((plan) => (
                    <option key={plan.code} value={plan.code}>{urun.name} · {plan.ad.tr}</option>
                  )))}
                </select>
              </label>
              <label>Kullanıcı sayısı<input name="adet" type="text" inputMode="numeric" defaultValue="1" placeholder="1" /></label>
              <label>Para birimi
                <select name="para_birimi" defaultValue="">
                  <option value="">Ürünün varsayılanı</option>
                  <option value="TRY">TRY</option>
                  <option value="USD">USD</option>
                </select>
              </label>
              <div className="wide panel-form-actions kayit-formu-eylem">
                <p>Tutarı sunucu hesaplar; istek açıldıktan sonra değişmez.</p>
                <button className="panel-primary" type="submit">Ödeme isteği aç</button>
              </div>
            </form>
          ) : null}

          <h3 className="abk-alt">Dekont gönder</h3>
          {!canSubmit ? null : !acikIstek ? (
            <p className="ek-not">Önce bir ödeme isteği açın: dekont her zaman bir isteğe bağlanır, böylece hangi fiyattan satın alındığı kayıtta durur.</p>
          ) : (
            <form className="panel-form kayit-formu" action={submitBankTransferPayment}>
              {/* Ürün, basamak ve beklenen tutar FORMDAN GELMİYOR: açık
                  isteğin içinde ve müşteri bu adımda değiştiremiyor. */}
              <input type="hidden" name="istek_id" value={acikIstek.id} />
              <label className="wide"><span>Banka hesabı<b className="req" aria-hidden="true">*</b></span>
                <select name="bank_account_id" required>
                  {(bankAccounts ?? [])
                    .filter((account) => !acikIstek.beklenen_para_birimi
                      || (account.currency ?? "TRY") === acikIstek.beklenen_para_birimi)
                    .map((account) => <option key={account.id} value={account.id}>{account.bank_name} · {account.currency ?? "TRY"} · {formatIban(account.iban)}</option>)}
                </select>
              </label>
              {/* Birimi uymayan hesap listede YOK, ama sunucu yine de
                  karşılaştırıyor: liste bir kolaylık, kural değil. */}
              <label><span>Yatırdığınız tutar<b className="req" aria-hidden="true">*</b></span>
                <input name="amount" inputMode="decimal" required
                  defaultValue={acikIstek.beklenen_tutar !== null ? liraYazisi(Number(acikIstek.beklenen_tutar)) : ""} />
              </label>
              <label>İşlem / referans no<input name="reference_no" maxLength={120} placeholder="İsteğe bağlı" /></label>
              <label className="wide"><span>Dekont<b className="req" aria-hidden="true">*</b></span><input name="receipt" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required /></label>
              <label className="wide">Not<textarea name="customer_note" maxLength={1000} rows={3} placeholder="Ödemeyle ilgili açıklama" /></label>
              <div className="wide panel-form-actions kayit-formu-eylem"><p><b className="req" aria-hidden="true">*</b> zorunlu · dekont PDF, JPG, PNG veya WEBP, en fazla 10 MB</p><button className="panel-primary" type="submit">Dekontu gönder</button></div>
            </form>
          )}
          {canSubmit ? null : <p className="ek-not">Dekont gönderimi yalnızca ödeme yetkisi olan kişi (kurum sahibi ya da yetkilendirilen yönetici) tarafından yapılabilir.</p>}
        </div>
      </TalepAkis>
      </section>

      <section className="panel-card abk-kart" id="paketler" aria-labelledby="abk-paketler-baslik">
        <header className="phr-bas abk-bas">
          <h2 id="abk-paketler-baslik">Abonelik ve Paketler</h2>
          <small>ArvoOS · ArvoLab · ArvoCal · USD</small>
        </header>
        <AbonelikPaketleri yonetebilir={Boolean(canSubmit)} urunler={paketUrunleri} />
      </section>
    </div>

    <section className="panel-card abk-kart abk-genis" aria-label="Özel uyarlama">
      {/* Ek özellik ve özel uyarlama için teklif (13.12.2026); paketlerin altında, iki ana kartın dışında. */}
      <div className="abk-teklif-alani">
        <div>
          <b>Ek özellik veya özel uyarlama mı gerekiyor?</b>
          <p>Ek özellik, özel entegrasyon, veri taşıma ya da kurumunuza özel rapor ve iş akışı için teklif isteyin. Talep aboneliğinizi ya da ücretinizi değiştirmez.</p>
        </div>
        {teklifGorur ? (
          <TeklifCekmecesi
            kurum={organization.display_name || organization.name}
            paketler={mevcutPaketler}
            iletisim={[formatPersonName(kisi?.full_name) || "Kurum kullanıcısı", kisi?.email, kisi?.phone].filter(Boolean).join(" · ")}
          />
        ) : <p className="ek-not">Teklif talebini kurum sahibi ya da abonelik yönetme yetkisi olan kişi gönderebilir.</p>}
      </div>
    </section>

    {teklifGorur ? (
      <section className="panel-card abk-kart abk-genis" aria-labelledby="abk-teklifler-baslik">
        <header className="phr-bas abk-bas">
          <h2 id="abk-teklifler-baslik">Taleplerim <small className="pu-sayi">{teklifler.length}</small></h2>
          <small>Talep alındı → İnceleniyor → Teklif hazır</small>
        </header>
        {teklifler.length ? <ul className="abk-teklifler">
          {teklifler.map((t) => {
            const durum = teklifDurumu(t.status);
            const konu = konudanOku(t.subject);
            const satin = satinAlmaKonusundanOku(t.subject);
            const sira = TEKLIF_ADIMLARI.indexOf(durum);
            return <li key={t.id} className="abk-teklif" data-durum={durum} data-tur={satin ? "satin-alma" : "teklif"}>
              <div className="abk-teklif-bas">
                <code>{satin ? satinAlmaNo(t.id) : teklifNo(t.id)}</code>
                <b>{satin ? `Satın alma · ${satin.urun} ${satin.paket} · ${satin.donem}` : konu ? `Teklif · ${konu.urun} · ${konu.ihtiyac}` : t.subject}</b>
                <small>{istanbulDateTime(t.created_at, { dateStyle: "medium" })}</small>
              </div>
              {durum === "kapandi" ? <span className="status-pill" data-tone="neutral">{TEKLIF_DURUM_ADI.kapandi}</span> : (
                <ol className="abk-teklif-adimlar" aria-label={`Durum: ${TEKLIF_DURUM_ADI[durum]}`}>
                  {TEKLIF_ADIMLARI.map((a, i) => <li key={a} data-gecti={i < sira || undefined} data-simdi={i === sira || undefined} aria-current={i === sira ? "step" : undefined}>{TEKLIF_DURUM_ADI[a]}</li>)}
                </ol>
              )}
            </li>;
          })}
        </ul> : <p className="pu-bos">Henüz satın alma ya da teklif talebiniz yok. Gönderdiğiniz talepler numarasıyla burada izlenir; yazışma Destek ekranında sürer.</p>}
      </section>
    ) : null}
  </main>;
}
