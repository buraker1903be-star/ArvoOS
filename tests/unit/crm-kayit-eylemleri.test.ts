import { test } from "node:test";
import assert from "node:assert/strict";
import { isEylemleri, sozlesmeEylemleri, talepEylemleri, teklifEylemleri } from "../../lib/crm-kayit-eylemleri";

/*
  Dişli menüsünün görünürlük kuralı (lib/crm-kayit-eylemleri.ts). Her
  işlem sunucudaki anahtarına bağlı; tehlikeli olanlar en altta.
*/
const izinler = (...anahtarlar: string[]) => (a: string) => anahtarlar.includes(a);
const YONETICI = izinler("crm.kayit.ata", "crm.sozlesme.yonet", "crm.teklif.yonet", "crm.teklif.sil", "crm.sozlesme.sil", "crm.talep.arsivle");
const SATISCI = izinler("crm.talep.arsivle", "crm.talep.birak");
const anahtarlar = (l: { anahtar: string }[]) => l.map((x) => x.anahtar);

test("talep: atama crm.kayit.ata ile, atanmışsa 'Temsilciyi değiştir'", () => {
  const atanmamis = talepEylemleri({ stage: "lead", atanmisMi: false, birakabilir: false }, YONETICI);
  assert.equal(atanmamis.find((x) => x.anahtar === "ata")?.etiket, "Temsilci ata");
  const atanmis = talepEylemleri({ stage: "pre_review", atanmisMi: true, birakabilir: false }, YONETICI);
  assert.equal(atanmis.find((x) => x.anahtar === "ata")?.etiket, "Temsilciyi değiştir");
  assert.ok(!anahtarlar(talepEylemleri({ stage: "lead", atanmisMi: false, birakabilir: false }, SATISCI)).includes("ata"));
  /* Talep yönetimi atama yetkisi DEĞİL (eski detay sayfasının kuralı buydu). */
  assert.ok(!anahtarlar(talepEylemleri({ stage: "lead", atanmisMi: false, birakabilir: false }, izinler("crm.talep.yonet"))).includes("ata"));
});

test("talep: arşivdeki talepte atama ve oluşturma yok; teklif aşamasında oluşturma yok", () => {
  assert.deepEqual(anahtarlar(talepEylemleri({ stage: "lost", atanmisMi: true, birakabilir: false }, YONETICI)), ["ac", "duzenle", "yorum", "hatirlatici"]);
  const teklifte = anahtarlar(talepEylemleri({ stage: "proposal", atanmisMi: true, birakabilir: false }, YONETICI));
  assert.ok(!teklifte.includes("teklif") && !teklifte.includes("sozlesme"));
  assert.equal(talepEylemleri({ stage: "won", atanmisMi: true, birakabilir: false }, YONETICI).find((x) => x.anahtar === "teklif")?.etiket, "Yeni teklif oluştur");
});

test("talep: direkt sözleşme crm.sozlesme.yonet ister; arşivle en altta ve kırmızı", () => {
  const satisci = talepEylemleri({ stage: "lead", atanmisMi: true, birakabilir: true }, SATISCI);
  assert.ok(!anahtarlar(satisci).includes("sozlesme"));
  assert.deepEqual(anahtarlar(satisci).slice(-2), ["birak", "arsivle"]);
  assert.equal(satisci.at(-1)?.ton, "tehlike");
  assert.equal(satisci.at(-1)?.etiket, "Talebi arşivle");
});

test("teklif: silme kapanmamış ve sözleşmesiz teklifte, crm.teklif.sil ile; en altta", () => {
  const acik = teklifEylemleri({ status: "sent", degisti: false, sozlesmeVar: false, gonderildi: true, revizyonVar: false }, YONETICI);
  assert.equal(acik.at(-1)?.anahtar, "sil");
  assert.ok(!anahtarlar(acik).includes("gonder"), "gönderilmiş teklifte 'Müşteriye gönder' yok");
  assert.ok(anahtarlar(acik).includes("donustur"));
  const kilitli = teklifEylemleri({ status: "accepted", degisti: false, sozlesmeVar: false, gonderildi: true, revizyonVar: false }, YONETICI);
  assert.ok(!anahtarlar(kilitli).includes("sil") && !anahtarlar(kilitli).includes("duzenle"));
  const sozlesmeli = teklifEylemleri({ status: "sent", degisti: false, sozlesmeVar: true, gonderildi: true, revizyonVar: false }, YONETICI);
  assert.ok(!anahtarlar(sozlesmeli).includes("sil"));
  const yetkisiz = teklifEylemleri({ status: "draft", degisti: false, sozlesmeVar: false, gonderildi: false, revizyonVar: false }, SATISCI);
  assert.deepEqual(anahtarlar(yetkisiz), ["ac", "duzenle", "yorum", "hatirlatici", "talep"]);
});

