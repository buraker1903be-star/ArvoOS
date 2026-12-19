import { katla } from "@/lib/arayuz/aramali-secici";
import { ekstreKur, type Ekstre } from "./ekstre";

/*
  TEDARİKÇİ CARİSİ (18.12.2026). Saf modül; birim testi
  tests/unit/tedarikci-cari.test.ts.

  Tedarikçi ayrı bir tablo değil: kurumun cari kaydı (account_parties,
  party_type 'supplier' ya da 'both'). Borç ve ödeme de yeni bir defter
  değil, Giderler ve Ödemeler'in okuduğu kayıtlar
  (lib/finans/maliyet-verisi.ts):

    - BORÇ = tedarikçiye bağlı (tedarikci_id) maliyet satırı: işe bağlı
      maliyet kalemi ya da genel gider. Tutar, tarih ve para birimi
      Giderler'deki satırın aynısı.
    - ÖDEME = o maliyete yazılmış tedarikçi ödemesi (tedarikci_odemeleri),
      kısmi olabilir; borcu yalnızca ödenen tutar kadar azaltır. Eski
      ekrandan "ödendi" işaretlenmiş ama ödeme satırı olmayan maliyette
      Giderler satırı tam ödenmiş sayıyor (maliyet-verisi.ts); ekstre de
      farkı ayrı bir "ödendi işareti" hareketiyle yazar, yoksa ekstre
      Giderler'le uyuşmazdı.
    - ALIŞ FATURASI bir maliyete bağlıysa AYNI borcun belgesidir: ayrı
      hareket yazılmaz, maliyetin borç satırında belge olarak görünür.
      Tutar maliyetten gelir (ödemeler maliyete yazılıyor ve veritabanı
      ödemeyi maliyet tutarıyla sınırlıyor). Böylece aynı borç iki kez
      sayılmaz.
    - Hiçbir maliyete bağlı OLMAYAN alış faturası TEK BAŞINA borçtur
      (19.12.2026, kurum sahibinin kararı): ekstreye kendi borç satırıyla
      girer, açık borca ve vadesi geçmişse gecikmiş borca eklenir.
      Eskiden (18.12.2026) bakiyeye hiç girmiyordu — müşteri tarafındaki
      "fatura bakiyeyi değiştirmez" kuralı örnek alınmıştı; oysa müşteri
      borcu sözleşmeden doğuyor, tedarikçi borcunun belgesi ise çoğu
      zaman faturanın kendisi. Ödeme yalnızca bir maliyete yazılabildiği
      için yeni bağımsız alış faturası kaydedilirken aynı tutarda genel
      gider de açılıp faturaya bağlanıyor (faturaKaydet); buradaki dal,
      gideri olmayan eski faturalar ile gideri sonradan silinmiş faturalar
      içindir. Başka bir maliyete (bu tedarikçinin olmayan) bağlı fatura
      borç yazmaz: borcu o maliyette.

  BORCUN TARİHİ (19.12.2026, kurum sahibinin kararı): maliyete bağlı
  alış faturası varsa borç satırı FATURA TARİHİNDE (birden çok faturada
  en eskisi), faturasız giderde KAYIT TARİHİNDE (iş maliyetinde maliyet
  tarihi, genel giderde kaydın açıldığı gün), tek başına faturada fatura
  tarihinde. Vade yalnızca gecikmiş borcu belirler (tedarikciOzeti).
  Eskiden genel giderin borcu VADESİNE tarihleniyordu: ileri vadeli
  ₺1.200'lük faturaya bugün ₺500 ödenince "bugüne kadar" ekstresi borcu
  göstermiyor, ödemeyi gösteriyor ve "Fazla ödeme ₺500" diyordu; liste
  aynı anda ₺700 açık borç söylüyordu.

  Para birimleri karışmaz: her birimin kendi ekstresi ve bakiyesi var
  (kur çevrimi yok). Tutarlar kuruş.
*/

export type MaliyetDurumu = "odendi" | "kismi" | "planlanan" | "vadesi_gecen";

