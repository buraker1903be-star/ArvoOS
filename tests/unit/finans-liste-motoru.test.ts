import { test } from "node:test";
import assert from "node:assert/strict";
import { KISA_LISTE_SATIRI, aramayaUyar, birimToplamlari, finansGrubu, finansSirala, kisaListeMi } from "../../lib/finans/liste-motoru";
import { TABLO_SUTUNLARI, siralamaCoz } from "../../lib/tablo-tercihleri";

/*
  Finans listelerinin sıralama/grup/toplam kuralı (lib/finans/liste-motoru.ts).
  Eskiden listeler tek seferde çiziliyor, alt toplam yalnızca TRY
  satırlarından geliyordu; burada "sıralama gruplardan ÖNCE tüm kümeye",
  "toplam tüm kümeden ve birim başına" sabitleniyor.
*/
type S = { id: string; ad: string; tutar: number | null; gun: string | null; birim: string };
const kume: S[] = Array.from({ length: 130 }, (_, i) => ({
  id: `id-${String(i + 1).padStart(3, "0")}`,
  ad: `Liste Carisi ${String(i + 1).padStart(3, "0")}`,
  tutar: i % 13 === 0 ? null : ((i * 7919) % 997 + 1) * 1000,
  gun: i % 5 === 0 ? null : `2026-${String((i % 12) + 1).padStart(2, "0")}-10`,
  birim: i % 10 === 0 ? "USD" : "TRY",
}));
const anahtarlar = { ad: (s: S) => s.ad, bakiye: (s: S) => s.tutar, sonHareket: (s: S) => s.gun };
const katalog = TABLO_SUTUNLARI.finans_musteriler;

test("sıralama bütün kümeye uygulanır, gruplar birleşince tekdüze ve yinelemesiz", () => {
  for (const yon of ["artan", "azalan"]) {
    const siralama = siralamaCoz(katalog, "bakiye", yon);
    assert.ok(siralama);
    const sirali = finansSirala(kume, siralama, anahtarlar);
    const birlesik: S[] = [];
    for (let bas = 0, devam = true; devam; bas += 50) {
      const g = finansGrubu(sirali, bas);
      birlesik.push(...g.satirlar);
      devam = g.devam;
    }
    assert.equal(birlesik.length, kume.length);
    assert.equal(new Set(birlesik.map((s) => s.id)).size, kume.length);
    const dolu = birlesik.filter((s) => s.tutar !== null).map((s) => s.tutar as number);
    for (let i = 1; i < dolu.length; i++) assert.ok(yon === "artan" ? dolu[i - 1] <= dolu[i] : dolu[i - 1] >= dolu[i]);
    /* Boş değer yön ne olursa olsun sonda. */
    const ilkBos = birlesik.findIndex((s) => s.tutar === null);
    assert.ok(birlesik.slice(ilkBos).every((s) => s.tutar === null));
  }
});

test("eşitlikte kimlik artan: iki yükleme arasında sıra değişmez", () => {
  const esit = [{ id: "c", ad: "A" }, { id: "a", ad: "A" }, { id: "b", ad: "A" }];
  const s = siralamaCoz([{ anahtar: "ad", ad: "Ad", sira: { kolon: "ad", tur: "metin" } }], "ad", "azalan");
  assert.deepEqual(finansSirala(esit, s, { ad: (x) => x.ad }).map((x) => x.id), ["a", "b", "c"]);
});

test("sıralama yoksa varsayılan, bilinmeyen anahtar yok sayılır", () => {
  const v = finansSirala(kume, null, anahtarlar, (a, b) => b.ad.localeCompare(a.ad, "tr"));
  assert.equal(v[0].id, "id-130");
  assert.equal(siralamaCoz(katalog, "yok_boyle", "artan"), null);
});

