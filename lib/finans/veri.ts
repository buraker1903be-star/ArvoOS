import "server-only";
import { getPanelContext } from "@/lib/panel-context";
import { assertModuleKeyAccess } from "@/lib/role-permissions";
import { todayInIstanbul } from "@/lib/istanbul-date";
import { tumSatirlar } from "@/lib/rapor-okuma";
import { birimToplamlari, type BirimToplami } from "./liste-motoru";
import { alacaklariDagit, buHaftaninSonu, ekHizmetMi, type AlacakKalemi, type DagitilmisAlacak, type DagitimHareketi } from "./alacak";

/*
  FİNANS VERİ KATMANI (08.12.2026, Finans yenilemesi).

  Genel Bakış kartları, Tahsilatlar sekmeleri, Müşteriler listesi ve alacak
  detayı aynı okumayı ve aynı dağıtımı kullanır: kart ile açtığı liste aynı
  kapsamı sayar (Operasyon Genel Bakış'taki "kart = liste" kuralı). Eskiden
  genel bakış, müşteri listesi ve rapor açık alacağı üç ayrı yoldan
  hesaplıyordu.

  Yetki: Finans modülü + finance.gor (sayfanın kapısıyla aynı). Okumalar
  oturumun RLS'li istemcisiyle; kurum sınırı RLS'te ve her sorgudaki
  organization_id'de.

  Para birimi: TRY dışındaki sözleşmenin kalemleri listede kendi birimiyle
  görünür ama TRY toplamlarına KATILMAZ (dönüşüm kuralı yok).
*/

export type FinansBaglami = Awaited<ReturnType<typeof finansBaglami>>;

export async function finansBaglami() {
  const context = await getPanelContext();
  if (!context.modules.some((m) => m.code === "finance")) throw new Error("Finans modülüne erişiminiz yok.");
  if (!context.isPlatformOwner && !context.izin("finance.gor")) throw new Error("Finans tutarlarını görme yetkiniz yok.");
  assertModuleKeyAccess(context.membership.role, "finance", context.hiddenModuleKeys);
  return context;
}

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
  uygulanan_hareket_id: string | null; odeme_yontemi: string | null; reference_no: string | null; kaynak_maliyet_id: string | null; created_at: string;
};
type TaksitPlani = { contract_id: string | null; party_id: string | null; status: string };
type Taksit = { id: string; installment_no: number; due_date: string | null; amount: number; status: string; payment_plan_id: string; payment_plans: TaksitPlani | null };
type TaksitHam = Omit<Taksit, "payment_plans"> & { payment_plans: TaksitPlani | TaksitPlani[] | null };

export type AlacakSatiri = DagitilmisAlacak & { paraBirimi: string; sozlesmeNo: string | null; musteriAdi: string; taksitNo: number | null };

const SOZLESME_ALACAK_DURUMLARI = new Set(["signed", "completed"]);

export const kalemKimligi = { taksit: (id: string) => `taksit:${id}`, hareket: (id: string) => `hareket:${id}`, plansiz: (id: string) => `plansiz:${id}` };

/**
 * Müşteriler, sözleşmeler, defter ve taksitler — tek okuma; hepsi sayfalı (satır tavanı sessizce kırpmasın).
 * Yalnız istemci ve kurum kimliği gerekiyor: Tahsilat ve Alacak raporu (RPR-03) kendi yetki denetimli
 * istemcisiyle aynı alacak kalemlerini kuruyor (Tahsilatlar → Vadesi geçen karşılaştırması).
 */
