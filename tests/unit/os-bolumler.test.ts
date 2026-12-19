import assert from "node:assert/strict";
import test from "node:test";
import { etkinBolum, finansBolumleri, ikBolumleri, uygulamaBolumleri } from "@/app/panel/os/os-bolumler";

/*
  Modül bölümleri tek kaynakta: sayfa sekmeleri, dock'un üstünde açılan
  ikinci dock ve Ctrl+K aynı listeyi kullanır. Görünürlük sayfaların yetki
  kuralıyla aynı olmalı.
*/

const bos = { modules: [], yetkiler: new Set<string>() };

test("Finans: maliyet ve raporlar yalnızca yetkiyle (raporlar modülle birlikte)", () => {
  // 09.12.2026: beş satır. Faturalar Tahsilatlar (satış) ve Giderler (alış) altında; Giderler herkese (alış faturaları), maliyet sekmeleri yetkiyle.
  assert.deepEqual(finansBolumleri(bos).map((b) => b.key), ["genel-bakis", "cari", "tahsilatlar", "giderler"]);
  assert.equal(finansBolumleri(bos).find((b) => b.key === "giderler")?.href, "/panel/finance/faturalar?yon=alis");
  const tam = { modules: [{ code: "reporting" }], yetkiler: new Set(["finance.maliyet.yonet", "finance.rapor.gor"]) };
  // 18.12.2026: Tedarikçiler Müşteriler'in yanında, Giderler'in yetkisiyle (maliyet).
  assert.deepEqual(finansBolumleri(tam).map((b) => b.key), ["genel-bakis", "cari", "tedarikciler", "tahsilatlar", "giderler", "raporlar"]);
  assert.equal(finansBolumleri(tam).find((b) => b.key === "giderler")?.href, "/panel/finance/maliyetler");
  // Abonelik sekmesi ödeme yetkisiyle (sayfadaki ödeme düğmeleriyle aynı kural)
  assert.deepEqual(finansBolumleri({ modules: [], yetkiler: new Set(["finance.lisans.yonet"]) }).map((b) => b.key), ["genel-bakis", "cari", "tahsilatlar", "giderler"]);
  // Rapor yetkisi var ama Raporlama modülü kapalı: sekme yok
  assert.ok(!finansBolumleri({ modules: [], yetkiler: new Set(["finance.rapor.gor"]) }).some((b) => b.key === "raporlar"));
});

test("İK menüsü dört bölüm: departman, maaş ve hakediş sekmelere taşındı", () => {
  // 10.12.2026: Departmanlar Personel'in, Maaşlar/Hakedişler Ücret ve Hakediş'in sekmesi (lib/ik-sekmeleri).
  const beklenen = ["genel-bakis", "personel", "hedefler", "ucret"];
  assert.deepEqual(ikBolumleri().map((b) => b.key), beklenen);
  assert.deepEqual(uygulamaBolumleri("hr", { modules: [], yetkiler: new Set(["hr.prim.gor", "hr.gizlilik.gor", "hr.hareket.gor"]), isPlatformOwner: true }).map((b) => b.key), beklenen);
  assert.deepEqual(ikBolumleri({ modules: [], yetkiler: new Set(["hr.maas.yonet"]) }).map((b) => b.key), beklenen);
});

test("İK: Personel Oturumları menüde yok — yetkisi olana da (16.12.2026; erişim üst çubuk ve personel detayından)", () => {
  assert.equal(ikBolumleri({ modules: [], yetkiler: new Set(["hr.oturum.gor"]) }).some((b) => b.key === "oturumlar" || b.href === "/panel/hr/oturumlar"), false);
});

test("İK: eski adresler yeni bölümü etkin gösterir", () => {
  const ucret = ikBolumleri().find((b) => b.key === "ucret")!;
  assert.ok(ucret.altYollar?.includes("/panel/hr/maaslar") && ucret.altYollar.includes("/panel/hr/hakedisler"));
  assert.ok(ikBolumleri().find((b) => b.key === "personel")!.altYollar?.includes("/panel/hr/departmanlar"));
});

test("bölümü olmayan uygulama boş", () => {
  assert.deepEqual(uygulamaBolumleri("settings", bos), []);
  // WhatsApp bölüm değil, ayrı uygulama (os-apps.ts).
  // Takvim 02.12.2026'da çıktı (takip kayıtların üstünde): Genel Bakış, Talepler, Teklifler, Sözleşmeler.
  assert.deepEqual(uygulamaBolumleri("crm", bos).map((b) => b.key), ["genel-bakis", "talepler", "teklifler", "sozlesmeler"]);
});

