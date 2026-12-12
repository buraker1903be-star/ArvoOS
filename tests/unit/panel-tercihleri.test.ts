import assert from "node:assert/strict";
import test from "node:test";
import { VARSAYILAN_TERCIHLER, menuSirala, menuyuDuzenle, panelAdresiMi, tercihleriCoz } from "@/lib/panel-tercihleri";
import { kayitliTemaBetigi } from "@/lib/konsol-giris/tema";

test("panelim: bozuk ya da boş kayıt varsayılana döner; tema kayıtlı değilse cihazın seçimi korunur", () => {
  assert.deepEqual(tercihleriCoz(null), VARSAYILAN_TERCIHLER);
  assert.deepEqual(tercihleriCoz({ tema: "mor", vurgu: "#ff0000", yogunluk: "dev", baslangic: "https://kotu.example", postaUyarisi: "evet" }), VARSAYILAN_TERCIHLER);
  assert.equal(tercihleriCoz({}).tema, undefined);
  assert.equal(tercihleriCoz({ tema: "dark" }).tema, "dark");
});

test("panelim: izni olmayan modül, kart ve başlangıç sayfası kayıttan düşer (tercih erişim açmaz)", () => {
  const t = tercihleriCoz(
    { menuSirasi: ["finance", "crm", "hr"], menuGizli: ["finance", "home", "settings"], anaKartlarGizli: ["teslimler", "uydurma"], baslangic: "/panel/finance/genel-bakis" },
    { uygulamalar: ["home", "crm", "hr", "settings"], baslangiclar: ["/panel", "/panel/crm"], kartlar: ["sayilar", "oncelikler", "teslimler"] },
  );
  assert.deepEqual(t.menuSirasi, ["crm", "hr"]);
  assert.deepEqual(t.menuGizli, [], "Ana ekran ve Ayarlar gizlenemez; finans izinli değil");
  assert.deepEqual(t.anaKartlarGizli, ["teslimler"]);
  assert.equal(t.baslangic, "/panel");
});

test("panelim: menü sırası — Ana ekran başta, Ayarlar sonda; sırada olmayan izinli modül varsayılan yerinde", () => {
  assert.deepEqual(menuSirala(["home", "crm", "operations", "finance", "settings"], ["finance", "settings", "crm"]), ["home", "finance", "crm", "operations", "settings"]);
  const uygulamalar = ["home", "crm", "operations", "finance", "settings"].map((key) => ({ key }));
  assert.deepEqual(menuyuDuzenle(uygulamalar, { menuSirasi: ["finance"], menuGizli: ["operations", "home"] }).map((u) => u.key), ["home", "finance", "crm", "settings"]);
});

test("panelim: başlangıç adresi yalnızca panel içi", () => {
  for (const a of ["/panel", "/panel/crm", "/panel/finance/faturalar?yon=alis"]) assert.equal(panelAdresiMi(a), true, a);
  for (const a of ["//kotu.example/panel", "https://x.tt/panel", "/panelx", "/panel/../login", "/login", " /panel"]) assert.equal(panelAdresiMi(a), false, a);
});

test("kayitliTemaBetigi: geçersiz tercih sisteme düşer, betik yalnızca bilinen değeri yazar", () => {
  assert.match(kayitliTemaBetigi("dark"), /"dark"/);
  assert.match(kayitliTemaBetigi("bozuk" as never), /"system"/);
  assert.doesNotMatch(kayitliTemaBetigi("</script>" as never), /<\/script>/);
});
