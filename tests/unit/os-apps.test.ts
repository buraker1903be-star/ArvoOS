import assert from "node:assert/strict";
import test from "node:test";
import { aramaAnahtari, basHarfler, canliTablolar, etkinUygulama, mobilAltCubuk, osSayfalari, osUygulamalari } from "@/app/panel/os/os-apps";

/*
  Şirket işletim sistemi kabuğu: dock ve Ctrl+K aynı uygulama listesini
  kullanır. Liste eski kenar menüsünün yetki kuralından sapmamalı: kurumun
  açık modülleri, rolün gizlenen grupları; owner hiçbir zaman kısıtlanmaz.
*/

const modules = [
  { code: "crm", name: "CRM" },
  { code: "proposals", name: "Teklifler" },
  { code: "operations", name: "Operasyon" },
  { code: "finance", name: "Finans" },
  { code: "accounts", name: "Cariler" },
  { code: "hr", name: "İK" },
];

test("kurumun açık modülleri sırayla uygulama olur; ana ekran başta, ayarlar sonda", () => {
  const keys = osUygulamalari({ modules, role: "admin" }).map((u) => u.key);
  // WhatsApp yalnızca başlatıcıda (CRM açıksa), ayarlardan önce.
  /* Arşiv (documents) CRM açıkken de görünür: sayfası "documents ya da crm" ile açılıyor (17.12.2026). */
  assert.deepEqual(keys, ["home", "crm", "operations", "finance", "hr", "documents", "whatsapp", "settings"]);
});

test("rol için gizlenen modül dock'ta görünmez; owner hiç kısıtlanmaz", () => {
  const gizli = new Set(["finance"]);
  assert.ok(!osUygulamalari({ modules, role: "member", hiddenModuleKeys: gizli }).some((u) => u.key === "finance"));
  assert.ok(osUygulamalari({ modules, role: "owner", hiddenModuleKeys: gizli }).some((u) => u.key === "finance"));
});

test("açık olmayan modülün uygulaması yok", () => {
  const keys = osUygulamalari({ modules: [{ code: "crm", name: "CRM" }], role: "admin" }).map((u) => u.key);
  assert.deepEqual(keys, ["home", "crm", "documents", "whatsapp", "settings"]);
  assert.deepEqual(osUygulamalari({ modules: [{ code: "operations", name: "Operasyon" }], role: "admin" }).map((u) => u.key), ["home", "operations", "settings"],
    "CRM ve Belgeler yoksa Arşiv de yok");
});

test("Arşiv: menü sayfanın kapısıyla aynı; ilk erişilebilir alt sayfayı açar, eski adresler Arşiv'de", () => {
  const arsiv = osUygulamalari({ modules: [{ code: "crm", name: "CRM" }], role: "admin" }).find((u) => u.key === "documents");
  assert.equal(arsiv?.label, "Arşiv");
  assert.equal(arsiv?.href, "/panel/arsiv/teklifler");
  assert.deepEqual(arsiv?.bolumler?.map((b) => [b.label, b.href]), [["Teklifler", "/panel/arsiv/teklifler"], ["Sözleşmeler", "/panel/arsiv/sozlesmeler"]]);
  const apps = osUygulamalari({ modules: [{ code: "documents", name: "Belgeler" }], role: "admin" });
  assert.equal(etkinUygulama(apps, "/panel/arsiv/sozlesmeler/abc/preview")?.key, "documents");
  // Rolün "Arşiv" modül yetkisi kapalıysa menüde yok (sayfa: arsiv/layout.tsx assertModuleAccess).
  assert.ok(!osUygulamalari({ modules: [{ code: "crm", name: "CRM" }], role: "member", hiddenModuleKeys: ["documents"] }).some((u) => u.key === "documents"));
});

test("posta ve mesajlar yalnızca verildiğinde, rozetiyle", () => {
  const apps = osUygulamalari({ modules, role: "admin", posta: { okunmamis: 3 }, mesajlar: { okunmamis: 0 } });
  assert.equal(apps.find((u) => u.key === "posta")?.rozet, 3);
  assert.equal(apps.find((u) => u.key === "messages")?.rozet, 0);
  assert.ok(!osUygulamalari({ modules, role: "admin" }).some((u) => u.key === "posta"));
});

