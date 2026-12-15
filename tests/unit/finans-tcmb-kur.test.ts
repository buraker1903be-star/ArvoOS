import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { arsivAdresi, bultenGunu, gunBulteni, gunlukKarsilik, gunlukKarsilikEslesme, karsilikHesapla, tcmbBulteniOku, type TcmbBulteni } from "../../lib/finans/tcmb-kur.ts";

/* 15.12.2026: Finans Genel Bakış kartlarında TCMB döviz ALIŞ kuruyla TL / USD karşılığı
   (aynı gün satıştan alışa çevrildi: kurumun talimatı alış kuruydu). */
const XML = fs.readFileSync(new URL("../fixtures/tcmb-kurlar-ornek.xml", import.meta.url), "utf8");
const b = (gun: string, usd: number, ek: Record<string, number> = {}): TcmbBulteni => ({ gun, kur: { USD: usd, ...ek } });

describe("TCMB bülteni", () => {
  test("gerçek bülten (14.12.2026): gün, USD/EUR döviz ALIŞ (satış değil); JPY 100 birime bölünür", () => {
    const x = tcmbBulteniOku(XML)!;
    assert.equal(x.gun, "2026-12-14");
    assert.equal(x.kur.USD, 51.1383, "ForexBuying; ForexSelling 51,2305 olurdu");
    assert.equal(x.kur.EUR, 55.053);
    assert.ok(x.kur.JPY > 0 && x.kur.JPY < 1, "JPY birim başına (Unit=100)");
  });
  test("tarihsiz ya da USD'siz dosya okunmaz (çağıran 'kur alınamadı' der)", () => {
    assert.equal(tcmbBulteniOku("<html>bakım</html>"), null);
    assert.equal(tcmbBulteniOku('<Tarih_Date Tarih="14.12.2026"></Tarih_Date>'), null);
  });
  test("arşiv adresi YYYYMM/DDMMYYYY.xml", () => {
    assert.equal(arsivAdresi("https://www.tcmb.gov.tr/kurlar/", "2026-12-11"), "https://www.tcmb.gov.tr/kurlar/202612/11122026.xml");
    assert.equal(bultenGunu("2026-12-11"), "11.12.2026");
  });
  test("hafta sonu ve bülten saatinden önce: önceki en son bülten", () => {
    const l = [b("2026-12-10", 50), b("2026-12-11", 51)];
    assert.equal(gunBulteni(l, "2026-12-13")?.gun, "2026-12-11");
    assert.equal(gunBulteni(l, "2026-12-10")?.gun, "2026-12-10");
    assert.equal(gunBulteni(l, "2026-12-09"), null);
  });
});

describe("karşılık (kuruş / sent)", () => {
  test("TRY + USD tek kurla: TL toplamı ve USD toplamı; USD tutar USD'ye AYNEN girer", () => {
    const k = karsilikHesapla([{ birim: "TRY", tutar: 1_000_000 }, { birim: "USD", tutar: 25_000 }], b("2026-12-14", 40));
    assert.deepEqual(k, { tl: 1_000_000 + 1_000_000, usd: 25_000 + 25_000, eksik: [] });
  });
  test("yalnız USD: USD karşılığı tutarın kendisi (TL'ye gidip dönerken sent kaybı yok)", () => {
    const k = karsilikHesapla([{ birim: "USD", tutar: 33_333 }], b("2026-12-14", 51.2305));
    assert.equal(k.usd, 33_333);
    assert.equal(k.tl, Math.round(33_333 * 51.2305));
  });
  test("EUR USD üzerinden: TL = tutar × EUR, USD = TL ÷ USD", () => {
    const k = karsilikHesapla([{ birim: "EUR", tutar: 10_000 }], b("2026-12-14", 50, { EUR: 55 }));
    assert.deepEqual(k, { tl: 550_000, usd: 11_000, eksik: [] });
  });
  test("kuru bültende olmayan birim karşılığa girmez, adı döner", () => {
    const k = karsilikHesapla([{ birim: "TRY", tutar: 100 }, { birim: "XAU", tutar: 5 }], b("2026-12-14", 50));
    assert.deepEqual(k.eksik, ["XAU"]);
    assert.equal(k.tl, 100);
  });
  test("günlük kur: her tahsilat kendi gününün (ya da önceki iş gününün) bülteniyle", () => {
    const l = [b("2026-12-11", 50), b("2026-12-14", 52)];
    const k = gunlukKarsilik([
      { gun: "2026-12-11", birim: "USD", tutar: 10_000 }, // 500.000 kuruş
      { gun: "2026-12-13", birim: "USD", tutar: 10_000 }, // pazar → cuma: 500.000
      { gun: "2026-12-14", birim: "TRY", tutar: 520_000 }, // 100 USD
    ], l);
    assert.deepEqual(k, { tl: 1_520_000, usd: 30_000, eksik: [] });
  });
  test("bülteni bulunmayan günün tahsilatı karşılığa girmez, birimi eksik", () => {
    const k = gunlukKarsilik([{ gun: "2026-12-01", birim: "TRY", tutar: 100 }], [b("2026-12-11", 50)]);
    assert.deepEqual(k, { tl: 0, usd: 0, eksik: ["TRY"] });
  });
  test("eşlemesi olmayan gün ESKİ bültenle çevrilmez, karşılığa katılmaz (kaynak kesikken 15.12 tahsilatı 11.12 kuruyla çevriliyordu)", () => {
    const k = gunlukKarsilikEslesme([
      { gun: "2026-12-11", birim: "USD", tutar: 10_000 },
      { gun: "2026-12-15", birim: "TRY", tutar: 520_000 }, // bülteni okunamadı
    ], { "2026-12-11": b("2026-12-11", 50) });
    assert.deepEqual(k, { tl: 500_000, usd: 10_000, eksik: ["TRY"] });
  });
});
