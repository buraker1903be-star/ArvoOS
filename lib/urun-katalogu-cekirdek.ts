/*
  ÜRÜN KATALOĞUNUN SAF ÇEKİRDEĞİ (29.11.2026).

  Konsoldan ürün eklenebiliyor (Platform → Ürünler → Yeni ürün); liste
  artık iki kaynaktan geliyor ve BİRLEŞTİRME KURALI burada, tek yerde:

    KODDA TANIMLI ürün (lib/products.ts → PRODUCTS; bugün dört):
      adı, rozeti, açıklaması ve adresi KODDAN okunuyor. Veritabanında
      da satırı var — yabancı anahtarların dayanağı o — ama ekranda
      kazanan kod. Sebebi: arka plan işleri, e-posta şablonları ve
      ödeme bildirimi bu adları veritabanına hiç gitmeden kullanıyor
      (productName); ad iki yerden iki farklı okunursa aynı ürün cron
      e-postasında bir, konsolda başka adla görünür.

    PANELDEN TANIMLI ürün: her şeyi satırından. Kodda karşılığı yok,
    olması da gerekmiyor — geçtiği yollar (lisans, ödeme isteği,
    proforma) ürün koduna göre DALLANMIYOR, kodu yalnızca taşıyor.
    Gerekçenin tamamı 20261129195631_panelden_urun_tanimi.sql'de.

  KATALOG OKUNAMAZSA KODDAKİ LİSTE GEÇERLİ. Geçici bir arıza (tablo
  henüz uygulanmamış, sorgu düşmüş) kurucuyu ürünsüz bir ekranla
  bırakmamalı; `okunabildi` yanlış döner ve ekran bunu yazar. Bu,
  "sıfır ürün" göstermekten iyidir — ArvoOS'un dört ürünü olduğu
  kodda yazılı bir gerçek.

  Saf: Supabase'e ve Next'e dokunmuyor, testi
  tests/unit/urun-katalogu.test.ts.
*/
import { PRODUCTS } from "@/lib/products";
import { ARC_APP, PRODUCT_APPS } from "@/lib/site/routes";

/** platform_urunleri satırı (okunan sütunlar). */
export type UrunKatalogSatiri = {
  kod: string;
  ad: string;
  rozet: string;
  aciklama: string | null;
  adres: string | null;
  kopru_adresi: string | null;
  kopru_sir_degiskeni: string | null;
  kodda_tanimli: boolean;
  cekirdek: boolean;
  acik: boolean;
  sira: number;
};

/** Ürünün köprü ayarı; ikisi de panelden girilir, sır burada DURMAZ. */
export type UrunKoprusu = {
  /** Yoklanacak adres (https, genel alan adı). */
  adres: string;
  /** Anahtarı taşıyan ortam değişkeninin ADI; değeri ortamda kalır. */
  sirDegiskeni: string | null;
};

export type UrunTanimi = {
  kod: string;
  ad: string;
  rozet: string;
  aciklama: string;
  /** Ürünün kendi giriş adresi; yoksa null (listede "—"). */
  adres: { url: string; host: string } | null;
  kopru: UrunKoprusu | null;
  /** Kodda tanımlı mı: kodu `ProductCode` birliğinde geçiyor mu. */
  koddaTanimli: boolean;
  /** Çekirdek (ArvoOS): aboneliği organization_licenses'ta. */
  cekirdek: boolean;
  acik: boolean;
  sira: number;
};

export type Katalog = {
  /** Açık ürünler, sırasıyla. Ekranların çizdiği liste. */
  hepsi: UrunTanimi[];
  /** Kapalılar dahil tamamı: konsolun ürün yönetimi ekranı bunu çizer. */
  tumu: UrunTanimi[];
  /** Çekirdek dışı açık ürünler = organization_product_licenses'takiler. */
  ek: UrunTanimi[];
  bul: (kod: string) => UrunTanimi | null;
  /** Ürünün adı; katalogda yoksa kodun kendisi (hiç boş metin dönmez). */
  ad: (kod: string) => string;
  /** Katalog tablosu okunabildi mi; yanlışsa liste yalnızca koddan. */
  okunabildi: boolean;
};

/* Kodda tanımlı ürünün adresi: ArvoARC bilerek PRODUCT_APPS'te değil
   (lib/site/routes — orada olsaydı hukuki metinlere ve llms.txt'ye de
   girerdi), o yüzden ayrıca soruluyor. */
