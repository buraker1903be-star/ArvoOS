/*
  Kurucu konsolunun uygulamaları.

  Konsol 13.10.2026'ya kadar ESKİ kabukta kalmıştı: sol menü + üst
  breadcrumb çubuğu. Gerekçe "orası tek bir kurumun çalışma alanı değil"
  idi, ama kabuğun kiracıya özel olan parçaları (çalışma alanı seçici,
  mesaj çekmecesi, ekip varlığı) zaten ayrıca eleniyor; geriye kalan
  işletim sistemi mantığının konsolda çalışmaması için bir sebep yok.
  Kurum sahibi gün içinde iki kabuk arasında gidip geliyor ve birinde
  dock, ötekinde sol menü aramak gerekiyordu.

  Liste panelin OsUygulama sözleşmesini kullanıyor: dock, başlatıcı,
  durum çubuğundaki uygulama adı ve Ctrl+K araması aynı yerden besleniyor.

  Saf modül: Next/React/Supabase'e dokunmaz, birim testi konsol-apps.test.ts.
*/
import { PRODUCTS } from "@/lib/products";
import type { OsUygulama } from "./os-apps";

/*
  BEŞ UYGULAMA (29.10.2026, kurum sahibi: "konsolu komple baştan
  yapalım, daha kompakt, daha yönetilebilir").

  14.10.2026'da dock sekiz ana menüydü: Genel Bakış, Ürünler,
  Müşteriler, Kurulum, Ücret ve Paketler, Abonelikler, Faturalama ve
  Tahsilat, Sistem Ayarları. Pratikte üç çift hep birlikte açılıyordu
  ve aralarındaki çizgi kurucuya bir şey söylemiyordu:

    - Abonelikler ile Faturalama ve Tahsilat aynı paranın iki ucu:
      sözleşme onayı aboneliği açıyor, abonelik proformayı, proforma
      ödeme bildirimini. İkisi FİNANS oldu; iki rozet de onun.
    - Ürünler ile Ücret ve Paketler: fiyat ürünün özelliği. ÜRÜNLER VE
      FİYATLAR oldu.
    - Kurulum ile Sistem Ayarları: ikisi de "müşteri işi değil, makine
      işi". SİSTEM oldu.

  Bireysel aboneler Ürünler'den Müşteriler'e geçti: abone bir müşteri,
  ürünün bir ayarı değil (planı hâlâ ürün sayfasında).

  İlk denemenin hatası (konsolun dokuz EKRANI dokuz dock girdisi) burada
  yok: girdiler ekran değil iş alanı; ayrıntı İKİNCİ KATTA (bolumler).
  Sayfa adresleri DEĞİŞMEDİ: menü yeniden gruplandı, yer imleri ve
  bildirimlerdeki bağlantılar aynı ekranı açmaya devam ediyor.

  Yol öneklerinde sıralama ÖNEMLİ DEĞİL, uzunluk önemli: etkinUygulama
  en uzun eşleşeni seçiyor.
*/
/**
 * @param bekleyen Onay bekleyen iş sayıları; dock rozetine düşüyor.
 *
 * 14.10.2026: kiracı dekont gönderdiğinde ya da sözleşme imzalandığında
 * kurucuya hiçbir yerden haber gitmiyordu — bekleyen işi görmenin tek
 * yolu ilgili ekranı açmaktı. Sayı sıfırsa rozet çizilmiyor. İki kuyruk
 * 29.10.2026'dan beri aynı uygulamada (Finans), rozet toplamı gösteriyor.
 */
