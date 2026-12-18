import { test } from "node:test";
import assert from "node:assert/strict";
import { basHarfler, eslesenGruplar, genisletmeKosullari, listeAramaDegeri, musteriGrupla, sorguTuru, type SorguSatiri } from "../../app/panel/crm/musteri-sorgu";

test("sorgu türü: e-posta, telefon, ad ve kısa", () => {
  assert.deepEqual(sorguTuru("h.ozturk@ornek.test"), { tur: "eposta", desen: "h.ozturk@ornek.test" });
  assert.deepEqual(sorguTuru("0532 111 22 33"), { tur: "telefon", rakam: "5321112233", desen: "5321112233" });
  assert.deepEqual(sorguTuru("+90 532"), { tur: "telefon", rakam: "532", desen: "532" });
  assert.deepEqual(sorguTuru("Öztürk"), { tur: "ad", desen: "Öztürk" });
  assert.deepEqual(sorguTuru("05"), { tur: "kisa", ipucu: "telefon" });
  assert.deepEqual(sorguTuru("a"), { tur: "kisa", ipucu: "metin" });
  assert.equal(sorguTuru("   "), null);
  // PostgREST `or` dilbilgisini bozan karakterler desene girmiyor
  assert.deepEqual(sorguTuru("Öz(türk),x"), { tur: "ad", desen: "Öz türk x" });
});

const satir = (s: Partial<SorguSatiri> & Pick<SorguSatiri, "tur" | "id">): SorguSatiri => ({ ad: null, telefon: null, eposta: null, tarih: null, ...s });

test("gruplama: aynı telefon tek müşteri; sayılar türe göre", () => {
  const m = musteriGrupla([
    satir({ tur: "talep", id: "1", ad: "H. Öztürk", telefon: "0532 111 22 33", eposta: "h@x.test", tarih: "2026-12-01" }),
    satir({ tur: "talep", id: "2", ad: "H. Öztürk", telefon: "+90 532 111 2233", tarih: "2026-09-01" }),
    satir({ tur: "teklif", id: "3", ad: "H. Öztürk", telefon: "05321112233", tarih: "2026-09-05" }),
    satir({ tur: "talep", id: "4", ad: "K. Kılıç", eposta: "k@x.test", tarih: "2026-11-27" }),
  ]);
  assert.equal(m.length, 2);
  assert.deepEqual(m[0].sayilar, { talep: 2, teklif: 1, sozlesme: 0 });
  assert.equal(m[0].anahtar, "p:5321112233");
  assert.equal(m[0].eposta, "h@x.test");
  assert.equal(m[1].anahtar, "e:k@x.test");
});

test("gruplama: telefonsuz satır adı ya da e-postası tek telefona bağlanıyorsa katılır", () => {
  const m = musteriGrupla([
    satir({ tur: "talep", id: "1", ad: "A. Çelik", telefon: "0535 444 55 66", eposta: "a@x.test" }),
    satir({ tur: "sozlesme", id: "2", ad: "A. ÇELİK" }),
    satir({ tur: "teklif", id: "3", ad: "Başka Ad", eposta: "A@x.test" }),
  ]);
  assert.equal(m.length, 1);
  assert.deepEqual(m[0].sayilar, { talep: 1, teklif: 1, sozlesme: 1 });
});

test("gruplama: künye en yeni dolu değerden, sınır uygulanıyor", () => {
  const m = musteriGrupla([
    satir({ tur: "talep", id: "1", ad: "X", telefon: "0500 000 00 01", tarih: "2026-01-01", kunye: { university: "Eski Üniv." } }),
    satir({ tur: "talep", id: "2", ad: "X", telefon: "0500 000 00 01", tarih: "2026-06-01", kunye: { university: "Yeni Üniv.", department: " İşletme " } }),
  ]);
  assert.deepEqual(m[0].kunye, { university: "Yeni Üniv.", department: "İşletme" });
  const cok = Array.from({ length: 12 }, (_, i) => satir({ tur: "talep", id: String(i), ad: `Kişi ${i}`, telefon: `05000000${String(i).padStart(3, "0")}` }));
  assert.equal(musteriGrupla(cok, 8).length, 8);
});

test("liste araması ve baş harfler", () => {
  assert.equal(listeAramaDegeri({ telefon: "+90 (532) 111 22 33", eposta: "h@x.test", ad: "H" }), "5321112233");
  assert.equal(listeAramaDegeri({ telefon: null, eposta: "k@x.test", ad: "K" }), "k@x.test");
  assert.equal(listeAramaDegeri({ telefon: null, eposta: null, ad: "P. Erdem" }), "P. Erdem");
  assert.equal(basHarfler("H. Öztürk"), "HÖ");
  assert.equal(basHarfler("ışık çağlar"), "IÇ");
});

test("ikinci adım: e-postayla bulunan müşterinin e-postasız eski kaydı da sayılıyor", () => {
  // İlk adım: e-posta araması yalnızca e-postası dolu satırı buldu.
  const ilkSatirlar = [satir({ tur: "talep", id: "yeni", ad: "H. Öztürk", telefon: "0532 111 22 33", eposta: "h.ozturk@ornek.test", tarih: "2026-12-01" })];
  const ilk = musteriGrupla(ilkSatirlar);
  assert.deepEqual(genisletmeKosullari(ilk), ["telefon_rakamlari.ilike.*5321112233*", "contact_email.ilike.h.ozturk@ornek.test"]);
  // İkinci adım: aynı telefonun eski talebi ve teklifi (e-postasız).
  const ek = [
    satir({ tur: "talep", id: "yeni", ad: "H. Öztürk", telefon: "0532 111 22 33", eposta: "h.ozturk@ornek.test" }),
    satir({ tur: "talep", id: "eski", ad: "H. Öztürk", telefon: "0532 111 22 33", tarih: "2026-09-01" }),
    satir({ tur: "teklif", id: "t1", ad: "H. Öztürk", telefon: "0532 111 22 33" }),
  ];
  const m = eslesenGruplar(ilk, ilkSatirlar, ek);
  assert.equal(m.length, 1);
  assert.deepEqual(m[0].sayilar, { talep: 2, teklif: 1, sozlesme: 0 });
});

test("ikinci adım: ilk adımda olmayan müşteri eklenmiyor, sıra korunuyor", () => {
  const ilkSatirlar = [
    satir({ tur: "talep", id: "a", ad: "A", eposta: "a@x.test" }),
    satir({ tur: "talep", id: "b", ad: "B", telefon: "0500 000 00 02" }),
  ];
  const ilk = musteriGrupla(ilkSatirlar);
  const ek = [satir({ tur: "talep", id: "z", ad: "Başkası", telefon: "0599 999 99 99" })];
  const m = eslesenGruplar(ilk, ilkSatirlar, ek);
  assert.deepEqual(m.map((x) => x.ad), ilk.map((x) => x.ad));
  assert.ok(!m.some((x) => x.ad === "Başkası"));
  // Adı tek kalan (telefonsuz, e-postasız) müşteri adıyla aranıyor
  assert.deepEqual(genisletmeKosullari([{ telefon: null, eposta: null, ad: "P. Erdem" }]), ["customer_name.ilike.P. Erdem"]);
});
