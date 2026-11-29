/*
  TELEFONDA ÖDEME DETAYI — ÖRTÜŞME DENETİMİ (29.11.2026).

  Karar ekranında dekont, tutar uyuşmazlığı uyarısı ve karar
  düğmeleri birbirini ÖRTMEMELİ: kurucu uyarıyı görmeden
  "Onayla"ya basabiliyorsa ekran yanlıştır. Bir kez tam olarak bu
  oldu — karar çubuğu telefonda panelin dibine yapıştırılınca
  (y=722) uyarının (y=752) üstünü örttü.

  Denetim yalnızca ilk kareye bakmıyor: paneli tepeden dibe
  kaydırıp HER ADIMDA kutuları karşılaştırıyor. Yapışkan ya da
  mutlak konumlu bir öğe ancak kaydırınca ötekinin üstüne gelir;
  tek kareye bakan bir denetim onu göremez.

  İki örnekle koşuyor: tutarı beklenenle UYUŞAN bildirim (uyarısız)
  ve uyuşmayan bildirim (uyarılı). İkisi iki ekran boyunda ve iki
  temada.

  node scripts/odeme-ortusme.mjs [--taban=<adres>] [--kor-deneme]

  `--kor-deneme`: karar çubuğunu telefonda yapışkan yapar ve
  denetimin bunu YAKALAMASINI bekler. Denetimin kör olmadığının
  kanıtı; yakalayamazsa 3 ile çıkar.
*/
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const bayrak = (ad) => {
  const e = process.argv.slice(2).find((x) => x.startsWith(`--${ad}=`));
  return e ? e.slice(ad.length + 3) : null;
};
const bilinmeyen = process.argv.slice(2).filter((x) => !/^--(taban=|kor-deneme$)/.test(x));
if (bilinmeyen.length) {
  console.error(`Tanınmayan argüman: ${bilinmeyen.join(" ")}\nKullanım: node scripts/odeme-ortusme.mjs [--taban=<adres>] [--kor-deneme]`);
  process.exit(2);
}
const TABAN = bayrak("taban") ?? process.env.TABAN ?? "http://localhost:3126";
const KOR_DENEME = process.argv.includes("--kor-deneme");

/* Kör denemede çubuğu telefonda yapıştıran stil: düzeltmenin geri
   alınmış hâli. */
const KOR_STIL = `
  @media (max-width: 860px) {
    .os-root .kl-panel > .fn-karar-cubugu {
      position: sticky; bottom: 0; z-index: 2; background: var(--surface);
    }
  }`;

const BOYLAR = [[390, 667], [390, 844]];
const TEMALAR = ["light", "dark"];

/* Karardan önce görülmesi gereken üç şey + karar alanının kendisi.
   Sıra önemli: listede önce gelen, ekranda da önce olmalı. */
const PARCALAR = [
  { ad: "tutar", secici: ".fn-tutar-hero" },
  { ad: "dekont", secici: ".fn-dekont" },
  { ad: "uyarı", secici: ".kl-panel > .k-not", istege: true },
  { ad: "inceleme notu", secici: ".kl-panel textarea" },
  { ad: "karar düğmeleri", secici: ".fn-karar-cubugu" },
];

const kusurlar = [];
const notlar = [];
const not = (ad, tamam, ayrinti = "") => {
  (tamam ? notlar : kusurlar).push(tamam ? ad : `${ad}${ayrinti ? ` — ${ayrinti}` : ""}`);
  console.log(`  ${tamam ? "✓" : "✗"} ${ad}${ayrinti ? `  ${ayrinti}` : ""}`);
};

const tarayici = await chromium.launch({ args: ["--no-sandbox"] });

/* Bekleyen bildirimleri listeden al: kimlikleri betiğe yazmak,
   tohum değişince sessizce yanlış kaydı ölçmek demek. */
const ilk = await tarayici.newContext({ viewport: { width: 1440, height: 900 } });
const ilkSayfa = await ilk.newPage();
await ilkSayfa.goto(`${TABAN}/panel/platform/payments?suzgec=bekleyen`, { waitUntil: "domcontentloaded", timeout: 120000 });
await ilkSayfa.waitForSelector(".kl-liste tbody tr", { timeout: 60000 });
const bekleyenler = await ilkSayfa.evaluate(() =>
  [...document.querySelectorAll(".kl-liste tbody tr")]
    .map((tr) => ({
      ad: tr.querySelector(".crm-table-title, td:nth-child(2)")?.textContent?.trim() ?? "?",
      href: tr.querySelector("a[href*='secili=']")?.getAttribute("href") ?? null,
    }))
    .filter((x) => x.href));
await ilk.close();

if (bekleyenler.length < 2) {
  console.error(`✗ En az iki bekleyen bildirim gerekiyor (uyarılı ve uyarısız); bulunan: ${bekleyenler.length}.`);
  console.error("  Önizlemeyi ARVOOS_ONIZLEME_FDA=1 ile başlatın; ARVOOS_ONIZLEME_UZUN_TUTAR açıkken İKİ kayıt da uyarılı oluyor.");
  process.exit(2);
}

const kesisir = (a, b) => a.sol < b.sag && b.sol < a.sag && a.ust < b.alt && b.ust < a.alt;

