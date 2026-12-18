import { allocateCollections } from "./commission-allocation";

/*
  PRİM MOTORU (10.12.2026, İK → Ücret ve Hakediş → Prim Hesaplama).

  Kural tabanlı prim hesabının SAF hâli: kaynak kayıtlar (İK, CRM,
  Operasyon, Finans) ve kurallar girer; bir dönemin taslak dökümü,
  doğrulanamayan kayıtlar ve birbirini dışlayan kurallar çıkar. Yazma
  yok: yetkili onaylayınca döküm public.prim_hesabini_onayla'ya gider
  (migration 20261210203332); işlev her ANAHTAR için buradaki HEDEF
  toplamı mevcut toplamla kıyaslayıp yalnız farkı yazar.

  Eskiden prim personel kartındaki iki sabit orandan, onaysız ve dönemsiz
  hesaplanıyordu (lib/commission-accruals.ts — dokunulmadı, eski kayıtlar
  için duruyor). Satış primi fırsatın BUGÜNKÜ temsilcisine yazılıyor,
  temsilci değişince geçmiş prim de taşınıyordu.

  ANAHTAR = kural + kaynak + personel. Kaynağı kaybolan (iptal edilen,
  sözleşmesi çözülen) onaylı anahtar 0 hedefiyle gelir.

  OPERASYON PRİMİNİN KİŞİSİ VE AYI OLAYIN KENDİSİNDEN (11.12.2026).
  "Atama" olayında kişi ve ay, işin İLK atamasından (atama geçmişi); işin
  devri yeni bir atama primi doğurmaz ve verilmiş primi taşımaz.
  "Tamamlanma" olayında kişi, tamamlanma ANINDA asıl sorumlu olan. Eskiden
  ikisinde de işin BUGÜNKÜ sorumlusu yazılıyordu: Kasım'da açılıp Aralık'ta
  A'ya atanan, Ocak'ta B'ye devredilen işin Aralık primi B'ye geçiyor
  (onaylıysa A'ya negatif düzeltme açılıyordu). Atama anı güvenilir
  kayıtla (tetikleyici ya da dayanaklı doğrulama) bilinmiyorsa satır
  "Atama bilgisi doğrulanamadı" olarak hesap dışında kalır.

  ÖNCEKİ DÖNEMLER: onaylı satırı olan her eski dönem yeniden hesaplanır;
  farkı olan anahtarlar bu dönemin dökümüne "düzeltme" olarak girer
  (işlev farkı ilk satırın hakedişine bağlar). Bu yüzden onaylı satırı
  olan bir kuralın hesap alanları değiştirilemez (sunucu işlemi reddeder):
  oran değişikliği geçmişi yeniden yazardı. Kural sonlandırılıp yenisi açılır.

  Tarihler Türkiye günü ("YYYY-MM-DD"); dönem "YYYY-MM". Tutarlar kuruş.
*/

export type PrimEkip = "satis" | "operasyon";
export type PrimTur =
  | "sozlesme_yuzde" | "satis_sabit" | "tahsilat_yuzde" | "satis_kademeli" | "satis_hedef" | "yeni_musteri"
  | "atama_yuzde" | "is_sabit" | "tamamlanan_is" | "is_kademeli" | "operasyon_hedef";
export type PrimOlay = "imza" | "tahsilat" | "atama" | "tamamlanma" | "donem";
export type KademeYontemi = "asan_kisim" | "toplam";
export type Kademe = { esik: number; oran?: number | null; tutar?: number | null };

export type PrimKurali = {
  id: string;
  ad: string;
  ekip: PrimEkip;
  tur: PrimTur;
  olay: PrimOlay;
  kapsamPersonel: string[];
  kapsamDepartman: string[];
  gecerliBas: string;
  gecerliBit: string | null;
  matrah: "kdv_dahil" | "kdv_haric";
  oran: number | null;
  sabitTutar: number | null;
  paraBirimi: string;
  kademeler: Kademe[];
  kademeYontemi: KademeYontemi | null;
  hedefEsigi: number;
  hedefIdleri: string[];
  birlikte: string[];
  oncelik: number;
  aktif: boolean;
  olusturuldu: string;
};

export type MPersonel = { id: string; ad: string; departmanId: string | null };
export type MSozlesme = {
  id: string; no: string; partyId: string | null; musteri: string;
  /** Sözleşme tutarı (KDV dahil, crm_contracts.amount). */
  tutar: number;
  /** KDV hariç tutar; teklifinden doğrulanamıyorsa null. */
  net: number | null;
  paraBirimi: string; durum: string;
  imzaTarihi: string | null;
  imzaTemsilcisi: string | null;
};
export type MIs = {
  id: string; baslik: string; sozlesmeId: string | null; durum: string;
  /** Asıl sorumlu (bugün) — yalnız gösterim ve kapsam; primin kişisi DEĞİL. */
  sorumlu: string | null;
  /**
   * İlk atama: kişi ve Türkiye günü (operasyon_atama_gecmisi; tetikleyici ya
   * da dayanaklı doğrulama). İş hiç atanmadıysa ya da ilk ataması
   * doğrulanamıyorsa null — ikisini `ilkAtamaDogrulanamadi` ayırır.
   */
  ilkAtama: { personelId: string; gun: string } | null;
  /** İlk ataması kayıt başlangıcından önce (migration'dan önce açılmış iş) ve doğrulanmamış. */
  ilkAtamaDogrulanamadi: boolean;
  /** İlk teslimin günü (delivered_at). */
  tamamlanma: string | null;
  /** Tamamlanma anında asıl sorumlu (geçmişin o anı kapsayan satırı); kimse yoksa ya da doğrulanamıyorsa null. */
  tamamlayan: string | null;
  /** Tamamlanma anı atama geçmişinin kapsamı dışında ve doğrulanmamış. */
  tamamlayanDogrulanamadi: boolean;
};
export type MTahsilat = {
  id: string; partyId: string | null; sozlesmeId: string | null;
  tur: "odeme" | "iade"; tutar: number; tarih: string; paraBirimi: string;
  iadeKaynakId: string | null;
};
export type MHedef = { id: string; personelId: string; donem: string; tutar: number };
export type MOnayli = {
  anahtar: string; personelId: string; donem: string; ekip: PrimEkip; kuralId: string | null;
  kuralOzeti: Record<string, unknown>; kaynakTuru: KaynakTuru; kaynakId: string | null; kaynakRef: string | null;
  olayTarihi: string | null; matrah: number; oran: number | null; sabitTutar: number | null;
  paraBirimi: string; tutar: number; surum: number; hakedisId: string | null;
};

