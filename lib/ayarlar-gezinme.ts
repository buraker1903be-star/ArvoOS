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
  gorur?: (e: AyarErisimi) => boolean;
};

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
    alt: [{ id: "genel-bakis", label: "Genel Bakış", href: "/panel/settings", sozcukler: ["dikkat", "özet", "görevler"] }],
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
    alt: [{ id: "hesabim", label: "Profil ve parola", href: "/panel/settings/hesabim", sozcukler: ["profil", "ad soyad", "telefon", "e-posta", "parola", "şifre", "parola değiştir"] }],
  },
  {
    key: "guvenlik", label: "Güvenlik", ikon: "shield", href: "/panel/settings/guvenlik",
    aciklama: "İki adımlı doğrulama ve oturumlar",
    gorur: herkes,
    alt: [{ id: "guvenlik", label: "İki adımlı doğrulama ve oturumlar", href: "/panel/settings/guvenlik", sozcukler: ["2fa", "iki adımlı", "doğrulama uygulaması", "authenticator", "qr", "kurtarma kodu", "oturum", "cihaz", "oturumu kapat"] }],
  },
  {
    key: "tercihler", label: "Tercihler", ikon: "monitor", href: "/panel/settings/tercihler",
    aciklama: "Tema, dil, bildirimler, tablo",
    gorur: herkes,
    alt: [
      { id: "tercihler", label: "Tema, dil, bildirimler, tablo", href: "/panel/settings/tercihler", sozcukler: ["tema", "koyu", "açık", "karanlık", "sistem", "dil", "ingilizce", "english", "türkçe", "bildirim tercihleri", "anlık bildirim", "posta uyarısı", "tablo görünümü", "kompakt", "rahat", "yoğunluk"] },
      { id: "panelim", label: "Panel düzeni", href: "/panel/settings?bolum=panelim", sozcukler: ["panelim", "vurgu rengi", "renk", "başlangıç sayfası", "menü sırası", "menü görünürlüğü", "ana ekran kartları"] },
    ],
  },
  {
    key: "kurum", label: "Kurum ve Marka", ikon: "building", href: "/panel/settings?bolum=genel",
    aciklama: "Kurum bilgileri, resmi bilgiler, kurumsal kimlik ve alan adı",
    gorur: herkes,
    alt: [
      { id: "genel", label: "Kurum bilgileri", href: "/panel/settings?bolum=genel", sozcukler: ["kurum", "paket", "modüller", "ekip", "sektör"] },
      { id: "resmi-bilgiler", label: "Resmi bilgiler", href: "/panel/settings?bolum=resmi-bilgiler", sozcukler: ["ticari unvan", "adres", "vergi dairesi", "vergi no", "iban", "banka", "mersis"] },
      { id: "kurumsal-kimlik", label: "Kurumsal kimlik", href: "/panel/settings?bolum=kurumsal-kimlik", sozcukler: ["logo", "marka rengi", "sekme simgesi", "kaşe", "imza", "belge altbilgisi", "iletişim"] },
      { id: "alan-adi", label: "Alan adı", href: "/panel/settings?bolum=alan-adi", sozcukler: ["özel alan adı", "domain", "dns"] },
    ],
  },
  {
    key: "hizmet", label: "Hizmet Kataloğu", ikon: "box", href: "/panel/settings?bolum=hizmet-turleri",
    aciklama: "Hizmetler ve talep formundaki hizmet türleri",
    gorur: herkes,
    alt: [{ id: "hizmet-turleri", label: "Hizmet türleri", href: "/panel/settings?bolum=hizmet-turleri", sozcukler: ["hizmet", "katalog", "talep formu"] }],
  },
  {
    key: "akis", label: "İş Akışları", ikon: "flow", href: "/panel/settings?bolum=adim-sablonlari",
    aciklama: "Operasyon adım şablonları ve devir formu",
    gorur: modul("operations"),
    alt: [
      { id: "adim-sablonlari", label: "Adım şablonları", href: "/panel/settings?bolum=adim-sablonlari", sozcukler: ["iş akışı", "görev sırası", "adımlar", "operasyon"] },
      { id: "devir-formu", label: "Devir formu", href: "/panel/settings?bolum=devir-formu", sozcukler: ["operasyona devir", "devir soruları"] },
    ],
  },
  {
    key: "sablon", label: "Belge Şablonları", ikon: "doc", href: "/panel/settings?bolum=belge-sablonlari",
    aciklama: "Teklif ve sözleşme tasarımcısı, belge metinleri",
    gorur: herkes,
    /* Tasarımcı (13.12.2026): A4 düzeni (bloklar) şablonda, maddelerin metni
       Belge metinleri'nde — şablonun Koşullar bloğu o metni çizer. */
    alt: [
      { id: "belge-sablonlari", label: "Teklif ve sözleşme şablonları", href: "/panel/settings?bolum=belge-sablonlari", sozcukler: ["teklif şablonu", "sözleşme şablonu", "tasarımcı", "A4", "PDF düzeni", "logo", "yayımla"] },
      { id: "belge-metinleri", label: "Belge metinleri", href: "/panel/settings?bolum=belge-metinleri", sozcukler: ["madde", "metin", "koşullar"] },
    ],
  },
  {
    key: "erisim", label: "Erişim ve Yetkiler", ikon: "users", href: "/panel/settings/permissions",
    aciklama: "Rol ve kişi bazlı modül ve işlem yetkileri",
    gorur: yetki("settings.yetki.yonet"),
    alt: [
      { id: "permissions", label: "Rol ve modül yetkileri", href: "/panel/settings/permissions", sozcukler: ["yetkilendirme", "rol", "izin", "modül erişimi"] },
      { id: "permissions-kisiler", label: "Kişi yetkileri", href: "/panel/settings/permissions?bolum=kisiler", sozcukler: ["kullanıcı erişimi", "istisna", "personel yetkisi"] },
    ],
  },
  {
    key: "entegrasyon", label: "Entegrasyonlar", ikon: "plug", href: "/panel/settings?bolum=entegrasyonlar",
    aciklama: "Ödeme sağlayıcıları, WhatsApp ve ortak posta kutusu",
    gorur: entegrasyonGorur,
    alt: [{ id: "entegrasyonlar", label: "Bağlantılar", href: "/panel/settings?bolum=entegrasyonlar", sozcukler: ["whatsapp", "posta", "gmail", "google", "ödeme", "paytr", "iyzico", "sanal pos"] }],
  },
  {
    key: "denetim", label: "Denetim", ikon: "shield", href: "/panel/settings/denetim",
    aciklama: "Kurum ayarı ve yetki değişikliklerinin kaydı",
    gorur: yetki("settings.denetim.gor"),
    alt: [{ id: "denetim", label: "Denetim kayıtları", href: "/panel/settings/denetim", sozcukler: ["denetim", "geçmiş", "log", "kim değiştirdi"] }],
  },
  /* Eskiden Analitik → Kurulum (/panel/analitik/kurulum) modülün kendi
     menüsündeydi; site ve takip kodu bir kez kurulan bir ayar olduğu için
     17.12.2026'da Ayarlar'a taşındı. Eski adres buraya yönlenir (307,
     next.config.ts). */
  {
    key: "analitik-kurulumu", label: "Analitik Kurulumu", ikon: "chart", href: "/panel/settings/analitik-kurulumu",
    aciklama: "Takip edilen siteler ve web sitesine eklenecek takip kodu",
    gorur: analitikKurulumGorur,
    alt: [{ id: "analitik-kurulumu", label: "Siteler ve takip kodu", href: "/panel/settings/analitik-kurulumu", sozcukler: ["analitik", "kurulum", "site", "takip kodu", "script", "head", "web sitesi", "ziyaretçi"] }],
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

export type AyarAramaGirdisi = { baslik: string; yol: string; href: string; sozcukler: string[] };

/** Aranabilir ekranlar: yalnızca görünen başlıkların görünen alt bölümleri. */
export function ayarAramaGirdileri(e: AyarErisimi): AyarAramaGirdisi[] {
  return gorunenAyarBolumleri(e).flatMap((b) =>
    b.alt.map((a) => ({
      baslik: a.label === b.label ? b.label : a.label,
      yol: a.label === b.label ? "Ayarlar" : `Ayarlar › ${b.label}`,
      href: a.href,
      sozcukler: [b.label, b.aciklama, ...(a.sozcukler ?? [])],
    })),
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
export function ayarAra(girdiler: readonly AyarAramaGirdisi[], sorgu: string, sinir = 8): AyarAramaGirdisi[] {
  const s = aramaAnahtari(sorgu);
  if (!s) return [];
  const parcalar = s.split(" ");
  const puanli = girdiler.flatMap((g, i) => {
    const baslik = aramaAnahtari(g.baslik);
    const tum = [baslik, ...g.sozcukler.map(aramaAnahtari)].join(" | ");
    if (!parcalar.every((p) => tum.includes(p))) return [];
    const puan = baslik.startsWith(s) ? 0 : parcalar.every((p) => baslik.includes(p)) ? 1 : 2;
    return [{ g, puan, i }];
  });
  return puanli.sort((a, b) => a.puan - b.puan || a.i - b.i).slice(0, sinir).map((x) => x.g);
}
