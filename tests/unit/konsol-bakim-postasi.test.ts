import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { bakimPostasi } from "../../lib/konsol/bakim-postasi";

describe("planlı bakım mektubu", () => {
  const posta = bakimPostasi({
    baslik: "ArvoLab bakımı",
    mesaj: "Yazım asistanı kapalı olacak.",
    baslangic: "2026-12-02T23:00:00.000Z",
    bitis: "2026-12-03T01:00:00.000Z",
    adres: "https://yonetim.arvo-os.com/panel/notifications",
    satici: "Arvo Yazılım",
  });

  test("saatler Türkiye saatiyle ve bunu yazıyor", () => {
    /* 23:00 UTC = 02:00 İstanbul. Dilim yazılmazsa yurt dışındaki
       alıcı hangi saat olduğunu bilemez. */
    assert.match(posta.metin, /02:00/);
    assert.match(posta.metin, /04:00/);
    assert.match(posta.metin, /Türkiye saati/);
    assert.match(posta.html, /Türkiye saati/);
  });

  test("HTML ve düz metin AYNI SIRADA aynı içeriği taşıyor", () => {
    /* AGENTS.md: HTML'i göstermeyen kutuda yalnızca HTML göndermek boş
       mesaj demek; iki biçimin sırası da aynı olmalı. */
    for (const parca of ["ArvoLab bakımı", "Yazım asistanı kapalı olacak.", "Arvo Yazılım"]) {
      assert.ok(posta.metin.includes(parca), `düz metinde yok: ${parca}`);
      assert.ok(posta.html.includes(parca), `HTML'de yok: ${parca}`);
    }
    assert.ok(posta.metin.indexOf("Planlanan kesinti") < posta.metin.indexOf("Yazım asistanı"));
  });

  test("kullanıcı metni HTML'e kaçışsız girmiyor", () => {
    const kotu = bakimPostasi({
      baslik: '<script>alert(1)</script>',
      mesaj: "a < b & c",
      baslangic: "2026-12-02T23:00:00.000Z",
      bitis: "2026-12-03T01:00:00.000Z",
      adres: "https://x/y",
      satici: "Arvo",
    });
    assert.ok(!kotu.html.includes("<script>"), "başlık kaçışsız girdi");
    assert.ok(kotu.html.includes("&lt;script&gt;"));
    assert.ok(kotu.html.includes("a &lt; b &amp; c"));
  });
});
