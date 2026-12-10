import { AYLAR, aralikYuklemi, gunAnahtari, type Donem } from "@/lib/rapor-donemi";
import { monthStartKey } from "@/lib/istanbul-date";
import type { Hucre } from "@/lib/xlsx";
import { AY_ADLARI, aylikKarsilastirma, degisim, yillikKarsilastirma, type DonemKaydi } from "@/lib/finans/donem-karsilastirma";

/*
  FİNANSAL PERFORMANS — KARAR (RPR-04).

  BU RAPOR GELİR/GİDER DEFTERİNE BAKIYOR, KASAYA DEĞİL.
  Üç kavram ayrı (docs/RAPORLAMA-ASAMA-1.md §3.2):
   - **satış**   `crm_contracts.amount` (imzalandığı an)      → RPR-01
   - **tahsilat** `account_entries` (kasaya giren)             → RPR-03
   - **gelir**   `finance_transactions` (muhasebesel)          → BU RAPOR
  Birini diğerinin yerine koymak ya da toplamak yanlış; ekranda da
  böyle yazıyor.

  `billing_invoices` ve `billing_subscriptions` BURAYA GİRMEZ: onlar
  Arvo'nun kendi tahsilatı, kiracının geliri değil. `billing_subscriptions`
  her kurum ödemesinin aktivasyon ikizi ve onaylı ödeme isteğiyle
  toplanınca her ödeme İKİ KEZ sayılıyor (AGENTS.md "Rakam denetimi").

  İKİ AYRI ÇIKIŞ KALEMİ, TOPLANMADAN ÖNCE AYRI DURUYOR:
   - `finance_transactions` (expense): genel gider,
   - `contract_cost_items`: belirli bir işin maliyeti.
  İkisi aynı tabloya yazılmıyor ve aynı soruyu yanıtlamıyor; "gider"
  diye tek rakam göstermek, hangi işin kârsız olduğunu görünmez
  yapardı.

  "İPTAL" İKİ TABLODA İKİ AYRI YAZIMLA (24.10.2026'da canlı şemadan
  doğrulandı):
   - `finance_transactions.status`  → 'planned' | 'paid' | **'canceled'** (tek L)
   - `payment_installments.status`  → 'pending' | 'paid' | **'cancelled'** (çift L)
  Yanlış yazımla süzmek hata vermez, sessizce SIFIR satır döndürür.
  Burada yalnızca `finance_transactions` var, o yüzden tek L; kısıt
  listesine bakmadan buraya ikinci bir durum yazılmamalı.
*/

export type FinansHareketi = {
  transaction_type: string;
  status: string;
  amount: number;
  category: string | null;
  title: string;
  counterparty: string | null;
  due_date: string | null;
  paid_at: string | null;
  created_at: string;
};

/*
  KASA HAREKETİ — YALNIZCA REFERANS İÇİN.

  Bu rapor gelir/gider defterine bakıyor ve tahsilat ONUN YERİNE
  geçmiyor. Ama kurum gelirini defterde tutmuyorsa (sözleşme +
  tahsilat olarak işliyorsa) rapor "gelir ₺0, net sonuç −₺498.789"
  diyor ve bu sayı bir ZARAR DEĞİL — sadece gelir defterinin boş
  olduğunun işareti. Canlıda tam bu görüldü (24.10.2026).

  Çözüm tahsilatı gelire KATMAK değil — üç kavram ayrı
  (docs/RAPORLAMA-ASAMA-1.md §3.2). Çözüm, defterin boş olduğunu
  SÖYLEMEK ve paranın nerede göründüğünü işaret etmek. O yüzden
  dönem tahsilatı ayrı bir alanda duruyor, hiçbir toplama girmiyor.
*/
export type KasaHareketi = {
  entry_type: string;
  source_type: string | null;
  amount: number;
  transaction_date: string;
};

export type MaliyetKalemi = {
  amount: number;
  status: string;
  cost_date: string;
  category: string | null;
};

