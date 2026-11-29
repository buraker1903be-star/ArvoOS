/*
  KONTROL GÖRSELLERİ — ArvoLab referansı · mevcut konsol · yeni konsol
  (29.11.2026).

  Brief aynı tema ve aynı ekran genişliğinde üç sütun istiyor. Üçünün
  kaynağı farklı, bu yüzden tek bir sayfa yetmiyor:

    ArvoLab referansı : ArvoLab'ın KENDİ CSS'iyle, kendi kaynak
                        dosyalarındaki markup (scripts/arvolab-referans
                        ile aynı yaklaşım) — oturum ve veri gerektirmiyor.
    mevcut konsol     : origin/main worktree'si, önizleme sunucusu 3127
    yeni konsol       : bu dal, önizleme sunucusu 3126

  İki konsol sütunu AYNI VERİYLE çiziliyor (ikisi de PGlite tohumunu
  kuruyor) ve aynı viewport'ta: fark yalnızca koddan gelsin.

  NATIVE AÇILIR LİSTE EKRAN GÖRÜNTÜSÜNE GİRMEZ. Mevcut konsolun süzgeçleri
  yerel <select>; açılır listesini işletim sistemi çiziyor, tarayıcı
  ekran görüntüsünde yok. "Açık filtre seçicisi" karesinde mevcut sütun
  bu yüzden kutusu açık ama seçicisi KAPALI görünüyor — zaten ArvoLab'ın
  yerel seçiciyi bırakma gerekçesi de bu.

  Kullanım: node scripts/kontrol-gorselleri.mjs <cikti-dizini>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");
const fs = req("fs"), path = req("path");

const cikti = process.argv[2];
if (!cikti) { console.error("Kullanım: node scripts/kontrol-gorselleri.mjs <cikti-dizini>"); process.exit(1); }
fs.mkdirSync(cikti, { recursive: true });

const SURUMLER = [
  { kod: "mevcut", ad: "Mevcut konsol (main)", taban: process.env.ESKI ?? "http://localhost:3127" },
  { kod: "yeni", ad: "Yeni konsol (bu dal)", taban: process.env.YENI ?? "http://localhost:3126" },
];
const TEMALAR = ["light", "dark"];
const OLCULER = [
  { kod: "masaustu", genislik: 1440, yukseklik: 900, dokunma: false },
  { kod: "telefon", genislik: 390, yukseklik: 844, dokunma: true },
];

const rapor = [];
const kaydet = async (hedef, dosya, not) => {
  const yol = path.join(cikti, dosya);
  await hedef.screenshot({ path: yol });
  rapor.push({ dosya, not });
  console.log("  ✓", dosya, not ? `— ${not}` : "");
};

/* Ölçüm: kontrolün gerçek yüksekliği. Brief'teki "23 px" iddiası bununla sınanıyor. */
const olc = async (sayfa, secici) => {
  const el = sayfa.locator(secici).first();
  if (!(await el.count())) return null;
  const k = await el.boundingBox();
  return k ? Math.round(k.height) : null;
};

const olcumler = [];

