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

/*
  Kural findCustomerHistory'nin İÇİNDE (30.11.2026): dört yüzey (form
  uyarısı, talep detayındaki diğer kayıtlar, müşteri sayfası, otomatik
  not) aynı işlevi çağırıyor. Önce yalnızca uyarı bir seçenekle
  sınırlanmıştı ve öteki üçü kısıtlı satışçıya başkasının kayıtlarını
  gösteriyordu.
*/
test("kapsam findCustomerHistory'nin içinde; dört yüzey de o işlevi çağırıyor", async () => {
  const { readFileSync } = await import("node:fs");
  const kaynak = readFileSync("app/panel/crm/customer-history-query.ts", "utf8");
  const govde = kaynak.slice(kaynak.indexOf("export async function findCustomerHistory"), kaynak.indexOf("export async function loadCustomerHistoryByKey"));
  // 02.12.2026: kapsam yetenekten bağımsız, HER ZAMAN (yetenek rlsBagli; yeteneği olan kısıtlı kullanıcı da yalnızca kendi kayıtlarını görür).
  assert.doesNotMatch(govde, /context\.izin\("crm\.musteri\.sorgula"\)/);
  assert.doesNotMatch(govde, /summarize\(outcome\.items/);
  assert.match(govde, /erisilebilirKayitlar\(outcome\.items, kapsam\)/);
  assert.doesNotMatch(govde, /erisilebilir\?: boolean/, "kapsam yeniden isteğe bağlı bir seçeneğe dönmüş");
  const cagiranlar = [
    "app/panel/crm/customer-history-actions.ts",
    "app/panel/crm/requests/[id]/page.tsx",
    "app/panel/musteri/musteri-detayi.tsx",
  ];
  for (const dosya of cagiranlar) assert.match(readFileSync(dosya, "utf8"), /findCustomerHistory\(context,/, dosya);
  const not = kaynak.slice(kaynak.indexOf("export async function noteReturningCustomer"));
  assert.match(not, /await findCustomerHistory\(context,/, "otomatik not");
});
