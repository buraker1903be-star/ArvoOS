import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { kontrast, kurumVurgusu, MARKA_SOLUK, MUREKKEP, ZEMIN } from "../../lib/konsol-giris/kurum-vurgusu";

/*
  Kurum rengi ne olursa olsun müşteri kimlik ekranında metin okunur
  kalmalı. Liste bilerek zor renkler içeriyor: sarı (eski hâlde bağlantı
  2,9:1'di), orta mavi (readableOn eşiği beyaz yazıyı 2,6:1'de seçiyordu),
  saf beyaz, saf siyah, orta gri ve AkademikMerkez laciverti.
*/
const RENKLER = ["#0B2A5B", "#F2C230", "#3FA9F5", "#FFFFFF", "#000000", "#777777", "#E53935", "#2E7D32", "#FFEB3B", "#00BCD4", "#8E24AA"];

for (const renk of RENKLER) {
  test(`${renk}: düğme yazısı, bağlantı ve odak her iki temada okunur`, () => {
    const v = kurumVurgusu(renk);
    assert.ok(v);
    const d = v.degiskenler;
    // Düğme yazısı (4,5) ve üzerine gelince de düşmüyor.
    assert.ok(kontrast(d["--kv-birincil"], d["--kv-birincil-yazi"]) >= 4.5, "açık düğme");
    assert.ok(kontrast(d["--kv-birincil-hover"], d["--kv-birincil-yazi"]) >= 4.5, "açık düğme hover");
    assert.ok(kontrast(d["--kv-k-birincil"], d["--kv-k-birincil-yazi"]) >= 4.5, "koyu düğme");
    assert.ok(kontrast(d["--kv-k-birincil-hover"], d["--kv-k-birincil-yazi"]) >= 4.5, "koyu düğme hover");
    // Bağlantı: zeminde ve vurgu zemininde 4,5 (odak halkası aynı renk; halka için 3 yeter).
    assert.ok(kontrast(d["--kv-baglanti"], ZEMIN.acik) >= 4.5, "açık bağlantı");
    assert.ok(kontrast(d["--kv-baglanti"], d["--kv-yumusak"]) >= 4.5, "açık bağlantı / vurgu zemini");
    assert.ok(kontrast(d["--kv-k-baglanti"], ZEMIN.koyu) >= 4.5, "koyu bağlantı");
    assert.ok(kontrast(d["--kv-k-baglanti"], d["--kv-k-yumusak"]) >= 4.5, "koyu bağlantı / vurgu zemini");
    // Marka alanı: beyaz başlık ve soluk alt metin.
    for (const z of [d["--kv-marka-zemin"], d["--kv-k-marka-zemin"]]) {
      assert.ok(kontrast(z, "#ffffff") >= 7, `marka başlık ${z}`);
      assert.ok(kontrast(z, MARKA_SOLUK) >= 4.5, `marka alt metin ${z}`);
    }
  });
}

test("sarı kurum rengi: bağlantı koyulaşır, düğme sarı kalır, marka alanı lacivert", () => {
  const v = kurumVurgusu("#F2C230")!;
  assert.equal(v.ton, "acik");
  assert.equal(v.degiskenler["--kv-birincil"], "#f2c230");
  assert.notEqual(v.degiskenler["--kv-baglanti"], "#f2c230");
  assert.equal(v.degiskenler["--kv-marka-zemin"], "#08142a");
});

test("zaten okunur koyu bir renge dokunulmaz (AkademikMerkez laciverti)", () => {
  const v = kurumVurgusu("#0B2A5B")!;
  assert.equal(v.ton, "koyu");
  assert.equal(v.degiskenler["--kv-birincil"], "#0b2a5b");
  assert.equal(v.degiskenler["--kv-birincil-yazi"], "#ffffff");
  assert.equal(v.degiskenler["--kv-baglanti"], "#0b2a5b");
});

test("geçersiz renk kodu yok sayılır (ArvoOS laciverti kalır)", () => {
  for (const r of [null, undefined, "", "0B2A5B", "#0B2A5", "red", "#GGGGGG"]) assert.equal(kurumVurgusu(r), null);
});

test("zeminler login-konsol.css'teki .kg-kimlik değerleriyle aynı", () => {
  const css = readFileSync("app/login/login-konsol.css", "utf8");
  const acik = /\.kg-kimlik \{[\s\S]*?--kg-zemin: (#[0-9a-f]{6});[\s\S]*?--kg-ink: (#[0-9a-f]{6});/i.exec(css)!;
  const koyu = /html\[data-theme="dark"\] \.kg-kimlik \{[\s\S]*?--kg-zemin: (#[0-9a-f]{6});[\s\S]*?--kg-marka-zemin: (#[0-9a-f]{6});/i.exec(css)!;
  assert.equal(acik[1], ZEMIN.acik);
  assert.equal(acik[2], MUREKKEP.acik);
  assert.equal(koyu[1], ZEMIN.koyu);
  assert.equal(koyu[2], MUREKKEP.koyu);
  assert.match(css, new RegExp(`--kg-marka-soluk: ${MARKA_SOLUK};`));
});
