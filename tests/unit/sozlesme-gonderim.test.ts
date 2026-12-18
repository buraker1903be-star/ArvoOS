import { test } from "node:test";
import assert from "node:assert/strict";
import { gonderilebilir, gonderimKanallari, gonderimKontrolu, musteriEksikleri, odemeEksikleri, planEksikleri } from "../../lib/sozlesme-gonderim";

/* Sözleşmenin gönderim kontrolleri: ekran ve sunucu aynı listeyi kuruyor (lib/sozlesme-gonderim.ts). */

test("müşteri: ad ve en az bir iletişim yolu zorunlu; yazılan e-posta ve telefon geçerli olmalı", () => {
  assert.deepEqual(musteriEksikleri({ ad: "Ayşe Yılmaz", telefon: "0532 111 22 33", eposta: null }), []);
  assert.deepEqual(musteriEksikleri({ ad: "Ayşe Yılmaz", telefon: null, eposta: "ayse@ornek.com" }), []);
  assert.deepEqual(musteriEksikleri({ ad: " ", telefon: null, eposta: null }), ["Müşteri / kurum adı", "Telefon ya da e-posta (en az biri)"]);
  assert.deepEqual(musteriEksikleri({ ad: "Ayşe", telefon: "123", eposta: "ayse@" }), ["Geçerli bir e-posta adresi", "Geçerli bir telefon numarası (10 hane)"]);
});

test("ödeme planı: en az bir taksit, her taksitin vadesi ya da koşulu ve tutarı", () => {
  assert.deepEqual(odemeEksikleri([]), ["En az bir taksit"]);
  assert.deepEqual(odemeEksikleri([{ tutar: 5000, vade: "2026-12-10", kosul: null }, { tutar: 5000, vade: null, kosul: "Teslimde" }]), []);
  assert.deepEqual(odemeEksikleri([{ tutar: 5000, vade: null, kosul: null }, { tutar: 0, vade: "2026-12-10", kosul: null }]), ["Bir taksitin vadesi ya da koşulu", "Her taksitin tutarı"]);
  assert.deepEqual(odemeEksikleri([{ tutar: 1, vade: "", kosul: "" }, { tutar: 1, vade: null, kosul: " " }]), ["2 taksitin vadesi ya da koşulu"]);
});

test("iş planı: teslim tarihi zorunlu, ara teslimler isteğe bağlı ama yarım olamaz", () => {
  assert.deepEqual(planEksikleri("2027-01-15", []), []);
  assert.deepEqual(planEksikleri(null, []), ["Teslim tarihi"]);
  assert.deepEqual(planEksikleri("2027-01-15", [{ baslik: "Taslak", tarih: null }]), ["Bir ara teslimin adı ya da tarihi"]);
});

test("gönderilebilir yalnızca üç liste de boşken; kanallar iletişim bilgisinden", () => {
  const tam = gonderimKontrolu({
    musteri: { ad: "Ayşe Yılmaz", telefon: "05321112233", eposta: "ayse@ornek.com" },
    taksitler: [{ tutar: 10000, vade: "2026-12-10", kosul: null }],
    teslimTarihi: "2027-01-15",
    asamalar: [],
  });
  assert.equal(gonderilebilir(tam), true);
  assert.equal(gonderilebilir({ ...tam, plan: ["Teslim tarihi"] }), false);
  assert.deepEqual(gonderimKanallari({ ad: "A", telefon: "05321112233", eposta: "ayse@ornek.com" }), ["eposta", "whatsapp"]);
  assert.deepEqual(gonderimKanallari({ ad: "A", telefon: null, eposta: "ayse@ornek.com" }), ["eposta"]);
  assert.deepEqual(gonderimKanallari({ ad: "A", telefon: "0532", eposta: "x" }), []);
});
