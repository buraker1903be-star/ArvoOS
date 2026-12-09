import { test } from "node:test";
import assert from "node:assert/strict";
import { ayniKayit, cekmecedeAcilir, hedefMetni, kayitCoz, kayitliAdres, kayitsizAdres } from "../../lib/arayuz/kayit-acilisi";

/*
  Panel içi kayıt açılışı: hangi bağlantı bulunulan sayfada çekmecede
  açılır, hangisi sayfaya gider. Sayfaya gitme eylemleri (liste, ana
  menü, "Tümünü gör") ve bulunulan sayfanın kendi çekmecesi değişmez.
*/
const ID = "abab4000-0000-4000-8000-000000001049";

test("kayıt adresleri tanınır", () => {
  assert.equal(kayitCoz(`/panel/crm/contracts/${ID}`)?.tur, "sozlesme");
  assert.equal(kayitCoz(`/panel/crm/requests/${ID}`)?.tur, "talep");
  assert.equal(kayitCoz(`/panel/crm/proposals/${ID}`)?.tur, "teklif");
  assert.equal(kayitCoz(`/panel/operations/${ID}`)?.tur, "is");
  assert.equal(kayitCoz(`/panel/crm/musteri/${ID}`)?.tur, "crm-musteri");
  assert.equal(kayitCoz(`/panel/finance?musteri=${ID}&sekme=ekstre`)?.tur, "musteri");
  assert.equal(kayitCoz(`/panel/finance/tahsilatlar?sekme=acik&alacak=${ID}`)?.tur, "alacak");
  assert.equal(kayitCoz(`/panel/finance/faturalar?fatura=${ID}`)?.tur, "fatura");
  /* Maliyet: kaynak önekli değer; iki liste aynı detayı açar. */
  assert.deepEqual(kayitCoz(`/panel/finance/maliyetler?maliyet=gider:${ID}`), { tur: "maliyet", id: `gider:${ID}`, yol: "/panel/finance/maliyetler", sorgu: { maliyet: `gider:${ID}` } });
  assert.equal(kayitCoz(`/panel/finance/odemeler?sekme=odendi&maliyet=kalem:${ID}`)?.id, `kalem:${ID}`);
  assert.equal(kayitCoz(`/panel/finance/maliyetler?maliyet=${ID}`)?.tur, "maliyet");
  for (const bozuk of [`/panel/finance/maliyetler?maliyet=fatura:${ID}`, "/panel/finance/maliyetler?maliyet=kalem:1", "/panel/finance/maliyetler?yeni=maliyet"]) assert.equal(kayitCoz(bozuk), null, bozuk);
});

test("liste ve gezinme adresleri kayıt sayılmaz (sayfaya gidilir)", () => {
  for (const a of ["/panel/crm", "/panel/operations/isler", "/panel/operations/pano", "/panel/finance/tahsilatlar?sekme=acik", "/panel/finance",
    `/panel/crm/proposals/${ID}/revisions`, `/panel/documents/contract/${ID}/preview`, `/panel/finance/faturalar/${ID}/pdf`, "/panel/operations/bozuk-kimlik", "https://ornek.com/x"]) {
    assert.equal(kayitCoz(a), null, a);
  }
});

test("bulunulan sayfanın kendi çekmecesi değişmez", () => {
  assert.equal(cekmecedeAcilir(`/panel/crm/contracts/${ID}?islem=duzenle`, { pathname: `/panel/crm/contracts/${ID}` }), null);
  assert.equal(cekmecedeAcilir(`/panel/finance?musteri=${ID}&sekme=ekstre`, { pathname: "/panel/finance" }), null);
  assert.equal(cekmecedeAcilir(`/panel/finance?musteri=${ID}&sekme=ekstre`, { pathname: "/panel/finance/tahsilatlar" })?.tur, "musteri");
});

test("adres: öteki değişkenler korunur, kayit_ac eklenir/düşer", () => {
  const k = kayitCoz(`/panel/crm/contracts/${ID}?islem=gonder`)!;
  assert.equal(hedefMetni(k), `/panel/crm/contracts/${ID}?islem=gonder`);
  const a = kayitliAdres({ pathname: "/panel/finance/tahsilatlar", search: "?sekme=acik&ara=Hakan" }, k);
  const u = new URL(a, "http://x");
  assert.equal(u.searchParams.get("sekme"), "acik");
  assert.equal(u.searchParams.get("ara"), "Hakan");
  assert.equal(u.searchParams.get("kayit_ac"), `/panel/crm/contracts/${ID}?islem=gonder`);
  assert.equal(kayitsizAdres({ pathname: u.pathname, search: u.search }), "/panel/finance/tahsilatlar?sekme=acik&ara=Hakan");
  // kayit_ac'ın kendisi hedefe taşınmaz
  assert.equal(kayitCoz(`/panel/finance?musteri=${ID}&kayit_ac=x`)?.sorgu.kayit_ac, undefined);
});

test("aynı kayıt: sekme değişimi aynı kayıt", () => {
  assert.ok(ayniKayit(kayitCoz(`/panel/finance?musteri=${ID}`), kayitCoz(`/panel/finance?musteri=${ID}&sekme=ekstre`)));
  assert.ok(!ayniKayit(kayitCoz(`/panel/finance?musteri=${ID}`), kayitCoz(`/panel/crm/contracts/${ID}`)));
});
