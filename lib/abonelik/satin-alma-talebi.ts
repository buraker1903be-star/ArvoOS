/*
  SATIN ALMA TALEBİ (14.12.2026, Abonelik ve Paketler kartı).
  USD paketleri (lib/abonelik/usd-katalog) için kartla ödeme (Paddle
  pilotu) henüz açık değil. Ödeme kapalıyken paket düğmesi boşa çıkmasın
  ya da PayTR'nin TL yoluna yanlış fiyatla gitmesin diye bir SATIN ALMA
  TALEBİ açılır ve numarası döner; ekip talebi inceleyip ödeme bağlantısı
  ya da proforma hazırlar. Eskiden paket kartlarında hiç düğme yoktu,
  müşteri yalnızca "Teklif al"a yönleniyordu.

  Kayıt, teklif talebiyle aynı yere gider: destek kuyruğu (support_tickets,
  kategori "billing"), konu öneki "Satın alma talebi · ". Yeni tablo ya da
  migration yok; kurucunun Destek ekranı bu kuyruğu zaten kurum adıyla
  gösteriyor.

  Tutar FORMDAN gelmez: ürün + paket + dönemden katalogdan hesaplanır.
  Gönderim ücret, abonelik ya da lisans DEĞİŞTİRMEZ.

  Saf modül; testi tests/unit/satin-alma-talebi.test.ts.
*/
import { DONEM_ADI, PAKET_ADI, URUN_ADI, USD_PAKETLER, USD_URUNLER, donemFiyati, katalogSatiri, usdYaz, type Donem, type UsdPaket, type UsdUrun } from "./usd-katalog";

export const SATIN_ALMA_ONEKI = "Satın alma talebi · ";

/*
  USD ÖDEMESİ AÇIK MI. Bugün kapalı: Paddle pilotu ayrı adımda açılacak.
  Açıldığında düğmeler "Satın al / Paketi yükselt" diye ödemeye gider;
  kapalıyken "Satın alma talebi oluştur" talep açar.
*/
export const USD_ODEME = { acik: false, neden: "Kartla USD ödeme henüz açılmadı" } as const;

/*
  Mevcut TL paketinin USD kataloğundaki karşılığı (usd-katalog.ts'teki
  eşleme): Başlangıç → Standart, Kurumsal → Plus. Yalnızca ArvoOS'ta
  paket kodu var; ArvoLab ve ArvoCal lisans satırında paket yok,
  karşılığı bilinmiyor (null) ve uydurulmaz.

  Özel kurum (enterprise) KARŞILIKSIZ (14.12.2026, kurum sahibinin
  kararı): teklif usulü, kendi fiyatı ve kotasıyla süren bir paket.
  Eskiden Pro'ya eşleniyordu; AkademikMerkez'in ₺4.500'lük Özel kurum
  aboneliği sağ kartta "Pro · Aktif" ve Pro paketinde "Mevcut paketiniz"
  görünüyor, sol kartta ise "Özel kurum paketi" yazıyordu.
*/
const ARVOOS_KARSILIK: Record<string, UsdPaket> = { starter: "standart", professional: "plus" };
export function mevcutUsdPaketi(urun: UsdUrun, planKodu: string | null | undefined): UsdPaket | null {
  return urun === "arvoos" && planKodu ? ARVOOS_KARSILIK[planKodu] ?? null : null;
}

export type PaketEylemi = "mevcut" | "satin-al" | "yukselt" | "degistir";

/*
  Paket kartının durumu. Abone değil → Satın al. Abone ve paketi biliniyor
  → aynı paket "Mevcut paketiniz", üstü "Paketi yükselt", altı "Paket
  değiştir". Abone ama paketi bilinmiyor → "Paket değiştir" (talepte
  ekip netleştirir).
*/
export function paketEylemi(abone: boolean, mevcut: UsdPaket | null, paket: UsdPaket): PaketEylemi {
  if (!abone) return "satin-al";
  if (mevcut === null) return "degistir";
  const fark = USD_PAKETLER.indexOf(paket) - USD_PAKETLER.indexOf(mevcut);
  return fark === 0 ? "mevcut" : fark > 0 ? "yukselt" : "degistir";
}

export const EYLEM_ADI: Record<PaketEylemi, string> = { mevcut: "Mevcut paketiniz", "satin-al": "Satın al", yukselt: "Paketi yükselt", degistir: "Paketi değiştir" };

export type SatinAlmaGirdisi = { urun: UsdUrun; paket: UsdPaket; donem: Donem };

/** Formu doğrular; katalogda olmayan bir birleşim reddedilir. Hata metni kullanıcıya gider. */
export function satinAlmaGirdisiniDogrula(g: { urun: string; paket: string; donem: string }): SatinAlmaGirdisi {
  const urun = USD_URUNLER.find((u) => u === g.urun);
  if (!urun) throw new Error("Ürün seçin.");
  const paket = USD_PAKETLER.find((p) => p === g.paket);
  if (!paket) throw new Error("Paket seçin.");
  if (g.donem !== "aylik" && g.donem !== "yillik") throw new Error("Ödeme dönemini seçin (aylık ya da yıllık).");
  katalogSatiri(urun, paket);
  return { urun, paket, donem: g.donem };
}

export const satinAlmaKonusu = (g: SatinAlmaGirdisi) => `${SATIN_ALMA_ONEKI}${URUN_ADI[g.urun]} · ${PAKET_ADI[g.paket]} · ${DONEM_ADI[g.donem]}`;
export const satinAlmaTalebiMi = (konu: string) => konu.startsWith(SATIN_ALMA_ONEKI);
/** "ST-1A2B3C4D": kayıt kimliğinden; teklif talebinin "TT-" numarasıyla aynı kural. */
export const satinAlmaNo = (id: string) => "ST-" + id.replace(/-/g, "").slice(0, 8).toLocaleUpperCase("en-US");

export type SatinAlmaBaglami = { kurum: string; mevcutPaket: string; kisi: string; eposta: string | null; telefon: string | null };

/** Kuyruğun ilk mesajı: tutar katalogdan, kurum ve iletişim oturumdan. */
export function satinAlmaMesaji(g: SatinAlmaGirdisi, eylem: PaketEylemi, b: SatinAlmaBaglami): string {
  const fiyat = donemFiyati(katalogSatiri(g.urun, g.paket), g.donem);
  return [
    `Kurum: ${b.kurum}`,
    `İstek: ${EYLEM_ADI[eylem]} · ${URUN_ADI[g.urun]} ${PAKET_ADI[g.paket]}`,
    `Dönem: ${DONEM_ADI[g.donem]} · ${usdYaz(fiyat)} ${g.donem === "aylik" ? "/ ay" : "/ yıl"} (vergi hariç, katalog fiyatı)`,
    `Mevcut paket: ${b.mevcutPaket}`,
    `İletişim: ${[b.kisi, b.eposta, b.telefon].filter(Boolean).join(" · ")}`,
    "",
    `Ödeme henüz etkin değil (${USD_ODEME.neden}); bu talep ücret, abonelik ya da lisans değişikliği yapmaz. Ekip ödeme bağlantısı ya da proforma hazırlar.`,
  ].join("\n");
}

/** Konudan ürün · paket · dönem (Taleplerim listesi). */
export function satinAlmaKonusundanOku(konu: string): { urun: string; paket: string; donem: string } | null {
  if (!satinAlmaTalebiMi(konu)) return null;
  const [urun, paket, donem] = konu.slice(SATIN_ALMA_ONEKI.length).split(" · ");
  return urun && paket && donem ? { urun, paket, donem } : null;
}
