import { alacaklariDagit, ekHizmetMi, type DagitilmisAlacak, type DagitimHareketi, type AlacakKalemi } from "./alacak";

/*
  ALACAK KALEMLERİ (18.12.2026'da lib/finans/veri.ts'ten ayrıldı). Saf
  hesap: okuma ve yetki veri.ts'te kaldı, bu dosya Next'e ve Supabase'e
  dokunmuyor — böylece birim testi alacakları gerçek kural ile kurabiliyor
  (tests/unit/finans-alacak-kalemleri.test.ts). veri.ts aynı adları
  yeniden dışa aktarıyor; çağıranlar değişmedi.
*/

export type Musteri = {
  id: string; party_type: string; name: string; email: string | null; phone: string | null; address: string | null;
  tax_number: string | null; tax_office: string | null; musteri_tipi: string | null; arsivlendi_at: string | null; created_at: string;
};
export type Sozlesme = {
  id: string; contract_no: string; title: string; amount: number; currency: string; status: string; signed_at: string | null;
  created_at: string; due_date: string | null; party_id: string | null; payment_plan_id: string | null; workflow_id: string | null;
};
export type Kayit = {
  id: string; party_id: string; entry_type: string; source_type: string | null; amount: number; currency: string; description: string | null;
  transaction_date: string; due_date: string | null; contract_id: string | null; uygulanan_taksit_id: string | null;
  uygulanan_hareket_id: string | null; payment_plan_id: string | null; odeme_yontemi: string | null; reference_no: string | null; kaynak_maliyet_id: string | null; created_at: string;
};
export type TaksitPlani = { contract_id: string | null; party_id: string | null; status: string };
export type Taksit = { id: string; installment_no: number; due_date: string | null; amount: number; status: string; payment_plan_id: string; payment_plans: TaksitPlani | null };
export type TaksitHam = Omit<Taksit, "payment_plans"> & { payment_plans: TaksitPlani | TaksitPlani[] | null };

export type AlacakSatiri = DagitilmisAlacak & { paraBirimi: string; sozlesmeNo: string | null; musteriAdi: string; taksitNo: number | null };

const SOZLESME_ALACAK_DURUMLARI = new Set(["signed", "completed"]);

export const kalemKimligi = { taksit: (id: string) => `taksit:${id}`, hareket: (id: string) => `hareket:${id}`, plansiz: (id: string) => `plansiz:${id}` };


/**
 * Alacak kalemleri + dağıtım. Kalemlerin toplamı cari bakiyenin borcuyla
 * aynı kuralda (account-balances.ts): imzalı sözleşmesi olan müşteride
 * sözleşme tutarları (taksitler + plana girmemiş kısım) + ek hizmetler;
 * olmayanda defter borçları.
 */
