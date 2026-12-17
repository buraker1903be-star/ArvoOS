import type { AkisOgesi, Parca } from "@/lib/teslim-paketi/akis";

/*
  İŞ RAPORU (17.12.2026, Operasyon → İşler → "Rapor Hazırla").

  Personel bir dönemin işlerini seçip yöneticisine PDF olarak gönderir.
  Ekrandaki önizleme, indirilen PDF ve e-postanın eki AYNI modelden
  (RaporModeli) çizilir: önizlemede "3 geciken" yazıp PDF'te 2 yazmanın
  en kolay yolu iki ayrı yerde sayım yapmaktır. Model sunucuda kurulur
  (app/panel/operations/isler/rapor/veri.ts: kurum kapsamı, RLS, liste
  süzgeci); bu dosya yalnızca saf kurallar.

  DÖNEM KURALI: iş, dönemde açık olduysa ya da dönemde tamamlandıysa
  rapora girer — dönem bitmeden açılmış VE (tamamlanmamış YA DA
  tamamlanma günü dönem başından sonra). Tamamlanma günü teslim damgası
  (delivered_at); yoksa son güncelleme.

  DURUM GRUBU: her iş TEK grupta sayılır, sıra
    tamamlandı → gecikti → onay bekliyor → devam ediyor.
  Geciken ve onay bekleyen bir iş "gecikti"dir: yöneticinin önce görmesi
  gereken o. Gecikme ölçütü dönem sonu (bugün dönem içindeyse bugün):
  geçen ayın raporu geçen ayın sonundaki gecikmeyi söyler.

  TUTAR: yalnızca finans yetkisi olana (finance.gor). Yetkisi olmayanın
  modelinde tutar alanı hiç yok — PDF'e "gizli" yazmak yerine sütun
  çizilmez. Sunucu da yetkisiz kişide sözleşme tutarını okumaz.

  Saf modül: tests/unit/is-raporu.test.ts.
*/

export type DonemSecimi = "bu-hafta" | "gecen-hafta" | "bu-ay" | "gecen-ay" | "ozel";
export const DONEM_SECENEKLERI: { kod: DonemSecimi; ad: string }[] = [
  { kod: "bu-ay", ad: "Bu ay" },
  { kod: "gecen-ay", ad: "Geçen ay" },
  { kod: "bu-hafta", ad: "Bu hafta" },
  { kod: "gecen-hafta", ad: "Geçen hafta" },
  { kod: "ozel", ad: "Tarih aralığı" },
];

export const EN_UZUN_DONEM_GUN = 366;
export const EN_COK_IS = 300;
export const NOT_SINIRI = 1500;
export const MESAJ_SINIRI = 4000;
export const KONU_SINIRI = 200;

