import { istanbulTime, istanbulTimestamp, todayInIstanbul } from "./istanbul-date";
import { buHaftaAraligi } from "./operasyon-termin";

/*
  CRM TAKİP (HATIRLATICI) KARARLARI (02.12.2026, CRM 2. etap).

  Hatırlatıcı crm_appointments satırı (20261202113602): talep, teklif ya
  da sözleşmeye bağlı olabilir; Takvim'den kalan randevular bağsız. Bu
  modül saf: listelerdeki "Sonraki takip", Genel Bakış'taki "Bugün ve
  geciken takipler" ve erteleme aynı gün sınırını kullansın diye karar
  tek yerde (tests/unit/crm-takip.test.ts).

  GÜN TÜRKİYE SAATİYLE. Sunucu UTC'de; "bugün" ve "gecikti" kararı
  todayInIstanbul'dan. Eskiden Takvim'de randevu saati sunucunun yerel
  saatiyle yazılıyordu ve 3 saat kayıyordu (istanbul-date.ts).
*/

export type KayitTuru = "talep" | "teklif" | "sozlesme";
export const KAYIT_TURLERI: readonly KayitTuru[] = ["talep", "teklif", "sozlesme"];
export const kayitTuruMu = (deger: unknown): deger is KayitTuru => typeof deger === "string" && (KAYIT_TURLERI as readonly string[]).includes(deger);

export type TakipDurumu = "gecikti" | "bugun" | "ileride";

/*
  ERTELEME: aynı saatte, bugünden itibaren N gün sonra. Eski tarihten
  saymak geciken bir hatırlatıcıyı ("3 gün önce") yine geçmişe atabilirdi;
  saat korunuyor ki satışçının seçtiği görüşme saati kaybolmasın.
*/
export const ERTELEME_SECENEKLERI = [
  { anahtar: "yarin", etiket: "Yarın", gun: 1 },
  { anahtar: "3gun", etiket: "3 gün sonra", gun: 3 },
  { anahtar: "hafta", etiket: "1 hafta sonra", gun: 7 },
] as const;
export type ErtelemeAnahtari = (typeof ERTELEME_SECENEKLERI)[number]["anahtar"];

/** Gün anahtarına ("2026-12-02") n gün ekler; takvim günü, saat dilimi dışı. */
export function gunEkle(gunAnahtari: string, gun: number) {
  const t = new Date(`${gunAnahtari}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + gun);
  return t.toISOString().slice(0, 10);
}

export function ertelemeAni(anahtar: string, eskiAn: Date, simdi: Date = new Date()): Date | null {
  const secenek = ERTELEME_SECENEKLERI.find((s) => s.anahtar === anahtar);
  if (!secenek) return null;
  return istanbulTimestamp(gunEkle(todayInIstanbul(simdi), secenek.gun), istanbulTime(eskiAn));
}

export function takipDurumu(an: Date, simdi: Date = new Date()): TakipDurumu {
  if (an.getTime() < simdi.getTime()) return "gecikti";
  return todayInIstanbul(an) === todayInIstanbul(simdi) ? "bugun" : "ileride";
}

const AYLAR = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

/** "Bugün 14:00", "Yarın 09:00", "5 Ara 09:00"; gecikmişse "2 gün gecikti" / "Bugün 09:00 · gecikti". */
export function takipEtiketi(an: Date, simdi: Date = new Date()) {
  const gun = todayInIstanbul(an);
  const bugun = todayInIstanbul(simdi);
  const saat = istanbulTime(an);
  const [, ay, g] = gun.split("-").map(Number);
  const tarih = gun === bugun ? `Bugün ${saat}` : gun === gunEkle(bugun, 1) ? `Yarın ${saat}` : `${g} ${AYLAR[ay - 1]} ${saat}`;
  if (an.getTime() >= simdi.getTime()) return tarih;
  if (gun === bugun) return `${tarih} · gecikti`;
  const fark = Math.round((Date.parse(`${bugun}T12:00:00Z`) - Date.parse(`${gun}T12:00:00Z`)) / 86400000);
  return `${fark} gün gecikti`;
}

/** Genel Bakış bölümünün üst sınırı: bugünün sonu (Türkiye) — bugün ve geciken her açık takip. */
export function bugununSonu(simdi: Date = new Date()) {
  return istanbulTimestamp(gunEkle(todayInIstanbul(simdi), 1), "00:00")!;
}

/** Hatırlatıcının açıldığı kayda bağlantı. */
export function kayitAdresi(tur: KayitTuru, kayitId: string) {
  return tur === "talep" ? `/panel/crm/requests/${kayitId}` : tur === "teklif" ? `/panel/crm/proposals/${kayitId}` : `/panel/crm/contracts/${kayitId}`;
}

/*
  GENEL BAKIŞ TAKİP SÜZGECİ (02.12.2026, onaylı Genel Bakış tasarımı):
  Tümü · Geciken · Bugün. Değer adresten (?takip=) geliyor; tanınmayan
  değer "tumu" — elle yazılmış bozuk bir adres boş bir tablo değil,
  bütün takipleri göstersin. "Bugün" gecikmemiş bugünkü takipler:
  bugün saati geçmiş bir takip "Geciken"de (takipDurumu ile aynı kural),
  böylece iki sekmenin sayısı toplamı verir.
*/
export type TakipSuzgeci = "tumu" | "geciken" | "bugun";
export const takipSuzgeci = (deger: unknown): TakipSuzgeci => (deger === "geciken" || deger === "bugun" ? deger : "tumu");

/** Tablodaki mutlak zaman: "20 Oca 10:00" (durum ayrı rozette: Geciken / Bugün). */
export function takipTarihSaati(an: Date) {
  const [, ay, g] = todayInIstanbul(an).split("-").map(Number);
  return `${g} ${AYLAR[ay - 1]} ${istanbulTime(an)}`;
}

/*
  ANA EKRAN "ÖNCELİKLER" SEKMELERİ (03.12.2026, AkademikMerkez mockup'ı).
  Bugün · Geciken · Bu hafta. Geciken ve Bugün yukarıdaki Genel Bakış
  süzgeciyle aynı kural (gecikmiş = şimdiden önce; bugün = şimdiden gün
  sonuna). "Bu hafta" şimdiden pazar gecesine kadar, yani bugünün kalanını
  da içerir: "Bu hafta teslim" kartıyla (buHaftaAraligi) aynı hafta. Pazar
  günü Bu hafta ile Bugün aynı listeyi gösterir. Gecikmiş takip Bu hafta'da
  yok: o Geciken'de, iki yerde sayılmasın.
*/
export type OncelikSekmesi = "bugun" | "geciken" | "hafta";
export const ONCELIK_SEKMELERI: readonly { anahtar: OncelikSekmesi; ad: string }[] = [
  { anahtar: "bugun", ad: "Bugün" },
  { anahtar: "geciken", ad: "Geciken" },
  { anahtar: "hafta", ad: "Bu hafta" },
];

/** Bu haftanın sonu: önümüzdeki pazartesi 00:00 (Türkiye); pazar günü yarın 00:00. */
export function haftaninSonu(simdi: Date = new Date()) {
  return istanbulTimestamp(gunEkle(buHaftaAraligi(todayInIstanbul(simdi)).son, 1), "00:00")!;
}
