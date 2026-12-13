import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  acikSorular, bekleyenYanitSayisi, cevapSorunu, cevapYazisi, gunYazisi, hizmeteUyanSablonlar,
  secenekleriAyristir, soruFormunuOku, sorulariCoz, type SoruSablonu,
} from "../../lib/musteri-sorulari.ts";

const sablon = (id: string, soru: string, hizmet: string | null, sira: number, ek: Partial<SoruSablonu> = {}): SoruSablonu =>
  ({ id, hizmet_adi: hizmet, soru, tur: "kisa_metin", secenekler: [], sira, aktif: true, ...ek });

describe("müşteri soruları", () => {
  test("şablonlar hizmete göre süzülür (Türkçe büyük/küçük harf), pasif atlanır", () => {
    const liste = [
      sablon("a", "Verileriniz hazır mı?", null, 10),
      sablon("b", "Etik kurul başvurunuzu yaptınız mı?", "İstatistik Analiz", 20),
      sablon("c", "Logo renkleri?", "Logo Tasarım", 5),
      sablon("d", "Eski soru", null, 1, { aktif: false }),
    ];
    assert.deepEqual(hizmeteUyanSablonlar(liste, "istatistik analiz").map((s) => s.id), ["a", "b"]);
    assert.deepEqual(hizmeteUyanSablonlar(liste, "İSTATİSTİK  ANALİZ").map((s) => s.id), ["a", "b"]);
    assert.deepEqual(hizmeteUyanSablonlar(liste, null).map((s) => s.id), ["a"], "hizmetsiz sözleşmede yalnızca genel şablonlar");
  });

  test("seçenekler satır/noktalı virgülle ayrılır (virgül değil), tekrar atılır", () => {
    assert.deepEqual(secenekleriAyristir("Evet, hazır\nKısmen; Hayır\nkısmen\n\n"), ["Evet, hazır", "Kısmen", "Hayır"]);
    assert.deepEqual(secenekleriAyristir("Evet\nHayır\nEVET"), ["Evet", "Hayır"]);
  });

  test("form: şablon + serbest soru okunur; boş satır atlanır; aynı metin bir kez; eksik seçenek reddedilir", () => {
    const sablonlar = [sablon("a", "Verileriniz hazır mı?", null, 10, { tur: "secenek", secenekler: ["Evet", "Hayır"] })];
    const alanlar: Record<string, string> = {
      serbest_soru_0: "Sunum tarihiniz ne zaman?", serbest_tur_0: "tarih",
      serbest_soru_1: "  ",
      serbest_soru_2: "verileriniz hazır mı?", serbest_tur_2: "kisa_metin",
    };
    const { sorular, sorunlar } = soruFormunuOku(sablonlar, ["a"], (ad) => alanlar[ad] ?? null);
    assert.deepEqual(sorunlar, []);
    assert.deepEqual(sorular, [
      { soru: "Verileriniz hazır mı?", tur: "secenek", secenekler: ["Evet", "Hayır"], sablon_id: "a" },
      { soru: "Sunum tarihiniz ne zaman?", tur: "tarih", secenekler: [], sablon_id: null },
    ]);
    const eksik = soruFormunuOku([], [], (ad) => ({ serbest_soru_0: "Hangisi?", serbest_tur_0: "secenek", serbest_secenek_0: "Tek" } as Record<string, string>)[ad] ?? null);
    assert.match(eksik.sorunlar[0], /2–12 seçenek/);
    assert.deepEqual(soruFormunuOku([], [], () => null).sorunlar, ["En az bir soru seçin ya da yazın."]);
  });

  test("cevap metni: belli değil ile bekleyen ayrı; tarih Türkçe; bekleyen sayısı belli değil'i de sayar", () => {
    assert.equal(cevapYazisi({ durum: "belli_degil", cevap: null, tur: "tarih" }), "Henüz belli değil");
    assert.equal(cevapYazisi({ durum: "bekliyor", cevap: null, tur: "tarih" }), "Yanıt bekleniyor");
    assert.equal(cevapYazisi({ durum: "yanitlandi", cevap: "2027-01-15", tur: "tarih" }), "15 Ocak 2027");
    assert.equal(gunYazisi("2027-12-03"), "3 Aralık 2027");
    const sorular = [{ durum: "yanitlandi" as const }, { durum: "belli_degil" as const }, { durum: "bekliyor" as const }];
    assert.equal(bekleyenYanitSayisi(sorular), 2);
    assert.equal(acikSorular(sorular).length, 2);
  });

  test("cevap denetimi türe göre", () => {
    assert.equal(cevapSorunu({ tur: "tarih", secenekler: [] }, "2027-02-30"), "Geçerli bir tarih seçin.");
    assert.equal(cevapSorunu({ tur: "tarih", secenekler: [] }, "2027-02-28"), null);
    assert.equal(cevapSorunu({ tur: "secenek", secenekler: ["Evet", "Hayır"] }, "Belki"), "Seçeneklerden birini işaretleyin.");
    assert.match(cevapSorunu({ tur: "kisa_metin", secenekler: [] }, " ") ?? "", /Henüz belli değil/);
  });

  test("bozuk satır atlanır", () => {
    const cozulen = sorulariCoz([
      { id: "1", soru: "S?", tur: "tarih", secenekler: null, durum: "bekliyor", cevap: null, yanit_at: null, created_at: "x", kaynak: "operasyon" },
      { id: "2", soru: "S?", tur: "bilinmeyen", durum: "bekliyor" },
      null,
    ]);
    assert.equal(cozulen.length, 1);
    assert.equal(cozulen[0].kaynak, "operasyon");
    assert.deepEqual(cozulen[0].secenekler, []);
  });
});
