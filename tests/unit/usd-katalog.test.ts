import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ARVOLAB_KREDI_PAKETLERI, EK_KULLANICI, KURULUM, USD_KATALOG, USD_PAKETLER, USD_URUNLER, katalogSatiri, odemeOzeti, usdYaz } from "../../lib/abonelik/usd-katalog";
import { TEKLIF_ONEKI, konudanOku, teklifDurumu, teklifGirdisiniDogrula, teklifKonusu, teklifMesaji, teklifNo } from "../../lib/abonelik/teklif-talebi";

describe("USD kataloğu (onaylanan tablo)", () => {
  const tablo: Record<string, [number, number][]> = {
    arvoos: [[49, 490], [99, 990], [219, 2190]],
    arvolab: [[24, 240], [49, 490], [99, 990]],
    randevu: [[12, 120], [29, 290], [59, 590]],
  };
  test("üç ürün × üç paket, aylık ve yıllık tablodaki gibi", () => {
    assert.equal(USD_KATALOG.length, 9);
    for (const urun of USD_URUNLER) USD_PAKETLER.forEach((paket, i) => {
      const s = katalogSatiri(urun, paket);
      assert.deepEqual([s.aylikSent / 100, s.yillikSent / 100], tablo[urun][i], `${urun}/${paket}`);
    });
  });
  test("ArvoOS kullanıcıları 1 / 3 / 15, Pro'da özel alan adı; ArvoLab Pro'da sınırsız AI kredisi", () => {
    assert.deepEqual(USD_PAKETLER.map((p) => katalogSatiri("arvoos", p).dahilKullanici), [1, 3, 15]);
    assert.ok(katalogSatiri("arvoos", "pro").ozellikler.includes("Kuruma özel alan adı"));
    // Kartta ve ek kalemler satırında aynı cümle; Standart kartı kullanıcı satırının hemen ardından söyler.
    assert.equal(katalogSatiri("arvoos", "standart").ozellikler[1], "Ek kullanıcı için Plus’a geçin");
    assert.ok(katalogSatiri("arvolab", "pro").ozellikler.includes("Sınırsız AI kredisi"));
    assert.ok(!katalogSatiri("arvolab", "plus").ozellikler.includes("Sınırsız AI kredisi"));
  });
  test("ek kalemler ve kredi paketleri (fiyat kararı açık)", () => {
    assert.deepEqual([EK_KULLANICI.aylikSent, EK_KULLANICI.yillikSent, KURULUM.kendi, KURULUM.destekli], [2400, 24000, 0, 24900]);
    assert.deepEqual(ARVOLAB_KREDI_PAKETLERI.map((k) => k.kredi), [100, 250, 500, 1000]);
    assert.ok(ARVOLAB_KREDI_PAKETLERI.every((k) => k.fiyatSent === null));
  });
  test("usdYaz Türkçe binlik ayırıcıyla", () => {
    assert.equal(usdYaz(219000), "$2.190");
    assert.equal(usdYaz(4900), "$49");
    assert.equal(usdYaz(2950), "$29,50");
  });
});