/* Finans yenilemesi (08.12.2026): satış faturası ve tedarikçi ödemesi. */
export type SatisFaturasi = { belge_tarihi: string; toplam: number; para_birimi: string };
export type TedarikciOdemesi = { odeme_tarihi: string; tutar: number };

/*
  AYLIK / YILLIK KARŞILAŞTIRMA (08.12.2026, Finans talimatı). Altı ölçüt
  ayrı ayrı karşılaştırılır; hiçbiri ötekine eklenmez:
   - ciro: MEVCUT tanım (ödenmiş gelir kaydı, ödeme günü)
   - satış faturası: dönemde kesilen satış faturası (KDV dahil, belge günü)
   - tahsilat: fiilî tahsilat (cari alacak kaydı − iade)
   - iş maliyeti: dönemde gerçekleşen maliyet (ödenip ödenmediğine bakmadan)
   - gerçekleşen ödeme: tedarikçiye yapılan ödeme (ödeme günü)
   - genel gider: ödenmiş genel gider ("Hizmet maliyeti" özeti hariç)
  Yıllık: seçilen dönemin bitiş yılı, Ocak–Aralık; devam eden yılda
  önceki yıl eşdeğer güne kadar. Aylık: bitiş ayı; önceki ay ve geçen
  yılın aynı ayı (devam eden ayda aynı gün sayısına kadar).
*/
export type KarsilastirmaOlcutu = "ciro" | "satisFaturasi" | "tahsilat" | "isMaliyeti" | "odeme" | "genelGider";
/* Adlar kartlar ve "Ayrı ölçütler" tablosuyla aynı (10.12.2026). Eskiden bu tablodaki "İş maliyeti"
   gerçekleşen (ödenmemiş dahil) maliyetti, karttaki "İş maliyeti" ödenmiş; aynı ad iki ayrı rakamı gösteriyordu. */
export const KARSILASTIRMA_OLCUTLERI: { anahtar: KarsilastirmaOlcutu; ad: string }[] = [
  { anahtar: "ciro", ad: "Dönem geliri (ödenmiş gelir)" },
  { anahtar: "satisFaturasi", ad: "Satış faturası" },
  { anahtar: "tahsilat", ad: "Fiilî tahsilat (net)" },
  { anahtar: "isMaliyeti", ad: "Gerçekleşen iş maliyeti" },
  { anahtar: "odeme", ad: "Tedarikçiye ödeme" },
  { anahtar: "genelGider", ad: "Genel gider (ödenmiş)" },
];
export type Gorunum = "aylik" | "yillik";
export type Karsilastirma =
  | { gorunum: "yillik"; yil: number; devamEden: boolean; oncekiBitis: string;
      satirlar: { anahtar: KarsilastirmaOlcutu; ad: string; aylar: { ay: number; bu: number; onceki: number }[]; toplam: number; oncekiToplam: number; degisim: number | null }[] }
  | { gorunum: "aylik"; yil: number; ay: number; etiket: string; devamEden: boolean; bas: string; bit: string; oncekiAyAraligi: [string, string]; gecenYilAraligi: [string, string];
      satirlar: { anahtar: KarsilastirmaOlcutu; ad: string; bu: number; oncekiAy: number; gecenYil: number; oncekiAyDegisim: number | null; gecenYilDegisim: number | null }[] };

export type Kirilim = { ad: string; adet: number; tutar: number; pay: number | null };
export type AyFinansi = { ay: string; etiket: string; gelir: number; gider: number; maliyet: number };
export type Bekleyen = { tutar: number; adet: number };

