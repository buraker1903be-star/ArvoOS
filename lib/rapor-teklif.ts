import { aralikYuklemi, gunAnahtari, type Donem } from "@/lib/rapor-donemi";
import { etkinTeklifDurumu, TEKLIF_DURUM_ADI, type TeklifDurumu } from "@/lib/teklif-durumu";
import type { Hucre } from "@/lib/xlsx";

/*
  TEKLİF VE SÖZLEŞME — KARAR (RPR-07).

  İKİ TUZAK BURADA TOPLANIYOR:

  1. TEKLİFİN DURUMU `status` SÜTUNUNDA DEĞİL. Canlıdaki tetikleyici
     kabul/ret/süresi geçmiş teklifi 'archived' yapıp gerçek durumu
     `archive_reason`a yazıyor; `status = 'accepted'` arayan sorgu
     hiçbir satır bulmaz ve hata vermez (lib/teklif-durumu.ts).

  2. REVİZYONLAR AYNI SÜRECİN PARÇASI. `root_proposal_id` zinciri
     tutuyor; ham satır saymak bir ticari süreci üç teklif gibi
     gösterir, dönüşümü üçte bire indirir ve "ortalama teklif tutarı"nı
     da bozar (docs/RAPORLAMA-ASAMA-1.md §3.1).

  SÜRECİN DURUMU: dönemde gönderilen revizyonlardan biri kabul edildiyse
  süreç KABUL. Kabul edilen revizyon sonradan bir düzeltmeyle "superseded"
  olabiliyor; yalnızca son revizyona bakmak kabul edilmiş bir satışı
  "yanıt bekliyor" göstermek olurdu. Kabul yoksa durum dönemde EN SON
  gönderilen revizyondan okunuyor (10.12.2026: dönemleme, tutar ve kabul
  Satış Analitiği RPR-01 ile aynı kural; ayrıntı teklifModeli içinde).

  SÖZLEŞME TARAFI BİR AKIŞ VE BİR DURUM TAŞIYOR: dönemde gönderilen /
  imzalanan sayıları akış; "imza bekleyen" ise ŞU ANKİ durum ve
  dönemden bağımsız — bekleyen bir imzayı dönem süzgecinin arkasına
  saklamak, raporun en çok işe yarayan satırını gizlemek olurdu.
*/

export type TeklifSatiri = {
  id: string;
  proposal_no: string;
  title: string;
  root_proposal_id: string | null;
  revision_no: number;
  amount: number;
  status: string;
  archive_reason: string | null;
  sent_at: string | null;
  responded_at: string | null;
  customer_responded_at: string | null;
  opportunity_id: string;
  /** Hiç gönderilmemiş kabulü dönemlemek için (yanıt tarihi de yoksa). */
  created_at?: string | null;
};

export type TeklifSozlesmesi = {
  id: string;
  contract_no: string;
  title: string;
  amount: number;
  status: string;
  sent_at: string | null;
  signed_at: string | null;
  created_at: string;
  first_viewed_at: string | null;
  view_count: number;
  opportunity_id: string | null;
};

/** Teklif durumu; "revised" = dönemde gönderilen revizyon sonradan yenisiyle değiştirildi. */
export type DurumAnahtari = TeklifDurumu | "revised";
export const DURUM_ADI: Record<DurumAnahtari, string> = { ...TEKLIF_DURUM_ADI, revised: "Revize edildi" };

export type DurumPayi = { durum: DurumAnahtari; ad: string; adet: number; tutar: number; pay: number | null };
export type BekleyenImza = {
  id: string;
  no: string;
  musteri: string;
  baslik: string;
  tutar: number;
  gonderimGun: string | null;
  beklemeGun: number | null;
  goruldu: boolean;
  goruntuleme: number;
};

