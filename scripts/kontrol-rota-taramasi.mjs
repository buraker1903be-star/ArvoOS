/*
  BÜTÜN KONSOL ROTALARINDA KONTROL TARAMASI (29.11.2026, 2. tur).

  Brief gerçek rotaların açık/koyu temada ve masaüstü/telefonda
  kontrol edilmesini istiyor. Bu betik her rotayı AÇIYOR ve kontrolleri
  ÖLÇÜYOR — çizildiğini değil, doğru ölçüde çizildiğini sınıyor:

    · kontrol yüksekliği (arama, düğme, girdi, seçim, bağlam seçicisi)
    · çökme var mı (RSC akışında sayısal digest)
    · dokunma hedefi telefonda 44 px altına düşen kontrol

  Eşik tek yerde: masaüstünde 40, telefonda 44 (panelin kendi
  --ctl-h / --ctl-h-touch merdiveni). Sapma OLAN her kontrol adıyla
  yazılıyor; betik sapma varsa 1 ile çıkıyor.

  Önce önizleme sunucusu: `npm run onizleme:db`.
  Kullanım: node scripts/kontrol-rota-taramasi.mjs [cikti.json]
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");
const fs = req("fs");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const cikti = process.argv[2];

/* Rotalar app/ ağacından değil, elle değil: konsol-rotalari.json'dan
   (duman testiyle aynı kaynak) — iki taramanın kapsamı ayrışmasın. */
let ROTALAR;
try {
  const j = JSON.parse(fs.readFileSync("scripts/konsol-rotalari.json", "utf8"));
  ROTALAR = (Array.isArray(j) ? j : j.rotalar ?? j.routes ?? []).map((r) => (typeof r === "string" ? r : r.yol ?? r.path)).filter(Boolean);
} catch { ROTALAR = []; }
if (!ROTALAR.length) {
  ROTALAR = ["/panel/platform", "/panel/platform/musteriler", "/panel/platform/urunler", "/panel/platform/tahsilat",
    "/panel/platform/destek", "/panel/platform/ayarlar", "/panel/platform/fiyatlar", "/panel/platform/billing",
    "/panel/platform/payments", "/panel/platform/subscribers", "/panel/platform/kullanicilar", "/panel/platform/sozlesmeler",
    "/panel/platform/kurulumlar", "/panel/platform/yenilemeler", "/panel/platform/duyuru", "/panel/platform/saglik",
    "/panel/platform/moduller", "/panel/platform/rapor", "/panel/platform/ara", "/panel/platform/destek/hazir"];
}
/* Dinamik rotalar örnek kimlik istiyor; bu tarama durgun rotalarla sınırlı. */
ROTALAR = ROTALAR.filter((r) => !r.includes("["));

const KONTROLLER = [
  { ad: "arama", secici: ".kb-arama" },
  { ad: "bağlam seçicisi", secici: ".kb-secici-dugme" },
  { ad: "düğme", secici: ".kb-dugme, .panel-primary, .panel-secondary, .panel-danger" },
  { ad: "girdi", secici: '.kb-girdi, .panel-content input[type="text"], .panel-content input[type="email"], .panel-content input:not([type])' },
  { ad: "seçim", secici: ".kb-secim, .panel-content select" },
];

const OLCULER = [
  { kod: "masaustu", genislik: 1440, yukseklik: 900, beklenen: 40 },
  { kod: "telefon", genislik: 390, yukseklik: 844, beklenen: 44 },
];

const sapmalar = [];
const kayit = [];
const tarayici = await chromium.launch({ args: ["--no-sandbox"] });

