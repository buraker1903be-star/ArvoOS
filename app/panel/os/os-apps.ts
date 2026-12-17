/*
  Şirket işletim sistemi: her modül bir "uygulama".

  Dock, uygulama başlatıcı, durum çubuğundaki uygulama adı ve Ctrl+K
  araması aynı listeden beslenir. Liste eski kenar menüsünün kuralını
  birebir izler (resolveNavigationGroups): kurumun açık modülleri, rolün
  gizlenen grupları ve kişiye özel gizlenen modüller. Menüde gizlemek
  yetkinin üçüncü katmanı (AGENTS.md); sunucu ve RLS kontrolleri ayrıca
  sayfalarda duruyor.

  Saf modül: Next/React/Supabase'e dokunmaz, birim testi os-apps.test.ts.
*/
import {
  normalizeModuleCode,
  resolveGroupHref,
  resolveNavigationGroups,
  type PanelModule,
} from "../panel-navigation-config";
import { analitikGorur, uygulamaBolumleri, type Bolum, type BolumErisimi } from "./os-bolumler";

export type OsIkon =
  | "home" | "crm" | "operations" | "finance" | "hr" | "documents" | "analitik"
  | "posta" | "messages" | "settings" | "apps" | "notifications" | "whatsapp"
  /* Kurucu konsolunun uygulamaları (os/konsol-apps.ts). */
  | "box" | "building" | "wallet" | "check" | "pulse" | "tag" | "repeat";

export type OsUygulama = {
  key: string;
  label: string;
  href: string;
  ikon: OsIkon;
  /** Bu yollarla başlayan her sayfa bu uygulamanın içinde sayılır. */
  yollar: string[];
  /** Okunmamış sayısı gibi rozet; 0 ya da yoksa gösterilmez. */
  rozet?: number;
  /** Uygulamanın bölümleri (os-bolumler.ts): ikinci dock ve Ctrl+K. */
  bolumler?: Bolum[];
  /** Yalnızca "Tüm uygulamalar"da (ve Ctrl+K'da); dock'ta yer kaplamaz. */
  yalnizBaslatici?: boolean;
  /*
    Yalnızca profil menüsünde (13.12.2026, Ayarlar): sol menü, ray, alt
    çubuk ve "Uygulamalar" penceresi göstermez; Ctrl+K, üst konum ve
    etkin uygulama kararı listede tutmaya devam eder.
  */
  profilMenusunde?: boolean;
  /**
   * Sol menüde kullanılacak KISA ad (26.11.2026, onaylı mockup).
   * Verilmezse `label` yazılır. Menüde yer dar ve mockup "Ürünler"
   * diyor; `label` ("Ürünler ve Fiyatlar") başlatıcıda, Ctrl+K'da ve
   * durum çubuğunda aynen kalıyor — iki ad tek kayıttan.
   */
  kisaEtiket?: string;
  /*
    YETKİ ALANI (26.11.2026). Menü girdisinin anahtarı ile yetki alanı
    normalde aynı; "Otomasyonlar" girdisi istisna: kendi ekranı yok,
    sistem sağlığının zamanlanmış işler sekmesini açıyor. Girdiyi ayrı
    bir alan yapmak, sistem yetkisi olmayan kurucuya tıklayınca
    reddedilen bir satır göstermek olurdu.
  */
  alan?: string;
};

/*
  `bolum`: bölümün KENDİ adı (Uygulamalar penceresinin sağ sütunu). `label`
  Ctrl+K içindir ve "Genel Bakış"ı "CRM genel bakış" diye ayırt eder; pencere
  sayfayı zaten modülün altında gösterdiği için kısa adı kullanır.
*/
export type OsSayfa = { label: string; href: string; uygulama: string; bolum?: string };

const GRUP_IKONU: Record<string, OsIkon> = {
  crm: "crm",
  operations: "operations",
  finance: "finance",
  hr: "hr",
  documents: "documents",
  analitik: "analitik",
};

