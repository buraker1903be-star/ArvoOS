import assert from "node:assert/strict";
import test from "node:test";
import {
  aciklamaGoster,
  esitBol,
  esitDagit,
  gelenPlaniDogrula,
  hazirPlan,
  planDegistir,
  planSorunlari,
  planToplami,
  satirEkle,
  satirSil,
  takvimdenSatirlar,
  takvimeCevir,
  turuDuzelt,
  yeniToplamaTasi,
  type OdemeSatiri,
} from "@/lib/odeme-plani";

const tutarlar = (s: readonly OdemeSatiri[]) => s.map((x) => x.tutar);
const aciklamalar = (s: readonly OdemeSatiri[]) => s.map((x) => x.aciklama);
const tarihli = (s: OdemeSatiri[], ...tarihler: string[]) => s.map((x, i) => ({ ...x, tarih: tarihler[i] ?? x.tarih }));

test("yuvarlama farkı son takside: ₺1.000,00 / 3 = 333,33 + 333,33 + 333,34", () => {
  assert.deepEqual(esitBol(100_000, 3), [33_333, 33_333, 33_334]);
  for (const toplam of [1, 7, 100, 99_999, 1_000_01]) for (const n of [1, 2, 3, 4, 7]) {
    const p = esitBol(toplam, n);
    assert.equal(p.reduce((a, b) => a + b, 0), toplam, `${toplam}/${n}`);
    assert.ok(p.slice(0, -1).every((x) => x === p[0]), "son taksit dışındakiler eşit");
  }
});

test("hazır planlar ve varsayılan açıklamalar", () => {
  assert.deepEqual(aciklamalar(hazirPlan("cash", 100_000)), ["Peşin Ödeme"]);
  assert.deepEqual(tutarlar(hazirPlan("cash", 100_000)), [100_000]);
  // 2 Taksit: YALNIZCA Ön Ödeme ve Teslim Öncesi (eskiden "Son Ödeme" ve koşullar vardı).
  const iki = hazirPlan("half", 100_001);
  assert.deepEqual(aciklamalar(iki), ["Ön Ödeme", "Teslim Öncesi"]);
  assert.deepEqual(tutarlar(iki), [50_000, 50_001]);
  assert.ok(iki.every((s) => !s.kosul && !s.tarih));
  assert.deepEqual(aciklamalar(hazirPlan("third", 100_000)), ["Ön Ödeme", "Ara Ödeme", "Teslim Öncesi"]);
  assert.deepEqual(tutarlar(hazirPlan("custom", 100_000, 4)), [25_000, 25_000, 25_000, 25_000]);
  assert.deepEqual(aciklamalar(hazirPlan("custom", 100_000, 4)), ["Ön Ödeme", "1. Ara Ödeme", "2. Ara Ödeme", "Teslim Öncesi"]);
});

test("plan türü değişince aynı sıradaki tarih korunur", () => {
  const iki = tarihli(hazirPlan("half", 100_000), "2027-01-10", "2027-03-01");
  const uc = planDegistir(iki, "third", 100_000);
  assert.deepEqual(uc.map((s) => s.tarih), ["2027-01-10", "2027-03-01", ""]);
  assert.deepEqual(aciklamalar(uc), ["Ön Ödeme", "Ara Ödeme", "Teslim Öncesi"]);
});

test("eşit dağıtım açıklamaları ve tarihleri korur", () => {
  const plan = tarihli(hazirPlan("half", 100_000), "2027-01-10", "2027-03-01").map((s, i) => ({ ...s, aciklama: i ? "Bakiye" : "Kapora", tutar: i ? 10 : 20 }));
  const d = esitDagit(plan, 100_000);
  assert.deepEqual(aciklamalar(d), ["Kapora", "Bakiye"]);
  assert.deepEqual(d.map((s) => s.tarih), ["2027-01-10", "2027-03-01"]);
  assert.deepEqual(tutarlar(d), [50_000, 50_000]);
});

test("satır ekleme ve silme öteki satırların elle girilmiş tutarını korur, plan özel olur", () => {
  const plan = hazirPlan("third", 90_000).map((s, i) => ({ ...s, tutar: [10_000, 20_000, 60_000][i] }));
  const ekli = satirEkle(plan);
  assert.deepEqual(tutarlar(ekli), [10_000, 20_000, 60_000, 0]);
  assert.equal(ekli[3].tarih, "", "yeni satırın tarihini çalışan belirler");
  assert.equal(turuDuzelt("third", ekli.length), "custom");
  const silinmis = satirSil(ekli, 1);
  assert.deepEqual(tutarlar(silinmis), [10_000, 60_000, 0]);
  assert.equal(turuDuzelt("third", 3), "third");
  assert.equal(satirSil([plan[0]], 0).length, 1, "son satır silinmez");
});