export type TedarikciMaliyeti = {
  /** "kalem:<id>" | "gider:<id>" — Giderler'deki satırın anahtarı. */
  kaynak: string;
  aciklama: string;
  /** Kaydın günü (işte maliyet tarihi, genel giderde açıldığı gün). Bağlı fatura varsa borç satırı fatura tarihini alır. */
  tarih: string;
  toplam: number;
  odenen: number;
  kalan: number;
  durum: MaliyetDurumu;
  paraBirimi: string;
  odemeler: { id: string; tutar: number; odeme_tarihi: string; odeme_yontemi: string }[];
};

export type AlisFaturasi = {
  id: string;
  fatura_no: string;
  maliyet_kalemi_id: string | null;
  gider_id: string | null;
  belge_tarihi: string;
  vade_tarihi: string | null;
  toplam: number;
  para_birimi: string;
};

export type TedarikciHareketTuru = "borc" | "fatura" | "odeme" | "isaret";
export type TedarikciHareketi = {
  id: string;
  tarih: string;
  aciklama: string;
  borc: number;
  alacak: number;
  tur: TedarikciHareketTuru;
  /** Hareketin kaynağı olan maliyet (Giderler satırı); tek başına faturada boş. */
  maliyet: string;
  odemeId?: string;
  odemeYontemi?: string;
  /** Borç satırının belgesi: bu maliyete bağlı alış faturaları (ayrı tutar olarak sayılmaz). */
  faturalar: { id: string; no: string; toplam: number; paraBirimi: string }[];
};

/** Faturanın bağlı olduğu maliyetin anahtarı (Giderler satırının `kaynak`ı). */
export const faturaMaliyeti = (f: Pick<AlisFaturasi, "maliyet_kalemi_id" | "gider_id">) =>
  f.maliyet_kalemi_id ? `kalem:${f.maliyet_kalemi_id}` : f.gider_id ? `gider:${f.gider_id}` : null;

const SIRA: Record<TedarikciHareketTuru, number> = { borc: 0, fatura: 0, isaret: 1, odeme: 2 };

/** Hiçbir maliyete bağlı olmayan alış faturası: kendisi borçtur. */
export const tekBasinaFaturaMi = (f: Pick<AlisFaturasi, "maliyet_kalemi_id" | "gider_id">) => faturaMaliyeti(f) === null;

/**
 * Bir tedarikçinin hareketleri, para birimi başına. Borç maliyetten ve tek
 * başına alış faturasından, alacak ödemeden; maliyete bağlı alış faturası
 * borç satırına belge olarak eklenir. `faturalar` bu tedarikçinin faturaları
 * olmalı: maliyete bağlı olanlar yalnızca listedeki maliyetlere eklenir.
 */
