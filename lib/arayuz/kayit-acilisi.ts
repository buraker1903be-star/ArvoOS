/*
  PANEL İÇİ KAYIT AÇILIŞI (09.12.2026, kurum sahibinin talimatı).

  Panelde mevcut bir kaydın detayını, önizlemesini ya da ilişkili kaydını
  açan her eylem — bağlantı, satır tıklaması, dişli/sağ tık menüsü,
  çekmece içi kısayol, Ctrl+K — kullanıcının BULUNDUĞU sayfada, sağ
  çekmecede açılır. Eskiden "Sözleşmeyi aç" Tahsilatlar'dan sözleşme
  sayfasına, "Cari ekstre" Finans → Müşteriler'e gidiyordu; geri dönen
  kullanıcı süzgeci, kaydırmayı ve yarım kalan formu kaybediyordu.

  Nasıl: hedef kaydın KENDİ adresi (ör. /panel/crm/contracts/<id>)
  bulunulan adrese `?kayit_ac=<hedef>` olarak eklenir. Panel düzeninin
  `@kayit` yuvası bu değişkeni okuyup mevcut detay bileşenini çizer
  (app/panel/@kayit). Sayfanın kendisi yeniden kurulmaz: Next sayfanın
  React anahtarını sorgu değişkenleri olmadan kuruyor, yani liste, seçili
  satır, kaydırma ve form değerleri yerinde kalır.

  Neden "intercepting route" değil: dinamik bir rotayı araya almak
  (ör. operations/[id]) aynı düzeydeki durgun rotaları da yakalıyor —
  Next araya alma kuralını dosyalardan ÖNCE uyguluyor ve
  /panel/operations/isler'e panel içinden gidiş iş detayı sanılırdı.

  Adın neden `kayit_ac`: `kayit` CRM müşteri sayfasında kayıt türü
  süzgeci (musteri-detayi.tsx, ?kayit=request).

  Bu dosya SAF: adres → karar. Testi tests/unit/kayit-acilisi.test.ts.
*/

export const KAYIT_DEGISKENI = "kayit_ac";
/** Yuvanın detay sayfasına verdiği işaret (adreste yok): sayfa çekmece görünümünü çizer (sözleşme detayı, 09.12.2026). */
export const CEKMECE_ISARETI = "_kayit_cekmece";

export type KayitTuru = "talep" | "teklif" | "sozlesme" | "is" | "crm-musteri" | "musteri" | "alacak" | "fatura" | "maliyet";
export type KayitHedefi = { tur: KayitTuru; id: string; yol: string; sorgu: Record<string, string> };

const KIMLIK = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const YOL_KAYITLARI: [RegExp, KayitTuru][] = [
  [new RegExp(`^/panel/crm/requests/(${KIMLIK})$`, "i"), "talep"],
  [new RegExp(`^/panel/crm/proposals/(${KIMLIK})$`, "i"), "teklif"],
  [new RegExp(`^/panel/crm/contracts/(${KIMLIK})$`, "i"), "sozlesme"],
  [new RegExp(`^/panel/operations/(${KIMLIK})$`, "i"), "is"],
  [new RegExp(`^/panel/crm/musteri/(${KIMLIK})$`, "i"), "crm-musteri"],
];
/* Sorgu değişkeniyle açılan çekmeceler: liste sayfasının kendi çekmecesi. */
const MALIYET_DEGERI = new RegExp(`^(?:(?:kalem|gider):)?${KIMLIK}$`, "i");
const SORGU_KAYITLARI: { yol: string; degisken: string; tur: KayitTuru; deger?: RegExp }[] = [
  { yol: "/panel/finance", degisken: "musteri", tur: "musteri" },
  { yol: "/panel/finance/tahsilatlar", degisken: "alacak", tur: "alacak" },
  { yol: "/panel/finance/faturalar", degisken: "fatura", tur: "fatura" },
  /* Maliyet (09.12.2026): değer "kalem:<id>" ya da "gider:<id>" (çıplak kimlik eski bağlantılarda kalem demek). İki liste aynı detayı açar. */
  { yol: "/panel/finance/maliyetler", degisken: "maliyet", tur: "maliyet", deger: MALIYET_DEGERI },
  { yol: "/panel/finance/odemeler", degisken: "maliyet", tur: "maliyet", deger: MALIYET_DEGERI },
];
const kimlikMi = (s: string | null | undefined): s is string => !!s && new RegExp(`^${KIMLIK}$`, "i").test(s);

/** Hedef adres (yol + sorgu) bir kayıt açılışı mı? Değilse null. */
export function kayitCoz(hedef: string): KayitHedefi | null {
  let u: URL;
  try { u = new URL(hedef, "http://panel.yerel"); } catch { return null; }
  if (u.origin !== "http://panel.yerel" && !/^\//.test(hedef)) return null;
  const sorgu = Object.fromEntries([...u.searchParams.entries()].filter(([k]) => k !== KAYIT_DEGISKENI));
  for (const [kalip, tur] of YOL_KAYITLARI) {
    const m = u.pathname.match(kalip);
    if (m) return { tur, id: m[1].toLowerCase(), yol: u.pathname, sorgu };
  }
  for (const s of SORGU_KAYITLARI) {
    const id = u.searchParams.get(s.degisken);
    if (u.pathname === s.yol && id && (s.deger ? s.deger.test(id) : kimlikMi(id))) return { tur: s.tur, id: id.toLowerCase(), yol: u.pathname, sorgu };
  }
  return null;
}

/** Hedefin `kayit_ac` değeri: yol + (kayit_ac hariç) sorgu. */
export function hedefMetni(k: KayitHedefi): string {
  const q = new URLSearchParams(k.sorgu).toString();
  return q ? `${k.yol}?${q}` : k.yol;
}

/*
  Bu bağlantı bulunulan sayfada çekmece olarak mı açılmalı?
   - Hedef bir kayıt değilse (liste, ana menü, "Tümünü gör"): hayır, sayfaya gidilir.
   - Hedef bulunulan sayfanın KENDİSİ ise: hayır. Sözleşme sayfasındaki
     "?islem=duzenle" bağlantısı, Müşteriler'deki "?musteri=" satırı o
     sayfanın kendi çekmecesini açmaya devam eder.
   - Panelin dışı (belge önizlemesi, PDF, kamusal sayfa): hayır.
*/
export function cekmecedeAcilir(hedef: string, bulunulan: { pathname: string }): KayitHedefi | null {
  const k = kayitCoz(hedef);
  if (!k) return null;
  if (k.yol === bulunulan.pathname) return null;
  return k;
}

/** Bulunulan adrese `kayit_ac` ekler (varsa değiştirir); öteki değişkenler aynen kalır. */
export function kayitliAdres(bulunulan: { pathname: string; search: string }, k: KayitHedefi): string {
  const q = new URLSearchParams(bulunulan.search);
  q.set(KAYIT_DEGISKENI, hedefMetni(k));
  return `${bulunulan.pathname}?${q.toString()}`;
}

/** Bulunulan adresten `kayit_ac`'ı düşürür. */
export function kayitsizAdres(bulunulan: { pathname: string; search: string }): string {
  const q = new URLSearchParams(bulunulan.search);
  q.delete(KAYIT_DEGISKENI);
  const s = q.toString();
  return s ? `${bulunulan.pathname}?${s}` : bulunulan.pathname;
}

/** Açık çekmecedeki kayıtla aynı kayıt mı (sekme/görünüm değişimi geçmişe yeni adım yazmaz). */
export const ayniKayit = (a: KayitHedefi | null, b: KayitHedefi | null) => !!a && !!b && a.tur === b.tur && a.id === b.id;
