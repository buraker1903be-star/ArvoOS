/*
  Alacak kalemleri (lib/finans/alacak-kalemleri.ts → alacaklariKur).

  18.12.2026: taksit planına DAHİL edilmiş ek hizmet (payment_plan_id dolu)
  ayrıca alacak kalemi sayılıyordu. SOZ-2026-000059'da ek hizmet ₺7.000,
  plan ₺19.000 + ₺7.000 = ₺26.000, üç tahsilat ₺26.000: cari ekstre ₺0,00
  kapanırken tahsilat önce o ikinci kaleme düşüyor ve 3. taksit ₺7.000
  "vadesi geçen" kalıyordu. Tutarlar canlıdaki kayıtla aynı (kuruş).
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import { alacaklariKur, type AlacakVerisi, type Kayit, type Taksit } from "../../lib/finans/alacak-kalemleri";

const MUSTERI = "musteri-1";
const SOZLESME = "sozlesme-1";
const PLAN = "plan-1";
const BUGUN = "2026-12-18";

const taksit = (no: number, vade: string, tutar: number, status = "pending"): Taksit => ({
  id: `taksit-${no}`, installment_no: no, due_date: vade, amount: tutar, status, payment_plan_id: PLAN,
  payment_plans: { contract_id: SOZLESME, party_id: MUSTERI, status: "active" },
});
const kayit = (id: string, k: Partial<Kayit>): Kayit => ({
  id, party_id: MUSTERI, entry_type: "credit", source_type: "payment", amount: 0, currency: "TRY", description: "Müşteri tahsilatı",
  transaction_date: "2026-10-23", due_date: null, contract_id: null, uygulanan_taksit_id: null, uygulanan_hareket_id: null,
  payment_plan_id: null, odeme_yontemi: null, reference_no: null, kaynak_maliyet_id: null, created_at: "2026-10-23T00:00:00Z", ...k,
});
const tahsilat = (id: string, tarih: string, tutar: number) => kayit(id, { amount: tutar, transaction_date: tarih });
const ekHizmet = (planaDahil: boolean, tutar = 700000) => kayit("ek-hizmet", {
  entry_type: "debit", source_type: "manual", amount: tutar, description: "Ek hizmet · Reaction Paper (Eleştirel değerlendirme yazısı)",
  transaction_date: "2026-10-26", due_date: "2026-11-12", payment_plan_id: planaDahil ? PLAN : null,
});

function veri(taksitler: Taksit[], kayitlar: Kayit[], sozlesmeTutari = 1900000): AlacakVerisi {
  return {
    musteriler: [{ id: MUSTERI, name: "Funda Taşdemir" }],
    sozlesmeler: [{
      id: SOZLESME, contract_no: "SOZ-2026-000059", title: "Tez+Analiz+Makale+Sunum", amount: sozlesmeTutari, currency: "TRY", status: "signed",
      signed_at: "2026-10-23T20:41:23Z", created_at: "2026-10-23T13:07:22Z", due_date: null, party_id: MUSTERI, payment_plan_id: PLAN, workflow_id: null,
    }],
    kayitlar: [kayit("borc", { entry_type: "debit", source_type: "crm_contract", amount: sozlesmeTutari, description: "Tez+Analiz+Makale+Sunum" }), ...kayitlar],
    taksitler, bugun: BUGUN,
  };
}

/* SOZ-2026-000059: planın toplamı ₺26.000 (sözleşme ₺19.000 + plana dahil ek hizmet ₺7.000). */
const PLANA_DAHIL_TAKSITLER = [taksit(1, "2026-10-23", 633300, "paid"), taksit(2, "2026-11-12", 983350, "paid"), taksit(3, "2026-12-04", 983350, "paid")];
const UC_TAHSILAT = [tahsilat("t1", "2026-10-23", 633300), tahsilat("t2", "2026-11-12", 983350), tahsilat("t3", "2026-12-05", 983350)];

const acik = (a: ReturnType<typeof alacaklariKur>) => a.filter((x) => x.kalan > 0).reduce((t, x) => t + x.kalan, 0);
const geciken = (a: ReturnType<typeof alacaklariKur>) => a.filter((x) => x.kalan > 0 && x.durum === "vadesi_gecen").reduce((t, x) => t + x.kalan, 0);

