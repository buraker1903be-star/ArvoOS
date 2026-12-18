import { imzaDonemde, imzaEksikSatirlari, type ImzaEksik } from "@/lib/imza-olcutu";
import { AYLAR, aralikYuklemi, gunAnahtari, type Donem } from "@/lib/rapor-donemi";
import { monthStartKey } from "@/lib/istanbul-date";
import { kazanildi, nitelikliAday, teklifeGecti, temasKuruldu } from "@/lib/talep-asamalari";
import { gruplamaAnahtari } from "@/lib/metin-anahtari";
import type { Hucre } from "@/lib/xlsx";

/*
  CRM VE MÜŞTERİ ANALİTİĞİ — KARAR (RPR-02).

  AŞAMA KÜMELERİ KODA YAZILMIYOR. `crm_opportunities.stage` kısıtı on
  sekiz değere izin veriyor ve akademik kurumlar ayrıntılı olanları
  kullanıyor (`academic_review`, `proposal_ready`, `work_opened`…).
  Huni kararı `lib/talep-asamalari.ts`'teki eşlemeden geliyor; elle
  sayılan bir aşama listesi o kurumlarda ilerlemiş talepleri
  "ulaşılamamış" sayardı (24.10.2026'da kokpitte tam bu bulundu).

  MÜŞTERİ KİMLİĞİ: `account_parties.id` (sözleşmedeki `party_id`)
  gerçek kimlik; `crm_opportunities.customer_name` SERBEST METİN ve
  aynı müşteri farklı yazımlarla girilebiliyor. Tekrar satış analizi
  `party_id` üzerinden yapılıyor; cari kaydı olmayan sözleşme
  adından türetilmiş bir anahtara düşüyor ve bu kaydın SAYISI
  raporda yazıyor — sessizce ada güvenmek, aynı müşteriyi iki
  müşteri gibi gösterip "tekrar eden müşteri" oranını olduğundan
  küçük yazardı.

  TEKRAR EDEN MÜŞTERİ ÖMÜR BOYU BAKILARAK belirleniyor: dönemde
  sözleşme imzalayan bir müşterinin DAHA ÖNCE imzalanmış sözleşmesi
  varsa tekrar eden. Yalnızca dönem içine bakmak, iki yıllık bir
  müşteriyi "yeni" göstermek olurdu.
*/

export type CrmTalebi = {
  id: string;
  stage: string;
  source: string | null;
  lost_reason: string | null;
  estimated_value: number;
  created_at: string;
  updated_at: string;
};

export type CrmSozlesmesi = {
  id: string;
  opportunity_id: string | null;
  party_id: string | null;
  amount: number;
  status: string;
  signed_at: string | null;
  created_at: string;
};

/** Talebin teklifleri: kayıp tarihinin doğrulanabildiği tek kaynak. */
export type CrmTeklifKarari = {
  opportunity_id: string;
  status: string;
  archive_reason: string | null;
  customer_responded_at: string | null;
  created_at: string;
};

export type KaynakSatiri = {
  ad: string;
  adet: number;
  kazanilan: number;
  /** Kazanılan / adet; adet 0 olamaz (grup ondan doğuyor). */
  donusum: number;
  tahminiDeger: number;
  pay: number | null;
};
export type SebepSatiri = { ad: string; adet: number; pay: number | null };
export type MusteriSatiri = {
  anahtar: string;
  ad: string;
  cariId: string | null;
  sozlesmeAdet: number;
  tutar: number;
  ilkIs: string;
  sonIs: string;
};
export type AyKazanimi = { ay: string; etiket: string; talep: number; kazanilan: number };

