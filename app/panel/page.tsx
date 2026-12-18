import { sureOlcer } from "@/lib/sure-olcumu";
import { panelTercihleriniOku } from "@/lib/panel-tercihleri-sunucu";
import type { AnaKartKodu } from "@/lib/panel-tercihleri";
import { headers } from "next/headers";
import { getPanelContext } from "@/lib/panel-context";
import { hostFromHeaders, isManagementHost } from "@/lib/site/host-rules";
import { KonsolAnaSayfa } from "./konsol-ana-sayfa";
import { donemKodu } from "@/lib/konsol/donem";
import { formatPersonName } from "@/lib/format-name";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { formatSubject } from "@/lib/table-format";
import { dueBadge, kisaTermin } from "@/lib/operasyon-termin";
import { takipEtiketi, takipTarihSaati, kayitAdresi, ONCELIK_SEKMELERI } from "@/lib/crm-takip";
import { oncelikTakipleri, type OncelikTakibi } from "./crm/takip/takip-sunucu";
import { sonEtkinlikler, type EtkinlikSatiri } from "./os/ana-etkinlik-veri";
import { SonEtkinlikler } from "./os/ana-etkinlikler";
import { AnaIzgara, Oncelikler, YaklasanTeslimler, type OncelikSatiri, type OncelikVerisi, type TeslimSatiri } from "./os/ana-oncelikler";
import { activeStatuses } from "./operations/ops-shared";
import { ORGANIZATION_LEGAL_COLUMNS } from "@/app/_components/legal/organization";
import { BELGEDE_ZORUNLU, eksikResmiAlanlar, legalDetailsFrom, validateLegalDetails } from "./settings/legal-details";
import { gunlukSeri } from "@/lib/gunluk-seri";
import { AnaEkranEylemleri, talepFormuVerisi } from "./ana-ekran-eylemleri";
import { AnaSayiKartlari, type AnaSayiKarti } from "./os/ana-sayi-kartlari";
import { BEKLEYEN_LISTELER, crmBekleyenSayilari, operasyonBekleyenSayilari } from "@/lib/bekleyen-sayilar";
import { kurulumIlerlemesi } from "@/lib/kurulum-ilerlemesi";
import { GenelBakis, SeriKarti, seriBaslangici, simdi } from "./os/genel-bakis";
/* Ana ekranın tek ekran düzeni (.dash-ana); dashboard.css'ten SONRA gelmeli. */
import "./os/ana-duzen.css";

/*
  ANA EKRAN (03.12.2026, onaylı AkademikMerkez Ana ekran mockup'ı).

  Tek ekran, dört blok: selamlama + tarih ve eylemler (Yeni talep birincil;
  kurulum eksikse ve kişi yetkiliyse yanında Kuruluma devam et) · tek sırada
  dört özet kartı · Öncelikler | Yaklaşan teslimler · Talep hareketi | Son
  etkinlikler. Masaüstünde ve telefonda ilk açılışta hepsi görünür, sayfa da
  içerik alanı da kaymaz (os/ana-duzen.css).

  Eskiden (2026-10 → 03.12.2026) bu dört bölümün altında liste kartları
  (Operasyon, Aşama tarihleri, Müşteri mesajları, Gelen postalar), ayrı bir
  kurulum ilerleme kartı ve telefonda "Bugün" paneli vardı; telefonda
  bölümler bir görünüm seçicinin sekmelerindeydi, masaüstünde ana ekran kendi
  içinde kayıyordu. Hepsi kendi modülünde duruyor (Operasyon, Takvim, İş
  mesajları, Posta); kurulum adımları başlıktaki düğmeyle açılıyor. Geciken
  işler kaybolmasın diye Yaklaşan teslimler başlığında sayısıyla bir bağlantı
  var. Liste başına en fazla üç satır (telefonda bir); fazlası bölümün "Tüm …"
  bağlantısında.

  Her bölüm yalnızca ilgili modül açık ve görünürse sorgulanır ve çizilir.
  Okunamayan veri ilgili kartta kısa bir durum cümlesiyle söylenir; ekranın
  tepesinde ayrı bir uyarı şeridi yok (tek ekrana sığmayı da bozuyordu).
  Ekran canlıdır: değişiklikte kendiliğinden tazelenir (os/os-canli-yenile).
*/