test("SOZ-2026-000059: plana dahil ek hizmet ayrı kalem değil; 3. taksit ödendi, açık ve gecikmiş ₺0,00", () => {
  const a = alacaklariKur(veri(PLANA_DAHIL_TAKSITLER, [ekHizmet(true), ...UC_TAHSILAT]));
  assert.deepEqual(a.map((x) => x.id).sort(), ["taksit:taksit-1", "taksit:taksit-2", "taksit:taksit-3"], "ek hizmet ayrı kalem olarak çıkmamalı");
  const ucuncu = a.find((x) => x.id === "taksit:taksit-3")!;
  assert.equal(ucuncu.odenen, 983350);
  assert.equal(ucuncu.kalan, 0);
  assert.equal(ucuncu.durum, "tahsil_edildi");
  assert.equal(acik(a), 0);
  assert.equal(geciken(a), 0);
  assert.equal(a.reduce((t, x) => t + x.tutar, 0), 2600000, "kalemlerin toplamı borca (₺19.000 + ₺7.000) eşit");
});

test("plana dahil EDİLMEMİŞ ek hizmet ayrı kalem olarak kalır ve ödenince kapanır", () => {
  const taksitler = [taksit(1, "2026-10-23", 950000, "paid"), taksit(2, "2026-12-03", 950000, "paid")];
  const a = alacaklariKur(veri(taksitler, [ekHizmet(false), tahsilat("t1", "2026-10-23", 950000), tahsilat("t2", "2026-12-03", 1650000)]));
  const ek = a.find((x) => x.id === "hareket:ek-hizmet");
  assert.ok(ek, "plana dahil edilmemiş ek hizmet kalem olarak görünmeli");
  assert.equal(ek.tur, "ek_hizmet");
  assert.equal(ek.tutar, 700000);
  assert.equal(acik(a), 0);
});

test("plana dahil edilmemiş ek hizmet ödenmediyse açık ve gecikmiş görünür", () => {
  const taksitler = [taksit(1, "2026-10-23", 950000, "paid"), taksit(2, "2026-12-03", 950000, "paid")];
  const a = alacaklariKur(veri(taksitler, [ekHizmet(false), tahsilat("t1", "2026-10-23", 950000), tahsilat("t2", "2026-12-03", 950000)]));
  assert.equal(acik(a), 700000);
  assert.equal(geciken(a), 700000);
  assert.equal(a.filter((x) => x.kalan > 0).length, 1);
});

test("regresyon: plana dahil ek hizmette gerçek kısmi tahsilat açık kalır (3. taksitin yarısı)", () => {
  const taksitler = [taksit(1, "2026-10-23", 633300, "paid"), taksit(2, "2026-11-12", 983350, "paid"), taksit(3, "2026-12-04", 983350)];
  const a = alacaklariKur(veri(taksitler, [ekHizmet(true), tahsilat("t1", "2026-10-23", 633300), tahsilat("t2", "2026-11-12", 983350), tahsilat("t3", "2026-12-05", 491675)]));
  const ucuncu = a.find((x) => x.id === "taksit:taksit-3")!;
  assert.equal(ucuncu.odenen, 491675);
  assert.equal(ucuncu.kalan, 491675);
  assert.equal(ucuncu.durum, "vadesi_gecen");
  assert.equal(acik(a), 491675);
  assert.equal(geciken(a), 491675);
});

test("regresyon: plana dahil ek hizmette 3. tahsilat hiç gelmediyse taksitin tamamı açık", () => {
  const taksitler = [taksit(1, "2026-10-23", 633300, "paid"), taksit(2, "2026-11-12", 983350, "paid"), taksit(3, "2026-12-04", 983350)];
  const a = alacaklariKur(veri(taksitler, [ekHizmet(true), tahsilat("t1", "2026-10-23", 633300), tahsilat("t2", "2026-11-12", 983350)]));
  assert.equal(a.find((x) => x.id === "taksit:taksit-3")!.kalan, 983350);
  assert.equal(acik(a), 983350);
});

test("regresyon: plansız sözleşmede kısmi tahsilat 'plana girmemiş tutar' kaleminde açık kalır", () => {
  const a = alacaklariKur(veri([], [tahsilat("t1", "2026-10-23", 400000)], 1000000));
  const plansiz = a.find((x) => x.tur === "plansiz")!;
  assert.equal(plansiz.tutar, 1000000);
  assert.equal(plansiz.kalan, 600000);
  assert.equal(acik(a), 600000);
});