export type KaynakTuru = "sozlesme" | "is" | "tahsilat" | "iade" | "hedef" | "donem" | "musteri";

export type PrimGirdisi = {
  kurallar: PrimKurali[];
  personel: MPersonel[];
  sozlesmeler: MSozlesme[];
  isler: MIs[];
  tahsilatlar: MTahsilat[];
  hedefler: MHedef[];
  onaylilar: MOnayli[];
};

export type PrimSatiri = {
  anahtar: string;
  personelId: string;
  ekip: PrimEkip;
  kuralId: string | null;
  kuralOzeti: Record<string, unknown>;
  kaynakTuru: KaynakTuru;
  kaynakId: string | null;
  kaynakRef: string;
  olayTarihi: string | null;
  /** Primin ait olduğu dönem, "YYYY-MM-01". */
  donem: string;
  matrah: number;
  oran: number | null;
  sabitTutar: number | null;
  /** Hedef toplam (kuruş). */
  tutar: number;
  paraBirimi: string;
  bilesenler: { aciklama: string } & Record<string, unknown>;
  /** Onaylanmış toplam; hiç onaylanmamışsa null. */
  onayli: number | null;
  fark: number;
  durum: "yeni" | "onayli" | "duzeltme";
};
export type EksikKayit = {
  anahtar: string; ekip: PrimEkip; kaynakTuru: KaynakTuru; kaynakId: string; kaynakRef: string;
  personelId: string | null; gerekce: string; kurallar: string[]; olayTarihi: string | null;
};
export type DislananKural = { kuralId: string; kuralAdi: string; personelId: string; yerine: string; donem: string };
export type PrimSonucu = { satirlar: PrimSatiri[]; eksikler: EksikKayit[]; dislananlar: DislananKural[] };

/* ─── Yardımcılar ──────────────────────────────────────────────────────── */