export type TeklifModeli = {
  /** Dönemde müşteriye gönderilen teklif SÜRECİ sayısı (RPR-01 ile aynı kural). */
  surecAdet: number;
  surecTutar: number;
  /** Dönemde gönderilen revizyon (teklif satırı) sayısı; süreçlere birleşmeden önce. */
  gonderilenRevizyon: number;
  kabul: number;
  kabulTutar: number;
  red: number;
  sureGecti: number;
  yanitBekleyen: number;
  /** Kabul / gönderilen süreç; süreç yoksa null. */
  donusum: number | null;
  /** Kabul ya da retle yanıtlanan süreçlerde gönderimden yanıta ortalama gün. */
  ortYanitGun: number | null;
  /** Ortalamaya giren yanıt (örnek) sayısı. */
  yanitOlculen: number;
  /** Kabul ya da ret var ama yanıt tarihi yok: ortalamaya girmiyor, sayılıyor. */
  yanitTarihsiz: number;
  /** Önceki dönemde gönderilip bu dönemde kabul edilen süreç: GÖNDERİM dönemine sayılır. */
  oncekiGonderimKabul: number;
  /** Hiçbir revizyonu gönderilmemiş ama kabul edilmiş süreç (oluşturma tarihi dönemde): orana girmez. */
  gonderimsizKabul: number;
  /** Kararı müşterinin kendisi verdiği süreç sayısı. */
  musteriKarari: number;
  revizeSurec: number;
  /** Süreç başına ortalama revizyon sayısı (1 = hiç revize edilmemiş). */
  ortRevizyon: number | null;
  dagilim: DurumPayi[];
  /* --- Sözleşme --- */
  gonderilenSozlesme: number;
  gonderilenSozlesmeTutar: number;
  imzalananSozlesme: number;
  imzalananTutar: number;
  /** İmzalı ama imza tarihi boş: oluşturma tarihiyle dönemlendi (RPR-01 ile aynı). */
  imzaTarihsiz: number;
  imzaTarihsizTutar: number;
  /** Gönderimden imzaya ortalama gün. */
  ortImzaGun: number | null;
  /** İmza süresine giren sözleşme sayısı (gönderim ve imza tarihi ikisi de dolu). */
  imzaOlculen: number;
  /** ŞU AN imza bekleyen sözleşmeler — dönemden bağımsız; ekran ve Excel için ilk 20. */
  bekleyenler: BekleyenImza[];
  /** İmza bekleyenlerin TAMAMI (liste 20 ile sınırlı, sayı değil). */
  bekleyenAdet: number;
  bekleyenTutar: number;
  /** İmza bekleyen ama gönderim tarihi boş: bekleme süresi hesaplanamıyor. */
  bekleyenGonderimsiz: number;
  /** İmzalı, henüz tamamlanmamış sözleşme (bugün). */
  aktifAdet: number;
  aktifTutar: number;
};

const gunFarki = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const ortalama = (degerler: number[]) =>
  degerler.length ? Math.round((degerler.reduce((t, d) => t + d, 0) / degerler.length) * 10) / 10 : null;

const payi = (deger: number, taban: number) => (taban ? (deger / taban) * 100 : null);

/** Süreç kimliği: kök teklif, yoksa kendi kimliği. */
const kok = (t: TeklifSatiri) => t.root_proposal_id ?? t.id;
const durumu = (t: TeklifSatiri) => etkinTeklifDurumu(t.status, t.archive_reason);
const yanitAni = (t: TeklifSatiri) => t.responded_at ?? t.customer_responded_at ?? null;

type Surec = {
  /** Dönemde gönderilen revizyonlar. */
  donemdeki: TeklifSatiri[];
  /** Esas revizyon: dönemde EN SON gönderilen. Tutar buradan. */
  esas: TeklifSatiri;
  durum: DurumAnahtari;
  /** Kararı taşıyan revizyon (kabulde kabul edilen, retde esas); yoksa null. */
  karar: TeklifSatiri | null;
  zincirUzunlugu: number;
};

