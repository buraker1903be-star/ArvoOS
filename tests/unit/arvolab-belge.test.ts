import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { alintiSorunu, belgeDuzMetni, belgeyiCoz } from "@/lib/arvolab-belge";

const BELGE = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Yöntem" }] },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Örneklem " },
        { type: "text", text: "büyük", marks: [{ type: "bold" }] },
        { type: "text", text: "lüğü 120 kişidir." },
        { type: "hardBreak" },
        { type: "text", text: "<script>alert(1)</script>" },
      ],
    },
    { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Madde" }] }] }] },
  ],
};

describe("ArvoLab ara sürüm belgesi", () => {
  test("düz metin ArvoLab'ın kuralıyla aynı: metin düğümleri bitişik, bloklardan sonra boşluk", () => {
    // tests/db (ArvoLab) aynı belge biçimiyle "büyüklüğü" alıntısını kabul ediyor.
    assert.equal(belgeDuzMetni(BELGE), "Yöntem Örneklem büyüklüğü 120 kişidir. <script>alert(1)</script> Madde    ");
  });

  test("çözülen ağaç metni METİN olarak taşır, bağlantı ya da HTML üretmez", () => {
    const bloklar = belgeyiCoz(BELGE);
    assert.deepEqual(bloklar.map((b) => b.tur), ["baslik", "paragraf", "liste"]);
    assert.equal(bloklar[0].seviye, 2);
    assert.deepEqual(bloklar[1].cocuklar[1], { metin: "büyük", kalin: true });
    assert.deepEqual(bloklar[1].cocuklar[3], { kesme: true });
    assert.deepEqual(bloklar[1].cocuklar[4], { metin: "<script>alert(1)</script>" });
  });

  test("bozuk girdi boş ağaç verir, fırlatmaz", () => {
    for (const x of [null, "metin", 5, [], { type: "doc", content: "x" }]) assert.deepEqual(belgeyiCoz(x), []);
  });

  test("alıntı: düğüm ve paragraf sınırını aşan seçim geçer, uydurma ve aşırı uzun seçim geçmez", () => {
    assert.equal(alintiSorunu(BELGE, "büyüklüğü 120\n\nkişidir."), null);
    assert.equal(alintiSorunu(BELGE, "yöntem\nörneklem"), null);
    assert.match(alintiSorunu(BELGE, "uydurma cümle") ?? "", /bulunamadı/);
    assert.match(alintiSorunu(BELGE, "   ") ?? "", /seçin/);
    assert.match(alintiSorunu(BELGE, "a".repeat(501)) ?? "", /500/);
  });
});