export async function finansVerisi(ctx: { supabase: FinansBaglami["supabase"]; membership: { organization_id: string } }) {
  const { supabase, membership } = ctx;
  const org = membership.organization_id;
  const [musteriler, sozlesmeler, kayitlar, taksitlerHam] = await Promise.all([
    tumSatirlar<Musteri>("müşteriler", (a, b) => supabase.from("account_parties")
      .select("id,party_type,name,email,phone,address,tax_number,tax_office,musteri_tipi,arsivlendi_at,created_at")
      .eq("organization_id", org).order("name").order("id").range(a, b)),
    tumSatirlar<Sozlesme>("sözleşmeler", (a, b) => supabase.from("crm_contracts")
      .select("id,contract_no,title,amount,currency,status,signed_at,created_at,due_date,party_id,payment_plan_id,workflow_id")
      .eq("organization_id", org).not("party_id", "is", null).order("id").range(a, b)),
    tumSatirlar<Kayit>("cari hareketler", (a, b) => supabase.from("account_entries")
      .select("id,party_id,entry_type,source_type,amount,currency,description,transaction_date,due_date,contract_id,uygulanan_taksit_id,uygulanan_hareket_id,odeme_yontemi,reference_no,kaynak_maliyet_id,created_at")
      .eq("organization_id", org).order("transaction_date").order("id").range(a, b)),
    tumSatirlar<TaksitHam>("taksitler", (a, b) => supabase.from("payment_installments")
      .select("id,installment_no,due_date,amount,status,payment_plan_id,payment_plans!inner(contract_id,party_id,status)")
      .eq("organization_id", org).order("id").range(a, b)),
  ]);
  /* Gömülü plan tek satır (çoka-bir); istemci tipi dizi diyor, iki biçim de karşılanıyor. */
  const taksitler: Taksit[] = taksitlerHam.map((t) => ({ ...t, payment_plans: Array.isArray(t.payment_plans) ? t.payment_plans[0] ?? null : t.payment_plans }));
  return { musteriler, sozlesmeler, kayitlar, taksitler, bugun: todayInIstanbul() };
}

export type FinansVerisi = Awaited<ReturnType<typeof finansVerisi>>;

/**
 * Alacak kalemleri + dağıtım. Kalemlerin toplamı cari bakiyenin borcuyla
 * aynı kuralda (account-balances.ts): imzalı sözleşmesi olan müşteride
 * sözleşme tutarları (taksitler + plana girmemiş kısım) + ek hizmetler;
 * olmayanda defter borçları.
 */
