/*
  AYARLAR GEZİNMESİ VE ARAMASI — tek kaynak (12.12.2026, Ayarlar yönetim
  merkezi, onaylı yerleşim görseli).

  Başlıklar: Genel Bakış, Hesabım, Güvenlik, Tercihler (17.12.2026;
  Panelim, Tercihler'in "Panel düzeni" alt bölümü oldu), Kurum ve Marka,
  Hizmet Kataloğu, İş Akışları, Belge Şablonları, Erişim ve Yetkiler,
  Entegrasyonlar, Denetim, Analitik Kurulumu (yalnızca analitik.yonet).
  Mevcut ayar ekranları bu başlıkların ALT bölümleri oldu; eski
  adresler (/panel/settings?bolum=resmi-bilgiler, …/permissions) aynen
  çalışıyor, yalnızca hangi başlığın altında göründükleri burada.

  Ayarlar içindeki arama ve Ctrl+K'nın ayar sonuçları AYNI listeden ve
  aynı erişim kuralından gelir: kişinin açamayacağı bir ekran aramada
  çıkmaz. Kural sayfaların kendi kuralının aynısı (menüde gizlemek
  yetkinin üçüncü katmanı; sayfa ve sunucu işlemi ayrıca denetler).

  Saf modül: birim testi tests/unit/ayarlar-gezinme.test.ts.
*/

import { etiket } from "./panel-dil";

export type AyarErisimi = {
  yetkiler: ReadonlySet<string>;
  /** Kurumun açık modül kodları. */
  moduller: ReadonlySet<string>;
};

export type AyarAltBolum = {
  /** settings sayfasının ?bolum= değeri ya da kendi rotası olan ekranın anahtarı. */
  id: string;
  label: string;
  href: string;
  /** Aramada eşleşen ek sözcükler (alan adları, eş anlamlılar). */
  sozcukler?: string[];
  /** İngilizce panelde de bulunabilsin diye aranan İngilizce karşılıklar (adın İngilizcesi ETIKETLER_EN'den ayrıca eklenir). */
  en?: string[];
  /**
    Ekranın içindeki tek tek ayarlar (17.12.2026): "2FA", "tema", "parola"
    araması ekranın kendisine değil o karta (çapa) gitsin. Öğesi olan
    alt bölüm aramada kendi adıyla ayrıca çıkmaz; yoksa aynı sorgu iki
    satır verir ("Profil ve parola" + "Parola").
  */
  ogeler?: AyarOgesi[];
  gorur?: (e: AyarErisimi) => boolean;
};

export type AyarOgesi = { label: string; href: string; sozcukler: string[]; en: string[] };

export type AyarBolumu = {
  key: string;
  label: string;
  aciklama: string;
  ikon: string;
  href: string;
  gorur: (e: AyarErisimi) => boolean;
  alt: AyarAltBolum[];
};

const herkes = () => true;
const yetki = (k: string) => (e: AyarErisimi) => e.yetkiler.has(k);
const modul = (k: string) => (e: AyarErisimi) => e.moduller.has(k);
/* Bağlantı formları yalnızca kurumu yönetene açılır (sayfa da entegrasyon verisini yalnızca ona okur). */
const entegrasyonGorur = (e: AyarErisimi) => e.yetkiler.has("settings.kurum.yonet") || e.yetkiler.has("settings.entegrasyon.yonet");
/* Analitik Kurulumu (17.12.2026): modül açık VE analitik.yonet. Sayfanın
   yerleşimi (app/panel/settings/analitik-kurulumu/layout.tsx) ve site
   ekle/sil işlemleri (app/panel/analitik/actions.ts) aynı kuralı
   sunucuda ayrıca uygular. */
const analitikKurulumGorur = (e: AyarErisimi) => e.moduller.has("analitik") && e.yetkiler.has("analitik.yonet");

