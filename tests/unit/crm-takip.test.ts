import { test } from "node:test";
import assert from "node:assert/strict";
import { bugununSonu, ertelemeAni, gunEkle, kayitAdresi, takipDurumu, takipEtiketi } from "../../lib/crm-takip";

/*
  Takip kararları Türkiye gününe göre. Sabit "şimdi": 02.12.2026 22:30
  Türkiye = 19:30 UTC. UTC'de 21:00'den sonra iki takvim ayrışıyor; bu
  yüzden bir senaryo da gece yarısından sonrasını (00:30 TR = 21:30 UTC
  önceki gün) sınıyor.
*/
const SIMDI = new Date("2026-12-02T19:30:00Z");

test("gün ekleme ay ve yıl sınırını geçiyor", () => {
  assert.equal(gunEkle("2026-12-31", 1), "2027-01-01");
  assert.equal(gunEkle("2026-11-30", 3), "2026-12-03");
});

test("erteleme bugünden sayıyor ve saati koruyor", () => {
  const eski = new Date("2026-11-28T06:00:00Z"); // 09:00 TR, dört gün önce
  assert.equal(ertelemeAni("yarin", eski, SIMDI)?.toISOString(), "2026-12-03T06:00:00.000Z");
  assert.equal(ertelemeAni("3gun", eski, SIMDI)?.toISOString(), "2026-12-05T06:00:00.000Z");
  assert.equal(ertelemeAni("hafta", eski, SIMDI)?.toISOString(), "2026-12-09T06:00:00.000Z");
  assert.equal(ertelemeAni("yanlis", eski, SIMDI), null);
});

test("gece yarısından sonra 'bugün' Türkiye günü", () => {
  const gece = new Date("2026-12-02T21:30:00Z"); // 03.12 00:30 TR
  const sabah = new Date("2026-12-03T06:00:00Z"); // 03.12 09:00 TR
  assert.equal(takipDurumu(sabah, gece), "bugun");
  assert.equal(takipEtiketi(sabah, gece), "Bugün 09:00");
  assert.equal(ertelemeAni("yarin", sabah, gece)?.toISOString(), "2026-12-04T06:00:00.000Z");
});

test("durum ve etiket", () => {
  assert.equal(takipDurumu(new Date("2026-12-02T20:00:00Z"), SIMDI), "bugun");
  assert.equal(takipDurumu(new Date("2026-12-02T10:00:00Z"), SIMDI), "gecikti");
  assert.equal(takipDurumu(new Date("2026-12-04T06:00:00Z"), SIMDI), "ileride");
  assert.equal(takipEtiketi(new Date("2026-12-02T20:00:00Z"), SIMDI), "Bugün 23:00");
  assert.equal(takipEtiketi(new Date("2026-12-02T10:00:00Z"), SIMDI), "Bugün 13:00 · gecikti");
  assert.equal(takipEtiketi(new Date("2026-11-30T06:00:00Z"), SIMDI), "2 gün gecikti");
  assert.equal(takipEtiketi(new Date("2026-12-03T06:00:00Z"), SIMDI), "Yarın 09:00");
  assert.equal(takipEtiketi(new Date("2026-12-05T06:00:00Z"), SIMDI), "5 Ara 09:00");
});

test("bugünün sonu Türkiye gece yarısı", () => {
  assert.equal(bugununSonu(SIMDI).toISOString(), "2026-12-02T21:00:00.000Z");
});

test("kayıt adresi", () => {
  assert.equal(kayitAdresi("teklif", "x"), "/panel/crm/proposals/x");
  assert.equal(kayitAdresi("sozlesme", "x"), "/panel/crm/contracts/x");
  assert.equal(kayitAdresi("talep", "x"), "/panel/crm/requests/x");
});

