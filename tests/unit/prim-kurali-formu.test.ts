import { test } from "node:test";
import assert from "node:assert/strict";
import { kuralFormunuOku, yuzdeOku, hesapAlaniDegisti } from "../../lib/prim-kurali-formu";

// Çekmecedeki formu taklit eden okuyucu: tek değerli alanlar + tekrarlı (kademe) alanlar.
function form(d: Record<string, string | string[]>) {
  const al = (k: string) => { const v = d[k]; return Array.isArray(v) ? (v[0] ?? "") : (v ?? ""); };
  const hepsi = (k: string) => { const v = d[k]; return Array.isArray(v) ? v : v ? [v] : []; };
  return kuralFormunuOku(al, hepsi);
}
const TEMEL = { ad: "Operasyon %5", gecerli_bas: "2026-12-01" };

test("yüzde virgüllü ve % işaretli okunur, bozuk yazım NaN", () => {
  assert.equal(yuzdeOku("2,5"), 2.5);
  assert.equal(yuzdeOku("%5"), 5);
  assert.equal(yuzdeOku(""), null);
  assert.ok(Number.isNaN(yuzdeOku("5,5,5")!));
});

test("atama yüzdesi: oran zorunlu, sabit tutar yok sayılır", () => {
  assert.deepEqual(form({ ...TEMEL, tur: "atama_yuzde" }), { hata: "Bu türde oran zorunlu." });
  const r = form({ ...TEMEL, tur: "atama_yuzde", oran: "5", sabit_tutar: "1.000" });
  assert.ok("kayit" in r);
  assert.equal(r.kayit.oran, 5);
  assert.equal(r.kayit.sabit_tutar, null);
  assert.equal(r.kayit.ekip, "operasyon");
  assert.equal(r.kayit.olay, "atama");
});

test("sabit tutar Türkçe yazımla kuruşa iner: 1.500 bin beş yüz liradır", () => {
  const r = form({ ...TEMEL, tur: "satis_sabit", sabit_tutar: "1.500" });
  assert.ok("kayit" in r);
  assert.equal(r.kayit.sabit_tutar, 150000);
  assert.equal(r.kayit.oran, null);
});

test("oran ya da sabit seçilebilen türde seçime göre öteki boşalır", () => {
  const r = form({ ...TEMEL, tur: "yeni_musteri", hesap: "sabit", sabit_tutar: "2.000", oran: "3" });
  assert.ok("kayit" in r);
  assert.equal(r.kayit.sabit_tutar, 200000);
  assert.equal(r.kayit.oran, null);
});

test("kademeli: yöntem seçilmeden kaydedilmez, sıfır kademesi başa eklenir, eşik tekrarı reddedilir", () => {
  const k = { ...TEMEL, tur: "satis_kademeli", kademe_esik: ["100.000", "50.000"], kademe_deger: ["5", "3"] };
  assert.match((form(k) as { hata: string }).hata, /aşan kısma mı/);
  const r = form({ ...k, kademe_yontemi: "asan_kisim" });
  assert.ok("kayit" in r);
  assert.deepEqual(r.kayit.kademeler.map((x) => [x.esik, x.oran]), [[0, 0], [5000000, 3], [10000000, 5]]);
  assert.equal(r.kayit.kademe_yontemi, "asan_kisim");
  assert.match((form({ ...k, kademe_esik: ["10", "10"], kademe_yontemi: "toplam" }) as { hata: string }).hata, /aynı olamaz/);
});

test("iş adedi kademesi adet eşikli, tutar birimli olabilir", () => {
  const r = form({ ...TEMEL, tur: "is_kademeli", kademe_birimi: "tutar", kademe_esik: ["0", "5"], kademe_deger: ["500", "750"], kademe_yontemi: "toplam" });
  assert.ok("kayit" in r);
  assert.deepEqual(r.kayit.kademeler.map((x) => [x.esik, x.tutar]), [[0, 50000], [5, 75000]]);
});

test("geçerlilik ve olay denetimi", () => {
  assert.match((form({ ...TEMEL, tur: "atama_yuzde", oran: "5", gecerli_bit: "2026-11-01" }) as { hata: string }).hata, /bitişi/);
  assert.match((form({ ...TEMEL, tur: "atama_yuzde", oran: "5", olay: "tahsilat" }) as { hata: string }).hata, /olaydan doğmaz/);
  assert.match((form({ ...TEMEL, tur: "atama_yuzde", oran: "150" }) as { hata: string }).hata, /0 ile 100/);
});

test("onaylı kuralda hesap alanı değişimi yakalanır, ad değişimi serbest", () => {
  const r = form({ ...TEMEL, tur: "atama_yuzde", oran: "5" });
  assert.ok("kayit" in r);
  const eski = { ...r.kayit, oran: "5.000", oncelik: 100, hedef_esigi: "100" };
  assert.equal(hesapAlaniDegisti(eski, { ...r.kayit, ad: "Yeni ad" }), null);
  assert.equal(hesapAlaniDegisti(eski, { ...r.kayit, oran: 6 }), "Oran");
});
