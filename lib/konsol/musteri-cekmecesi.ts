/*
  MÜŞTERİ ÇEKMECESİNİN SEKMELERİ (30.11.2026, referans paket).

  Müşteriler listesinde bir satır seçilince sağdaki panel (`kl-panel`)
  o kaydın çekmecesine dönüşüyor. 27.11.2026'ya kadar panelde yalnızca
  "Genel Bilgiler" vardı; öteki üç sekme TAM KARTA atlıyordu, yani
  arama, süzgeç ve kaydırma konumu kayboluyordu. Sekmeler artık
  çekmecenin içinde ve adresin bir parçası (`?secili=…&pencere=…`):
  geri/ileri, yenileme ve doğrudan bağlantı aynı ekranı veriyor.

  HANGİ SEKMENİN GÖRÜNECEĞİ BURADA, saf bir karar olarak:
  - "Ödemeler" FİNANS yetkisine bağlı. Menüde gizlemek tek başına
    yeterli değil (AGENTS.md: yetki üç yerde) — sayfa doğrudan adresi
    de reddediyor ve ödeme sorgusunu hiç çalıştırmıyor.
  - "Hareketler" yalnızca KURUMSAL kayıtta: etkinlik kütüğü
    (activity_logs) kuruma bağlı, bireysel abonenin karşılığı yok.
    Boş bir sekme koymak "bu müşterinin hareketi yok" demek olurdu;
    oysa kaynak yok.

  Saf modül; testi tests/unit/konsol-musteri-cekmecesi.test.ts.
*/

/*
  SEKME ADLARI MOCKUP'TAN (30.11.2026): Genel Bilgiler · Kullanıcılar ·
  Lisanslar · Ödemeler · Geçmiş.

  KOD ADLARI DEĞİŞMEDİ, bilerek. `pencere=urunler` ve
  `pencere=hareketler` adreste yaşıyor: yer imleri, paylaşılan
  bağlantılar ve kabul kılavuzundaki adresler onlara bakıyor. Ekran
  adını değiştirmek bedava, adres anahtarını değiştirmek bayat her
  bağlantıyı sessizce "Genel Bilgiler"e düşürürdü.
*/
export const CEKMECE_SEKMELERI = [
  { kod: "bilgiler", ad: "Genel Bilgiler" },
  { kod: "kullanicilar", ad: "Kullanıcılar" },
  { kod: "urunler", ad: "Lisanslar" },
  { kod: "odemeler", ad: "Ödemeler" },
  { kod: "hareketler", ad: "Geçmiş" },
] as const;

export type CekmeceSekmesi = (typeof CEKMECE_SEKMELERI)[number]["kod"];

export type CekmeceKaydiTuru = "kurumsal" | "bireysel" | "grup" | "arvo";

/** Kurumsal tarafta sayılan türler: etkinlik kütüğü kuruma bağlı. */
const KURUMSAL = new Set<CekmeceKaydiTuru>(["kurumsal", "grup", "arvo"]);

/*
  KULLANICILAR HER TÜRDE VAR ama kaynağı iki ayrı yer:

   - kurumsalda kurumun panel hesapları (organization_memberships →
     kiraciUyeleriniOku, müşteri kartındakiyle AYNI okuma),
   - bireysel abonede yalnızca o aboneliğe bağlı tek hesap.

  Bireyselde sekmeyi gizlemek düşünüldü ve bırakıldı: abonenin de bir
  hesabı var ve kurucunun ilk sorduğu şey "bu abonelik kimin
  hesabında". Boş bir sekme değil, tek satırlık bir cevap.
*/
export function cekmeceSekmeleri(tur: CekmeceKaydiTuru, finansAcik: boolean): { kod: CekmeceSekmesi; ad: string }[] {
  return CEKMECE_SEKMELERI.filter((s) => {
    if (s.kod === "odemeler") return finansAcik;
    if (s.kod === "hareketler") return KURUMSAL.has(tur);
    return true;
  }).map((s) => ({ kod: s.kod, ad: s.ad }));
}

/**
 * Adresteki `pencere` değerinden açılacak sekme.
 *
 * Tanınmayan değer "bilgiler"e düşüyor (bayat bir yer imi çökme
 * değil). Yetkisi OLMAYAN bir sekme ise ayrı bir durum: sessizce
 * "bilgiler" göstermek, kullanıcıya neden başka bir şey gördüğünü
 * söylemezdi. Çağıran `yetkisiz` dönüşünde uyarı çiziyor.
 */
export function cekmeceSekmesi(ham: string | undefined, tur: CekmeceKaydiTuru, finansAcik: boolean):
  { sekme: CekmeceSekmesi; yetkisiz: boolean } {
  const istenen = CEKMECE_SEKMELERI.find((s) => s.kod === ham)?.kod;
  if (!istenen) return { sekme: "bilgiler", yetkisiz: false };
  const gorunur = cekmeceSekmeleri(tur, finansAcik).some((s) => s.kod === istenen);
  if (gorunur) return { sekme: istenen, yetkisiz: false };
  /* Finans kapalıyken istenen "odemeler" → yetkisiz. Kaynağı olmayan
     "hareketler" (bireysel) bir yetki sorunu değil, yokluk: sessizce
     bilgilere düşüyor. */
  return { sekme: "bilgiler", yetkisiz: istenen === "odemeler" && !finansAcik };
}

/*
  KALAN AI KREDİSİNİN DURUMU (30.11.2026).

  Dört hâl birbirinden AYRI ve ekranda da ayrı okunmalı:

   - "kapali": ArvoLab köprüsü yapılandırılmamış (ortam değişkenleri
     yok). Soru sorulmadı bile.
   - "okunamadi": soruldu, cevap gelmedi. "0 kredi" yazmak, hiç
     kullanmamış kurumla köprüsü kopmuş kurumu aynı gösterirdi ve
     ikincisinde müşteri ihtiyacı yokken kredi satın alırdı
     (lib/arvolab.ts ile aynı ilke).
   - "sinirsiz": YALNIZCA kaynak böyle söylerse. ArvoLab'ın işlevi
     aylık limiti null döndürüyorsa sınır yok demektir; pakete bakıp
     tahmin etmiyoruz — katalogda "sınırsız" diye işaretlenmiş bir
     paket de yok (paket adları kararı ayrı).
   - "sayi": gerçek değer. SIFIR DA BİR CEVAPTIR ve "okunamadı"dan
     farklıdır; ekran onu rakamla yazıyor.

  Saf karar; testi birim testinde dört hâli de sınıyor.
*/
export type KrediDurumu =
  | { hal: "kapali" }
  | { hal: "okunamadi" }
  | { hal: "sinirsiz" }
  | { hal: "sayi"; kalan: number; limit: number };

export function krediDurumu(
  kopruAcik: boolean,
  kredi: { aylikLimit: number | null; aylikKalan: number | null } | null,
): KrediDurumu {
  if (!kopruAcik) return { hal: "kapali" };
  if (!kredi) return { hal: "okunamadi" };
  if (kredi.aylikLimit === null) return { hal: "sinirsiz" };
  /* Limit var ama kalan okunamadıysa rakam uydurulmuyor: kalanı
     "limit kadar" saymak, hakkını bitirmiş kurumu dolu gösterirdi. */
  if (kredi.aylikKalan === null) return { hal: "okunamadi" };
  return { hal: "sayi", kalan: kredi.aylikKalan, limit: kredi.aylikLimit };
}
