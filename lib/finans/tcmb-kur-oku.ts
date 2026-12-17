/*
  TCMB KUR BÜLTENİNİ OKUMA (15.12.2026). Hesap saf modülde
  (lib/finans/tcmb-kur.ts); burası yalnızca ağdan bülten getirir.

  Kaynak: TCMB gösterge kurları — güncel bülten <taban>/today.xml,
  geçmiş gün <taban>/YYYYMM/DDMMYYYY.xml. Hafta sonu ve resmî tatilde
  bülten yoktur (404): o gün için ÖNCEKİ iş gününün bülteni kullanılır.
  Bugünün bülteni 15:30'da yayımlanır; öncesinde dünkü geçerlidir.

  Kur alınamazsa (ağ, zaman aşımı) son başarılı bülten tarihiyle
  kullanılır; hiç yoksa çağıran "Kur alınamadı" yazar. Hata yutulmaz:
  günlüğe yazılır ve sonuçta `hata` olarak döner.

  Adres yalnızca ortamdan değişir (TCMB_KUR_ADRESI; kabul testinde
  erişilemeyen bir adresle "kur yok" hâli, kesilebilen yerel bir
  aktarıcıyla "son doğrulanan kur" hâli denenir); kullanıcı girdisi
  buraya ulaşmaz.
*/
import { arsivAdresi, tcmbBulteniOku, type TcmbBulteni } from "./tcmb-kur";
import { depodanOku, depoyaYaz } from "./tcmb-kur-deposu";

const TABAN = () => (process.env.TCMB_KUR_ADRESI || "https://www.tcmb.gov.tr/kurlar").replace(/\/$/, "");
/* Güncel bülten 30 dakika saklanır. TCMB_KUR_GUNCEL_SN yalnızca kabul testi için
   (ör. 5 sn): "kur alındı, sonra kaynak kesildi" hâli 30 dakika beklemeden ekranda
   denenebilsin. Geçersiz ya da boş değer varsayılana döner. */
const GUNCEL_SURE_MS = () => {
  const sn = Number(process.env.TCMB_KUR_GUNCEL_SN);
  return Number.isFinite(sn) && sn > 0 ? sn * 1000 : 30 * 60_000;
};
const GERI_GUN = 10;
const ESZAMANLI = 6;

/* Arşiv bülteni değişmez: bir kez okununca sunucu örneği ömrünce saklanır.
   `null` = o gün bülten yok (404). Hata saklanmaz. */
const arsiv = new Map<string, TcmbBulteni | null>();
let guncel: { b: TcmbBulteni; bitis: number } | null = null;
let sonBasarili: TcmbBulteni | null = null;

async function getir(url: string): Promise<string | null> {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(5000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`TCMB ${r.status}`);
  return r.text();
}

function hatirla(b: TcmbBulteni) {
  if (!sonBasarili || b.gun >= sonBasarili.gun) sonBasarili = b;
}