export type CrmModeli = {
  /** İmza tarihi eksik imzalı sözleşmeler (dönem ölçütlerinin DIŞINDA; tüm para birimleri). Sayfa verisi doldurur. */
  imzaEksik?: ImzaEksik;
  yeniTalep: number;
  yeniTalepDegeri: number;
  temas: number;
  nitelikli: number;
  /** Talebin AŞAMASI Teklif ve sonrası (huni basamağı). */
  teklifli: number;
  /**
   * Yönetici Kokpiti'nin "Teklif" kapsamı: nitelikli yeni talep içinde geçerli
   * teklif kaydı ya da imzalı sözleşmesi olan. Teklif kayıtları verilmediyse null.
   */
  teklifKaydiOlan: number | null;
  kazanilan: number;
  /** Kayıp tarihi doğrulanan (müşteri reddi) ve o tarihi dönemde olan talep. */
  kayip: number;
  /**
   * Aşaması "Kaybedildi" olup kayıp tarihi DOĞRULANAMAYAN ve dönemde
   * kaybedilmiş OLABİLECEK talep (dönem bitmeden açılmış, dönem başladıktan
   * sonra güncellenmiş). Hiçbir aya yazılmıyor; sayısı ekranda.
   */
  kayipTarihsiz: number;
  /** Kazanılan / yeni talep; talep yoksa null. */
  donusum: number | null;
  kaynaklar: KaynakSatiri[];
  kaynakBelirtilmemis: number;
  kayipSebepleri: SebepSatiri[];
  /** Dönemde ilk kez sözleşme imzalayan müşteri. */
  yeniMusteri: number;
  /** Dönemde imzalayan ama daha önce de sözleşmesi olan müşteri. */
  tekrarEden: number;
  /** Tekrar eden / dönemde imzalayan; imzalayan yoksa null. */
  tekrarOrani: number | null;
  enDegerli: MusteriSatiri[];
  /** Ömür boyu müşteri başına ortalama sözleşme tutarı. */
  musteriBasina: number;
  /** Ömür boyu imzalı sözleşmesi olan müşteri (ortalamanın paydası). */
  musteriSayisi: number;
  /** Ömür boyu imzalı sözleşme toplamı (ortalamanın payı). */
  musteriToplam: number;
  /** Cari kaydı olmayan imzalı sözleşme: kimlik addan türetildi. */
  kimliksizSozlesme: number;
  aylik: AyKazanimi[];
  /**
   * Aşaması kazanılmış olup imza tarihli sözleşmesi OLMAYAN ve serinin
   * altı ayına düşebilecek talep. Aylık seriye yazılmıyor; sayısı ekranda.
   */
  kazanimTarihsiz: number;
  /** Seçili dönemde İLK İMZASI atılan kazanılmış talep (açılış tarihinden bağımsız; kokpitin dönem kazanımıyla aynı). */
  donemKazanim: number;
};

const BELIRTILMEMIS = "Belirtilmemiş";
const IMZALI = new Set(["signed", "completed"]);

const payi = (deger: number, taban: number) => (taban ? (deger / taban) * 100 : null);

/*
  Serbest metin (müşteri adı, kaynak, kayıp sebebi) → gruplama
  anahtarı; kural ortak (lib/metin-anahtari.ts).
*/
export const musteriAnahtari = gruplamaAnahtari;

/*
  GEÇİŞ TARİHLERİ (10.12.2026, Faz 19). Eskiden aylık kazanım ve dönemsel
  kayıp talebin `updated_at`'ine bakıyordu: kazanılmış bir talebin notu,
  telefonu ya da cari adı sonradan düzenlenince (cari adı tetikleyiciyle
  talebe de yansıyor) kazanım ve kayıp düzenlemenin ayına KAYIYORDU.
  Aşama geçmişi tutan bir tablo yok; `activity_logs` istemciden yazılabilen,
  hatası yutulan bir günlük ve imza/müşteri yanıtı işlevleri oraya hiç
  yazmıyor. Doğrulanabilen iki an var, ikisi de tetikleyiciyle korunuyor:

  - KAZANIM = talebin imzalı sözleşmelerinin EN ERKEN `signed_at`'i. Bu
    sütunu yalnızca imza işlevleri yazar (private.arvo_guard_contract_signature).
    Aynı talebe sonradan imzalanan dönemsel sözleşmeler talebi yeniden
    kazandırmaz; talep ilk imzada kazanıldı.
  - KAYIP = müşterinin teklifi reddettiği an (`customer_responded_at`;
    istemci değiştiremez, private.arvo_freeze_accepted_proposal). Aynı işlev
    talebi "Kaybedildi"ye alıyor.

  Panelden elle "Kaybedildi"/"Kazanıldı"ya alınan talebin geçiş anı hiçbir
  korumalı yerde yok: tarih TAHMİN EDİLMİYOR, talep hiçbir aya yazılmıyor ve
  sayısı ayrıca gösteriliyor.
*/

