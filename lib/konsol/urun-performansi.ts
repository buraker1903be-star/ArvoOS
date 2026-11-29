/*
  ÜRÜN PERFORMANSI — ÖLÇÜMÜN SAF ÇEKİRDEĞİ (26.11.2026, onaylı mockup).

  Genel Bakış'taki tablo ve ürün detayının şeridi AYNI hesaptan besleniyor:
  iki ayrı yerde kurulan süzgeç, tabloda bir şey gösterip detayda başka sayı
  yazmanın en kolay yolu (AGENTS.md, liste sayfaları notu).

  ÜÇ DURUM BİRBİRİNİN YERİNE GEÇMEZ:
    var          — kaynak bağlı, okundu; sayı gerçek (0 da gerçek bir sayıdır).
    kaynak_yok   — o ürün için ölçümün kaynağı HİÇ yok (örn. bireysel abonesi
                   olmayan üründe deneme dönüşümü). Ekranda "Veri bağlı değil".
    okunamadi    — kaynak bağlı ama sorgu düştü. Ekranda "Veri okunamadı".
  İkisinde de SIFIR BASILMAZ: okunamayan bir sorgudan gelen 0, "satış yok"
  diye okunur — yani yanlış değil, EMİN EMİN yanlış (AGENTS.md, okunamayan
  sorgu denetimi).
*/
import { paraBirimiCoz, topla, tutar, type Tutar } from "../para";
import { PRODUCTS, SUBSCRIBER_PRODUCTS } from "@/lib/products";
import { donemde, type Donem } from "./donem";

/*
  DAR EKRANDA GÖSTERİLEN ÖLÇÜT. Tabloyu yatay kaydırmak yerine tek
  sütun gösteriliyor; hangisi olduğu adreste (?olcut=). Üç ölçüt de
  aynı satırdan geliyor, seçim yalnızca neyin ÇİZİLECEĞİNİ söylüyor.
*/
export const OLCUTLER = [
  { kod: "musteri", etiket: "Aktif müşteri" },
  { kod: "donusum", etiket: "Denemeden ücretliye" },
  { kod: "tahsilat", etiket: "Tahsilat" },
] as const;
export type OlcutKodu = (typeof OLCUTLER)[number]["kod"];
export const olcutKodu = (deger: string | undefined): OlcutKodu =>
  OLCUTLER.some((o) => o.kod === deger) ? (deger as OlcutKodu) : "musteri";

export type Olcum<T> =
  | { durum: "var"; deger: T }
  | { durum: "kaynak_yok" }
  | { durum: "okunamadi" };

export const olcum = <T,>(deger: T): Olcum<T> => ({ durum: "var", deger });
export const kaynakYok = <T,>(): Olcum<T> => ({ durum: "kaynak_yok" });
export const okunamadi = <T,>(): Olcum<T> => ({ durum: "okunamadi" });

/** Okunabilmiş veri ya da düşmüş sorgu. */
export type Okuma<T> = { veri: T; hata?: false } | { veri?: undefined; hata: true };

export type AboneSatiri = { id: string; product: string; status: string; trial_ends_at: string | null; created_at: string };
/* Para birimi de okunuyor (28.11.2026): tahsilat tek bir sayı değil,
   birim başına ayrı toplam. Eski kayıtlarda boş olabilir ve TRY
   sayılıyor — tanınmayan bir birim toplamlara HİÇ girmiyor, çünkü
   hangi toplamın içine koyulacağı bilinmiyor. */
export type AboneOdemesi = { subscriber_id: string; amount: number | null; currency?: string | null; paid_at: string | null };
export type KurumOdemesi = { organization_id: string; product: string | null; amount: number | null; currency?: string | null; reviewed_at: string | null };
export type UrunLisansi = { organization_id: string; product: string; status: string };
export type CekirdekLisans = { organization_id: string; license_status: string | null };

