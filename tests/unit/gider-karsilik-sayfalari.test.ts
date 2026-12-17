import { test } from "node:test";
import assert from "node:assert/strict";
import { giderKarsilikSayfalari } from "../../lib/finans/gider-karsilik-sayfalari.ts";
import { karsilikToplami, kategoriToplamlari, satirKarsiligi } from "../../lib/finans/kur-karsilik.ts";

/* 17.12.2026: Finans raporunun Excel'i ekrandaki gider karşılıklarını AYNI modelden yazar. */
const E = { "2026-12-14": { gun: "2026-12-14", kur: { USD: 43 } } };
const satirlar = [
  { aciklama: "Ofis kirası", kategori: "Kira", gun: "2026-12-14", birim: "TRY", tutar: 43_000_00 },
  { aciklama: "Lisans", kategori: "Yazılım", gun: "2026-12-14", birim: "USD", tutar: 100_00 },
  { aciklama: "Eski", kategori: "Yazılım", gun: "2026-01-01", birim: "USD", tutar: 1_00 },
].map((s) => ({ ...s, karsilik: satirKarsiligi(s, E, "2026-12-17", null) }));
const m = { satirlar, kategoriler: kategoriToplamlari(satirlar), toplam: karsilikToplami(satirlar.map((s) => s.karsilik)), kategori: "" };

test("döküm: istenen sütunlar, birim biçimi, çevrilemeyen 'Kur bulunamadı', toplam satırı", () => {
  const [dokum, kat] = giderKarsilikSayfalari(m);
  assert.deepEqual(dokum.sutunlar.map((s) => s.baslik).slice(0, 7), ["Gider", "Kategori", "Tarih", "Orijinal Tutar", "Para birimi", "TL Karşılığı", "USD Karşılığı"]);
  assert.deepEqual(dokum.satirlar[0].slice(3, 7), [{ deger: 43_000, bicim: "para" }, "TRY", { deger: 43_000, bicim: "para" }, { deger: 1_000, bicim: "usd" }]);
  assert.deepEqual(dokum.satirlar[1].slice(5, 7), [{ deger: 4_300, bicim: "para" }, { deger: 100, bicim: "usd" }]);
  assert.equal(dokum.satirlar[2][5], "Kur bulunamadı");
  const top = dokum.satirlar.at(-1)!;
  assert.deepEqual(top.slice(5, 7), [{ deger: 47_300, bicim: "para" }, { deger: 1_101, bicim: "usd" }]);
  assert.match(String(top[8]), /1 kayıt TL'ye çevrilemedi/);
  assert.deepEqual(kat.satirlar.map((r) => r[0]), ["Kira", "Yazılım", "Toplam"]);
  assert.ok(kat.ad.length <= 31 && dokum.ad.length <= 31);
});
