import { test } from "node:test";
import assert from "node:assert/strict";
import { DOKUM_SIRA_ANAHTARLARI, dokumSirala } from "../../lib/rapor-dokum-sirasi";
import { TABLO_SUTUNLARI } from "../../lib/tablo-tercihleri";

/*
  Rapor dökümünün ekran ve Excel sırası (lib/rapor-dokum-sirasi.ts).
  Eskiden Excel bilerek varsayılan sırayla iniyordu; 09.12.2026'dan beri
  ikisi de aynı işlevden geçiyor. Burada "sıralama yoksa raporun verdiği
  sıra", "sıralama varsa küme aynı, sıra seçilen sütuna göre" ve "her
  sıralanabilir sütunun anahtarı var" sabitleniyor.
*/
const satirlar = [
  { id: "c", no: "S-3", musteri: "Beta", baslik: "", tutar: 300, gun: "2026-12-01" },
  { id: "a", no: "S-1", musteri: "Gama", baslik: "", tutar: 200, gun: "2026-12-03" },
  { id: "b", no: "S-2", musteri: "Alfa", baslik: "", tutar: 100, gun: "2026-12-02" },
];
const A = DOKUM_SIRA_ANAHTARLARI.rapor_satis_buyuk;

test("sıralama yoksa raporun verdiği sıra korunur", () => {
  assert.deepEqual(dokumSirala("rapor_satis_buyuk", satirlar, A, undefined, undefined).map((x) => x.id), ["c", "a", "b"]);
});

test("seçilen sütuna göre dizer, küme değişmez", () => {
  const artan = dokumSirala("rapor_satis_buyuk", satirlar, A, "musteri", "artan").map((x) => x.musteri);
  assert.deepEqual(artan, ["Alfa", "Beta", "Gama"]);
  const azalan = dokumSirala("rapor_satis_buyuk", satirlar, A, "imza", "azalan").map((x) => x.id);
  assert.deepEqual(azalan, ["a", "b", "c"]);
});

test("katalogda olmayan sütun varsayılan sıraya düşer", () => {
  assert.deepEqual(dokumSirala("rapor_satis_buyuk", satirlar, A, "yok", "artan").map((x) => x.id), ["c", "a", "b"]);
});

test("her sıralanabilir döküm sütununun anahtarı var", () => {
  for (const [tablo, anahtarlar] of Object.entries(DOKUM_SIRA_ANAHTARLARI)) {
    const sutunlar = TABLO_SUTUNLARI[tablo as keyof typeof TABLO_SUTUNLARI];
    for (const s of sutunlar) if (s.sira) assert.ok(s.sira.kolon in anahtarlar, `${tablo}.${s.sira.kolon}`);
  }
});