export function osUygulamalari({
  modules,
  role,
  hiddenModuleKeys,
  posta,
  mesajlar,
  docentlik,
  erisim,
}: {
  modules: PanelModule[];
  role?: string;
  hiddenModuleKeys?: Iterable<string>;
  posta?: { okunmamis: number } | null;
  mesajlar?: { okunmamis: number } | null;
  /** Doçentlik puan hesaplayıcısı: kurumda açık + crm.docentlik.kullan (çağıran hesaplar). */
  docentlik?: boolean;
  /** Bölümlerin yetki kuralları için; verilmezse yalnızca herkese açık bölümler. */
  erisim?: Omit<BolumErisimi, "modules">;
}): OsUygulama[] {
  const bolumErisimi: BolumErisimi = { modules, yetkiler: erisim?.yetkiler ?? new Set(), isPlatformOwner: erisim?.isPlatformOwner };
  const gruplar = resolveNavigationGroups(modules, role, new Set(hiddenModuleKeys ?? []))
    .filter((grup) => grup.acik);

  const uygulamalar: OsUygulama[] = [
    { key: "home", label: "Ana ekran", href: "/panel", ikon: "home", yollar: [] },
  ];
  for (const grup of gruplar) {
    /* Analitik yetenekle (os-bolumler.ts analitikGorur): modül ve rol açık olsa da yeteneği olmayana menüde yok. */
    if (grup.key === "analitik" && !analitikGorur(bolumErisimi)) continue;
    const bolumler = uygulamaBolumleri(grup.key, bolumErisimi);
    /* Arşiv'in kendi ekranı yok: girdi kişinin erişebildiği İLK alt sayfayı
       açar; erişebildiği alt sayfa yoksa menüde de yok. */
    if (grup.key === "documents" && !bolumler.length) continue;
    const href = grup.key === "documents" ? bolumler[0].href : resolveGroupHref(grup);
    const yollar = [...new Set([
      `/panel/${grup.key}`,
      ...(grup.key === "documents" ? ["/panel/arsiv"] : []),
      ...grup.items.map((item) => `/panel/${item.code}`),
      ...grup.items.map((item) => `/panel/${normalizeModuleCode(item.code)}`),
    ])];
    uygulamalar.push({ key: grup.key, label: grup.label, href, ikon: GRUP_IKONU[grup.key] ?? "apps", yollar, ...(bolumler.length ? { bolumler } : {}) });
  }
  /*
    WhatsApp (2026-10): eskiden CRM'in ikinci dock'unda bir bölümdü; kurum
    sahibinin isteğiyle "Tüm uygulamalar"da ayrı uygulama. Sayfası CRM'in
    içinde (/panel/crm/whatsapp), CRM açıksa görünür; dock'ta yer kaplamaz.
  */
  if (gruplar.some((grup) => grup.key === "crm")) {
    uygulamalar.push({ key: "whatsapp", label: "WhatsApp", href: "/panel/crm/whatsapp", ikon: "whatsapp", yollar: ["/panel/crm/whatsapp"], yalnizBaslatici: true });
  }
  /*
    Posta ve Mesajlar dock'ta değil, "Tüm uygulamalar"da (kurum sahibinin
    isteği, 2026-10). Dock gün içinde sürekli girilen bölümler için;
    ikisi de gün boyu açık tutulan değil, gidip gelinen ekranlar.

    Mesajlar zaten üst çubukta kendi çekmecesiyle duruyor
    (MessagesDrawer) ve okunmamış sayısı orada görünüyor, yani dock'taki
    girdi ikinci bir kopyaydı. Postanın okunmamış rozeti ise yalnızca
    dock'ta çiziliyordu; kaldırınca o sayı hiçbir yerde görünmüyor —
    gerekirse üst çubuğa kendi düğmesi eklenir.
  */
  if (posta) {
    uygulamalar.push({ key: "posta", label: "Posta", href: "/panel/posta", ikon: "posta", yollar: ["/panel/posta"], rozet: posta.okunmamis, yalnizBaslatici: true });
  }
  if (mesajlar) {
    uygulamalar.push({ key: "messages", label: "Mesajlar", href: "/panel/messages", ikon: "messages", yollar: ["/panel/messages"], rozet: mesajlar.okunmamis, yalnizBaslatici: true });
  }
  /*
    Doçentlik Puan Hesaplayıcısı (13.12.2026): ilk aşamada yalnızca
    AkademikMerkez'in yetkilileri. Ana navigasyonda (sol menü, dock, alt
    çubuk) YOK; "Uygulamalar" penceresinden ve Ctrl+K'dan açılır.
    Sayfası CRM'in içinde değil: CRM'in sol menüsüne bölüm olarak
    girseydi ana navigasyona eklenmiş olurdu.
  */
  if (docentlik && gruplar.some((grup) => grup.key === "crm")) {
    uygulamalar.push({ key: "docentlik", label: "Doçentlik Puan Hesaplayıcısı", href: "/panel/docentlik", ikon: "check", yollar: ["/panel/docentlik"], yalnizBaslatici: true });
  }
  uygulamalar.push({ key: "settings", label: "Ayarlar", href: "/panel/settings", ikon: "settings", yollar: ["/panel/settings"], profilMenusunde: true });
  return uygulamalar;
}

