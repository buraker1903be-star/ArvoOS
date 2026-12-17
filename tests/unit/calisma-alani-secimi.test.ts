import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { ilkZiyaretCereziGerekirMi, ilkZiyaretKurumuOku, varsayilanCalismaAlani } from "@/lib/calisma-alani-secimi";

/*
  17.12.2026: ara katman ilk ziyarette çalışma alanı çerezini yazıyor, panel
  bağlamı çerez yokken aynı varsayılanı seçiyor. İkisi aynı işlevi
  kullanmazsa kullanıcı ilk sayfadan sonra başka kuruma geçmiş olur.
*/
const ak = { organization_id: "1", slug: "akademikmerkez" };
const arvo = { organization_id: "2", slug: "arvo-os" };
const baska = { organization_id: "3", slug: "baska-kurum" };

describe("varsayilanCalismaAlani", () => {
  test("akademikmerkez önce gelir, sıra fark etmez", () => {
    assert.equal(varsayilanCalismaAlani([baska, arvo, ak]), ak);
  });
  test("akademikmerkez yoksa Arvo'nun kurumu", () => {
    assert.equal(varsayilanCalismaAlani([baska, arvo]), arvo);
  });
  test("ikisi de yoksa ilk üyelik", () => {
    assert.equal(varsayilanCalismaAlani([baska, { organization_id: "4", slug: "x" }]), baska);
  });
  test("üyelik yoksa seçim yok (çerez yazılmaz, bağlam kuruluma yönlendirir)", () => {
    assert.equal(varsayilanCalismaAlani([]), undefined);
  });
});

describe("ilkZiyaretCereziGerekirMi", () => {
  const temel = { yol: "/panel/crm", oturumVar: true, cerezVar: false, yonetimHostu: false, kurumAlanAdi: false };
  test("panel yolunda, oturum var, çerez yok → yazılır", () => {
    assert.equal(ilkZiyaretCereziGerekirMi(temel), true);
    assert.equal(ilkZiyaretCereziGerekirMi({ ...temel, yol: "/panel" }), true);
  });
  test("çerez varsa yazılmaz (kullanıcının seçimi korunur)", () => {
    assert.equal(ilkZiyaretCereziGerekirMi({ ...temel, cerezVar: true }), false);
  });
  test("oturum yoksa, yönetim ya da kurum alan adında yazılmaz", () => {
    assert.equal(ilkZiyaretCereziGerekirMi({ ...temel, oturumVar: false }), false);
    assert.equal(ilkZiyaretCereziGerekirMi({ ...temel, yonetimHostu: true }), false);
    assert.equal(ilkZiyaretCereziGerekirMi({ ...temel, kurumAlanAdi: true }), false);
  });
  test("panel dışı yollar ve benzer önekler yazmaz", () => {
    assert.equal(ilkZiyaretCereziGerekirMi({ ...temel, yol: "/login" }), false);
    assert.equal(ilkZiyaretCereziGerekirMi({ ...temel, yol: "/panelx" }), false);
    assert.equal(ilkZiyaretCereziGerekirMi({ ...temel, yol: "/api/varlik" }), false);
  });
});

describe("ilkZiyaretKurumuOku", () => {
  test("varsayılan kurumun kimliğini döndürür", async () => {
    assert.equal(await ilkZiyaretKurumuOku(async () => ({ data: [baska, ak], error: null })), "1");
  });
  test("okuma hatası, boş üyelik ya da fırlatma → null (çerez yazılmaz)", async () => {
    assert.equal(await ilkZiyaretKurumuOku(async () => ({ data: null, error: { message: "x" } })), null);
    assert.equal(await ilkZiyaretKurumuOku(async () => ({ data: [], error: null })), null);
    assert.equal(await ilkZiyaretKurumuOku(async () => { throw new Error("ağ"); }), null);
  });
});