export const donemBasi = (donem: string) => `${donem.slice(0, 7)}-01`;
const donemde = (gun: string | null, donem: string) => Boolean(gun) && gun!.slice(0, 7) === donem.slice(0, 7);
const yuzde = (matrah: number, oran: number) => Math.sign(matrah) * Math.round((Math.abs(matrah) * oran) / 100);
const lira = (kurus: number, pb = "TRY") => `${pb === "TRY" ? "₺" : `${pb} `}${(kurus / 100).toLocaleString("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const imzali = (s: MSozlesme) => s.durum === "signed" || s.durum === "completed";
const tamam = (i: MIs) => i.durum === "completed" || i.durum === "archived";

export function kapsamda(k: PrimKurali, p: MPersonel | undefined): boolean {
  if (!p) return false;
  if (!k.kapsamPersonel.length && !k.kapsamDepartman.length) return true;
  return k.kapsamPersonel.includes(p.id) || Boolean(p.departmanId && k.kapsamDepartman.includes(p.departmanId));
}
export const gecerli = (k: PrimKurali, gun: string) => gun >= k.gecerliBas && (!k.gecerliBit || gun <= k.gecerliBit);

/** Kuralın onay satırında saklanan özeti: kural sonradan değişse de hesabın dayanağı okunur. */
export function kuralOzeti(k: PrimKurali): Record<string, unknown> {
  return {
    ad: k.ad, ekip: k.ekip, tur: k.tur, olay: k.olay, matrah: k.matrah, oran: k.oran, sabit_tutar: k.sabitTutar,
    para_birimi: k.paraBirimi, kademeler: k.kademeler, kademe_yontemi: k.kademeYontemi, hedef_esigi: k.hedefEsigi,
    gecerli_bas: k.gecerliBas, gecerli_bit: k.gecerliBit,
  };
}

/**
 * Kademeli hesap. Kademeler eşiğe göre sıralanır; eşik, kademenin BAŞLADIĞI
 * matrah/adet (ilk kademe 0). `asan_kisim`: matrahın her kademe aralığına
 * düşen PARÇASI o kademenin oranıyla (marjinal). `toplam`: matrahın TAMAMI
 * ulaşılan en yüksek kademenin oranıyla. Adet kipinde kademe `tutar`ı birim
 * başına sabit primdir.
 */
export function kademeHesapla(matrah: number, kademeler: Kademe[], yontem: KademeYontemi, kip: "oran" | "adet"): { tutar: number; aciklama: string } {
  const sirali = [...kademeler].filter((x) => Number.isFinite(x.esik)).sort((a, b) => a.esik - b.esik);
  const deger = (x: Kademe, miktar: number) => kip === "oran" ? yuzde(miktar, Number(x.oran ?? 0)) : miktar * Number(x.tutar ?? 0);
  const etiket = (x: Kademe) => kip === "oran" ? `%${Number(x.oran ?? 0).toLocaleString("tr-TR")}` : `${lira(Number(x.tutar ?? 0))}/adet`;
  if (!sirali.length || matrah <= 0) return { tutar: 0, aciklama: "Kademeye ulaşılmadı" };
  if (yontem === "toplam") {
    const ulasilan = [...sirali].reverse().find((x) => matrah >= x.esik);
    if (!ulasilan) return { tutar: 0, aciklama: "Kademeye ulaşılmadı" };
    return { tutar: deger(ulasilan, matrah), aciklama: `Toplam matraha ${etiket(ulasilan)} (eşik ${ulasilan.esik.toLocaleString("tr-TR")})` };
  }
  let toplam = 0;
  const parcalar: string[] = [];
  sirali.forEach((x, i) => {
    const ust = sirali[i + 1]?.esik ?? Infinity;
    const parca = Math.max(0, Math.min(matrah, ust) - x.esik);
    if (parca > 0) { toplam += deger(x, parca); parcalar.push(`${parca.toLocaleString("tr-TR")} × ${etiket(x)}`); }
  });
  return { tutar: toplam, aciklama: `Eşiği aşan kısım: ${parcalar.join(" + ")}` };
}

/* ─── Bir dönemin hesabı ───────────────────────────────────────────────── */

type Aday = Omit<PrimSatiri, "onayli" | "fark" | "durum">;

function donemHesabi(g: PrimGirdisi, donem: string): { adaylar: Aday[]; eksikler: EksikKayit[]; dislananlar: DislananKural[] } {
  const P = donemBasi(donem);
  const kisi = new Map(g.personel.map((p) => [p.id, p]));
  const sozlesme = new Map(g.sozlesmeler.map((s) => [s.id, s]));
  const adaylar: Aday[] = [];
  const eksikler = new Map<string, EksikKayit>();
  const eksik = (k: PrimKurali, e: Omit<EksikKayit, "anahtar" | "kurallar" | "ekip">) => {
    const anahtar = `${e.kaynakTuru}:${e.kaynakId}:${e.gerekce}`;
    const var_ = eksikler.get(anahtar);
    if (var_) { if (!var_.kurallar.includes(k.ad)) var_.kurallar.push(k.ad); return; }
    eksikler.set(anahtar, { ...e, anahtar, ekip: k.ekip, kurallar: [k.ad] });
  };
  /** Kurala göre sözleşmenin matrahı; KDV hariç istenip doğrulanamıyorsa null. */
  const matrahi = (k: PrimKurali, s: MSozlesme) => k.matrah === "kdv_haric" ? s.net : s.tutar;
  const ekle = (k: PrimKurali, a: Omit<Aday, "anahtar" | "ekip" | "kuralId" | "kuralOzeti" | "donem"> & { birim: string }) => {
    const { birim, ...gerisi } = a;
    adaylar.push({ ...gerisi, anahtar: `k:${k.id}:${birim}:${a.personelId}`, ekip: k.ekip, kuralId: k.id, kuralOzeti: kuralOzeti(k), donem: P });
  };

  /*
    İşin bir olaydaki kişisi ve günü (yukarıdaki not). `dogrulanamadi`:
    kişi ya da gün güvenilir kayıtla bilinmiyor → "Atama bilgisi
    doğrulanamadı"; `sorumlusuz`: olay anında iş kimseye atanmamıştı.
  */
  const isOlayi = (is: MIs, olay: "atama" | "tamamlanma"): { durum: "tamam" | "dogrulanamadi" | "sorumlusuz" | "yok"; gun: string | null; kisi: string | null } => {
    if (olay === "atama") {
      if (is.ilkAtama) return { durum: "tamam", gun: is.ilkAtama.gun, kisi: is.ilkAtama.personelId };
      return is.ilkAtamaDogrulanamadi ? { durum: "dogrulanamadi", gun: null, kisi: null } : { durum: "yok", gun: null, kisi: null };
    }
    if (!tamam(is) || !is.tamamlanma) return { durum: "yok", gun: null, kisi: null };
    if (is.tamamlayan) return { durum: "tamam", gun: is.tamamlanma, kisi: is.tamamlayan };
    return { durum: is.tamamlayanDogrulanamadi ? "dogrulanamadi" : "sorumlusuz", gun: is.tamamlanma, kisi: null };
  };
  const ATAMA_DOGRULANAMADI = "Atama bilgisi doğrulanamadı";

  const kurallar = g.kurallar.filter((k) => k.aktif);
  for (const k of kurallar) {
    const kademeli = k.tur === "satis_kademeli" || k.tur === "is_kademeli";
    const hedefli = k.tur === "satis_hedef" || k.tur === "operasyon_hedef";

    /* ── Operasyon: iş başına kurallar ── */
    if (k.ekip === "operasyon" && !kademeli && !hedefli) {
      const olay = operasyonOlayi(k.tur, k.olay) ?? "atama";
      for (const is of g.isler) {
        if (is.durum === "cancelled") continue;
        const ref = `${is.baslik}${is.sozlesmeId && sozlesme.get(is.sozlesmeId) ? ` · ${sozlesme.get(is.sozlesmeId)!.no}` : ""}`;
        const o = isOlayi(is, olay);
        /* Atama günü bilinmiyorsa dönemi de bilinmiyor: her dönemde görünür, doğrulanınca kendi ayına düşer.
           Kişi bilinmediği için kapsam bugünkü sorumluyla sorulur (kapsam dışı birinin işi listeyi doldurmasın). */
        if (o.durum === "dogrulanamadi" && (o.gun === null ? true : donemde(o.gun, P))) {
          if (!is.sorumlu || kapsamda(k, kisi.get(is.sorumlu))) eksik(k, { kaynakTuru: "is", kaynakId: is.id, kaynakRef: ref, personelId: null, gerekce: ATAMA_DOGRULANAMADI, olayTarihi: o.gun });
          continue;
        }
        const gun = o.gun;
        if (o.durum === "yok" || !gun || !donemde(gun, P) || !gecerli(k, gun)) continue;
        if (o.durum === "sorumlusuz" || !o.kisi) { eksik(k, { kaynakTuru: "is", kaynakId: is.id, kaynakRef: ref, personelId: null, gerekce: "İşin asıl sorumlusu yok", olayTarihi: gun }); continue; }
        const kisiId = o.kisi;
        if (!kapsamda(k, kisi.get(kisiId))) continue;
        const yuzdelik = k.tur === "atama_yuzde" || (k.tur === "tamamlanan_is" && k.oran !== null);
        if (yuzdelik) {
          const s = is.sozlesmeId ? sozlesme.get(is.sozlesmeId) : undefined;
          if (!s) { eksik(k, { kaynakTuru: "is", kaynakId: is.id, kaynakRef: ref, personelId: kisiId, gerekce: "İş bir sözleşmeye bağlı değil", olayTarihi: gun }); continue; }
          if (!imzali(s)) { eksik(k, { kaynakTuru: "is", kaynakId: is.id, kaynakRef: ref, personelId: kisiId, gerekce: "Bağlı sözleşme imzalı değil", olayTarihi: gun }); continue; }
          const m = matrahi(k, s);
          if (m === null) { eksik(k, { kaynakTuru: "is", kaynakId: is.id, kaynakRef: ref, personelId: kisiId, gerekce: "KDV hariç sözleşme tutarı doğrulanamadı", olayTarihi: gun }); continue; }
          const oran = Number(k.oran ?? 0);
          ekle(k, { birim: `is:${is.id}`, personelId: kisiId, kaynakTuru: "is", kaynakId: is.id, kaynakRef: ref, olayTarihi: gun, matrah: m, oran, sabitTutar: null,
            tutar: yuzde(m, oran), paraBirimi: s.paraBirimi,
            bilesenler: { aciklama: `${lira(m, s.paraBirimi)} × %${oran.toLocaleString("tr-TR")}`, sozlesme: s.no, esas: olay === "atama" ? "İlk atama ayı" : "Tamamlanma ayı" } });
        } else {
          const sabit = Number(k.sabitTutar ?? 0);
          ekle(k, { birim: `is:${is.id}`, personelId: kisiId, kaynakTuru: "is", kaynakId: is.id, kaynakRef: ref, olayTarihi: gun, matrah: 0, oran: null, sabitTutar: sabit,
            tutar: sabit, paraBirimi: k.paraBirimi, bilesenler: { aciklama: `İş başına sabit ${lira(sabit, k.paraBirimi)}`, esas: olay === "atama" ? "İlk atama ayı" : "Tamamlanma ayı" } });
        }
      }
      continue;
    }

    /* ── Satış: sözleşme başına kurallar ── */
    if (k.tur === "sozlesme_yuzde" || k.tur === "satis_sabit" || k.tur === "yeni_musteri") {
      const ilkSozlesme = new Map<string, string>();
      if (k.tur === "yeni_musteri") {
        for (const s of [...g.sozlesmeler].filter((x) => imzali(x) && x.imzaTarihi && x.partyId).sort((a, b) => a.imzaTarihi!.localeCompare(b.imzaTarihi!) || a.id.localeCompare(b.id))) {
          if (!ilkSozlesme.has(s.partyId!)) ilkSozlesme.set(s.partyId!, s.id);
        }
      }
      for (const s of g.sozlesmeler) {
        if (!imzali(s)) continue;
        const ref = `${s.no} · ${s.musteri}`;
        if (!s.imzaTarihi) { eksik(k, { kaynakTuru: "sozlesme", kaynakId: s.id, kaynakRef: ref, personelId: s.imzaTemsilcisi, gerekce: "İmza tarihi yok", olayTarihi: null }); continue; }
        if (!donemde(s.imzaTarihi, P) || !gecerli(k, s.imzaTarihi)) continue;
        if (!s.imzaTemsilcisi) { eksik(k, { kaynakTuru: "sozlesme", kaynakId: s.id, kaynakRef: ref, personelId: null, gerekce: "İmza anındaki satış temsilcisi doğrulanamadı", olayTarihi: s.imzaTarihi }); continue; }
        if (!kapsamda(k, kisi.get(s.imzaTemsilcisi))) continue;
        if (k.tur === "yeni_musteri") {
          if (!s.partyId) { eksik(k, { kaynakTuru: "sozlesme", kaynakId: s.id, kaynakRef: ref, personelId: s.imzaTemsilcisi, gerekce: "Sözleşme bir müşteri kaydına bağlı değil", olayTarihi: s.imzaTarihi }); continue; }
          if (ilkSozlesme.get(s.partyId) !== s.id) continue;
        }
        const yuzdelik = k.tur === "sozlesme_yuzde" || (k.tur === "yeni_musteri" && k.oran !== null);
        const birim = k.tur === "yeni_musteri" ? `musteri:${s.partyId}` : `sozlesme:${s.id}`;
        const kaynakTuru: KaynakTuru = k.tur === "yeni_musteri" ? "musteri" : "sozlesme";
        if (yuzdelik) {
          const m = matrahi(k, s);
          if (m === null) { eksik(k, { kaynakTuru: "sozlesme", kaynakId: s.id, kaynakRef: ref, personelId: s.imzaTemsilcisi, gerekce: "KDV hariç sözleşme tutarı doğrulanamadı", olayTarihi: s.imzaTarihi }); continue; }
          const oran = Number(k.oran ?? 0);
          ekle(k, { birim, personelId: s.imzaTemsilcisi, kaynakTuru, kaynakId: s.id, kaynakRef: ref, olayTarihi: s.imzaTarihi, matrah: m, oran, sabitTutar: null,
            tutar: yuzde(m, oran), paraBirimi: s.paraBirimi,
            bilesenler: { aciklama: `${lira(m, s.paraBirimi)} × %${oran.toLocaleString("tr-TR")}${k.tur === "yeni_musteri" ? " · ilk imzalı sözleşme" : ""}`, esas: "İmza anındaki temsilci" } });
        } else {
          const sabit = Number(k.sabitTutar ?? 0);
          ekle(k, { birim, personelId: s.imzaTemsilcisi, kaynakTuru, kaynakId: s.id, kaynakRef: ref, olayTarihi: s.imzaTarihi, matrah: 0, oran: null, sabitTutar: sabit,
            tutar: sabit, paraBirimi: k.paraBirimi,
            bilesenler: { aciklama: `${k.tur === "yeni_musteri" ? "Yeni müşteri primi" : "Satış başına sabit"} ${lira(sabit, k.paraBirimi)}`, esas: "İmza anındaki temsilci" } });
        }
      }
      continue;
    }

    /* ── Satış: tahsilat yüzdesi ── */
    if (k.tur === "tahsilat_yuzde") {
      const oran = Number(k.oran ?? 0);
      for (const p of tahsilatParcalari(g)) {
        if (!donemde(p.tarih, P) || !gecerli(k, p.tarih)) continue;
        const s = sozlesme.get(p.sozlesmeId);
        const turu: KaynakTuru = p.tutar < 0 ? "iade" : "tahsilat";
        const ref = `${s ? s.no : "Sözleşme"}${turu === "iade" ? " · iade" : " · tahsilat"}`;
        if (!s) { eksik(k, { kaynakTuru: turu, kaynakId: p.olayId, kaynakRef: ref, personelId: null, gerekce: "Tahsilat bir sözleşmeyle eşleşmedi", olayTarihi: p.tarih }); continue; }
        if (!s.imzaTemsilcisi) { eksik(k, { kaynakTuru: turu, kaynakId: p.olayId, kaynakRef: ref, personelId: null, gerekce: "İmza anındaki satış temsilcisi doğrulanamadı", olayTarihi: p.tarih }); continue; }
        if (!kapsamda(k, kisi.get(s.imzaTemsilcisi))) continue;
        let m = p.tutar;
        if (k.matrah === "kdv_haric") {
          if (s.net === null || !s.tutar) { eksik(k, { kaynakTuru: turu, kaynakId: p.olayId, kaynakRef: ref, personelId: s.imzaTemsilcisi, gerekce: "KDV hariç sözleşme tutarı doğrulanamadı", olayTarihi: p.tarih }); continue; }
          m = Math.sign(p.tutar) * Math.round((Math.abs(p.tutar) * s.net) / s.tutar);
        }
        ekle(k, { birim: `${turu}:${p.olayId}:${s.id}`, personelId: s.imzaTemsilcisi, kaynakTuru: turu, kaynakId: p.olayId, kaynakRef: ref, olayTarihi: p.tarih, matrah: m, oran, sabitTutar: null,
          tutar: yuzde(m, oran), paraBirimi: p.paraBirimi,
          bilesenler: { aciklama: `${lira(m, p.paraBirimi)} × %${oran.toLocaleString("tr-TR")}`, sozlesme: s.no, ...(p.kaynakTahsilat ? { kaynak_tahsilat: p.kaynakTahsilat } : {}), esas: p.eslesme } });
      }
      continue;
    }

    /* ── Dönem kuralları: kademe ve hedef ── */
    const gun = `${P.slice(0, 7)}-28`;
    if (!gecerli(k, P) && !gecerli(k, gun)) continue;
    type Birim = { personelId: string; matrah: number; adet: number; paraBirimi: string; kaynaklar: string[] };
    const birimler = new Map<string, Birim>();
    const topla = (personelId: string, matrah: number, paraBirimi: string, ref: string) => {
      const a = `${personelId}|${paraBirimi}`;
      const b = birimler.get(a) ?? { personelId, matrah: 0, adet: 0, paraBirimi, kaynaklar: [] };
      b.matrah += matrah; b.adet += 1; b.kaynaklar.push(ref); birimler.set(a, b);
    };
    const adetKipi = kademeli && k.kademeler.some((x) => x.tutar !== null && x.tutar !== undefined) && !k.kademeler.some((x) => x.oran !== null && x.oran !== undefined);
    if (k.ekip === "satis") {
      for (const s of g.sozlesmeler) {
        if (!imzali(s) || !s.imzaTarihi || !donemde(s.imzaTarihi, P)) continue;
        if (!s.imzaTemsilcisi) { eksik(k, { kaynakTuru: "sozlesme", kaynakId: s.id, kaynakRef: `${s.no} · ${s.musteri}`, personelId: null, gerekce: "İmza anındaki satış temsilcisi doğrulanamadı", olayTarihi: s.imzaTarihi }); continue; }
        if (!kapsamda(k, kisi.get(s.imzaTemsilcisi))) continue;
        const m = matrahi(k, s);
        if (m === null && !adetKipi) { eksik(k, { kaynakTuru: "sozlesme", kaynakId: s.id, kaynakRef: `${s.no} · ${s.musteri}`, personelId: s.imzaTemsilcisi, gerekce: "KDV hariç sözleşme tutarı doğrulanamadı", olayTarihi: s.imzaTarihi }); continue; }
        topla(s.imzaTemsilcisi, m ?? 0, adetKipi ? k.paraBirimi : s.paraBirimi, s.no);
      }
    } else {
      const olay = operasyonOlayi(k.tur, k.olay) ?? "atama";
      for (const is of g.isler) {
        if (is.durum === "cancelled") continue;
        const o = isOlayi(is, olay);
        if (o.durum === "dogrulanamadi" && (o.gun === null ? true : donemde(o.gun, P))) {
          if (!is.sorumlu || kapsamda(k, kisi.get(is.sorumlu))) eksik(k, { kaynakTuru: "is", kaynakId: is.id, kaynakRef: is.baslik, personelId: null, gerekce: ATAMA_DOGRULANAMADI, olayTarihi: o.gun });
          continue;
        }
        const ig = o.gun;
        if (o.durum === "yok" || !ig || !donemde(ig, P)) continue;
        if (o.durum === "sorumlusuz" || !o.kisi) { eksik(k, { kaynakTuru: "is", kaynakId: is.id, kaynakRef: is.baslik, personelId: null, gerekce: "İşin asıl sorumlusu yok", olayTarihi: ig }); continue; }
        const kisiId = o.kisi;
        if (!kapsamda(k, kisi.get(kisiId))) continue;
        const s = is.sozlesmeId ? sozlesme.get(is.sozlesmeId) : undefined;
        if (adetKipi) { topla(kisiId, 0, k.paraBirimi, is.baslik); continue; }
        if (!s || !imzali(s)) { eksik(k, { kaynakTuru: "is", kaynakId: is.id, kaynakRef: is.baslik, personelId: kisiId, gerekce: s ? "Bağlı sözleşme imzalı değil" : "İş bir sözleşmeye bağlı değil", olayTarihi: ig }); continue; }
        const m = matrahi(k, s);
        if (m === null) { eksik(k, { kaynakTuru: "is", kaynakId: is.id, kaynakRef: is.baslik, personelId: kisiId, gerekce: "KDV hariç sözleşme tutarı doğrulanamadı", olayTarihi: ig }); continue; }
        topla(kisiId, m, s.paraBirimi, `${is.baslik} · ${s.no}`);
      }
    }

    for (const b of birimler.values()) {
      if (kademeli) {
        const yontem = k.kademeYontemi ?? "asan_kisim";
        const sonuc = kademeHesapla(adetKipi ? b.adet : b.matrah, k.kademeler, yontem, adetKipi ? "adet" : "oran");
        if (!sonuc.tutar) continue;
        ekle(k, { birim: `donem:${P}:${b.paraBirimi}`, personelId: b.personelId, kaynakTuru: "donem", kaynakId: null, kaynakRef: `${b.adet} ${k.ekip === "satis" ? "sözleşme" : "iş"} · ${P.slice(0, 7)}`,
          olayTarihi: null, matrah: adetKipi ? b.adet : b.matrah, oran: null, sabitTutar: null, tutar: sonuc.tutar, paraBirimi: b.paraBirimi,
          bilesenler: { aciklama: sonuc.aciklama, kaynaklar: b.kaynaklar, yontem: yontem === "asan_kisim" ? "Eşiği aşan kısma" : "Toplam matraha" } });
        continue;
      }
      // Hedef: kişinin dönem hedefi (Hedefler). Hedef TL tutardır; dövizli matrah hedefe sayılmaz.
      if (b.paraBirimi !== "TRY") continue;
      const hedef = g.hedefler.find((h) => h.personelId === b.personelId && h.donem === P && (!k.hedefIdleri.length || k.hedefIdleri.includes(h.id)));
      if (!hedef || hedef.tutar <= 0) continue;
      const gereken = Math.round((hedef.tutar * k.hedefEsigi) / 100);
      if (b.matrah < gereken) continue;
      const tutar = k.oran !== null ? yuzde(b.matrah, Number(k.oran)) : Number(k.sabitTutar ?? 0);
      if (!tutar) continue;
      ekle(k, { birim: `hedef:${hedef.id}`, personelId: b.personelId, kaynakTuru: "hedef", kaynakId: hedef.id, kaynakRef: `Hedef ${P.slice(0, 7)} · ${lira(hedef.tutar)}`,
        olayTarihi: null, matrah: b.matrah, oran: k.oran, sabitTutar: k.oran !== null ? null : Number(k.sabitTutar ?? 0), tutar, paraBirimi: k.oran !== null ? "TRY" : k.paraBirimi,
        bilesenler: { aciklama: `Gerçekleşen ${lira(b.matrah)} ≥ hedefin %${k.hedefEsigi.toLocaleString("tr-TR")}'i (${lira(gereken)}) → ${k.oran !== null ? `%${Number(k.oran).toLocaleString("tr-TR")}` : lira(tutar, k.paraBirimi)}`, hedef: hedef.tutar } });
    }
  }

  /* ── Birlikte uygulanabilirlik: aynı ekip ve aynı olaydan doğan iki kural,
        birbirini "birlikte" listesinde göstermedikçe aynı kişiye aynı dönemde
        uygulanmaz; öncelikli (küçük sayı, eşitse eski) kalır. ── */
  const kuralMap = new Map(kurallar.map((k) => [k.id, k]));
  const dislananlar: DislananKural[] = [];
  const gruplar = new Map<string, Set<string>>();
  for (const a of adaylar) {
    const k = kuralMap.get(a.kuralId!)!;
    const anahtar = `${a.personelId}|${k.ekip}|${olayGrubu(k)}`;
    (gruplar.get(anahtar) ?? gruplar.set(anahtar, new Set()).get(anahtar)!).add(k.id);
  }
  const dislanan = new Set<string>();
  for (const [anahtar, idler] of gruplar) {
    if (idler.size < 2) continue;
    const personelId = anahtar.split("|")[0];
    const sirali = [...idler].map((id) => kuralMap.get(id)!).sort((a, b) => a.oncelik - b.oncelik || a.olusturuldu.localeCompare(b.olusturuldu) || a.id.localeCompare(b.id));
    const kalan: PrimKurali[] = [];
    for (const k of sirali) {
      const cakisan = kalan.find((x) => !(x.birlikte.includes(k.id) || k.birlikte.includes(x.id)));
      if (cakisan) { dislanan.add(`${personelId}|${k.id}`); dislananlar.push({ kuralId: k.id, kuralAdi: k.ad, personelId, yerine: cakisan.ad, donem: P }); }
      else kalan.push(k);
    }
  }
  return { adaylar: adaylar.filter((a) => !dislanan.has(`${a.personelId}|${a.kuralId}`)), eksikler: [...eksikler.values()], dislananlar };
}