export function tedarikciHareketleri(maliyetler: TedarikciMaliyeti[], faturalar: AlisFaturasi[]): Map<string, TedarikciHareketi[]> {
  const belgeler = new Map<string, AlisFaturasi[]>();
  for (const f of faturalar) {
    const m = faturaMaliyeti(f);
    if (!m) continue;
    const l = belgeler.get(m) ?? [];
    l.push(f);
    belgeler.set(m, l);
  }
  const sonuc = new Map<string, TedarikciHareketi[]>();
  const ekle = (birim: string, h: TedarikciHareketi) => {
    const l = sonuc.get(birim) ?? [];
    l.push(h);
    sonuc.set(birim, l);
  };
  for (const m of maliyetler) {
    const birim = m.paraBirimi || "TRY";
    const belge = belgeler.get(m.kaynak) ?? [];
    const borcGunu = belge.length ? belge.map((f) => f.belge_tarihi).sort()[0] : m.tarih;
    ekle(birim, {
      id: `borc:${m.kaynak}`, tarih: borcGunu, aciklama: m.aciklama, borc: m.toplam, alacak: 0, tur: "borc", maliyet: m.kaynak,
      faturalar: (belgeler.get(m.kaynak) ?? []).map((f) => ({ id: f.id, no: f.fatura_no, toplam: Number(f.toplam), paraBirimi: f.para_birimi || "TRY" })),
    });
    let kayitli = 0;
    for (const o of m.odemeler) {
      const tutar = Number(o.tutar);
      kayitli += tutar;
      ekle(birim, {
        id: `odeme:${o.id}`, tarih: o.odeme_tarihi, aciklama: `Ödeme · ${m.aciklama}`, borc: 0, alacak: tutar, tur: "odeme",
        maliyet: m.kaynak, odemeId: o.id, odemeYontemi: o.odeme_yontemi, faturalar: [],
      });
    }
    /* Giderler satırının "ödenen"i ödeme satırlarından fazlaysa (eski "ödendi" işareti), fark da ödemedir. */
    const isaret = m.odenen - kayitli;
    if (isaret > 0) {
      ekle(birim, { id: `isaret:${m.kaynak}`, tarih: borcGunu, aciklama: `Ödendi işaretli (ödeme kaydı yok) · ${m.aciklama}`, borc: 0, alacak: isaret, tur: "isaret", maliyet: m.kaynak, faturalar: [] });
    }
  }
  for (const f of faturalar) {
    if (!tekBasinaFaturaMi(f)) continue;
    const birim = f.para_birimi || "TRY";
    ekle(birim, {
      id: `fatura:${f.id}`, tarih: f.belge_tarihi, aciklama: `Alış faturası ${f.fatura_no}`, borc: Number(f.toplam), alacak: 0, tur: "fatura", maliyet: "",
      faturalar: [{ id: f.id, no: f.fatura_no, toplam: Number(f.toplam), paraBirimi: birim }],
    });
  }
  for (const l of sonuc.values()) l.sort((a, b) => a.tarih.localeCompare(b.tarih) || SIRA[a.tur] - SIRA[b.tur] || a.id.localeCompare(b.id));
  return sonuc;
}

export type TedarikciEkstresi = Ekstre<TedarikciHareketi> & { birim: string };

/** Seçilen dönemin ekstresi, para birimi başına (TRY önce, sonra alfabetik). */
export function tedarikciEkstreleri(hareketler: Map<string, TedarikciHareketi[]>, bas: string, bit: string): TedarikciEkstresi[] {
  return [...hareketler.entries()]
    .sort(([a], [b]) => (a === "TRY" ? -1 : b === "TRY" ? 1 : a.localeCompare(b)))
    .map(([birim, l]) => ({ ...ekstreKur(l, bas, bit), birim }));
}

export type BirimTutari = { birim: string; tutar: number };
export type TedarikciOzeti = { acik: BirimTutari[]; gecikmis: BirimTutari[]; sonOdeme: string | null; maliyetSayisi: number };

const birimSirala = (t: Map<string, number>): BirimTutari[] =>
  [...t.entries()].filter(([, v]) => v).sort(([a], [b]) => (a === "TRY" ? -1 : b === "TRY" ? 1 : a.localeCompare(b))).map(([birim, tutar]) => ({ birim, tutar }));
const topla = (t: Map<string, number>, birim: string, v: number) => { if (v) t.set(birim || "TRY", (t.get(birim || "TRY") ?? 0) + v); };

/**
 * Liste satırının sayıları, para birimi başına.
 *  - Açık borç = maliyetlerin kalanı + tek başına alış faturalarının tutarı
 *    (ödeme maliyete yazıldığı için tek başına fatura ödenmemiş sayılır).
 *  - Gecikmiş = vadesi geçmiş kalemlerin ödenmemiş kısmı: Giderler'de
 *    "Vadesi geçti" görünen maliyetlerin kalanı (aynı durum kararı) ve
 *    vade tarihi `bugun`den önce olan tek başına faturalar.
 *  - Son ödeme = tedarikçiye yazılmış gerçekleşen son ödemenin günü
 *    (vade değil; "ödendi" işareti ödeme sayılmaz, tarihi yok).
 */