/** Talep → kazanım anı: imzalı sözleşmelerin en erkeni (imza tarihi boşsa yok). */
export function kazanimTarihleri(sozlesmeler: readonly Pick<CrmSozlesmesi, "status" | "opportunity_id" | "signed_at">[]): Map<string, string> {
  const harita = new Map<string, string>();
  for (const c of sozlesmeler) {
    if (!IMZALI.has(c.status) || !c.opportunity_id || !c.signed_at) continue;
    const mevcut = harita.get(c.opportunity_id);
    if (!mevcut || Date.parse(c.signed_at) < Date.parse(mevcut)) harita.set(c.opportunity_id, c.signed_at);
  }
  return harita;
}

const REDDEDILDI = (t: CrmTeklifKarari) => t.status === "rejected" || (t.status === "archived" && t.archive_reason === "rejected");

/**
 * Talep → doğrulanmış kayıp anı: müşterinin SON reddi. O retten sonra talebe
 * yeni teklif açıldıysa talep yeniden canlanmış demektir; bugünkü kaybın anı
 * artık o ret değil, bilinmiyor → haritaya girmez.
 */
export function kayipTarihleri(teklifler: readonly CrmTeklifKarari[]): Map<string, string> {
  const sonRet = new Map<string, string>();
  for (const t of teklifler) {
    if (!REDDEDILDI(t) || !t.customer_responded_at) continue;
    const mevcut = sonRet.get(t.opportunity_id);
    if (!mevcut || Date.parse(t.customer_responded_at) > Date.parse(mevcut)) sonRet.set(t.opportunity_id, t.customer_responded_at);
  }
  for (const t of teklifler) {
    const ret = sonRet.get(t.opportunity_id);
    if (ret && Date.parse(t.created_at) > Date.parse(ret)) sonRet.delete(t.opportunity_id);
  }
  return sonRet;
}