test("açık sayfanın uygulaması: alt sayfalar ve grup modülleri dahil, benzer önek hariç", () => {
  const apps = osUygulamalari({ modules, role: "admin" });
  assert.equal(etkinUygulama(apps, "/panel")?.key, "home");
  assert.equal(etkinUygulama(apps, "/panel/crm/proposals/abc")?.key, "crm");
  assert.equal(etkinUygulama(apps, "/panel/proposals")?.key, "crm");
  assert.equal(etkinUygulama(apps, "/panel/accounts/12")?.key, "finance");
  assert.equal(etkinUygulama(apps, "/panel/settings")?.key, "settings");
  assert.equal(etkinUygulama(apps, "/panel/crmx"), null);
});

test("Ctrl+K sayfaları yalnızca açık uygulamalardan", () => {
  const apps = osUygulamalari({ modules: [{ code: "crm", name: "CRM" }], role: "admin" });
  const sayfalar = osSayfalari(apps);
  assert.ok(sayfalar.some((s) => s.label === "Teklifler"));
  assert.ok(!sayfalar.some((s) => s.uygulama === "finance"));
  // Kılavuz modülden bağımsız: herkes Ctrl+K'dan bulabilmeli.
  assert.ok(sayfalar.some((s) => s.href === "/panel/kilavuz"));
});

test("baş harfler Türkçe büyük harfle", () => {
  assert.equal(basHarfler("burak erdoğan"), "BE");
  assert.equal(basHarfler("ilknur"), "İ");
  /* Ayıraç baş harf değil: personel kaydı olmayan kurucunun adı role
     düşüyor ("Kurucu / Owner") ve avatarda "K/" yazıyordu (30.11.2026). */
  assert.equal(basHarfler("Kurucu / Owner"), "KO");
  assert.equal(basHarfler("/ -"), "?");
  assert.equal(basHarfler("  "), "?");
});

test("arama Türkçe harf ve aksan duyarsız", () => {
  assert.equal(aramaAnahtari("İnsan Kaynakları"), "insan kaynaklari");
  assert.ok(aramaAnahtari("Sözleşmeler").includes(aramaAnahtari("sozles")));
  assert.ok(aramaAnahtari("Işler").includes("isler"));
});

test("anlık tazeleme yalnızca liste ve özet ekranlarında", () => {
  assert.ok(canliTablolar("/panel").includes("crm_opportunities"));
  assert.ok(canliTablolar("/panel/crm/").includes("crm_opportunities"));
  assert.deepEqual(canliTablolar("/panel/operations/isler"), ["operation_workflows"]);
  // Detay/form ve sürükle-bırak ekranları kıpırdamaz
  assert.deepEqual(canliTablolar("/panel/crm/requests/abc"), []);
  assert.deepEqual(canliTablolar("/panel/operations/pano"), []);
  assert.deepEqual(canliTablolar("/panel/settings"), []);
});

test("WhatsApp yalnızca başlatıcıda: CRM açıksa uygulama, dock'ta değil, Ctrl+K'da var", () => {
  const apps = osUygulamalari({ modules, role: "admin" });
  const wa = apps.find((u) => u.key === "whatsapp");
  assert.ok(wa);
  assert.equal(wa.href, "/panel/crm/whatsapp");
  assert.equal(wa.yalnizBaslatici, true);
  // Eskiden CRM'in ikinci dock'unda bir bölümdü
  assert.ok(!apps.find((u) => u.key === "crm")?.bolumler?.some((b) => b.key === "whatsapp"));
  assert.ok(osSayfalari(apps).some((s) => s.href === "/panel/crm/whatsapp"));
  // WhatsApp sayfasında etkin uygulama WhatsApp (en uzun yol)
  assert.equal(etkinUygulama(apps, "/panel/crm/whatsapp")?.key, "whatsapp");
  // CRM kapalıysa yok
  assert.ok(!osUygulamalari({ modules: [{ code: "operations", name: "Operasyon" }], role: "admin" }).some((u) => u.key === "whatsapp"));
});

