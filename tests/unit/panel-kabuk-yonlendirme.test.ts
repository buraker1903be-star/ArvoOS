import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { kabukYonlendirmesi, kurulumGerekli, MODUL_KAPILARI, modulKapisiYonlendirmesi, panelYolu, type ModulKapisiDurumu } from "../../lib/panel-kabuk-yonlendirme";
import { eskiPanelAdresi } from "../../lib/panel-eski-adresler";

/*
  React #310 düzeltmesi (13.12.2026): koşullu yönlendirmeler panel
  yerleşiminde (Suspense sınırının üstünde) veriliyor. Kuralın kendisi ve
  koşulsuz eski adreslerin next.config'te durduğu burada sabit.
*/
describe("panel kabuğu yönlendirmesi", () => {
  test("yol başlığı: panel dışı ve boş değer karar dışı", () => {
    assert.equal(panelYolu(null), null);
    assert.equal(panelYolu("/login"), null);
    assert.equal(panelYolu("/panelx"), null);
    assert.equal(panelYolu("/panel/onboarding/"), "/panel/onboarding");
    assert.equal(kabukYonlendirmesi({ yol: null, erisimKapali: true }), null);
  });

  test("kilitli kurum: her sayfa kilit ekranına, kilit/abonelik/sözleşmelerim açık", () => {
    for (const yol of ["/panel", "/panel/crm", "/panel/onboarding", "/panel/hr/activity", "/panel/billingx"]) {
      assert.equal(kabukYonlendirmesi({ yol, erisimKapali: true }), "/panel/erisim-kapali", yol);
    }
    for (const yol of ["/panel/erisim-kapali", "/panel/billing", "/panel/billing/kart/abc", "/panel/sozlesmelerim"]) {
      assert.equal(kabukYonlendirmesi({ yol, erisimKapali: true }), null, yol);
    }
  });

  test("açık kurum: kilit ekranı panele döner, öteki sayfalar yerinde", () => {
    assert.equal(kabukYonlendirmesi({ yol: "/panel/erisim-kapali", erisimKapali: false }), "/panel");
    assert.equal(kabukYonlendirmesi({ yol: "/panel/crm", erisimKapali: false }), null);
  });

  test("kurulum ekranı: yetkisiz ya da tamamlanmışsa panele", () => {
    const yol = "/panel/onboarding";
    assert.equal(kabukYonlendirmesi({ yol, erisimKapali: false, kurulum: { yetkili: false, tamamlandi: false } }), "/panel");
    assert.equal(kabukYonlendirmesi({ yol, erisimKapali: false, kurulum: { yetkili: true, tamamlandi: true } }), "/panel");
    assert.equal(kabukYonlendirmesi({ yol, erisimKapali: false, kurulum: { yetkili: true, tamamlandi: false } }), null);
    // Durum okunmadıysa karar sayfaya kalır.
    assert.equal(kabukYonlendirmesi({ yol, erisimKapali: false }), null);
  });

  test("kurulum durumu yalnızca kurulum ekranında ve kurum açıkken okunur", () => {
    assert.equal(kurulumGerekli("/panel/onboarding", false), true);
    assert.equal(kurulumGerekli("/panel/onboarding", true), false);
    assert.equal(kurulumGerekli("/panel/crm", false), false);
  });

  test("koşulsuz eski adresler next.config redirects()'te (307, kalıcı değil)", () => {
    const yapi = readFileSync("next.config.ts", "utf8");
    for (const [kaynak, hedef] of [
      ["/panel/hr/activity", "/panel/hr"], ["/panel/ekip", "/panel/hr"],
      ["/panel/hr/confidentiality", "/panel/hr"], ["/panel/banking", "/panel/finance"],
    ]) {
      assert.ok(
        yapi.includes(`{ source: "${kaynak}", destination: "${hedef}", permanent: false }`),
        `${kaynak} → ${hedef} next.config'te yok`,
      );
    }
  });
});


