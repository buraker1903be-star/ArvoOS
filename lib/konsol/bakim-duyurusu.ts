import { istanbulTimestamp } from "@/lib/istanbul-date";
import { PRODUCTS, type ProductCode } from "@/lib/products";

/*
  PLANLI BAKIM DUYURUSU — saf kurallar (30.11.2026).

  Ekran app/panel/platform/bakim, tablo 20261130130628, testi
  tests/unit/konsol-bakim-duyurusu.test.ts.

  Kurumlara duyuru (lib/platform-duyuru.ts) tek hedef ve zamansız
  çalışıyordu: "ArvoLab 3 Aralık 02:00–04:00 arası kapalı" demek için
  ne aralık ne de birden fazla ürün seçilebiliyordu.

  SAAT GİRDİSİ TÜRKİYE SAATİ. Form `datetime-local` gönderiyor ve o
  değer dilimsiz ("2026-12-03T02:00"); sunucu UTC'de çalıştığı için
  olduğu gibi okunsa iki saat kayardı. Dönüşüm tek yerde
  (lib/istanbul-date · istanbulTimestamp, +03:00 sabit — Türkiye
  2016'dan beri yaz saati uygulamıyor).

  BAŞLANGIÇ, PLANLANAN KESİNTİNİN SAATİDİR: duyurunun gönderim anı
  değil. Gönderim yayımlanınca başlıyor (yayimlandi), kesinti
  başlangıçta.
*/

export const BAKIM_URUNLERI = PRODUCTS.map((u) => ({ kod: u.code, ad: u.name }));
const GECERLI_URUN = new Set<string>(PRODUCTS.map((u) => u.code));

export type BakimGirdisi = {
  baslik: string;
  mesaj: string;
  baslangic: Date;
  bitis: Date;
  urunler: ProductCode[];
};

/* En uzun bakım penceresi: 30 gün. Daha uzunu bir yazım hatasıdır
   (yıl yanlış girilmiş) ve o duyuru bütün müşterilere gider. */
export const AZAMI_SURE_SAAT = 24 * 30;

/** `datetime-local` değeri ("2026-12-03T02:00") → Türkiye saatiyle an. */
export function yerelAni(deger: string): Date | null {
  const [gun, saat] = deger.split("T");
  if (!gun || !saat) return null;
  return istanbulTimestamp(gun, saat.slice(0, 5));
}

/** Bir anı `datetime-local` kutusunun beklediği Türkiye saatine çevirir. */
export function kutuDegeri(an: Date): string {
  const p = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(an);
  /* sv-SE "2026-12-03 02:00" veriyor; kutu "T" bekliyor. */
  return p.replace(" ", "T");
}

/** Girdiyi denetler; hata varsa Türkçe mesajla fırlatır. */
export function bakimDogrula(ham: {
  baslik: string; mesaj: string; baslangic: string; bitis: string; urunler: string[];
}): BakimGirdisi {
  const baslik = ham.baslik.trim();
  const mesaj = ham.mesaj.trim();
  if (baslik.length < 3 || baslik.length > 120) throw new Error("Başlık 3–120 karakter olmalı.");
  if (mesaj.length < 3 || mesaj.length > 2000) throw new Error("Mesaj 3–2000 karakter olmalı.");

  /* Yineleyen seçim tek sayılıyor: aynı ürünü iki kez işaretlemek
     alıcıyı ikiye katlamamalı. */
  const urunler = [...new Set(ham.urunler.map((u) => u.trim()).filter(Boolean))];
  if (!urunler.length) throw new Error("En az bir hedef ürün seçin.");
  const tanimsiz = urunler.find((u) => !GECERLI_URUN.has(u));
  if (tanimsiz) throw new Error(`Tanınmayan ürün: ${tanimsiz}`);

  const baslangic = yerelAni(ham.baslangic);
  const bitis = yerelAni(ham.bitis);
  if (!baslangic) throw new Error("Başlangıç saatini girin.");
  if (!bitis) throw new Error("Bitiş saatini girin.");
  /*
    GEÇERSİZ ARALIK SUNUCUDA REDDEDİLİYOR. Tarayıcı `min` niteliğiyle
    yardımcı oluyor ama form doğrudan da gönderilebilir; kısıt
    veritabanında da var (platform_bakim_araligi).
  */
  if (bitis.getTime() <= baslangic.getTime()) throw new Error("Bitiş, başlangıçtan sonra olmalı.");
  const saat = (bitis.getTime() - baslangic.getTime()) / 3_600_000;
  if (saat > AZAMI_SURE_SAAT) throw new Error(`Bakım penceresi en çok ${AZAMI_SURE_SAAT / 24} gün olabilir; tarihleri kontrol edin.`);

  return { baslik, mesaj, baslangic, bitis, urunler: urunler as ProductCode[] };
}

export type BakimDurumu = "planlandi" | "suruyor" | "bitti";

/** Kesintinin o andaki hâli; ekrandaki rozet bunu yazıyor. */
export function bakimDurumu(baslangic: string | Date, bitis: string | Date, simdi: number): BakimDurumu {
  const bas = baslangic instanceof Date ? baslangic.getTime() : Date.parse(baslangic);
  const son = bitis instanceof Date ? bitis.getTime() : Date.parse(bitis);
  if (simdi < bas) return "planlandi";
  if (simdi >= son) return "bitti";
  return "suruyor";
}

export type Sayim = { tamam: number; hata: number; suruyor: number };
export type KanalOzeti = { tamam: number; hata: number; suruyor: number; durum: "yok" | "tamam" | "kismi" | "hata" | "suruyor" };

/*
  KANALIN TESLİM DURUMU GÖNDERİM SATIRLARINDAN. Ekrandaki rozet
  uygulamanın "herhalde gitmiştir"inden değil, alıcı başına yazılan
  satırlardan geliyor: bir kanal düşerse öteki "tamam" kalıyor ve
  yeniden deneme yalnızca düşeni topluyor.
*/
/*
  Kanal özeti SAYIMLARDAN (30.11.2026). Eskiden gönderim satırlarının
  kendisini alıp bellekte sayıyordu; satırlar alıcı sayısı kadar ve
  sınırlı bir sorgudan sayı çıkarmak, tavana ulaşıldığı gün rozeti
  sessizce eksiltiyordu. Sayım artık platform_bakim_ozeti görünümünde.

  Hiç satır yoksa "yok": gönderim başlamamış demek, "gitmedi" değil.
*/
export function kanalOzeti(sayim: Sayim | undefined): KanalOzeti {
  const tamam = sayim?.tamam ?? 0;
  const hata = sayim?.hata ?? 0;
  const suruyor = sayim?.suruyor ?? 0;
  if (!tamam && !hata && !suruyor) return { tamam, hata, suruyor, durum: "yok" };
  if (suruyor) return { tamam, hata, suruyor, durum: "suruyor" };
  if (!hata) return { tamam, hata, suruyor, durum: "tamam" };
  return { tamam, hata, suruyor, durum: tamam ? "kismi" : "hata" };
}

export const KANAL_ADI = { panel: "Panel bildirimi", eposta: "E-posta" } as const;
export const DURUM_ADI: Record<KanalOzeti["durum"], string> = {
  yok: "Gönderim yok",
  suruyor: "Gönderiliyor",
  tamam: "Tamamlandı",
  kismi: "Kısmen gitti",
  hata: "Gönderilemedi",
};
export const DURUM_TONU: Record<KanalOzeti["durum"], string> = {
  yok: "neutral", suruyor: "info", tamam: "success", kismi: "warning", hata: "danger",
};
