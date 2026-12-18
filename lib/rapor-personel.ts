import { imzaEksikSatirlari, type ImzaEksik } from "@/lib/imza-olcutu";
import { AYLAR, aralikYuklemi, gunAnahtari, type Donem } from "@/lib/rapor-donemi";
import { monthStartKey } from "@/lib/istanbul-date";
import { kazanildi } from "@/lib/talep-asamalari";
import { kazanimTarihleri } from "@/lib/rapor-crm";
import { imzaTemsilcisineBagla } from "@/lib/hedef-gerceklesmesi";
import { ayEtiketi, donemAylari, gerceklesme, hedefHaritasi, type HedefKaydi } from "@/lib/personel-hedefi";
import type { Hucre } from "@/lib/xlsx";

/*
  PERSONEL PERFORMANSI — KARAR (RPR-05).

  HEDEF ARTIK VAR (29.10.2026, `hr_personel_hedefleri`). Eskiden
  `hedef`, `target`, `kota`, `budget` adında hiçbir tablo yoktu;
  rapor "hedef gerçekleşmesi" bölümünü boş durum mesajıyla
  gösteriyordu ve hedefi girecek bir yer de yoktu — söylenen eksik
  kapatılamıyordu (docs/RAPORLAMA-ASAMA-1.md §2.1).

  UYDURMA HEDEF YİNE YOK. Hedefi konmamış kişinin satırında hedef
  sütunu BOŞ kalıyor, sıfır değil: sıfır yazmak "hedefi sıfır"
  demekti ve kişi %0 gerçekleşmeyle görünürdü. Ortalamayı hedef
  yerine koymak da yapılmıyor — kimsenin koymadığı bir hedefe göre
  "hedefin %60'ı" yazmak, yöneticiye var olmayan bir karar zemini
  verirdi. Dönem tam aylara oturmuyorsa hedef hiç hesaplanmıyor
  (lib/personel-hedefi.ts).

  OPERASYON PERSONELİ SATIŞ RAKAMIYLA DEĞERLENDİRİLMİYOR ve bu
  kendiliğinden oluyor: kişi iki tabloda da yalnızca KENDİSİNE ATANAN
  kayıtlarla görünüyor. Satış tablosunda yalnızca üzerine talep
  atanmış kişiler, operasyon tablosunda yalnızca üzerine iş atanmış
  kişiler var. İkisini tek bir "performans puanı"nda toplamak, farklı
  iş yapan iki insanı aynı cetvelle ölçmek olurdu.

  Not: raporun kendisi yönetime açık (`rapor.personel` varsayılanı
  yönetim). Operasyon departmanının tutar görememesi kuralı
  (migration 20261023183540) İZLEYİCİ hakkındadır, ölçülen kişi
  hakkında değil — bu rapor o kuralı delmiyor çünkü operasyon
  üyelerine açılmıyor ve okumaları zaten RLS'e tabi.

  PRİM "TAHAKKUK" İLE "ÖDENEN" AYRI: `status` dört değer alıyor
  (accrued | approved | paid | cancelled). İptal edilmiş prim hiçbir
  toplama girmiyor; tahakkuk eden ile ödenen ayrı sütunlarda —
  ikisini toplamak aynı primi iki kez saymak olurdu.
*/

/** İptal edilmiş prim hiçbir toplama girmez. */
const PRIM_IPTAL = "cancelled";

export type PersonelKaydi = {
  id: string;
  full_name: string;
  job_title: string | null;
  department_id: string | null;
  employment_status: string;
};

export type PersonelTalebi = {
  id: string;
  assigned_employee_id: string | null;
  stage: string;
  created_at: string;
  updated_at: string;
};

export type PersonelSozlesmesi = {
  opportunity_id: string | null;
  amount: number;
  status: string;
  signed_at: string | null;
  created_at: string;
  /** İmza anındaki satış temsilcisi (migration 20261210203332); eski kayıtta boş. */
  imza_temsilcisi_id: string | null;
};

export type PersonelIsi = {
  assigned_employee_id: string | null;
  status: string;
  due_date: string | null;
  delivered_at: string | null;
  start_date: string | null;
  created_at: string;
  updated_at: string;
};

export type PersonelPrimi = {
  employee_id: string;
  commission_amount: number;
  status: string;
  accrued_at: string;
  paid_at: string | null;
};