/*
  DOCK, MOBİL ALT ÇUBUK VE UYGULAMALAR PANELİ AYNI LİSTEDEN (10.11.2026).

  Eskiden masaüstünde yüzen dock, telefonda dock'un "alt sekme çubuğu"
  hâli vardı; ikisi de bu listeyi kullanıyordu ama hangi uygulamanın
  telefonda öne çıkacağı CSS'teki bir sıra seçicisine (nth-child) gömülüydü
  ve sırayı modül listesinin sırası belirliyordu. Seçim artık burada,
  saf ve testli (tests/unit/os-apps.test.ts).

  Yetki burada YENİDEN hesaplanmıyor: liste osUygulamalari'nin çıktısı,
  yani kurumun açık modülleri + rolün gizlenen grupları + kişiye özel
  gizlenenler zaten süzülmüş durumda. İki menü de yalnızca bu listeyi
  dağıtıyor; birinde görünen yetkisiz bir modül ötekinde de görünürdü.
*/

/**
 * Telefonda öne çıkan uygulamaların sırası. Gerekçe mevcut kullanım
 * akışı: telefondaki "Bugün" panelinin kısayolları Yeni talep, İşlerim,
 * Pano ve Talepler (CRM ve Operasyon); sahadaki personel adımını
 * telefondan tamamlıyor. Finans günlük tahsilat kutusuyla üçüncü sırada.
 * Mesajlar ve bildirimler üst çubukta kendi düğmelerinde.
 */
export const MOBIL_ONCELIK: readonly string[] = ["crm", "operations", "finance", "hr", "documents", "analitik"];

/**
 * Ana ekran dahil en fazla dört giriş; geri kalanı "Daha fazla"da.
 * `tercih` (12.12.2026, Panelim): kişinin menü sırası öncelik olur ve
 * menüde gizlediği modül alt çubuğa çıkmaz — "Daha fazla"da kalır, yani
 * yalnızca görünürlük değişir, erişim değil.
 */
export function mobilAltCubuk(uygulamalar: OsUygulama[], sinir = 4, tercih?: { sira: readonly string[]; gizli: readonly string[] }): { birincil: OsUygulama[]; digerleri: OsUygulama[] } {
  const home = uygulamalar.find((u) => u.key === "home");
  const oncelik = tercih?.sira.length ? tercih.sira : MOBIL_ONCELIK;
  const gizli = new Set(tercih?.gizli ?? []);
  const sira = (u: OsUygulama) => {
    const i = oncelik.indexOf(u.key);
    return i === -1 ? oncelik.length : i;
  };
  const adaylar = uygulamalar
    .map((u, i) => ({ u, i }))
    .filter(({ u }) => u.key !== "home" && u.key !== "settings" && !u.yalnizBaslatici && !gizli.has(u.key))
    .sort((a, b) => sira(a.u) - sira(b.u) || a.i - b.i)
    .map(({ u }) => u);
  const birincil = [...(home ? [home] : []), ...adaylar].slice(0, sinir);
  const secilen = new Set(birincil.map((u) => u.key));
  return { birincil, digerleri: uygulamalar.filter((u) => !secilen.has(u.key) && !u.profilMenusunde) };
}