export function konsolUygulamalari(bekleyen?: { odeme?: number; sozlesme?: number; destek?: number }): OsUygulama[] {
  const odeme = Math.max(0, Math.round(bekleyen?.odeme ?? 0));
  const destek = Math.max(0, Math.round(bekleyen?.destek ?? 0));
  const sozlesme = Math.max(0, Math.round(bekleyen?.sozlesme ?? 0));
  const finansRozeti = odeme + sozlesme;
  return [
    /* ADI "ANA SAYFA" (26.11.2026, ürün kararı): ekran artık bir özet
       listesi değil, kurucunun günü buradan başlıyor. "Genel Bakış"
       adı modül ekranlarında ve ürün detayının sekmesinde duruyor. */
    { key: "home", label: "Ana Sayfa", href: "/panel", ikon: "home", yollar: [] },
    {
      key: "musteriler", label: "Müşteriler", href: "/panel/platform/musteriler", ikon: "crm",
      yollar: ["/panel/platform/musteriler", "/panel/platform/denemeler", "/panel/platform/kullanicilar", "/panel/platform/subscribers", "/panel/platform/duyuru", "/panel/platform/rapor"],
      bolumler: [
        /*
          "MÜŞTERİ DİZİNİ" (30.11.2026, referans paket). Bölümün adı
          "Müşteriler"di ve modülün adı da "Müşteriler": menü
          "Müşteriler → Müşteriler" diye okunuyordu. Adres DEĞİŞMEDİ.
        */
        { key: "musteriler", href: "/panel/platform/musteriler", label: "Müşteri dizini" },
        /* Denemeler (30.11.2026): deneme kaydı üç tabloya dağılmıştı ve
           hiçbir ekran üçünü birden göstermiyordu (app/panel/platform/denemeler). */
        { key: "denemeler", href: "/panel/platform/denemeler", label: "Denemeler" },
        /* Tek "Kullanıcılar" (14.10.2026): aktif, pasif ve davet bekleyenler
           sayfanın kendi sekmeleri. */
        { key: "kullanicilar", href: "/panel/platform/kullanicilar", label: "Kullanıcılar" },
        /* Bireysel aboneler ayrı bölüm değil (02.11.2026): Müşteriler'in Bireysel
           sekmesinden açılıyor; abone işlemleri sayfası yerinde. */
        /* Kurumlara duyuru (02.11.2026): bakım, yeni özellik — lib/platform-duyuru. */
        { key: "duyuru", href: "/panel/platform/duyuru", label: "Duyuru gönder" },
        /* Aylık müşteri raporu (02.11.2026): yeni, kaybedilen, ek ürün, tahsilat. */
        { key: "rapor", href: "/panel/platform/rapor", label: "Aylık rapor" },
      ],
    },
    {
      key: "finans", label: "Finans", href: "/panel/platform/tahsilat", ikon: "wallet",
      ...(finansRozeti ? { rozet: finansRozeti } : {}),
      /* Sözleşme onayları Abonelikler'in başlığından açılıyor; ayrı bölüm
         değil ama yolu Finans'ta ki dock vurgusu kaymasın. */
      yollar: ["/panel/platform/tahsilat", "/panel/platform/payments", "/panel/platform/billing", "/panel/platform/sozlesmeler", "/panel/platform/yenilemeler"],
      bolumler: [
        { key: "tahsilatlar", href: "/panel/platform/tahsilat", label: "Tahsilatlar" },
        { key: "odemeler", href: "/panel/platform/payments", label: "Ödeme onayları" },
        { key: "abonelikler", href: "/panel/platform/billing", label: "Abonelikler" },
        /* Yenileme takvimi 02.11.2026'dan beri Abonelikler'in sekmesi (ayrı bölüm değil). */
        /* Proforma, fatura ve banka hesapları ayrı bölüm değil (02.11.2026):
           üçü de Tahsilatlar sayfasının Kanal sekmesi. Şeritte de durdukları
           için aynı ekran iki yerden açılıyordu. */
      ],
    },
    /*
      Destek (02.11.2026): kurumların açtığı talepler konsolda hiç
      görünmüyordu. Rozet yanıt bekleyen (sıra bizde) talep sayısı.
    */
    {
      key: "destek", label: "Destek", href: "/panel/platform/destek", ikon: "messages",
      ...(destek ? { rozet: destek } : {}),
      yollar: ["/panel/platform/destek"],
    },
    {
      key: "urunler", label: "Ürünler", href: "/panel/platform/urunler", ikon: "box",
      yollar: ["/panel/platform/urunler", "/panel/platform/moduller", "/panel/platform/fiyatlar", "/panel/platform/krediler"],
      /*
        İKİNCİ KAT GERİ GELDİ, AMA ÜRÜN BAŞINA (30.11.2026, referans
        paket).

        27.11.2026'da kaldırılmıştı ve gerekçesi doğruydu: ikinci kat
        "Ürünler → Ürünler · Fiyatlar" diye okunuyordu, yani bir tık
        hiçbir yere götürmüyordu. Referans paket aynı sorunu başka
        türlü çözüyor — ikinci kat ürünün KENDİSİNE giriyor:
        "Ürün kataloğu" (liste) + dört ürün + "ArvoLab Kredileri".
        Dört ürün sayfası zaten vardı (urunler/[urun]) ve oraya ancak
        listeden tıklayarak giriliyordu.

        Ürün girdileri PRODUCTS'tan türetiliyor, elle yazılmıyor:
        beşinci ürün eklendiğinde menüde kendiliğinden görünsün.
        "ArvoCal" metinde, kodda `randevu` (AGENTS.md).

        Fiyatlar ikinci katta YOK: fiyat ürünün kendi "Fiyat
        basamakları" bölümü ve ürün dışı ek hizmet fiyatları
        listenin ⋯ menüsünde. /panel/platform/fiyatlar `yollar`da
        kalıyor: o adres açıldığında sol menüde Ürünler etkin kalmalı.
      */
      bolumler: [
        { key: "katalog", href: "/panel/platform/urunler", label: "Ürün kataloğu" },
        ...PRODUCTS.map((u) => ({ key: `urun-${u.code}`, href: `/panel/platform/urunler/${u.code}`, label: u.name })),
        /* ArvoLab Kredileri (30.11.2026): paket hakkı, satılan ek kredi
           ve ArvoLab'daki canlı bakiye tek listede
           (app/panel/platform/krediler). */
        { key: "krediler", href: "/panel/platform/krediler", label: "ArvoLab Kredileri" },
      ],
    },
    /*
      OTOMASYONLAR (26.11.2026): zamanlanmış işlerin kendi girdisi.
      Hedef sistem sağlığının cron bölümü — işlerin koşma kaydı,
      gecikmesi ve hata özeti orada duruyor (lib/cron-isleri). Ayrı bir
      modül AÇILMADI: var olmayan bir ekranı menüye koymak, tıklayınca
      hiçbir şey açmayan satır demekti.
    */
    {
      key: "otomasyonlar", label: "Otomasyonlar", href: "/panel/platform/saglik?sekme=isler", ikon: "repeat",
      yollar: [],
      /* Ekran sistem sağlığının sekmesi: yetki de sistem alanından. */
      alan: "sistem",
    },
    {
      key: "sistem", label: "Sistem", href: "/panel/platform/kurulumlar", ikon: "settings",
      yollar: ["/panel/platform/kurulumlar", "/panel/platform/saglik", "/panel/platform/bakim", "/panel/platform/ayarlar"],
      bolumler: [
        { key: "kurulumlar", href: "/panel/platform/kurulumlar", label: "Kurulumlar" },
        { key: "saglik", href: "/panel/platform/saglik", label: "Sistem sağlığı" },
        /* Planlı bakım SİSTEM altında (30.11.2026): kesinti kararı
           sistem işi, müşteri iletişimi değil — Müşterilere duyuru
           ekranı serbest metin için duruyor. */
        { key: "bakim", href: "/panel/platform/bakim", label: "Planlı bakım" },
        /* Ayarlar tek bölüm (02.11.2026): yetkiler, bağlantılar ve kayıtlar
           sayfanın kendi sekmeleri. */
        { key: "ayarlar", href: "/panel/platform/ayarlar", label: "Ayarlar" },
      ],
    },
  ];
}