export function crmModeli({
  donem,
  talepler,
  sozlesmeler,
  musteriAdi,
  cariAdi,
  teklifKayitli,
  kayipTarihi,
  aySayisi = 6,
}: {
  donem: Donem;
  talepler: readonly CrmTalebi[];
  /** Ömür boyu imzalı sözleşmeler: tekrar satış ancak böyle bilinir. */
  sozlesmeler: readonly CrmSozlesmesi[];
  /** Talep kimliği → müşteri adı (serbest metin). */
  musteriAdi: ReadonlyMap<string, string>;
  /** Cari kimliği → cari adı (gerçek kimlik). */
  cariAdi: ReadonlyMap<string, string>;
  /** Geçerli (yerine yenisi gelmemiş) teklifi olan talep kimlikleri. */
  teklifKayitli?: ReadonlySet<string>;
  /** Talep → doğrulanmış kayıp anı (`kayipTarihleri`). Verilmeyen talebin kaybı tarihsiz sayılır. */
  kayipTarihi: ReadonlyMap<string, string>;
  aySayisi?: number;
}): CrmModeli {
  const aralikta = aralikYuklemi(donem);

  // --- Huni: dönemde açılan talepler ---
  const yeniler = talepler.filter((t) => aralikta(t.created_at));
  const temas = yeniler.filter((t) => temasKuruldu(t.stage)).length;
  const nitelikli = yeniler.filter((t) => nitelikliAday(t.stage)).length;
  const teklifli = yeniler.filter((t) => teklifeGecti(t.stage)).length;
  const kazanilan = yeniler.filter((t) => kazanildi(t.stage)).length;
  /*
    İKİ "TEKLİF" SAYISI (10.12.2026, kurum sahibinin sorusu: CRM hunisinde
    "Teklife geçen 2", kokpitte "Teklif 4"). İkisi de doğru, kapsamları farklı:
    huni talebin AŞAMASINA bakıyor; kokpit (lib/rapor-kokpit.ts → huniTeklif)
    nitelikli talepler içinde geçerli teklif KAYDI ya da imzalı sözleşmesi
    olanları sayıyor. Aşaması "Ön inceleme"de kalmış ama teklifi gönderilmiş
    talep ikincisine girer, birincisine girmez. Huni hesabı değişmedi; kokpit
    kapsamı burada da sayılıyor ki ekran farkı rakamla söyleyebilsin.
  */
  const imzaliTalep = new Set(sozlesmeler.filter((c) => IMZALI.has(c.status)).map((c) => c.opportunity_id).filter((v): v is string => Boolean(v)));
  const teklifKaydiOlan = teklifKayitli
    ? yeniler.filter((t) => nitelikliAday(t.stage) && (teklifKayitli.has(t.id) || imzaliTalep.has(t.id) || kazanildi(t.stage))).length
    : null;
  /* Kayıp DÖNEMDE KAYBEDİLENLER: talep eski olabilir, kayıp kararı bu
     dönemde verilmiş olabilir. Kararın anı doğrulanmış ret tarihi (yukarıdaki
     GEÇİŞ TARİHLERİ). Eskiden `updated_at`'ti ve her düzenleme kaybı taşıyordu. */
  const kayiplar = talepler.filter((t) => t.stage === "lost");
  const kayipTalepler = kayiplar.filter((t) => {
    const an = kayipTarihi.get(t.id);
    return an !== undefined && aralikta(an);
  });
  /* Tarihsiz kayıp dönemde OLMUŞ OLABİLİR mi: dönem bitmeden açılmış ve son
     hareketi dönem başladıktan sonra (kayıp ikisinin arasında bir an). */
  const kayipTarihsiz = kayiplar.filter((t) => !kayipTarihi.has(t.id)
    && gunAnahtari(t.created_at) <= donem.endKey && gunAnahtari(t.updated_at) >= donem.startKey).length;

  // --- Kaynak dağılımı ---
  const kaynakHarita = new Map<string, { ad: string; adet: number; kazanilan: number; tahminiDeger: number }>();
  let kaynakBelirtilmemis = 0;
  for (const t of yeniler) {
    const ham = t.source?.trim();
    if (!ham) kaynakBelirtilmemis += 1;
    const ad = ham || BELIRTILMEMIS;
    const anahtar = musteriAnahtari(ad);
    const mevcut = kaynakHarita.get(anahtar) ?? { ad, adet: 0, kazanilan: 0, tahminiDeger: 0 };
    kaynakHarita.set(anahtar, {
      ad: mevcut.ad,
      adet: mevcut.adet + 1,
      kazanilan: mevcut.kazanilan + (kazanildi(t.stage) ? 1 : 0),
      tahminiDeger: mevcut.tahminiDeger + Number(t.estimated_value),
    });
  }
  const kaynaklar: KaynakSatiri[] = [...kaynakHarita.values()]
    .map((k) => ({ ...k, donusum: (k.kazanilan / k.adet) * 100, pay: payi(k.adet, yeniler.length) }))
    .sort((a, b) => b.adet - a.adet || b.kazanilan - a.kazanilan || a.ad.localeCompare(b.ad, "tr"));

  // --- Kayıp sebepleri ---
  const sebepHarita = new Map<string, { ad: string; adet: number }>();
  for (const t of kayipTalepler) {
    const ad = t.lost_reason?.trim() || BELIRTILMEMIS;
    const anahtar = musteriAnahtari(ad);
    const mevcut = sebepHarita.get(anahtar) ?? { ad, adet: 0 };
    sebepHarita.set(anahtar, { ad: mevcut.ad, adet: mevcut.adet + 1 });
  }
  const kayipSebepleri: SebepSatiri[] = [...sebepHarita.values()]
    .map((s) => ({ ...s, pay: payi(s.adet, kayipTalepler.length) }))
    .sort((a, b) => b.adet - a.adet || a.ad.localeCompare(b.ad, "tr"));

  // --- Müşteriler: ömür boyu sözleşmelerden ---
  const imzalilar = sozlesmeler.filter((c) => IMZALI.has(c.status));
  let kimliksizSozlesme = 0;
  const musteriler = new Map<string, MusteriSatiri & { donemde: boolean }>();
  for (const c of imzalilar) {
    const gun = gunAnahtari(c.signed_at ?? c.created_at);
    const cariId = c.party_id;
    if (!cariId) kimliksizSozlesme += 1;
    const ad = (cariId && cariAdi.get(cariId))
      || (c.opportunity_id ? musteriAdi.get(c.opportunity_id) : null)
      || "Adsız müşteri";
    /* Anahtar cari kimliği; yoksa addan türetilmiş. İkincisi bir
       TAVİZ ve sayısı raporda yazıyor. */
    const anahtar = cariId ?? `ad:${musteriAnahtari(ad)}`;
    const mevcut = musteriler.get(anahtar);
    /* Dönemde imzalayan müşteri YALNIZ imza tarihiyle (lib/imza-olcutu, 10.12.2026). Eskiden boşsa created_at'e
       düşüyordu. Ömür boyu adet/tutar (dönemsiz) imza tarihi eksik sözleşmeyi de sayar. */
    const donemde = imzaDonemde(c, aralikta);
    musteriler.set(anahtar, {
      anahtar,
      ad: mevcut?.ad ?? ad,
      cariId: mevcut?.cariId ?? cariId,
      sozlesmeAdet: (mevcut?.sozlesmeAdet ?? 0) + 1,
      tutar: (mevcut?.tutar ?? 0) + Number(c.amount),
      ilkIs: mevcut && mevcut.ilkIs < gun ? mevcut.ilkIs : gun,
      sonIs: mevcut && mevcut.sonIs > gun ? mevcut.sonIs : gun,
      donemde: (mevcut?.donemde ?? false) || donemde,
    });
  }

  const donemdeImzalayan = [...musteriler.values()].filter((m) => m.donemde);
  /*
    TEKRAR EDEN = ÖMÜR BOYU BİRDEN FAZLA İŞİ OLAN (24.10.2026'da
    düzeltildi).

    İlk kural "dönemden ÖNCE de sözleşmesi varsa tekrar eden"
    diyordu ve yıl içinde iki kez imzalayan müşteriyi YENİ sayıyordu:
    dönem "Bu yıl" seçildiğinde, 2026'da kurulmuş bir kurumda tekrar
    eden müşteri HİÇ çıkmıyordu. Canlıda tam bu görüldü — 25 ilk kez
    imzalayan, 0 tekrar eden.

    Doğru soru "daha önce de çalıştık mı": müşterinin ömür boyu imzalı
    sözleşme sayısı birden fazlaysa tekrar eden, dönemin neresinde
    imzaladığından bağımsız. Dönemde hiç imzalamayan eski müşteri
    orana girmiyor, çünkü oran dönemde imzalayanların içindeki pay.
  */
  const tekrarEden = donemdeImzalayan.filter((m) => m.sozlesmeAdet > 1).length;
  const toplamTutar = [...musteriler.values()].reduce((t, m) => t + m.tutar, 0);

  const enDegerli: MusteriSatiri[] = [...musteriler.values()]
    .sort((a, b) => b.tutar - a.tutar || b.sozlesmeAdet - a.sozlesmeAdet || a.ad.localeCompare(b.ad, "tr"))
    .slice(0, 20)
    /* Dönem işaretleri listeye çıkmıyor: tekrar/yeni ayrımı
       yukarıda sayıldı, tabloda işi görmüyor. */
    .map((m) => ({
      anahtar: m.anahtar, ad: m.ad, cariId: m.cariId,
      sozlesmeAdet: m.sozlesmeAdet, tutar: m.tutar, ilkIs: m.ilkIs, sonIs: m.sonIs,
    }));

  // --- Aylık kazanım serisi ---
  const [sonYil, sonAy] = donem.endKey.split("-").map(Number);
  const aylar = new Map<string, AyKazanimi>();
  for (let i = aySayisi - 1; i >= 0; i -= 1) {
    const ay = monthStartKey(sonYil, sonAy - i).slice(0, 7);
    aylar.set(ay, { ay, etiket: AYLAR[Number(ay.slice(5, 7)) - 1], talep: 0, kazanilan: 0 });
  }
  /* Kazanılan sütunu ilk imza ayına göre (GEÇİŞ TARİHLERİ). Eskiden
     `updated_at` ayıydı: kazanılmış talebi düzenlemek onu o aya taşıyordu. */
  const kazanimAni = kazanimTarihleri(sozlesmeler);
  const seriIlk = `${[...aylar.keys()][0]}-01`;
  let kazanimTarihsiz = 0;
  /* Dönem kazanımı (10.12.2026, son kabul): kokpitin "kazanım tarihine göre
     dönemde kazanılan" sayısıyla aynı kural. Kart huniyi (açılış tarihi)
     söylüyor; bu sayı onun yanında ayrı adla. */
  let donemKazanim = 0;
  for (const t of talepler) {
    const acilis = aylar.get(gunAnahtari(t.created_at).slice(0, 7));
    if (acilis) acilis.talep += 1;
    if (!kazanildi(t.stage)) continue;
    const an = kazanimAni.get(t.id);
    if (an) {
      const gun = gunAnahtari(an);
      if (gun >= donem.startKey && gun <= donem.endKey) donemKazanim += 1;
      const kazanim = aylar.get(gun.slice(0, 7));
      if (kazanim) kazanim.kazanilan += 1;
    } else if (gunAnahtari(t.created_at) <= donem.endKey && gunAnahtari(t.updated_at) >= seriIlk) {
      kazanimTarihsiz += 1;
    }
  }

  return {
    yeniTalep: yeniler.length,
    yeniTalepDegeri: yeniler.reduce((t, r) => t + Number(r.estimated_value), 0),
    temas,
    nitelikli,
    teklifli,
    teklifKaydiOlan,
    kazanilan,
    kayip: kayipTalepler.length,
    kayipTarihsiz,
    donusum: yeniler.length ? (kazanilan / yeniler.length) * 100 : null,
    kaynaklar,
    kaynakBelirtilmemis,
    kayipSebepleri,
    yeniMusteri: donemdeImzalayan.length - tekrarEden,
    tekrarEden,
    tekrarOrani: donemdeImzalayan.length ? (tekrarEden / donemdeImzalayan.length) * 100 : null,
    enDegerli,
    musteriBasina: musteriler.size ? Math.round(toplamTutar / musteriler.size) : 0,
    musteriSayisi: musteriler.size,
    musteriToplam: toplamTutar,
    kimliksizSozlesme,
    aylik: [...aylar.values()],
    kazanimTarihsiz,
    donemKazanim,
  };
}

