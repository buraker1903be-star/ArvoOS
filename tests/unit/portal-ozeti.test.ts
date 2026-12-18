import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { BEKLENEN_EYLEMI, beklenenEylemi, beklenenOzeti, beklenenSatirlari, ilerlemeSayaci, planPenceresi, siradakiAdim, sizdenBeklenenler, sonrakiOdeme } from "../../lib/portal-ozeti.ts";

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

  test("iş planı kartı: en son biten, şu anki, sıradaki (üç satır)", () => {
    const d = (ad: string, durum: "done" | "current" | "upcoming") => ({ ad, durum });
    const l = [d("A", "done"), d("B", "done"), d("C", "current"), d("D", "upcoming"), d("E", "upcoming")];
    assert.deepEqual(planPenceresi(l).map((x) => x.ad), ["B", "C", "D"]);
    assert.deepEqual(planPenceresi([d("A", "current"), d("B", "upcoming"), d("C", "upcoming"), d("D", "upcoming")]).map((x) => x.ad), ["A", "B", "C"]);
    assert.deepEqual(planPenceresi([d("A", "done"), d("B", "done"), d("C", "done"), d("D", "current")]).map((x) => x.ad), ["B", "C", "D"]);
    assert.deepEqual(planPenceresi([d("A", "done"), d("B", "done"), d("C", "done"), d("D", "done")]).map((x) => x.ad), ["B", "C", "D"]);
    assert.deepEqual(planPenceresi([d("A", "upcoming"), d("B", "upcoming"), d("C", "upcoming"), d("D", "upcoming")]).map((x) => x.ad), ["A", "B", "C"]);
    assert.equal(planPenceresi([d("A", "current")]).length, 1);
  });

  test("ilerleme sayacı: görev tanımı varsa görev, yoksa aşama, ikisi de yoksa yok", () => {
    assert.deepEqual(ilerlemeSayaci({ toplam: 5, tamamlanan: 1, gorevToplam: 20, gorevTamamlanan: 2 }), { tamamlanan: 2, toplam: 20, birim: "görev" });
    assert.deepEqual(ilerlemeSayaci({ toplam: 5, tamamlanan: 1 }), { tamamlanan: 1, toplam: 5, birim: "aşama" });
    assert.equal(ilerlemeSayaci(null), null);
    assert.equal(ilerlemeSayaci({ toplam: 0, tamamlanan: 0 }), null);
  });

  test("sonraki ödeme: ödenmemiş ilk taksit; tarihsizse tetikleyici; hepsi ödendiyse tamam", () => {
    const o = (sequence: number, status: string | null, due_date: string | null, trigger: string | null = null) => ({ sequence, status, due_date, trigger, amount: 1000 });
    assert.deepEqual(sonrakiOdeme([o(2, null, "2026-12-30"), o(1, "paid", "2026-11-01")]), { tur: "tarih", gun: "2026-12-30", tutar: 1000 });
    assert.deepEqual(sonrakiOdeme([o(1, "paid", "2026-11-01"), o(2, null, null, "Teslimde")]), { tur: "tetik", metin: "Teslimde", tutar: 1000 });
    assert.deepEqual(sonrakiOdeme([o(1, "paid", "2026-11-01")]), { tur: "tamam" });
    assert.deepEqual(sonrakiOdeme([]), { tur: "yok" });
  });

  test("şeridin düğmesi en acil beklenenin eylemi", () => {
    assert.equal(beklenenEylemi(sizdenBeklenenler({ ...yok, bekleyenSoru: 2 })), "Soruları yanıtla");
    assert.equal(beklenenEylemi(sizdenBeklenenler({ ...yok, imzaBekliyor: true, bekleyenSoru: 1 })), "Sözleşmeyi imzala");
    assert.equal(beklenenEylemi(sizdenBeklenenler({ ...yok, belliDegilSoru: 1 })), "Soruları yanıtla");
    assert.equal(beklenenEylemi([]), null);
  });

  test("tek sayfa portal: yorumsuz ara sürüm 'incelemenizi bekliyor', düğmesi İncele", () => {
    const l = sizdenBeklenenler({ ...yok, bekleyenSoru: 2, paylasimBekliyor: true });
    assert.deepEqual(l.map((b) => b.baslik), ["2 soru yanıtınızı bekliyor", "1 paylaşım incelemenizi bekliyor"]);
    assert.equal(BEKLENEN_EYLEMI[l[1].tur], "İncele");
    assert.deepEqual(sizdenBeklenenler({ ...yok, paylasimBekliyor: false }), []);
    // Eski çağıranlar (alan yok) paylaşımı beklenen saymaz.
    assert.deepEqual(sizdenBeklenenler(yok), []);
  });

  test("şerit satırları: 'netleşince' soruları acil olanların ardından", () => {
    const l = sizdenBeklenenler({ ...yok, belliDegilSoru: 1, paylasimBekliyor: true });
    assert.deepEqual(beklenenSatirlari(l).map((b) => b.tur + ":" + b.baslik), ["paylasim:1 paylaşım incelemenizi bekliyor", "soru:1 soru netleşince"]);
  });
});