export function tedarikciOzeti(maliyetler: TedarikciMaliyeti[], faturalar: AlisFaturasi[] = [], bugun = ""): TedarikciOzeti {
  let sonOdeme: string | null = null;
  const acik = new Map<string, number>();
  const gecikmis = new Map<string, number>();
  for (const m of maliyetler) {
    for (const o of m.odemeler) if (!sonOdeme || o.odeme_tarihi > sonOdeme) sonOdeme = o.odeme_tarihi;
    const kalan = Math.max(0, m.kalan);
    topla(acik, m.paraBirimi, kalan);
    if (m.durum === "vadesi_gecen") topla(gecikmis, m.paraBirimi, kalan);
  }
  const tekBasina = faturalar.filter(tekBasinaFaturaMi);
  for (const f of tekBasina) {
    topla(acik, f.para_birimi, Number(f.toplam));
    if (bugun && f.vade_tarihi && f.vade_tarihi < bugun) topla(gecikmis, f.para_birimi, Number(f.toplam));
  }
  return { acik: birimSirala(acik), gecikmis: birimSirala(gecikmis), sonOdeme, maliyetSayisi: maliyetler.length + tekBasina.length };
}

/*
  ESKİ KAYITLARDAKİ METİN ADLAR (18.12.2026). Tedarikçi kaydı açılmadan
  önce girilen maliyetler ve genel giderler tedarikçinin adını yalnızca
  metin olarak taşıyor (contract_cost_items.supplier,
  finance_transactions.counterparty). Bunlar OTOMATİK BAĞLANMAZ: bir
  kişinin adı ile aynı adlı bir firma, ya da "Turkcell" ile
  "Turkcell İletişim Hizmetleri A.Ş." aynı kayıt olmayabilir.

    - güvenilir: katlanmış ad (Türkçe küçük harf, aksansız, noktalamasız)
      tek bir tedarikçinin katlanmış adına BİREBİR eşit.
    - belirsiz: birden çok tedarikçiye eşit, ya da biri ötekini içeriyor
      (en az 4 karakter) — elle karar gerekir.
    - eşleşmiyor: hiçbiri.

  Sonuç yalnızca rapordur; bağlamayı ayrı onayla bir veri işlemi yapar.
*/
export const adAnahtari = (ad: string) => katla(ad);

export type MetinKaydi = { kaynak: string; ad: string };
export type MetinEslesmesi = {
  ad: string;
  anahtar: string;
  kayitlar: string[];
  sonuc: "guvenilir" | "belirsiz" | "eslesmiyor";
  adaylar: { id: string; name: string }[];
};

export function metinEslesmeleri(kayitlar: MetinKaydi[], tedarikciler: { id: string; name: string }[]): MetinEslesmesi[] {
  const gruplar = new Map<string, { ad: string; kayitlar: string[] }>();
  for (const k of kayitlar) {
    const anahtar = adAnahtari(k.ad ?? "");
    if (!anahtar) continue;
    const g = gruplar.get(anahtar) ?? { ad: k.ad.trim(), kayitlar: [] };
    g.kayitlar.push(k.kaynak);
    gruplar.set(anahtar, g);
  }
  const anahtarli = tedarikciler.map((t) => ({ ...t, anahtar: adAnahtari(t.name) }));
  const sonuc: MetinEslesmesi[] = [];
  for (const [anahtar, g] of gruplar) {
    const esit = anahtarli.filter((t) => t.anahtar === anahtar);
    const icerir = esit.length ? [] : anahtarli.filter((t) => Math.min(t.anahtar.length, anahtar.length) >= 4 && (t.anahtar.includes(anahtar) || anahtar.includes(t.anahtar)));
    const adaylar = (esit.length ? esit : icerir).map(({ id, name }) => ({ id, name }));
    sonuc.push({ ad: g.ad, anahtar, kayitlar: g.kayitlar, adaylar, sonuc: esit.length === 1 ? "guvenilir" : adaylar.length ? "belirsiz" : "eslesmiyor" });
  }
  return sonuc.sort((a, b) => a.ad.localeCompare(b.ad, "tr"));
}
