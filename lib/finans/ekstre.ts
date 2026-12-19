/*
  CARİ EKSTRE (08.12.2026, Finans yenilemesi).

  Hareketler cari bakiyenin kuralıyla kurulur (app/panel/finance/
  account-balances.ts → buildAccountBalances): müşterinin imzalı/tamamlanmış
  sözleşmesi varsa borç = sözleşme tutarları + ek hizmetler; yoksa defterin
  borç kayıtları. Sözleşmenin imzada yazılan cari borcu (debit +
  crm_contract) sözleşmenin kendisiyle AYNI etkidir — ikisi birden
  sayılmaz. Fatura hareket değildir (finans_faturalari bakiyeye dokunmaz),
  bu yüzden "sözleşme + bağlı fatura" çift sayımı da oluşmaz.

  Açılış bakiyesi = başlangıçtan ÖNCEKİ hareketler; kapanış = açılış +
  dönem hareketleri = dönemin sonuna kadarki hareketler. İade borç
  tarafında (bakiyeyi artırır), tahsilat alacak tarafında. Bakiye işaretli:
  eksi = müşterinin alacağı (fazla ödeme). Tutarlar kuruş.

  Saf modül: birim testi tests/unit/finans-ekstre.test.ts.
*/

export type CariKaynakTuru = "sozlesme" | "ek_hizmet" | "tahsilat" | "iade" | "hareket";
export type CariHareket = {
  id: string;
  tarih: string;
  aciklama: string;
  borc: number;
  alacak: number;
  kaynak: { tur: CariKaynakTuru; id: string; contractId?: string | null };
};

export type EkstreSozlesmesi = { id: string; contract_no: string; title: string; amount: number; status: string; tarih: string };
export type EkstreKaydi = {
  id: string;
  entry_type: string;
  source_type: string | null;
  amount: number;
  description: string | null;
  transaction_date: string;
  contract_id?: string | null;
};

const SOZLESME_BORCU_DURUMLARI = new Set(["signed", "completed"]);

export function cariHareketleri({ sozlesmeler, kayitlar }: { sozlesmeler: EkstreSozlesmesi[]; kayitlar: EkstreKaydi[] }): CariHareket[] {
  const imzali = sozlesmeler.filter((s) => SOZLESME_BORCU_DURUMLARI.has(s.status));
  const sonuc: CariHareket[] = [];
  if (imzali.length) {
    for (const s of imzali) {
      sonuc.push({ id: `sozlesme:${s.id}`, tarih: s.tarih, aciklama: `${s.contract_no} · ${s.title}`, borc: Number(s.amount), alacak: 0, kaynak: { tur: "sozlesme", id: s.id, contractId: s.id } });
    }
  }
  for (const k of kayitlar) {
    const tutar = Number(k.amount);
    const aciklama = k.description ?? "";
    if (k.entry_type === "credit") {
      sonuc.push({ id: k.id, tarih: k.transaction_date, aciklama: aciklama || "Tahsilat", borc: 0, alacak: tutar, kaynak: { tur: "tahsilat", id: k.id, contractId: k.contract_id ?? null } });
    } else if (k.source_type === "adjustment") {
      sonuc.push({ id: k.id, tarih: k.transaction_date, aciklama: aciklama || "İade", borc: tutar, alacak: 0, kaynak: { tur: "iade", id: k.id } });
    } else if (k.source_type === "manual" && aciklama.startsWith("Ek hizmet · ")) {
      sonuc.push({ id: k.id, tarih: k.transaction_date, aciklama, borc: tutar, alacak: 0, kaynak: { tur: "ek_hizmet", id: k.id, contractId: k.contract_id ?? null } });
    } else if (!imzali.length) {
      // Sözleşmesiz müşteri: defterin borcu bakiyenin kaynağı.
      sonuc.push({ id: k.id, tarih: k.transaction_date, aciklama: aciklama || "Borç", borc: tutar, alacak: 0, kaynak: { tur: k.source_type === "crm_contract" ? "sozlesme" : "hareket", id: k.id, contractId: k.contract_id ?? null } });
    }
    // İmzalı sözleşmesi olan müşteride crm_contract borcu ve diğer elle borçlar sayılmaz (bakiye kuralı).
  }
  const sira: Record<CariKaynakTuru, number> = { sozlesme: 0, ek_hizmet: 1, hareket: 2, iade: 3, tahsilat: 4 };
  return sonuc.sort((a, b) => a.tarih.localeCompare(b.tarih) || sira[a.kaynak.tur] - sira[b.kaynak.tur] || a.id.localeCompare(b.id));
}

/* Hesap yalnızca tarih, borç ve alacağa bakar; tedarikçi ekstresi de aynı
   işlevi kullanıyor (lib/finans/tedarikci-cari.ts), satır türü ona göre. */
type EkstreHareketi = { tarih: string; borc: number; alacak: number };
export type EkstreSatiri<T extends EkstreHareketi = CariHareket> = T & { bakiye: number };
export type Ekstre<T extends EkstreHareketi = CariHareket> = { bas: string; bit: string; acilis: number; satirlar: EkstreSatiri<T>[]; donemBorc: number; donemAlacak: number; kapanis: number };

export function ekstreKur<T extends EkstreHareketi = CariHareket>(hareketler: T[], bas: string, bit: string): Ekstre<T> {
  let acilis = 0;
  for (const h of hareketler) if (h.tarih < bas) acilis += h.borc - h.alacak;
  let bakiye = acilis;
  let donemBorc = 0;
  let donemAlacak = 0;
  const satirlar: EkstreSatiri<T>[] = [];
  for (const h of hareketler) {
    if (h.tarih < bas || h.tarih > bit) continue;
    bakiye += h.borc - h.alacak;
    donemBorc += h.borc;
    donemAlacak += h.alacak;
    satirlar.push({ ...h, bakiye });
  }
  return { bas, bit, acilis, satirlar, donemBorc, donemAlacak, kapanis: acilis + donemBorc - donemAlacak };
}

/** Bakiye görünümü: eksi bakiye "alacaklı" (müşteri fazla ödemiş). */
export const bakiyeYonu = (bakiye: number) => (bakiye > 0 ? "borçlu" : bakiye < 0 ? "alacaklı" : "kapalı");