export type SatisSatiri = {
  id: string;
  ad: string;
  unvan: string;
  departman: string;
  talep: number;
  kazanilan: number;
  /** Dönemde AÇILAN talepten bugün kazanılmış olan — dönüşümün payı (paydayla aynı küme). */
  talepKazanilan: number;
  donusum: number | null;
  sozlesmeAdet: number;
  sozlesmeTutari: number;
  primTahakkuk: number;
  primOdenen: number;
  /** Dönemin aylarına konmuş hedef (kuruş); konmamışsa null. */
  hedef: number | null;
  /** Sözleşme tutarının hedefe oranı (%); hedef yoksa null. */
  hedefGerceklesme: number | null;
};

export type OperasyonSatiri = {
  id: string;
  ad: string;
  unvan: string;
  departman: string;
  aktifIs: number;
  tamamlanan: number;
  geciken: number;
  ortSureGun: number | null;
  primTahakkuk: number;
  primOdenen: number;
};

/*
  ÖLÇÜTLERİN ESAS TARİHLERİ (10.12.2026, RPR-05 kompakt; sorgu ile
  doğrulandı). Ekrandaki ve Excel'deki etiketler bu tabloyu söylüyor:

  - Talep → talebin açılışı (`created_at`).
  - KAZANILAN → talebin imzalı sözleşmelerinin EN ERKEN `signed_at`'i
    (lib/rapor-crm → kazanimTarihleri; RPR-02 ile aynı kural). Eskiden
    talebin `updated_at`'iydi. O sütun kazanımın değil SON DÜZENLEMENİN
    anı: atama (sales-shared), talep düzenleme, teklif/sözleşme
    düzenlemesinde müşteri bilgisinin talebe yazılması hepsi onu
    yeniliyor; aşama geçmişi tutan tablo yok. Önizleme verisinde 8
    kazanılmış talebin 4'ü yanlış aya düşüyordu (Şubat–Mayıs 2025'te
    imzalanan dönemsel sözleşmeler Ocak 2025'te sayılıyordu). İmzalı
    sözleşmesi olmayan kazanılmış talebin anı TAHMİN EDİLMİYOR: hiçbir
    döneme yazılmıyor, `kazanimTarihsiz` olarak ayrıca söyleniyor.
  - Sözleşme adedi ve tutarı → imza tarihi (`signed_at`; boşsa hiçbir
    dönemde değil, `imzaEksik` ayrıca sayıyor) ve İMZA ANINDAKİ
    TEMSİLCİ (`imza_temsilcisi_id`, 11.12.2026). Talep/kazanım/iş
    ölçütleri bugünkü sorumluda kalıyor.
  - TAMAMLANAN İŞ → teslim tarihi (`delivered_at`). İş "completed"a
    geçerken boşsa tetikleyici yazıyor (private.arvo_revizyon_penceresi);
    `updated_at`'e düşüş yalnızca tetikleyiciden önceki eski kayıtlar
    için kaldı. Önizlemede 7 tamamlanan işin 7'sinde dolu.
  - Devam eden / termini geçmiş → bugünkü durum, dönemden bağımsız.
  - Prim → tahakkuk `accrued_at`, ödeme `paid_at`.
*/

export type AyPersoneli = { ay: string; etiket: string; kazanilan: number; tamamlanan: number };