/**
 * Açık sayfanın uygulaması. En uzun eşleşen yol kazanır; "/panel/crm"
 * "/panel/crmx" ile eşleşmez. Ana ekran yalnızca tam "/panel".
 */
export function etkinUygulama(uygulamalar: OsUygulama[], yol: string): OsUygulama | null {
  if (yol === "/panel" || yol === "/panel/") return uygulamalar.find((u) => u.key === "home") ?? null;
  let enIyi: OsUygulama | null = null;
  let enUzun = 0;
  for (const uygulama of uygulamalar) {
    for (const onek of uygulama.yollar) {
      if ((yol === onek || yol.startsWith(`${onek}/`)) && onek.length > enUzun) {
        enIyi = uygulama;
        enUzun = onek.length;
      }
    }
  }
  return enIyi;
}

/*
  Ctrl+K'daki sayfalar uygulamaların BÖLÜMLERİNDEN (os-bolumler.ts) gelir;
  eskiden burada elle yazılmış ayrı bir liste vardı ve sekmelerle
  ayrışıyordu. Yalnızca kişinin dock'unda olan uygulamaların, yetkisinin
  yettiği bölümleri önerilir.
*/
export function osSayfalari(uygulamalar: OsUygulama[]): OsSayfa[] {
  const sayfalar: OsSayfa[] = uygulamalar.flatMap((u) => (u.bolumler ?? []).map((b) => ({ label: b.label === "Genel Bakış" ? `${u.label} genel bakış` : b.label, href: b.href, uygulama: u.key, bolum: b.label })));
  // Bölümü olmayan, yalnızca başlatıcıdaki uygulamalar (WhatsApp) Ctrl+K'da da bulunsun.
  for (const u of uygulamalar) if (u.yalnizBaslatici) sayfalar.push({ label: u.label, href: u.href, uygulama: u.key });
  sayfalar.push({ label: "Bildirimler", href: "/panel/notifications", uygulama: "home" });
  // Kullanım kılavuzu (30.10.2026): "nasıl yapılır" diye arayan Ctrl+K'dan bulsun.
  sayfalar.push({ label: "Kullanım kılavuzu", href: "/panel/kilavuz", uygulama: "home" });
  return sayfalar;
}

/** Avatar için baş harfler: "burak erdoğan" → "BE". Türkçe büyük harf (i → İ). */
export function basHarfler(ad: string): string {
  /*
    HARFLE BAŞLAMAYAN PARÇA ATLANIYOR (30.11.2026). Eskiden ilk iki
    parçanın ilk karakteri alınıyordu, karakterin harf olup olmadığına
    bakılmadan: personel kaydı olmayan kurucunun adı role düşüyor
    ("Kurucu / Owner") ve avatarda "K/" yazıyordu. Ayıraç bir baş harf
    değildir.
  */
  const parcalar = ad.split(/\s+/).filter((parca) => /\p{L}/u.test(parca[0] ?? ""));
  return parcalar.slice(0, 2).map((parca) => parca[0]!.toLocaleUpperCase("tr")).join("") || "?";
}

