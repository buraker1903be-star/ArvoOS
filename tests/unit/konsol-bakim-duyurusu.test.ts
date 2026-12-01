import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { AZAMI_SURE_SAAT, bakimDogrula, bakimDurumu, kanalOzeti, kutuDegeri, yerelAni } from "../../lib/konsol/bakim-duyurusu";

/*
  Planlı bakım duyurusunun kuralları. Saat girdisi TÜRKİYE SAATİ:
  sunucu UTC'de çalışıyor ve dilimsiz okunan bir "02:00" üç saat
  kayardı (AGENTS.md · saat dilimi denetimi).
*/
const GECERLI = {
  baslik: "ArvoLab bakımı",
  mesaj: "Yazım asistanı kısa süre kapalı olacak.",
  baslangic: "2026-12-03T02:00",
  bitis: "2026-12-03T04:00",
  urunler: ["arvolab"],
};

describe("planlı bakım duyurusu", () => {
  test("saat Türkiye saatiyle okunuyor", () => {
    /* 02:00 İstanbul = 23:00 UTC (önceki gün). */
    assert.equal(yerelAni("2026-12-03T02:00")?.toISOString(), "2026-12-02T23:00:00.000Z");
    /* Kutuya geri yazarken de aynı saat görünmeli. */
    assert.equal(kutuDegeri(new Date("2026-12-02T23:00:00.000Z")), "2026-12-03T02:00");
  });

  test("geçerli girdi: ürünler tekilleşiyor", () => {
    const g = bakimDogrula({ ...GECERLI, urunler: ["arvolab", "arvolab", "arvoos"] });
    assert.deepEqual(g.urunler, ["arvolab", "arvoos"]);
    assert.equal(g.baslangic.toISOString(), "2026-12-02T23:00:00.000Z");
    assert.equal(g.bitis.toISOString(), "2026-12-03T01:00:00.000Z");
  });

  test("GEÇERSİZ ARALIK reddediliyor", () => {
    /* Bitiş başlangıca eşit ya da ondan önce: kesinti süresi yok. */
    assert.throws(() => bakimDogrula({ ...GECERLI, bitis: "2026-12-03T02:00" }), /Bitiş, başlangıçtan sonra/);
    assert.throws(() => bakimDogrula({ ...GECERLI, bitis: "2026-12-03T01:00" }), /Bitiş, başlangıçtan sonra/);
    /* Yıl yanlış girilmiş: 30 günden uzun pencere bir yazım hatasıdır
       ve o duyuru bütün müşterilere gider. */
    assert.throws(() => bakimDogrula({ ...GECERLI, bitis: "2027-12-03T04:00" }), /en çok 30 gün/);
    assert.equal(AZAMI_SURE_SAAT, 720);
  });

  test("hedef ürün zorunlu ve tanınmış olmalı", () => {
    assert.throws(() => bakimDogrula({ ...GECERLI, urunler: [] }), /En az bir hedef ürün/);
    assert.throws(() => bakimDogrula({ ...GECERLI, urunler: ["  "] }), /En az bir hedef ürün/);
    assert.throws(() => bakimDogrula({ ...GECERLI, urunler: ["arvolab", "yokboyle"] }), /Tanınmayan ürün: yokboyle/);
  });

  test("başlık ve mesaj sınırları", () => {
    assert.throws(() => bakimDogrula({ ...GECERLI, baslik: "ab" }), /Başlık 3–120/);
    assert.throws(() => bakimDogrula({ ...GECERLI, mesaj: "x" }), /Mesaj 3–2000/);
  });

  test("kesinti durumu: planlandı / sürüyor / bitti", () => {
    const bas = "2026-12-03T02:00:00+03:00";
    const son = "2026-12-03T04:00:00+03:00";
    assert.equal(bakimDurumu(bas, son, Date.parse("2026-12-03T01:00:00+03:00")), "planlandi");
    assert.equal(bakimDurumu(bas, son, Date.parse("2026-12-03T03:00:00+03:00")), "suruyor");
    assert.equal(bakimDurumu(bas, son, Date.parse("2026-12-03T04:00:00+03:00")), "bitti");
  });

  test("kanal özeti sayımlardan; bir kanalın hatası ötekini bozmuyor", () => {
    assert.deepEqual(kanalOzeti({ tamam: 2, hata: 0, suruyor: 0 }), { tamam: 2, hata: 0, suruyor: 0, durum: "tamam" });
    assert.deepEqual(kanalOzeti({ tamam: 1, hata: 1, suruyor: 0 }), { tamam: 1, hata: 1, suruyor: 0, durum: "kismi" });
    /* Hiç başarısı olmayan kanal "kısmen" değil "gönderilemedi". */
    assert.equal(kanalOzeti({ tamam: 0, hata: 1, suruyor: 0 }).durum, "hata");
    /* Yarıda kalmış satır varsa kanal hâlâ sürüyor: "tamamlandı"
       demek, yeniden denemesi gereken bir işi bitmiş göstermek olurdu. */
    assert.equal(kanalOzeti({ tamam: 1, hata: 0, suruyor: 1 }).durum, "suruyor");
    /* Görünümde satır yok (gönderim başlamamış) — "gitmedi" değil. */
    assert.equal(kanalOzeti(undefined).durum, "yok");
    assert.equal(kanalOzeti({ tamam: 0, hata: 0, suruyor: 0 }).durum, "yok");
  });
});
