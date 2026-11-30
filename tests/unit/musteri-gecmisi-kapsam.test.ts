import { test } from "node:test";
import assert from "node:assert/strict";
import { erisilebilirKayitlar } from "@/lib/musteri-gecmisi-kapsam";

const kayit = (opportunityId: string | null, canOpen: boolean, ad: string) => ({ opportunityId, canOpen, ad });

test("yalnızca erişilebilir fırsatların kayıtları kalır; başkasının teklifi/sözleşmesi düşer", () => {
  const kayitlar = [
    kayit("benim", true, "benim talebim"),
    kayit("benim", false, "benim kabul edilmiş teklifim (açılamaz durumda)"),
    kayit("baskasi", false, "başkasının sözleşmesi"),
    kayit("baskasi", false, "başkasının teklifi"),
  ];
  const sonuc = erisilebilirKayitlar(kayitlar, new Set(["benim"]));
  assert.deepEqual(sonuc.map((k) => k.ad), ["benim talebim", "benim kabul edilmiş teklifim (açılamaz durumda)"]);
});

test("fırsata bağlı olmayan kayıt yalnızca işlev 'açabilir' diyorsa kalır", () => {
  const sonuc = erisilebilirKayitlar([kayit(null, true, "bana atanmış iş"), kayit(null, false, "başkasının işi")], new Set());
  assert.deepEqual(sonuc.map((k) => k.ad), ["bana atanmış iş"]);
});

test("erişilebilir küme boşsa hiçbir fırsat kaydı gösterilmez (kapsam okunamadığında da)", () => {
  assert.equal(erisilebilirKayitlar([kayit("x", true, "a"), kayit("y", false, "b")], new Set()).length, 0);
});