export const AYAR_BOLUMLERI: readonly AyarBolumu[] = [
  {
    key: "genel-bakis", label: "Genel Bakış", ikon: "grid", href: "/panel/settings",
    aciklama: "Dikkat gerektiren ayarlar ve son değişiklikler",
    gorur: herkes,
    alt: [{ id: "genel-bakis", label: "Genel Bakış", href: "/panel/settings", sozcukler: ["dikkat", "özet", "görevler"], en: ["overview", "attention", "summary"] }],
  },
  /* Hesabım / Güvenlik / Tercihler (17.12.2026): kişinin KENDİ hesabı —
     herkese açık, kurum yetkisi istemez. Eskiden tema ve tablo yoğunluğu
     Panelim'de (kurum başına) duruyordu; hesap düzeyine taşındı.
     Panelim'in kalanı (menü, başlangıç, vurgu, kartlar) Tercihler'in
     "Panel düzeni" alt bölümü oldu, adresi (?bolum=panelim) aynı. */
  {
    key: "hesabim", label: "Hesabım", ikon: "user", href: "/panel/settings/hesabim",
    aciklama: "Profil ve parola",
    gorur: herkes,
    alt: [{
      id: "hesabim", label: "Profil ve parola", href: "/panel/settings/hesabim", sozcukler: ["profil", "parola"], en: ["account", "profile", "password"],
      ogeler: [
        { label: "Profil bilgileri", href: "/panel/settings/hesabim#hsp-profil", sozcukler: ["profil", "ad soyad", "isim", "telefon", "e-posta", "unvan"], en: ["profile", "name", "full name", "phone", "email", "title"] },
        { label: "Parola değiştir", href: "/panel/settings/hesabim#hsp-parola", sozcukler: ["parola", "şifre", "parola değiştir", "şifre değiştir"], en: ["password", "change password"] },
      ],
    }],
  },
  {
    key: "guvenlik", label: "Güvenlik", ikon: "shield", href: "/panel/settings/guvenlik",
    aciklama: "İki adımlı doğrulama ve oturumlar",
    gorur: herkes,
    alt: [{
      id: "guvenlik", label: "İki adımlı doğrulama ve oturumlar", href: "/panel/settings/guvenlik", sozcukler: ["2fa", "oturum"], en: ["security", "two-step", "sessions"],
      ogeler: [
        { label: "İki adımlı doğrulama (2FA)", href: "/panel/settings/guvenlik#hsp-2fa", sozcukler: ["2fa", "iki adımlı", "iki aşamalı", "doğrulama uygulaması", "authenticator", "qr", "kod"], en: ["2fa", "two-step verification", "two-factor", "mfa", "authenticator", "qr code"] },
        { label: "Açık oturumlar", href: "/panel/settings/guvenlik#hsp-oturumlar", sozcukler: ["oturum", "cihaz", "tarayıcı", "oturumu kapat", "çıkış"], en: ["sessions", "devices", "browser", "sign out", "log out"] },
        { label: "Kurtarma kodları", href: "/panel/settings/guvenlik#hsp-kurtarma", sozcukler: ["kurtarma kodu", "telefonu kaybettim", "hesap kurtarma"], en: ["recovery codes", "lost phone", "account recovery", "backup codes"] },
      ],
    }],
  },
  {
    key: "tercihler", label: "Tercihler", ikon: "monitor", href: "/panel/settings/tercihler",
    aciklama: "Tema, dil, bildirimler, tablo",
    gorur: herkes,
    alt: [
      {
        id: "tercihler", label: "Tema, dil, bildirimler, tablo", href: "/panel/settings/tercihler", sozcukler: ["tercih"], en: ["preferences"],
        ogeler: [
          { label: "Tema", href: "/panel/settings/tercihler#hsp-gorunum", sozcukler: ["tema", "koyu", "açık", "karanlık", "aydınlık", "sistem", "görünüm"], en: ["theme", "dark", "light", "dark mode", "system", "appearance"] },
          { label: "Dil", href: "/panel/settings/tercihler#hsp-gorunum", sozcukler: ["dil", "ingilizce", "türkçe", "english", "arayüz dili"], en: ["language", "english", "turkish", "locale"] },
          { label: "Tablo görünümü", href: "/panel/settings/tercihler#hsp-gorunum", sozcukler: ["tablo görünümü", "tablo", "kompakt", "rahat", "yoğunluk", "satır yüksekliği"], en: ["table view", "table", "compact", "comfortable", "density", "row height"] },
          { label: "Bildirim tercihleri", href: "/panel/settings/tercihler#hsp-bildirim", sozcukler: ["bildirim", "bildirim tercihleri", "anlık bildirim", "posta uyarısı", "kanal", "telefon bildirimi"], en: ["notifications", "push notifications", "notification preferences", "mail alert", "channels"] },
        ],
      },
      { id: "panelim", label: "Panel düzeni", href: "/panel/settings?bolum=panelim", sozcukler: ["panelim", "vurgu rengi", "renk", "başlangıç sayfası", "menü sırası", "menü görünürlüğü", "ana ekran kartları"], en: ["panel layout", "accent colour", "accent color", "start page", "menu order", "home cards"] },
    ],
  },
  {
    key: "kurum", label: "Kurum ve Marka", ikon: "building", href: "/panel/settings?bolum=genel",
    aciklama: "Kurum bilgileri, resmi bilgiler, kurumsal kimlik ve alan adı",
    gorur: herkes,
    alt: [
      { id: "genel", label: "Kurum bilgileri", href: "/panel/settings?bolum=genel", sozcukler: ["kurum", "paket", "modüller", "ekip", "sektör"], en: ["organisation", "organization", "company", "plan", "modules", "team", "industry"] },
      { id: "resmi-bilgiler", label: "Resmi bilgiler", href: "/panel/settings?bolum=resmi-bilgiler", sozcukler: ["ticari unvan", "adres", "vergi dairesi", "vergi no", "iban", "banka", "mersis"], en: ["legal name", "address", "tax office", "tax number", "iban", "bank"] },
      { id: "kurumsal-kimlik", label: "Kurumsal kimlik", href: "/panel/settings?bolum=kurumsal-kimlik", sozcukler: ["logo", "marka rengi", "sekme simgesi", "kaşe", "imza", "belge altbilgisi", "iletişim"], en: ["logo", "brand", "brand colour", "favicon", "stamp", "signature", "footer", "contact"] },
      { id: "alan-adi", label: "Alan adı", href: "/panel/settings?bolum=alan-adi", sozcukler: ["özel alan adı", "domain", "dns"], en: ["custom domain", "domain", "dns"] },
    ],
  },
  {
    key: "hizmet", label: "Hizmet Kataloğu", ikon: "box", href: "/panel/settings?bolum=hizmet-turleri",
    aciklama: "Hizmetler ve talep formundaki hizmet türleri",
    gorur: herkes,
    alt: [{ id: "hizmet-turleri", label: "Hizmet türleri", href: "/panel/settings?bolum=hizmet-turleri", sozcukler: ["hizmet", "katalog", "talep formu"], en: ["services", "catalogue", "catalog", "request form"] }],
  },
  {
    key: "akis", label: "İş Akışları", ikon: "flow", href: "/panel/settings?bolum=adim-sablonlari",
    aciklama: "Operasyon adım şablonları ve devir formu",
    gorur: modul("operations"),
    alt: [
      { id: "adim-sablonlari", label: "Adım şablonları", href: "/panel/settings?bolum=adim-sablonlari", sozcukler: ["iş akışı", "görev sırası", "adımlar", "operasyon"], en: ["workflow", "steps", "task order", "operations"] },
      { id: "devir-formu", label: "Devir formu", href: "/panel/settings?bolum=devir-formu", sozcukler: ["operasyona devir", "devir soruları"], en: ["handover", "handover questions"] },
    ],
  },
  {
    key: "sablon", label: "Belge Şablonları", ikon: "doc", href: "/panel/settings?bolum=belge-sablonlari",
    aciklama: "Teklif ve sözleşme tasarımcısı, belge metinleri",
    gorur: herkes,
    /* Tasarımcı (13.12.2026): A4 düzeni (bloklar) şablonda, maddelerin metni
       Belge metinleri'nde — şablonun Koşullar bloğu o metni çizer. */
    alt: [
      { id: "belge-sablonlari", label: "Teklif ve sözleşme şablonları", href: "/panel/settings?bolum=belge-sablonlari", sozcukler: ["teklif şablonu", "sözleşme şablonu", "tasarımcı", "A4", "PDF düzeni", "logo", "yayımla"], en: ["proposal template", "contract template", "designer", "pdf layout", "publish"] },
      { id: "belge-metinleri", label: "Belge metinleri", href: "/panel/settings?bolum=belge-metinleri", sozcukler: ["madde", "metin", "koşullar"], en: ["clauses", "texts", "terms"] },
    ],
  },
  {
    key: "erisim", label: "Erişim ve Yetkiler", ikon: "users", href: "/panel/settings/permissions",
    aciklama: "Rol ve kişi bazlı modül ve işlem yetkileri",
    gorur: yetki("settings.yetki.yonet"),
    alt: [
      { id: "permissions", label: "Rol ve modül yetkileri", href: "/panel/settings/permissions", sozcukler: ["yetkilendirme", "rol", "izin", "modül erişimi"], en: ["permissions", "roles", "access", "module access"] },
      { id: "permissions-kisiler", label: "Kişi yetkileri", href: "/panel/settings/permissions?bolum=kisiler", sozcukler: ["kullanıcı erişimi", "istisna", "personel yetkisi"], en: ["user access", "exceptions", "staff permissions"] },
    ],
  },
  {
    key: "entegrasyon", label: "Entegrasyonlar", ikon: "plug", href: "/panel/settings?bolum=entegrasyonlar",
    aciklama: "Ödeme sağlayıcıları, WhatsApp ve ortak posta kutusu",
    gorur: entegrasyonGorur,
    alt: [{ id: "entegrasyonlar", label: "Bağlantılar", href: "/panel/settings?bolum=entegrasyonlar", sozcukler: ["whatsapp", "posta", "gmail", "google", "ödeme", "paytr", "iyzico", "sanal pos"], en: ["integrations", "whatsapp", "mail", "email", "gmail", "payment", "virtual pos"] }],
  },
  {
    key: "denetim", label: "Denetim", ikon: "shield", href: "/panel/settings/denetim",
    aciklama: "Kurum ayarı ve yetki değişikliklerinin kaydı",
    gorur: yetki("settings.denetim.gor"),
    alt: [{ id: "denetim", label: "Denetim kayıtları", href: "/panel/settings/denetim", sozcukler: ["denetim", "geçmiş", "log", "kim değiştirdi"], en: ["audit", "history", "log", "who changed"] }],
  },
  /* Eskiden Analitik → Kurulum (/panel/analitik/kurulum) modülün kendi
     menüsündeydi; site ve takip kodu bir kez kurulan bir ayar olduğu için
     17.12.2026'da Ayarlar'a taşındı. Eski adres buraya yönlenir (307,
     next.config.ts). */
  {
    key: "analitik-kurulumu", label: "Analitik Kurulumu", ikon: "chart", href: "/panel/settings/analitik-kurulumu",
    aciklama: "Takip edilen siteler ve web sitesine eklenecek takip kodu",
    gorur: analitikKurulumGorur,
    alt: [{ id: "analitik-kurulumu", label: "Siteler ve takip kodu", href: "/panel/settings/analitik-kurulumu", sozcukler: ["analitik", "kurulum", "site", "takip kodu", "script", "head", "web sitesi", "ziyaretçi"], en: ["analytics", "setup", "site", "tracking code", "script", "website", "visitors"] }],
  },
];

