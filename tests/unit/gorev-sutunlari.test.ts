import { test } from "node:test";
import assert from "node:assert/strict";
import { GOREV_SUTUN_EN_AZ, gorevSutunAgirliklari, gorevSutunKaydi, gorevSutunSablonu, gorevSutunuBoyutla } from "../../lib/gorev-sutunlari";
import { tabloMu, tercihTemizle, TABLO_SUTUNLARI } from "../../lib/tablo-tercihleri";

test("saklı genişlik yoksa varsayılan oranlar; bozuk değer varsayılana düşer", () => {
  assert.deepEqual(gorevSutunAgirliklari(null), [300, 160, 92, 104]);
  assert.deepEqual(gorevSutunAgirliklari({ gorev: 420, sorumlu: -3, durum: Number.NaN }), [420, 160, 92, 104]);
});

test("şablon: her sütunda alt sınır ve oran (başlık ve satır aynı tanımı kullanır)", () => {
  assert.equal(gorevSutunSablonu([300, 160, 92, 104]), "minmax(140px, 300fr) minmax(96px, 160fr) minmax(84px, 92fr) minmax(92px, 104fr)");
});

test("kenar sürüklenince toplam değişmez, komşu daralır", () => {
  const once = [300, 160, 92, 104];
  const sonra = gorevSutunuBoyutla(once, 0, 40);
  assert.deepEqual(sonra, [340, 120, 92, 104]);
  assert.equal(sonra.reduce((a, b) => a + b), once.reduce((a, b) => a + b));
  /* Termin 84 px'in altına inmez: 30 px istendi, 8 px kayar. */
  assert.deepEqual(gorevSutunuBoyutla(once, 2, -30), [300, 160, GOREV_SUTUN_EN_AZ.termin, 112]);
});

test("alt sınır: sütun okunamayacak kadar daralmaz, son kenar kaydırılmaz", () => {
  assert.deepEqual(gorevSutunuBoyutla([300, 160, 92, 104], 0, 500), [364, 96, 92, 104]);
  assert.deepEqual(gorevSutunuBoyutla([300, 160, 92, 104], 0, -500), [140, 320, 92, 104]);
  assert.deepEqual(gorevSutunuBoyutla([300, 160, 92, 104], 3, 50), [300, 160, 92, 104]);
  /* Zaten sınırın altında kalmış (çok dar kart) sütun ters yöne itilmez. */
  assert.deepEqual(gorevSutunuBoyutla([130, 90, 92, 104], 0, 10), [130, 90, 92, 104]);
});

test("kayıt: tercih tablosunun anahtarıyla saklanır ve temizlikten geçer", () => {
  assert.ok(tabloMu("operasyon_gorev_ozeti"));
  assert.match("operasyon_gorev_ozeti", /^[a-z_]{2,40}$/);
  const kayit = gorevSutunKaydi([340.4, 119.6, 92, 104]);
  assert.deepEqual(kayit, { gorev: 340, sorumlu: 120, termin: 92, durum: 104 });
  const temiz = tercihTemizle({ genislik: { ...kayit, baska: 200 } }, TABLO_SUTUNLARI.operasyon_gorev_ozeti);
  assert.deepEqual(temiz.genislik, kayit);
});