const koddakiAdres = (kod: string): { url: string; host: string } | null =>
  kod === "arc" ? ARC_APP : (PRODUCT_APPS as Record<string, { url: string; host: string } | undefined>)[kod] ?? null;

/** Panelden girilen adresin host'u; ayrıştırılamazsa adres yok sayılır. */
function panelAdresi(ham: string | null): { url: string; host: string } | null {
  if (!ham) return null;
  try {
    return { url: ham, host: new URL(ham).host };
  } catch {
    return null;
  }
}

/* Kodda tanımlı ürünün sırası: PRODUCTS'taki sıra. Katalog satırının
   `sira` sütunu panelden tanımlananları aralarına sokabilsin diye
   onda da var; kodda tanımlılar için satırdaki değer kullanılıyor
   (migration 10/20/30/40 ile tohumladı). */
const koddakiSira = (kod: string) => (PRODUCTS.findIndex((u) => u.code === kod) + 1) * 10;

/** Kodda tanımlı ürünlerin tanımı; katalog satırı olmasa da bu liste geçerli. */
const koddanTanim = (urun: (typeof PRODUCTS)[number], sira: number): UrunTanimi => ({
  kod: urun.code,
  ad: urun.name,
  rozet: urun.badge,
  aciklama: urun.description,
  adres: koddakiAdres(urun.code),
  /* Kodda tanımlı ürünün köprüsü de kodda (lib/arvolab.ts,
     arc-bridge.ts, randevu-bridge.ts): ayrı veritabanına şema
     bilgisiyle yazıyor, bir adresle anlatılamaz. */
  kopru: null,
  koddaTanimli: true,
  cekirdek: urun.code === "arvoos",
  acik: true,
  sira,
});

const satirdanTanim = (satir: UrunKatalogSatiri): UrunTanimi => ({
  kod: satir.kod,
  ad: satir.ad,
  rozet: satir.rozet,
  aciklama: satir.aciklama ?? "",
  adres: panelAdresi(satir.adres),
  kopru: satir.kopru_adresi ? { adres: satir.kopru_adresi, sirDegiskeni: satir.kopru_sir_degiskeni } : null,
  koddaTanimli: false,
  cekirdek: false,
  acik: satir.acik,
  sira: satir.sira,
});

/**
 * Katalog satırlarını kodda tanımlı listeyle birleştirir.
 *
 * `satirlar` null ise (tablo okunamadı) yalnızca kodda tanımlı ürünler
 * döner ve `okunabildi` yanlış olur.
 */
export function katalogKur(satirlar: UrunKatalogSatiri[] | null): Katalog {
  const okunabildi = satirlar !== null;
  const satirHaritasi = new Map((satirlar ?? []).map((s) => [s.kod, s]));

  /*
    KODDA TANIMLI ÜRÜN HER ZAMAN LİSTEDE. Satırı silinse (yabancı
    anahtarlar ve tetikleyici buna izin vermiyor ama) ya da tablo hiç
    okunamasa bile ArvoOS, ArvoLab, ArvoARC ve ArvoCal ekranda durur:
    kod onlara isimle başvuruyor, "yok" göstermek yanlış olurdu.

    `acik` panelden kapatılabiliyor — kodda tanımlı üründe de: satışı
    durdurulmuş bir ürünü listeden çekmek bir karar, kodun değiştirmek
    istediği bir şey değil.
  */
  const koddakiler = PRODUCTS.map((urun) => {
    const satir = satirHaritasi.get(urun.code);
    const tanim = koddanTanim(urun, satir?.sira ?? koddakiSira(urun.code));
    return satir ? { ...tanim, acik: satir.acik } : tanim;
  });

  /* Panelden tanımlananlar: kodda karşılığı OLMAYAN satırlar. */
  const panelden = (satirlar ?? []).filter((s) => !PRODUCTS.some((u) => u.code === s.kod)).map(satirdanTanim);

  const tumu = [...koddakiler, ...panelden].sort((a, b) => a.sira - b.sira || a.kod.localeCompare(b.kod, "tr"));
  const hepsi = tumu.filter((u) => u.acik);
  const bul = (kod: string) => tumu.find((u) => u.kod === kod) ?? null;

  return {
    tumu,
    hepsi,
    ek: hepsi.filter((u) => !u.cekirdek),
    bul,
    ad: (kod: string) => bul(kod)?.ad ?? kod,
    okunabildi,
  };
}
