import { kurusOku } from "./turkish-amount";
import { TUR_EKIBI, TUR_OLAYLARI, type PrimTur } from "./prim-motoru";

/*
  PRİM KURALI FORMU (10.12.2026): çekmecedeki formun sunucuda okunması.
  Saf; testi tests/unit/prim-kurali-formu.test.ts.

  Tutarlar Türkçe yazımla (kurusOku: "1.500" bin ayırıcılı), yüzde
  virgüllü olabilir ("2,5"). Türün gerektirdiği alan eksikse hata — boş
  kalan oranı 0 sayıp "kural kaydedildi" demek, hiç prim doğurmayan bir
  kural bırakırdı.
*/

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GUN = /^\d{4}-\d{2}-\d{2}$/;
const YUZDE_TURLERI: PrimTur[] = ["sozlesme_yuzde", "tahsilat_yuzde", "atama_yuzde"];
const SABIT_TURLERI: PrimTur[] = ["satis_sabit", "is_sabit"];
const IKISI_TURLERI: PrimTur[] = ["yeni_musteri", "tamamlanan_is", "satis_hedef", "operasyon_hedef"];
const KADEMELI: PrimTur[] = ["satis_kademeli", "is_kademeli"];

export type KuralKaydi = {
  ad: string; ekip: "satis" | "operasyon"; tur: PrimTur; olay: string;
  kapsam_personel: string[]; kapsam_departman: string[];
  gecerli_bas: string; gecerli_bit: string | null;
  matrah: "kdv_dahil" | "kdv_haric";
  oran: number | null; sabit_tutar: number | null; para_birimi: string;
  kademeler: { esik: number; oran: number | null; tutar: number | null }[];
  kademe_yontemi: "asan_kisim" | "toplam" | null;
  hedef_esigi: number; hedef_idleri: string[]; birlikte_kurallar: string[]; oncelik: number; aciklama: string | null;
};

export function yuzdeOku(metin: string): number | null {
  const t = metin.trim().replace("%", "").replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  if (!/^\d{1,3}(\.\d{1,3})?$/.test(t)) return NaN;
  return Number(t);
}

export function kuralFormunuOku(al: (k: string) => string, hepsi: (k: string) => string[]): { hata: string } | { kayit: KuralKaydi } {
  const ad = al("ad").trim();
  const tur = al("tur") as PrimTur;
  if (ad.length < 2 || ad.length > 120) return { hata: "Kural adı 2–120 karakter olmalı." };
  if (!(tur in TUR_EKIBI)) return { hata: "Prim türünü seçin." };
  const olaylar = TUR_OLAYLARI[tur];
  const olay = al("olay") || olaylar[0];
  if (!olaylar.includes(olay as never)) return { hata: "Bu prim türü seçilen olaydan doğmaz." };
  const gecerliBas = al("gecerli_bas");
  const gecerliBit = al("gecerli_bit") || null;
  if (!GUN.test(gecerliBas)) return { hata: "Geçerlilik başlangıcını seçin." };
  if (gecerliBit && (!GUN.test(gecerliBit) || gecerliBit < gecerliBas)) return { hata: "Geçerlilik bitişi başlangıçtan önce olamaz." };
  const kimlikler = (k: string) => hepsi(k).filter((x) => UUID.test(x));
  const paraBirimi = al("para_birimi") === "USD" ? "USD" : "TRY";

  let oran: number | null = yuzdeOku(al("oran"));
  if (Number.isNaN(oran) || (oran !== null && (oran <= 0 || oran > 100))) return { hata: "Oran 0 ile 100 arasında olmalı (ör. 5 ya da 2,5)." };
  let sabit: number | null = al("sabit_tutar").trim() ? kurusOku(al("sabit_tutar")) : null;
  if (sabit !== null && (!Number.isFinite(sabit) || sabit <= 0)) return { hata: "Sabit prim tutarı geçersiz." };

  if (YUZDE_TURLERI.includes(tur)) { if (oran === null) return { hata: "Bu türde oran zorunlu." }; sabit = null; }
  if (SABIT_TURLERI.includes(tur)) { if (sabit === null) return { hata: "Bu türde sabit tutar zorunlu." }; oran = null; }
  if (IKISI_TURLERI.includes(tur)) {
    const hesap = al("hesap") === "sabit" ? "sabit" : "oran";
    if (hesap === "oran") { if (oran === null) return { hata: "Oranı yazın ya da sabit tutar seçin." }; sabit = null; }
    else { if (sabit === null) return { hata: "Sabit tutarı yazın ya da oran seçin." }; oran = null; }
  }

  let kademeler: KuralKaydi["kademeler"] = [];
  let yontem: KuralKaydi["kademe_yontemi"] = null;
  if (KADEMELI.includes(tur)) {
    oran = null; sabit = null;
    const birim = tur === "is_kademeli" && al("kademe_birimi") === "tutar" ? "tutar" : "oran";
    const esikler = hepsi("kademe_esik");
    const degerler = hepsi("kademe_deger");
    for (let i = 0; i < Math.max(esikler.length, degerler.length); i++) {
      const e = (esikler[i] ?? "").trim();
      const d = (degerler[i] ?? "").trim();
      if (!e && !d) continue;
      // Satışta eşik TL tutardır; iş adedinde adet.
      const esik = tur === "is_kademeli" ? (/^\d+$/.test(e || "0") ? Number(e || "0") : NaN) : (e ? kurusOku(e) : 0);
      if (!Number.isFinite(esik) || esik < 0) return { hata: `${i + 1}. kademenin eşiği geçersiz.` };
      if (birim === "oran") {
        const o = yuzdeOku(d);
        if (o === null || Number.isNaN(o) || o <= 0 || o > 100) return { hata: `${i + 1}. kademenin oranı geçersiz.` };
        kademeler.push({ esik, oran: o, tutar: null });
      } else {
        const t = kurusOku(d);
        if (!Number.isFinite(t) || t <= 0) return { hata: `${i + 1}. kademenin tutarı geçersiz.` };
        kademeler.push({ esik, oran: null, tutar: t });
      }
    }
    if (!kademeler.length) return { hata: "En az bir kademe yazın." };
    kademeler = kademeler.sort((a, b) => a.esik - b.esik);
    if (new Set(kademeler.map((k) => k.esik)).size !== kademeler.length) return { hata: "İki kademenin eşiği aynı olamaz." };
    if (kademeler[0].esik !== 0) kademeler = [{ esik: 0, oran: birim === "oran" ? 0 : null, tutar: birim === "tutar" ? 0 : null }, ...kademeler];
    const y = al("kademe_yontemi");
    if (y !== "asan_kisim" && y !== "toplam") return { hata: "Kademe oranının eşiği aşan kısma mı, toplam matraha mı uygulanacağını seçin." };
    yontem = y;
  }

  const hedefEsigi = yuzdeOku(al("hedef_esigi") || "100");
  if (hedefEsigi === null || Number.isNaN(hedefEsigi) || hedefEsigi <= 0 || hedefEsigi > 1000) return { hata: "Hedef eşiği geçersiz." };
  const oncelik = Number(al("oncelik") || "100");
  if (!Number.isInteger(oncelik) || oncelik < 1 || oncelik > 1000) return { hata: "Öncelik 1–1000 arasında bir sayı olmalı." };
  const aciklama = al("aciklama").trim().slice(0, 500) || null;

  return {
    kayit: {
      ad, ekip: TUR_EKIBI[tur], tur, olay, kapsam_personel: kimlikler("kapsam_personel"), kapsam_departman: kimlikler("kapsam_departman"),
      gecerli_bas: gecerliBas, gecerli_bit: gecerliBit, matrah: al("matrah") === "kdv_haric" ? "kdv_haric" : "kdv_dahil",
      oran, sabit_tutar: sabit, para_birimi: paraBirimi, kademeler, kademe_yontemi: yontem, hedef_esigi: hedefEsigi,
      hedef_idleri: kimlikler("hedef_idleri"), birlikte_kurallar: kimlikler("birlikte_kurallar"), oncelik, aciklama,
    },
  };
}

