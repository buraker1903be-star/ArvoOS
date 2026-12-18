import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  akisSec, akisYayimlanmadiMesaji, alanDegeriYazisi, alanTanimiDenetle, alanYanitlariniOku, gosterilecekSureler, gunlerdenSureler,
  sorumluRolAdi, sorumluRolMu, surelerdenGunler, taslakFarkliMi, type HizmetAlani,
} from "../../lib/is-akisi";

describe("hedef süre ↔ termin günü", () => {
  test("süreler toplanarak termin günü olur; süresiz görev tarihsiz kalır ve sırayı ilerletmez", () => {
    assert.deepEqual(surelerdenGunler([2, 5, null, 1, 0]), [2, 7, null, 8, 8]);
  });
  test("eski kayıtların günleri süreye çevrilir; geri dönüş aynı günleri verir", () => {
    const gunler = [2, 7, null, 8];
    const sureler = gunlerdenSureler(gunler);
    assert.deepEqual(sureler, [2, 5, null, 1]);
    assert.deepEqual(surelerdenGunler(sureler), gunler);
  });
  test("sıra dışı gün 0 süre sayılır", () => {
    assert.deepEqual(gunlerdenSureler([5, 3, 9]), [5, 0, 4]);
  });
  test("kayıtlı süre türetilenden önce gelir", () => {
    assert.deepEqual(gosterilecekSureler([{ day_offset: 2, hedef_sure_gun: null }, { day_offset: 7, hedef_sure_gun: 4 }]), [2, 4]);
  });
});

describe("sorumlu rol", () => {
  test("bilinen roller ve adları", () => {
    assert.equal(sorumluRolAdi("owner"), "Kurum Sahibi");
    assert.equal(sorumluRolAdi("operasyoncu"), "Operasyon Personeli");
    assert.equal(sorumluRolAdi(null), null);
    assert.ok(sorumluRolMu("manager"));
    assert.ok(!sorumluRolMu("root"));
  });
});

describe("taslak ↔ yayımlanan sürüm", () => {
  const a = { code: "a", title: "Keşif", phase_title: null, sort_order: 10, day_offset: 2, hedef_sure_gun: 2, sorumlu_rol: "member", zorunlu: true };
  test("hiç yayın yokken dolu taslak farklıdır, boş taslak değildir", () => {
    assert.equal(taslakFarkliMi([a], null), true);
    assert.equal(taslakFarkliMi([], null), false);
  });
  test("aynı içerik (alan sırası farklı da olsa) aynıdır; rol değişikliği farktır", () => {
    assert.equal(taslakFarkliMi([a], [{ ...a }]), false);
    assert.equal(taslakFarkliMi([a], [{ ...a, sorumlu_rol: "admin" }]), true);
    assert.equal(taslakFarkliMi([a], [{ ...a, zorunlu: false }]), true);
  });
});

describe("hizmete özel alan tanımı", () => {
  test("seçim listesi virgül ya da satırla ayrılır, tekrar atılır, en az iki seçenek ister", () => {
    assert.deepEqual(alanTanimiDenetle({ etiket: " Paket ", tur: "secim", secenekler: "Temel, Kurumsal\nTemel", zorunlu: false }, []),
      { etiket: "Paket", tur: "secim", secenekler: ["Temel", "Kurumsal"], zorunlu: false });
    assert.deepEqual(alanTanimiDenetle({ etiket: "Paket", tur: "secim", secenekler: "Tek", zorunlu: false }, []), { hata: "Seçim listesi en az iki seçenek ister." });
  });
  test("aynı adla ikinci alan ve geçersiz tür reddedilir", () => {
    assert.ok("hata" in alanTanimiDenetle({ etiket: "paket", tur: "metin", secenekler: "", zorunlu: false }, [{ etiket: "Paket" }]));
    assert.ok("hata" in alanTanimiDenetle({ etiket: "Not", tur: "resim", secenekler: "", zorunlu: false }, []));
  });
});

describe("yeni işte alan yanıtları", () => {
  const alanlar: HizmetAlani[] = [
    { id: "1", etiket: "Sayfa sayısı", tur: "sayi", secenekler: [], zorunlu: true, sira: 10 },
    { id: "2", etiket: "Paket", tur: "secim", secenekler: ["Temel", "Kurumsal"], zorunlu: false, sira: 20 },
    { id: "3", etiket: "Alan adı hazır", tur: "onay", secenekler: [], zorunlu: false, sira: 30 },
    { id: "4", etiket: "Yayın tarihi", tur: "tarih", secenekler: [], zorunlu: false, sira: 40 },
  ];
  test("geçerli yanıtlar türüne göre çevrilir", () => {
    const form: Record<string, string> = { "1": "1.200", "2": "Kurumsal", "3": "on", "4": "2027-02-01" };
    const sonuc = alanYanitlariniOku(alanlar, (id) => form[id] ?? null);
    assert.ok("yanitlar" in sonuc);
    assert.deepEqual(sonuc.yanitlar.map((y) => y.deger), [1200, "Kurumsal", true, "2027-02-01"]);
  });
  test("zorunlu boş alan ve listede olmayan seçenek reddedilir", () => {
    assert.deepEqual(alanYanitlariniOku(alanlar, () => null), { hata: "Zorunlu alanlar eksik: Sayfa sayısı" });
    assert.ok("hata" in alanYanitlariniOku(alanlar, (id) => (id === "1" ? "3" : id === "2" ? "Altın" : null)));
  });
  test("gösterim", () => {
    assert.equal(alanDegeriYazisi({ tur: "onay", deger: false }), "Hayır");
    assert.equal(alanDegeriYazisi({ tur: "tarih", deger: "2027-02-01" }), "01.02.2027");
    assert.equal(alanDegeriYazisi({ tur: "metin", deger: null }), "—");
  });
});

/* Ortak örnek tablosu: veritabanındaki ikizi (public.is_akisi_secimi) aynı satırlarla tests/db/hizmet-devri.test.mjs'te sınanır. */
describe("tek akış seçme kuralı (ortak örnek tablosu)", () => {
  const tablo = JSON.parse(readFileSync(new URL("../fixtures/akis-secimi.json", import.meta.url), "utf8"));
  for (const o of tablo.ornekler) {
    test(o.ad, () => {
      const s = akisSec({ hizmet: o.hizmet, secilenTur: o.secilen, turler: tablo.turler, yayimlananlar: tablo.yayimlananlar });
      assert.deepEqual({ tur: s.tur, hizmetAkisi: s.hizmetAkisi, yayinda: s.yayinda }, o.beklenen);
      // Engel yalnızca bağlı akış yayımlanmamışken: taslaktan görev üretilmez.
      assert.equal(s.engel !== null, o.beklenen.hizmetAkisi && !o.beklenen.yayinda);
    });
  }
  test("engel metni hizmeti ve akışın adını söyler", () => {
    const s = akisSec({ hizmet: "Logo Tasarım", secilenTur: null, turler: tablo.turler, yayimlananlar: [] });
    assert.equal(s.engel, akisYayimlanmadiMesaji("Logo Tasarım", "Logo Akışı"));
    assert.match(s.engel ?? "", /henüz yayımlanmadı/);
  });
});
