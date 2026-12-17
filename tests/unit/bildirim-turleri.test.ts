import assert from "node:assert/strict";
import test from "node:test";
import { BILDIRIM_TURLERI, EKIP_MESAJI_KATEGORISI, kapaliKategoriler, kapaliTurler } from "@/lib/bildirim-turleri";
import { bilinenKategoriler } from "@/app/panel/notifications/filters";

test("bildirim türleri: Diğer ve Posta seçilemez, ekip mesajları seçilebilir", () => {
  const anahtarlar = BILDIRIM_TURLERI.map((t) => t.key);
  assert.ok(!anahtarlar.includes("diger"));
  assert.ok(!anahtarlar.includes("posta"));
  assert.ok(anahtarlar.includes("mesajlar"));
  for (const t of BILDIRIM_TURLERI) assert.ok(t.ad.tr && t.ad.en, t.key);
});

test("bildirim türleri: kapalı tür kategorilerine açılır ve geri çözülür", () => {
  const k = kapaliKategoriler(["yorumlar", "mesajlar", "bilinmeyen"]);
  assert.deepEqual(k, ["ekip_mesaji", "internal_comment"]);
  assert.deepEqual(kapaliTurler(k).sort(), ["mesajlar", "yorumlar"]);
  assert.deepEqual(kapaliTurler(null), []);
  // Her kategori (ekip mesajı dışında) bildirim sayfasının bildiği bir kategori: liste tek kaynaktan.
  for (const t of BILDIRIM_TURLERI) for (const c of t.kategoriler) assert.ok(c === EKIP_MESAJI_KATEGORISI || bilinenKategoriler.includes(c), c);
});