function olayGrubu(k: PrimKurali): string {
  switch (k.tur) {
    case "sozlesme_yuzde": case "satis_sabit": case "yeni_musteri": case "satis_kademeli": return "imza";
    case "tahsilat_yuzde": return "tahsilat";
    case "satis_hedef": case "operasyon_hedef": return "hedef";
    case "atama_yuzde": return "atama";
    case "tamamlanan_is": return "tamamlanma";
    default: return k.olay === "tamamlanma" ? "tamamlanma" : "atama";
  }
}

/**
 * Tahsilat ve iadelerin sözleşmelere düşen parçaları.
 * - Sözleşmesi yazılı tahsilat tamamen o sözleşmenindir.
 * - Kaynak tahsilatı yazılı iade, kaynağının parçalarıyla AYNI oranda o
 *   sözleşmelere düşer (iade kaynak tahsilatla ilişkili).
 * - Geri kalanlar (eski kayıtlar) müşterinin sözleşmelerine eskiden yeniye
 *   dağıtılır; iade en son dağıtılandan düşer (commission-allocation).
 */
export function tahsilatParcalari(g: Pick<PrimGirdisi, "sozlesmeler" | "tahsilatlar">) {
  type Parca = { olayId: string; sozlesmeId: string; tutar: number; tarih: string; paraBirimi: string; kaynakTahsilat: string | null; eslesme: string };
  const sonuc: Parca[] = [];
  const kaynakParcalari = new Map<string, Parca[]>();
  const dagitilacak = new Map<string, MTahsilat[]>();
  const odemeler = g.tahsilatlar.filter((t) => t.tur === "odeme");
  for (const t of odemeler) {
    if (t.sozlesmeId) {
      const p = { olayId: t.id, sozlesmeId: t.sozlesmeId, tutar: t.tutar, tarih: t.tarih, paraBirimi: t.paraBirimi, kaynakTahsilat: null, eslesme: "Tahsilatın sözleşmesi" };
      sonuc.push(p); kaynakParcalari.set(t.id, [p]);
    } else if (t.partyId) {
      (dagitilacak.get(t.partyId) ?? dagitilacak.set(t.partyId, []).get(t.partyId)!).push(t);
    }
  }
  const iadeler = g.tahsilatlar.filter((t) => t.tur === "iade");
  for (const t of iadeler) {
    if (!t.iadeKaynakId && t.partyId) (dagitilacak.get(t.partyId) ?? dagitilacak.set(t.partyId, []).get(t.partyId)!).push(t);
  }
  for (const [partyId, olaylar] of dagitilacak) {
    const sozlesmeler = g.sozlesmeler.filter((s) => s.partyId === partyId && (s.durum === "signed" || s.durum === "completed"));
    const parcalar = allocateCollections(
      sozlesmeler.map((s) => ({ id: s.id, amount: s.tutar, order: s.imzaTarihi ?? "9999" })),
      olaylar.map((o) => ({ id: o.id, kind: o.tur === "odeme" ? "payment" as const : "refund" as const, amount: o.tutar, date: o.tarih })),
    );
    for (const p of parcalar) {
      const o = olaylar.find((x) => x.id === p.eventId)!;
      const parca = { olayId: p.eventId, sozlesmeId: p.contractId, tutar: p.amount, tarih: p.date, paraBirimi: o.paraBirimi, kaynakTahsilat: null,
        eslesme: o.tur === "iade" ? "Kaynak tahsilat belirtilmemiş; son dağıtılandan düşüldü" : "Müşterinin sözleşmelerine eskiden yeniye dağıtıldı" };
      sonuc.push(parca);
      if (o.tur === "odeme") (kaynakParcalari.get(o.id) ?? kaynakParcalari.set(o.id, []).get(o.id)!).push(parca);
    }
  }
  for (const t of iadeler) {
    if (!t.iadeKaynakId) continue;
    const kaynak = kaynakParcalari.get(t.iadeKaynakId) ?? [];
    const toplam = kaynak.reduce((a, p) => a + p.tutar, 0);
    if (!toplam) { sonuc.push({ olayId: t.id, sozlesmeId: "", tutar: -t.tutar, tarih: t.tarih, paraBirimi: t.paraBirimi, kaynakTahsilat: t.iadeKaynakId, eslesme: "Kaynak tahsilat bulunamadı" }); continue; }
    let kalan = t.tutar;
    kaynak.forEach((p, i) => {
      const pay = i === kaynak.length - 1 ? kalan : Math.round((t.tutar * p.tutar) / toplam);
      kalan -= pay;
      if (pay) sonuc.push({ olayId: t.id, sozlesmeId: p.sozlesmeId, tutar: -pay, tarih: t.tarih, paraBirimi: t.paraBirimi, kaynakTahsilat: t.iadeKaynakId, eslesme: "Kaynak tahsilatla ilişkili iade" });
    });
  }
  return sonuc;
}