const TZ = "Europe/Istanbul";

// Zamana bağlı yardımcılar bileşen gövdesinin dışında (saat gövdede okunmaz).
function greetingLine() {
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(now));
  const greeting = hour < 5 ? "İyi geceler" : hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : hour < 23 ? "İyi akşamlar" : "İyi geceler";
  const date = new Intl.DateTimeFormat("tr-TR", { timeZone: TZ, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  return { greeting, date };
}

export default async function PanelPage({ searchParams }: { searchParams?: Promise<{ donem?: string }> }) {
  /*
    Kurucu konsolunun (yonetim.arvo-os.com) ana sayfası ayrı: buradaki
    özet TEK BİR KURUMUN günü ve konsolda o kurum Arvo'nun kendisi olurdu.
  */
  /* Dönem adreste (?donem=30g): konsolun ürün performansı tablosu ve
     "seçili dönemde tahsilat" bunu okuyor. Tanınmayan değer varsayılana
     düşüyor, ekran boş kalmıyor (lib/konsol/donem). */
  if (isManagementHost(hostFromHeaders(await headers()))) {
    return <KonsolAnaSayfa donem={donemKodu((await searchParams)?.donem)} />;
  }

  /* Okuma başına süre (lib/sure-olcumu): kurum panelinin ana sayfası
     app.akademikmerkez.com'da p75 ~0,7 sn; eşiği aşan açılış günlüğe yazılıyor. */
  const sure = sureOlcer("panel-ana");
  const context = await sure.olc("baglam", getPanelContext());
  const { supabase, organization, isPlatformOwner, membership, modules, hiddenModuleKeys, userId, izin } = context;
  const organizationId = organization.id;
  const today = todayInIstanbul();

  const isOwner = isPlatformOwner || membership.role === "owner";
  const modulAcik = (kod: string) => modules.some((m) => m.code.replaceAll("-", "_").toLowerCase() === kod);
  const canSee = (moduleKey: string) => isOwner || !hiddenModuleKeys.has(moduleKey);
  const canSeeCrm = canSee("crm");
  const canSeeOperations = canSee("operations") && modulAcik("operations");
  // Kuruluma devam et yalnızca kurum sahibi/yöneticisine; platform kurucusu görmez.
  const canSetup = !isPlatformOwner && izin("settings.kurulum.yonet");
  const none = Promise.resolve({ data: null, count: 0, error: null });
  /* Başlıktaki "Yeni talep": createOpportunity'nin kapısıyla aynı kural (CRM görünür ve modül açık).
     Çekmecenin form verisi yalnızca o zaman ve ana turla AYNI anda okunur. */
  const talepGirebilir = canSeeCrm && modulAcik("crm");
  const talepFormuSozu = talepGirebilir ? sure.olc("talep_formu", talepFormuVerisi(supabase, organizationId)) : Promise.resolve(null);
  /* Sayı kartları (os/ana-sayi-kartlari.tsx): CRM'in üçü CRM açık ve görünürse,
     "Bu hafta teslim" operasyon açık ve görünürse; ana turla aynı anda okunur. */
  const crmSayilariSozu = talepGirebilir ? sure.olc("crm_sayilari", crmBekleyenSayilari(supabase, organizationId)) : Promise.resolve(null);
  /* "Bu hafta teslim" kartı ve Yaklaşan teslimler başlığındaki "Geciken işler" bağlantısı TEK taramadan
     (lib/bekleyen-sayilar → operasyonBekleyenSayilari). Eskiden iki ayrı operasyon_is_suz taramasıydı. */
  const operasyonSayilariSozu = canSeeOperations ? sure.olc("operasyon_sayilari", operasyonBekleyenSayilari(supabase, organizationId, today)) : Promise.resolve(null);
  /*
    ÖNCELİKLER + YAKLAŞAN TESLİMLER (os/ana-oncelikler). Öncelikler CRM
    takipleri: sayı kartlarıyla aynı kapı (CRM görünür ve modül açık); kimin
    takibinin geleceğini Takvim kapsamı ve RLS söylüyor (takip-sunucu.ts).
    Yaklaşan teslimler: açık işler (RLS), yalnızca termini BUGÜN ya da sonra
    olan — gecikmiş işler başlıktaki "Geciken işler" bağlantısında. Okuma
    düşerse null: bölüm "yüklenemedi" der, boş liste çizmez.
  */
  const oncelikAni = new Date();
  const oncelikSozu: Promise<Awaited<ReturnType<typeof oncelikTakipleri>> | null> = talepGirebilir
    ? sure.olc("oncelikler", oncelikTakipleri(context, oncelikAni, { satir: LISTE_SATIR })).catch((hata: unknown) => {
        console.error("[panel] öncelikler okunamadı", { organizationId, hata: hata instanceof Error ? hata.message : String(hata) });
        return null;
      })
    : Promise.resolve(null);
  /* Son etkinlikler (os/ana-etkinlik-veri): kayıt geçmişi, RLS + menü kapısıyla; düşerse null → "yüklenemedi". */
  const etkinlikSozu: Promise<EtkinlikSatiri[] | null> = canSeeCrm || canSeeOperations
    ? sure.olc("son_etkinlikler", sonEtkinlikler(supabase, organizationId, { crm: canSeeCrm && modulAcik("crm"), operasyon: canSeeOperations, satir: LISTE_SATIR })).catch((hata: unknown) => {
        console.error("[panel] son etkinlikler okunamadı", { organizationId, hata: hata instanceof Error ? hata.message : String(hata) });
        return null;
      })
    : Promise.resolve(null);
  const teslimlerSozu = canSeeOperations
    ? sure.olc("yaklasan_teslimler", supabase.from("operation_workflows").select("id,title,customer_name,due_date")
        .eq("organization_id", organizationId).in("status", [...activeStatuses]).gte("due_date", today)
        .order("due_date", { ascending: true }).order("created_at", { ascending: true }).limit(LISTE_SATIR))
    : Promise.resolve(null);

  const [
    { data: talepTarihleri, error: talepError },
    // hata-tamam: yalnızca selamlamadaki ad; düşerse selam adsız kalır, hiçbir sayı etkilenmez
    { data: me },
    { data: onboardingRow, error: onboardingError },
    { data: setupOrganization, error: setupOrganizationError },
    { count: memberCount, error: memberCountError },
    { count: talepToplami },
  ] = await sure.olc("ana_tur", Promise.all([
    // Talep hareketi: yalnızca son 28 günün oluşturulma tarihleri (sınırsız, sayım doğru).
    canSeeCrm ? supabase.from("crm_opportunities").select("created_at").eq("organization_id", organizationId).gte("created_at", seriBaslangici()) : none,
    supabase.from("hr_employees").select("full_name").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle(),
    canSetup ? supabase.from("organization_onboarding").select("completed_at").eq("organization_id", organizationId).maybeSingle() : none,
    canSetup ? supabase.from("organizations").select(`${ORGANIZATION_LEGAL_COLUMNS},logo_url,signature_stamp_url`).eq("id", organizationId).maybeSingle() : none,
    canSetup ? supabase.from("organization_memberships").select("user_id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("is_active", true) : none,
    // Kurulum adımı "ilk talebinizi girin" için: kurumda hiç talep var mı.
    canSetup && canSeeCrm ? supabase.from("crm_opportunities").select("id", { count: "exact", head: true }).eq("organization_id", organizationId) : none,
  ]));
  const [oncelikSonucu, teslimSonucu, etkinlikSatirlari] = await Promise.all([oncelikSozu, teslimlerSozu, etkinlikSozu]);
  if (teslimSonucu?.error) console.error("[panel] yaklaşan teslimler okunamadı", { organizationId, hata: teslimSonucu.error.message });
  const oncelikVerisi: OncelikVerisi | null = oncelikSonucu
    ? Object.fromEntries(ONCELIK_SEKMELERI.map(({ anahtar }) => [anahtar, {
        toplam: oncelikSonucu[anahtar].toplam,
        satirlar: oncelikSonucu[anahtar].takipler.map((t) => oncelikSatiri(t, oncelikAni)),
      }])) as OncelikVerisi
    : null;
  const teslimSatirlari: TeslimSatiri[] | null = teslimSonucu === null || teslimSonucu.error ? null
    : ((teslimSonucu.data ?? []) as { id: string; title: string; customer_name: string | null; due_date: string }[]).map((is) => {
        const rozet = dueBadge(is.due_date, today);
        return { id: is.id, baslik: formatSubject(is.title), musteri: formatPersonName(is.customer_name) || null, tarih: kisaTermin(is.due_date), tarihIso: is.due_date, kalan: rozet.label, ton: rozet.tone === "warning" ? "warning" : rozet.tone === "danger" ? "danger" : "info" };
      });

  /*
    Kurulum okumaları düşerse "Kuruluma devam et" yanlış görünebilir ya da
    kaybolabilir; ekranda ayrı bir kartı olmadığı için hata günlüğe yazılır.
    Talep hareketinin hatası kendi kartında (SeriKarti hata).
  */
  const kurulumHatalari = ([
    ["Kurulum durumu", onboardingError],
    ["Kurum bilgileri", setupOrganizationError],
    ["Ekip sayısı", memberCountError],
  ] as [string, { message: string } | null | undefined][])
    .filter((row): row is [string, { message: string }] => Boolean(row[1]));
  if (kurulumHatalari.length || talepError)
    console.error("[panel] ana sayfa sorguları okunamadı", {
      organizationId,
      role: membership.role,
      failures: [...kurulumHatalari, ...(talepError ? [["Talepler", talepError] as const] : [])].map(([label, error]) => `${label}: ${error.message}`),
    });

  const trend = gunlukSeri(((talepTarihleri ?? []) as { created_at: string }[]).map((row) => row.created_at), simdi());

  // Kurulum adımları: belgeler ve müşteri ekranı eksiksiz görünene kadar
  // "Kuruluma devam et" başlıkta durur; hepsi tamamlanınca kendiliğinden
  // kaybolur. Ölçütler Ayarlar'daki "Belge kimliği" ile aynıdır. Ekip adımı isteğe bağlı.
  type SetupStep = { key: string; title: string; note: string; href: string; done: boolean; optional?: boolean };
  const setupSteps: SetupStep[] = [];
  if (canSetup && setupOrganization) {
    const row = setupOrganization as Record<string, unknown> & { logo_url?: string | null; signature_stamp_url?: string | null };
    const legal = legalDetailsFrom(row);
    /* Ölçüt ortak: teklif/sözleşme ekranındaki uyarı da aynı listeyi
       soruyor (settings/legal-details · BELGEDE_ZORUNLU). */
    const eksikler = eksikResmiAlanlar(legal);
    const legalFilled = BELGEDE_ZORUNLU.length - eksikler.length;
    const legalComplete = !eksikler.length && !Object.keys(validateLegalDetails(legal)).length;
    const hasLogo = Boolean(row.logo_url);
    const hasSignature = Boolean(row.signature_stamp_url);
    const members = memberCount ?? 0;
    const talepVar = (talepToplami ?? 0) > 0;
    /*
      Kurum, resmi bilgiler ve kurumsal kimlik adımlarını yalnızca Kurum
      Sahibi kaydedebilir (settings.kurum.duzenle, RLS 20261212202715).
      Eskiden Yöneticiye de gösteriliyordu: "Kuruluma devam et" onu
      yapamayacağı bir ekrana götürüyor, adım hiç kapanmıyordu.
    */
    if (izin("settings.kurum.duzenle")) setupSteps.push(
      { key: "kurum", title: "Kurum ve marka", note: "Resmi ad, iletişim, logo ve marka rengi", href: "/panel/onboarding", done: Boolean((onboardingRow as { completed_at?: string | null } | null)?.completed_at) },
      { key: "resmi", title: "Resmi bilgiler ve IBAN", note: legalComplete ? "Belgelere otomatik yazılıyor" : `${legalFilled}/${BELGEDE_ZORUNLU.length} zorunlu alan dolu`, href: "/panel/settings?bolum=resmi-bilgiler", done: legalComplete },
      { key: "kimlik", title: "Logo ve kaşe-imza", note: hasLogo && hasSignature ? "Belgelerde görünüyor" : hasLogo ? "Kaşe-imza görseli eksik" : hasSignature ? "Logo eksik" : "Logo ve kaşe-imza görseli eksik", href: "/panel/settings?bolum=kurumsal-kimlik", done: hasLogo && hasSignature },
    );
    setupSteps.push(
      { key: "ekip", title: "Ekibinizi davet edin", note: members > 1 ? `${members} kişi panelde` : "Satış ve operasyon ekibinizi ekleyin", href: "/panel/hr", done: members > 1, optional: true },
    );
    if (canSeeCrm) setupSteps.push({ key: "talep", title: "İlk talebinizi girin", note: talepVar ? `${talepToplami} talep kayıtlı` : "Teklif, sözleşme ve takip buradan başlar", href: "/panel/crm", done: talepVar });
  }
  /* Düğmenin görünmesi ve gittiği adım aynı zorunlu listeden (OS-03,
     lib/kurulum-ilerlemesi.ts); isteğe bağlı ekip adımı ilerlemeye girmiyor. */
  const ilerleme = kurulumIlerlemesi(setupSteps);
  const showSetup = ilerleme.toplam > 0 && !ilerleme.bitti;
  const devamAdimi = ilerleme.zorunlu.find((step) => !step.done) ?? null;
  /* Gün bir: hiç kayıt yokken grafiğin boş cümlesi "ilk talebinizi girin" der. */
  const hicKayitYok = !trend.total && !trend.previous && !teslimSatirlari?.length && !etkinlikSatirlari?.length && (talepToplami ?? 0) === 0;

  const { greeting, date } = greetingLine();
  const firstName = formatPersonName(me?.full_name).split(" ")[0];
  const [talepFormu, crmSayilari, operasyonSayilari] = await Promise.all([talepFormuSozu, crmSayilariSozu, operasyonSayilariSozu]);
  const teslimSayisi = operasyonSayilari?.teslim ?? null;
  const gecikenSayisi = operasyonSayilari?.geciken ?? null;
  const sayiKartlari: AnaSayiKarti[] = [
    ...(crmSayilari ? [
      { anahtar: "talep" as const, baslik: "Yeni talepler", href: BEKLEYEN_LISTELER.talep, sonuc: crmSayilari.talep },
      { anahtar: "teklif" as const, baslik: "Yanıt bekleyen teklifler", href: BEKLEYEN_LISTELER.teklif, sonuc: crmSayilari.teklif },
      { anahtar: "sozlesme" as const, baslik: "İmza bekleyen sözleşmeler", href: BEKLEYEN_LISTELER.sozlesme, sonuc: crmSayilari.sozlesme },
    ] : []),
    ...(teslimSayisi ? [{ anahtar: "teslim" as const, baslik: "Bu hafta teslim", href: BEKLEYEN_LISTELER.teslim, sonuc: teslimSayisi }] : []),
  ];
  const kartHatalari = sayiKartlari.filter((k) => k.sonuc.hata);
  if (kartHatalari.length) console.error("[panel] ana ekran sayı kartları okunamadı", { organizationId, hatalar: kartHatalari.map((k) => `${k.baslik}: ${k.sonuc.hata}`) });
  if (gecikenSayisi?.hata) console.error("[panel] geciken işler sayılamadı", { organizationId, hata: gecikenSayisi.hata });

  /*
    Panelim (12.12.2026): kişinin gizlediği ana ekran kartları çizilmez.
    Yalnızca görünüm tercihi — kartın verisi zaten yetkiye göre okunuyor,
    gizlemek hiçbir yetkiyi değiştirmez; Ayarlar → Panelim'den geri açılır.
  */
  const { tercihler } = await panelTercihleriniOku();
  const kartAcik = (kod: AnaKartKodu) => !tercihler.anaKartlarGizli.includes(kod);

  sure.bitir();
  return (
    <GenelBakis
      sinif="dash-sabit dash-ana"
      baslik={<>{greeting}{firstName ? `, ${firstName}` : ""}</>}
      durum={<p className="dash-selam-tarih"><svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></svg>{date}</p>}
      eylem={<AnaEkranEylemleri
        kurulumHref={showSetup ? devamAdimi?.href ?? null : null}
        talep={talepFormu ? { ...talepFormu, canAssign: izin("crm.kayit.ata"), sorgulayabilir: izin("crm.musteri.sorgula") } : null}
      />}
    >
      {kartAcik("sayilar") ? <AnaSayiKartlari kartlar={sayiKartlari} /> : null}
      <AnaIzgara>
        {talepGirebilir && kartAcik("oncelikler") ? <Oncelikler veri={oncelikVerisi} href="/panel/crm/genel-bakis" /> : null}
        {canSeeOperations && kartAcik("teslimler") ? (
          <YaklasanTeslimler satirlar={teslimSatirlari} href="/panel/operations/isler?sira=termin"
            /* Sayı okunamadıysa bağlantı yine durur (sayısız): geciken işler kaybolmasın. */
            geciken={gecikenSayisi && (gecikenSayisi.sayi === null || gecikenSayisi.sayi > 0) ? { sayi: gecikenSayisi.sayi, href: BEKLEYEN_LISTELER.geciken } : null} />
        ) : null}
        {canSeeCrm && kartAcik("talep_hareketi") ? (
          <SeriKarti baslik="Talep hareketi" alt="Son 14 günde gelen talepler" seri={trend} adet="talep" hata={Boolean(talepError)}
            bos={hicKayitYok ? "İlk talebinizi girdiğinizde günlük dağılım burada çizilir." : "Son 14 günde yeni talep yok."}
            eylem={modulAcik("crm") ? { href: "/panel/crm?yeni=talep", etiket: "+ Yeni talep" } : undefined} />
        ) : null}
        {(canSeeCrm || canSeeOperations) && kartAcik("etkinlikler") ? <SonEtkinlikler satirlar={etkinlikSatirlari} /> : null}
      </AnaIzgara>
    </GenelBakis>
  );
}

/*
  Liste başına en fazla üç satır (masaüstünde ekrana sığsın diye; telefonda
  CSS ilkini gösterir). Eskiden Öncelikler sekiz, teslimler altı, etkinlikler
  sekiz satırdı ve ana ekran kendi içinde kayıyordu. Fazlası bölümün
  "Tüm takipler" / "Tüm işler" bağlantısında.
*/
const LISTE_SATIR = 3;

/*
  Öncelik satırı sunucuda biçimlenir: saat Türkiye saatiyle (tarayıcının
  dilimine bırakılsaydı yurt dışındaki personel başka saat görürdü).
  Zaman "Bugün 11:30" / "Yarın 09:00" / "5 Ara 14:00"; gecikmişse saat de
  kalır ("2 Ara 10:30 · 1 gün gecikti") — takipEtiketi tek başına
  saati düşürüyordu. Durum ilgili kaydın durumu (talep aşaması, teklif,
  sözleşme); kayda bağlı olmayan eski Takvim randevusu "Randevu".
*/
function oncelikSatiri(t: OncelikTakibi, an: Date): OncelikSatiri {
  const zamanAni = new Date(t.starts_at);
  const gecikti = zamanAni.getTime() < an.getTime();
  const etiket = takipEtiketi(zamanAni, an);
  const musteri = formatPersonName(t.musteri) || null;
  return {
    id: t.id,
    islem: t.title,
    ilgili: [musteri, t.kayitBasligi].filter(Boolean).join(" – ") || null,
    zaman: gecikti && !etiket.startsWith("Bugün") ? `${takipTarihSaati(zamanAni)} · ${etiket}` : etiket,
    zamanIso: t.starts_at,
    gecikti,
    durum: t.kayit_turu ? t.kayitDurumu : "Randevu",
    href: t.kayit_turu && t.kayit_id ? kayitAdresi(t.kayit_turu, t.kayit_id) : null,
  };
}
