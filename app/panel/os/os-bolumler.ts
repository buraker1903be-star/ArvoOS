/*
  MODÜL BÖLÜMLERİ — tek kaynak.

  Her uygulamanın bölümleri (CRM: Genel Bakış, Talepler, WhatsApp…) iki
  yerde görünür: dock'ta ikonun üstüne gelince (dokunmatikte ikona
  dokununca) açılan ikinci dock ve Ctrl+K araması. Sayfa içi sekme
  çubukları 2026-10'da kalktı. Eskiden
  sekmeler her modülün kendi dosyasında, Ctrl+K'nın listesi ayrı bir
  yerde elle yazılıydı; bir sekme eklenince öteki unutuluyordu.

  Görünürlük kuralları sayfaların kendi yetki kurallarıyla aynı
  (finance-navigation.tsx, hr-tabs.tsx bu dosyadaki kuralları kullanır).
  Menüde gizlemek yetkinin üçüncü katmanı; sayfalar kendi kontrolünü yapar.

  Saf modül: birim testi os-bolumler.test.ts.
*/

/** altYollar: bölümün kendi yolu dışında onu etkin sayan yollar (ör. Müşteriler → /panel/finance/musteri/…). */
export type Bolum = { key: string; href: string; label: string; altYollar?: string[] };

export type BolumErisimi = {
  modules: { code: string }[];
  yetkiler: ReadonlySet<string>;
  isPlatformOwner?: boolean;
};

/** İş maliyetleri sekmesi (finance-navigation.tsx). */
export const maliyetGorur = (e: BolumErisimi) => e.yetkiler.has("finance.maliyet.yonet");
/** Abonelik ve faturalama: kurumun ödemesini yapabilen (sayfadaki ödeme düğmeleriyle aynı yetki). */
export const abonelikGorur = (e: BolumErisimi) => e.yetkiler.has("finance.lisans.yonet");
/** Raporlar: kurumda Raporlama modülü açık + rolde rapor yetkisi. */
export const finansRaporGorur = (e: BolumErisimi) =>
  e.modules.some((m) => m.code === "reporting") && e.yetkiler.has("finance.rapor.gor");
/** Ekip yükü sekmesi: operasyon müdürünün "kimde ne var" ekranı. */
export const ekipYukuGorur = (e: Pick<BolumErisimi, "yetkiler">) => e.yetkiler.has("operations.ekip.gor");
/** Prim hesaplama: commissions/page.tsx ile aynı kural. */
export const primGorur = (e: Pick<BolumErisimi, "yetkiler" | "isPlatformOwner">) =>
  Boolean(e.isPlatformOwner) || e.yetkiler.has("hr.prim.gor");
/** Gizlilik sözleşmeleri ve personel hareketleri. */
export const ikKayitGorur = (e: Pick<BolumErisimi, "yetkiler">) =>
  e.yetkiler.has("hr.gizlilik.gor") || e.yetkiler.has("hr.hareket.gor");

export function crmBolumleri(): Bolum[] {
  return [
    { key: "genel-bakis", href: "/panel/crm/genel-bakis", label: "Genel Bakış" },
    // Talepler tablosu modülün giriş adresinde: panelin birçok yeri oraya bağlanıyor.
    /* Talep detayı (/panel/crm/requests/…) da Talepler'in altında: menüde Talepler seçili, konum izinde "Talepler › Talep Detayı". */
    { key: "talepler", href: "/panel/crm", label: "Talepler", altYollar: ["/panel/crm/requests"] },
    // WhatsApp burada bir bölümdü; artık "Tüm uygulamalar"da ayrı uygulama (os-apps.ts).
    { key: "teklifler", href: "/panel/crm/proposals", label: "Teklifler" },
    { key: "sozlesmeler", href: "/panel/crm/contracts", label: "Sözleşmeler" },
    /*
      Takvim 02.12.2026'da CRM navigasyonundan çıktı: takip kaydın
      üstünde (detaydaki "Hatırlatıcı ekle", listelerdeki "Takip",
      Genel Bakış'taki "Bugün ve geciken takipler"). Randevular
      silinmedi — Genel Bakış'ta kayda bağlı olmayan takip olarak
      görünüyorlar. Ctrl+K da bölümlerden beslendiği için oradan da
      çıktı (os-apps.ts osSayfalari); /panel/crm/takvim adresi eski
      bağlantılar için Genel Bakış'a yönlendiriyor.
    */
  ];
}