/* ─── Taslak döküm ─────────────────────────────────────────────────────── */

/**
 * Dönemin taslağı: dönemin kendi primleri + önceki onaylı dönemlerin
 * düzeltmeleri. Onaylı anahtar artık üretilmiyorsa hedefi 0.
 */
export function primHesapla(g: PrimGirdisi, donem: string): PrimSonucu {
  const D = donemBasi(donem);
  const onayliToplam = new Map<string, MOnayli & { toplam: number }>();
  for (const o of g.onaylilar) {
    const var_ = onayliToplam.get(o.anahtar);
    if (var_) { var_.toplam += o.tutar; if (o.surum === 0) Object.assign(var_, { ...o, toplam: var_.toplam }); }
    else onayliToplam.set(o.anahtar, { ...o, toplam: o.tutar });
  }
  const onceki = [...new Set(g.onaylilar.map((o) => o.donem))].filter((p) => p < D).sort();
  const satirlar: PrimSatiri[] = [];
  const eksikler: EksikKayit[] = [];
  const dislananlar: DislananKural[] = [];

  const isle = (P: string, yalnizFark: boolean) => {
    const h = donemHesabi(g, P);
    if (!yalnizFark) { eksikler.push(...h.eksikler); dislananlar.push(...h.dislananlar); }
    const uretilen = new Set<string>();
    for (const a of h.adaylar) {
      uretilen.add(a.anahtar);
      const o = onayliToplam.get(a.anahtar);
      const onayli = o ? o.toplam : null;
      const fark = a.tutar - (onayli ?? 0);
      if (yalnizFark && fark === 0) continue;
      if (onayli === null && a.tutar === 0) continue;
      satirlar.push({ ...a, onayli, fark, durum: onayli === null ? "yeni" : fark === 0 ? "onayli" : "duzeltme" });
    }
    for (const o of onayliToplam.values()) {
      if (o.donem !== P || uretilen.has(o.anahtar) || o.toplam === 0) continue;
      satirlar.push({
        anahtar: o.anahtar, personelId: o.personelId, ekip: o.ekip, kuralId: o.kuralId, kuralOzeti: o.kuralOzeti, kaynakTuru: o.kaynakTuru,
        kaynakId: o.kaynakId, kaynakRef: o.kaynakRef ?? "", olayTarihi: o.olayTarihi, donem: P, matrah: 0, oran: o.oran, sabitTutar: o.sabitTutar,
        tutar: 0, paraBirimi: o.paraBirimi, bilesenler: { aciklama: "Kaynak artık prim doğurmuyor (iptal, yeniden atama ya da bağ kaldırıldı)" },
        onayli: o.toplam, fark: -o.toplam, durum: "duzeltme",
      });
    }
  };
  for (const P of onceki) isle(P, true);
  isle(D, false);
  return { satirlar, eksikler, dislananlar };
}