test("kayıt kuralı: toplam birebir, her taksidin tarihi var", () => {
  const plan = hazirPlan("half", 100_000);
  assert.ok(planSorunlari(plan, 100_000).some((s) => s.alan === "tarih"));
  const tam = tarihli(plan, "2027-01-10", "2027-03-01");
  assert.deepEqual(planSorunlari(tam, 100_000), []);
  const eksik = tam.map((s, i) => (i ? { ...s, tutar: s.tutar - 1 } : s));
  assert.equal(planToplami(eksik), 99_999);
  assert.ok(planSorunlari(eksik, 100_000).some((s) => s.alan === "toplam"));
  assert.ok(planSorunlari(tam.map((s, i) => ({ ...s, tutar: i ? 100_000 : 0 })), 100_000).some((s) => s.alan === "tutar"));
  // Tutarı sıfır kayıtta (ücretsiz iş) sıfır taksit kabul edilir.
  assert.deepEqual(planSorunlari(tam.map((s) => ({ ...s, tutar: 0 })), 0), []);
  assert.ok(planSorunlari(tarihli(plan, "2027-02-31", "2027-03-01"), 100_000).some((s) => s.alan === "tarih"));
});

test("eski kayıt: koşul tarih yerine geçer, açıklama olduğu gibi korunur", () => {
  const eski = [
    { sequence: 1, label: "Ön Ödeme", due_date: "", trigger: "Sözleşme Onayıyla Ödenecektir", amount: 50_000, percentage: 50 },
    { sequence: 2, label: "", due_date: "2027-03-01", amount: 50_000, percentage: 50 },
  ];
  const satirlar = takvimdenSatirlar(eski);
  assert.equal(satirlar[0].kosul, "Sözleşme Onayıyla Ödenecektir");
  assert.deepEqual(planSorunlari(satirlar, 100_000), []);
  assert.equal(aciklamaGoster(satirlar[1].aciklama), "—");
  const geri = takvimeCevir(satirlar, 100_000);
  assert.equal(geri[0].trigger, "Sözleşme Onayıyla Ödenecektir");
  assert.equal(geri[1].label, "");
});

test("sunucu girişi: toplamı tutmayan plan ölçeklenmez, reddedilir", () => {
  const plan = takvimeCevir(tarihli(hazirPlan("half", 100_000), "2027-01-10", "2027-03-01"), 100_000);
  const ok = gelenPlaniDogrula("half", JSON.stringify(plan), 100_000);
  assert.ok("takvim" in ok && ok.tur === "half");
  const bozuk = gelenPlaniDogrula("half", JSON.stringify(plan.map((r) => ({ ...r, amount: 40_000 }))), 100_000);
  assert.ok("hata" in bozuk && /az/.test(bozuk.hata));
  assert.ok("hata" in gelenPlaniDogrula("half", "{bozuk", 100_000));
  const gecersiz = gelenPlaniDogrula("half", JSON.stringify(plan.map((r) => ({ ...r, due_date: "2027-13-01" }))), 100_000);
  assert.ok("hata" in gecersiz && /geçerli bir tarih/.test(gecersiz.hata));
  // Satır sayısı hazır plandan farklıysa tür özel olarak yazılır.
  const uc = takvimeCevir(tarihli(hazirPlan("custom", 100_000, 3), "2027-01-10", "2027-02-01", "2027-03-01"), 100_000);
  const t = gelenPlaniDogrula("half", JSON.stringify(uc), 100_000);
  assert.ok("tur" in t && t.tur === "custom");
});

test("tutar değişince plan taşınır: açıklama ve tarih korunur, fark son takside", () => {
  const plan = tarihli(hazirPlan("third", 90_000), "2027-01-10", "2027-02-01", "2027-03-01").map((s, i) => ({ ...s, aciklama: ["A", "B", "C"][i] }));
  const t = yeniToplamaTasi(plan, "third", 100_000);
  assert.deepEqual(aciklamalar(t), ["A", "B", "C"]);
  assert.deepEqual(t.map((s) => s.tarih), ["2027-01-10", "2027-02-01", "2027-03-01"]);
  assert.deepEqual(tutarlar(t), [33_333, 33_333, 33_334]);
  const ozel = [{ aciklama: "Kapora", tarih: "2027-01-01", tutar: 30_000 }, { aciklama: "Bakiye", tarih: "2027-02-01", tutar: 70_000 }];
  assert.deepEqual(tutarlar(yeniToplamaTasi(ozel, "custom", 200_001)), [60_000, 140_001]);
});
