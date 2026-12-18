import { test } from "node:test";
import assert from "node:assert/strict";
import { gonderimSonucu } from "../../app/panel/messages/messages-shared";

// Kurum içi mesaj gönderiminin sonucu (13.12.2026): tekrar deneme tek mesaj üretir.

test("hata yoksa gönderildi", () => {
  assert.deepEqual(gonderimSonucu(null), { durum: "gonderildi" });
});

test("aynı kimlikle ikinci ekleme (23505) zaten gönderilmiş sayılır", () => {
  assert.deepEqual(gonderimSonucu({ code: "23505", message: "duplicate key value violates unique constraint" }), { durum: "gonderildi" });
});

test("ağ hatası Türkçe açıklanır ve eki sildirmez", () => {
  const s = gonderimSonucu({ code: "", message: "TypeError: Failed to fetch" });
  assert.equal(s.durum, "basarisiz");
  assert.ok(s.durum === "basarisiz" && s.agHatasi && s.mesaj.startsWith("Bağlantı kurulamadı"));
  const w = gonderimSonucu({ message: "Load failed" });
  assert.ok(w.durum === "basarisiz" && w.agHatasi);
});

test("sunucunun reddi (RLS) başarısızdır, ek temizlenebilir", () => {
  const s = gonderimSonucu({ code: "42501", message: "new row violates row-level security policy" });
  assert.ok(s.durum === "basarisiz" && !s.agHatasi && s.mesaj.includes("row-level security"));
});
