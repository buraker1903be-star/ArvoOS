import { test } from "node:test";
import assert from "node:assert/strict";
import {
  devirAlanTuruMu,
  devirEtiketiSorunu,
  devirYanitiMetni,
  devirYanitlariniCoz,
  devirYanitlariniOku,
  satisKayitlariGorunur,
  type DevirAlani,
} from "../../lib/operasyon-devri";

const ALANLAR: DevirAlani[] = [
  { id: "b", etiket: "Sunum tarihi ve saati", tur: "tarih_saat", zorunlu: false, sira: 20 },
  { id: "a", etiket: "Müşteri etik kurul sürecini kendisi yürüttü", tur: "onay", zorunlu: true, sira: 10 },
  { id: "c", etiket: "Danışman", tur: "kisa_metin", zorunlu: true, sira: 30 },
];

test("alan türü ve etiket denetimi", () => {
  assert.ok(devirAlanTuruMu("onay") && devirAlanTuruMu("tarih_saat") && devirAlanTuruMu("kisa_metin"));
  assert.equal(devirAlanTuruMu("dosya"), false);
  assert.ok(devirEtiketiSorunu(" a "));
  assert.equal(devirEtiketiSorunu("Etik kurul"), null);
  assert.ok(devirEtiketiSorunu("x".repeat(161)));
});

test("formdan yanıtlar: işaretsiz onay false, boş metin gönderilmez, eksik zorunlular sırayla", () => {
  const bos = devirYanitlariniOku(ALANLAR, () => null);
  assert.deepEqual(bos.yanitlar, { a: "false" });
  assert.deepEqual(bos.eksik, ["Müşteri etik kurul sürecini kendisi yürüttü", "Danışman"]);
  const form: Record<string, string> = { alan_a: "on", alan_b: "2026-12-20T14:30", alan_c: " Dr. Kaya " };
  const dolu = devirYanitlariniOku(ALANLAR, (ad) => form[ad] ?? null);
  assert.deepEqual(dolu.yanitlar, { a: "true", b: "2026-12-20T14:30", c: "Dr. Kaya" });
  assert.deepEqual([dolu.eksik, dolu.sorunlar], [[], []]);
  const bozuk = devirYanitlariniOku(ALANLAR, (ad) => ({ alan_a: "on", alan_b: "yarın", alan_c: "x".repeat(301) } as Record<string, string>)[ad] ?? null);
  assert.equal(bozuk.sorunlar.length, 2);
});

test("yanıt metni: Evet/Hayır, tarih-saat Türkçe ve dilimsiz, boş Belirtilmemiş", () => {
  assert.equal(devirYanitiMetni({ etiket: "E", tur: "onay", deger: true }), "Evet");
  assert.equal(devirYanitiMetni({ etiket: "E", tur: "onay", deger: false }), "Hayır");
  assert.equal(devirYanitiMetni({ etiket: "S", tur: "tarih_saat", deger: "2026-12-20T00:30" }), "20 Aralık 2026 · 00:30");
  assert.equal(devirYanitiMetni({ etiket: "S", tur: "tarih_saat", deger: null }), "Belirtilmemiş");
  assert.equal(devirYanitiMetni({ etiket: "D", tur: "kisa_metin", deger: "Dr. Kaya" }), "Dr. Kaya");
});

test("devir kaydının yanıtları güvenli çözülür", () => {
  assert.deepEqual(devirYanitlariniCoz(null), []);
  const r = devirYanitlariniCoz([{ alan_id: "a", etiket: "E", tur: "onay", zorunlu: true, deger: true }, { etiket: 3 }, "x", { etiket: "S", tur: "tarih_saat", deger: 5 }]);
  assert.deepEqual(r, [{ alan_id: "a", etiket: "E", tur: "onay", zorunlu: true, deger: true }, { alan_id: undefined, etiket: "S", tur: "tarih_saat", zorunlu: false, deger: null }]);
});

test("satış kayıtları: yönetici ve talebin temsilcisi görür, operasyon personeli görmez", () => {
  assert.equal(satisKayitlariGorunur({ yonetici: true, benimPersonelId: null, satisTemsilcisiId: null }), true);
  assert.equal(satisKayitlariGorunur({ yonetici: false, benimPersonelId: "m", satisTemsilcisiId: "m" }), true);
  assert.equal(satisKayitlariGorunur({ yonetici: false, benimPersonelId: "e", satisTemsilcisiId: "m" }), false);
  assert.equal(satisKayitlariGorunur({ yonetici: false, benimPersonelId: null, satisTemsilcisiId: null }), false);
});