export type FinansModeli = {
  gelir: number;
  gelirAdet: number;
  gider: number;
  giderAdet: number;
  isMaliyeti: number;
  /** Genel gider + iş maliyeti. */
  toplamCikis: number;
  netSonuc: number;
  /** Net / gelir; gelir yoksa null. */
  marj: number | null;
  bekleyenGelir: Bekleyen;
  bekleyenGider: Bekleyen;
  gecikenGelir: Bekleyen;
  gecikenGider: Bekleyen;
  /*
    ÖDENMEMİŞ PLANLI GİDERİN TAMAMI (10.12.2026, RPR-04 kartı): vadesi girilmiş,
    iptal olmayan, "Hizmet maliyeti" özeti olmayan bütün planlı gider kayıtları,
    dönemsiz. "Vadesi geçmiş payı"nın PAYDASI bu. Eskiden kart oranı
    geciken ÷ (dönemde vadesi gelen + geciken) ile çiziyordu ("%47 planlının
    payı"): ayın 5'inde vadesi geçmiş kira iki terimde birden sayılıyor,
    payda şişiyor ve oran hiçbir kümenin payı olmuyordu.
  */
  acikPlanliGider: Bekleyen;
  /** Planlı ama vadesi girilmemiş: hiçbir döneme düşmüyor. */
  vadesizPlan: Bekleyen;
  /** Dönemde kasaya giren net para — REFERANS; gelire eklenmiyor. */
  tahsilatReferansi: number;
  /** Gelir defteri bu dönemde boş mu (ödenmiş kayıt sayısı sıfır). */
  gelirDefteriBos: boolean;
  /*
    OKUNAN BÜTÜN PLANLI GELİR KAYITLARI (dönemsiz).

    Kurum gelirini deftere YAZIYOR ama "ödendi" işaretlemiyor
    olabilir: canlıda akademikmerkez kurumunda 27 planlı gelir kaydı
    (₺878.250) varken ödenmiş kayıt sıfırdı. "Defteri kullanmıyorlar"
    ile "işaretlemeyi unutuyorlar" ayrı sorunlar ve ayrı çözümleri
    var; rapor hangisi olduğunu söyleyebilmeli.
  */
  planliGelir: Bekleyen;
  gelirKategorileri: Kirilim[];
  giderKategorileri: Kirilim[];
  maliyetKategorileri: Kirilim[];
  aylik: AyFinansi[];
  /* Finans yenilemesi (08.12.2026) — toplamlara EKLENMEYEN ayrı ölçütler. */
  satisFaturasi: number;
  satisFaturasiAdet: number;
  /** Dönemde gerçekleşen iş maliyeti (ödenip ödenmediğinden bağımsız). */
  isMaliyetiGerceklesen: number;
  /** Dönemde tedarikçiye yapılan ödeme. */
  tedarikciOdemesi: number;
  karsilastirma: Karsilastirma;
};

/** Genel gideri ikinci kez saydıran sözleşme maliyet ÖZETİ satırı (syncContractCostSummary). */
export const HIZMET_MALIYETI_OZETI = "Hizmet maliyeti";

const KATEGORISIZ = "Kategorisiz";

const payi = (deger: number, taban: number) => (taban ? (deger / taban) * 100 : null);

const siralaKirilim = (kayitlar: Map<string, { adet: number; tutar: number }>, taban: number): Kirilim[] =>
  [...kayitlar.entries()]
    .map(([ad, v]) => ({ ad, ...v, pay: payi(v.tutar, taban) }))
    .sort((a, b) => b.tutar - a.tutar || a.ad.localeCompare(b.ad, "tr"));

const ekle = (harita: Map<string, { adet: number; tutar: number }>, ad: string, tutar: number) => {
  const mevcut = harita.get(ad) ?? { adet: 0, tutar: 0 };
  harita.set(ad, { adet: mevcut.adet + 1, tutar: mevcut.tutar + tutar });
};

