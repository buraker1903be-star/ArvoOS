/*
  GERİ DÖNEN MÜŞTERİ NOTU: YALNIZCA SABİT METİN (30.11.2026, #349).

  Tarihçe — notun metni üç kez değişti:
   1. İlk biçim tutar da yazıyordu: canlıda "geçmişte 1 teklif (toplam
      ₺60.000,00), 1 sözleşme (toplam ₺60.000,00)" yazan notlar vardı.
      Kurum içi yorumlar operasyon ekibine de açık, tutar ise operasyon
      personelinden veritabanında kapatılmıştı (20261001143617); metinden
      sızması o korumayı anlamsız kılıyordu. Tutar çıkarıldı.
   2. İkinci biçim sayıları, son beş kaydın başlığını, durumunu, tarihini
      ve temsilci adını yazıyordu. Not talebe ERİŞEBİLEN herkese okunuyor
      (private.arvo_yorum_erisimi): yöneticinin yazdığı tam özet, talebe
      atanan ya da sonradan devralan kısıtlı satışçıya açılıyordu.
   3. Şimdi yalnızca "Geri dönen müşteri". Ayrıntı, okuyanın yetkisiyle
      her açılışta hesaplanan geçmiş kartında.

  Tarihsel notların (1 ve 2) ayıklanması ve düzeltilmesi ayrı bir iş
  (#349'un tarihsel notlar taslağı).
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { GERI_DONEN_MUSTERI_NOTU } from "@/lib/geri-donen-musteri-notu";

test("not metni sabit ve hiçbir ayrıntı taşımıyor", () => {
  assert.equal(GERI_DONEN_MUSTERI_NOTU, "Geri dönen müşteri");
  assert.doesNotMatch(GERI_DONEN_MUSTERI_NOTU, /\d|₺|•|teklif|sözleşme|talep|·/i);
});

test("otomatik not yalnızca sabit metni yazıyor; özet işlevi geri gelmedi", () => {
  const kaynak = readFileSync("app/panel/crm/customer-history-query.ts", "utf8");
  const not = kaynak.slice(kaynak.indexOf("export async function noteReturningCustomer"));
  const ekleme = not.slice(not.indexOf(".insert({"), not.indexOf("});", not.indexOf(".insert({")));
  assert.match(ekleme, /body: GERI_DONEN_MUSTERI_NOTU,/);
  assert.doesNotMatch(kaynak, /describeReturningCustomer/);
});