export function alacaklariKur(v: FinansVerisi): AlacakSatiri[] {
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

/* ── Kapsamlar: kart ile liste aynı süzgeci kullanır ───────────── */
export const TRY = (s: { paraBirimi: string }) => s.paraBirimi === "TRY";
export type VadeSuzgeci = "tumu" | "bu-hafta" | "bu-ay" | "gelecek";
export const VADE_SUZGECLERI: VadeSuzgeci[] = ["tumu", "bu-hafta", "bu-ay", "gelecek"];

export function ayinSonu(bugun: string) {
  const [y, m] = bugun.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
export const ayinBasi = (bugun: string) => `${bugun.slice(0, 7)}-01`;

export function vadeUyar(vade: string | null, s: VadeSuzgeci, bugun: string) {
  if (s === "tumu") return true;
  if (!vade) return s === "gelecek";
  if (s === "bu-hafta") return vade >= bugun && vade <= buHaftaninSonu(bugun);
  if (s === "bu-ay") return vade >= ayinBasi(bugun) && vade <= ayinSonu(bugun);
  return vade > ayinSonu(bugun);
}

export const acikAlacaklar = (a: AlacakSatiri[]) => a.filter((x) => x.kalan > 0);
export const bekleyenAlacaklar = (a: AlacakSatiri[]) => a.filter((x) => x.kalan > 0 && x.durum !== "vadesi_gecen");
export const gecikenAlacaklar = (a: AlacakSatiri[]) => a.filter((x) => x.kalan > 0 && x.durum === "vadesi_gecen");
export const kalanToplami = (a: AlacakSatiri[]) => a.filter(TRY).reduce((t, x) => t + x.kalan, 0);
/*
  BİRİM BAŞINA TOPLAM (09.12.2026, Genel Bakış kartları). Kartlar
  kalanToplami/tahsilatToplami ile yalnızca TRY topluyordu, açtıkları
  liste ise toplam şeridinde birim başına (₺… ve ayrıca … USD) yazıyordu:
  USD alacak kartta hiç görünmüyor, "Bu ay tahsil edilen ₺3.150 · 2
  tahsilat" sayısı USD tahsilatı da sayıp tutarına katmıyordu. Artık kart
  listeyle AYNI işlevden (birimToplamlari) geçiyor; birimler toplanmaz,
  kur çevrimi yok.
*/
export const kalanBirimleri = (a: AlacakSatiri[]): BirimToplami[] => birimToplamlari(a, (x) => x.paraBirimi, (x) => x.kalan);

export type TahsilatSatiri = Kayit & { musteriAdi: string; sozlesmeNo: string | null };
/** Tahsil edilenler: credit kayıtları (iade ayrı satır olarak değil, tahsilattan düşülmeden — brüt tahsilat). */
export function tahsilatlariKur(v: FinansVerisi): TahsilatSatiri[] {
  const ad = new Map(v.musteriler.map((m) => [m.id, m.name]));
  const no = new Map(v.sozlesmeler.map((s) => [s.id, s.contract_no]));
  const taksitSozlesme = new Map(v.taksitler.map((t) => [t.id, t.payment_plans?.contract_id ?? null]));
  return v.kayitlar.filter((k) => k.entry_type === "credit").map((k) => {
    const sozlesme = k.contract_id ?? (k.uygulanan_taksit_id ? taksitSozlesme.get(k.uygulanan_taksit_id) ?? null : null);
    return { ...k, contract_id: sozlesme, musteriAdi: ad.get(k.party_id) ?? "—", sozlesmeNo: sozlesme ? no.get(sozlesme) ?? null : null };
  }).sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || b.created_at.localeCompare(a.created_at));
}

export type TahsilatDonemi = "bu-ay" | "gecen-ay" | "bu-yil" | "tumu";
export function tahsilatDonemAraligi(d: TahsilatDonemi, bugun: string): [string, string] | null {
  if (d === "tumu") return null;
  if (d === "bu-ay") return [ayinBasi(bugun), ayinSonu(bugun)];
  if (d === "bu-yil") return [`${bugun.slice(0, 4)}-01-01`, `${bugun.slice(0, 4)}-12-31`];
  const [y, m] = bugun.split("-").map(Number);
  const gy = m === 1 ? y - 1 : y; const gm = m === 1 ? 12 : m - 1;
  const bas = `${gy}-${String(gm).padStart(2, "0")}-01`;
  return [bas, ayinSonu(bas)];
}
export const tahsilatDonemde = (t: { transaction_date: string }, d: TahsilatDonemi, bugun: string) => {
  const r = tahsilatDonemAraligi(d, bugun);
  return !r || (t.transaction_date >= r[0] && t.transaction_date <= r[1]);
};
export const tahsilatToplami = (t: TahsilatSatiri[]) => t.filter((x) => (x.currency || "TRY") === "TRY").reduce((s, x) => s + Number(x.amount), 0);
export const tahsilatBirimleri = (t: TahsilatSatiri[]): BirimToplami[] => birimToplamlari(t, (x) => x.currency, (x) => Number(x.amount));

/** Müşteri başına açık bakiye ve son hareket (Müşteriler listesi). */
export function musteriOzetleri(v: FinansVerisi, alacaklar: AlacakSatiri[]) {
  const acik = new Map<string, number>();
  const geciken = new Map<string, number>();
  /* TRY dışı açık bakiye ayrı tutulur (09.12.2026): eskiden yalnızca TRY sayılıyor, USD alacağı olan müşteri listede ₺0 görünüyordu. Birimler toplanmaz. */
  const doviz = new Map<string, Map<string, number>>();
  for (const a of alacaklar) {
    if (!TRY(a)) {
      if (a.kalan > 0) {
        const m = doviz.get(a.partyId) ?? new Map<string, number>();
        m.set(a.paraBirimi, (m.get(a.paraBirimi) ?? 0) + a.kalan);
        doviz.set(a.partyId, m);
      }
      continue;
    }
    acik.set(a.partyId, (acik.get(a.partyId) ?? 0) + a.kalan);
    if (a.durum === "vadesi_gecen") geciken.set(a.partyId, (geciken.get(a.partyId) ?? 0) + a.kalan);
  }
  const son = new Map<string, string>();
  for (const k of v.kayitlar) {
    const anahtar = `${k.transaction_date}T${k.created_at.slice(11, 19)}`;
    if (!son.has(k.party_id) || son.get(k.party_id)! < anahtar) son.set(k.party_id, anahtar);
  }
  const gecmisi = new Set<string>([...v.kayitlar.map((k) => k.party_id), ...v.sozlesmeler.map((s) => s.party_id!).filter(Boolean)]);
  return v.musteriler.filter((m) => m.party_type !== "supplier").map((m) => ({
    ...m,
    acikBakiye: acik.get(m.id) ?? 0,
    dovizBakiye: [...(doviz.get(m.id) ?? new Map<string, number>()).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([birim, tutar]) => ({ birim, tutar })),
    geciken: geciken.get(m.id) ?? 0,
    sonHareket: son.get(m.id) ?? null,
    gecmisiVar: gecmisi.has(m.id),
  }));
}