export function finansModeli({
  donem,
  bugun,
  hareketler,
  maliyetler,
  kasaHareketleri = [],
  aySayisi = 6,
  faturalar = [],
  tedarikciOdemeleri = [],
  gorunum,
  paraBirimi = "TRY",
}: {
  donem: Donem;
  bugun: string;
  hareketler: readonly FinansHareketi[];
  maliyetler: readonly MaliyetKalemi[];
  /** Cari hareketleri — yalnızca referans rakamı için. */
  kasaHareketleri?: readonly KasaHareketi[];
  aySayisi?: number;
  faturalar?: readonly SatisFaturasi[];
  tedarikciOdemeleri?: readonly TedarikciOdemesi[];
  /** Modelin para birimi (09.12.2026): diğer girdiler bu birime süzülmüş gelir;
      faturalar burada da süzülür. Döviz bölümü aynı modeli USD vb. ile kurar. */
  paraBirimi?: string;
  /** Verilmezse dönem "bu yıl" ise yıllık, değilse aylık. */
  gorunum?: Gorunum;
}): FinansModeli {
  const aralikta = aralikYuklemi(donem);

  const [sonYil, sonAy] = donem.endKey.split("-").map(Number);
  const secilenGorunum: Gorunum = gorunum ?? (donem.key === "bu_yil" ? "yillik" : "aylik");
  /*
    SERİ GÖRÜNÜMLE (10.12.2026, RPR-04 ana grafiği): Yıllık görünümde bitiş
    yılının Ocak–Aralık on iki ayı, Aylık görünümde bitiş ayından geriye
    `aySayisi` ay. Eskiden seri her görünümde altı aydı ve "Yıllık" seçilince
    grafik yılın yarısını gösteriyordu.
  */
  const seriUcu = secilenGorunum === "yillik" ? 12 : sonAy;
  const seriBoyu = secilenGorunum === "yillik" ? 12 : aySayisi;
  const aylar = new Map<string, AyFinansi>();
  for (let i = seriBoyu - 1; i >= 0; i -= 1) {
    const ay = monthStartKey(sonYil, seriUcu - i).slice(0, 7);
    aylar.set(ay, { ay, etiket: AYLAR[Number(ay.slice(5, 7)) - 1], gelir: 0, gider: 0, maliyet: 0 });
  }

  let gelir = 0;
  let gelirAdet = 0;
  let gider = 0;
  let giderAdet = 0;
  const bekleyenGelir = { tutar: 0, adet: 0 };
  const bekleyenGider = { tutar: 0, adet: 0 };
  const gecikenGelir = { tutar: 0, adet: 0 };
  const gecikenGider = { tutar: 0, adet: 0 };
  const acikPlanliGider = { tutar: 0, adet: 0 };
  const vadesizPlan = { tutar: 0, adet: 0 };
  const planliGelir = { tutar: 0, adet: 0 };
  const gelirKat = new Map<string, { adet: number; tutar: number }>();
  const giderKat = new Map<string, { adet: number; tutar: number }>();

  for (const h of hareketler) {
    const tutar = Number(h.amount);
    const gelirMi = h.transaction_type === "income";
    const giderMi = h.transaction_type === "expense";
    if (!gelirMi && !giderMi) continue;
    /* 'canceled' (TEK L) iptal demek ve hiçbir hesaba girmiyor.
       Durum listesi kısıtla sabitlenmiş: planned | paid | canceled. */
    if (h.status === "canceled") continue;
    /*
      "HİZMET MALİYETİ" ÖZETİ GENEL GİDER DEĞİL (08.12.2026). Sözleşmenin
      maliyet kalemlerinin tek satırlık özeti (syncContractCostSummary);
      aynı para iş maliyetinde zaten sayılıyor. Eskiden genel gidere de
      giriyordu ve ödenmiş özet iki kez düşülüyordu.
    */
    if (giderMi && h.category === HIZMET_MALIYETI_OZETI) continue;

    if (h.status === "paid") {
      /*
        GERÇEKLEŞEN GÜNÜ `paid_at`; yoksa `created_at`. Durumu "paid"
        olup ödeme anı boş kalmış kayıt (eski veri, elle işaretleme)
        hiçbir aya düşmezse gelir/gider toplamdan sessizce eksilirdi.
      */
      const gun = gunAnahtari(h.paid_at ?? h.created_at);
      if (aralikta(h.paid_at ?? h.created_at)) {
        if (gelirMi) { gelir += tutar; gelirAdet += 1; ekle(gelirKat, h.category?.trim() || KATEGORISIZ, tutar); }
        else { gider += tutar; giderAdet += 1; ekle(giderKat, h.category?.trim() || KATEGORISIZ, tutar); }
      }
      /* Seri DÖNEMDEN BAĞIMSIZ: "son altı ay" dönem seçimiyle
         değişmiyor, yalnızca bitiş ayına göre kayıyor. */
      const satir = aylar.get(gun.slice(0, 7));
      if (satir) {
        if (gelirMi) satir.gelir += tutar;
        else satir.gider += tutar;
      }
      continue;
    }

    // status === "planned"
    /* Vadesinden ve döneminden BAĞIMSIZ sayım: "gelir yazılıyor ama
       ödendi işaretlenmiyor" durumunu görebilmek için. */
    if (gelirMi) { planliGelir.tutar += tutar; planliGelir.adet += 1; }
    if (!h.due_date) {
      /* Vadesi girilmemiş plan hiçbir döneme düşmüyor; gizlemek
         yerine kendi satırında sayılıyor ki toplamlar tutsun. */
      vadesizPlan.tutar += tutar;
      vadesizPlan.adet += 1;
      continue;
    }
    if (giderMi) { acikPlanliGider.tutar += tutar; acikPlanliGider.adet += 1; }
    const hedef = gelirMi ? bekleyenGelir : bekleyenGider;
    if (aralikta(h.due_date)) { hedef.tutar += tutar; hedef.adet += 1; }
    /* VADESİ GEÇMİŞ PLAN DÖNEMDEN BAĞIMSIZ: geçen ayın ödenmemiş
       giderini bu ayın raporunda görmemek, aksiyon gerektiren tek
       satırı gizlemek olurdu. */
    if (h.due_date < bugun) {
      const geciken = gelirMi ? gecikenGelir : gecikenGider;
      geciken.tutar += tutar;
      geciken.adet += 1;
    }
  }

  let isMaliyeti = 0;
  const maliyetKat = new Map<string, { adet: number; tutar: number }>();
  for (const k of maliyetler) {
    /* Maliyet kaleminin durumu yalnızca planned|paid — iptal YOK
       (kısıt öyle). Ödenmiş olan dönem sonucuna giriyor. */
    if (k.status !== "paid") continue;
    const tutar = Number(k.amount);
    if (aralikta(k.cost_date)) {
      isMaliyeti += tutar;
      ekle(maliyetKat, k.category?.trim() || KATEGORISIZ, tutar);
    }
    const satir = aylar.get(k.cost_date.slice(0, 7));
    if (satir) satir.maliyet += tutar;
  }

  /* Tahsilat referansı RPR-03'teki kuralla aynı: alacak kayıtları
     eksi düzeltme türündeki borç (iade). Hiçbir toplama girmiyor. */
  let tahsilat = 0;
  let iade = 0;
  for (const h of kasaHareketleri) {
    if (!aralikta(h.transaction_date)) continue;
    if (h.entry_type === "credit") tahsilat += Number(h.amount);
    else if (h.entry_type === "debit" && h.source_type === "adjustment") iade += Number(h.amount);
  }

  /* Ayrı ölçütler ve karşılaştırma kayıtları (Türkiye günü, kuruş). */
  const kayit = {
    ciro: [] as DonemKaydi[], satisFaturasi: [] as DonemKaydi[], tahsilat: [] as DonemKaydi[],
    isMaliyeti: [] as DonemKaydi[], odeme: [] as DonemKaydi[], genelGider: [] as DonemKaydi[],
  } satisfies Record<KarsilastirmaOlcutu, DonemKaydi[]>;
  for (const h of hareketler) {
    if (h.status !== "paid") continue;
    if (h.transaction_type === "income") kayit.ciro.push({ tarih: gunAnahtari(h.paid_at ?? h.created_at), tutar: Number(h.amount) });
    else if (h.transaction_type === "expense" && h.category !== HIZMET_MALIYETI_OZETI) kayit.genelGider.push({ tarih: gunAnahtari(h.paid_at ?? h.created_at), tutar: Number(h.amount) });
  }
  let satisFaturasi = 0;
  let satisFaturasiAdet = 0;
  for (const f of faturalar) {
    // Modelin para birimi dışındaki fatura toplama girmez (dönüşüm kuralı yok).
    if ((f.para_birimi || "TRY").toUpperCase() !== paraBirimi) continue;
    kayit.satisFaturasi.push({ tarih: f.belge_tarihi, tutar: Number(f.toplam) });
    if (aralikta(f.belge_tarihi)) { satisFaturasi += Number(f.toplam); satisFaturasiAdet += 1; }
  }
  let isMaliyetiGerceklesen = 0;
  for (const k of maliyetler) {
    kayit.isMaliyeti.push({ tarih: k.cost_date, tutar: Number(k.amount) });
    if (aralikta(k.cost_date)) isMaliyetiGerceklesen += Number(k.amount);
  }
  let tedarikciOdemesi = 0;
  for (const o of tedarikciOdemeleri) {
    kayit.odeme.push({ tarih: o.odeme_tarihi, tutar: Number(o.tutar) });
    if (aralikta(o.odeme_tarihi)) tedarikciOdemesi += Number(o.tutar);
  }
  for (const h of kasaHareketleri) {
    if (h.entry_type === "credit") kayit.tahsilat.push({ tarih: h.transaction_date, tutar: Number(h.amount) });
    else if (h.entry_type === "debit" && h.source_type === "adjustment") kayit.tahsilat.push({ tarih: h.transaction_date, tutar: -Number(h.amount) });
  }
  const karsilastirma: Karsilastirma = secilenGorunum === "yillik"
    ? (() => {
      const satirlar = KARSILASTIRMA_OLCUTLERI.map((o) => {
        const y = yillikKarsilastirma(kayit[o.anahtar], sonYil, bugun);
        return { anahtar: o.anahtar, ad: o.ad, aylar: y.aylar, toplam: y.toplam, oncekiToplam: y.oncekiToplam, degisim: degisim(y.toplam, y.oncekiToplam) };
      });
      const ornek = yillikKarsilastirma([], sonYil, bugun);
      return { gorunum: "yillik" as const, yil: sonYil, devamEden: ornek.devamEden, oncekiBitis: ornek.oncekiBitis, satirlar };
    })()
    : (() => {
      const ornek = aylikKarsilastirma([], sonYil, sonAy, bugun);
      const satirlar = KARSILASTIRMA_OLCUTLERI.map((o) => {
        const a = aylikKarsilastirma(kayit[o.anahtar], sonYil, sonAy, bugun);
        return { anahtar: o.anahtar, ad: o.ad, bu: a.bu, oncekiAy: a.oncekiAy, gecenYil: a.gecenYil, oncekiAyDegisim: degisim(a.bu, a.oncekiAy), gecenYilDegisim: degisim(a.bu, a.gecenYil) };
      });
      return { gorunum: "aylik" as const, yil: sonYil, ay: sonAy, etiket: `${AY_ADLARI[sonAy - 1]} ${sonYil}`, devamEden: ornek.devamEden, bas: ornek.bas, bit: ornek.bit, oncekiAyAraligi: ornek.oncekiAyAraligi, gecenYilAraligi: ornek.gecenYilAraligi, satirlar };
    })();

  const toplamCikis = gider + isMaliyeti;
  const netSonuc = gelir - toplamCikis;

  return {
    gelir,
    gelirAdet,
    gider,
    giderAdet,
    isMaliyeti,
    toplamCikis,
    netSonuc,
    marj: gelir ? (netSonuc / gelir) * 100 : null,
    tahsilatReferansi: Math.max(0, tahsilat - iade),
    gelirDefteriBos: gelirAdet === 0,
    planliGelir,
    bekleyenGelir,
    bekleyenGider,
    gecikenGelir,
    gecikenGider,
    acikPlanliGider,
    vadesizPlan,
    gelirKategorileri: siralaKirilim(gelirKat, gelir),
    giderKategorileri: siralaKirilim(giderKat, gider),
    maliyetKategorileri: siralaKirilim(maliyetKat, isMaliyeti),
    aylik: [...aylar.values()],
    satisFaturasi,
    satisFaturasiAdet,
    isMaliyetiGerceklesen,
    tedarikciOdemesi,
    karsilastirma,
  };
}