export function gorunenAyarBolumleri(e: AyarErisimi): AyarBolumu[] {
  return AYAR_BOLUMLERI.filter((b) => b.gorur(e)).map((b) => ({ ...b, alt: b.alt.filter((a) => !a.gorur || a.gorur(e)) }));
}

/*
  Açık ekranın başlığı. Kendi rotası olanlar (permissions, denetim, analitik-kurulumu) yoldan;
  settings sayfası ?bolum= değerinden. Tanınmayan ya da görünmeyen bolum
  değeri Genel Bakış sayılır (sayfa da öyle çiziyor).
*/
export function etkinAyarBolumu(bolumler: readonly AyarBolumu[], yol: string, bolumParam: string | null): { bolum: AyarBolumu | null; alt: AyarAltBolum | null } {
  if (yol.startsWith("/panel/settings/permissions")) {
    const b = bolumler.find((x) => x.key === "erisim") ?? null;
    const kisi = yol !== "/panel/settings/permissions" || bolumParam === "kisiler";
    return { bolum: b, alt: b?.alt.find((a) => a.id === (kisi ? "permissions-kisiler" : "permissions")) ?? null };
  }
  if (yol.startsWith("/panel/settings/belge-sablonlari")) {
    const b = bolumler.find((x) => x.key === "sablon") ?? null;
    return { bolum: b, alt: b?.alt.find((a) => a.id === "belge-sablonlari") ?? null };
  }
  if (yol.startsWith("/panel/settings/analitik-kurulumu")) {
    const b = bolumler.find((x) => x.key === "analitik-kurulumu") ?? null;
    return { bolum: b, alt: b?.alt[0] ?? null };
  }
  for (const k of ["hesabim", "guvenlik", "tercihler"]) {
    if (yol.startsWith(`/panel/settings/${k}`)) {
      const b = bolumler.find((x) => x.key === k) ?? null;
      return { bolum: b, alt: b?.alt[0] ?? null };
    }
  }
  if (yol.startsWith("/panel/settings/denetim")) {
    const b = bolumler.find((x) => x.key === "denetim") ?? null;
    return { bolum: b, alt: b?.alt[0] ?? null };
  }
  const id = bolumParam || "genel-bakis";
  for (const b of bolumler) {
    const a = b.alt.find((x) => x.id === id);
    if (a) return { bolum: b, alt: a };
  }
  const genel = bolumler.find((x) => x.key === "genel-bakis") ?? null;
  return { bolum: genel, alt: genel?.alt[0] ?? null };
}