export type PersonelModeli = {
  /** İmza tarihi eksik imzalı sözleşmeler (sözleşme tutarının DIŞINDA; tüm para birimleri). Sayfa verisi doldurur. */
  imzaEksik?: ImzaEksik;
  /** Kadrodaki aktif personel sayısı. */
  aktifPersonel: number;
  satis: SatisSatiri[];
  operasyon: OperasyonSatiri[];
  /** Dönemde tahakkuk eden satış + operasyon primi. */
  primTahakkuk: number;
  primOdenen: number;
  /** Üzerine kayıt atanmamış aktif personel sayısı. */
  atamasizPersonel: number;
  aylik: AyPersoneli[];
  /** Dönemde en az bir kişiye hedef konmuş mu — yoksa ekran boş durum gösteriyor. */
  hedefVerisiVar: boolean;
  /*
    Dönem tam aylara oturuyor mu. Hedef AYLIK konuyor; yarım aya
    bölmek kimsenin koymadığı bir günlük hedef üretirdi
    (lib/personel-hedefi.ts). Oturmuyorsa hedef sütunu hiç çizilmiyor
    ve ekran sebebini yazıyor.
  */
  hedefDonemUygun: boolean;
  /** Ölçülen son ay henüz dolmadı: gerçekleşme doğal olarak düşük. */
  hedefSurenAy: boolean;
  /** Dönemin toplam hedefi (kuruş). */
  hedefToplam: number;
  /*
    Hedefin hangi ay(lar)a konduğu: "Ekim 2026" ya da
    "Ocak 2026 – Aralık 2026". Ekran bunu kendi hesaplasaydı dönemi
    ikinci kez ayrıştırırdı; iki ayrıştırma sapmanın en kolay yolu.
  */
  hedefAyEtiketi: string;
  /*
    Hedefi OLAN kişilerin sözleşme tutarı. Kurumun bütün satışını
    hedef toplamına bölmek, hedefi konmamış kişilerin satışını da
    paya katardı ve "hedefin %140'ı" gibi bir sayı üretirdi.
  */
  hedefGerceklesenToplam: number;
  /** Dönemde kazanılan talep (ilk imza tarihine göre), kişiye atanmış olanlar. */
  kazanilanToplam: number;
  /** Dönemde kazanılmış (ilk imza dönemde) ama kimseye atanmamış talep: kişiye yazılmadı, kazanılan toplamının DIŞINDA. */
  kazanilanAtanmamis: number;
  /** Kazanılmış ama imza tarihli sözleşmesi olmayan, dönemi bilinemeyen talep (atanmış). */
  kazanimTarihsiz: number;
  /** Dönemde teslim edilen (tamamlanan) iş. */
  tamamlananToplam: number;
  /** İçinde: teslim tarihi boş eski kayıt, son güncelleme tarihiyle sayılan. */
  teslimTarihsiz: number;
  /** Bugün devam eden ve termini geçmiş iş (dönemden bağımsız). */
  aktifIsToplam: number;
  gecikenToplam: number;
  /** Dönemde imzalanan ve imza anındaki temsilcisi doğrulanmış sözleşmeler (modelin para biriminde). */
  sozlesmeAdetToplam: number;
  sozlesmeTutarToplam: number;
  /*
    İmzası dönemde ama imza anındaki temsilcisi DOĞRULANAMAYAN sözleşmeler
    (alan eklenmeden önce imzalanmış ve atama geçmişi imza anını
    kapsamayan, ya da imzada talep kimseye atanmamış). Hiçbir kişiye yazılmaz —
    talebin bugünkü sorumlusuna yazmak, devredilmiş talepte satışı
    yanlış kişiye verirdi — ama sessizce düşmesin diye ayrıca sayılır.
    Prim motoru aynı kayıtları "İmza anındaki satış temsilcisi
    doğrulanamadı" diye eşleştirmeye bırakıyor.
  */
  temsilcisizSozlesme: { adet: number; tutar: number };
};

const payi = (deger: number, taban: number) => (taban ? (deger / taban) * 100 : null);

const gunFarki = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const ortalama = (degerler: number[]) =>
  degerler.length ? Math.round((degerler.reduce((t, d) => t + d, 0) / degerler.length) * 10) / 10 : null;