/* Operasyon menüsü üç öğe: Genel Bakış → İşler → Pano (06.12.2026).
   Takvim ve Ekip Yükü menüden çıktı; Arşiv'e İşler başlığındaki
   "Arşiv (n)" düğmesinden gidiliyor; adım şablonları Ayarlar →
   Operasyon → Adım şablonları altında (eski adres oraya yönleniyor).
   Ctrl+K da buradan beslendiği için oradan da çıktılar. Sayfalar
   silinmedi — doğrudan adresle açılıyorlar. */
export function operasyonBolumleri(): Bolum[] {
  return [
    { key: "genel-bakis", href: "/panel/operations", label: "Genel Bakış" },
    { key: "is-akisi", href: "/panel/operations/isler", label: "İşler" },
    { key: "pano", href: "/panel/operations/pano", label: "Pano" },
  ];
}

export function finansBolumleri(e: BolumErisimi): Bolum[] {
  /*
    FİNANS MENÜSÜ (08.12.2026, Finans yenilemesi): Genel Bakış,
    Müşteriler, Tahsilatlar, İş Maliyetleri, Ödemeler, Faturalar,
    Raporlar, Abonelik. Eskiden İş Maliyetleri Müşteriler sayfasının
    ?gorunum=maliyet hâliydi; eski adres yeni sayfaya yönlenir.
    Ödemeler tedarikçi tarafı olduğu için maliyet yetkisiyle görünür.
  */
  return [
    { key: "genel-bakis", href: "/panel/finance/genel-bakis", label: "Genel Bakış" },
    /* "Cari Hesaplar" 2026-10'da "Müşteriler" oldu. Anahtar aynı kaldı. */
    { key: "cari", href: "/panel/finance", label: "Müşteriler", altYollar: ["/panel/finance/musteri"] },
    { key: "tahsilatlar", href: "/panel/finance/tahsilatlar", label: "Tahsilatlar" },
    ...(maliyetGorur(e) ? [
      { key: "maliyet", href: "/panel/finance/maliyetler", label: "İş Maliyetleri" },
      { key: "odemeler", href: "/panel/finance/odemeler", label: "Ödemeler" },
    ] : []),
    { key: "faturalar", href: "/panel/finance/faturalar", label: "Faturalar" },
    ...(finansRaporGorur(e) ? [{ key: "raporlar", href: "/panel/finance/raporlar", label: "Raporlar" }] : []),
    /* Abonelik ve faturalama (29.10.2026): ödeme yapabilen
       (finance.lisans.yonet) görür; kullanıcı menüsünde de aynı kuralla. */
    ...(abonelikGorur(e) ? [{ key: "abonelik", href: "/panel/billing", label: "Abonelik" }] : []),
  ];
}

/** Maaş ve hakediş (30.10.2026): yalnızca yetkisi olana; RLS de aynı kümeye açık. */
export const maasGorur = (e: BolumErisimi) => e.yetkiler.has("hr.maas.yonet");

export function ikBolumleri(e?: BolumErisimi): Bolum[] {
  return [
    { key: "genel-bakis", href: "/panel/hr/genel-bakis", label: "Genel Bakış" },
    /* Prim, gizlilik sözleşmesi ve personel hareketleri 2026-10'dan beri
       personel detayında (finanstaki Müşteriler düzeni); ayrı bölüm değiller.
       Görünürlükleri yine primGorur / ikKayitGorur ile, detay sayfasında. */
    { key: "personel", href: "/panel/hr", label: "Personel" },
    // Departmanlar 29.10.2026'da kendi sayfasına çıktı (eskiden yalnızca "⋯" menüsünden açılabiliyordu).
    { key: "departmanlar", href: "/panel/hr/departmanlar", label: "Departmanlar" },
    /* Hedefler 29.10.2026'da eklendi: Personel Performansı raporu
       "hedef verisi yok" diyordu ve hedefi girecek hiçbir yer yoktu. */
    { key: "hedefler", href: "/panel/hr/hedefler", label: "Hedefler" },
    /* Maaşlar (kadrolu) ve Hakedişler (serbest çalışan) 30.10.2026: bordroyu
       müşavir hesaplıyor, ArvoOS veriyi topluyor ve ödemeyi kaydediyor. */
    ...(e && maasGorur(e) ? [
      { key: "maaslar", href: "/panel/hr/maaslar", label: "Maaşlar" },
      { key: "hakedisler", href: "/panel/hr/hakedisler", label: "Hakedişler" },
    ] : []),
  ];
}