/**
  Arama girdisi. `grup` sonucun altında çizileceği ayar başlığı (Hesabım,
  Güvenlik, Tercihler, Kurum ve Marka…), `sira` o başlığın menüdeki yeri:
  sonuçlar başlık başlık, menüyle aynı sırada gösterilir.
*/
export type AyarAramaGirdisi = {
  baslik: string; grup: string; sira: number; yol: string; href: string; sozcukler: string[];
  /** Başlığın İngilizcesi ve ÖĞENİN KENDİ sözcükleri (bölümden miras kalanlar hariç): sıralamada öne geçer. */
  kendi?: string[];
};

/*
  Aranabilir ekranlar: yalnızca görünen başlıkların görünen alt bölümleri
  (ve onların içindeki ayarlar). Erişim kuralı menüyle aynı: kişinin
  açamayacağı ekran aramada da çıkmaz.

  İKİ DİL (17.12.2026): her girdi Türkçe adı, İngilizce adı
  (ETIKETLER_EN) ve iki dildeki anahtar sözcükleriyle aranır. Panel
  İngilizceyken "password" da "parola" da Parola'yı bulur — kullanıcı
  hangi dilde düşünüyorsa. Eskiden yalnızca Türkçe sözcükler vardı.
*/
export function ayarAramaGirdileri(e: AyarErisimi): AyarAramaGirdisi[] {
  const enAd = (tr: string) => etiket("en", tr);
  return gorunenAyarBolumleri(e).flatMap((b, sira) =>
    b.alt.flatMap((a): AyarAramaGirdisi[] => {
      const bolumSozcukleri = [b.label, enAd(b.label), b.aciklama, enAd(b.aciklama)];
      if (a.ogeler?.length) {
        return a.ogeler.map((o) => ({
          baslik: o.label, grup: b.label, sira, yol: `Ayarlar › ${b.label}`, href: o.href,
          sozcukler: [enAd(o.label), ...o.sozcukler, ...o.en, ...bolumSozcukleri, a.label, enAd(a.label)],
          kendi: [enAd(o.label), ...o.sozcukler, ...o.en],
        }));
      }
      return [{
        baslik: a.label === b.label ? b.label : a.label, grup: b.label, sira,
        yol: a.label === b.label ? "Ayarlar" : `Ayarlar › ${b.label}`,
        href: a.href,
        sozcukler: [enAd(a.label), ...bolumSozcukleri, ...(a.sozcukler ?? []), ...(a.en ?? [])],
        kendi: [enAd(a.label), ...(a.sozcukler ?? []), ...(a.en ?? [])],
      }];
    }),
  );
}