/* ---------- Excel ---------- */
const lira = (kurus: number) => kurus / 100;
const para = (kurus: number) => ({ deger: lira(kurus), bicim: "para" as const });
const sayi = (deger: number) => ({ deger, bicim: "sayi" as const });
const oran = (yuzde: number | null) => ({ deger: yuzde === null ? null : yuzde / 100, bicim: "yuzde" as const });

const kirilimSayfasi = (ad: string, birim: string, satirlar: Kirilim[]) => ({
  ad,
  sutunlar: [
    { baslik: birim, genislik: 30 },
    { baslik: "Tutar", bicim: "para" as const, genislik: 18 },
    { baslik: "Kayıt", bicim: "sayi" as const, genislik: 10 },
    { baslik: "Pay", bicim: "yuzde" as const, genislik: 10 },
  ],
  satirlar: satirlar.map((k) => [k.ad, lira(k.tutar), k.adet, k.pay === null ? null : k.pay / 100]),
});

export function finansSayfalari({ model, donemEtiket }: { model: FinansModeli; donemEtiket: string }) {
  return [
    {
      ad: "Özet",
      sutunlar: [{ baslik: "Ölçüt", genislik: 38 }, { baslik: "Değer", genislik: 18 }],
      satirlar: [
        /* Etiketler ekrandaki kartların ve tablonun adlarıyla (10.12.2026, RPR-04 kompakt düzen); kapsam parantezde. */
        ["Dönem", donemEtiket],
        ["Dönem geliri (ödenmiş gelir kaydı, ödeme günü)", para(model.gelir)],
        ["Gelir kaydı adedi", sayi(model.gelirAdet)],
        ["Dönem gideri (genel gider + ödenmiş iş maliyeti)", para(model.toplamCikis)],
        ["  Genel gider (ödenmiş, ödeme günü)", para(model.gider)],
        ["  Ödenmiş iş maliyeti (maliyet tarihi)", para(model.isMaliyeti)],
        ["Dönem net sonucu (gelir − dönem gideri)", para(model.netSonuc)],
        ["Net marj (net sonuç ÷ dönem geliri)", oran(model.marj)],
        ["Güncel vadesi geçmiş gider (bugün, dönemden bağımsız)", para(model.gecikenGider.tutar)],
        ["Vadesi geçmiş gider adedi", sayi(model.gecikenGider.adet)],
        ["Ödenmemiş planlı gider (vadeli, tüm zamanlar)", para(model.acikPlanliGider.tutar)],
        ["Vadesi geçmiş payı (vadesi geçmiş ÷ ödenmemiş planlı gider)", oran(model.acikPlanliGider.tutar ? (model.gecikenGider.tutar / model.acikPlanliGider.tutar) * 100 : null)],
        ["Dönemde vadesi gelen planlı gelir", para(model.bekleyenGelir.tutar)],
        ["Dönemde vadesi gelen planlı gider", para(model.bekleyenGider.tutar)],
        ["Vadesi geçmiş planlı gelir (bugün)", para(model.gecikenGelir.tutar)],
        ["Vadesi girilmemiş plan", para(model.vadesizPlan.tutar)],
        ["Ödendi işaretlenmemiş planlı gelir", para(model.planliGelir.tutar)],
        /* Ayrı ölçütler: gelire ve net sonuca EKLENMEZ; her biri kendi tarihine göre. */
        ["Satış faturası (KDV dahil, belge tarihi — toplama girmez)", para(model.satisFaturasi)],
        ["Fiilî tahsilat (net: tahsilat − iade, tahsilat tarihi — gelir değil)", para(model.tahsilatReferansi)],
        ["Gerçekleşen iş maliyeti (maliyet tarihi, ödenip ödenmediğinden bağımsız — toplama girmez)", para(model.isMaliyetiGerceklesen)],
        ["Tedarikçiye ödeme (ödeme tarihi — toplama girmez)", para(model.tedarikciOdemesi)],
      ] as Hucre[][],
    },
    {
      ad: "Aylara göre",
      sutunlar: [
        { baslik: "Ay", genislik: 12 },
        { baslik: "Gelir", bicim: "para" as const, genislik: 16 },
        { baslik: "Genel gider", bicim: "para" as const, genislik: 16 },
        { baslik: "Ödenmiş iş maliyeti", bicim: "para" as const, genislik: 18 },
        { baslik: "Net", bicim: "para" as const, genislik: 16 },
      ],
      satirlar: model.aylik.map((a) => [
        `${a.etiket} ${a.ay.slice(0, 4)}`,
        lira(a.gelir), lira(a.gider), lira(a.maliyet),
        lira(a.gelir - a.gider - a.maliyet),
      ]),
    },
    kirilimSayfasi("Gelir kategorileri", "Kategori", model.gelirKategorileri),
    kirilimSayfasi("Gider kategorileri", "Kategori", model.giderKategorileri),
    kirilimSayfasi("İş maliyeti kategorileri", "Kategori", model.maliyetKategorileri),
    /* Sonda: mevcut sekmelerin sırası (ve onlara bağlı dosya okuyanlar) değişmesin. */
    karsilastirmaSayfasi(model.karsilastirma),
  ];
}