/** Onay işlevine gidecek yük (her anahtar için hedef toplam). */
export function onayYuku(satirlar: PrimSatiri[]) {
  return satirlar.filter((s) => s.durum !== "onayli").map((s) => ({
    anahtar: s.anahtar, employee_id: s.personelId, ekip: s.ekip, kural_id: s.kuralId, kural_ozeti: s.kuralOzeti,
    kaynak_turu: s.kaynakTuru, kaynak_id: s.kaynakId, kaynak_ref: s.kaynakRef.slice(0, 200), olay_tarihi: s.olayTarihi,
    donem: s.donem, matrah: s.matrah, oran: s.oran, sabit_tutar: s.sabitTutar, tutar: s.tutar, para_birimi: s.paraBirimi,
    bilesenler: s.bilesenler,
  }));
}

/** Para birimine göre toplamlar (dövizli primler ayrı toplanır). */
export function paraToplamlari(satirlar: Pick<PrimSatiri, "paraBirimi" | "tutar" | "fark">[], alan: "tutar" | "fark" = "tutar") {
  const m = new Map<string, number>();
  for (const s of satirlar) m.set(s.paraBirimi, (m.get(s.paraBirimi) ?? 0) + s[alan]);
  return [...m].sort(([a], [b]) => (a === "TRY" ? -1 : b === "TRY" ? 1 : a.localeCompare(b)));
}

