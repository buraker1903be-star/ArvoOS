import { test } from "node:test";
import assert from "node:assert/strict";
import { alacakEylemleri, faturaEylemleri, maliyetEylemleri, musteriEylemleri, raporSatiriEylemleri } from "../../lib/finans/satir-eylemleri";

/*
  Finans satır menüsü (dişli ve sağ tık aynı menü). Yazan işlemler
  ekrandaki koşullarla aynı: arşiv ve tahsilat yalnızca
  finance.cari.yonet ile; rapor dökümünde yazan işlem hiç yok.
*/
const anahtar = (l: { anahtar: string }[]) => l.map((e) => e.anahtar);
const musteri = (ek: Partial<Parameters<typeof musteriEylemleri>[0]> = {}) => musteriEylemleri({
  partyId: "p1", cekmece: (s) => `/panel/finance?musteri=p1${s ? `&sekme=${s}` : ""}`, tahsilatAdresi: "/t", cariYonetir: true, acikBakiye: 0, arsivde: false, ...ek,
});

test("müşteri: cari yetkisi yoksa yazan işlem yok", () => {
  assert.deepEqual(anahtar(musteri({ cariYonetir: false, acikBakiye: 500 })), ["ac", "ekstre", "kaynak", "musteri"]);
});
test("müşteri: açık bakiyede tahsilat var, arşiv yok; bakiye sıfırsa arşiv onaylı", () => {
  assert.deepEqual(anahtar(musteri({ acikBakiye: 500 })), ["ac", "ekstre", "kaynak", "musteri", "tahsilat"]);
  const sifir = musteri();
  const ars = sifir.find((e) => e.anahtar === "arsivle");
  assert.ok(ars?.onay && ars.ton === "tehlike");
  assert.deepEqual(ars.alanlar, { party_id: "p1", islem: "arsivle" });
});
test("müşteri: arşivdeyse yalnızca geri alma", () => {
  const l = musteri({ arsivde: true, acikBakiye: 500 });
  assert.ok(l.some((e) => e.anahtar === "geri"));
  assert.ok(!l.some((e) => e.anahtar === "tahsilat" || e.anahtar === "arsivle"));
});
test("alacak: tahsilat yalnızca TRY, kalan > 0 ve yetkiyle", () => {
  const g = { alacakAdresi: "/a", ekstreAdresi: "/e", sozlesmeId: "s1", tahsilatAdresi: "/t", cariYonetir: true, kalan: 100, paraBirimi: "TRY" };
  assert.ok(anahtar(alacakEylemleri(g)).includes("tahsilat"));
  assert.ok(!anahtar(alacakEylemleri({ ...g, paraBirimi: "USD" })).includes("tahsilat"));
  assert.ok(!anahtar(alacakEylemleri({ ...g, cariYonetir: false })).includes("tahsilat"));
  assert.ok(!anahtar(alacakEylemleri({ ...g, kalan: 0 })).includes("tahsilat"));
});
test("maliyet: ödeme yalnızca kalan varken; iş öncelikli", () => {
  assert.deepEqual(anahtar(maliyetEylemleri({ cekmece: "/m", kalan: 0, isId: "i", sozlesmeId: "s" })), ["ac", "is"]);
  assert.deepEqual(anahtar(maliyetEylemleri({ cekmece: "/m", kalan: 5, isId: null, sozlesmeId: "s" })), ["ac", "odeme", "sozlesme"]);
});
test("fatura: PDF yeni sekmede", () => {
  const pdf = faturaEylemleri({ cekmece: "/f", pdfVar: true, pdfAdresi: "/p", kaynak: null, ekstreAdresi: null }).find((e) => e.anahtar === "pdf");
  assert.equal(pdf?.yeniSekme, true);
});
test("rapor dökümü: yalnızca adres, yazan işlem yok, aynı adres iki kez yok", () => {
  const l = raporSatiriEylemleri({ ac: { etiket: "Müşteriyi aç", href: "/panel/finance?musteri=c1" }, cariId: "c1" });
  assert.deepEqual(anahtar(l), ["ac", "ekstre"]);
  assert.ok(l.every((e) => e.href && !e.alanlar));
  assert.deepEqual(anahtar(raporSatiriEylemleri({ ac: { etiket: "İşi aç", href: "/panel/operations/i1" }, isId: "i1" })), ["ac"]);
});
