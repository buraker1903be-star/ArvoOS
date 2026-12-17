import assert from "node:assert/strict";
import test from "node:test";
import { osSayfalari, osUygulamalari } from "@/app/panel/os/os-apps";
import { ABONELIK_ADRESI, arvoUrunleri, modulSayfalari, pencereAra, pencereModulleri, yoldanSayfa } from "@/app/panel/os/uygulama-penceresi";

/*
  Uygulamalar penceresi (13.12.2026): modüller, sayfalar ve arama Ctrl+K ile
  aynı kaynaktan; erişilemeyen modül ve sayfa aramaya da girmez.
*/

const modules = [
  { code: "crm", name: "CRM" },
  { code: "operations", name: "Operasyon" },
  { code: "finance", name: "Finans" },
  { code: "hr", name: "İK" },
];
const apps = osUygulamalari({ modules, role: "admin" });

test("pencerede Ayarlar yok (profil menüsünde); WhatsApp CRM'e bağlı", () => {
  const keys = pencereModulleri(apps).map((u) => u.key);
  assert.deepEqual(keys, ["home", "crm", "operations", "finance", "hr", "documents", "whatsapp"]);
  const crmsiz = osUygulamalari({ modules: [{ code: "finance", name: "Finans" }], role: "admin" });
  assert.ok(!pencereModulleri(crmsiz).some((u) => u.key === "whatsapp"));
});

test("modül sayfaları Ctrl+K'nın sayfa listesinden; bölümün kendi adıyla", () => {
  const crm = modulSayfalari(apps, "crm");
  const ctrlK = osSayfalari(apps).filter((s) => s.uygulama === "crm").map((s) => s.href);
  assert.deepEqual(crm.map((s) => s.href), ctrlK);
  assert.ok(crm.some((s) => s.label === "Teklifler"));
  // Ctrl+K "CRM genel bakış" der; pencere sayfayı modülün altında gösterdiği için kısa ad.
  assert.ok(crm.some((s) => s.label === "Genel Bakış"));
  // Ana ekran kendisiyle başlar, Bildirimler ve kılavuz altında.
  assert.deepEqual(modulSayfalari(apps, "home").map((s) => s.href), ["/panel", "/panel/notifications", "/panel/kilavuz"]);
  // Tek sayfalı modül kendi adresini gösterir.
  assert.deepEqual(modulSayfalari(apps, "whatsapp"), [{ label: "WhatsApp", href: "/panel/crm/whatsapp" }]);
  // Profil menüsündeki ve olmayan modülün sayfası yok.
  assert.deepEqual(modulSayfalari(apps, "settings"), []);
  assert.deepEqual(modulSayfalari(apps, "yok"), []);
});

test("arama modül ve sayfa adını birlikte arar, üst modülü yazar", () => {
  const teklif = pencereAra(apps, "Teklifler");
  assert.ok(teklif.some((r) => r.tur === "sayfa" && r.label === "Teklifler" && r.ust === "CRM"));
  // İki kelime: sayfa adı + modül adı.
  assert.ok(pencereAra(apps, "crm teklif").every((r) => r.ust === "CRM" || r.label === "CRM"));
  // Modül adı tek başına modülü ve sayfalarını bulur; modül önce.
  const crm = pencereAra(apps, "crm");
  assert.equal(crm[0]?.tur, "modul");
  assert.equal(crm[0]?.label, "CRM");
});

test("arama Türkçe harf ve aksan duyarsız", () => {
  const ik = pencereAra(apps, "insan kaynaklari");
  assert.ok(ik.some((r) => r.tur === "modul" && r.uygulama === "hr"), JSON.stringify(ik));
  assert.ok(pencereAra(apps, "İNSAN").some((r) => r.uygulama === "hr"));
  assert.ok(pencereAra(apps, "bildirim").some((r) => r.href === "/panel/notifications" && r.ust === "Ana ekran"));
});

test("erişilemeyen modül ve sayfa aramada çıkmaz; Ayarlar pencere aramasında yok", () => {
  const yalnizFinans = osUygulamalari({ modules: [{ code: "finance", name: "Finans" }], role: "admin" });
  assert.deepEqual(pencereAra(yalnizFinans, "teklif"), []);
  assert.ok(!pencereAra(apps, "ayarlar").some((r) => r.uygulama === "settings"));
  // Rolün gizlediği modül de çıkmaz.
  const gizli = osUygulamalari({ modules, role: "member", hiddenModuleKeys: new Set(["crm"]) });
  assert.ok(!pencereAra(gizli, "teklif").some((r) => r.ust === "CRM"));
});

test("tek sayfalı modül aramada bir kez çıkar; boş arama sonuç vermez", () => {
  const wa = pencereAra(apps, "whatsapp");
  assert.equal(wa.length, 1);
  assert.equal(wa[0]?.tur, "modul");
  assert.deepEqual(pencereAra(apps, "   "), []);
});

test("açık sayfa yoldan; sorgu değişkeni ve sondaki eğik çizgi yok sayılır", () => {
  const ana = modulSayfalari(apps, "home");
  assert.equal(yoldanSayfa(ana, "/panel/")?.label, "Ana ekran");
  assert.equal(yoldanSayfa(ana, "/panel/notifications")?.href, "/panel/notifications");
  assert.equal(yoldanSayfa(ana, "/panel/crm"), null);
});

test("Arvo ürünleri: ArvoOS burada, lisanslı ürün açılır, lisanssız ürün yetkiliye abonelik", () => {
  const urunler = arvoUrunleri({ acikUrunler: new Set(["arvolab"]), abonelikYetkisi: true });
  assert.deepEqual(urunler.map((u) => [u.kod, u.durum]), [["arvoos", "burada"], ["arvolab", "ac"], ["randevu", "abonelik"]]);
  assert.equal(urunler[1]?.href, "/panel/uygulama/arvolab");
  assert.equal(urunler[1]?.yeniSekme, true);
  assert.equal(urunler[2]?.href, ABONELIK_ADRESI);
  assert.equal(urunler[0]?.href, undefined);
});

test("Arvo ürünleri: abonelik yetkisi olmayana ödeme sayfası gösterilmez", () => {
  const urunler = arvoUrunleri({ acikUrunler: new Set(), abonelikYetkisi: false });
  assert.deepEqual(urunler.map((u) => u.durum), ["burada", "erisim-yok", "erisim-yok"]);
  assert.ok(urunler.slice(1).every((u) => u.href === undefined));
});

test("Arvo ürünleri: adresler ürün yapılandırmasından; ArvoARC yalnızca lisanslıya, konsol yalnızca platform sahibine", () => {
  const urunler = arvoUrunleri({ acikUrunler: new Set(["randevu", "arc"]), abonelikYetkisi: true, konsolAdresi: "https://yonetim.arvo-os.com/panel" });
  assert.equal(urunler.find((u) => u.kod === "randevu")?.href, "https://cal.arvo-os.com");
  assert.equal(urunler.find((u) => u.kod === "arc")?.href, "https://arc.arvo-os.com");
  assert.equal(urunler.at(-1)?.kod, "yonetim");
  const arcsiz = arvoUrunleri({ acikUrunler: new Set(), abonelikYetkisi: true });
  assert.ok(!arcsiz.some((u) => u.kod === "arc" || u.kod === "yonetim"));
});