/** Türkçe büyük/küçük harf ve aksan duyarsız arama (İ/ı, ş/s…). */
export function aramaAnahtari(metin: string): string {
  return metin
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/* Ctrl+K → "Müşteri sorgula" penceresi (crm/customer-lookup.tsx). Ad burada:
   palet, pencerenin bütün kodunu kabuğa çekmeden olayı gönderebilsin. */
export const MUSTERI_SORGU_OLAYI = "os:musteri-sorgula";

/* Anlık bir değişiklik sayfayı tazelediğinde durum çubuğu kısa süre
   "Güncellendi" der (os-canli-yenile.tsx yazar, os-status.tsx dinler). */
export const CANLI_GUNCELLEME_OLAYI = "os:guncellendi";

/*
  Hangi sayfa hangi tabloların değişikliğiyle kendiliğinden tazelenir
  (os-canli-yenile.tsx). Yalnızca LİSTE ve ÖZET ekranları: detay ve form
  sayfalarında başkasının değişikliğiyle ekranın kıpırdaması, yazılan
  formun altından verinin kaymasına yol açar. İş panosu da dışarıda:
  sürükle-bırak sırasında tazeleme kartı elden kaçırır.
*/
const CRM_TABLOLARI = ["crm_opportunities", "crm_proposals", "crm_contracts", "activity_logs"];
const CANLI_SAYFALAR: Record<string, string[]> = {
  // Ana ekran: talep trendi + dört liste (operasyon, aşama, müşteri mesajı, posta).
  "/panel": ["crm_opportunities", "operation_workflows", "operation_steps", "customer_file_messages", "mail_threads"],
  "/panel/crm": CRM_TABLOLARI,
  "/panel/crm/genel-bakis": CRM_TABLOLARI,
  "/panel/crm/proposals": CRM_TABLOLARI,
  "/panel/crm/contracts": CRM_TABLOLARI,
  "/panel/operations": ["operation_workflows"],
  "/panel/operations/isler": ["operation_workflows"],
};

export function canliTablolar(yol: string): string[] {
  const temiz = yol.length > 1 ? yol.replace(/\/+$/, "") : yol;
  return CANLI_SAYFALAR[temiz] ?? [];
}

/*
  TELEFONDA GERİ (12.10.2026). Ana ekrana eklenen panel tarayıcı çubuğu
  olmadan açılıyor; iPhone'da bu kipte geri tuşu da kenardan kaydırma da
  yok. Talep detayından listeye dönmenin tek yolu alttaki sekmeye basıp
  baştan gelmekti. Üst çubuktaki geri düğmesi (os-geri.tsx) alt
  sayfalarda görünür; kök sayfalar alt çubuk ve bölüm menüsünden zaten
  erişilenler (uygulamanın ve bölümlerinin kendi adresi).
*/
const yolKoku = (href: string) => href.split(/[?#]/)[0].replace(/\/+$/, "") || "/";

/** Alt çubuktan ya da bölüm menüsünden doğrudan açılan sayfa mı (geri düğmesi gerekmez)? */
export function kokSayfaMi(uygulamalar: OsUygulama[], yol: string): boolean {
  const y = yolKoku(yol);
  if (y === "/panel") return true;
  return uygulamalar.some((u) => yolKoku(u.href) === y || (u.bolumler ?? []).some((b) => yolKoku(b.href) === y));
}

/**
 * Uygulama içi geçmiş yokken (bildirimden, bağlantıdan açılan sayfa) geri
 * nereye gider: sayfayı kapsayan en yakın bölüm ya da uygulama; yoksa ana ekran.
 */
export function geriHedefi(uygulamalar: OsUygulama[], yol: string): string {
  const y = yolKoku(yol);
  let hedef = "/panel";
  let uzunluk = 0;
  for (const u of uygulamalar) {
    // Uygulamanın yol öneki (ör. /panel/crm) bir adres değil, kapsam: oraya
    // değil uygulamanın ana sayfasına dönülür. Aynı uzunlukta bölüm varsa bölüm kazanır.
    const adaylar = [
      { kok: yolKoku(u.href), hedef: u.href },
      ...(u.bolumler ?? []).map((b) => ({ kok: yolKoku(b.href), hedef: b.href })),
      ...u.yollar.map((onek) => ({ kok: yolKoku(onek), hedef: u.href })),
    ];
    for (const aday of adaylar) {
      if (aday.kok !== y && y.startsWith(`${aday.kok}/`) && aday.kok.length > uzunluk) {
        hedef = aday.hedef;
        uzunluk = aday.kok.length;
      }
    }
  }
  return hedef;
}
