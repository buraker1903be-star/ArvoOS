import assert from "node:assert/strict";
import test from "node:test";
import { AYAR_BOLUMLERI, ayarAra, ayarAramaGirdileri, etkinAyarBolumu, gorunenAyarBolumleri } from "@/lib/ayarlar-gezinme";

const yonetici = { yetkiler: new Set(["settings.kurum.yonet", "settings.yetki.yonet", "settings.denetim.gor"]), moduller: new Set(["crm", "operations"]) };
const satisci = { yetkiler: new Set<string>(), moduller: new Set(["crm"]) };

test("ayarlar: başlıklar onaylı sırayla (Analitik Kurulumu sonda, yalnızca yetkiliye)", () => {
  assert.deepEqual(AYAR_BOLUMLERI.map((b) => b.label), ["Genel Bakış", "Panelim", "Kurum ve Marka", "Hizmet Kataloğu", "İş Akışları", "Belge Şablonları", "Erişim ve Yetkiler", "Entegrasyonlar", "Denetim", "Analitik Kurulumu"]);
  // Analitik modülü kapalı → kurulum başlığı yok.
  assert.equal(gorunenAyarBolumleri(yonetici).length, 9);
});

test("ayarlar: Analitik Kurulumu yalnızca modül açık + analitik.yonet", () => {
  const anahtar = (e: { yetkiler: Set<string>; moduller: Set<string> }) => gorunenAyarBolumleri(e).some((b) => b.key === "analitik-kurulumu");
  const sahip = { yetkiler: new Set(["analitik.gor", "analitik.yonet"]), moduller: new Set(["analitik"]) };
  assert.equal(anahtar(sahip), true);
  // Yönetici rolü (analitik.gor, yonet yok): Genel Bakış/Canlı'yı görür, kurulumu görmez.
  assert.equal(anahtar({ yetkiler: new Set(["analitik.gor"]), moduller: new Set(["analitik"]) }), false);
  // Yetki var, modül kapalı → görünmez.
  assert.equal(anahtar({ yetkiler: new Set(["analitik.yonet"]), moduller: new Set<string>() }), false);
  assert.ok(ayarAra(ayarAramaGirdileri(sahip), "takip kodu").some((g) => g.href === "/panel/settings/analitik-kurulumu"));
  assert.equal(ayarAra(ayarAramaGirdileri({ yetkiler: new Set(["analitik.gor"]), moduller: new Set(["analitik"]) }), "takip kodu").length, 0);
  const b = gorunenAyarBolumleri(sahip);
  assert.equal(etkinAyarBolumu(b, "/panel/settings/analitik-kurulumu", null).bolum?.key, "analitik-kurulumu");
});

test("ayarlar: satış personeli yetki, entegrasyon, denetim ve kapalı modülün akışlarını görmez", () => {
  const anahtarlar = gorunenAyarBolumleri(satisci).map((b) => b.key);
  assert.deepEqual(anahtarlar, ["genel-bakis", "panelim", "kurum", "hizmet", "sablon"]);
});

test("ayar araması yalnızca erişilebilen ekranları bulur", () => {
  const yGirdi = ayarAramaGirdileri(yonetici);
  const sGirdi = ayarAramaGirdileri(satisci);
  assert.ok(ayarAra(yGirdi, "yetki").some((g) => g.href === "/panel/settings/permissions"));
  assert.equal(ayarAra(sGirdi, "yetki").some((g) => g.href.startsWith("/panel/settings/permissions")), false);
  assert.equal(ayarAra(sGirdi, "denetim").some((g) => g.href === "/panel/settings/denetim"), false);
  assert.equal(ayarAra(sGirdi, "whatsapp").length, 0);
  assert.ok(ayarAra(yGirdi, "WHATSAPP").length > 0);
});

test("ayar araması: Türkçe harf ve aksan duyarsız, alan adlarıyla", () => {
  const g = ayarAramaGirdileri(yonetici);
  assert.equal(ayarAra(g, "iban")[0]?.href, "/panel/settings?bolum=resmi-bilgiler");
  assert.equal(ayarAra(g, "ISIK tema")[0], undefined);
  assert.equal(ayarAra(g, "koyu tema")[0]?.href, "/panel/settings?bolum=panelim");
  assert.equal(ayarAra(g, "İŞ AKIŞI")[0]?.href, "/panel/settings?bolum=adim-sablonlari");
  // 13.12.2026: "şablon" artık tasarımcıyı bulur (A4 düzeni orada); maddelerin metni Belge metinleri'nde.
  assert.equal(ayarAra(g, "sozlesme sablonu")[0]?.href, "/panel/settings?bolum=belge-sablonlari");
  assert.equal(ayarAra(g, "madde")[0]?.href, "/panel/settings?bolum=belge-metinleri");
  assert.deepEqual(ayarAra(g, "  "), []);
});

test("ayarlar: eski adresler doğru başlığın altında", () => {
  const b = gorunenAyarBolumleri(yonetici);
  assert.equal(etkinAyarBolumu(b, "/panel/settings", null).bolum?.key, "genel-bakis");
  // Tasarımcının kendi adresi (/panel/settings/belge-sablonlari/<id>) Belge Şablonları başlığında açılır.
  assert.equal(etkinAyarBolumu(b, "/panel/settings/belge-sablonlari/00000000-0000-4000-8000-000000000001", null).alt?.id, "belge-sablonlari");
  assert.equal(etkinAyarBolumu(b, "/panel/settings", "resmi-bilgiler").bolum?.key, "kurum");
  assert.equal(etkinAyarBolumu(b, "/panel/settings", "devir-formu").bolum?.key, "akis");
  assert.equal(etkinAyarBolumu(b, "/panel/settings/permissions", "yetki-crm").alt?.id, "permissions");
  assert.equal(etkinAyarBolumu(b, "/panel/settings/permissions/abc", null).alt?.id, "permissions-kisiler");
  assert.equal(etkinAyarBolumu(gorunenAyarBolumleri(satisci), "/panel/settings", "adim-sablonlari").bolum?.key, "genel-bakis");
});
