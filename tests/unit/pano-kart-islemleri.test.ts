import assert from "node:assert/strict";
import test from "node:test";
import { panoKartIslemleri, type PanoKartIslemGirdisi } from "@/lib/pano-kart-islemleri";

// Sağ tık ve ⋯ aynı listeyi çiziyor: sıra ve yetki kuralı burada sabit.
const kart: PanoKartIslemGirdisi = { isId: "i1", tarih: null, tamamlandi: false, guncelAsama: "Hazırlık", guncelAsamaId: "a2", oncekiAsamaId: "a1" };
const anahtarlar = (k: PanoKartIslemGirdisi, yetkili: boolean, okunmamis = 0) => panoKartIslemleri(k, { yetkili, okunmamis }).map((x) => x.anahtar);

test("yetkili, tarihsiz, ortadaki aşamada: kartın bütün işlemleri kart sırasıyla", () => {
  assert.deepEqual(anahtarlar(kart, true, 2), ["mesaj", "detay", "tarih", "geri-al", "tamamla", "asamalar"]);
});

test("yetkisiz: yalnızca detay ve bütün aşamalar (mesaj varsa o da)", () => {
  assert.deepEqual(anahtarlar(kart, false), ["detay", "asamalar"]);
  assert.deepEqual(anahtarlar(kart, false, 1), ["mesaj", "detay", "asamalar"]);
});

test("tarihi olan ya da bitmiş işte Tarih gir yok; ilk aşamada Geri al yok", () => {
  assert.deepEqual(anahtarlar({ ...kart, tarih: "2026-12-10" }, true), ["detay", "geri-al", "tamamla", "asamalar"]);
  assert.deepEqual(anahtarlar({ ...kart, tamamlandi: true, guncelAsamaId: null, guncelAsama: null }, true), ["detay", "geri-al", "asamalar"]);
  assert.deepEqual(anahtarlar({ ...kart, oncekiAsamaId: null }, true), ["detay", "tarih", "tamamla", "asamalar"]);
});

test("görev üretilmemiş iş: yalnızca detay ve bütün aşamalar", () => {
  assert.deepEqual(anahtarlar({ ...kart, guncelAsamaId: null, guncelAsama: null, oncekiAsamaId: null }, true), ["detay", "asamalar"]);
});

test("durum işlemleri SEÇİLEN kartın adımına bağlı, adresler o işe", () => {
  const liste = panoKartIslemleri(kart, { yetkili: true, okunmamis: 1 });
  const geri = liste.find((x) => x.anahtar === "geri-al");
  const tamam = liste.find((x) => x.anahtar === "tamamla");
  assert.ok(geri?.tur === "durum" && geri.adimId === "a1" && geri.durum === "in_progress");
  assert.ok(tamam?.tur === "durum" && tamam.adimId === "a2" && tamam.durum === "done");
  assert.deepEqual(liste.filter((x) => x.tur === "baglanti").map((x) => (x.tur === "baglanti" ? x.adres : "")), ["/panel/operations/i1?pencere=mesajlar", "/panel/operations/i1"]);
});
