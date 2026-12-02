import { test } from "node:test";
import assert from "node:assert/strict";
import { talepKonusu } from "@/lib/talep-konusu";

test("konu başlıktan, hizmet türü alt satırda", () => {
  assert.deepEqual(talepKonusu("Yüksek lisans tezi analiz desteği", "İstatistik analiz"), { konu: "Yüksek lisans tezi analiz desteği", alt: "İstatistik analiz", bos: false });
});

test("başlık hizmet türünün tekrarıysa alt satır yok (eski Konu sütununun kaldırılma sebebi)", () => {
  assert.equal(talepKonusu("İstatistik  Analiz ", "istatistik analiz").alt, null);
  assert.equal(talepKonusu("İSTATİSTİK ANALİZ", "İstatistik analiz").alt, null);
});

test("başlık boşsa hizmet türü başlığa çıkar; ikisi de boşsa açıkça belirtilmedi", () => {
  assert.deepEqual(talepKonusu("  ", "Danışmanlık"), { konu: "Danışmanlık", alt: null, bos: false });
  assert.deepEqual(talepKonusu(null, null), { konu: "Konu belirtilmedi", alt: null, bos: true });
});
