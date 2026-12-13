import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BLOK_TURLERI, ZORUNLU_BLOKLAR, blokEkle, blokGuncelle, blokSil, blokTasi, bloklariDenetle, sablonCoz, sablonMetniDoldur,
  varsayilanBloklar, type SablonBlogu,
} from "../../lib/belge-sablonu";

/*
  Teklif ve sözleşme tasarımcısı (13.12.2026, 20261213131748). Bloklar
  hem burada hem veritabanında (public.belge_sablonu_sorunu) denetleniyor;
  iki liste ayrışırsa ekran "kaydedildi" deyip veritabanı reddeder ya da
  tersi olur. Bu test listeleri migration metniyle karşılaştırır.
*/
const MIGRATION = readFileSync(new URL("../../supabase/migrations/20261213131748_belge_sablon_tasarimcisi.sql", import.meta.url), "utf8");
const sqlListesi = (ad: string) => {
  const m = MIGRATION.match(new RegExp(`${ad} constant text\\[\\] := array\\[([^\\]]+)\\]`));
  assert.ok(m, `${ad} migration'da bulunamadı`);
  return [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
};

describe("veritabanı ikizi", () => {
  test("izinli ve tekil blok listeleri migration ile aynı", () => {
    assert.deepEqual(sqlListesi("v_izinli"), BLOK_TURLERI.map((b) => b.tur));
    assert.deepEqual(sqlListesi("v_tekil"), BLOK_TURLERI.filter((b) => b.tekil).map((b) => b.tur));
  });
  test("zorunlu bloklar migration ile aynı", () => {
    const m = MIGRATION.match(/case p_tur when 'proposal' then array\[([^\]]+)\] else array\[([^\]]+)\] end/);
    assert.ok(m);
    const liste = (s: string) => [...s.matchAll(/'([a-z_]+)'/g)].map((x) => x[1]);
    assert.deepEqual(liste(m[1]), [...ZORUNLU_BLOKLAR.proposal]);
    assert.deepEqual(liste(m[2]), [...ZORUNLU_BLOKLAR.contract]);
  });
});

describe("denetim", () => {
  test("varsayılan düzen her iki türde yayımlanabilir", () => {
    assert.equal(bloklariDenetle("proposal", varsayilanBloklar("proposal"), true), null);
    assert.equal(bloklariDenetle("contract", varsayilanBloklar("contract"), true), null);
  });
  test("taslak eksik olabilir, yayın zorunlu blok ister", () => {
    const eksik: SablonBlogu[] = [{ id: "a", tur: "kosullar" }, { id: "b", tur: "imza" }];
    assert.equal(bloklariDenetle("proposal", eksik), null);
    assert.equal(bloklariDenetle("proposal", eksik, true), "Zorunlu blok eksik: Hizmet kalemleri.");
    assert.equal(bloklariDenetle("contract", eksik, true), null);
  });
  test("tekil blok iki kez, bilinmeyen yer tutucu ve boş metin reddedilir", () => {
    assert.match(bloklariDenetle("contract", [{ id: "a", tur: "imza" }, { id: "b", tur: "imza" }]) ?? "", /bir kez/);
    assert.match(bloklariDenetle("contract", [{ id: "a", tur: "metin", metin: "{gecerlilik_tarihi}" }]) ?? "", /Tanınmayan yer tutucu: \{gecerlilik_tarihi\}/);
    assert.equal(bloklariDenetle("proposal", [{ id: "a", tur: "metin", metin: "{gecerlilik_tarihi}" }]), null);
    assert.match(bloklariDenetle("contract", [{ id: "a", tur: "metin", metin: "  " }, { id: "b", tur: "kosullar" }, { id: "c", tur: "imza" }], true) ?? "", /Metin bloğunun metni boş/);
  });
  test("sablonCoz bozuk öğede null döner (sessizce eksik belge çizilmez)", () => {
    assert.equal(sablonCoz([{ id: "a", tur: "script" }]), null);
    assert.equal(sablonCoz({}), null);
    assert.deepEqual(sablonCoz([{ id: "a", tur: "logo", hizalama: "orta", fazla: 1 }]), [{ id: "a", tur: "logo", hizalama: "orta" }]);
  });
});

describe("yer tutucu ve düzenleyici", () => {
  test("bilinen yer tutucular dolar, bilinmeyen görünür kalır", () => {
    assert.equal(sablonMetniDoldur("Sayın {musteri_adi}, {belge_no} — {yok}", { musteri_adi: "Ayşe", belge_no: "TKF-1" }), "Sayın Ayşe, TKF-1 — {yok}");
  });
  test("ekle, taşı, güncelle, sil", () => {
    let b: SablonBlogu[] = [{ id: "a", tur: "kosullar" }];
    b = blokEkle(b, "imza", () => 0.5);
    assert.equal(b.length, 2);
    assert.equal(blokEkle(b, "imza").length, 2, "tekil blok ikinci kez eklenmez");
    b = blokEkle(b, "metin", () => 0.25);
    assert.equal(b[2].metin, "");
    b = blokTasi(b, b[2].id, "yukari");
    assert.equal(b[1].tur, "metin");
    assert.deepEqual(blokTasi(b, "a", "yukari").map((x) => x.id), b.map((x) => x.id), "en üstteki yukarı gitmez");
    b = blokGuncelle(b, b[1].id, { metin: "Merhaba" });
    assert.equal(b[1].metin, "Merhaba");
    assert.equal(blokSil(b, "a").length, 2);
  });
});