/** Onaylı satırı olan kuralda değişmesine izin verilen alanlar (geçmiş dönemi yeniden yazmasın). */
export const ONAYLI_KURALDA_DEGISEBILIR = ["ad", "aciklama", "gecerli_bit"] as const;

/** Onaylı kuralda hesap alanlarından biri değişiyor mu. */
export function hesapAlaniDegisti(eski: Record<string, unknown>, yeni: KuralKaydi): string | null {
  const ayni = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const sayi = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  const kiyas: [string, unknown, unknown][] = [
    ["Prim türü", eski.tur, yeni.tur], ["Olay", eski.olay, yeni.olay], ["Matrah", eski.matrah, yeni.matrah],
    ["Oran", sayi(eski.oran), yeni.oran], ["Sabit tutar", sayi(eski.sabit_tutar), yeni.sabit_tutar], ["Para birimi", eski.para_birimi, yeni.para_birimi],
    ["Kademeler", ((eski.kademeler as KuralKaydi["kademeler"]) ?? []).map((k) => [Number(k.esik), sayi(k.oran), sayi(k.tutar)]), yeni.kademeler.map((k) => [k.esik, k.oran, k.tutar])],
    ["Kademe yöntemi", eski.kademe_yontemi ?? null, yeni.kademe_yontemi], ["Hedef eşiği", sayi(eski.hedef_esigi), yeni.hedef_esigi],
    ["Kapsam", [...((eski.kapsam_personel as string[]) ?? [])].sort(), [...yeni.kapsam_personel].sort()],
    ["Departman kapsamı", [...((eski.kapsam_departman as string[]) ?? [])].sort(), [...yeni.kapsam_departman].sort()],
    ["Birlikte uygulanan kurallar", [...((eski.birlikte_kurallar as string[]) ?? [])].sort(), [...yeni.birlikte_kurallar].sort()],
    ["Bağlı hedefler", [...((eski.hedef_idleri as string[]) ?? [])].sort(), [...yeni.hedef_idleri].sort()],
    ["Öncelik", sayi(eski.oncelik), yeni.oncelik], ["Geçerlilik başlangıcı", eski.gecerli_bas, yeni.gecerli_bas],
  ];
  const degisen = kiyas.find(([, a, b]) => !ayni(a, b));
  return degisen ? degisen[0] : null;
}
