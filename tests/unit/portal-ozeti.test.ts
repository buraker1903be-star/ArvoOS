import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { beklenenOzeti, siradakiAdim, sizdenBeklenenler } from "../../lib/portal-ozeti.ts";

const yok = { bekleyenSoru: 0, belliDegilSoru: 0, imzaBekliyor: false, teklifOnayBekliyor: false, ekProtokolBekliyor: false };

describe("portal üst şeridi", () => {
  test("beklenen yoksa açıkça söylenir", () => {
    assert.deepEqual(sizdenBeklenenler(yok), []);
    assert.equal(beklenenOzeti([]), "Şu an sizden beklenen bir şey yok");
  });

  test("açık soru ve belli değil ayrı; netleşince satırı aciliyeti geçmez", () => {
    const l = sizdenBeklenenler({ ...yok, bekleyenSoru: 2, belliDegilSoru: 1 });
    assert.deepEqual(l.map((b) => b.baslik), ["2 soru yanıtınızı bekliyor", "1 soru netleşince"]);
    assert.equal(beklenenOzeti(l), "2 soru yanıtınızı bekliyor");
    assert.equal(beklenenOzeti(sizdenBeklenenler({ ...yok, belliDegilSoru: 1 })), "1 soru netleşince");
  });

  test("imza ve teklif öne çıkar, sayı eklenir", () => {
    const l = sizdenBeklenenler({ ...yok, imzaBekliyor: true, bekleyenSoru: 1, teklifOnayBekliyor: true });
    assert.equal(l[0].tur, "teklif");
    assert.equal(beklenenOzeti(l), "Teklifinizi onaylayın · +2");
  });

  test("sıradaki adım: kurum aşaması, genel aşama, imza öncesi, iş yok, tamamlandı", () => {
    const g = { tamamlandi: false, iptal: false, imzaBekliyor: false, isVar: true, asamalar: null, genelSiradaki: "Kontrol" };
    assert.equal(siradakiAdim({ ...g, asamalar: [{ ad: "Veri", durum: "done" }, { ad: "Analiz", durum: "current" }, { ad: "Rapor", durum: "upcoming" }] }), "Rapor");
    assert.equal(siradakiAdim({ ...g, asamalar: [{ ad: "Veri", durum: "done" }, { ad: "Analiz", durum: "current" }] }), "Teslim");
    assert.equal(siradakiAdim(g), "Kontrol");
    assert.equal(siradakiAdim({ ...g, imzaBekliyor: true, isVar: false }), "Sözleşme imzası");
    assert.equal(siradakiAdim({ ...g, isVar: false }), "İş planınız hazırlanıyor");
    assert.equal(siradakiAdim({ ...g, tamamlandi: true }), "Dosyanız tamamlandı");
  });
});
