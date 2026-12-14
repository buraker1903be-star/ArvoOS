import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  USD_ODEME, mevcutUsdPaketi, paketEylemi, satinAlmaGirdisiniDogrula, satinAlmaKonusu, satinAlmaKonusundanOku, satinAlmaMesaji, satinAlmaNo,
} from "../../lib/abonelik/satin-alma-talebi.ts";

/* 14.12.2026: ödeme kapalıyken paket düğmesi satın alma talebi açar; tutar katalogdan. */
describe("satın alma talebi", () => {
  test("ödeme bugün kapalı (Paddle pilotu ayrı adım)", () => assert.equal(USD_ODEME.acik, false));

  test("paket durumu: abone değil → satın al; mevcut, üst ve alt paket; paket bilinmiyorsa değiştir", () => {
    assert.equal(paketEylemi(false, null, "plus"), "satin-al");
    assert.equal(paketEylemi(true, "plus", "plus"), "mevcut");
    assert.equal(paketEylemi(true, "plus", "pro"), "yukselt");
    assert.equal(paketEylemi(true, "plus", "standart"), "degistir");
    assert.equal(paketEylemi(true, null, "pro"), "degistir");
  });

  test("ArvoOS TL paketinin karşılığı; öteki ürünlerde uydurulmaz", () => {
    // Özel kurum kataloğun dışında (14.12.2026): Pro sayılmaz, hiçbir USD paketi "mevcut" olmaz.
    assert.equal(mevcutUsdPaketi("arvoos", "enterprise"), null);
    assert.deepEqual((["standart", "plus", "pro"] as const).map((p) => paketEylemi(true, mevcutUsdPaketi("arvoos", "enterprise"), p)), ["degistir", "degistir", "degistir"]);
    assert.equal(mevcutUsdPaketi("arvoos", "starter"), "standart");
    assert.equal(mevcutUsdPaketi("arvoos", "bilinmeyen"), null);
    assert.equal(mevcutUsdPaketi("arvolab", "enterprise"), null);
  });

  test("girdi katalogla doğrulanır", () => {
    assert.deepEqual(satinAlmaGirdisiniDogrula({ urun: "randevu", paket: "pro", donem: "yillik" }), { urun: "randevu", paket: "pro", donem: "yillik" });
    assert.throws(() => satinAlmaGirdisiniDogrula({ urun: "arc", paket: "pro", donem: "aylik" }), /Ürün/);
    assert.throws(() => satinAlmaGirdisiniDogrula({ urun: "arvolab", paket: "gold", donem: "aylik" }), /Paket/);
    assert.throws(() => satinAlmaGirdisiniDogrula({ urun: "arvolab", paket: "plus", donem: "haftalik" }), /dönemini/);
  });

  test("konu, numara ve mesaj: tutar katalogdan, metinde ArvoCal", () => {
    const g = satinAlmaGirdisiniDogrula({ urun: "randevu", paket: "plus", donem: "yillik" });
    assert.equal(satinAlmaKonusu(g), "Satın alma talebi · ArvoCal · Plus · Yıllık");
    assert.deepEqual(satinAlmaKonusundanOku(satinAlmaKonusu(g)), { urun: "ArvoCal", paket: "Plus", donem: "Yıllık" });
    assert.equal(satinAlmaKonusundanOku("Teklif talebi · ArvoOS · Ek özellik"), null);
    assert.equal(satinAlmaNo("1a2b3c4d-0000-4000-8000-000000000000"), "ST-1A2B3C4D");
    const m = satinAlmaMesaji(g, "satin-al", { kurum: "AM", mevcutPaket: "Abonelik yok", kisi: "Deniz", eposta: "d@x.com", telefon: null });
    assert.match(m, /İstek: Satın al · ArvoCal Plus/);
    assert.match(m, /Yıllık · \$290 \/ yıl/);
    assert.match(m, /İletişim: Deniz · d@x\.com/);
    assert.match(m, /lisans değişikliği yapmaz/);
  });
});