export function personelModeli({
  donem,
  bugun,
  personel,
  talepler,
  sozlesmeler,
  isler,
  satisPrimleri,
  operasyonPrimleri,
  departmanAdi,
  hedefler = [],
  kazanimSozlesmeleri,
}: {
  donem: Donem;
  bugun: string;
  personel: readonly PersonelKaydi[];
  talepler: readonly PersonelTalebi[];
  sozlesmeler: readonly PersonelSozlesmesi[];
  isler: readonly PersonelIsi[];
  satisPrimleri: readonly PersonelPrimi[];
  operasyonPrimleri: readonly PersonelPrimi[];
  /** Talep kimliği → o talebe atanmış personel kimliği. */
  departmanAdi: ReadonlyMap<string, string>;
  /** Aylık satış hedefleri (hr_personel_hedefleri). */
  hedefler?: readonly HedefKaydi[];
  /** Kazanım anı için TÜM para birimlerindeki imzalı sözleşmeler (verilmezse `sozlesmeler`). */
  kazanimSozlesmeleri?: readonly PersonelSozlesmesi[];
}): PersonelModeli {
  const aralikta = aralikYuklemi(donem);
  const hedefKapsami = donemAylari(donem, bugun);
  const hedefHarita = hedefKapsami ? hedefHaritasi(hedefler, hedefKapsami) : new Map<string, number>();
  const kisi = new Map(personel.map((p) => [p.id, p]));
  /* Kazanım anı para biriminden BAĞIMSIZ: TRY modeline yalnızca TRY
     sözleşmeleri geliyor ama USD sözleşmeyle kazanılan talep de kazanılmıştır. */
  const kazanimAni = kazanimTarihleri(kazanimSozlesmeleri ?? sozlesmeler);
  let kazanimTarihsiz = 0;
  const aktifler = personel.filter((p) => p.employment_status === "active");

  const kimlik = (id: string) => {
    const p = kisi.get(id);
    return {
      ad: p?.full_name?.trim() || "Adsız personel",
      unvan: p?.job_title?.trim() || "—",
      departman: (p?.department_id && departmanAdi.get(p.department_id)) || "—",
    };
  };

  /* --- Satış tarafı: kişiye ATANAN talepler --- */
  const talepSahibi = new Map<string, { talep: number; kazanilan: number; talepKazanilan: number }>();
  /* Kimseye atanmamış talebin kazanımı kişi tablosuna yazılamaz; ama
     sessizce düşerse kart RPR-02'den eksik çıkıyor ve sebebi hiçbir
     yerde yazmıyordu (11.12.2026: 11 ↔ 12). Ayrıca sayılıyor. */
  let kazanilanAtanmamis = 0;
  for (const t of talepler) {
    if (!t.assigned_employee_id) {
      const an = kazanildi(t.stage) ? kazanimAni.get(t.id) : undefined;
      if (an !== undefined && aralikta(an)) kazanilanAtanmamis += 1;
      continue;
    }
    const mevcut = talepSahibi.get(t.assigned_employee_id) ?? { talep: 0, kazanilan: 0, talepKazanilan: 0 };
    /* DÖNÜŞÜMÜN PAYI PAYDAYLA AYNI KÜMEDEN (10.12.2026, son kabul). Eskiden
       pay "dönemde kazanılan" (ilk imza dönemde), payda "dönemde açılan"
       talepti: önceki dönem açılıp bu dönem kazanılan talep paya girip
       paydaya girmiyordu (0 açılan, 1 kazanılan → oran yok ya da %100+).
       Şimdi dönüşüm = dönemde açılan talepten bugün kazanılmış olan ÷
       dönemde açılan talep (RPR-02 hunisiyle aynı kohort). "Kazanılan"
       sütunu dönem toplamı olarak kalıyor (ilk imza tarihi). */
    if (aralikta(t.created_at)) {
      mevcut.talep += 1;
      if (kazanildi(t.stage)) mevcut.talepKazanilan += 1;
    }
    /* Kazanım İLK İMZANIN anına göre (yukarıdaki ESAS TARİHLER): talep
       eski olabilir, kazanıldığı ay bu dönem olabilir. */
    if (kazanildi(t.stage)) {
      const an = kazanimAni.get(t.id);
      /* Tarihsiz kazanım dönemde OLMUŞ OLABİLİR mi: dönem bitmeden açılmış,
         son hareketi dönem başladıktan sonra (RPR-02 ile aynı ölçü). */
      if (an === undefined) {
        if (gunAnahtari(t.created_at) <= donem.endKey && gunAnahtari(t.updated_at) >= donem.startKey) kazanimTarihsiz += 1;
      }
      else if (aralikta(an)) mevcut.kazanilan += 1;
    }
    talepSahibi.set(t.assigned_employee_id, mevcut);
  }

  const primToplam = (primler: readonly PersonelPrimi[]) => {
    const harita = new Map<string, { tahakkuk: number; odenen: number }>();
    for (const p of primler) {
      if (p.status === PRIM_IPTAL) continue;
      const mevcut = harita.get(p.employee_id) ?? { tahakkuk: 0, odenen: 0 };
      /* Tahakkuk `accrued_at`, ödeme `paid_at` ile dönemlenir: aynı
         prim bir ayda tahakkuk edip başka ayda ödenebiliyor. */
      if (aralikta(p.accrued_at)) mevcut.tahakkuk += Number(p.commission_amount);
      if (p.status === "paid" && p.paid_at && aralikta(p.paid_at)) mevcut.odenen += Number(p.commission_amount);
      harita.set(p.employee_id, mevcut);
    }
    return harita;
  };
  const satisPrim = primToplam(satisPrimleri);
  const operasyonPrim = primToplam(operasyonPrimleri);

  /*
    SÖZLEŞME, İMZA ANINDAKİ TEMSİLCİYE (11.12.2026). Satış adedi ve
    tutarı İK Hedefler ve satış primiyle aynı kuraldan geliyor
    (lib/hedef-gerceklesmesi → imzaTemsilcisineBagla): imza tarihi
    dönemde, kişi `crm_contracts.imza_temsilcisi_id`. Eskiden talep
    üzerinden talebin BUGÜNKÜ sorumlusuna bağlanıyordu
    (`sozlesmeleriBagla`); imzadan sonra devredilen talepte geçmiş ayın
    satışı yeni sorumluya geçiyor, rapor prim ve hedefle çelişiyordu.
    Talep, kazanım ve dönüşüm ise talebin sorumlusunda kaldı: onlar
    "kimin üzerinde" sorusunun cevabı.
  */
  const { kisi: sozlesmeSahibi, dogrulanamayan: temsilcisizSozlesme } = imzaTemsilcisineBagla(sozlesmeler, donem);

  /* --- Operasyon tarafı: kişiye ATANAN işler --- */
  const isSahibi = new Map<string, { aktif: number; tamamlanan: number; geciken: number; sureler: number[] }>();
  const tamamlanmaAni = (i: PersonelIsi) => i.delivered_at ?? i.updated_at;
  /* Teslim tarihi boş tamamlanmış iş (tetikleyiciden önceki eski kayıt) son
     güncellemesiyle sayılıyor; kaç tane olduğu ayrıca söyleniyor (10.12.2026). */
  let teslimTarihsiz = 0;
  for (const i of isler) {
    if (!i.assigned_employee_id) continue;
    const mevcut = isSahibi.get(i.assigned_employee_id)
      ?? { aktif: 0, tamamlanan: 0, geciken: 0, sureler: [] as number[] };
    const kapandi = ["completed", "cancelled", "archived"].includes(i.status);
    if (!kapandi) {
      mevcut.aktif += 1;
      if (i.due_date && i.due_date < bugun) mevcut.geciken += 1;
    }
    if (i.status === "completed" && aralikta(tamamlanmaAni(i))) {
      mevcut.tamamlanan += 1;
      if (!i.delivered_at) teslimTarihsiz += 1;
      if (i.start_date) mevcut.sureler.push(Math.max(0, gunFarki(i.start_date, gunAnahtari(tamamlanmaAni(i)))));
    }
    isSahibi.set(i.assigned_employee_id, mevcut);
  }

  /*
    HEDEFİ OLAN KİŞİ, HİÇ SATIŞI OLMASA DA TABLODA. Satırlar yalnızca
    talep atanmış kişilerden kuruluyordu ve alttaki süzgeç hareketsiz
    olanı eliyordu: hedefi konmuş ama dönemde hiçbir şey satmamış
    kişi tablodan düşerdi — hedef raporunda görülmesi en gereken kişi
    o. Hedef kimlikleri bu yüzden kümeye katılıyor.
  */
  /* İmzalayan temsilci de satırda: talebi sonradan devredildiyse
     üzerinde talep kalmamış olabilir ama satış onun. */
  const satisKimlikleri = new Set<string>([...talepSahibi.keys(), ...hedefHarita.keys(), ...sozlesmeSahibi.keys()]);
  const satis: SatisSatiri[] = [...satisKimlikleri]
    .map((id) => {
      const v = talepSahibi.get(id) ?? { talep: 0, kazanilan: 0, talepKazanilan: 0 };
      const sozlesme = sozlesmeSahibi.get(id) ?? { adet: 0, tutar: 0 };
      const prim = satisPrim.get(id) ?? { tahakkuk: 0, odenen: 0 };
      const hedef = hedefHarita.get(id) ?? null;
      return {
        id, ...kimlik(id),
        talep: v.talep,
        kazanilan: v.kazanilan,
        talepKazanilan: v.talepKazanilan,
        donusum: payi(v.talepKazanilan, v.talep),
        sozlesmeAdet: sozlesme.adet,
        sozlesmeTutari: sozlesme.tutar,
        primTahakkuk: prim.tahakkuk,
        primOdenen: prim.odenen,
        hedef,
        hedefGerceklesme: gerceklesme(sozlesme.tutar, hedef),
      };
    })
    .filter((s) => s.talep || s.kazanilan || s.sozlesmeTutari || s.primTahakkuk || s.hedef !== null)
    .sort((a, b) => b.sozlesmeTutari - a.sozlesmeTutari || b.kazanilan - a.kazanilan || a.ad.localeCompare(b.ad, "tr"));

  const operasyon: OperasyonSatiri[] = [...isSahibi.entries()]
    .map(([id, v]) => {
      const prim = operasyonPrim.get(id) ?? { tahakkuk: 0, odenen: 0 };
      return {
        id, ...kimlik(id),
        aktifIs: v.aktif,
        tamamlanan: v.tamamlanan,
        geciken: v.geciken,
        ortSureGun: ortalama(v.sureler),
        primTahakkuk: prim.tahakkuk,
        primOdenen: prim.odenen,
      };
    })
    .filter((o) => o.aktifIs || o.tamamlanan || o.geciken || o.primTahakkuk)
    .sort((a, b) => b.tamamlanan - a.tamamlanan || b.aktifIs - a.aktifIs || a.ad.localeCompare(b.ad, "tr"));

  const olculenler = new Set([...satis.map((s) => s.id), ...operasyon.map((o) => o.id)]);

  // --- Aylık seri: kazanılan talep ve tamamlanan iş ---
  const [sonYil, sonAy] = donem.endKey.split("-").map(Number);
  const aylar = new Map<string, AyPersoneli>();
  for (let i = 5; i >= 0; i -= 1) {
    const ay = monthStartKey(sonYil, sonAy - i).slice(0, 7);
    aylar.set(ay, { ay, etiket: AYLAR[Number(ay.slice(5, 7)) - 1], kazanilan: 0, tamamlanan: 0 });
  }
  /* Seri kartlarla AYNI kapsamda: yalnızca kişiye atanmış kayıtlar
     (10.12.2026). Eskiden atanmamış iş ve talep de sayılıyordu; Aralık
     sütunu 7 tamamlanan iş, kart ve tablo 6 diyordu. */
  for (const t of talepler) {
    if (!t.assigned_employee_id || !kazanildi(t.stage)) continue;
    const an = kazanimAni.get(t.id);
    const satir = an === undefined ? undefined : aylar.get(gunAnahtari(an).slice(0, 7));
    if (satir) satir.kazanilan += 1;
  }
  for (const i of isler) {
    if (!i.assigned_employee_id || i.status !== "completed") continue;
    const satir = aylar.get(gunAnahtari(tamamlanmaAni(i)).slice(0, 7));
    if (satir) satir.tamamlanan += 1;
  }

  const topla = (harita: Map<string, { tahakkuk: number; odenen: number }>, alan: "tahakkuk" | "odenen") =>
    [...harita.values()].reduce((t, v) => t + v[alan], 0);

  return {
    aktifPersonel: aktifler.length,
    satis,
    operasyon,
    primTahakkuk: topla(satisPrim, "tahakkuk") + topla(operasyonPrim, "tahakkuk"),
    primOdenen: topla(satisPrim, "odenen") + topla(operasyonPrim, "odenen"),
    atamasizPersonel: aktifler.filter((p) => !olculenler.has(p.id)).length,
    aylik: [...aylar.values()],
    hedefVerisiVar: hedefHarita.size > 0,
    hedefDonemUygun: hedefKapsami !== null,
    hedefSurenAy: hedefKapsami?.surenAy ?? false,
    hedefToplam: [...hedefHarita.values()].reduce((t, d) => t + d, 0),
    hedefAyEtiketi: !hedefKapsami || hedefKapsami.aylar.length === 0 ? ""
      : hedefKapsami.aylar.length === 1 ? ayEtiketi(hedefKapsami.aylar[0])
      : `${ayEtiketi(hedefKapsami.aylar[0])} – ${ayEtiketi(hedefKapsami.aylar[hedefKapsami.aylar.length - 1])}`,
    hedefGerceklesenToplam: satis.reduce((t, s) => t + (s.hedef !== null ? s.sozlesmeTutari : 0), 0),
    kazanilanToplam: satis.reduce((t, s) => t + s.kazanilan, 0),
    kazanilanAtanmamis,
    kazanimTarihsiz,
    tamamlananToplam: operasyon.reduce((t, o) => t + o.tamamlanan, 0),
    teslimTarihsiz,
    aktifIsToplam: operasyon.reduce((t, o) => t + o.aktifIs, 0),
    gecikenToplam: operasyon.reduce((t, o) => t + o.geciken, 0),
    sozlesmeAdetToplam: satis.reduce((t, s) => t + s.sozlesmeAdet, 0),
    sozlesmeTutarToplam: satis.reduce((t, s) => t + s.sozlesmeTutari, 0),
    temsilcisizSozlesme,
  };
}