/* 02.12.2026: Takvim CRM navigasyonundan çıktı (takip kaydın üstünde).
   06.12.2026: Operasyon menüsü üç öğe — Takvim, Ekip Yükü, Arşiv ve Adım Şablonu çıktı
   (Arşiv İşler'deki düğmeden, şablonlar Ayarlar'dan). Ekip yükü yetkisi olan da görmüyor. */
/* 17.12.2026: Pano menüden kalktı (eski adres İşler'e yönlenir, next.config.ts). */
test("CRM bölümlerinde Takvim yok; Operasyon yalnızca Genel Bakış → İşler", async () => {
  const { crmBolumleri, operasyonBolumleri } = await import("../../app/panel/os/os-bolumler");
  assert.ok(!crmBolumleri().some((b) => b.key === "takvim" || b.href.includes("takvim")));
  assert.deepEqual(operasyonBolumleri().map((b) => b.label), ["Genel Bakış", "İşler"]);
  const { uygulamaBolumleri } = await import("../../app/panel/os/os-bolumler");
  assert.deepEqual(uygulamaBolumleri("operations", { modules: [], yetkiler: new Set(["operations.ekip.gor", "operations.sablon.yonet"]) }).map((b) => b.href), ["/panel/operations", "/panel/operations/isler"]);
});

/* 02.12.2026: Ctrl+K sayfaları bölümlerden besleniyor; CRM takvimi orada da yok, operasyonun takvimi var. */
test("Ctrl+K'da CRM Takvim yok", async () => {
  const { osSayfalari, osUygulamalari } = await import("../../app/panel/os/os-apps");
  const apps = osUygulamalari({ modules: [{ code: "crm", name: "CRM" }, { code: "operations", name: "Operasyon" }], role: "admin" });
  const sayfalar = osSayfalari(apps);
  assert.ok(!sayfalar.some((s) => s.href.startsWith("/panel/crm/takvim")));
  assert.ok(!sayfalar.some((s) => s.uygulama === "crm" && /takvim/i.test(s.label)));
  assert.ok(sayfalar.some((s) => s.href === "/panel/crm/genel-bakis"));
  for (const eski of ["/panel/operations/takvim", "/panel/operations/ekip", "/panel/operations/arsiv", "/panel/operations/sablon"]) {
    assert.ok(!sayfalar.some((s) => s.href.startsWith(eski)), eski);
  }
});

test("Genel Bakış takip süzgeci: tanınmayan değer Tümü", async () => {
  const { takipSuzgeci, takipTarihSaati } = await import("../../lib/crm-takip");
  assert.equal(takipSuzgeci("geciken"), "geciken");
  assert.equal(takipSuzgeci("bugun"), "bugun");
  assert.equal(takipSuzgeci("x"), "tumu");
  assert.equal(takipSuzgeci(undefined), "tumu");
  // Mutlak zaman Türkiye saatiyle: 02.12 21:30 UTC = 03.12 00:30 TR
  assert.equal(takipTarihSaati(new Date("2026-12-02T21:30:00Z")), "3 Ara 00:30");
  assert.equal(takipTarihSaati(new Date("2027-01-20T07:00:00Z")), "20 Oca 10:00");
});

test("hafta sonu: pazar gecesi Türkiye saatiyle", async () => {
  const { haftaninSonu } = await import("../../lib/crm-takip");
  // 03.12.2026 perşembe 10:00 TR → pazartesi 07.12 00:00 TR = 06.12 21:00 UTC
  assert.equal(haftaninSonu(new Date("2026-12-03T07:00:00Z")).toISOString(), "2026-12-06T21:00:00.000Z");
  // pazar 06.12 23:30 TR → yine aynı sınır (bugünün sonu)
  assert.equal(haftaninSonu(new Date("2026-12-06T20:30:00Z")).toISOString(), "2026-12-06T21:00:00.000Z");
  // pazartesi 07.12 00:30 TR (UTC'de hâlâ pazar) → bir sonraki pazartesi
  assert.equal(haftaninSonu(new Date("2026-12-06T21:30:00Z")).toISOString(), "2026-12-13T21:00:00.000Z");
});