/*
  #310 taraması (13.12.2026): sorguya bağlı eski adresler ara katmanda,
  modül kapısı panel yerleşiminde. Sayfalardaki kapı çağrılarının her biri
  tabloda karşılığı olan bir yoldan geçmeli.
*/
describe("eski panel adresleri (ara katman)", () => {
  test("maliyet detayı kodlanarak çekmeceye", () => {
    assert.equal(eskiPanelAdresi({ pathname: "/panel/finance/costs/abc" }), "/panel/finance/maliyetler?maliyet=kalem%3Aabc");
    assert.equal(eskiPanelAdresi({ pathname: "/panel/finance/costs/%E0%A4%A" }), "/panel/finance/maliyetler?maliyet=kalem%3A%25E0%25A4%25A");
  });
  test("finans ?gorunum=maliyet", () => {
    assert.equal(eskiPanelAdresi({ pathname: "/panel/finance", search: "?gorunum=maliyet" }), "/panel/finance/maliyetler");
    assert.equal(eskiPanelAdresi({ pathname: "/panel/finance", search: "?gorunum=maliyet&maliyet=kalem:x" }), "/panel/finance/maliyetler?maliyet=kalem%3Ax");
    assert.equal(eskiPanelAdresi({ pathname: "/panel/finance", search: "?gorunum=liste" }), null);
  });
  test("operasyonun ?arama/?durum'u işlere; başka sorgu yerinde", () => {
    assert.equal(eskiPanelAdresi({ pathname: "/panel/operations", search: "?durum=active&x=1" }), "/panel/operations/isler?durum=active");
    assert.equal(eskiPanelAdresi({ pathname: "/panel/operations", search: "?arama=a b" }), "/panel/operations/isler?arama=a+b");
    assert.equal(eskiPanelAdresi({ pathname: "/panel/operations", search: "?is=1" }), null);
  });
  test("konsol sekmeleri", () => {
    assert.equal(eskiPanelAdresi({ pathname: "/panel/platform/saglik", search: "?sekme=ayar" }), "/panel/platform/ayarlar?bolum=baglantilar");
    assert.equal(eskiPanelAdresi({ pathname: "/panel/platform/urunler", search: "?bolum=fiyat" }), "/panel/platform/urunler");
    assert.equal(eskiPanelAdresi({ pathname: "/panel/platform/urunler" }), null);
  });
  test("sabit eski finans adresleri next.config'te", () => {
    const yapi = readFileSync("next.config.ts", "utf8");
    for (const [k, h] of [["/panel/accounts", "/panel/finance?tab=cari"], ["/panel/finance/accounts", "/panel/finance"],
      ["/panel/finance/invoices", "/panel/finance/faturalar"], ["/panel/finance/payment-plans", "/panel/finance/tahsilatlar"]]) {
      assert.ok(yapi.includes(`{ source: "${k}", destination: "${h}", permanent: false }`), k);
    }
  });
});