test("sözleşme: silme crm.sozlesme.sil ile (imzalıda da, detaydaki gibi); taslakta önce link, sonra gönderim", () => {
  const taslak = sozlesmeEylemleri({ status: "draft", isVar: false, baglantiVar: false }, YONETICI);
  assert.deepEqual(anahtarlar(taslak), ["ac", "duzenle", "yorum", "hatirlatici", "baglanti", "talep", "kapat", "sil"]);
  const baglantili = sozlesmeEylemleri({ status: "draft", isVar: false, baglantiVar: true }, YONETICI);
  assert.deepEqual(anahtarlar(baglantili), ["ac", "duzenle", "yorum", "hatirlatici", "gonder", "talep", "kapat", "sil"]);
  assert.equal(baglantili.find((x) => x.anahtar === "gonder")?.etiket, "Müşteriye gönder");
  /* Gönderilmiş (İmza bekliyor) sözleşmede ne link ne gönderim: ikinci gönderim menüden üretilemez. */
  const gonderilmis = anahtarlar(sozlesmeEylemleri({ status: "sent", isVar: false, baglantiVar: true }, YONETICI));
  assert.ok(!gonderilmis.includes("gonder") && !gonderilmis.includes("baglanti"));
  const imzali = sozlesmeEylemleri({ status: "signed", isVar: true, baglantiVar: true }, YONETICI);
  assert.deepEqual(anahtarlar(imzali), ["ac", "yorum", "hatirlatici", "is", "talep", "sil"]);
  assert.deepEqual(anahtarlar(sozlesmeEylemleri({ status: "draft", isVar: false, baglantiVar: false }, SATISCI)), ["ac", "duzenle", "yorum", "hatirlatici", "talep"]);
});

test("Yorum yap üç menüde de, yetkisiz satışçıda da (yorum CRM modülüne açık)", () => {
  assert.ok(anahtarlar(talepEylemleri({ stage: "lost", atanmisMi: true, birakabilir: false }, SATISCI)).includes("yorum"));
  assert.ok(anahtarlar(teklifEylemleri({ status: "accepted", degisti: false, sozlesmeVar: true, gonderildi: true, revizyonVar: false }, SATISCI)).includes("yorum"));
  assert.ok(anahtarlar(sozlesmeEylemleri({ status: "signed", isVar: true, baglantiVar: true }, SATISCI)).includes("yorum"));
});

/* İşler listesi (03.12.2026; 08.12.2026 görüşme/yorum çekmeceleri): işlemler iş detayındaki sunucu işlemlerinin yetkisini izliyor (operations/actions.ts). */
test("iş: İşi aç ve Müşteri görüşmeleri herkese; Düzenle ve Aşama yöneten/sorumluya; Sorumlu operations.gorev.ata ile", () => {
  const ATAYAN = izinler("operations.gorev.ata");
  const girdi = { status: "in_progress", yonetirVeyaSorumlu: true, adimVar: true };
  assert.deepEqual(anahtarlar(isEylemleri(girdi, ATAYAN)), ["ac", "duzenle", "sorumlu", "asama", "gorusmeler"]);
  assert.deepEqual(anahtarlar(isEylemleri(girdi, izinler())), ["ac", "duzenle", "asama", "gorusmeler"]);
  assert.deepEqual(anahtarlar(isEylemleri({ ...girdi, yonetirVeyaSorumlu: false }, izinler())), ["ac", "gorusmeler"]);
  assert.deepEqual(anahtarlar(isEylemleri({ ...girdi, adimVar: false }, ATAYAN)), ["ac", "duzenle", "sorumlu", "gorusmeler"]);
});