/** Lisansı AÇIK sayılan durumlar: ürünü kullanıyor (deneme dahil). */
export const ACIK_LISANS = new Set(["active", "trialing", "past_due"]);
/** Bireysel abonede "açık": ürünü kullanabiliyor. */
export const ACIK_ABONE = new Set(["active", "trialing", "past_due"]);

export type Donusum = { denemeye: number; ucretliye: number; oran: number | null };

export type UrunSatiri = {
  kod: string;
  ad: string;
  aktifMusteri: Olcum<number>;
  donusum: Olcum<Donusum>;
  /** Birim başına ayrı toplam; farklı birimler TOPLANMIYOR. */
  tahsilat: Olcum<Tutar[]>;
  /*
    Ürünün köprü sağlığı (26.11.2026). Ana sayfadaki tabloda "Durum"
    sütunu bunu yazıyor; ölçümden DEĞİL, köprü yoklamasından geliyor ve
    satırı okuyan hesaplar buna bakmıyor — isteğe bağlı olmasının
    sebebi bu, ölçüm testleri alanı doldurmadan çalışmaya devam ediyor.
  */
  saglik?: UrunSagligi;
};

/** Ürün köprüsünün yoklama sonucu; etiket ve ton ekranda değil burada. */
export type UrunSagligi = {
  durum: "saglikli" | "sorunlu" | "bagli_degil";
  etiket: string;
  ton: "success" | "danger" | "neutral";
  /** Neden: "Ulaşılamıyor", "Anahtar tanımlı değil" gibi tek cümle. */
  not?: string;
};

export type Girdi = {
  donem: Donem;
  /** ArvoOS'un kendi kiracıları (çekirdek lisans). */
  cekirdek: Okuma<CekirdekLisans[]>;
  /** Öteki ürünlerin kurum lisansları. */
  urunLisanslari: Okuma<UrunLisansi[]>;
  aboneler: Okuma<AboneSatiri[]>;
  aboneOdemeleri: Okuma<AboneOdemesi[]>;
  kurumOdemeleri: Okuma<KurumOdemesi[]>;
  /** Müşteri sayılan kurumlar: iç ekip ve grup markası tahsilata girmez. */
  musteriKurumlar: Okuma<Set<string>>;
  /** Satırı çizilecek ürünler; beşinci ürün buradan gelir, JSX değişmez. */
  urunler?: readonly { code: string; name: string }[];
  /** Bireysel abonesi olan ürünler; dönüşümün kaynağı yalnızca burada var. */
  aboneliUrunler?: readonly string[];
};

const bos = <T,>(o: Okuma<T>): o is { veri?: undefined; hata: true } => Boolean(o.hata);

/**
 * Ürün başına aktif müşteri, deneme dönüşümü ve seçili dönemde tahsilat.
 * Girdideki satırlar ÇAĞIRAN tarafından, çağıranın yetkisiyle okunur;
 * bu fonksiyon yalnızca sayar.
 */
export function urunPerformansi(girdi: Girdi): UrunSatiri[] {
  const urunler = girdi.urunler ?? PRODUCTS;
  const aboneli = new Set(girdi.aboneliUrunler ?? SUBSCRIBER_PRODUCTS.map((u) => u.code));

  /* Abone → ürün haritası: abone ödemesinin ürünü abonenin kendisinden
     gelir, ödeme satırında ürün sütunu yok. */
  const aboneUrunu = new Map<string, string>();
  if (!bos(girdi.aboneler)) for (const a of girdi.aboneler.veri) aboneUrunu.set(a.id, a.product);

  /* Ödemesi olan aboneler: dönüşümün "ücretliye geçen" ayağı. Tutar değil
     VARLIK aranıyor — bir kuruşluk kredi alımı da ücretliye geçiştir. */
  const odemeliAbone = new Set<string>();
  if (!bos(girdi.aboneOdemeleri)) {
    for (const o of girdi.aboneOdemeleri.veri) if (o.paid_at) odemeliAbone.add(o.subscriber_id);
  }

  return urunler.map((urun) => ({
    kod: urun.code,
    ad: urun.name,
    aktifMusteri: aktifMusteri(urun.code, girdi),
    donusum: aboneli.has(urun.code) ? denemeDonusumu(urun.code, girdi, odemeliAbone) : kaynakYok<Donusum>(),
    tahsilat: donemTahsilati(urun.code, girdi, aboneUrunu),
  }));
}