/* Sol menü ve mobil alt çubuk (10.11.2026): ikisi de AYNI süzülmüş listeyi dağıtır. */
test("mobil alt çubuk: ana ekran + öncelik sırasıyla en fazla üç uygulama; kalanı Daha fazla'da", () => {
  const liste = osUygulamalari({ modules, role: "admin", posta: { okunmamis: 2 } });
  const { birincil, digerleri } = mobilAltCubuk(liste);
  assert.deepEqual(birincil.map((u) => u.key), ["home", "crm", "operations", "finance"]);
  /* Ayarlar 13.12.2026'dan beri yalnızca profil menüsünde: "Daha fazla" penceresinde de yok, listede (Ctrl+K, üst konum) var. */
  assert.deepEqual(digerleri.map((u) => u.key), ["hr", "documents", "whatsapp", "posta"]);
  assert.ok(liste.find((u) => u.key === "settings")?.profilMenusunde);
  assert.equal(birincil.length + digerleri.length, liste.length - 1, "Ayarlar dışında hiçbir uygulama kaybolmuyor");
});

test("mobil alt çubuk modül sırasına değil önceliğe bakar; yalnızca başlatıcıdakiler öne çıkmaz", () => {
  const ters = [{ code: "hr", name: "İK" }, { code: "finance", name: "Finans" }, { code: "operations", name: "Operasyon" }];
  const { birincil } = mobilAltCubuk(osUygulamalari({ modules: ters, role: "admin" }));
  assert.deepEqual(birincil.map((u) => u.key), ["home", "operations", "finance", "hr"]);
});

test("rolün göremediği modül ne dock'ta ne Uygulamalar panelinde (masaüstü ve telefon aynı yapı)", () => {
  const liste = osUygulamalari({ modules, role: "member" });
  const { birincil, digerleri } = mobilAltCubuk(liste);
  // Dock: birincil; Uygulamalar paneli: hepsi. İkisi de yalnızca süzülmüş listeden.
  // Ayarlar yalnızca profil menüsünde (13.12.2026); öteki her şey dock ya da panelde.
  assert.deepEqual([...birincil, ...digerleri].map((u) => u.key).sort(), liste.filter((u) => !u.profilMenusunde).map((u) => u.key).sort());
  assert.ok(birincil.length <= 4, "en fazla dört ana giriş");
});

test("Doçentlik hesaplayıcısı yalnızca başlatıcıda ve Ctrl+K'da; ana navigasyona girmez, CRM kapalıysa yok", () => {
  const acik = osUygulamalari({ modules, role: "member", docentlik: true });
  const d = acik.find((u) => u.key === "docentlik");
  assert.equal(d?.href, "/panel/docentlik");
  assert.equal(d?.yalnizBaslatici, true, "sol menü, dock ve alt çubuk yalnizBaslatici'yı göstermez");
  assert.ok(osSayfalari(acik).some((s) => s.href === "/panel/docentlik"));
  assert.ok(!mobilAltCubuk(acik).birincil.some((u) => u.key === "docentlik"));
  assert.ok(!osUygulamalari({ modules, role: "member" }).some((u) => u.key === "docentlik"));
  assert.ok(!osUygulamalari({ modules: modules.filter((m) => !["crm", "proposals"].includes(m.code)), role: "member", docentlik: true }).some((u) => u.key === "docentlik"));
});

/*
  Analitik menüde yetenekle (17.12.2026): sayfa kapısı analitik.gor ya da
  analitik.yonet istiyor; eskiden menü yalnızca modüle ve role bakıyor,
  yeteneği olmayan satış personeli Analitik'i görüp "erişim yok"a düşüyordu.
  Kurulum sekmesi 17.12.2026'da Ayarlar → Analitik Kurulumu'na taşındı:
  yonet yetkilisinin menüsünde de artık yok.
*/
test("Analitik uygulaması yalnızca analitik.gor/yonet yeteneğiyle; menüde Kurulum yok", () => {
  const am = [...modules, { code: "analitik", name: "Analitik" }];
  const uyg = (yetkiler: string[]) => osUygulamalari({ modules: am, role: "member", erisim: { yetkiler: new Set(yetkiler) } }).find((u) => u.key === "analitik");
  assert.equal(uyg([]), undefined);
  assert.deepEqual(uyg(["analitik.gor"])?.bolumler?.map((b) => b.key), ["genel-bakis", "canli"]);
  assert.deepEqual(uyg(["analitik.yonet"])?.bolumler?.map((b) => b.key), ["genel-bakis", "canli"]);
});