/** Karşılaştırma sayfası: ekrandaki tabloyla aynı model, aynı sıra. */
function karsilastirmaSayfasi(k: Karsilastirma) {
  if (k.gorunum === "yillik") {
    return {
      ad: `Yıllık ${k.yil}`,
      sutunlar: [
        { baslik: "Ölçüt", genislik: 26 },
        ...AY_ADLARI.map((a) => ({ baslik: a, bicim: "para" as const, genislik: 13 })),
        { baslik: `Toplam ${k.yil}`, bicim: "para" as const, genislik: 15 },
        { baslik: `${k.yil - 1} (${k.oncekiBitis.slice(8, 10)}.${k.oncekiBitis.slice(5, 7)}'e kadar)`, bicim: "para" as const, genislik: 18 },
        { baslik: "Değişim", bicim: "yuzde" as const, genislik: 10 },
      ],
      satirlar: k.satirlar.map((s) => [s.ad, ...s.aylar.map((a) => lira(a.bu)), lira(s.toplam), lira(s.oncekiToplam), s.degisim]),
    };
  }
  return {
    ad: `Aylık ${k.etiket}`,
    sutunlar: [
      { baslik: "Ölçüt", genislik: 26 },
      { baslik: k.etiket, bicim: "para" as const, genislik: 16 },
      { baslik: "Önceki ay", bicim: "para" as const, genislik: 16 },
      { baslik: "Değişim", bicim: "yuzde" as const, genislik: 10 },
      { baslik: "Geçen yıl aynı ay", bicim: "para" as const, genislik: 18 },
      { baslik: "Değişim", bicim: "yuzde" as const, genislik: 10 },
    ],
    satirlar: k.satirlar.map((s) => [s.ad, lira(s.bu), lira(s.oncekiAy), s.oncekiAyDegisim, lira(s.gecenYil), s.gecenYilDegisim]),
  };
}