for (const surum of SURUMLER) {
  for (const tema of TEMALAR) {
    for (const olcu of OLCULER) {
      const tarayici = await chromium.launch({ args: ["--no-sandbox"] });
      const baglam = await tarayici.newContext({
        viewport: { width: olcu.genislik, height: olcu.yukseklik },
        deviceScaleFactor: 2,
        hasTouch: olcu.dokunma,
        isMobile: olcu.dokunma,
        colorScheme: tema,
      });
      const sayfa = await baglam.newPage();
      const etiket = `${surum.kod}-${tema}-${olcu.kod}`;
      console.log("▶", etiket);
      try {
        await sayfa.goto(`${surum.taban}/panel/platform/musteriler`, { waitUntil: "domcontentloaded", timeout: 120000 });
        /* Tema seçimi html[data-theme] üzerinden; colorScheme tek başına panelin temasını değiştirmiyor. */
        await sayfa.evaluate((t) => document.documentElement.setAttribute("data-theme", t), tema);
        await sayfa.waitForSelector(".kl-arac", { timeout: 60000 });
        await sayfa.waitForTimeout(900);

        /* 1 — Araç çubuğu */
        const arama = surum.kod === "yeni" ? ".kb-arama" : '.kl-arac input[type="search"]';
        olcumler.push({ surum: surum.kod, tema, olcu: olcu.kod, ad: "arama kutusu", px: await olc(sayfa, arama) });
        olcumler.push({ surum: surum.kod, tema, olcu: olcu.kod, ad: "Filtreler düğmesi", px: await olc(sayfa, ".kl-filtre-dugme") });
        await kaydet(sayfa.locator(".kl-arac").first(), `1-arac-${etiket}.png`, "arama · tür · Filtreler · Yeni müşteri");

        /* 2 — Filtreler kutusu açık; yeni sütunda bağlam seçicisi de açık */
        await sayfa.locator(".kl-filtre-dugme").first().click();
        await sayfa.waitForSelector(".kl-filtre-govde:not([hidden])", { timeout: 30000 });
        await sayfa.waitForTimeout(600);
        if (surum.kod === "yeni") {
          await sayfa.locator(".kl-filtre-govde .kb-secici-dugme").first().click();
          await sayfa.waitForSelector(".kb-secici-liste:not([hidden])", { timeout: 15000 });
          await sayfa.waitForTimeout(400);
          /* Liste üst katmanda ve kutunun dışına taşıyor: tam sayfa karesi alınıyor. */
          await kaydet(sayfa, `2-filtre-${etiket}.png`, "Filtreler açık + bağlam seçicisi açık");
          await sayfa.keyboard.press("Escape");
        } else {
          await kaydet(sayfa, `2-filtre-${etiket}.png`, "Filtreler açık (yerel select; açılır listesi işletim sisteminde, kareye girmiyor)");
        }

        /* 3/4 — Yeni müşteri formu: odak ve hata */
        const tetik = sayfa.getByRole("button", { name: /Yeni müşteri/ }).first();
        if (await tetik.count()) {
          await tetik.click();
          await sayfa.waitForTimeout(900);
          const adAlani = surum.kod === "yeni"
            ? sayfa.locator(".kb-alan input").first()
            : sayfa.locator('.plw-field input[name="name"]').first();
          if (await adAlani.count()) {
            await adAlani.focus();
            await sayfa.waitForTimeout(300);
            olcumler.push({ surum: surum.kod, tema, olcu: olcu.kod, ad: "form girdisi", px: await olc(sayfa, surum.kod === "yeni" ? ".kb-girdi" : '.plw-field input[name="name"]') });
            /*
              Kare ÇEKMECEYE kırpılıyor, tam sayfaya değil: arkada
              kalan bulanık liste karenin dörtte üçünü kaplıyor,
              dosyayı şişiriyor ve yan yana dizilince form okunmuyor.
            */
            const cekmece = sayfa.locator(".panel-drawer").first();
            const hedef = (await cekmece.count()) ? cekmece : sayfa;
            await kaydet(hedef, `3-form-odak-${etiket}.png`, "Yeni müşteri · ilk alan klavye odağında");

            /*
              HATA: KISA AD DOĞRUDAN YAZILIYOR. Önce listeden bir kurum
              ADI okunup kutuya yazılıyordu; o yoldan hata ÇIKMIYOR,
              çünkü sihirbaz addan türettiği kısa ad ("Akademi
              Yayıncılık" → akademi-yayincilik) kayıtlı kısa adla
              (akademi) çakışmıyor. İlk karelerde bu yüzden "hata"
              diye kaydedilen görüntüler aslında temiz hâli
              gösteriyordu. Tohumda duran kısa ad doğrudan yazılıyor
              (scripts/onizleme/veri.ts).
            */
            const kisaAd = surum.kod === "yeni"
              ? sayfa.locator('.kb-alan input[name="slug"]').first()
              : sayfa.locator('.plw-field input[name="slug"]').first();
            if (await kisaAd.count()) {
              await adAlani.fill("Deneme Kurumu");
              await kisaAd.fill("akademi");
              await kisaAd.blur();
              await sayfa.waitForTimeout(700);
              await kaydet(hedef, `4-form-hata-${etiket}.png`, 'Yeni müşteri · kısa ad çakışması ("akademi" kayıtlı)');
            }
          }
        }
      } catch (hata) {
        console.error("  ✗", etiket, hata.message.split("\n")[0]);
        rapor.push({ dosya: `(alınamadı) ${etiket}`, not: hata.message.split("\n")[0] });
      }
      await baglam.close();
      await tarayici.close();
    }
  }
}

fs.writeFileSync(path.join(cikti, "olcumler.json"), JSON.stringify({ olcumler, rapor }, null, 2));
console.log("\n── Kontrol yükseklikleri (px) ──");
for (const o of olcumler) console.log(`${o.surum.padEnd(7)} ${o.tema.padEnd(5)} ${o.olcu.padEnd(9)} ${o.ad.padEnd(18)} ${o.px ?? "—"}`);