describe("modül kapısı (panel yerleşimi)", () => {
  const U = "abab1000-0000-4000-8000-000000000011";
  const durum = (o: Partial<ModulKapisiDurumu> & { moduller?: string[]; yetkiler?: string[]; gizli?: string[] } = {}): ModulKapisiDurumu => ({
    acikModuller: new Set(o.moduller ?? ["crm", "operations", "hr", "documents", "reporting", "support", "messages", "analitik"]),
    izin: (k) => (o.yetkiler ?? ["analitik.gor"]).includes(k),
    rolGecer: (y) => !(o.gizli ?? []).includes(y),
    finansGorur: o.finansGorur ?? true,
    raporGorur: o.raporGorur ?? true,
  });
  test("açık modül ve yetki: yönlendirme yok", () => {
    for (const y of ["/panel/crm", "/panel/operations/isler", `/panel/hr/${U}`, "/panel/analitik/canli", "/panel/finance/raporlar"]) {
      assert.equal(modulKapisiYonlendirmesi(y, durum()), null, y);
    }
  });
  test("kapalı modül: modul-kapali", () => {
    assert.equal(modulKapisiYonlendirmesi("/panel/crm/contracts", durum({ moduller: [] })), "/panel/modul-kapali?modul=crm");
    assert.equal(modulKapisiYonlendirmesi(`/panel/operations/${U}`, durum({ moduller: [] })), "/panel/modul-kapali?modul=operations");
    assert.equal(modulKapisiYonlendirmesi(`/panel/hr/${U}/prim-yazdir`, durum({ moduller: [] })), "/panel/modul-kapali?modul=hr");
    assert.equal(modulKapisiYonlendirmesi("/panel/messages", durum({ moduller: ["Messages"] })), null);
    assert.equal(modulKapisiYonlendirmesi("/panel/arsiv/teklifler", durum({ moduller: ["crm"] })), null, "arşiv: crm de yeter");
    assert.equal(modulKapisiYonlendirmesi("/panel/arsiv/sozlesmeler", durum({ moduller: [] })), "/panel/modul-kapali?modul=documents", "arşiv: modül yoksa kapı");
    assert.equal(modulKapisiYonlendirmesi(`/panel/arsiv/sozlesmeler/${U}/access-logs`, durum({ moduller: [] })), "/panel/modul-kapali?modul=documents");
    assert.equal(modulKapisiYonlendirmesi("/panel/arsiv/teklifler/x/pdf", durum({ moduller: [] })), null, "pdf kapısız");
    assert.equal(modulKapisiYonlendirmesi("/panel/crm/whatsapp", durum({ moduller: [] })), null, "whatsapp kapısız");
  });
  test("Arşiv yetkisi kapalı kişi: yerleşimin hata ekranı yerine sebep=yetki (17.12.2026)", () => {
    const gizli = durum({ gizli: ["/panel/arsiv"] });
    for (const y of ["/panel/arsiv/teklifler", `/panel/arsiv/sozlesmeler/${U}`, `/panel/arsiv/teklifler/${U}/preview`, `/panel/arsiv/sozlesmeler/${U}/pdf`, `/panel/arsiv/sozlesmeler/${U}/access-logs`]) {
      assert.equal(modulKapisiYonlendirmesi(y, gizli), "/panel/modul-kapali?modul=documents&sebep=yetki", y);
    }
    assert.equal(modulKapisiYonlendirmesi(`/panel/arsiv/teklifler/${U}/preview`, durum()), null, "yetkiliye önizleme açık");
    // Diğer modüllerde davranış değişmedi: rol kapısı yerleşimde.
    assert.equal(modulKapisiYonlendirmesi("/panel/crm", durum({ gizli: ["/panel/crm"] })), null);
  });
  test("yetki eksik: sebep=yetki", () => {
    assert.equal(modulKapisiYonlendirmesi("/panel/analitik", durum({ yetkiler: [] })), "/panel/modul-kapali?modul=analitik&sebep=yetki");
    // Ayarlar → Analitik Kurulumu: görme yetkisi yetmez, analitik.yonet gerekir (17.12.2026).
    assert.equal(modulKapisiYonlendirmesi("/panel/settings/analitik-kurulumu", durum({ yetkiler: ["analitik.gor"] })), "/panel/modul-kapali?modul=analitik&sebep=yetki");
    assert.equal(modulKapisiYonlendirmesi("/panel/settings/analitik-kurulumu", durum({ yetkiler: ["analitik.gor", "analitik.yonet"] })), null);
    assert.equal(modulKapisiYonlendirmesi("/panel/settings/analitik-kurulumu", durum({ moduller: [], yetkiler: ["analitik.yonet"] })), "/panel/modul-kapali?modul=analitik");
    assert.equal(modulKapisiYonlendirmesi("/panel/finance/raporlar", durum({ raporGorur: false })), "/panel/modul-kapali?modul=reporting&sebep=yetki");
  });
  test("sıra korunur: rol kapısı ve finans kartı önce, Analitik'te modül önce", () => {
    assert.equal(modulKapisiYonlendirmesi("/panel/crm", durum({ moduller: [], gizli: ["/panel/crm"] })), null);
    assert.equal(modulKapisiYonlendirmesi("/panel/finance/raporlar", durum({ moduller: [], finansGorur: false })), null);
    assert.equal(modulKapisiYonlendirmesi("/panel/analitik", durum({ moduller: [], gizli: ["/panel/analitik"] })), "/panel/modul-kapali?modul=analitik");
    assert.equal(modulKapisiYonlendirmesi("/panel/analitik", durum({ yetkiler: [], gizli: ["/panel/analitik"] })), null);
  });
  test("sayfalardaki her modül kapısı çağrısı tabloda bir yoldan geçer", () => {
    // Dosya → o kapının çalıştığı örnek yol. Yeni bir çağrı eklenince bu test onu ister.
    const ORNEK: Record<string, string> = {
      "app/panel/arsiv/[tur]/page.tsx": "/panel/arsiv/teklifler",
      "app/panel/arsiv/[tur]/[id]/page.tsx": "/panel/arsiv/sozlesmeler/x",
      "app/panel/arsiv/[tur]/[id]/access-logs/page.tsx": "/panel/arsiv/teklifler/x/access-logs",
      "app/panel/hr/personel-listesi.tsx": "/panel/hr",
      "app/panel/hr/departmanlar-bolumu.tsx": "/panel/hr",
      "app/panel/hr/genel-bakis/page.tsx": "/panel/hr/genel-bakis",
      "app/panel/hr/[id]/prim-yazdir/page.tsx": `/panel/hr/${U}/prim-yazdir`,
      "app/panel/hr/ucret/page.tsx": "/panel/hr/ucret",
      "app/panel/hr/[id]/page.tsx": `/panel/hr/${U}`,
      "app/panel/hr/ucret/hakedisler-bolumu.tsx": "/panel/hr/ucret",
      "app/panel/hr/ucret/prim-kurallari-bolumu.tsx": "/panel/hr/ucret",
      "app/panel/hr/ucret/maaslar-bolumu.tsx": "/panel/hr/ucret",
      "app/panel/hr/ucret/prim-hesaplama-bolumu.tsx": "/panel/hr/ucret",
      "app/panel/hr/hedefler/page.tsx": "/panel/hr/hedefler",
      "app/panel/hr/oturumlar/page.tsx": "/panel/hr/oturumlar",
      "app/panel/crm/talep-listesi.tsx": "/panel/crm",
      "app/panel/crm/genel-bakis/page.tsx": "/panel/crm/genel-bakis",
      "app/panel/crm/contracts/sozlesme-listesi.tsx": "/panel/crm/contracts",
      "app/panel/crm/proposals/[id]/revisions/page.tsx": `/panel/crm/proposals/${U}/revisions`,
      "app/panel/crm/proposals/teklif-listesi.tsx": "/panel/crm/proposals",
      "app/panel/crm/proposals/[id]/page.tsx": `/panel/crm/proposals/${U}`,
      "app/panel/crm/contract-templates/page.tsx": "/panel/crm/contract-templates",
      "app/panel/crm/contracts/[id]/page.tsx": `/panel/crm/contracts/${U}`,
      "app/panel/crm/requests/[id]/page.tsx": `/panel/crm/requests/${U}`,
      "app/panel/operations/arsiv/page.tsx": "/panel/operations/arsiv",
      "app/panel/operations/[id]/page.tsx": `/panel/operations/${U}`,
      "app/panel/operations/isler/is-listesi.tsx": "/panel/operations/isler",
      "app/panel/operations/takvim/page.tsx": "/panel/operations/takvim",
      "app/panel/operations/ekip/page.tsx": "/panel/operations/ekip",
      "app/panel/analitik/layout.tsx": "/panel/analitik",
      "app/panel/settings/analitik-kurulumu/layout.tsx": "/panel/settings/analitik-kurulumu",
      "app/panel/messages/page.tsx": "/panel/messages",
      "app/panel/finance/raporlar/page.tsx": "/panel/finance/raporlar",
      "app/panel/support/page.tsx": "/panel/support",
      /* Müşteri detayı: CRM kapısı /panel/crm/musteri/<id>'de; cari kapısı
         (accounts) finans müşteri çekmecesinde ve ara katmanda değil — yalnızca
         talepten açılan adres tabloda. */
      "app/panel/musteri/musteri-detayi.tsx": `/panel/crm/musteri/${U}`,
      /* Posta yerleşimi posta.gor'u zaten fırlatarak istiyor; buradaki kapıya
         yalnızca o geçilince varılıyor. Tablo dışı, bilerek. */
      "app/panel/posta/hazir-cevaplar/page.tsx": "",
    };
    const cagiranlar = execSync("grep -rlE '(modulGerek|modulGerekKosullu|yetkiGerek)\\(' app --include=*.tsx", { encoding: "utf8" })
      .split("\n").filter(Boolean).sort();
    for (const f of cagiranlar) {
      assert.ok(f in ORNEK, `${f}: modül kapısı çağırıyor ama tabloya eşlenmemiş (lib/panel-kabuk-yonlendirme.ts)`);
      const y = ORNEK[f];
      if (y) assert.ok(MODUL_KAPILARI.some((k) => k.desen.test(y)), `${f} → ${y} tabloda yok`);
    }
  });
});
