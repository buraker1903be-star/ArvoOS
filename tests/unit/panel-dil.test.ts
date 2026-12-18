import assert from "node:assert/strict";
import test from "node:test";
import { ETIKETLER_EN, etiket, uygulamalariCevir } from "@/lib/panel-dil";
import { osUygulamalari } from "@/app/panel/os/os-apps";
import { AYAR_BOLUMLERI } from "@/lib/ayarlar-gezinme";
import { TUM_YETKILER } from "@/lib/yetkiler";

/*
  Panel dili (17.12.2026): menü adları veri olarak geliyor ve İngilizceleri
  Türkçe adı anahtar alan bir eşlemede. Bu test, menülerde görünebilecek
  her adın eşlemede olduğunu sabitliyor: yeni bir modül ya da ayar başlığı
  eklenip eşlemeye yazılmazsa İngilizce panelde Türkçe kalırdı.
*/
const butunModuller = ["crm", "operations", "finance", "accounts", "hr", "documents", "analitik", "reporting", "proposals", "posta", "whatsapp"]
  .map((code) => ({ code, name: code }));

test("panel dili: menüdeki her uygulama ve bölüm adının İngilizcesi var", () => {
  const liste = osUygulamalari({
    modules: butunModuller, role: "owner",
    posta: { okunmamis: 0 }, mesajlar: { okunmamis: 0 }, docentlik: true,
    erisim: { yetkiler: new Set(TUM_YETKILER.map((y) => y.key)), isPlatformOwner: false },
  });
  const eksik = liste.flatMap((u) => [u.label, ...(u.kisaEtiket ? [u.kisaEtiket] : []), ...(u.bolumler ?? []).map((b) => b.label)])
    .filter((ad) => !(ad in ETIKETLER_EN));
  assert.deepEqual([...new Set(eksik)], []);
});

test("panel dili: her Ayarlar başlığı ve alt bölümü eşlemede", () => {
  const eksik = AYAR_BOLUMLERI.flatMap((b) => [b.label, b.aciklama, ...b.alt.map((a) => a.label)]).filter((ad) => !(ad in ETIKETLER_EN));
  assert.deepEqual(eksik, []);
});

test("panel dili: Türkçede ad aynen, İngilizcede eşlemeden; erişim alanlarına dokunulmaz", () => {
  assert.equal(etiket("tr", "Ayarlar"), "Ayarlar");
  assert.equal(etiket("en", "Ayarlar"), "Settings");
  assert.equal(etiket("en", "Bilinmeyen ad"), "Bilinmeyen ad");
  const [u] = uygulamalariCevir("en", [{ key: "finance", label: "Finans", href: "/panel/finance", bolumler: [{ key: "x", label: "Giderler", href: "/panel/finance/giderler" }] }]);
  assert.equal(u.label, "Finance");
  assert.equal(u.href, "/panel/finance");
  assert.equal(u.bolumler?.[0].label, "Expenses");
});
