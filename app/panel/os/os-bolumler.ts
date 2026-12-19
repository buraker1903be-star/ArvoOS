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

/* Operasyon menüsü iki öğe: Genel Bakış → İşler (17.12.2026; Pano
   kaldırıldı, eski adresi İşler'e yönlenir — next.config.ts). Eskiden
   üç öğeydi: Genel Bakış → İşler → Pano (06.12.2026).
   Takvim ve Ekip Yükü menüden çıktı; Arşiv'e İşler başlığındaki
   "Arşiv (n)" düğmesinden gidiliyor; adım şablonları Ayarlar →
   Operasyon → Adım şablonları altında (eski adres oraya yönleniyor).
   Ctrl+K da buradan beslendiği için oradan da çıktılar. Sayfalar
   silinmedi — doğrudan adresle açılıyorlar. */
export function operasyonBolumleri(): Bolum[] {
  return [
    { key: "genel-bakis", href: "/panel/operations", label: "Genel Bakış" },
    { key: "is-akisi", href: "/panel/operations/isler", label: "İşler" },
  ];
}

export function finansBolumleri(e: BolumErisimi): Bolum[] {
  /*
    FİNANS MENÜSÜ (09.12.2026, CRM ve Operasyon kullanım standardı):
    Genel Bakış, Müşteriler, Tedarikçiler (18.12.2026, maliyet yetkisiyle),
    Tahsilatlar, Giderler, Raporlar.

    Eskiden sekiz satırdı (İş Maliyetleri, Ödemeler, Faturalar ve Abonelik
    ayrı). Şimdi:
     - Satış faturaları Tahsilatlar'ın sekmesi, alış faturaları Giderler'in
       (aynı /panel/finance/faturalar sayfası; tür ?yon=alis ile). Hangi
       bölümün etkin olduğu altYollar'daki sorguyla seçiliyor.
     - İş Maliyetleri ve Ödemeler Giderler'in iki sekmesi; adresleri
       (/maliyetler, /odemeler) DEĞİŞMEDİ, kayıtlı bağlantılar çalışıyor.
     - Abonelik ve faturalama yalnızca profil menüsünde (os-user-menu,
       aynı abonelikGorur kuralı) — kurumun Arvo'ya ödemesi, Finans'ın
       müşteri parası değil.
    Maliyet yetkisi olmayan kullanıcı Giderler'de yalnızca alış
    faturalarını görür (eskiden Faturalar herkese açıktı; kural aynı).
  */
  const maliyet = maliyetGorur(e);
  return [
    { key: "genel-bakis", href: "/panel/finance/genel-bakis", label: "Genel Bakış" },
    /* "Cari Hesaplar" 2026-10'da "Müşteriler" oldu. Anahtar aynı kaldı. */
    { key: "cari", href: "/panel/finance", label: "Müşteriler", altYollar: ["/panel/finance/musteri"] },
    /* Tedarikçiler (18.12.2026): borç ve ödeme Giderler'in kayıtlarından; yetki de Giderler'in (maliyetGorur). */
    ...(maliyet ? [{ key: "tedarikciler", href: "/panel/finance/tedarikciler", label: "Tedarikçiler" }] : []),
    { key: "tahsilatlar", href: "/panel/finance/tahsilatlar", label: "Tahsilatlar", altYollar: ["/panel/finance/faturalar"] },
    {
      key: "giderler",
      href: maliyet ? "/panel/finance/maliyetler" : "/panel/finance/faturalar?yon=alis",
      label: "Giderler",
      altYollar: ["/panel/finance/giderler", ...(maliyet ? ["/panel/finance/maliyetler", "/panel/finance/odemeler"] : []), "/panel/finance/faturalar?yon=alis"],
    },
    ...(finansRaporGorur(e) ? [{ key: "raporlar", href: "/panel/finance/raporlar", label: "Raporlar" }] : []),
  ];
}

/** Maaş ve hakediş (30.10.2026): yalnızca yetkisi olana; RLS de aynı kümeye açık. */
export const maasGorur = (e: BolumErisimi) => e.yetkiler.has("hr.maas.yonet");

/*
  İK MENÜSÜ DÖRT BÖLÜM (10.12.2026): Genel Bakış, Personel, Hedefler,
  Ücret ve Hakediş. Eskiden Departmanlar, Maaşlar ve Hakedişler ayrı
  öğelerdi; artık Personel ve Ücret ve Hakediş sayfalarının sekmeleri
  (lib/ik-sekmeleri), eski adresler yönleniyor. Ücret ve Hakediş herkese
  görünür: maaş/hakediş/kural sekmeleri kendi yetkisiyle, Prim Hesaplama
  yetkisi olmayana yalnızca KENDİ onaylı primini gösteriyor.
*/
/*
  Personel Oturumları İK menüsünde YOK (16.12.2026, kurum sahibinin
  kararı). Kişi bazında geçmiş personel detayı → İşlemler ve üst
  çubuktaki çevrimiçi listeden açılıyor; ekip geneli ekranının erişim
  noktası üst çubuk listesinin altındaki bağlantı. Sayfa yetkisi
  (hr.oturum.gor) değişmedi.
*/

