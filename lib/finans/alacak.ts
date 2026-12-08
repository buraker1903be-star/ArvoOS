/*
  ALACAK KALEMLERİ VE TAHSİLAT DAĞITIMI (08.12.2026, Finans yenilemesi).

  Bir müşterinin alacak kalemleri: sözleşme taksitleri + ek hizmetler
  (müşteriye yansıtılan maliyet de ek hizmet kuralıyla). Tahsilatlar
  kalemlere şu sırayla dağıtılır:
    1. Belirli bir kaleme uygulanmış tahsilat önce o kaleme (fazlası havuza).
    2. Havuz (hedefsiz tahsilat + hedef fazlası − iade) vade sırasıyla.
  Eskiden (lib/taksit-dagitimi.ts) yalnızca taksitler ve yalnızca vade
  sırası vardı: ek hizmet dağıtıma girmiyor, "4. taksit için" alınan para
  1. taksidi kapatıyordu. Veritabanındaki uzlaştırma
  (arvo_reconcile_party_installments) aynı sırayı kullanır.

  Kısmi tahsilat kalemin kalanını düşürür. İptal edilen taksit dağıtıma
  girmez. Tutarlar kuruş (tamsayı); kayan nokta yok.

  Saf modül: birim testi tests/unit/finans-alacak.test.ts.
*/

export type AlacakTuru = "taksit" | "ek_hizmet" | "plansiz" | "borc";
export type AlacakDurumu = "tahsil_edildi" | "kismi" | "bekleyen" | "vadesi_gecen";

export type AlacakKalemi = {
  id: string;
  tur: AlacakTuru;
  partyId: string;
  contractId: string | null;
  vade: string | null;
  tutar: number;
  aciklama: string;
  iptal?: boolean;
};

export type DagitimHareketi = {
  id: string;
  tutar: number;
  tarih: string;
  /** Tahsilat (credit) mı, iade (debit + adjustment) mı. */
  tur: "tahsilat" | "iade";
  hedefKalemId?: string | null;
};

export type DagitilmisAlacak = AlacakKalemi & { odenen: number; kalan: number; durum: AlacakDurumu };

const vadeAnahtari = (v: string | null) => v ?? "9999-12-31";

export function alacaklariDagit(kalemler: AlacakKalemi[], hareketler: DagitimHareketi[], bugun: string): DagitilmisAlacak[] {
  const etkin = kalemler.filter((k) => !k.iptal);
  const odenen = new Map<string, number>(etkin.map((k) => [k.id, 0]));
  const tutari = new Map<string, number>(etkin.map((k) => [k.id, Math.max(0, Math.round(k.tutar))]));
  let havuz = 0;
  const sirali = [...hareketler].sort((a, b) => a.tarih.localeCompare(b.tarih) || a.id.localeCompare(b.id));
  for (const h of sirali) {
    const t = Math.max(0, Math.round(h.tutar));
    if (h.tur === "iade") { havuz -= t; continue; }
    const hedef = h.hedefKalemId && odenen.has(h.hedefKalemId) ? h.hedefKalemId : null;
    if (!hedef) { havuz += t; continue; }
    const bos = tutari.get(hedef)! - odenen.get(hedef)!;
    const uygulanan = Math.min(bos, t);
    odenen.set(hedef, odenen.get(hedef)! + uygulanan);
    havuz += t - uygulanan;
  }
  // İade havuzu eksiye düşürdüyse hedefli ödemelerden geri alınır (en geç vadeli kalemden).
  if (havuz < 0) {
    for (const k of [...etkin].sort((a, b) => vadeAnahtari(b.vade).localeCompare(vadeAnahtari(a.vade)))) {
      if (havuz >= 0) break;
      const geri = Math.min(odenen.get(k.id)!, -havuz);
      odenen.set(k.id, odenen.get(k.id)! - geri);
      havuz += geri;
    }
    havuz = Math.max(0, havuz);
  }
  for (const k of [...etkin].sort((a, b) => vadeAnahtari(a.vade).localeCompare(vadeAnahtari(b.vade)) || a.id.localeCompare(b.id))) {
    if (havuz <= 0) break;
    const bos = tutari.get(k.id)! - odenen.get(k.id)!;
    const uygulanan = Math.min(bos, havuz);
    odenen.set(k.id, odenen.get(k.id)! + uygulanan);
    havuz -= uygulanan;
  }
  return kalemler.map((k) => {
    if (k.iptal) return { ...k, odenen: 0, kalan: 0, durum: "tahsil_edildi" as const };
    const o = odenen.get(k.id)!;
    const kalan = tutari.get(k.id)! - o;
    const durum: AlacakDurumu = kalan === 0 ? "tahsil_edildi" : k.vade && k.vade < bugun ? "vadesi_gecen" : o > 0 ? "kismi" : "bekleyen";
    return { ...k, odenen: o, kalan, durum };
  });
}

export const ALACAK_DURUM_ADI: Record<AlacakDurumu, string> = {
  tahsil_edildi: "Tahsil edildi",
  kismi: "Kısmi tahsil",
  bekleyen: "Bekleyen",
  vadesi_gecen: "Vadesi geçen",
};

/** Ek hizmet hareketinin açıklamasındaki ön ek (cari_liste ve bakiye kuralıyla aynı). */
export const EK_HIZMET_ONEKI = "Ek hizmet · ";
export const ekHizmetMi = (h: { entry_type: string; source_type: string | null; description: string | null }) =>
  h.entry_type === "debit" && h.source_type === "manual" && (h.description ?? "").startsWith(EK_HIZMET_ONEKI);
export const ekHizmetAdi = (aciklama: string) => aciklama.startsWith(EK_HIZMET_ONEKI) ? aciklama.slice(EK_HIZMET_ONEKI.length) : aciklama;

/** Tarih aralığı sınıflandırması (Genel Bakış kartları ve Tahsilatlar sekmeleri aynı tanımı kullanır). */
export function buHaftaninSonu(bugun: string): string {
  const d = new Date(`${bugun}T00:00:00Z`);
  const gun = d.getUTCDay(); // 0 pazar
  const kalan = gun === 0 ? 0 : 7 - gun;
  d.setUTCDate(d.getUTCDate() + kalan);
  return d.toISOString().slice(0, 10);
}