/** Türkçe büyük/küçük harf ve aksan duyarsız (İ/ı, ş/s, ğ/g…). */
export const aramaAnahtari = (metin: string) =>
  metin
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/*
  Arama: sorgunun HER sözcüğü başlıkta ya da sözcüklerde geçmeli. Başlıkta
  geçen önce gelir (başlık başındaki eşleşme en önde), sonra sözcükte
  geçen. Boş sorgu sonuç döndürmez (liste zaten soldaki gezinmede).
*/
export function ayarAra(girdiler: readonly AyarAramaGirdisi[], sorgu: string, sinir = 10): AyarAramaGirdisi[] {
  const s = aramaAnahtari(sorgu);
  if (!s) return [];
  const parcalar = s.split(" ");
  const puanli = girdiler.flatMap((g, i) => {
    const baslik = aramaAnahtari(g.baslik);
    const tum = [baslik, ...g.sozcukler.map(aramaAnahtari)].join(" | ");
    if (!parcalar.every((p) => tum.includes(p))) return [];
    /*
      Puan: 0 başlık (TR ya da EN) sorguyla başlıyor · 1 başlık bütün
      parçaları içeriyor · 2 öğenin kendi sözcükleri · 3 yalnızca bölümün
      açıklamasından. Eskiden yalnızca Türkçe başlığa bakılıyordu: "password"
      Hesabım'ın açıklamasında da geçtiği için Profil bilgileri, Parola
      değiştir'in önüne çıkıyordu.
    */
    const basliklar = [baslik, aramaAnahtari(g.kendi?.[0] ?? "")].filter(Boolean);
    const kendi = (g.kendi ?? []).map(aramaAnahtari).join(" | ");
    const puan = basliklar.some((b) => b.startsWith(s)) ? 0
      : basliklar.some((b) => parcalar.every((p) => b.includes(p))) ? 1
      : parcalar.every((p) => kendi.includes(p)) ? 2 : 3;
    return [{ g, puan, i }];
  });
  return puanli.sort((a, b) => a.puan - b.puan || a.i - b.i).slice(0, sinir).map((x) => x.g);
}

/*
  Sonuçları başlık başlık toplar (Hesabım, Güvenlik, Tercihler, ilgili
  kurum ayarları). Başlıklar menüdeki sırayla; başlığın içinde ayarAra'nın
  puan sırası korunur. Klavyeyle gezinme için düz sıra `sirali`da: ok
  tuşları ekranda görünen sırayı izler.
*/
export function ayarAramaGruplari(sonuclar: readonly AyarAramaGirdisi[]): { gruplar: { grup: string; girdiler: AyarAramaGirdisi[] }[]; sirali: AyarAramaGirdisi[] } {
  const harita = new Map<string, { grup: string; sira: number; girdiler: AyarAramaGirdisi[] }>();
  for (const g of sonuclar) {
    const k = harita.get(g.grup) ?? { grup: g.grup, sira: g.sira, girdiler: [] };
    k.girdiler.push(g);
    harita.set(g.grup, k);
  }
  const gruplar = [...harita.values()].sort((a, b) => a.sira - b.sira).map(({ grup, girdiler }) => ({ grup, girdiler }));
  return { gruplar, sirali: gruplar.flatMap((g) => g.girdiler) };
}