export function alacaklariKur(v: AlacakVerisi): AlacakSatiri[] {
  const musteriAdi = new Map(v.musteriler.map((m) => [m.id, m.name]));
  const sozlesmeById = new Map(v.sozlesmeler.map((s) => [s.id, s]));
  const kalemler = new Map<string, (AlacakKalemi & { paraBirimi: string; sozlesmeNo: string | null; taksitNo: number | null })[]>();
  const ekle = (partyId: string, k: AlacakKalemi & { paraBirimi: string; sozlesmeNo: string | null; taksitNo: number | null }) => {
    const l = kalemler.get(partyId) ?? []; l.push(k); kalemler.set(partyId, l);
  };
  const imzaliMusteri = new Set<string>();
  const planlanan = new Map<string, number>();
  for (const t of v.taksitler) {
    const s = t.payment_plans?.contract_id ? sozlesmeById.get(t.payment_plans.contract_id) : null;
    if (!s || !s.party_id || !SOZLESME_ALACAK_DURUMLARI.has(s.status) || t.payment_plans?.status === "cancelled") continue;
    if (t.status !== "cancelled") planlanan.set(s.id, (planlanan.get(s.id) ?? 0) + Number(t.amount));
    ekle(s.party_id, {
      id: kalemKimligi.taksit(t.id), tur: "taksit", partyId: s.party_id, contractId: s.id, vade: t.due_date, tutar: Number(t.amount),
      aciklama: `${s.contract_no} · ${t.installment_no}. taksit`, iptal: t.status === "cancelled", paraBirimi: s.currency || "TRY", sozlesmeNo: s.contract_no, taksitNo: t.installment_no,
    });
  }
  for (const s of v.sozlesmeler) {
    if (!s.party_id || !SOZLESME_ALACAK_DURUMLARI.has(s.status)) continue;
    imzaliMusteri.add(s.party_id);
    const kalan = Number(s.amount) - (planlanan.get(s.id) ?? 0);
    if (kalan > 0) ekle(s.party_id, {
      id: kalemKimligi.plansiz(s.id), tur: "plansiz", partyId: s.party_id, contractId: s.id, vade: s.due_date, tutar: kalan,
      aciklama: `${s.contract_no} · plana girmemiş tutar`, paraBirimi: s.currency || "TRY", sozlesmeNo: s.contract_no, taksitNo: null,
    });
  }
  const hareketler = new Map<string, DagitimHareketi[]>();
  for (const k of v.kayitlar) {
    if (ekHizmetMi(k)) {
      /*
        Taksit planına DAHİL edilmiş ek hizmet ayrı kalem değildir: tutarı
        planın toplamına ve taksitlere zaten girdi (arvo_ek_hizmet_taksitlere,
        bağ account_entries.payment_plan_id). Eskiden burada bir kez daha
        kalem olarak ekleniyordu; alacak iki kez sayılıyor, tahsilat vade
        sırasıyla önce bu kaleme düşüyor ve son taksit ek hizmet kadar açık
        kalıyordu — SOZ-2026-000059: ekstre ₺0,00 kapanırken 3. taksit
        ₺7.000 "vadesi geçen" (18.12.2026). Cari bakiyesi bu yüzden
        etkilenmiyordu: o sözleşme tutarı + ek hizmetten hesaplanıyor.
        Plana dahil edilmemiş ek hizmet ayrı kalem olmaya devam eder.
      */
      if (k.payment_plan_id) continue;
      const s = k.contract_id ? sozlesmeById.get(k.contract_id) : null;
      ekle(k.party_id, {
        id: kalemKimligi.hareket(k.id), tur: "ek_hizmet", partyId: k.party_id, contractId: k.contract_id, vade: k.due_date ?? k.transaction_date,
        tutar: Number(k.amount), aciklama: k.description ?? "Ek hizmet", paraBirimi: k.currency || "TRY", sozlesmeNo: s?.contract_no ?? null, taksitNo: null,
      });
      continue;
    }
    if (k.entry_type === "credit" || (k.entry_type === "debit" && k.source_type === "adjustment")) {
      const l = hareketler.get(k.party_id) ?? [];
      l.push({
        id: k.id, tutar: Number(k.amount), tarih: k.transaction_date, tur: k.entry_type === "credit" ? "tahsilat" : "iade",
        hedefKalemId: k.uygulanan_taksit_id ? kalemKimligi.taksit(k.uygulanan_taksit_id) : k.uygulanan_hareket_id ? kalemKimligi.hareket(k.uygulanan_hareket_id) : null,
      });
      hareketler.set(k.party_id, l);
      continue;
    }
    // Sözleşmesiz müşterinin elle borcu (sözleşmeli müşteride bakiye kuralı bunu saymaz).
    if (k.entry_type === "debit" && !imzaliMusteri.has(k.party_id) && k.source_type !== "crm_contract") {
      ekle(k.party_id, {
        id: kalemKimligi.hareket(k.id), tur: "borc", partyId: k.party_id, contractId: k.contract_id, vade: k.due_date ?? k.transaction_date,
        tutar: Number(k.amount), aciklama: k.description ?? "Borç", paraBirimi: k.currency || "TRY", sozlesmeNo: null, taksitNo: null,
      });
    }
  }
  const sonuc: AlacakSatiri[] = [];
  for (const [partyId, liste] of kalemler) {
    const ek = new Map(liste.map((k) => [k.id, k]));
    for (const d of alacaklariDagit(liste, hareketler.get(partyId) ?? [], v.bugun)) {
      const x = ek.get(d.id)!;
      if (d.iptal) continue;
      sonuc.push({ ...d, paraBirimi: x.paraBirimi, sozlesmeNo: x.sozlesmeNo, taksitNo: x.taksitNo, musteriAdi: musteriAdi.get(partyId) ?? "—" });
    }
  }
  return sonuc.sort((a, b) => (a.vade ?? "9999").localeCompare(b.vade ?? "9999") || a.musteriAdi.localeCompare(b.musteriAdi, "tr"));
}

/** alacaklariKur'un girdisi: finansVerisi'nin döndürdüğü şeklin alt kümesi. */
export type AlacakVerisi = { musteriler: Pick<Musteri, "id" | "name">[]; sozlesmeler: Sozlesme[]; kayitlar: Kayit[]; taksitler: Taksit[]; bugun: string };