export function dokumanBolumleri(): Bolum[] {
  return [
    { key: "teklifler", href: "/panel/documents?tab=teklifler", label: "Teklifler" },
    { key: "sozlesmeler", href: "/panel/documents?tab=sozlesmeler", label: "Sözleşmeler" },
  ];
}

export function analitikBolumleri(): Bolum[] {
  return [
    { key: "genel-bakis", href: "/panel/analitik", label: "Genel Bakış" },
    { key: "canli", href: "/panel/analitik/canli", label: "Canlı" },
    { key: "kurulum", href: "/panel/analitik/kurulum", label: "Kurulum" },
  ];
}

/** Uygulama anahtarına (os-apps.ts) göre bölümler; bölümü olmayan uygulama boş döner. */
export function uygulamaBolumleri(uygulama: string, e: BolumErisimi): Bolum[] {
  switch (uygulama) {
    case "crm": return crmBolumleri();
    case "operations": return operasyonBolumleri();
    case "finance": return finansBolumleri(e);
    case "hr": return ikBolumleri(e);
    case "documents": return dokumanBolumleri();
    case "analitik": return analitikBolumleri();
    default: return [];
  }
}

/*
  DETAY KIRINTISI (02.12.2026, onaylı detay tasarımı: "CRM › Talepler ›
  Talep Detayı"). Konum izi bölümün altındaki bir kayıt sayfasında üçüncü
  halkayı buradan alıyor; bölüm halkası o zaman listeye bağlantı olur.
*/
const DETAY_ETIKETLERI: [RegExp, string][] = [
  [/^\/panel\/crm\/requests\/[^/]+\/?$/, "Talep Detayı"],
  [/^\/panel\/crm\/proposals\/[^/]+\/?$/, "Teklif Detayı"],
  [/^\/panel\/crm\/contracts\/[^/]+\/?$/, "Sözleşme Detayı"],
];
export function detayEtiketi(yol: string): string | null {
  return DETAY_ETIKETLERI.find(([desen]) => desen.test(yol))?.[1] ?? null;
}

/**
 * Açık sayfanın bölümü. Sorgu dizesi de eşleşmeli olanlar (Finans'ın
 * ?gorunum= görünümleri) önce; sonra en uzun yol öneki. "/panel/crm"
 * yalnızca tam eşleşir, yoksa her CRM sayfası "Talepler" sayılırdı.
 */
export function etkinBolum(bolumler: Bolum[], yol: string, sorgu = ""): Bolum | null {
  const parametreler = new URLSearchParams(sorgu);
  let enIyi: Bolum | null = null;
  let puan = -1;
  for (const bolum of bolumler) {
    const [bYol, bSorgu = ""] = bolum.href.split("?");
    const bParam = new URLSearchParams(bSorgu);
    const sorguTutar = [...bParam.entries()].every(([k, v]) => parametreler.get(k) === v);
    if (!sorguTutar) continue;
    const kokYol = bolumler.some((d) => d !== bolum && d.href.split("?")[0].startsWith(`${bYol}/`));
    const yolTutar = yol === bYol || (!kokYol && yol.startsWith(`${bYol}/`)) || Boolean(bolum.altYollar?.some((alt) => yol === alt || yol.startsWith(`${alt}/`)));
    if (!yolTutar) continue;
    // Sorgu koşulu olan bölüm, aynı yoldaki koşulsuz bölümden önce gelir.
    const p = bYol.length * 10 + [...bParam.keys()].length;
    if (p > puan) { enIyi = bolum; puan = p; }
  }
  return enIyi;
}