/**
 * Lisansı açık MÜŞTERİ kurumu + açık bireysel abone.
 *
 * MÜŞTERİ SÜZGECİ 28.11.2026'da BURAYA ALINDI. Üç ekran aynı göstergeyi
 * gösteriyordu ama süzgeci yalnızca biri uyguluyordu: Ürünler listesi
 * `musteriMi` ile süzülmüş lisans satırları veriyor, Ana Sayfa ve ürün
 * detayı ham listeyi veriyordu. Canlıda ArvoLab için Ana Sayfa 11,
 * Ürünler listesi 10, ürün detayı 11 yazıyordu — aradaki bir, Arvo'nun
 * kendi kurumuydu. Gösterge "aktif MÜŞTERİ" olduğuna göre iç ekip
 * sayılmaz; süzgeç çağıranın elinde kalırsa üç ekran er geç yine
 * ayrışır. Tahsilat zaten aynı kümeyi kullanıyordu (donemTahsilati).
 *
 * Müşteri kümesi okunamadıysa sayı da okunamadı: eksik bir sayı
 * yazmaktansa "okunamadı" demek doğru (gerçek sıfır, eksik veri ve
 * okuma hatası birbirinden ayrı gösteriliyor).
 */
function aktifMusteri(kod: string, girdi: Girdi): Olcum<number> {
  if (bos(girdi.musteriKurumlar)) return okunamadi<number>();
  const musteri = girdi.musteriKurumlar.veri;
  const cekirdek = kod === "arvoos";
  let kurum: number;
  if (cekirdek) {
    if (bos(girdi.cekirdek)) return okunamadi<number>();
    kurum = girdi.cekirdek.veri.filter((s) => musteri.has(s.organization_id) && ACIK_LISANS.has(s.license_status ?? "")).length;
  } else {
    if (bos(girdi.urunLisanslari)) return okunamadi<number>();
    /* TEKİLLEŞTİRME: aynı kuruma aynı üründen iki lisans satırı
       açılabiliyor (ürün köprüsü yeniden yansıtınca). Kurum sayısı
       satır sayısı değil. */
    const kurumlar = new Set(
      girdi.urunLisanslari.veri
        .filter((s) => s.product === kod && musteri.has(s.organization_id) && ACIK_LISANS.has(s.status))
        .map((s) => s.organization_id),
    );
    kurum = kurumlar.size;
  }

  /* Bireysel abonesi olmayan üründe abone okuması gerekmiyor; olanlarda
     okunamadıysa toplam da güvenilmez — eksik bir sayı yazmaktansa
     okunamadı demek doğrusu. */
  const aboneli = (girdi.aboneliUrunler ?? SUBSCRIBER_PRODUCTS.map((u) => u.code)).includes(kod);
  if (!aboneli) return olcum(kurum);
  if (bos(girdi.aboneler)) return okunamadi<number>();
  const abone = girdi.aboneler.veri.filter((a) => a.product === kod && ACIK_ABONE.has(a.status)).length;
  return olcum(kurum + abone);
}

