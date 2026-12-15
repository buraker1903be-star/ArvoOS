import Link from "next/link";
import { headers } from "next/headers";
import { sektorAdi } from "@/lib/sektorler";
import { OZEL_ALAN_ADI_UYARISI, ozelAlanAdiAcikMi, paketAdi } from "@/lib/paket-adlari";
import { getPanelContext } from "@/lib/panel-context";
import { ORGANIZATION_LEGAL_COLUMNS } from "@/app/_components/legal/organization";
import { updateDocumentBranding, updateCustomDomain, checkCustomDomainStatus } from "./actions";
import { LegalDetailsForm } from "./legal-details-form";
import { legalDetailsFrom, validateLegalDetails } from "./legal-details";
import { StgIcon, StgLinkRow, StgReadOnly, StgSahipNotu, StgSection, StgValueRow, type StgTone } from "./settings-ui";
import { BelgeMetinleri } from "./belge-metinleri";
import { BelgeSablonlari } from "./belge-sablonlari";
import { HizmetTurleri } from "./hizmet-turleri";
import { AdimSablonlari } from "./adim-sablonlari";
import { DevirFormu } from "./devir-formu";
import { MusteriSoruSablonlari } from "./musteri-soru-sablonlari";
import { harfSimgesiAdresi } from "@/lib/kurum-simgesi";
import { saglayiciDurumlari } from "@/lib/payments/durum";
import { getWhatsappStatus } from "@/lib/whatsapp-status";
import { OdemeSaglayiciKarti, saglayiciRozeti } from "./odeme-saglayici-karti";
import { AlanAdiFormu } from "./alan-adi-formu";
import { KopyalaDugmesi } from "../accounts/kopyala-dugmesi";
import { istanbulTarihSaat } from "../posta/bicim";
import { removeWhatsappAccount, saveWhatsappAccount, verifyWhatsappAccount } from "./whatsapp-actions";
import { removePostaHesabi, savePostaHesabi } from "./posta-actions";
import { postaDurumu } from "@/lib/posta-hesabi";
import { postaGeriDonusAdresi } from "./mail/ortak";
import { arvoWhatsappKontrol } from "./whatsapp/actions";
import "../crm/kayit-detay/kayit-detay.css";
import "./settings-legal.css";
import "./settings.css";
import { AyarGenelBakis } from "./genel-bakis";
import { Panelim } from "./panelim";
import "../components/kayit-formu.css";

const integrationCodes = new Set(["banking","payments","e_invoice","billing","integrations","domains"]);
const domainStatusLabels: Record<string, string> = { pending: "Doğrulama bekleniyor", verified: "Doğrulandı", failed: "Doğrulanamadı" };
const domainStatusTones: Record<string, StgTone> = { pending: "warning", verified: "success", failed: "danger" };
// Kayıtlı renk yoksa panelin kendi vurgusu (şampanya) gösterilir. Eskiden
// varsayılan yeşildi (#183f31); rengi hiç seçilmemiş bir kurum formu
// kaydedince kuruma o yeşil yazılıyordu.
const DEFAULT_BRAND_COLOR = "#8e6d33";

/*
  AYARLAR TEK EKRANDA.

  Yedi bölüm alt alta diziliydi; sayfa birkaç ekran boyundaydı ve
  "alan adı" ya da "entegrasyonlar" için her seferinde kaydırmak
  gerekiyordu. Üstteki kısayollar da bağlantı olduğu için sayfayı
  kısaltmıyor, yalnızca içinde zıplatıyordu.

  Bölümler artık sekme: aynı adres, ?bolum= ile. Sunucuda seçiliyor,
  yani JavaScript gerekmiyor, geri tuşu ve paylaşılabilir adres
  çalışıyor — panelin başka yerlerinde süzgeçler de böyle (?kutu=,
  ?durum=).

  Yan fayda: her sekme YALNIZCA kendi verisini okuyor. Entegrasyonlar
  ödeme sağlayıcılarını, WhatsApp'ı ve posta kutusunu ağ üstünden
  soruyordu ve bu üç çağrı, kurum bilgilerine bakmak isteyen herkesi
  de bekletiyordu.

  "Kurum", "Ekip" ve "Paket" tek sekmede (Genel): üçü de kısa, ayrı
  sekmede neredeyse boş duruyorlardı.
*/
const BOLUMLER = [
  { id: "genel", icon: "building", label: "Genel" },
  { id: "resmi-bilgiler", icon: "doc", label: "Resmi bilgiler" },
  { id: "kurumsal-kimlik", icon: "palette", label: "Kurumsal kimlik" },
  { id: "belge-sablonlari", icon: "doc", label: "Belge şablonları" },
  { id: "belge-metinleri", icon: "doc", label: "Belge metinleri" },
  { id: "hizmet-turleri", icon: "briefcase", label: "Hizmet türleri" },
  { id: "alan-adi", icon: "globe", label: "Alan adı" },
  { id: "entegrasyonlar", icon: "plug", label: "Entegrasyonlar" },
  /* Operasyon grubu: adım şablonları eskiden Operasyon menüsündeydi
     (/panel/operations/sablon, şimdi buraya yönleniyor). Günlük iş
     değil, kurulum işi — o yüzden Ayarlar'da. Operasyon modülü açık
     değilse sekme hiç görünmüyor. */
  { id: "adim-sablonlari", icon: "layers", label: "Adım şablonları", grup: "Operasyon", modul: "operations" },
  /* Devir formu (08.12.2026): imzalı sözleşme operasyona aktarılırken sorulan, kurumun tanımladığı alanlar. */
  { id: "devir-formu", icon: "doc", label: "Devir formu", grup: "Operasyon", modul: "operations" },
  /* Müşteri soruları (13.12.2026): imzalı sözleşmeden müşteriye gönderilen soru şablonları (kurum ve hizmete göre). */
  { id: "musteri-sorulari", icon: "doc", label: "Müşteri soruları", grup: "Satış", modul: "crm" },
] as const;
type BolumKodu = (typeof BOLUMLER)[number]["id"];
/* Yönetim merkezi (12.12.2026): kendi bileşeni olan iki ekran. Varsayılan
   artık Genel Bakış; eski "genel" (kurum bilgileri) ?bolum=genel ile açılır. */