export const TUR_ADI: Record<PrimTur, string> = {
  sozlesme_yuzde: "İmzalı sözleşme yüzdesi",
  satis_sabit: "Satış başına sabit prim",
  tahsilat_yuzde: "Gerçekleşen tahsilat yüzdesi",
  satis_kademeli: "Kademeli satış primi",
  satis_hedef: "Satış hedef primi",
  yeni_musteri: "Yeni müşteri primi (ilk imzalı sözleşme)",
  atama_yuzde: "Atanan iş · sözleşme yüzdesi",
  is_sabit: "İş başına sabit prim",
  tamamlanan_is: "Tamamlanan iş primi",
  is_kademeli: "İş adedine göre kademeli prim",
  operasyon_hedef: "Operasyon hedef primi",
};
export const TUR_EKIBI: Record<PrimTur, PrimEkip> = {
  sozlesme_yuzde: "satis", satis_sabit: "satis", tahsilat_yuzde: "satis", satis_kademeli: "satis", satis_hedef: "satis", yeni_musteri: "satis",
  atama_yuzde: "operasyon", is_sabit: "operasyon", tamamlanan_is: "operasyon", is_kademeli: "operasyon", operasyon_hedef: "operasyon",
};
/** Türün izin verdiği olaylar (ilki varsayılan). */
export const TUR_OLAYLARI: Record<PrimTur, PrimOlay[]> = {
  sozlesme_yuzde: ["imza"], satis_sabit: ["imza"], tahsilat_yuzde: ["tahsilat"], satis_kademeli: ["imza"], satis_hedef: ["donem"], yeni_musteri: ["imza"],
  atama_yuzde: ["atama"], is_sabit: ["atama", "tamamlanma"], tamamlanan_is: ["tamamlanma"], is_kademeli: ["atama", "tamamlanma"], operasyon_hedef: ["donem"],
};
/*
  OPERASYON PRİMİNİN KİŞİ VE AY KURALI — TEK METİN (11.12.2026). Motor
  (aşağıdaki iş başına ve kademeli dallar), Prim Kuralları ekranı ve Prim
  Hesaplama'nın kaynak sütunu aynı yerden okur: ekranda yazan kural ile
  hesaplanan kural ayrışamaz. Hedef türü (dönem sonu) bir işin olayına
  bağlı değil, kuralın dışında.
*/
export function operasyonOlayi(tur: PrimTur | string, olay: PrimOlay | string): "atama" | "tamamlanma" | null {
  if (tur === "tamamlanan_is") return "tamamlanma";
  if (tur === "atama_yuzde") return "atama";
  if (tur === "is_sabit" || tur === "is_kademeli") return olay === "tamamlanma" ? "tamamlanma" : "atama";
  return null;
}
export const OPERASYON_OLAY_KURALI: Record<"atama" | "tamamlanma", string> = {
  atama: "Atama primi, işin ilk doğrulanmış atamasındaki asıl sorumluya, atamanın gerçekleştiği ayda bir kez yazılır. Devir atama primini taşımaz; sırf devir nedeniyle geçmiş tahakkuka eksi düzeltme açılmaz. İlk ataması doğrulanamayan iş “Atama bilgisi doğrulanamadı” olarak hesap dışında kalır.",
  tamamlanma: "Tamamlanma primi, teslim tarihindeki asıl sorumluya, teslim ayında yazılır.",
};
export const OPERASYON_OLAY_KISA: Record<"atama" | "tamamlanma", string> = {
  atama: "İlk doğrulanmış atamadaki asıl sorumlu · atama ayı · devir taşımaz",
  tamamlanma: "Teslim tarihindeki asıl sorumlu · teslim ayı",
};

export const OLAY_ADI: Record<PrimOlay, string> = { imza: "Sözleşme imzası", tahsilat: "Tahsilat / iade", atama: "İşe asıl sorumlu atanması", tamamlanma: "İşin tamamlanması", donem: "Dönem sonu (hedef)" };