test("açık bölüm: tam yol, alt sayfa ve sorgu dizesi", () => {
  const crm = uygulamaBolumleri("crm", bos);
  assert.equal(etkinBolum(crm, "/panel/crm")?.key, "talepler");
  assert.equal(etkinBolum(crm, "/panel/crm/genel-bakis")?.key, "genel-bakis");
  assert.equal(etkinBolum(crm, "/panel/crm/proposals/abc")?.key, "teklifler");
  // Modül kökü yalnızca tam eşleşir: başka bir CRM alt sayfası "Talepler" sayılmaz…
  assert.equal(etkinBolum(crm, "/panel/crm/musteri/abc"), null);
  // …talep detayı hariç: 02.12.2026'dan beri Talepler'in alt yolu (konum izi "Talepler › Talep Detayı").
  assert.equal(etkinBolum(crm, "/panel/crm/requests/abc")?.key, "talepler");

  const fin = finansBolumleri({ modules: [], yetkiler: new Set(["finance.maliyet.yonet"]) });
  assert.equal(etkinBolum(fin, "/panel/finance")?.key, "cari");
  // PAYTR Tahsilatları kaldırıldı (ödeme bağlantısı cari satırında); eski bağlantı cariye düşer.
  assert.equal(etkinBolum(fin, "/panel/finance", "gorunum=paytr")?.key, "cari");
  // 08.12.2026: İş Maliyetleri kendi yolunda; eski ?gorunum=maliyet oraya yönleniyor.
  // 09.12.2026: İş Maliyetleri ve Ödemeler Giderler'in sekmeleri; adresleri aynı.
  assert.equal(etkinBolum(fin, "/panel/finance/maliyetler", "maliyet=kalem:x")?.key, "giderler");
  assert.equal(etkinBolum(fin, "/panel/finance/odemeler")?.key, "giderler");
  assert.equal(etkinBolum(fin, "/panel/finance/giderler")?.key, "giderler");
  // Faturalar: satış (sorgusuz ya da ?fatura=) Tahsilatlar'da, alış Giderler'de.
  assert.equal(etkinBolum(fin, "/panel/finance/faturalar")?.key, "tahsilatlar");
  assert.equal(etkinBolum(fin, "/panel/finance/faturalar", "fatura=x")?.key, "tahsilatlar");
  assert.equal(etkinBolum(fin, "/panel/finance/faturalar", "yon=alis&fatura=x")?.key, "giderler");
  assert.equal(etkinBolum(fin, "/panel/finance/tahsilatlar", "sekme=bekleyen")?.key, "tahsilatlar");
  assert.equal(etkinBolum(fin, "/panel/finance/genel-bakis")?.key, "genel-bakis");
  // 18.12.2026: Tedarikçiler kendi bölümü; Müşteriler'in yolu (/panel/finance) onu etkin yapmaz.
  assert.equal(etkinBolum(fin, "/panel/finance/tedarikciler", "tedarikci=x&tsekme=ekstre")?.key, "tedarikciler");
});

test("müşteri detayı Finans menüsünde Müşteriler'i etkin gösterir", () => {
  // 2026-10: Cari Hesaplar → Müşteriler; detay /panel/finance/musteri/[cari] altında.
  const fin = finansBolumleri({ modules: [], yetkiler: new Set() });
  assert.equal(fin.find((b) => b.key === "cari")?.label, "Müşteriler");
  assert.equal(etkinBolum(fin, "/panel/finance/musteri/abc")?.key, "cari");
  assert.equal(etkinBolum(fin, "/panel/finance/genel-bakis")?.key, "genel-bakis");
});

/* 02.12.2026: detay sayfaları kendi bölümünün altında; konum izinde "… Detayı". */
test("CRM detay sayfaları bölümüne bağlı ve detay kırıntısı var", async () => {
  const { crmBolumleri, detayEtiketi } = await import("../../app/panel/os/os-bolumler");
  const b = crmBolumleri();
  assert.equal(etkinBolum(b, "/panel/crm/requests/abc")?.key, "talepler");
  assert.equal(etkinBolum(b, "/panel/crm/proposals/abc")?.key, "teklifler");
  assert.equal(etkinBolum(b, "/panel/crm/contracts/abc")?.key, "sozlesmeler");
  assert.equal(etkinBolum(b, "/panel/crm/genel-bakis")?.key, "genel-bakis");
  assert.equal(detayEtiketi("/panel/crm/requests/abc"), "Talep Detayı");
  assert.equal(detayEtiketi("/panel/crm/proposals/abc/revisions"), null);
  assert.equal(detayEtiketi("/panel/crm"), null);
});
