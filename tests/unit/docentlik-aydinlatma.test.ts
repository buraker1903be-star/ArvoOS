import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { AYDINLATMA_BOLUMLERI, aydinlatmaFormunuOku, aydinlatmaMetniMi, aydinlatmaSablonu } from "../../lib/docentlik/aydinlatma.ts";

const dolu = (degistir: Record<string, string> = {}) => {
  const alanlar: Record<string, string> = {};
  for (const [k] of AYDINLATMA_BOLUMLERI) alanlar[`aydinlatma_${k}`] = `Kurumun ${k} bölümü için yazdığı açıklama metni.`;
  return { ...alanlar, ...degistir };
};

describe("doçentlik KVKK aydınlatma metni", () => {
  test("KVKK m.10'un altı başlığı: veri sorumlusu, amaç, hukuki sebep, toplama yöntemi, aktarım, haklar", () => {
    assert.deepEqual(AYDINLATMA_BOLUMLERI.map(([k]) => k), ["veri_sorumlusu", "amac", "hukuki_sebep", "toplama_yontemi", "aktarim", "haklar"]);
  });

  test("şablon kurumun unvanını yazar ama yer tutucusuyla KAYDEDİLEMEZ (kurum kendi bilgisini yazmadan yayımlayamaz)", () => {
    const s = aydinlatmaSablonu({ ad: "Akademik", unvan: "Akademik Ltd." });
    assert.match(s.veri_sorumlusu, /^Akademik Ltd\./);
    const okuma = aydinlatmaFormunuOku((ad) => (ad.startsWith("aydinlatma_") ? s[ad.slice(11) as keyof typeof s] : null));
    assert.ok(okuma.sorunlar.some((x) => /yer tutucu/.test(x)), okuma.sorunlar.join(" | "));
    // Şablon aktarım bölümü ArvoAI'a kişisel veri gitmediğini söyler.
    assert.match(s.aktarim, /GÖNDERİLMEZ/);
  });

  test("dolu metin okunur; boş açık rıza null (rıza istenmez), kısa bölüm reddedilir", () => {
    const tamam = aydinlatmaFormunuOku((ad) => dolu()[ad] ?? null);
    assert.deepEqual(tamam.sorunlar, []);
    assert.equal(tamam.acikRiza, null);
    const kisa = aydinlatmaFormunuOku((ad) => dolu({ aydinlatma_haklar: "kısa" })[ad] ?? null);
    assert.ok(kisa.sorunlar.some((x) => /Haklarınız/.test(x)));
    const riza = aydinlatmaFormunuOku((ad) => ({ ...dolu(), acik_riza: "  İstatistik için rıza veriyorum.  " })[ad] ?? null);
    assert.equal(riza.acikRiza, "İstatistik için rıza veriyorum.");
  });

  test("veritabanından gelen eksik metin adaya gösterilmez (null)", () => {
    const tam = Object.fromEntries(AYDINLATMA_BOLUMLERI.map(([k]) => [k, "metin"]));
    assert.ok(aydinlatmaMetniMi(tam));
    assert.equal(aydinlatmaMetniMi({ ...tam, haklar: "  " }), null);
    assert.equal(aydinlatmaMetniMi(null), null);
  });
});