/* ---------- Excel ---------- */
const lira = (kurus: number) => kurus / 100;
const para = (kurus: number) => ({ deger: lira(kurus), bicim: "para" as const });
const sayi = (deger: number) => ({ deger, bicim: "sayi" as const });

export function personelSayfalari({ model, donemEtiket }: { model: PersonelModeli; donemEtiket: string }) {
  return [
    {
      ad: "Özet",
      sutunlar: [{ baslik: "Ölçüt", genislik: 36 }, { baslik: "Değer", genislik: 18 }],
      satirlar: [
        ["Dönem", donemEtiket],
        /* Ekranın dört kartıyla aynı sıra ve aynı tarih esası (10.12.2026). */
        ["İmzalanan sözleşme tutarı (imza tarihi · imza anındaki temsilci)", para(model.sozlesmeTutarToplam)],
        ["İmzalanan sözleşme adedi (imza tarihi · imza anındaki temsilci)", sayi(model.sozlesmeAdetToplam)],
        ...(model.temsilcisizSozlesme.adet
          ? [
              ["İmza anındaki temsilci doğrulanamadı · adet (kişiye yazılmadı)", sayi(model.temsilcisizSozlesme.adet)],
              ["İmza anındaki temsilci doğrulanamadı · tutar (kişiye yazılmadı)", para(model.temsilcisizSozlesme.tutar)],
            ]
          : []),
        ...imzaEksikSatirlari(model.imzaEksik),
        ["Kazanılan talep (ilk sözleşmenin imza tarihi)", sayi(model.kazanilanToplam)],
        ...(model.kazanilanAtanmamis ? [["Kazanılan · talebi kimseye atanmamış (kişiye yazılmadı)", sayi(model.kazanilanAtanmamis)]] : []),
        ...(model.kazanimTarihsiz ? [["Kazanılmış · imza tarihli sözleşmesi yok (döneme yazılmadı)", sayi(model.kazanimTarihsiz)]] : []),
        ["Tamamlanan iş (teslim tarihi)", sayi(model.tamamlananToplam)],
        ...(model.teslimTarihsiz ? [["İçinde: teslim tarihi boş eski kayıt (son güncelleme tarihiyle)", sayi(model.teslimTarihsiz)]] : []),
        ["Devam eden iş (bugün, dönemden bağımsız)", sayi(model.aktifIsToplam)],
        ["Termini geçmiş iş (bugün, dönemden bağımsız)", sayi(model.gecikenToplam)],
        ["Tahakkuk eden prim (tahakkuk tarihi)", para(model.primTahakkuk)],
        ["Ödenen prim (ödeme tarihi)", para(model.primOdenen)],
        ["Kadrodaki aktif personel (bugün)", sayi(model.aktifPersonel)],
        ["Satış kaydı olan personel", sayi(model.satis.length)],
        ["Operasyon kaydı olan personel", sayi(model.operasyon.length)],
        ["Üzerine kayıt atanmamış aktif personel", sayi(model.atamasizPersonel)],
        /*
          HEDEF SATIRI EKRANLA AYNI CÜMLEYİ KURUYOR. Üç hâl var ve
          üçü de ayrı yazılıyor: dönem aylara oturmuyor, hedef
          konmamış, hedef var. Dosyada boş bir hücre bırakmak,
          "hedef tutturulmadı" ile "hedef konmamış"ı aynı gösterirdi.
        */
        ...(!model.hedefDonemUygun
          ? [["Hedef gerçekleşmesi", "Dönem tam aylara oturmuyor"]]
          : !model.hedefVerisiVar
            ? [["Hedef gerçekleşmesi", "Bu döneme hedef konmamış"]]
            : [
                ["Dönemin toplam hedefi", para(model.hedefToplam)],
                ["Hedefi olan personelin satışı", para(model.hedefGerceklesenToplam)],
                ["Hedef gerçekleşmesi", { deger: (gerceklesme(model.hedefGerceklesenToplam, model.hedefToplam) ?? 0) / 100, bicim: "yuzde" as const }],
                ...(model.hedefSurenAy ? [["Not", "Ölçülen ay henüz dolmadı"]] : []),
              ]),
      ] as Hucre[][],
    },
    /* Ekran sırası (10.12.2026): Özet → aylık grafik → satış → operasyon. */
    {
      ad: "Aylara göre",
      sutunlar: [
        { baslik: "Ay", genislik: 12 },
        { baslik: "Kazanılan talep (imza tarihi)", bicim: "sayi" as const, genislik: 26 },
        { baslik: "Tamamlanan iş (teslim tarihi)", bicim: "sayi" as const, genislik: 26 },
      ],
      satirlar: model.aylik.map((a) => [`${a.etiket} ${a.ay.slice(0, 4)}`, a.kazanilan, a.tamamlanan]),
    },
    {
      ad: "Satış performansı",
      sutunlar: [
        { baslik: "Personel", genislik: 26 },
        { baslik: "Unvan", genislik: 20 },
        { baslik: "Departman", genislik: 18 },
        { baslik: "Açılan talep (açılış tarihi)", bicim: "sayi" as const, genislik: 18 },
        { baslik: "Kazanılan (ilk imza tarihi)", bicim: "sayi" as const, genislik: 20 },
        { baslik: "Açılandan kazanılan (bugün)", bicim: "sayi" as const, genislik: 20 },
        { baslik: "Dönüşüm (açılandan kazanılan ÷ açılan)", bicim: "yuzde" as const, genislik: 22 },
        { baslik: "Sözleşme (imza tarihi · imza anındaki temsilci)", bicim: "sayi" as const, genislik: 22 },
        { baslik: "Sözleşme tutarı (imza tarihi · imza anındaki temsilci)", bicim: "para" as const, genislik: 28 },
        /* Hedef sütunları yalnızca hedef hesaplanabilen dönemde var:
           boş bir sütun, hedefin konmadığını değil tutturulmadığını
           düşündürürdü. */
        ...(model.hedefDonemUygun
          ? [
              { baslik: "Hedef", bicim: "para" as const, genislik: 16 },
              { baslik: "Gerçekleşme", bicim: "yuzde" as const, genislik: 14 },
            ]
          : []),
        { baslik: "Prim (tahakkuk)", bicim: "para" as const, genislik: 17 },
        { baslik: "Prim (ödenen)", bicim: "para" as const, genislik: 16 },
      ],
      satirlar: model.satis.map((s) => [
        s.ad, s.unvan, s.departman, s.talep, s.kazanilan, s.talepKazanilan,
        s.donusum === null ? null : s.donusum / 100,
        s.sozlesmeAdet, lira(s.sozlesmeTutari),
        ...(model.hedefDonemUygun
          ? [s.hedef === null ? null : lira(s.hedef), s.hedefGerceklesme === null ? null : s.hedefGerceklesme / 100]
          : []),
        lira(s.primTahakkuk), lira(s.primOdenen),
      ]),
    },
    {
      ad: "Operasyon performansı",
      sutunlar: [
        { baslik: "Personel", genislik: 26 },
        { baslik: "Unvan", genislik: 20 },
        { baslik: "Departman", genislik: 18 },
        { baslik: "Devam eden iş (bugün)", bicim: "sayi" as const, genislik: 18 },
        { baslik: "Tamamlanan (teslim tarihi)", bicim: "sayi" as const, genislik: 22 },
        { baslik: "Termini geçmiş (bugün)", bicim: "sayi" as const, genislik: 19 },
        { baslik: "Ortalama süre (gün)", bicim: "sayi" as const, genislik: 18 },
        { baslik: "Prim (tahakkuk)", bicim: "para" as const, genislik: 17 },
        { baslik: "Prim (ödenen)", bicim: "para" as const, genislik: 16 },
      ],
      satirlar: model.operasyon.map((o) => [
        o.ad, o.unvan, o.departman, o.aktifIs, o.tamamlanan, o.geciken,
        o.ortSureGun, lira(o.primTahakkuk), lira(o.primOdenen),
      ]),
    },
  ];
}