for (const tema of ["light", "dark"]) {
  for (const olcu of OLCULER) {
    const baglam = await tarayici.newContext({
      viewport: { width: olcu.genislik, height: olcu.yukseklik },
      hasTouch: olcu.kod === "telefon", isMobile: olcu.kod === "telefon", colorScheme: tema,
    });
    const sayfa = await baglam.newPage();
    for (const rota of ROTALAR) {
      let durum = "açıldı";
      try {
        const yanit = await sayfa.goto(TABAN + rota, { waitUntil: "domcontentloaded", timeout: 90000 });
        await sayfa.evaluate((t) => document.documentElement.setAttribute("data-theme", t), tema);
        await sayfa.waitForTimeout(500);
        if (!yanit || yanit.status() >= 400) durum = `HTTP ${yanit?.status()}`;
        /*
          Hata sınırı İSTEMCİDE çiziliyor, yani sunucu HTML'inde yok;
          DOM'da kendi öğesine bakılıyor (app/panel/error.tsx →
          `.panel-hata`). Gövde METNİNDE "Bir sorun oluştu" / "Hata
          kodu:" aramak yanlış alarm veriyordu: /panel/notifications
          bu sözleri İÇEREN bir bildirimi listeliyor ve sayfa
          kusursuz çizildiği hâlde dört ölçümde birden "ÇÖKME"
          sayılıyordu (main'de de aynı — yani betiğin kusuru).
        */
        /*
          `.panel-hata` İKİ ekranda birden: hata sınırı (error.tsx) ve
          "sayfa bulunamadı" (not-found.tsx). İkisini ayırmadan sayınca
          önizleme tohumunda karşılığı olmayan örnek kimlikler de
          "çökme" diye yazılıyordu. Başlık ayırıyor.
        */
        const hataKutusu = sayfa.locator(".panel-hata");
        if (await hataKutusu.count().catch(() => 0)) {
          const baslik = await hataKutusu.first().innerText().catch(() => "");
          durum = /Bir sorun oluştu/.test(baslik) ? "ÇÖKME" : "404";
        }
      } catch (h) {
        durum = "açılamadı: " + h.message.split("\n")[0].slice(0, 60);
      }
      const olculen = {};
      if (durum === "açıldı") {
        for (const k of KONTROLLER) {
          const loc = sayfa.locator(k.secici);
          const n = await loc.count().catch(() => 0);
          if (!n) continue;
          const boylar = [];
          for (let i = 0; i < Math.min(n, 12); i++) {
            const el = loc.nth(i);
            if (!(await el.isVisible().catch(() => false))) continue;
            const kutu = await el.boundingBox().catch(() => null);
            if (kutu && kutu.height > 0) boylar.push(Math.round(kutu.height));
          }
          if (!boylar.length) continue;
          const enKucuk = Math.min(...boylar);
          olculen[k.ad] = { en_kucuk: enKucuk, en_buyuk: Math.max(...boylar), adet: n };
          /* Bağlantı görünümlü düğme bilerek dolgusuz; eşiğin dışında. */
          if (k.ad !== "düğme" || enKucuk > 20) {
            if (enKucuk < olcu.beklenen) sapmalar.push(`${rota} · ${tema}/${olcu.kod} · ${k.ad}: ${enKucuk} px (beklenen ≥ ${olcu.beklenen})`);
          }
        }
      }
      kayit.push({ rota, tema, olcu: olcu.kod, durum, olculen });
      const ozet = Object.entries(olculen).map(([a, v]) => `${a} ${v.en_kucuk}${v.en_buyuk !== v.en_kucuk ? `–${v.en_buyuk}` : ""}`).join(" · ");
      console.log(`${durum === "açıldı" ? "✓" : "✗"} ${tema}/${olcu.kod} ${rota}${ozet ? " — " + ozet : ""}${durum === "açıldı" ? "" : " [" + durum + "]"}`);
    }
    await baglam.close();
  }
}
await tarayici.close();

if (cikti) fs.writeFileSync(cikti, JSON.stringify({ kayit, sapmalar }, null, 2));
const cokme = kayit.filter((k) => k.durum !== "açıldı" && k.durum !== "404");
const yok = kayit.filter((k) => k.durum === "404");
console.log(`\n── ${kayit.length} ölçüm · ${cokme.length} çökme · ${yok.length} 404 (önizleme tohumunda örnek kayıt yok) · ${sapmalar.length} ölçü sapması ──`);
for (const y of yok) console.log("  ·", y.rota, y.tema + "/" + y.olcu, "404");
for (const c of cokme) console.log("  ✗", c.rota, c.tema + "/" + c.olcu, c.durum);
for (const s of sapmalar) console.log("  ⚠", s);
process.exit(cokme.length || sapmalar.length ? 1 : 0);