const gunGeri = (gun: string, n: number) => {
  const d = new Date(`${gun}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

async function arsivBulteni(gun: string, bugun: string): Promise<TcmbBulteni | null> {
  if (arsiv.has(gun)) return arsiv.get(gun)!;
  const xml = await getir(arsivAdresi(TABAN(), gun));
  const b = xml === null ? null : tcmbBulteniOku(xml);
  if (xml !== null && !b) throw new Error(`TCMB ${gun} bülteni okunamadı`);
  // Bugünün arşivi 15:30'dan önce yok: bugünün 404'ü saklanırsa akşam da "yok" sanılırdı.
  if (gun < bugun || b) {
    arsiv.set(gun, b);
    // Kesinleşmiş gün kalıcı önbelleğe de (tcmb_kur_gunleri): soğuk açılan örnek TCMB'ye yeniden gitmesin.
    await depoyaYaz(gun, b);
  }
  if (b) hatirla(b);
  return b;
}

/**
 * `gun` ya da öncesindeki en son bülten (arşivden geriye doğru; 404 = o gün
 * bülten yok, bir önceki güne bakılır). Ağ hatası 404 DEĞİLDİR: o günün
 * bülteni var olabilir, daha eskisine geçmek yanlış kurla çevirmek olur —
 * hata fırlatılır. Tek istisna BUGÜN: bugünün bülteni ya henüz yok (15:30)
 * ya da güncel bültenin kendisi; kaynağa ulaşılamıyorsa son doğrulanan
 * bülten kullanılır ve `yedek` işaretlenir (bakiye kartlarıyla aynı kural).
 * Eskiden bugünün isteği düşünce gün atlanıyor, sonuç listesinde kalan en
 * eski bülten sessizce kullanılıyordu.
 */
async function gunIcinArsiv(gun: string, bugun: string): Promise<{ b: TcmbBulteni | null; yedek: boolean }> {
  // İleri tarihli kayıt (ay sonuna yazılmış tahsilat) bugünün kuruyla: gelecek günün bülteni yok, her istekte 404 aranırdı.
  if (gun > bugun) gun = bugun;
  for (let i = 0; i <= GERI_GUN; i++) {
    const g = gunGeri(gun, i);
    try {
      const b = await arsivBulteni(g, bugun);
      if (b) return { b, yedek: false };
    } catch (e) {
      if (g === bugun && sonBasarili && sonBasarili.gun <= bugun) {
        console.error("[finans] TCMB bugünün bülteni alınamadı, son doğrulanan kur kullanılıyor:", e);
        return { b: sonBasarili, yedek: true };
      }
      throw e;
    }
  }
  return { b: null, yedek: false };
}

export type KurOkumasi = { bulten: TcmbBulteni | null; yedek: boolean; hata: boolean };

/** Güncel bülten (bakiye kartları). Alınamazsa son başarılı bülten (`yedek`). */
export async function guncelBulten(bugun: string): Promise<KurOkumasi> {
  if (guncel && guncel.bitis > Date.now()) return { bulten: guncel.b, yedek: false, hata: false };
  try {
    const xml = await getir(`${TABAN()}/today.xml`);
    const b = xml ? tcmbBulteniOku(xml) : (await gunIcinArsiv(bugun, bugun)).b;
    if (!b) throw new Error("TCMB güncel bülteni okunamadı");
    guncel = { b, bitis: Date.now() + GUNCEL_SURE_MS() };
    hatirla(b);
    return { bulten: b, yedek: false, hata: false };
  } catch (e) {
    console.error("[finans] TCMB güncel kuru alınamadı:", e);
    return { bulten: sonBasarili, yedek: Boolean(sonBasarili), hata: true };
  }
}

/**
 * Günlerin bültenleri (tahsilat kartı): gün → o gün için kullanılacak bülten.
 * Okunamayan gün eşlemeye GİRMEZ (`hata`); bugünün bülteni yerine son
 * doğrulanan kullanıldıysa `yedek`.
 */
export async function gunlerinBultenleri(gunler: readonly string[], bugun: string): Promise<{ eslesme: Record<string, TcmbBulteni>; yedek: boolean; hata: boolean }> {
  const tekil = [...new Set(gunler)].sort();
  let hata = false;
  let yedek = false;
  const eslesme: Record<string, TcmbBulteni> = {};
  if (!tekil.length) return { eslesme, yedek, hata };
  /* Kalıcı önbellekten aralığı TEK sorguda al (geriye GERI_GUN dahil: hafta
     sonu günü önceki cumaya bakar). Bellekte olan gün ezilmez. Bugünün
     "yok"u depoya hiç yazılmadığı için buradan gelmez. */
  const ilk = gunGeri(tekil[0], GERI_GUN);
  const son = tekil[tekil.length - 1] > bugun ? bugun : tekil[tekil.length - 1];
  if (ilk <= son) {
    for (const [g, b] of await depodanOku(ilk, son)) {
      if (!arsiv.has(g)) arsiv.set(g, b);
      if (b) hatirla(b);
    }
  }
  /* Aynı anda en çok ESZAMANLI gün ağa gider: Giderler listesi yüzlerce gün
     isteyebilir; hepsini birden açmak TCMB'nin hız sınırına çarpıyordu. */
  let sira = 0;
  const isci = async () => {
    while (sira < tekil.length) {
      const g = tekil[sira++];
      try {
        const r = await gunIcinArsiv(g, bugun);
        if (r.b) eslesme[g] = r.b; else hata = true;
        if (r.yedek) yedek = true;
      } catch (e) { hata = true; console.error(`[finans] TCMB ${g} kuru alınamadı:`, e); }
    }
  };
  await Promise.all(Array.from({ length: Math.min(ESZAMANLI, tekil.length) }, isci));
  return { eslesme, yedek, hata };
}
