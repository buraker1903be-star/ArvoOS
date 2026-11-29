/*
  KONTROL DURUM KARELERİ (29.11.2026, 2. tur).

  Brief dört durumun gösterilmesini istiyor: açık seçici, klavye odağı,
  doğrulama hatası ve devre dışı. Dördü de ekrana kendiliğinden
  gelmiyor — betik onları KURUYOR (tıklıyor, Tab'lıyor, geçersiz değer
  yazıyor) ve kareyi öyle alıyor.

  Her kare iki temada ve iki genişlikte. Hedef öğeye kırpılıyor:
  tam sayfa karesinde durum bir köşede kayboluyor.

  Önce önizleme sunucusu: `npm run onizleme:db`.
  Kullanım: node scripts/kontrol-durum-kareleri.mjs <cikti-dizini>
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");
const fs = req("fs"), path = req("path");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const cikti = process.argv[2];
if (!cikti) { console.error("Kullanım: node scripts/kontrol-durum-kareleri.mjs <cikti-dizini>"); process.exit(1); }
fs.mkdirSync(cikti, { recursive: true });

/* Her senaryo: rotayı aç, durumu kur, hangi öğenin karesi alınacağını söyle. */
const SENARYOLAR = [
  {
    kod: "acik-secici", ad: "Açık bağlam seçicisi · Müşteriler",
    rota: "/panel/platform/musteriler?filtre=1",
    kur: async (p) => {
      await p.locator(".kl-filtre-govde .kb-secici-dugme").first().click();
      await p.waitForSelector(".kb-secici-liste:not([hidden])", { timeout: 15000 });
    },
    hedef: null, // üst katman: tam sayfa
  },
  {
    kod: "acik-secici-urun", ad: "Açık bağlam seçicisi · ürün detayı",
    rota: "/panel/platform/urunler/arvolab?bolum=musteriler",
    kur: async (p) => {
      await p.locator(".kb-secici-dugme").first().click();
      await p.waitForSelector(".kb-secici-liste:not([hidden])", { timeout: 15000 });
    },
    hedef: null,
  },
  {
    kod: "klavye-odagi", ad: "Klavye odağı · Destek hazır yanıt formu",
    rota: "/panel/platform/destek/hazir",
    kur: async (p) => { await p.locator(".kb-girdi").first().focus(); },
    hedef: "form.kayit-formu",
  },
  {
    kod: "klavye-odagi-arama", ad: "Klavye odağı · arama kutusu",
    rota: "/panel/platform/kullanicilar",
    kur: async (p) => { await p.locator(".kb-arama input").first().focus(); },
    hedef: ".ek-arac",
  },
  {
    kod: "dogrulama-hatasi", ad: "Doğrulama hatası · Yeni müşteri kısa adı",
    rota: "/panel/platform/musteriler",
    kur: async (p) => {
      await p.getByRole("button", { name: /Yeni müşteri/ }).first().click();
      await p.waitForTimeout(700);
      await p.locator('.kb-alan input[name="name"]').first().fill("Deneme Kurumu");
      const kisa = p.locator('.kb-alan input[name="slug"]').first();
      await kisa.fill("akademi");
      await kisa.blur();
      await p.waitForTimeout(500);
    },
    hedef: ".panel-drawer",
  },
  {
    kod: "devre-disi", ad: "Devre dışı · Duyuru gönder (seçimde kurum yok)",
    /*
      BİREYSEL sekmesi seçiliyken listede yalnızca bireysel aboneler
      var; "Duyuru gönder" panel duyurusu olduğu için yalnızca
      KURUMLARA gidiyor ve seçimde kurum olmayınca devre dışı kalıyor.
      İlk denemede sekmesiz "hepsini seç" yapılıyordu: seçime kurumlar
      da giriyor, düğme ETKİN çıkıyor ve kare "devre dışı" adıyla
      kaydedildiği hâlde etkin bir düğme gösteriyordu.
    */
    rota: "/panel/platform/musteriler?tur=bireysel",
    kur: async (p) => {
      const hepsi = p.locator('.mu-toplu-hepsi input[type="checkbox"]');
      if (await hepsi.count()) await hepsi.first().check().catch(() => {});
      await p.waitForTimeout(600);
    },
    hedef: ".mu-toplu",
  },
  {
    kod: "devre-disi-yayim", ad: "Devre dışı · Fiyat yayımı (kapsam seçilmeden)",
    rota: "/panel/platform/fiyatlar",
    kur: async () => {},
    hedef: null,
  },
];

const TEMALAR = ["light", "dark"];
const OLCULER = [{ kod: "masaustu", g: 1440, y: 900 }, { kod: "telefon", g: 390, y: 844 }];

const rapor = [];
const tarayici = await chromium.launch({ args: ["--no-sandbox"] });
for (const tema of TEMALAR) {
  for (const o of OLCULER) {
    const baglam = await tarayici.newContext({
      viewport: { width: o.g, height: o.y }, deviceScaleFactor: 2,
      hasTouch: o.kod === "telefon", isMobile: o.kod === "telefon", colorScheme: tema,
    });
    const sayfa = await baglam.newPage();
    for (const s of SENARYOLAR) {
      const dosya = `${s.kod}-${tema}-${o.kod}.png`;
      try {
        await sayfa.goto(TABAN + s.rota, { waitUntil: "domcontentloaded", timeout: 90000 });
        await sayfa.evaluate((t) => document.documentElement.setAttribute("data-theme", t), tema);
        await sayfa.waitForTimeout(900);
        await s.kur(sayfa);
        await sayfa.waitForTimeout(400);
        const hedef = s.hedef ? sayfa.locator(s.hedef).first() : sayfa;
        const varMi = s.hedef ? await hedef.count() : 1;
        await (varMi ? hedef : sayfa).screenshot({ path: path.join(cikti, dosya) });
        rapor.push({ dosya, ad: s.ad, tema, olcu: o.kod });
        console.log("  ✓", dosya);
      } catch (h) {
        console.log("  ✗", dosya, "—", h.message.split("\n")[0].slice(0, 70));
        rapor.push({ dosya: null, ad: s.ad, tema, olcu: o.kod, hata: h.message.split("\n")[0].slice(0, 90) });
      }
    }
    await baglam.close();
  }
}
await tarayici.close();
fs.writeFileSync(path.join(cikti, "durum-raporu.json"), JSON.stringify(rapor, null, 2));
const eksik = rapor.filter((r) => !r.dosya);
console.log(`\n── ${rapor.length - eksik.length} kare · ${eksik.length} alınamadı ──`);
for (const e of eksik) console.log("  ✗", e.ad, e.tema + "/" + e.olcu, e.hata);