export function ikBolumleri(_e?: BolumErisimi): Bolum[] {
  return [
    { key: "genel-bakis", href: "/panel/hr/genel-bakis", label: "Genel Bakış" },
    /* Prim, gizlilik sözleşmesi ve personel hareketleri 2026-10'dan beri
       personel detayında (finanstaki Müşteriler düzeni). */
    { key: "personel", href: "/panel/hr", label: "Personel", altYollar: ["/panel/hr/departmanlar"] },
    /* Hedefler 29.10.2026'da eklendi: Personel Performansı raporu
       "hedef verisi yok" diyordu ve hedefi girecek hiçbir yer yoktu. */
    { key: "hedefler", href: "/panel/hr/hedefler", label: "Hedefler" },
    { key: "ucret", href: "/panel/hr/ucret", label: "Ücret ve Hakediş", altYollar: ["/panel/hr/maaslar", "/panel/hr/hakedisler"] },
  ];
}

/*
  Arşiv (17.12.2026): iki alt menü, her biri kendi adresinde. Görünürlük
  sayfanın kapısıyla aynı: kurumda "documents" ya da "crm" modülü (sayfa:
  modulGerekKosullu; menü grubu: panel-navigation-config acanKodlar) ve
  rolün "Arşiv" modül yetkisi (grup resolveNavigationGroups'ta, sayfa
  arsiv/layout.tsx assertModuleAccess). İki alt menünün bugün ayrı bir
  yeteneği yok; biri eklenirse burada süzülür ve Arşiv girdisi kendiliğinden
  erişilebilen ilk alt sayfayı açar (os-apps.ts).
*/
export const arsivModuluAcik = (e: Pick<BolumErisimi, "modules">) =>
  e.modules.some((m) => m.code === "documents" || m.code === "crm");
export function arsivBolumleri(e?: BolumErisimi): Bolum[] {
  if (e && !arsivModuluAcik(e)) return [];
  return [
    { key: "teklifler", href: "/panel/arsiv/teklifler", label: "Teklifler" },
    { key: "sozlesmeler", href: "/panel/arsiv/sozlesmeler", label: "Sözleşmeler" },
  ];
}

/*
  Analitik (17.12.2026): sayfanın kapısı (analitik/layout.tsx) "analitik.gor
  ya da analitik.yonet" istiyor. Eskiden menü yalnızca modüle ve role
  bakıyordu: yeteneği olmayan satış personeli Analitik'i menüde görüp
  tıklayınca "erişim yok" ekranına düşüyordu. Kurulum sekmesi de
  (analitik.yonet) buradaydı; 17.12.2026'da Ayarlar → Analitik Kurulumu'na
  taşındı (lib/ayarlar-gezinme.ts), masaüstü ve mobil menü bu listeden
  beslendiği için ikisinden birden kalktı.
*/
export const analitikGorur = (e: Pick<BolumErisimi, "yetkiler">) => e.yetkiler.has("analitik.gor") || e.yetkiler.has("analitik.yonet");
export function analitikBolumleri(): Bolum[] {
  return [
    { key: "genel-bakis", href: "/panel/analitik", label: "Genel Bakış" },
    { key: "canli", href: "/panel/analitik/canli", label: "Canlı" },
  ];
}

/** Uygulama anahtarına (os-apps.ts) göre bölümler; bölümü olmayan uygulama boş döner. */
export function uygulamaBolumleri(uygulama: string, e: BolumErisimi): Bolum[] {
  switch (uygulama) {
    case "crm": return crmBolumleri();
    case "operations": return operasyonBolumleri();
    case "finance": return finansBolumleri(e);
    case "hr": return ikBolumleri(e);
    case "documents": return arsivBolumleri(e);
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
  /*
    Aday: bölümün kendi adresi ve altYolları. altYol da sorgu taşıyabilir
    (09.12.2026: "/panel/finance/faturalar?yon=alis" Giderler'i,
    sorgusuz "/panel/finance/faturalar" Tahsilatlar'ı etkin yapar).
    Puan EŞLEŞEN adaydan: uzun yol önce, aynı yolda sorgu koşulu fazla
    olan önce. Eskiden puan bölümün kendi adresinden hesaplanıyordu ve
    altYol'a sorgu yazılamıyordu.
  */
  for (const bolum of bolumler) {
    const [bYol] = bolum.href.split("?");
    const kokYol = bolumler.some((d) => d !== bolum && d.href.split("?")[0].startsWith(`${bYol}/`));
    const adaylar = [{ adres: bolum.href, kendi: true }, ...(bolum.altYollar ?? []).map((adres) => ({ adres, kendi: false }))];
    for (const { adres, kendi } of adaylar) {
      const [aYol, aSorgu = ""] = adres.split("?");
      const aParam = new URLSearchParams(aSorgu);
      if (![...aParam.entries()].every(([k, v]) => parametreler.get(k) === v)) continue;
      const yolTutar = yol === aYol || ((kendi ? !kokYol : true) && yol.startsWith(`${aYol}/`));
      if (!yolTutar) continue;
      const p = aYol.length * 10 + [...aParam.keys()].length;
      if (p > puan) { enIyi = bolum; puan = p; }
    }
  }
  return enIyi;
}