export function teklifModeli({
  donem,
  bugun,
  teklifler,
  sozlesmeler,
  musteriAdi,
}: {
  donem: Donem;
  bugun: string;
  teklifler: readonly TeklifSatiri[];
  sozlesmeler: readonly TeklifSozlesmesi[];
  musteriAdi: ReadonlyMap<string, string>;
}): TeklifModeli {
  const aralikta = aralikYuklemi(donem);

  // --- Zincirleri kur ---
  const gruplar = new Map<string, TeklifSatiri[]>();
  for (const t of teklifler) {
    const anahtar = kok(t);
    const liste = gruplar.get(anahtar);
    if (liste) liste.push(t);
    else gruplar.set(anahtar, [t]);
  }

  /*
    DÖNEMİN SÜREÇLERİ (10.12.2026, RPR-01 ile aynı kural): zincirin en az
    bir revizyonu dönemde müşteriye GÖNDERİLMİŞSE süreç bu dönemde bir
    kez sayılır. Esas revizyon dönemde EN SON gönderilen: tutar ondan.
    Kabul, dönemde gönderilen revizyonlardan herhangi biri kabul
    edildiyse; değilse durum esas revizyondan.

    Eskiden süreç zincirin GENEL son gönderimine göre dönemleniyordu:
    Ekim'de gönderilip Kasım'da revize edilen teklif Ekim raporunda hiç
    görünmüyordu, Satış Analitiği (RPR-01) ise onu Ekim'de sayıyordu;
    aynı dönem için iki rapor farklı teklif adedi ve kabul oranı
    veriyordu. Taslak (gönderilmemiş) kayıt hiçbir dönemde süreç
    sayılmıyor: "verilen teklif" paydasını şişirirdi.
  */
  const surecler: Surec[] = [];
  let gonderilenRevizyon = 0;
  let oncekiGonderimKabul = 0;
  let gonderimsizKabul = 0;
  for (const rows of gruplar.values()) {
    const sirali = [...rows].sort((a, b) => a.revision_no - b.revision_no);
    const donemdeki = sirali.filter((r) => r.sent_at && aralikta(r.sent_at));
    const kabulEdilen = sirali.find((r) => durumu(r) === "accepted") ?? null;
    if (!donemdeki.length) {
      /* DÖNEMLER ARASI KABUL: önceki dönemde gönderilip bu dönemde kabul
         edilen süreç bu dönemin oranına GİRMEZ; gönderildiği dönemin
         kabulüdür. Burada yalnızca sayılıyor, ekranda kuralıyla yazılı. */
      if (kabulEdilen?.sent_at && gunAnahtari(kabulEdilen.sent_at) < donem.startKey && aralikta(yanitAni(kabulEdilen))) oncekiGonderimKabul += 1;
      /* Hiç gönderilmemiş ama kabul edilmiş (eski veri, elle işaretleme):
         gönderim tarihi uydurulmuyor; oluşturma tarihi dönemdeyse sayılıyor. */
      if (kabulEdilen && !sirali.some((r) => r.sent_at) && aralikta(yanitAni(kabulEdilen) ?? kabulEdilen.created_at ?? null)) gonderimsizKabul += 1;
      continue;
    }
    gonderilenRevizyon += donemdeki.length;
    /* Sıra `sent_at` ile, eşitlikte revizyon numarası: satırların geliş
       sırasına güvenilemez. */
    const esas = donemdeki.reduce((en, r) => (r.sent_at! > en.sent_at! || (r.sent_at === en.sent_at && r.revision_no > en.revision_no) ? r : en));
    const donemdeKabul = donemdeki.find((r) => durumu(r) === "accepted") ?? null;
    const esasDurum = durumu(esas);
    const durum: DurumAnahtari = donemdeKabul ? "accepted"
      /* Dönemde gönderilen revizyon sonradan yenisiyle değiştirildi
         (archive_reason = superseded): "Arşivlendi" değil, "Revize edildi". */
      : esas.archive_reason === "superseded" ? "revised"
      : esasDurum;
    surecler.push({
      donemdeki,
      esas,
      durum,
      karar: donemdeKabul ?? (esasDurum === "rejected" ? esas : null),
      zincirUzunlugu: sirali.length,
    });
  }

  const dagilimHaritasi = new Map<DurumAnahtari, { adet: number; tutar: number }>();
  let kabul = 0;
  let kabulTutar = 0;
  let red = 0;
  let sureGecti = 0;
  let yanitBekleyen = 0;
  let musteriKarari = 0;
  let revizeSurec = 0;
  let yanitTarihsiz = 0;
  const yanitGunleri: number[] = [];
  let revizyonToplami = 0;

  for (const s of surecler) {
    const tutar = Number(s.esas.amount);
    const mevcut = dagilimHaritasi.get(s.durum) ?? { adet: 0, tutar: 0 };
    dagilimHaritasi.set(s.durum, { adet: mevcut.adet + 1, tutar: mevcut.tutar + tutar });
    if (s.durum === "accepted") { kabul += 1; kabulTutar += tutar; }
    else if (s.durum === "rejected") red += 1;
    else if (s.durum === "expired") sureGecti += 1;
    else if (s.durum === "sent") yanitBekleyen += 1;
    if (s.donemdeki.some((r) => r.customer_responded_at)) musteriKarari += 1;
    if (s.zincirUzunlugu > 1) revizeSurec += 1;
    revizyonToplami += s.zincirUzunlugu;
    /*
      YANIT SÜRESİ (10.12.2026): yalnız KABUL ya da RET. Başlangıç kararı
      taşıyan revizyonun KENDİ gönderimi (ilk gönderimden ölçmek araya
      giren revizyonların süresini müşteriye yazardı), bitiş o revizyonun
      yanıt anı (panel kararı responded_at, müşteri kararı
      customer_responded_at). Süresi dolan teklif yanıt değil (tetikleyici
      geçerlilik bitince yazıyor), elle arşiv de değil: ortalamaya
      girmiyorlar. Kabul/ret var ama yanıt tarihi boşsa süre UYDURULMUYOR,
      `yanitTarihsiz` olarak sayılıyor. Eskiden ekranda "Yanıtlanan 12"
      ile "Yanıtlanan teklif yok" aynı kartta yan yana yazıyordu.
    */
    if (s.karar) {
      const an = yanitAni(s.karar);
      if (an && s.karar.sent_at) yanitGunleri.push(Math.max(0, gunFarki(gunAnahtari(s.karar.sent_at), gunAnahtari(an))));
      else yanitTarihsiz += 1;
    }
  }

  const surecAdet = surecler.length;
  const surecTutar = surecler.reduce((t, s) => t + Number(s.esas.amount), 0);

  const dagilim: DurumPayi[] = [...dagilimHaritasi.entries()]
    .map(([durum, v]) => ({ durum, ad: DURUM_ADI[durum], ...v, pay: payi(v.adet, surecAdet) }))
    .sort((a, b) => b.adet - a.adet || a.ad.localeCompare(b.ad, "tr"));

  // --- Sözleşme akışı ---
  const gonderilenler = sozlesmeler.filter((c) => c.sent_at && aralikta(c.sent_at));
  /* İMZA GÜNÜ signed_at; boşsa created_at — Satış Analitiği (RPR-01) ile
     aynı küme. Boş imza tarihi ayrıca sayılıyor ve ekranda yazıyor. */
  const imzalananlar = sozlesmeler.filter((c) => ["signed", "completed"].includes(c.status) && aralikta(c.signed_at ?? c.created_at));
  const imzaGunleri = imzalananlar
    .filter((c) => c.sent_at && c.signed_at)
    .map((c) => Math.max(0, gunFarki(gunAnahtari(c.sent_at!), gunAnahtari(c.signed_at!))));

  /* İMZA BEKLEYEN ŞU ANKİ DURUM, dönem süzgecinden geçmiyor: iki ay
     önce gönderilip hâlâ imzalanmamış bir sözleşme bu ayın raporunda
     da görünmeli. */
  const bekleyenler: BekleyenImza[] = sozlesmeler
    .filter((c) => c.status === "sent")
    .map((c) => {
      const gonderimGun = c.sent_at ? gunAnahtari(c.sent_at) : null;
      return {
        id: c.id,
        no: c.contract_no,
        musteri: (c.opportunity_id ? musteriAdi.get(c.opportunity_id) : null) ?? "—",
        baslik: c.title,
        tutar: Number(c.amount),
        gonderimGun,
        beklemeGun: gonderimGun ? Math.max(0, gunFarki(gonderimGun, bugun)) : null,
        /* "Müşteri açtı mı" gerçek veri (first_viewed_at, view_count)
           ve kararı değiştiriyor: açılmamış bir sözleşme için
           hatırlatma, açılıp imzalanmamış için telefon gerekir. */
        goruldu: Boolean(c.first_viewed_at),
        goruntuleme: Number(c.view_count ?? 0),
      };
    })
    /* Eskiden bekleme ve tutar eşitse sıra veritabanına kalıyordu;
       ilk 20'nin sınırında ekran ile Excel farklı sözleşme
       gösterebiliyordu. Kimlik son eşitlik bozucu. */
    .sort((a, b) => (b.beklemeGun ?? -1) - (a.beklemeGun ?? -1) || b.tutar - a.tutar || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const aktifler = sozlesmeler.filter((c) => c.status === "signed");

  return {
    surecAdet,
    surecTutar,
    gonderilenRevizyon,
    kabul,
    kabulTutar,
    red,
    sureGecti,
    yanitBekleyen,
    donusum: surecAdet ? (kabul / surecAdet) * 100 : null,
    ortYanitGun: ortalama(yanitGunleri),
    yanitOlculen: yanitGunleri.length,
    yanitTarihsiz,
    oncekiGonderimKabul,
    gonderimsizKabul,
    musteriKarari,
    revizeSurec,
    ortRevizyon: surecAdet ? Math.round((revizyonToplami / surecAdet) * 10) / 10 : null,
    dagilim,
    gonderilenSozlesme: gonderilenler.length,
    gonderilenSozlesmeTutar: gonderilenler.reduce((t, c) => t + Number(c.amount), 0),
    imzalananSozlesme: imzalananlar.length,
    imzalananTutar: imzalananlar.reduce((t, c) => t + Number(c.amount), 0),
    imzaTarihsiz: imzalananlar.filter((c) => !c.signed_at).length,
    imzaTarihsizTutar: imzalananlar.filter((c) => !c.signed_at).reduce((t, c) => t + Number(c.amount), 0),
    ortImzaGun: ortalama(imzaGunleri),
    imzaOlculen: imzaGunleri.length,
    bekleyenler: bekleyenler.slice(0, 20),
    bekleyenAdet: bekleyenler.length,
    bekleyenTutar: bekleyenler.reduce((t, b) => t + b.tutar, 0),
    bekleyenGonderimsiz: bekleyenler.filter((b) => b.gonderimGun === null).length,
    aktifAdet: aktifler.length,
    aktifTutar: aktifler.reduce((t, c) => t + Number(c.amount), 0),
  };
}

/* ---------- Excel ---------- */
const lira = (kurus: number) => kurus / 100;
const para = (kurus: number) => ({ deger: lira(kurus), bicim: "para" as const });
const sayi = (deger: number) => ({ deger, bicim: "sayi" as const });
const oran = (yuzde: number | null) => ({ deger: yuzde === null ? null : yuzde / 100, bicim: "yuzde" as const });

/*
  EXCEL (10.12.2026): sekme sırası ekranı izliyor — Özet (dört kart ve
  kapsamları) → Teklif durumları → Sözleşme akışı → İmza bekleyenler.
  Etiketler kapsamı ve esas tarihi söylüyor. Veri kapsamı değişmedi:
  imza bekleyen listesi ilk 20 (ekrandaki "Tümünü gör" ile aynı küme).
*/
export function teklifSayfalari({ model, donemEtiket }: { model: TeklifModeli; donemEtiket: string }) {
  const sayiVeya = (d: number | null) => (d === null ? null : sayi(d));
  return [
    {
      ad: "Özet",
      sutunlar: [{ baslik: "Ölçüt", genislik: 62 }, { baslik: "Değer", genislik: 18 }],
      satirlar: [
        ["Dönem", donemEtiket],
        ["Gönderilen teklif süreci (dönemde gönderilen, revizyonlar tek süreç)", sayi(model.surecAdet)],
        ["Gönderilen teklif tutarı (dönemde en son gönderilen revizyon)", para(model.surecTutar)],
        ["Dönemde gönderilen revizyon (birleştirilmeden önce)", sayi(model.gonderilenRevizyon)],
        ["Kabul edilen süreç", sayi(model.kabul)],
        ["Kabul edilen tutar", para(model.kabulTutar)],
        ["Reddedilen", sayi(model.red)],
        ["Süresi geçen", sayi(model.sureGecti)],
        ["Hâlâ yanıt bekleyen", sayi(model.yanitBekleyen)],
        ["Teklif kabul oranı (kabul ÷ gönderilen süreç)", oran(model.donusum)],
        ["Önceki dönemde gönderilip bu dönemde kabul edilen (gönderim dönemine sayılır)", sayi(model.oncekiGonderimKabul)],
        ["Gönderim tarihi olmayan kabul (orana girmez)", sayi(model.gonderimsizKabul)],
        ["Ortalama teklif yanıt süresi (gün, gönderim → kabul/ret)", sayiVeya(model.ortYanitGun)],
        ["Yanıt süresi ölçülen süreç", sayi(model.yanitOlculen)],
        ["Yanıt tarihi olmayan kabul/ret (ortalamaya girmez)", sayi(model.yanitTarihsiz)],
        ["Kararı müşterinin verdiği süreç", sayi(model.musteriKarari)],
        ["Revize edilen süreç", sayi(model.revizeSurec)],
        ["Süreç başına ortalama revizyon", sayiVeya(model.ortRevizyon)],
        ["Dönemde gönderilen sözleşme (gönderim tarihi)", sayi(model.gonderilenSozlesme)],
        ["Dönemde gönderilen sözleşme tutarı", para(model.gonderilenSozlesmeTutar)],
        ["Dönemde imzalanan sözleşme (imza tarihi)", sayi(model.imzalananSozlesme)],
        ["Dönemde imzalanan sözleşme tutarı", para(model.imzalananTutar)],
        ["İmza tarihi boş, oluşturma tarihiyle sayılan", sayi(model.imzaTarihsiz)],
        ["İmza tarihi boş, oluşturma tarihiyle sayılan tutar", para(model.imzaTarihsizTutar)],
        ["Ortalama imza süresi (gün, gönderim → imza)", sayiVeya(model.ortImzaGun)],
        ["İmza süresi ölçülen sözleşme", sayi(model.imzaOlculen)],
        ["Güncel imza bekleyen sözleşme (bugün, dönemden bağımsız)", sayi(model.bekleyenAdet)],
        ["Güncel imza bekleyen sözleşme tutarı", para(model.bekleyenTutar)],
        ["İmza bekleyen, gönderim tarihi olmayan", sayi(model.bekleyenGonderimsiz)],
        ["İmzalı, tamamlanmamış sözleşme (bugün)", sayi(model.aktifAdet)],
        ["İmzalı, tamamlanmamış sözleşme tutarı", para(model.aktifTutar)],
      ] as Hucre[][],
    },
    {
      ad: "Teklif durumları",
      sutunlar: [
        { baslik: "Durum", genislik: 22 },
        { baslik: "Süreç", bicim: "sayi" as const, genislik: 10 },
        { baslik: "Tutar", bicim: "para" as const, genislik: 18 },
        { baslik: "Pay (süreç adedine göre)", bicim: "yuzde" as const, genislik: 24 },
      ],
      satirlar: model.dagilim.map((d) => [d.ad, d.adet, lira(d.tutar), d.pay === null ? null : d.pay / 100]),
    },
    {
      ad: "Sözleşme akışı",
      sutunlar: [
        { baslik: "Satır", genislik: 34 },
        { baslik: "Kapsam", genislik: 16 },
        { baslik: "Esas tarih", genislik: 22 },
        { baslik: "Adet", bicim: "sayi" as const, genislik: 10 },
        { baslik: "Tutar", bicim: "para" as const, genislik: 18 },
        { baslik: "Ortalama (gün)", bicim: "sayi" as const, genislik: 14 },
      ],
      satirlar: [
        ["Dönemde gönderilen", "Seçili dönem", "Gönderim tarihi", model.gonderilenSozlesme, lira(model.gonderilenSozlesmeTutar), null],
        ["Dönemde imzalanan", "Seçili dönem", "İmza tarihi", model.imzalananSozlesme, lira(model.imzalananTutar), null],
        ["İmza süresi (gönderim → imza)", "Seçili dönem", "Gönderim ve imza", model.imzaOlculen, null, model.ortImzaGun],
        ["Güncel imza bekleyen", "Bugün", "—", model.bekleyenAdet, lira(model.bekleyenTutar), null],
        ["İmzalı, tamamlanmamış", "Bugün", "—", model.aktifAdet, lira(model.aktifTutar), null],
      ] as Hucre[][],
    },
    {
      ad: "İmza bekleyenler",
      sutunlar: [
        { baslik: "Sözleşme no", genislik: 18 },
        { baslik: "Müşteri", genislik: 26 },
        { baslik: "Konu", genislik: 32 },
        { baslik: "Tutar", bicim: "para" as const, genislik: 18 },
        { baslik: "Gönderim", bicim: "tarih" as const, genislik: 14 },
        { baslik: "Bekleme (gün)", bicim: "sayi" as const, genislik: 14 },
        { baslik: "Müşteri açtı mı", genislik: 16 },
      ],
      satirlar: model.bekleyenler.map((b) => [
        b.no, b.musteri, b.baslik, lira(b.tutar), b.gonderimGun ?? "Gönderim tarihi yok", b.beklemeGun,
        b.goruldu ? `Evet (${b.goruntuleme} görüntüleme)` : "Hayır",
      ]),
    },
  ];
}