describe("ödeme özeti: paket, ek kullanıcı ve kurulum ayrı satırlarda", () => {
  test("Plus yıllık + 2 ek kullanıcı + destekli kurulum", () => {
    const o = odemeOzeti({ urun: "arvoos", paket: "plus", donem: "yillik", ekKullanici: 2, kurulum: "destekli" });
    assert.deepEqual(o.satirlar.map((s) => [s.tur, s.sent]), [["paket", 99000], ["ek-kullanici", 48000], ["kurulum", 24900]]);
    assert.equal(o.toplamSent, 171900);
  });
  test("Plus'ta 5'ten çok ek kullanıcı reddedilir; Pro'da sınır yok; Standart'ta karar açık (0)", () => {
    assert.throws(() => odemeOzeti({ urun: "arvoos", paket: "plus", donem: "aylik", ekKullanici: 6 }), /en fazla 5/);
    assert.equal(odemeOzeti({ urun: "arvoos", paket: "pro", donem: "aylik", ekKullanici: 40 }).toplamSent, 21900 + 40 * 2400);
    // Standart'ta ek kullanıcı yok; hata kullanıcıya ne yapacağını söyler (13.12.2026 kararı).
    assert.throws(() => odemeOzeti({ urun: "arvoos", paket: "standart", donem: "aylik", ekKullanici: 1 }), /Ek kullanıcı için Plus’a geçin/);
  });
  test("ek kullanıcı ve kurulum yalnızca ArvoOS'ta; kendi kurulumu satır kurmaz", () => {
    assert.throws(() => odemeOzeti({ urun: "arvolab", paket: "pro", donem: "aylik", ekKullanici: 1 }), /yalnızca ArvoOS/);
    assert.equal(odemeOzeti({ urun: "randevu", paket: "plus", donem: "aylik", kurulum: "kendi" }).satirlar.length, 1);
  });
});

describe("teklif talebi", () => {
  test("numara destek kaydının kimliğinden", () => {
    assert.equal(teklifNo("1a2b3c4d-0000-4000-8000-000000000000"), "TT-1A2B3C4D");
  });
  test("durum eşlemesi: alındı → inceleniyor → hazır", () => {
    assert.deepEqual(["open", "in_progress", "waiting_customer", "resolved", "closed", "beklenmeyen"].map(teklifDurumu), ["alindi", "inceleniyor", "hazir", "hazir", "kapandi", "alindi"]);
  });
  test("doğrulama: ürün, ihtiyaç, açıklama zorunlu; tarih isteğe bağlı", () => {
    assert.throws(() => teklifGirdisiniDogrula({ urun: "arc", ihtiyac: "ek-ozellik", aciklama: "x".repeat(20) }), /Ürün/);
    assert.throws(() => teklifGirdisiniDogrula({ urun: "arvolab", ihtiyac: "yok", aciklama: "x".repeat(20) }), /İhtiyaç/);
    assert.throws(() => teklifGirdisiniDogrula({ urun: "arvolab", ihtiyac: "entegrasyon", aciklama: "kısa" }), /en az 10/);
    assert.equal(teklifGirdisiniDogrula({ urun: "arvolab", ihtiyac: "entegrasyon", aciklama: "Zotero eşitlemesi istiyoruz", istenenTarih: "" }).istenenTarih, null);
    assert.throws(() => teklifGirdisiniDogrula({ urun: "arvolab", ihtiyac: "entegrasyon", aciklama: "Zotero eşitlemesi istiyoruz", istenenTarih: "13.01.2027" }), /tarih/);
  });
  test("konu öneki tek yerden üretilir ve geri okunur; mesaj kurum ve iletişimi oturumdan taşır", () => {
    const g = teklifGirdisiniDogrula({ urun: "randevu", ihtiyac: "veri-tasima", aciklama: "Eski sistemden 3 yıllık randevu", istenenTarih: "2027-01-15" });
    const konu = teklifKonusu(g.urun, g.ihtiyac);
    assert.equal(konu, `${TEKLIF_ONEKI}ArvoCal · Veri taşıma`);
    assert.deepEqual(konudanOku(konu), { urun: "ArvoCal", ihtiyac: "Veri taşıma" });
    assert.equal(konudanOku("Sözleşme bağlantısı açılmıyor"), null);
    const m = teklifMesaji(g, { kurum: "AkademikMerkez", mevcutPaket: "Özel kurum", kisi: "Deniz Yılmaz", eposta: "d@ornek.com", telefon: null });
    assert.match(m, /Kurum: AkademikMerkez/);
    assert.match(m, /İstenen tarih: 15\.01\.2027/);
    assert.match(m, /İletişim: Deniz Yılmaz · d@ornek\.com$/m);
    assert.match(m, /ücret, abonelik ya da lisans değişikliği yapmaz/);
  });
});
