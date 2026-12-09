import { GRUP_BOYU, grupAraligi } from "../sonsuz-liste";
import type { Siralama } from "../tablo-tercihleri";

/*
  FİNANS LİSTELERİNİN SIRALAMA, GRUP VE TOPLAM KURALI (09.12.2026,
  Finans tablolarının ortak tabloya geçişi). Saf modül; testi
  tests/unit/finans-liste-motoru.test.ts.

  CRM ve İşler sıralamayı veritabanında yapıyor (liste görünümü + range).
  Finans listelerinin satırları ise veritabanında HAZIR DEĞİL: açık
  bakiye, kalan, durum, gecikme alacak dağıtımından (lib/finans/veri.ts →
  alacaklariKur) ve maliyet okumasından (maliyet-verisi.ts) hesaplanıyor
  ve o hesap bilerek tüm zamanları okuyor (AGENTS.md: "cari bakiyesi ve
  taksit merdiveni bilerek tüm zamanları okuyor"). Bu yüzden kural aynı,
  yeri farklı: süzgeç ve sıralama SUNUCUDA, hesaplanmış TÜM KÜMEYE
  uygulanıyor; gruplar ondan SONRA kesiliyor. Toplamlar da yüklenmiş
  satırlardan değil, süzgece uyan bütün kümeden ve para birimi başına.

  Eskiden Finans listeleri tek seferde bütün satırları çiziyor, alt
  toplamı yalnızca TRY satırlarından alıyordu (USD satır listede görünüp
  toplamda hiç yer almıyordu); sıralama sabitti.

  Sıralama anahtarı katalogdaki `sira.kolon` (lib/tablo-tercihleri.ts):
  Finans tablolarında bu bir veritabanı sütunu değil, satırın hesaplanmış
  alanının adı. Boş değer yön ne olursa olsun SONA gider (İşler'deki
  nullsFirst: false ile aynı); eşitlikte kimlik artan — iki yükleme
  arasında aynı sıranın korunması, bir kaydın iki grupta görünmemesi için.
*/

export type SiraDegeri = string | number | null | undefined;
export type SiraAnahtarlari<T> = Record<string, (satir: T) => SiraDegeri>;

const metinKarsilastir = new Intl.Collator("tr", { sensitivity: "base", numeric: true }).compare;

function degerKarsilastir(a: SiraDegeri, b: SiraDegeri, tur: Siralama["tur"]): number {
  if (tur === "sayi") return Number(a) - Number(b);
  /* Tarih "YYYY-AA-GG" (ya da ISO damga) metni: düz metin karşılaştırması doğru sırayı verir. */
  if (tur === "tarih") return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  return metinKarsilastir(String(a), String(b));
}

const bosMu = (d: SiraDegeri) => d === null || d === undefined || d === "" || (typeof d === "number" && !Number.isFinite(d));

/**
 * Satırları sıralar (yeni dizi). Sıralama yoksa ya da anahtarı tanımsızsa
 * listenin varsayılan sırası (`varsayilan`) kullanılır; ikisinde de son
 * söz kimlik.
 */
export function finansSirala<T extends { id: string }>(
  satirlar: readonly T[],
  siralama: Siralama | null,
  anahtarlar: SiraAnahtarlari<T>,
  varsayilan?: (a: T, b: T) => number,
): T[] {
  const anahtar = siralama ? anahtarlar[siralama.kolon] : undefined;
  const kimlik = (a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return [...satirlar].sort((a, b) => {
    if (siralama && anahtar) {
      const da = anahtar(a);
      const db = anahtar(b);
      const ba = bosMu(da);
      const bb = bosMu(db);
      if (ba !== bb) return ba ? 1 : -1;
      if (!ba) {
        const fark = degerKarsilastir(da, db, siralama.tur);
        if (fark) return siralama.artan ? fark : -fark;
      }
    } else if (varsayilan) {
      const fark = varsayilan(a, b);
      if (fark) return fark;
    }
    return kimlik(a, b);
  });
}

/** Sıralı tüm kümeden bir grup: aralık lib/sonsuz-liste ile aynı, devam bilgisi kesin (küme bellekte). */
export function finansGrubu<T>(liste: readonly T[], baslangic: number, boyut = GRUP_BOYU): { satirlar: T[]; devam: boolean; bas: number } {
  const [bas, son] = grupAraligi(baslangic, boyut);
  return { satirlar: liste.slice(bas, son + 1), devam: son + 1 < liste.length, bas };
}

export type BirimToplami = { birim: string; tutar: number };

/**
 * Para birimi başına toplam (kuruş). TRY başta, ötekiler kod sırasıyla;
 * kümede hiç görünmeyen birim yazılmaz. Birimler BİRBİRİNE ÇEVRİLMEZ
 * (kur kuralı yok, lib/rapor-para-birimi.ts ile aynı karar).
 */
export function birimToplamlari<T>(liste: readonly T[], birim: (satir: T) => string | null | undefined, tutar: (satir: T) => number | null | undefined): BirimToplami[] {
  const toplam = new Map<string, number>();
  for (const satir of liste) {
    const b = (birim(satir) || "TRY").toUpperCase();
    toplam.set(b, (toplam.get(b) ?? 0) + Math.round(Number(tutar(satir) ?? 0)));
  }
  return [...toplam.entries()]
    .sort(([a], [b]) => (a === "TRY" ? -1 : b === "TRY" ? 1 : a.localeCompare(b)))
    .map(([b, t]) => ({ birim: b, tutar: t }));
}

/** Türkçe arama: büyük/küçük harf ve fazla boşluk duyarsız "içerir". */
export const aramaMetni = (s: string | null | undefined) => (s ?? "").toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
export function aramayaUyar(terim: string, alanlar: readonly (string | null | undefined)[]): boolean {
  const t = aramaMetni(terim);
  return !t || alanlar.some((a) => aramaMetni(a).includes(t));
}

/*
  KISA LİSTE (09.12.2026): bütün küme ilk grupta ve en çok bu kadar satır
  → toplam son satırın HEMEN ALTINDA (tablonun içinde, akışta). Eskiden
  toplam her zaman kartın dibindeydi: üç satırlık bir listede satırlarla
  toplam arasında ekranın yarısı kadar boşluk kalıyordu. Uzun listede
  (kaydırdıkça yükleme ya da görünür alandan uzun) şerit kartın dibinde
  kalır; kaydırma ortak davranışla, toplam hep görünür. On satır 1440×1000
  ekranda liste alanının sığdırdığı kadar (57px satır).
*/
export const KISA_LISTE_SATIRI = 10;
export const kisaListeMi = (g: { satirlar: readonly unknown[]; devam: boolean }) => !g.devam && g.satirlar.length <= KISA_LISTE_SATIRI;