/* ---------- Excel ---------- */
const lira = (kurus: number) => kurus / 100;
const para = (kurus: number) => ({ deger: lira(kurus), bicim: "para" as const });
const sayi = (deger: number) => ({ deger, bicim: "sayi" as const });
const oran = (yuzde: number | null) => ({ deger: yuzde === null ? null : yuzde / 100, bicim: "yuzde" as const });

export function crmSayfalari({ model, donemEtiket }: { model: CrmModeli; donemEtiket: string }) {
  return [
    {
      ad: "Özet",
      sutunlar: [{ baslik: "Ölçüt", genislik: 36 }, { baslik: "Değer", genislik: 18 }],
      satirlar: [
        ["Dönem", donemEtiket],
        ...imzaEksikSatirlari(model.imzaEksik),
        ["Yeni talep", sayi(model.yeniTalep)],
        ["Yeni talep tahmini değeri", para(model.yeniTalepDegeri)],
        ["Temas kurulan", sayi(model.temas)],
        ["Nitelikli aday", sayi(model.nitelikli)],
        ["Teklif aşamasına geçen (talep aşamasına göre)", sayi(model.teklifli)],
        ["Teklif kaydı olan nitelikli talep (teklif kaydına göre)", model.teklifKaydiOlan === null ? "—" : sayi(model.teklifKaydiOlan)],
        ["Kazanılan talep (dönemde açılanlardan)", sayi(model.kazanilan)],
        ["Kaybedilen (müşteri reddi tarihine göre)", sayi(model.kayip)],
        ["Kayıp tarihi doğrulanamayan (hiçbir döneme yazılmadı)", sayi(model.kayipTarihsiz)],
        ["Kazanım oranı (kazanılan ÷ dönemde açılan)", oran(model.donusum)],
        ["Dönemde ilk kez sözleşme imzalayan", sayi(model.yeniMusteri)],
        ["Tekrar eden müşteri", sayi(model.tekrarEden)],
        ["Tekrar oranı", oran(model.tekrarOrani)],
        ["Müşteri başına ortalama toplam sözleşme değeri (tüm zamanlar, TRY)", para(model.musteriBasina)],
        ["Cari kaydı olmayan imzalı sözleşme", sayi(model.kimliksizSozlesme)],
      ] as Hucre[][],
    },
    {
      ad: "Kaynaklar",
      sutunlar: [
        { baslik: "Kaynak", genislik: 26 },
        { baslik: "Talep", bicim: "sayi" as const, genislik: 10 },
        { baslik: "Kazanılan", bicim: "sayi" as const, genislik: 12 },
        { baslik: "Dönüşüm", bicim: "yuzde" as const, genislik: 12 },
        { baslik: "Tahmini değer", bicim: "para" as const, genislik: 18 },
      ],
      satirlar: model.kaynaklar.map((k) => [k.ad, k.adet, k.kazanilan, k.donusum / 100, lira(k.tahminiDeger)]),
    },
    {
      ad: "Kayıp sebepleri",
      sutunlar: [
        { baslik: "Sebep", genislik: 32 },
        { baslik: "Talep", bicim: "sayi" as const, genislik: 10 },
        { baslik: "Adet payı", bicim: "yuzde" as const, genislik: 12 },
      ],
      satirlar: model.kayipSebepleri.map((s) => [s.ad, s.adet, s.pay === null ? null : s.pay / 100]),
    },
    {
      ad: "Aylara göre",
      sutunlar: [
        { baslik: "Ay", genislik: 12 },
        { baslik: "Açılan talep (açılış ayı)", bicim: "sayi" as const, genislik: 22 },
        { baslik: "Kazanılan talep (ilk imza ayı)", bicim: "sayi" as const, genislik: 30 },
      ],
      satirlar: [
        ...model.aylik.map((a) => [`${a.etiket} ${a.ay.slice(0, 4)}`, a.talep, a.kazanilan]),
        ...(model.kazanimTarihsiz
          ? [[`Kazanım tarihi doğrulanamayan: ${model.kazanimTarihsiz} talep (imza tarihli sözleşmesi yok, hiçbir aya yazılmadı)`, null, null]]
          : []),
      ] as Hucre[][],
    },
    {
      ad: "En değerli müşteriler",
      sutunlar: [
        { baslik: "Müşteri", genislik: 30 },
        { baslik: "Sözleşme", bicim: "sayi" as const, genislik: 12 },
        { baslik: "Toplam sözleşme değeri (tüm zamanlar, TRY)", bicim: "para" as const, genislik: 30 },
        { baslik: "İlk imza", bicim: "tarih" as const, genislik: 14 },
        { baslik: "Son imza", bicim: "tarih" as const, genislik: 14 },
      ],
      satirlar: model.enDegerli.map((m) => [m.ad, m.sozlesmeAdet, lira(m.tutar), m.ilkIs, m.sonIs]),
    },
  ];
}