test("iş: Kurum içi yorumlar yalnızca talebe bağlı işte (yorum yeri talebin kaydında)", () => {
  const girdi = { status: "in_progress", yonetirVeyaSorumlu: false, adimVar: true };
  assert.deepEqual(anahtarlar(isEylemleri({ ...girdi, yorumVar: true }, izinler())), ["ac", "gorusmeler", "yorumlar"]);
  assert.deepEqual(anahtarlar(isEylemleri({ ...girdi, yorumVar: false }, izinler())), ["ac", "gorusmeler"]);
});

test("iş: sorumlusuz işte menü metni Sorumlu ata", () => {
  const sorumlu = isEylemleri({ status: "planned", yonetirVeyaSorumlu: true, adimVar: false, atanmisMi: false }, izinler("operations.gorev.ata")).find((x) => x.anahtar === "sorumlu");
  assert.equal(sorumlu?.etiket, "Sorumlu ata");
});

test("iş: arşivdeki işte yalnızca okuma işlemleri (aç, görüşmeler, yorumlar)", () => {
  assert.deepEqual(anahtarlar(isEylemleri({ status: "archived", yonetirVeyaSorumlu: true, adimVar: true, yorumVar: true }, izinler("operations.gorev.ata"))), ["ac", "gorusmeler", "yorumlar"]);
  /* İşi arşivle: yalnızca tamamlanan iş, yönetici ya da sorumlu (archiveWorkflow ile aynı kural). */
  assert.equal(anahtarlar(isEylemleri({ status: "completed", yonetirVeyaSorumlu: true, adimVar: true }, izinler())).at(-1), "arsivle");
  assert.ok(!anahtarlar(isEylemleri({ status: "completed", yonetirVeyaSorumlu: false, adimVar: true }, izinler())).includes("arsivle"));
  assert.ok(!anahtarlar(isEylemleri({ status: "in_progress", yonetirVeyaSorumlu: true, adimVar: true }, izinler())).includes("arsivle"));
});

/*
  DETAYI AÇ (10.12.2026): dört listede satır menüsünün ilk işlemi tek
  etiket ve kaydın tam sayfası; satır tıklaması da aynı adrese gidiyor
  (satır bağlantısı data-tam-sayfa, SatirTiklama tamSayfa). Eskiden
  "Talebi aç / Teklifi aç / Sözleşmeyi aç / İşi aç" kaydı çekmecede açıyordu.
*/
test("dört türde ilk işlem 'Detayı aç' ve tam sayfa", () => {
  const ilkler = [
    talepEylemleri({ stage: "lead", atanmisMi: false, birakabilir: false }, YONETICI)[0],
    teklifEylemleri({ status: "draft", degisti: false, sozlesmeVar: false, gonderildi: false, revizyonVar: false }, YONETICI)[0],
    sozlesmeEylemleri({ status: "draft", isVar: false, baglantiVar: false }, YONETICI)[0],
    isEylemleri({ status: "in_progress", yonetirVeyaSorumlu: false, adimVar: false }, izinler())[0],
  ];
  for (const e of ilkler) assert.deepEqual([e.anahtar, e.etiket, e.tamSayfa], ["ac", "Detayı aç", true]);
});

test("dört liste satırı tam sayfaya bağlı (çekmece yok)", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const kok = path.resolve(import.meta.dirname, "../..");
  const oku = (g: string) => fs.readFileSync(path.join(kok, g), "utf8");
  for (const f of ["app/panel/crm/talep-listesi.tsx", "app/panel/crm/proposals/teklif-listesi.tsx", "app/panel/crm/contracts/sozlesme-listesi.tsx", "app/panel/operations/isler/is-listesi.tsx"]) {
    const s = oku(f);
    assert.match(s, /className="crm-row-link" data-tam-sayfa=""/, `${f}: satır bağlantısı`);
    assert.match(s, /<MobilSatir\s+tamSayfa/, `${f}: telefon satırı`);
  }
  for (const f of ["app/panel/crm/talep-listesi.tsx", "app/panel/crm/proposals/teklif-listesi.tsx", "app/panel/crm/contracts/sozlesme-listesi.tsx", "app/panel/operations/isler/page.tsx"]) {
    assert.match(oku(f), /<SatirTiklama tamSayfa \/>/, `${f}: satır tıklaması`);
  }
});