const gunEkle = (gun: string, n: number) => {
  const d = new Date(`${gun}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const gunMu = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;

/** Hazır dönemin aralığı (gün anahtarları, Türkiye günü `bugun`'den). Hafta pazartesi başlar. */
export function donemAraligi(secim: DonemSecimi, bugun: string, ozel?: { bas?: string; son?: string }): { bas: string; son: string } | { hata: string } {
  const g = new Date(`${bugun}T12:00:00Z`);
  const haftaGunu = (g.getUTCDay() + 6) % 7; // 0 = pazartesi
  const ay = bugun.slice(0, 7);
  if (secim === "bu-hafta") { const bas = gunEkle(bugun, -haftaGunu); return { bas, son: gunEkle(bas, 6) }; }
  if (secim === "gecen-hafta") { const bas = gunEkle(bugun, -haftaGunu - 7); return { bas, son: gunEkle(bas, 6) }; }
  if (secim === "bu-ay") { const bas = `${ay}-01`; return { bas, son: gunEkle(`${ayEkle(ay, 1)}-01`, -1) }; }
  if (secim === "gecen-ay") { const onceki = ayEkle(ay, -1); return { bas: `${onceki}-01`, son: gunEkle(`${ay}-01`, -1) }; }
  const bas = ozel?.bas, son = ozel?.son;
  if (!gunMu(bas) || !gunMu(son)) return { hata: "Dönemin başlangıç ve bitiş tarihini seçin." };
  if (bas > son) return { hata: "Dönemin başlangıcı bitişinden sonra olamaz." };
  if (gunFarki(bas, son) + 1 > EN_UZUN_DONEM_GUN) return { hata: `Dönem en çok ${EN_UZUN_DONEM_GUN} gün olabilir.` };
  return { bas, son };
}

function ayEkle(ay: string, n: number) {
  const [y, m] = ay.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}
const gunFarki = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

const AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
/** "5 Aralık 2026" — gün anahtarından, saat dilimi yok. */
export function gunYazisi(gun: string): string {
  const [y, m, d] = gun.split("-").map(Number);
  return `${d} ${AYLAR[m - 1]} ${y}`;
}
/** "1–31 Aralık 2026", "28 Kasım – 4 Aralık 2026", "30 Aralık 2026 – 5 Ocak 2027". */
export function donemYazisi(bas: string, son: string): string {
  if (bas === son) return gunYazisi(bas);
  const [y1, m1, d1] = bas.split("-").map(Number);
  const [y2, m2, d2] = son.split("-").map(Number);
  if (y1 === y2 && m1 === m2) return `${d1}–${d2} ${AYLAR[m2 - 1]} ${y2}`;
  if (y1 === y2) return `${d1} ${AYLAR[m1 - 1]} – ${d2} ${AYLAR[m2 - 1]} ${y2}`;
  return `${gunYazisi(bas)} – ${gunYazisi(son)}`;
}

/** Sunucunun okuduğu iş satırı (liste süzgecinden geçmiş, RLS'li). */
export type HamIs = {
  id: string; title: string; customer_name: string | null; status: string;
  due_date: string | null; created_at: string; delivered_at: string | null; updated_at: string | null;
};

/** Türkiye günü (tarih damgasından); saat dilimi hesabı çağıranda değil burada tek yerde. */
export function istanbulGunu(damga: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(damga));
}

export function donemdeMi(is: HamIs, bas: string, son: string): boolean {
  if (is.status === "cancelled" || is.status === "archived") return false;
  if (istanbulGunu(is.created_at) > son) return false;
  if (is.status !== "completed") return true;
  const bitis = is.delivered_at ?? is.updated_at ?? is.created_at;
  return istanbulGunu(bitis) >= bas;
}

export type DurumGrubu = "tamamlandi" | "gecikti" | "onay" | "devam";
export const DURUM_GRUPLARI: { kod: DurumGrubu; ad: string; cogul: string }[] = [
  { kod: "tamamlandi", ad: "Tamamlandı", cogul: "Tamamlanan" },
  { kod: "devam", ad: "Devam ediyor", cogul: "Devam eden" },
  { kod: "gecikti", ad: "Gecikti", cogul: "Geciken" },
  { kod: "onay", ad: "Onay bekliyor", cogul: "Onay bekleyen" },
];
const GRUP_ADI = Object.fromEntries(DURUM_GRUPLARI.map((g) => [g.kod, g.ad])) as Record<DurumGrubu, string>;
/** Tablodaki sıra: yöneticinin önce görmesi gereken üstte. */
const GRUP_SIRASI: Record<DurumGrubu, number> = { gecikti: 0, onay: 1, devam: 2, tamamlandi: 3 };

/** Gecikme ölçütü: dönem sonu; bugün dönemin içindeyse bugün. */
export const olcutGunu = (son: string, bugun: string) => (bugun < son ? bugun : son);

export function durumGrubu(is: Pick<HamIs, "status" | "due_date">, onayBekliyor: boolean, olcut: string): DurumGrubu {
  if (is.status === "completed") return "tamamlandi";
  if (is.due_date && is.due_date < olcut) return "gecikti";
  if (onayBekliyor) return "onay";
  return "devam";
}

export type RaporIsi = {
  id: string; musteri: string; is: string; sorumlu: string; asama: string;
  grup: DurumGrubu; durum: string; teslim: string | null;
  /** Yalnızca finans yetkisi olan için; kuruş. */
  tutar?: number | null; paraBirimi?: string;
};

export type RaporModeli = {
  kurum: { ad: string; unvan: string | null };
  donem: { bas: string; son: string; yazi: string };
  hazirlayan: string;
  /** Oluşturma anı (ISO) ve Türkiye saatiyle yazısı. Gönderimde aynı an kullanılır: ek, önizlenen PDF'in aynısı. */
  olusturma: string;
  olusturmaYazisi: string;
  kapsam: string[];
  ozet: Record<DurumGrubu, number> & { toplam: number };
  isler: RaporIsi[];
  not: string;
  tutarGoster: boolean;
  /** Para birimine göre toplam (kuruş); tutarGoster değilse boş. */
  toplamTutar: { paraBirimi: string; kurus: number }[];
};

export function ozetHesapla(isler: readonly Pick<RaporIsi, "grup">[]): RaporModeli["ozet"] {
  const ozet = { tamamlandi: 0, gecikti: 0, onay: 0, devam: 0, toplam: isler.length };
  for (const i of isler) ozet[i.grup] += 1;
  return ozet;
}

export function isleriSirala<T extends Pick<RaporIsi, "grup" | "teslim" | "is">>(isler: readonly T[]): T[] {
  return [...isler].sort((a, b) => GRUP_SIRASI[a.grup] - GRUP_SIRASI[b.grup]
    || (a.teslim ?? "9999").localeCompare(b.teslim ?? "9999")
    || a.is.localeCompare(b.is, "tr", { numeric: true }));
}

export const grupAdi = (g: DurumGrubu) => GRUP_ADI[g];

export function paraYazisi(kurus: number, paraBirimi = "TRY"): string {
  return new Intl.NumberFormat("tr-TR", { style: "currency", currency: paraBirimi || "TRY" }).format(kurus / 100);
}

export function toplamTutarlar(isler: readonly RaporIsi[]): RaporModeli["toplamTutar"] {
  const m = new Map<string, number>();
  for (const i of isler) if (typeof i.tutar === "number") m.set(i.paraBirimi || "TRY", (m.get(i.paraBirimi || "TRY") ?? 0) + i.tutar);
  return [...m.entries()].map(([paraBirimi, kurus]) => ({ paraBirimi, kurus }));
}

/** PDF dosya adı: Türkçe adı korur, başlık için ASCII yedeği çağıranda. */
export function raporDosyaAdi(m: Pick<RaporModeli, "donem" | "hazirlayan">): string {
  const temiz = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  return `İş raporu ${m.donem.bas} ${m.donem.son} - ${temiz(m.hazirlayan)}.pdf`;
}

/*
  PDF METNİ. A4 dikey; antet (logo + kurum adı) ve "Sayfa X / Y" pdfUret'te.
  İş tablosu çok sayfaya bölünürse sütun başlıkları her sayfada yeniden
  basılır (basTekrar). Uzun iş ve müşteri adları hücre içinde sarılır.
*/
export function raporAkisi(m: RaporModeli): AkisOgesi[] {
  const p = (metin: string, kalin = false): Parca => ({ metin, kalin });
  const akis: AkisOgesi[] = [
    { tur: "baslik", seviye: 1, derinlik: 0, parcalar: [p("İş Raporu")] },
    { tur: "paragraf", derinlik: 0, parcalar: [p("Dönem: ", true), p(m.donem.yazi)] },
    { tur: "paragraf", derinlik: 0, parcalar: [p("Hazırlayan: ", true), p(m.hazirlayan)] },
    { tur: "paragraf", derinlik: 0, parcalar: [p("Oluşturma tarihi: ", true), p(m.olusturmaYazisi)] },
  ];
  if (m.kapsam.length) akis.push({ tur: "paragraf", derinlik: 0, parcalar: [p("Kapsam: ", true), p(m.kapsam.join(" · "))] });

  akis.push({ tur: "baslik", seviye: 2, derinlik: 0, parcalar: [p("Özet")] });
  const ozetSutunlari = DURUM_GRUPLARI.map((g) => g.cogul);
  akis.push({
    tur: "tablo", oranlar: [1, 1, 1, 1, 1],
    satirlar: [
      { bas: true, hucreler: [...ozetSutunlari, "Toplam"].map((s) => [p(s)]) },
      { bas: false, hucreler: [...DURUM_GRUPLARI.map((g) => String(m.ozet[g.kod])), String(m.ozet.toplam)].map((s) => [p(s)]) },
    ],
  });
  if (m.tutarGoster && m.toplamTutar.length) {
    akis.push({ tur: "paragraf", derinlik: 0, parcalar: [p("Sözleşme tutarı toplamı: ", true), p(m.toplamTutar.map((t) => paraYazisi(t.kurus, t.paraBirimi)).join(" + "))] });
  }

  if (m.not.trim()) {
    akis.push({ tur: "baslik", seviye: 2, derinlik: 0, parcalar: [p("Değerlendirme ve sonraki adımlar")] });
    for (const satir of m.not.trim().split(/\n+/)) akis.push({ tur: "paragraf", derinlik: 0, parcalar: [p(satir)] });
  }

  akis.push({ tur: "baslik", seviye: 2, derinlik: 0, parcalar: [p(`İşler (${m.isler.length})`)] });
  const basliklar = ["Müşteri", "İş", "Sorumlu", "Aşama", "Durum", "Teslim", ...(m.tutarGoster ? ["Tutar"] : [])];
  akis.push({
    tur: "tablo", basTekrar: true, boy: 8.5,
    oranlar: m.tutarGoster ? [1.5, 2, 1.3, 1.3, 1.1, 1, 1.1] : [1.6, 2.2, 1.4, 1.4, 1.2, 1.1],
    satirlar: [
      { bas: true, hucreler: basliklar.map((b) => [p(b)]) },
      ...m.isler.map((i) => ({
        bas: false,
        hucreler: [i.musteri, i.is, i.sorumlu, i.asama, i.durum, i.teslim ? gunYazisi(i.teslim) : "—",
          ...(m.tutarGoster ? [typeof i.tutar === "number" ? paraYazisi(i.tutar, i.paraBirimi) : "—"] : [])].map((s) => [p(s)]),
      })),
    ],
  });
  akis.push({ tur: "paragraf", derinlik: 0, parcalar: [{ metin: "Her iş tek grupta sayılır: tamamlanan, geciken, onay bekleyen, devam eden. Gecikme dönem sonuna (bugün dönem içindeyse bugüne) göre.", italik: true }] });
  return akis;
}

/** E-postanın hazır metni (personel gönderimden önce değiştirebilir). */
export function varsayilanMesaj(m: Pick<RaporModeli, "donem" | "ozet" | "hazirlayan">, aliciAdi: string | null): string {
  const o = m.ozet;
  return [
    aliciAdi ? `Merhaba ${aliciAdi},` : "Merhaba,",
    "",
    `${m.donem.yazi} dönemine ait iş raporu ekte (PDF).`,
    `Özet: ${o.tamamlandi} tamamlanan, ${o.devam} devam eden, ${o.gecikti} geciken, ${o.onay} onay bekleyen; toplam ${o.toplam} iş.`,
    "",
    m.hazirlayan,
  ].join("\n");
}

export const varsayilanKonu = (m: Pick<RaporModeli, "donem" | "hazirlayan">) => `İş raporu · ${m.donem.yazi} · ${m.hazirlayan}`;

const htmlKacis = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** Düz metin mesajın HTML ikizi: her metin kaçırılır (AGENTS.md: giden postanın HTML'i varsa düz metni de olmalı). */
export function mesajHtml(metin: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#14161a">${metin.split("\n").map((s) => (s ? htmlKacis(s) : "&nbsp;")).join("<br>")}</div>`;
}