const MERKEZ_BOLUMLERI = new Set(["genel-bakis", "panelim"]);

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ bolum?: string; baglanti?: string; belge?: string; tur?: string }> }) {
  const { bolum: istenenBolum, baglanti: istenenBaglanti, belge: istenenBelge, tur: istenenTur } = await searchParams;
  const { organization, membership, modules, supabase, izin } = await getPanelContext();
  const enabledCodes = new Set(modules.map((module) => module.code));
  const gorunenBolumler = BOLUMLER.filter((aday) => !("modul" in aday) || enabledCodes.has(aday.modul));
  const merkez = !istenenBolum || MERKEZ_BOLUMLERI.has(istenenBolum) || !gorunenBolumler.some((aday) => aday.id === istenenBolum);
  if (merkez && istenenBolum === "panelim") return <Panelim />;
  if (merkez) return <AyarGenelBakis />;
  const bolum: BolumKodu = gorunenBolumler.find((aday) => aday.id === istenenBolum)!.id;
  const integrations = modules.filter((module) => integrationCodes.has(module.code));
  const canManage = izin("settings.kurum.yonet");
  /* Kurumsal kimlik, Resmi bilgiler ve Alan adı KAYDI ayrı yetki: RLS
     yalnızca Kurum Sahibine açık (20261212202715). Görmek canManage'le
     değil, sekmeye girebilmekle; düzenlemek yalnızca bununla. */
  const kurumDuzenler = izin("settings.kurum.duzenle");
  /* Adım şablonlarının kendi yetkisi var (operations.sablon.yonet):
     o sekmede salt okunur rozeti ona göre. */
  const duzenleyebilir = bolum === "adim-sablonlari" || bolum === "devir-formu" ? izin("operations.sablon.yonet") : bolum === "musteri-sorulari" ? izin("crm.soru_sablonu.yonet") : canManage;
  /* Üç bağlantı durumu da ağ üstünden soruluyor (ödeme sağlayıcıları,
     Meta, Google). Yalnızca o sekme açıkken: kurum bilgisine bakan
     birini üç ağ turu kadar bekletmenin anlamı yok. Yetki kuralı aynı
     kaldı — anahtarlar hiçbir durumda okunmuyor. */
  const entegrasyonSekmesi = bolum === "entegrasyonlar" && canManage;
  const [odemeSaglayicilari, whatsapp, posta] = entegrasyonSekmesi
    ? await Promise.all([
        saglayiciDurumlari(membership.organization_id),
        getWhatsappStatus(membership.organization_id),
        postaDurumu(membership.organization_id),
      ])
    : [[], null, null];
  /* Cloud'a kaydedilecek adres, kurumun O AN bulunduğu alan adına göre.
     Sabit yazıldığında kendi alan adından giren kurum yanlış adresi
     kaydediyor ve bağlantı redirect_uri_mismatch ile düşüyordu. */
  const postaGeriDonus = posta ? postaGeriDonusAdresi(await headers()) : null;
  const paytrDate = (value: string | null) => (value ? new Date(value).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Henüz yok");
  /* İki kurum okuması birlikte: ayrı ayrı beklendiğinde sayfa iki tur
     sürüyordu. Resmi/banka alanları ayrı sorguda kalıyor — migration
     uygulanmadıysa sayfanın geri kalanı çalışmaya devam etsin. */
  const [{ data: orgRow }, { data: legalRow, error: legalError }, { data: faviconRow, error: faviconError }, { data: acikLogoRow, error: acikLogoError }] = await Promise.all([
    supabase.from("organizations").select("logo_url,primary_color,document_footer,contact_email,contact_phone,website_url,signature_stamp_url,custom_domain,custom_domain_status,custom_domain_verification,custom_domain_updated_at,revision_days,tracking_show_phases").eq("id", membership.organization_id).single(),
    supabase.from("organizations").select(ORGANIZATION_LEGAL_COLUMNS).eq("id", membership.organization_id).maybeSingle(),
    // Sekme simgesi ayrı: sütun 20261012111830 ile geldi, migration'dan önce de sayfa açılsın.
    bolum === "kurumsal-kimlik" ? supabase.from("organizations").select("favicon_url").eq("id", membership.organization_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    // Açık renk logo da ayrı (20261215071440): migration canlıda yokken alan gizlenir, form çalışır.
    bolum === "kurumsal-kimlik" ? supabase.from("organizations").select("logo_acik_url").eq("id", membership.organization_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  const acikLogoAcik = bolum === "kurumsal-kimlik" && !acikLogoError;
  const acikLogoUrl = (acikLogoRow as { logo_acik_url: string | null } | null)?.logo_acik_url ?? null;
  const faviconAcik = bolum === "kurumsal-kimlik" && !faviconError;
  const faviconUrl = (faviconRow as { favicon_url: string | null } | null)?.favicon_url ?? null;
  const legalAvailable=!legalError;
  const legal=legalDetailsFrom(legalAvailable?(legalRow as Record<string,unknown>|null):null);
  const legalFilled=[legal.legal_address,legal.legal_city,legal.tax_office,legal.tax_number,legal.iban].filter(Boolean).length;
  const legalComplete=legalFilled===5&&!Object.keys(validateLegalDetails(legal)).length;
  const branding=orgRow;
  const domainInfo=orgRow;
  const domainStatus=domainInfo?.custom_domain_status ?? "pending";
  const dnsRecords = (domainInfo?.custom_domain_verification ?? []) as { type: string; name: string; value: string }[];
  /*
    KURUM DURUMU TÜRKÇE (15.10.2026).

    Aktif olmayan kurumda ham veritabanı değeri yazdırılıyordu
    ("suspended") — müşterinin gördüğü ekranda İngilizce bir kod.
    Sütunun CHECK kısıtı yok; konsol yalnızca "active" ve "suspended"
    yazıyor (lisans işlemi), ama tanımadığımız bir değer gelirse onu
    gizlemek yerine olduğu gibi yazmak daha dürüst: uydurma bir etiket,
    bilinmeyen bir koddan kötüdür.

    ALT ETİKET "Kurum erişimi" DEĞİL. Erişimi kapatan şey bu sütun değil
    lisans durumu (lib/erisim-kapisi) ve erişim kapalıysa bu sayfa zaten
    açılmıyor — yani etiket hem yanlış kaynağı gösteriyor hem de her
    zaman "açık" diyecek bir şeyi anlatıyordu. Sütun aboneliğin kurum
    kaydındaki yansıması; etiket de onu söylüyor.
  */
  const KURUM_DURUMU: Record<string, string> = {
    active: "Aktif", trial: "Deneme", suspended: "Askıda", canceled: "İptal",
  };
  const isActive = organization.status === "active";
  const durumAdi = KURUM_DURUMU[organization.status] ?? organization.status;

  /*
    ENTEGRASYONLAR: SOLDA LİSTE, SAĞDA FORM (kurum sahibinin kararı,
    10.10.2026).

    Dört bağlantının dördü de altı yedi alanlık bir form. Hepsini
    birden açmak sekmeyi birkaç ekran boyuna çıkarıyor, yan yana iki
    sütuna sıkıştırmak formu okunmaz yapıyordu (iki deneme de böyle
    düştü). Liste solda hep duruyor, seçilen bağlantı sağda panelin
    tamamını kullanıyor.

    Seçim adreste (?baglanti=): geri tuşu çalışıyor, bağlantı
    paylaşılabiliyor ve sunucu yalnızca seçileni çiziyor.
  */
  const baglantiListesi = [
    ...odemeSaglayicilari.map((status) => {
      const rozet = saglayiciRozeti(status);
      return { kod: status.spec.code, ad: status.spec.name, tone: rozet.tone as StgTone, durum: rozet.text };
    }),
    ...(posta ? [{
      kod: "posta", ad: "Ortak posta kutusu",
      tone: (posta.durum === "bagli" ? "success" : posta.durum === "hata" ? "danger" : posta.kayitliMi ? "warning" : "neutral") as StgTone,
      durum: posta.durum === "bagli" ? "Bağlı" : posta.durum === "hata" ? "Yetkilendirme düştü" : posta.kayitliMi ? "Google izni bekliyor" : "Bağlı değil",
    }] : []),
    ...(whatsapp ? [{
      kod: "whatsapp", ad: "WhatsApp ile mesaj",
      tone: (whatsapp.connected ? (whatsapp.status === "connected" ? "success" : "warning") : "neutral") as StgTone,
      durum: whatsapp.connected ? (whatsapp.status === "connected" ? "Bağlı" : "Doğrulanamadı") : "Bağlı değil",
    }] : []),
  ];
  /* Adresten gelen kod tanınmıyorsa ilk bağlantı: boş bir sağ sütun,
     kullanıcıya "burada bir şey yok" dedirtiyordu. */
  const seciliBaglanti = baglantiListesi.find((aday) => aday.kod === istenenBaglanti)?.kod ?? baglantiListesi[0]?.kod ?? null;

  const teamLinks = [
    enabledCodes.has("hr") ? { href: "/panel/hr", icon: "users", tone: "info" as const, title: "İnsan Kaynakları", note: "Personel, davetler ve roller" } : null,
    izin("settings.yetki.yonet") ? { href: "/panel/settings/permissions", icon: "shield", tone: "success" as const, title: "Yetkilendirme", note: "Rol ve kişi bazlı modül/işlem yetkileri" } : null,
    enabledCodes.has("support") ? { href: "/panel/support", icon: "support", tone: "gold" as const, title: "Destek Merkezi", note: "Destek talepleri ve yanıtlar" } : null,
  ].filter((link): link is NonNullable<typeof link> => link !== null);

  /*
    Sayfa panelin kendi düzenini kullanıyor: üst başlık talep-bas,
    özet şeridi kayit-serit. Eskiden ayarlar kendi başlığını ve kendi
    "widget" şeridini çiziyordu; aynı panelin içinde ikinci bir görsel
    dil gibi duruyor, bir sayfadan ötekine geçince ölçüler ve köşeler
    değişiyordu (10.10.2026). Bölüm kartları da artık panel-card.
  */
  /*
    AYARLAR TEK EKRAN.

    Eski düzende bölümler alt alta akıyordu ve sayfa birkaç ekran
    boyundaydı. Sekmeye geçmek yetmedi: uzun bir bölüm (resmi bilgiler,
    kurumsal kimlik) yine sayfayı uzatıyor ve kaydırırken içerik ALT
    ÇUBUĞUN (dock) altında kalıyordu — dock yüzen ve sabit, sayfanın
    altına ayrılan boşluk yalnızca EN ALTTA işe yarıyor.

    Düzen artık iki parça: solda sekme rayı, sağda KENDİ İÇİNDE kayan
    panel. Panelin yüksekliği ekrandan hesaplanıyor ve dock'un üstünde
    bitiyor; hangi bölümde olursanız olun sayfa büyümüyor ve hiçbir şey
    çubuğun altına girmiyor. Dar ekranda (ya da alçak pencerede) ray
    üste geçiyor ve panel kendi boyunda akıyor — küçük ekranda iç
    kaydırma iki kaydırma demek olurdu.
  */
  return <main className="talep cari stg ayar-duzen">
    {/* Başlık ve bölüm menüsü yönetim merkezi kabuğunda (layout.tsx); salt okunur uyarısı burada kaldı. */}
    {duzenleyebilir ? null : <div className="ayar-salt-okunur"><StgReadOnly /></div>}
    <div className="ayar-govde">
      <div className="ayar-panel">
      {/* Özet şeridi yalnızca Genel'de: her sekmede tekrar etmesi,
          asıl işin (form) yerini alıyordu. Ton rengi bilgi taşıyor —
          eksik resmi bilgi ile tamam olanı aynı renkte göstermek
          uyarıyı görünmez yapar. */}
      {bolum === "genel" ? (
        <nav className="kayit-serit talep-serit stg-serit" aria-label="Kurum özeti">
          <dl>
            <div><dt>Paket</dt><dd>{paketAdi(organization.plan_code)}<small>Aktif kurum paketi</small></dd></div>
            <div><dt>Modüller</dt><dd>{modules.length}<small>{integrations.length ? `${integrations.length} entegrasyon alanı` : "Etkin çalışma alanı"}</small></dd></div>
            <div data-tone={legalComplete ? "success" : "warning"}>
              <dt>Belge kimliği</dt>
              <dd>{legalComplete ? "Hazır" : `${legalFilled}/5`}<small>{legalComplete ? "Teklif ve sözleşmeler için tamam" : "Resmi bilgiler eksik"}</small></dd>
            </div>
            <div data-tone={isActive ? "success" : "danger"}>
              <dt>Kurum durumu</dt>
              <dd>{durumAdi}<small>Abonelik kaydı</small></dd>
            </div>
          </dl>
        </nav>
      ) : null}

    <div className="stg-grid">
      {bolum === "genel" ? <>
      <StgSection id="kurum" icon="building" tone="info" kicker="KURUM" title="Kurum bilgileri" description="Çalışma alanınızın temel kimliği.">
        <dl className="stg-list">
          <StgValueRow label="Kurum" value={organization.name} />
          <StgValueRow label="Sektör" value={sektorAdi(organization.sector)} />
          <StgValueRow label="Çalışma alanı" value={organization.slug} mono />
          <StgValueRow label="Ticari unvan" value={legal.legal_name} />
          <StgValueRow label="Vergi no" value={legal.tax_number} mono />
        </dl>
      </StgSection>

      <StgSection id="ekip" icon="users" tone="gold" kicker="EKİP VE ERİŞİM" title="Kullanıcılar ve roller" description="Personel, davetler ve rollerin modül erişimi.">
        {teamLinks.length
          ? <div className="stg-list">{teamLinks.map((link) => <StgLinkRow key={link.href} {...link} />)}</div>
          : <p className="stg-muted"><StgIcon name="lock" size={16} />Bu alanlara erişiminiz yok.</p>}
      </StgSection>

      <StgSection id="paket" wide icon="box" tone="gold" kicker="PAKET VE KAPSAM" title="Aktif modüller" description={`${paketAdi(organization.plan_code)} paketinde erişime açık ${modules.length} modül.`}>
        <div className="stg-tags">{modules.map((module) => <span key={module.code}><StgIcon name="check" size={14} />{module.name}</span>)}</div>
      </StgSection>
      </> : null}

      {bolum === "resmi-bilgiler" ? <>
      <StgSection
        id="resmi-bilgiler" wide icon="doc" tone={legalComplete ? "success" : "warning"}
        kicker="RESMİ BİLGİLER VE BANKA" title="Teklif ve sözleşmedeki kurum kimliği"
        description="Ticari unvan, adres, vergi kimliği ve banka hesabı; teklif ve sözleşmelerde taraf bilgisi, havale/EFT ödeme maddesi, tebligat adresi ve yetkili mahkeme olarak kullanılır."
        aside={<span className={legalComplete ? "slg-status is-complete" : "slg-status"}><i />{legalComplete ? "Belgeler için tamam" : `${legalFilled}/5 zorunlu alan dolu`}</span>}
      >
        <LegalDetailsForm initial={legal} canManage={kurumDuzenler} available={legalAvailable} organizationName={organization.name} contactEmail={branding?.contact_email ?? null} contactPhone={branding?.contact_phone ?? null} />
      </StgSection>
      </> : null}

      {bolum === "kurumsal-kimlik" ? <>
      <StgSection
        id="kurumsal-kimlik" wide icon="palette" tone="gold"
        kicker="KURUMSAL KİMLİK" title="Belge ve teklif görünümü"
        description="Logo, renk, iletişim bilgileri ve kaşe-imza görseli A4 belgelerde otomatik kullanılır."
        aside={kurumDuzenler ? null : <StgReadOnly />}
      >
        {/* DÜZEN (2026-10): panelin ortak kayıt formu (components/kayit-formu.css)
            ve dört bölüm. Eskiden alanlar tek parça sıralanıyor, girilen metin
            800 kalınlıkta görünüyordu. Alan adları aynı. */}
        <form className="panel-form kayit-formu" action={updateDocumentBranding}>
          {kurumDuzenler ? null : <StgSahipNotu />}
          <p className="wide kayit-formu-bolum">Logo ve renk</p>
          <div className="wide stg-signature">
            <label>Logo
              <input name="logo_file" type="file" accept="image/png,image/jpeg,image/webp" disabled={!kurumDuzenler} />
              <small>PNG, JPG veya WEBP, en fazla 5 MB. Şeffaf arka planlı yatay logo önerilir. Teklif ve sözleşmelerin üst bilgisinde görünür.</small>
            </label>
            <div className="stg-signature-preview">
              {branding?.logo_url ? <img src={branding.logo_url} alt="Kurum logosu önizlemesi (açık zemin)" /> : <span>Henüz logo yüklenmedi.</span>}
            </div>
          </div>
          <label className="wide"><span>Logo adresi (URL) <small className="stg-optional">dosya yüklemek yerine</small></span><input name="logo_url" type="url" defaultValue={branding?.logo_url ?? ""} placeholder="https://.../logo.png" disabled={!kurumDuzenler} /></label>
          {/* Ters logo (15.12.2026): koyu zeminler için beyaz/açık renk sürüm.
              Müşteri takip portalının lacivert giriş alanında, kurumun alan adı
              doğrulanmışsa kullanılır; yüklenmezse orada kurum adı yazılır
              (renkli logo koyu zeminde okunmadığı için kullanılmıyor). Her
              logo kendi zemininde önizlenir: normal logo açık, ters logo koyu. */}
          {acikLogoAcik ? <div className="wide stg-signature">
            <label>Koyu zemin için logo (ters logo) <small className="stg-optional">isteğe bağlı</small>
              <input name="logo_acik_file" type="file" accept="image/png,image/webp" disabled={!kurumDuzenler} />
              <small>Koyu zeminlerde kullanmak için logonuzun beyaz veya açık renkli, şeffaf arka planlı sürümünü yükleyin.</small>
            </label>
            <div className="stg-signature-preview stg-acik-logo">
              {acikLogoUrl ? <img src={acikLogoUrl} alt="Ters logo önizlemesi (koyu zemin)" /> : <span>Henüz yüklenmedi.</span>}
            </div>
            {acikLogoUrl ? <label className="stg-check"><input name="remove_logo_acik" type="checkbox" disabled={!kurumDuzenler} />Ters logoyu kaldır</label> : null}
          </div> : null}
          {/* Sekme simgesi: yatay logo tarayıcı sekmesinde 16×16'ya
              sıkışıp okunmuyordu (lib/kurum-simgesi). Yüklenmezse
              kurumun baş harfi kendi renginde gösteriliyor. */}
          {faviconAcik ? <div className="wide stg-signature">
            <label>Sekme simgesi
              <input name="favicon_file" type="file" accept="image/png,image/jpeg,image/webp" disabled={!kurumDuzenler} />
              <small>Kare görsel (ör. 512×512 PNG), logonuzun yalnızca simge kısmı. Kendi alan adınızda tarayıcı sekmesinde ve yer imlerinde görünür. Yüklemezseniz kurum adınızın baş harfi kurumsal renginizle gösterilir.</small>
            </label>
            <div className="stg-signature-preview stg-sekme-simgesi">
              <img src={faviconUrl ?? harfSimgesiAdresi({ name: organization.name, primary_color: branding?.primary_color ?? null })} alt="Sekme simgesi önizlemesi" />
              {faviconUrl ? null : <span>Baş harf (yüklenmedi)</span>}
            </div>
            {faviconUrl ? <label className="stg-check"><input name="remove_favicon" type="checkbox" disabled={!kurumDuzenler} />Yüklenen simgeyi kaldır, baş harfe dön</label> : null}
          </div> : null}
          <label>Kurumsal renk<span className="stg-color"><input name="primary_color" type="color" defaultValue={branding?.primary_color ?? DEFAULT_BRAND_COLOR} disabled={!kurumDuzenler} /><small>Belge başlıkları ve vurgular</small></span></label>

          <p className="wide kayit-formu-bolum">Belgedeki iletişim bilgileri</p>
          <label>E-posta<input name="contact_email" type="email" defaultValue={branding?.contact_email ?? ""} placeholder="info@firmaniz.com" disabled={!kurumDuzenler} /></label>
          <label>Telefon<input name="contact_phone" type="tel" inputMode="tel" defaultValue={branding?.contact_phone ?? ""} placeholder="0212 000 00 00" disabled={!kurumDuzenler} /></label>
          <label className="wide">Web sitesi<input name="website_url" type="url" defaultValue={branding?.website_url ?? ""} placeholder="https://firmaniz.com" disabled={!kurumDuzenler} /></label>

          <p className="wide kayit-formu-bolum">Kaşe ve imza</p>
          <div className="wide stg-signature">
            <label>Kaşe ve imza görseli
              <input name="signature_file" type="file" accept="image/png,image/jpeg,image/webp" disabled={!kurumDuzenler} />
              <small>Şeffaf arka planlı PNG önerilir. En fazla 5 MB.</small>
            </label>
            <div className="stg-signature-preview">
              {branding?.signature_stamp_url ? <img src={branding.signature_stamp_url} alt="Kaşe ve imza önizlemesi" /> : <span>Henüz kaşe-imza görseli yüklenmedi.</span>}
            </div>
            {branding?.signature_stamp_url ? <label className="stg-check"><input name="remove_signature" type="checkbox" disabled={!kurumDuzenler} />Mevcut kaşe-imza görselini kaldır</label> : null}
          </div>

          {/*
            Teslim sonrası ücretsiz revizyon süresi. Bugüne kadar yalnızca
            sözleşme metninde bir cümleydi; hakkın ne zaman dolduğunu kimse
            görmüyordu. Pencere teslim anından türetiliyor, bitimine bir
            hafta kala bildirim düşüyor.
          */}
          <p className="wide kayit-formu-bolum">Teslim ve takip</p>
          <label className="wide">Ücretsiz revizyon süresi (gün)
            <input
              name="revision_days"
              type="number"
              min={1}
              max={3650}
              defaultValue={branding?.revision_days ?? ""}
              placeholder="Örn. 60 — boş: revizyon penceresi yok"
              disabled={!kurumDuzenler}
            />
          </label>
          <label className="stg-check stg-check-wide">
            <input type="checkbox" name="tracking_show_phases" value="1" defaultChecked={branding?.tracking_show_phases ?? false} disabled={!kurumDuzenler} />
            <span>
              Takip sayfasında işin kendi aşamalarını ve görevlerini göster
              <small>
                Kapalıyken müşteri genel beş aşamayı görür (Sözleşme · Planlama · Çalışma · Kontrol · Teslim).
                Açıkken adım şablonunuzdaki aşama başlıkları <b>ve görev adları</b> müşteriye görünür:
                tamamlananlar üzeri çizili, şu an yapılan iş ve sıradaki görev. Görev adlarınız müşteriye
                gösterilmeye uygun değilse bu ayarı kapalı tutun.
              </small>
            </span>
          </label>
          <label className="wide">Belge alt bilgisi<textarea name="document_footer" defaultValue={branding?.document_footer ?? ""} placeholder="Kısa kurumsal açıklama veya yasal not. Adres ve vergi bilgileri “Resmi bilgiler ve banka” bölümünden gelir; o bölüm boşsa bu metin adres yerine kullanılır." disabled={!kurumDuzenler} /></label>
          {kurumDuzenler ? <div className="wide panel-form-actions kayit-formu-eylem"><p>Görseller PNG, JPG ya da WEBP; en fazla 5 MB.</p><button className="panel-primary">Kurumsal kimliği kaydet</button></div> : null}
        </form>
      </StgSection>
      </> : null}

      {bolum === "belge-sablonlari" ? <BelgeSablonlari /> : null}

      {bolum === "belge-metinleri" ? <BelgeMetinleri tur={istenenBelge === "teklif" ? "proposal" : "contract"} /> : null}

      {bolum === "hizmet-turleri" ? <HizmetTurleri /> : null}

      {bolum === "adim-sablonlari" ? <AdimSablonlari tur={istenenTur} /> : null}

      {bolum === "devir-formu" ? <DevirFormu /> : null}

      {bolum === "musteri-sorulari" ? <MusteriSoruSablonlari /> : null}

      {bolum === "alan-adi" ? <>
      <StgSection
        id="alan-adi" icon="globe" tone="info"
        kicker="ÖZEL ALAN ADI" title="Kendi alan adınızla çalışın"
        description="Panelinize kendi alan adınızdan (örn. panel.firmaniz.com) erişin."
        aside={domainInfo?.custom_domain ? <span className="status-pill" data-tone={domainStatusTones[domainStatus] ?? "neutral"}>{domainStatusLabels[domainStatus] ?? "Bilinmiyor"}</span> : null}
      >
        {/*
          ÜÇ ADIM. Eskiden burada bir kutu, bir düğme ve bir DNS tablosu
          vardı; kullanıcı kaydı nereye gireceğini, ne kadar
          bekleyeceğini ve doğrulanmazsa ne yapacağını bilmiyordu.
          Beyaz etiketin tamamı bu adrese bağlı olduğu için (sekme,
          logo, PWA kısayolu) yolun sonuna varmak önemli.
        */}
        <ol className="domain-adimlar">
          <li>
            <b>1. Adresi yazın</b>
            <span>Panel için ayrı bir alt alan adı seçin — web sitenizin adresi değil.</span>
            {/* Özel alan adı yalnızca Özel kurum paketinde (lib/paket-adlari);
                bağlı bir alan adı varsa kaldırılabilsin diye form o zaman açık. */}
            {kurumDuzenler && !ozelAlanAdiAcikMi(organization.plan_code) && !domainInfo?.custom_domain ? (
              <p className="stg-muted"><StgIcon name="lock" size={16} />{OZEL_ALAN_ADI_UYARISI} Paketinizi yükseltmek için Arvo ile iletişime geçin.</p>
            ) : kurumDuzenler ? (
              <form className="panel-form kayit-formu" action={updateCustomDomain}>
                <AlanAdiFormu baslangic={domainInfo?.custom_domain ?? ""} canManage={kurumDuzenler} />
                <div className="wide panel-form-actions kayit-formu-eylem"><p>Kaydettikten sonra DNS kaydını ekleyin (2. adım).</p><button className="panel-primary" type="submit">Kaydet ve bağla</button></div>
              </form>
            ) : <StgSahipNotu />}
          </li>
          <li data-pasif={domainInfo?.custom_domain ? undefined : ""}>
            <b>2. DNS kaydını ekleyin</b>
            <span>Alan adınızı aldığınız yerin (GoDaddy, Natro, Cloudflare…) DNS ekranına girin ve şu kaydı ekleyin.</span>
            {domainInfo?.custom_domain && dnsRecords.length ? (
              <div className="domain-dns-block">
                <table className="domain-dns-table">
                  <thead><tr><th>Tür</th><th>Ad</th><th>Değer</th><th /></tr></thead>
                  <tbody>
                    {dnsRecords.map((record, index) => (
                      <tr key={index}>
                        <td data-label="Tür">{record.type}</td>
                        <td data-label="Ad">{record.name}</td>
                        <td data-label="Değer" className="is-mono">{record.value}</td>
                        {/* Değerler uzun ve tek harf hatası sessizce
                            "doğrulanamadı" demek; elle yazdırmıyoruz. */}
                        <td><KopyalaDugmesi metin={record.value} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="stg-muted">Adresi kaydettiğinizde eklenecek kayıt burada görünür.</p>
            )}
          </li>
          <li data-pasif={domainInfo?.custom_domain ? undefined : ""}>
            <b>3. Doğrulayın</b>
            <span>
              DNS değişikliğinin yayılması birkaç dakika ile birkaç saat sürer; bu sırada paneli
              eski adresinizden kullanmaya devam edebilirsiniz.
            </span>
            {domainStatus === "verified" ? (
              <p className="domain-tamam">
                <StgIcon name="check" size={16} />
                Hazır: panel <b>{domainInfo?.custom_domain}</b> adresinden açılıyor ve sekmede kurumunuzun adı ve logosu görünüyor.
              </p>
            ) : (
              <>
                {kurumDuzenler && domainInfo?.custom_domain ? (
                  <form action={checkCustomDomainStatus}><button className="panel-secondary" type="submit">Doğrulamayı kontrol et</button></form>
                ) : null}
                {domainInfo?.custom_domain ? (
                  <details className="domain-yardim">
                    <summary>Doğrulanmadıysa</summary>
                    <ul>
                      <li>Kaydı <b>eklediğiniz ad</b> doğru mu: çoğu sağlayıcı alan adını kendisi ekler, yani yalnızca <b>{(dnsRecords[0]?.name ?? "panel").split(".")[0]}</b> yazmanız gerekir.</li>
                      <li>Aynı ad için <b>eski bir kayıt</b> duruyor olabilir; aynı adda iki kayıt varsa doğrulama tutmaz.</li>
                      <li>Cloudflare kullanıyorsanız kaydın <b>proxy (turuncu bulut) kapalı</b> olması gerekir.</li>
                      <li>Değişiklik yeniyse biraz daha bekleyin; sağlayıcıların yayılma süresi 24 saate kadar çıkabiliyor.</li>
                    </ul>
                  </details>
                ) : null}
              </>
            )}
            {domainInfo?.custom_domain ? (
              <small className="domain-son-kontrol">Son kontrol: {istanbulTarihSaat(orgRow?.custom_domain_updated_at as string | null)}</small>
            ) : null}
          </li>
        </ol>
      </StgSection>
      </> : null}

      {bolum === "entegrasyonlar" ? <>
      <StgSection id="entegrasyonlar" icon="plug" tone="neutral" kicker="ENTEGRASYONLAR" title="Bağlantılar" description="Ödeme, banka, e-fatura ve alan adı bileşenleri.">
        <div className="stg-baglanti-duzen">
          {/* Solda liste: hangi bağlantıların olduğu ve durumları tek
              bakışta. Seçili olan adreste taşınıyor. */}
          <nav className="stg-baglanti-liste" aria-label="Bağlantılar">
            {baglantiListesi.map((aday) => (
              <Link
                key={aday.kod}
                href={`/panel/settings?bolum=entegrasyonlar&baglanti=${aday.kod}`}
                className={aday.kod === seciliBaglanti ? "is-active" : undefined}
                aria-current={aday.kod === seciliBaglanti ? "page" : undefined}
              >
                <b>{aday.ad}</b>
                <span className="status-pill" data-tone={aday.tone}>{aday.durum}</span>
              </Link>
            ))}
          </nav>

          <div className="stg-baglanti-icerik">
          {/* PayTR ve Garanti aynı kalıptan; alanlar lib/payments/saglayicilar.ts'te. */}
          {odemeSaglayicilari.filter((status) => status.spec.code === seciliBaglanti).map((status) => (
            <OdemeSaglayiciKarti key={status.spec.code} status={status} />
          ))}
          {posta && seciliBaglanti === "posta" ? (
            <div className="stg-paytr" id="posta">
              <div className="stg-paytr-head">
                <div>
                  <b>Ortak posta kutusu (Gmail)</b>
                  <small>Kurumun ortak adresini bağlayın; ekip aynı kutudan okur ve yanıtlar. Gelen kutusu ve yanıtlama sonraki aşamada açılır.</small>
                </div>
                <span className="status-pill" data-tone={posta.durum === "bagli" ? "success" : posta.durum === "hata" ? "danger" : posta.kayitliMi ? "warning" : "neutral"}>
                  {posta.durum === "bagli" ? `Bağlı · ${posta.adres}`
                    : posta.durum === "hata" ? "Yetkilendirme düştü"
                    : posta.kayitliMi ? "Google izni bekliyor" : "Bağlı değil"}
                </span>
              </div>
              {posta.kullanilabilir ? (
                <>
                  <form className="panel-form kayit-formu" action={savePostaHesabi}>
                    <label className="wide"><span>Ortak posta adresi<b className="req" aria-hidden="true">*</b></span><input name="adres" type="email" required defaultValue={posta.adres ?? ""} autoComplete="off" placeholder="info@firmaniz.com" /></label>
                    <label className="wide"><span>Google istemci kimliği (client ID)<b className="req" aria-hidden="true">*</b></span><input name="client_id" required autoComplete="off" placeholder="…apps.googleusercontent.com" /></label>
                    <label className="wide"><span>Google gizli anahtarı (client secret)<b className="req" aria-hidden="true">*</b></span><input name="client_secret" type="password" required autoComplete="new-password" placeholder={posta.kayitliMi ? "Değiştirmek için yeni anahtarı girin" : ""} /></label>
                    <p className="wide stg-paytr-note">
                      Bu değerler sizin Google Cloud projenizden gelir, Arvo&apos;dan değil. Kendi Workspace&apos;inizde bir proje açıp Gmail API&apos;sini etkinleştirin,
                      OAuth onay ekranını <b>Internal</b> seçin ve bir Web istemcisi oluşturun. Onay ekranı Internal olduğu sürece Google doğrulaması ve güvenlik
                      denetimi gerekmez.
                    </p>
                    <p className="wide stg-paytr-note">
                      İstemcideki <b>Authorized redirect URIs</b> alanına tam olarak şunu ekleyin:
                      <br /><b className="is-mono">{postaGeriDonus}</b>
                      <br />Bu adres şu an kullandığınız alan adına göre yazıldı. Ekibiniz panele birden fazla adresten giriyorsa
                      (örneğin hem kendi alan adınız hem app.arvo-os.com), <b>her biri için ayrı satır ekleyin</b> — Google yalnızca
                      isteğin geldiği adresle birebir eşleşen kaydı kabul ediyor.
                    </p>
                    <p className="wide stg-paytr-note">Kurum imzası posta ekranında düzenlenir (Posta → Kutu durumu). Gizli anahtar şifreli saklanır, ekranda bir daha gösterilmez. Anahtarları değiştirmek Google iznini sıfırlar; yeniden bağlanmanız gerekir.</p>
                    <div className="wide panel-form-actions kayit-formu-eylem"><p><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p><button className="panel-primary" type="submit">{posta.kayitliMi ? "Anahtarları güncelle" : "Anahtarları kaydet"}</button></div>
                  </form>
                  {posta.kayitliMi ? (
                    <div className="stg-paytr-foot">
                      {/*
                        Bilerek <a>, <Link> değil. Hedef bir sayfa değil, Google'a
                        302 dönen bir yol; Link istemci tarafı gezinmeyi dener,
                        RSC yanıtı bulamaz ve izin ekranı hiç açılmaz. Yönlendirme
                        tarayıcının adres çubuğunda olmak zorunda.
                      */}
                      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- yukarıdaki gerekçe: hedef Google'a 302 dönen bir rota. */}
                      <a className="panel-primary" href="/panel/settings/mail/baglan">{posta.durum === "bagli" ? "Google iznini yenile" : "Google ile bağlan"}</a>
                      <span>Son eşitleme: <b>{paytrDate(posta.sonEsitleme)}</b></span>
                      {/* Geçmiş tarama turlara yayılıyor; "hâlâ iniyor" demek
                          eksik görünen kutuyu hata sanmayı engelliyor. */}
                      <span>Geçmiş: <b>{posta.gecmisBitti ? "tamamlandı" : `iniyor (${posta.gecmisMesajSayisi} mesaj)`}</b></span>
                      <form action={removePostaHesabi}><button className="panel-secondary" type="submit">Bağlantıyı kaldır</button></form>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="stg-muted"><StgIcon name="lock" size={16} />Posta için sunucu şifreleme anahtarı henüz tanımlanmadı. Platform yöneticisi PAYMENT_CREDENTIALS_KEY değerini ekleyince bu alan açılır.</p>
              )}
              {posta.sonHata ? <p className="stg-muted"><StgIcon name="lock" size={16} />Son hata: {posta.sonHata}</p> : null}
            </div>
          ) : null}
          {whatsapp && seciliBaglanti === "whatsapp" ? (
            <div className="stg-paytr">
              <div className="stg-paytr-head">
                <div>
                  <b>WhatsApp ile mesaj</b>
                  <small>Kendi WhatsApp Business numaranızı bağlayın; teklif, sözleşme, sipariş ve randevu mesajları müşterinize sizin numaranızdan gitsin.</small>
                </div>
                <span className="status-pill" data-tone={whatsapp.connected ? (whatsapp.status === "connected" ? "success" : "warning") : "neutral"}>
                  {whatsapp.connected ? (whatsapp.status === "connected" ? `Bağlı · ${whatsapp.displayPhone ?? whatsapp.phoneNumberId}` : "Doğrulanamadı") : "Bağlı değil"}
                </span>
              </div>
              {whatsapp.available ? (
                <form className="panel-form kayit-formu" action={saveWhatsappAccount}>
                  <label><span>WhatsApp Business hesap kimliği (WABA ID)<b className="req" aria-hidden="true">*</b></span><input name="waba_id" inputMode="numeric" required defaultValue={whatsapp.wabaId ?? ""} autoComplete="off" /></label>
                  <label><span>Numara kimliği (phone number ID)<b className="req" aria-hidden="true">*</b></span><input name="phone_number_id" inputMode="numeric" required defaultValue={whatsapp.phoneNumberId ?? ""} autoComplete="off" /></label>
                  <label className="wide"><span>Kalıcı erişim anahtarı<b className="req" aria-hidden="true">*</b></span><input name="access_token" type="password" autoComplete="new-password" required placeholder={whatsapp.connected ? "Değiştirmek için yeni anahtarı girin" : ""} /></label>
                  <p className="wide stg-paytr-note">
                    Bu değerler Meta Business → WhatsApp Manager → API Kurulumu ekranında yer alır. Anahtar şifreli saklanır, ekranda bir daha gösterilmez.
                    Bağlarken numara Meta&apos;ya sorulur; anahtar yanlışsa kayıt hiç yazılmaz. Numara bağlamayan kurumların mesajları Arvo&apos;nun ortak numarasından gider.
                  </p>
                  <div className="wide panel-form-actions kayit-formu-eylem"><p><b className="req" aria-hidden="true">*</b> işaretli alanlar zorunlu.</p><button className="panel-primary" type="submit">{whatsapp.connected ? "Güncelle" : "Numarayı bağla"}</button></div>
                </form>
              ) : (
                <p className="stg-muted"><StgIcon name="lock" size={16} />WhatsApp için sunucu şifreleme anahtarı henüz tanımlanmadı. Platform yöneticisi PAYMENT_CREDENTIALS_KEY değerini ekleyince bu alan açılır.</p>
              )}
              {whatsapp.connected ? (
                <div className="stg-paytr-foot">
                  <span>İşletme adı: <b>{whatsapp.verifiedName ?? "—"}</b></span>
                  <span>Son doğrulama: <b>{paytrDate(whatsapp.lastVerifiedAt)}</b></span>
                  <form action={verifyWhatsappAccount}><button className="panel-secondary" type="submit">Yeniden doğrula</button></form>
                  <form action={removeWhatsappAccount}><button className="panel-secondary" type="submit">Bağlantıyı kaldır</button></form>
                </div>
              ) : null}
              {whatsapp.lastError ? <p className="stg-muted"><StgIcon name="lock" size={16} />Son hata: {whatsapp.lastError}</p> : null}
              {/*
                Bağlantı kontrolü: Meta'ya "bu numarayı tanıyor musun" diye
                sorar ve ham cevabı gösterir. Gelen kutusu CRM'e taşınırken bu
                düğme eski sayfada kalıp hiçbir yere bağlanmamıştı — işlem
                kodda duruyordu ama çağıran yoktu, yani anahtar sorunlarını
                panelden görmenin yolu yine kapalıydı.
  
                Kurumun kendi numarası bağlı olmasa da anlamlı: o durumda
                mesajlar Arvo'nun ortak numarasından gidiyor ve asıl
                sorgulanması gereken anahtar o.
              */}
              <div className="wide panel-form-actions">
                <form action={arvoWhatsappKontrol}>
                  <button className="panel-secondary" type="submit">Bağlantı kontrolü</button>
                </form>
              </div>
              <div className="stg-list">
                <StgLinkRow href="/panel/crm/whatsapp" icon="chat" tone="info" title="WhatsApp gelen kutusu" note="Sohbetler CRM altına taşındı; müşterinin talebi ve teklifinin yanında" />
              </div>
            </div>
          ) : null}
          </div>
        </div>
        {integrations.length
          ? <div className="stg-list">{integrations.map((module) => <StgLinkRow key={module.code} href={`/panel/${module.code}`} icon="plug" tone="info" title={module.name} note="Etkin" />)}</div>
          : <div className="stg-empty"><StgIcon name="plug" size={22} /><p>Etkin entegrasyon bulunmuyor.</p></div>}
      </StgSection>
      </> : null}
    </div>
      </div>
    </div>
  </main>;
}
