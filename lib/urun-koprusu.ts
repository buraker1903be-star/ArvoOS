import { unstable_cache } from "next/cache";
import { genelHttpsAdresMi } from "@/lib/genel-adres";
import type { UrunSagligi } from "@/lib/konsol/urun-performansi";
import type { UrunTanimi } from "@/lib/urun-katalogu-cekirdek";

/*
  PANELDEN TANIMLANAN ÜRÜNÜN KÖPRÜSÜ — YALNIZCA YOKLAMA (29.11.2026).

  Kodda tanımlı üç ürünün köprüsü (lib/arvolab.ts, arc-bridge.ts,
  randevu-bridge.ts) ürünün KENDİ veritabanına şema bilgisiyle yazıyor:
  kurum, lisans, üyelik ve hesap satırlarını üç ayrı biçimde
  kopyalıyor. Böyle bir yazma genelleştirilemez — hangi tabloya hangi
  sütunlarla yazılacağı bir adresle anlatılamaz.

  Bu yüzden panelden tanımlanan ürünün köprüsü "AYAKTA MI" sorusunu
  yanıtlar, lisans yansıtmaz. Ekranda da böyle yazıyor: lisans konsolda
  tutulur, ürün onu kendi tarafında sormak zorundadır. Yansıtmalı bir
  köprü gerektiğinde o hâlâ kod işi (lib/yansitma-hatasi.ts → KOPRULER
  tablosuna satır).

  SIR TABLODA DEĞİL: satır anahtarı taşımıyor, anahtarı taşıyan ORTAM
  DEĞİŞKENİNİN ADINI taşıyor (`kopru_sir_degiskeni`). Değişken yoksa
  ya da boşsa köprü "Bağlı değil" olur — bu bir hata değil, kurulum
  eksiği; etiketler kodda tanımlı ürünlerle AYNI sözlükten
  (urunler/page.tsx: aynı durumu iki ekranda iki kelimeyle yazmak bu
  depoda bir kez yaşandı).

  ADRESİ SUNUCU ÇAĞIRIYOR, o yüzden genel olmak zorunda
  (lib/genel-adres.ts; veritabanında aynı kural düzenli ifadeyle).
  Kısıt zaten engelliyor ama kapı burada da duruyor: kısıt bir
  migration'la gevşetilse istek yine çıkmaz.
*/

/** Yoklama süresi: köprü ayakta değilse ekranı bekletmemeli. */
const ZAMAN_ASIMI_MS = 4000;

/*
  YOKLAMA 60 SANİYE ÖNBELLEKTE — kodda tanımlı köprülerle aynı süre
  (lib/kopru-sagliklari.ts). Ürünler listesi, ürün detayı ve ana sayfa
  aynı soruyu soruyor; her açılışta her ürüne gitmek canlıda Ürünler'in
  yavaş açılmasının sebebiydi. Köprü durumu dakikalar içinde değişen
  bir şey değil.

  Önbellek anahtarı argümanlardan kuruluyor: adres ya da değişken adı
  değişince (kurucu düzenledi) yoklama yeniden yapılıyor — eski ayarın
  sonucu yeni ayarın cevabı olarak gösterilmez.
*/
const yoklamayiOnbellekle = unstable_cache(
  async (adres: string, degisken: string | null): Promise<UrunSagligi> => kopruyuYokla(adres, degisken),
  ["panel-urun-koprusu"],
  { revalidate: 60 },
);

export async function panelUrunSagligi(urun: UrunTanimi): Promise<UrunSagligi> {
  const kopru = urun.kopru;
  if (!kopru) {
    return {
      durum: "bagli_degil",
      etiket: "Bağlı değil",
      ton: "neutral",
      not: "Köprü adresi girilmedi; ürün lisansı konsolda tutuluyor.",
    };
  }
  if (!genelHttpsAdresMi(kopru.adres)) {
    return { durum: "sorunlu", etiket: "Dikkat gerektiriyor", ton: "danger", not: "Köprü adresi geçersiz (https ve genel bir alan adı olmalı)." };
  }

  const anahtar = kopru.sirDegiskeni ? (process.env[kopru.sirDegiskeni] ?? "").trim() : "";
  if (kopru.sirDegiskeni && !anahtar) {
    return {
      durum: "bagli_degil",
      etiket: "Bağlı değil",
      ton: "neutral",
      not: `Köprü anahtarı tanımlı değil (${kopru.sirDegiskeni}). Değişkeni ekleyip yeniden dağıtın.`,
    };
  }

  return yoklamayiOnbellekle(kopru.adres, kopru.sirDegiskeni);
}

/** Tek bir yoklama; önbelleğe giren gövde. */
async function kopruyuYokla(adres: string, degisken: string | null): Promise<UrunSagligi> {
  const anahtar = degisken ? (process.env[degisken] ?? "").trim() : "";
  try {
    const yanit = await fetch(adres, {
      method: "GET",
      /* Anahtar varsa gönderiliyor; yoksa açık bir yoklama adresi
         beklenir (ürün tarafının kararı, konsolun değil). */
      headers: anahtar ? { Authorization: `Bearer ${anahtar}` } : undefined,
      signal: AbortSignal.timeout(ZAMAN_ASIMI_MS),
      /* Next'in veri önbelleği KAPALI: tazeliği yukarıdaki 60 saniyelik
         sarmalayıcı yönetiyor. İkisi birden açık olsa süre çarpışır ve
         "köprü dün ayaktaydı" diyen bir 200 bugünün cevabı sayılırdı. */
      cache: "no-store",
    });
    if (!yanit.ok) {
      return { durum: "sorunlu", etiket: "Dikkat gerektiriyor", ton: "danger", not: `Köprü ${yanit.status} döndü.` };
    }
    return { durum: "saglikli", etiket: "Sağlıklı", ton: "success", not: "Köprü yoklaması başarılı." };
  } catch (hata) {
    /* Zaman aşımı ile bağlantı hatasını ayırmıyoruz: ikisi de
       "yanıt vermiyor" ve kurucunun yapacağı iş aynı. */
    const sebep = hata instanceof Error ? hata.message : "bilinmeyen hata";
    return { durum: "sorunlu", etiket: "Dikkat gerektiriyor", ton: "danger", not: `Köprüye ulaşılamadı: ${sebep}` };
  }
}