/*
  DENEME DÖNÜŞÜMÜ YALNIZCA BİREYSEL ABONEDE.

  Kurumda durum geçmişi tutulmuyor: lisans panelden elle 'active'
  yapılabiliyor ve "deneme → ücretli" geçişi kanıtlanamıyor. Kurum için
  oran üretmek, ölçülmemiş bir şeyi ölçülmüş göstermek olurdu.

  Bireyselde başlangıç grubu kanıtlanabiliyor: abone satırı ürünün
  köprüsünde İLK GİRİŞTE yaratılıyor ve deneme süresi tanımlıysa
  status='trialing', trial_ends_at = bugün + süre olarak yazılıyor
  (app/api/bridge/subscription/route.ts). Yani denemesi olan bir
  abonenin created_at'i denemenin başlangıcıdır.

  "İlk çalışmayı oluşturan" ARA ADIMI ÇİZİLMİYOR: ürünün kendi
  veritabanındaki etkinlik köprüden abone kırılımıyla gelmiyor
  (lib/urun-kullanimi.ts yalnızca toplam veriyor). Kaynağı olmayan bir
  adımı huniye koymak, oranı uydurmak demek.
*/
function denemeDonusumu(kod: string, girdi: Girdi, odemeliAbone: Set<string>): Olcum<Donusum> {
  if (bos(girdi.aboneler) || bos(girdi.aboneOdemeleri)) return okunamadi<Donusum>();
  const grup = girdi.aboneler.veri.filter(
    (a) => a.product === kod && a.trial_ends_at && donemde(a.created_at, girdi.donem),
  );
  if (!grup.length) return olcum({ denemeye: 0, ucretliye: 0, oran: null });
  const ucretliye = grup.filter((a) => odemeliAbone.has(a.id)).length;
  return olcum({ denemeye: grup.length, ucretliye, oran: ucretliye / grup.length });
}

/*
  SEÇİLİ DÖNEMDE TAHSİLAT — İKİ KAYNAK, ÜST ÜSTE BİNMEZ.

  platform_tahsilat_ozeti() ile aynı iki kaynak: onaylı kurum ödeme
  istekleri ve bireysel abone ödemeleri. Üçüncü bir kaynak EKLENMEZ:
  billing_subscriptions her kurum ödemesinin aktivasyon ikizi ve onaylı
  istekle birlikte toplanınca her ödeme iki kez sayılıyordu (AGENTS.md).

  Kurum tarafında yalnızca MÜŞTERİ kurumlar: iç ekip ve grup markası
  ödemesi gelir değil.
*/
function donemTahsilati(kod: string, girdi: Girdi, aboneUrunu: Map<string, string>): Olcum<Tutar[]> {
  if (bos(girdi.kurumOdemeleri) || bos(girdi.musteriKurumlar)) return okunamadi<Tutar[]>();
  const musteri = girdi.musteriKurumlar.veri;
  const kalemler: Tutar[] = [];
  /* Birimi tanınmayan kayıt (ISO kısıtından önceki bir satır) hiçbir
     toplama girmiyor: yanlış birime koymaktansa dışarıda bırakmak
     doğru, ve ekran "tanınmayan birim" uyarısını ayrıca yazıyor. */
  const ekle = (altBirim: number | null, birim: string | null | undefined) => {
    const pb = paraBirimiCoz(birim ?? "TRY");
    if (pb && altBirim) kalemler.push(tutar(altBirim, pb));
  };
  for (const o of girdi.kurumOdemeleri.veri) {
    if (o.product !== kod) continue;
    if (!musteri.has(o.organization_id)) continue;
    if (!donemde(o.reviewed_at, girdi.donem)) continue;
    ekle(o.amount, o.currency);
  }
  /* Bireysel ödemelerin ürünü abone satırından geliyor; abone listesi
     okunamadıysa bu ürünün toplamı eksik kalırdı. */
  const aboneli = (girdi.aboneliUrunler ?? SUBSCRIBER_PRODUCTS.map((u) => u.code)).includes(kod);
  if (aboneli) {
    if (bos(girdi.aboneOdemeleri) || bos(girdi.aboneler)) return okunamadi<Tutar[]>();
    for (const o of girdi.aboneOdemeleri.veri) {
      if (aboneUrunu.get(o.subscriber_id) !== kod) continue;
      if (!donemde(o.paid_at, girdi.donem)) continue;
      ekle(o.amount, o.currency);
    }
  }
  return olcum(topla(kalemler));
}