test("Türkçe metin sırası (İ, Ş, Ç) ve tarih sırası", () => {
  const l = [{ id: "1", ad: "Şahin" }, { id: "2", ad: "Çelik" }, { id: "3", ad: "İnci" }, { id: "4", ad: "Zeynep" }, { id: "5", ad: "Can" }];
  const s = siralamaCoz([{ anahtar: "ad", ad: "Ad", sira: { kolon: "ad", tur: "metin" } }], "ad", "artan");
  assert.deepEqual(finansSirala(l, s, { ad: (x) => x.ad }).map((x) => x.ad), ["Can", "Çelik", "İnci", "Şahin", "Zeynep"]);
  const t = siralamaCoz(katalog, "sonHareket", "artan");
  const g = finansSirala(kume, t, anahtarlar).filter((x) => x.gun).map((x) => x.gun as string);
  assert.deepEqual(g, [...g].sort());
});

test("grup sınırları: 50'lik gruplar, son grupta devam yok", () => {
  assert.deepEqual([finansGrubu(kume, 0).satirlar.length, finansGrubu(kume, 0).devam], [50, true]);
  assert.deepEqual([finansGrubu(kume, 100).satirlar.length, finansGrubu(kume, 100).devam], [30, false]);
  assert.equal(finansGrubu(kume, 500).satirlar.length, 0);
});

test("toplam tüm kümeden ve para birimi başına; TRY başta, birimler karışmaz", () => {
  const t = birimToplamlari(kume, (s) => s.birim, (s) => s.tutar);
  assert.deepEqual(t.map((x) => x.birim), ["TRY", "USD"]);
  const tl = kume.filter((s) => s.birim === "TRY").reduce((a, s) => a + (s.tutar ?? 0), 0);
  assert.equal(t[0].tutar, tl);
  /* İlk grubun toplamı tüm kümenin toplamı DEĞİL (eski hata sınıfı). */
  const ilk = birimToplamlari(finansGrubu(kume, 0).satirlar, (s) => s.birim, (s) => s.tutar);
  assert.notEqual(ilk[0].tutar, t[0].tutar);
  assert.deepEqual(birimToplamlari([{ b: null, t: 5 }, { b: "eur", t: 2 }], (x) => x.b, (x) => x.t), [{ birim: "TRY", tutar: 5 }, { birim: "EUR", tutar: 2 }]);
});

test("arama Türkçe büyük/küçük harf duyarsız", () => {
  assert.ok(aramayaUyar("İSTANBUL", ["istanbul üniversitesi"]));
  assert.ok(aramayaUyar("  ", ["x"]));
  assert.ok(!aramayaUyar("ankara", ["İzmir", null]));
});

test("Finans ve rapor tabloları: varsayılan gizli sıralanabilir sütun açılınca iki yönde sıralanır; kimlik sütunu sabit", () => {
  for (const [tablo, sutunlar] of Object.entries(TABLO_SUTUNLARI)) {
    if (!/^(finans|rapor)_/.test(tablo)) continue;
    assert.ok(sutunlar.some((s) => s.sabit), `${tablo}: gizlenemeyen kimlik sütunu yok`);
    for (const s of sutunlar.filter((x) => x.sira)) {
      assert.equal(siralamaCoz(sutunlar, s.anahtar, "artan")?.artan, true, `${tablo}.${s.anahtar}`);
      assert.equal(siralamaCoz(sutunlar, s.anahtar, "azalan")?.artan, false, `${tablo}.${s.anahtar}`);
    }
  }
});

test("kısa liste: bütün küme yüklü ve en çok on satırsa toplam son satırın altında; devam varsa ya da on birden çoksa kartın dibinde", () => {
    assert.equal(KISA_LISTE_SATIRI, 10);
    assert.equal(kisaListeMi({ satirlar: [1, 2, 3], devam: false }), true);
    assert.equal(kisaListeMi({ satirlar: Array(10).fill(0), devam: false }), true);
    assert.equal(kisaListeMi({ satirlar: Array(11).fill(0), devam: false }), false);
    assert.equal(kisaListeMi({ satirlar: Array(5).fill(0), devam: true }), false);
});