for (const kayit of bekleyenler) {
  for (const [genislik, yukseklik] of BOYLAR) {
    for (const tema of TEMALAR) {
      const baglam = await tarayici.newContext({
        viewport: { width: genislik, height: yukseklik },
        hasTouch: true, isMobile: true, colorScheme: tema,
      });
      const sayfa = await baglam.newPage();
      await sayfa.goto(TABAN + kayit.href, { waitUntil: "domcontentloaded", timeout: 120000 });
      await sayfa.waitForSelector(".kl-panel", { timeout: 60000 });
      await sayfa.evaluate((t) => document.documentElement.setAttribute("data-theme", t), tema);
      if (KOR_DENEME) await sayfa.addStyleTag({ content: KOR_STIL });
      await sayfa.waitForTimeout(700);

      const sonuc = await sayfa.evaluate(async ({ parcalar }) => {
        const panel = document.querySelector(".kl-panel");
        const kutu = (s) => {
          const e = document.querySelector(s);
          if (!e) return null;
          const r = e.getBoundingClientRect();
          return { sol: Math.round(r.left), sag: Math.round(r.right), ust: Math.round(r.top), alt: Math.round(r.bottom) };
        };
        const enBuyuk = Math.max(0, panel.scrollHeight - panel.clientHeight);
        /* Adım 60 px: bir düğme boyundan küçük, yani hiçbir örtüşme
           iki adımın arasına saklanamıyor. */
        const duraklar = [];
        for (let y = 0; y <= enBuyuk; y += 60) duraklar.push(y);
        if (duraklar[duraklar.length - 1] !== enBuyuk) duraklar.push(enBuyuk);

        const kareler = [];
        for (const y of duraklar) {
          panel.scrollTop = y;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          kareler.push({ y, kutular: Object.fromEntries(parcalar.map((p) => [p.ad, kutu(p.secici)])) });
        }
        panel.scrollTop = 0;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return { kareler, enBuyuk, ilk: Object.fromEntries(parcalar.map((p) => [p.ad, kutu(p.secici)])) };
      }, { parcalar: PARCALAR.map((p) => ({ ad: p.ad, secici: p.secici })) });

      const etiket = `${kayit.ad.slice(0, 18)} · ${genislik}×${yukseklik} · ${tema}`;
      console.log(`— ${etiket} (kaydırma ${sonuc.enBuyuk}px, ${sonuc.kareler.length} durak) —`);

      // Zorunlu parçalar var mı?
      for (const p of PARCALAR) {
        if (p.istege) continue;
        not(`${p.ad} ekranda`, Boolean(sonuc.ilk[p.ad]), sonuc.ilk[p.ad] ? "" : "bulunamadı");
      }

      // Sıra: listedeki sıra ekrandaki sıra olmalı (kaydırmasız ilk kare).
      const mevcut = PARCALAR.filter((p) => sonuc.ilk[p.ad]);
      const sirali = mevcut.every((p, i) => i === 0 || sonuc.ilk[mevcut[i - 1].ad].ust <= sonuc.ilk[p.ad].ust);
      not("sıra: tutar → dekont → uyarı → inceleme notu → karar",
        sirali, mevcut.map((p) => `${p.ad} ${sonuc.ilk[p.ad].ust}`).join(" · "));

      // Örtüşme: her durakta, her çift.
      const cakismalar = [];
      for (const kare of sonuc.kareler) {
        for (let i = 0; i < PARCALAR.length; i += 1) {
          for (let j = i + 1; j < PARCALAR.length; j += 1) {
            const a = kare.kutular[PARCALAR[i].ad], b = kare.kutular[PARCALAR[j].ad];
            if (a && b && kesisir(a, b)) {
              cakismalar.push(`${PARCALAR[i].ad}(${a.ust}-${a.alt}) × ${PARCALAR[j].ad}(${b.ust}-${b.alt}) @kaydırma ${kare.y}`);
            }
          }
        }
      }
      not("hiçbir kaydırma konumunda örtüşme yok",
        cakismalar.length === 0, cakismalar.slice(0, 3).join(" | ") || `${sonuc.kareler.length} durak temiz`);

      // Her parça en az bir durakta TAMAMEN görünüyor mu?
      const gorunmeyen = PARCALAR.filter((p) => sonuc.ilk[p.ad]).filter((p) =>
        !sonuc.kareler.some((kare) => {
          const k = kare.kutular[p.ad];
          return k && k.ust >= 0 && k.alt <= yukseklik;
        }));
      not("her parçaya kaydırarak tamamen ulaşılıyor",
        gorunmeyen.length === 0, gorunmeyen.map((p) => p.ad).join(", ") || "beşi de");

      await baglam.close();
    }
  }
}

await tarayici.close();

if (KOR_DENEME) {
  if (kusurlar.length) {
    console.log(`\n✓ Kör deneme: yapışkan çubuk YAKALANDI (${kusurlar.length} kusur). Denetim kör değil.`);
    process.exit(0);
  }
  console.error("\n✗ Kör deneme: yapışkan çubuk yakalanmadı — denetim bu hatayı görmüyor.");
  process.exit(3);
}

console.log(kusurlar.length
  ? `\n✗ ${kusurlar.length} kusur\n  ` + kusurlar.join("\n  ")
  : `\n✓ ${notlar.length} kontrol da yerinde: dekont, uyarı ve karar düğmeleri birbirini örtmüyor`);
process.exit(kusurlar.length ? 1 : 0);
