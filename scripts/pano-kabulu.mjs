/*
  ONAYLI TASARIM PANOSU — İŞLEVSEL KABUL (29.11.2026).

  Pano yerleşimi uygulanırken korunması istenen her şeyin yerinde
  olduğunu ölçer: arama, filtreler, CSV, toplu işlemler, müşteri
  detayları ve ödeme karar akışı. Salt okuma — karar vermiyor,
  yazmıyor; yazma akışı ayrı betikte.

  GENISLIK=1440|390 TEMA=light|dark node scripts/pano-kabulu.mjs
*/
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

/*
  AYARLAR HEM ORTAM DEĞİŞKENİ HEM BAYRAK (29.11.2026). Betik yalnızca
  ortam değişkeni okuyordu ve `--genislik=390 --tema=dark` ile
  çağrıldığında bayrakları SESSİZCE yok sayıp 1440/light koşuyordu:
  dört kombinasyonu koştuğumu sanırken aynı kombinasyonu dört kez
  koşmuş ve dördü de yeşil gelmişti. Tanımadığı bayrakta artık
  düşüyor — yanlış yeşil, kaçırılan kusurdan sinsidir.
*/
const bayrak = (ad) => {
  const e = process.argv.slice(2).find((x) => x.startsWith(`--${ad}=`));
  return e ? e.slice(ad.length + 3) : null;
};
const bilinmeyen = process.argv.slice(2).filter((x) => !/^--(genislik|tema|taban)=/.test(x));
if (bilinmeyen.length) {
  console.error(`Tanınmayan argüman: ${bilinmeyen.join(" ")}\nKullanım: node scripts/pano-kabulu.mjs [--genislik=1440|390] [--tema=light|dark] [--taban=<adres>]`);
  process.exit(2);
}
const TABAN = bayrak("taban") ?? process.env.TABAN ?? "http://localhost:3126";
const GENISLIK = Number(bayrak("genislik") ?? process.env.GENISLIK ?? 1440);
const TEMA = (bayrak("tema") ?? process.env.TEMA) === "dark" ? "dark" : "light";
const DOKUNMA = GENISLIK <= 860;
const MUSTERI = "kurum:11111111-1111-4111-8111-111111111111";
const ODEME = "odeme:bbbb0000-0000-4000-8000-000000000001";

const notlar = [], kusurlar = [];
const not = (ad, tamam, ayrinti = "") => {
  (tamam ? notlar : kusurlar).push(tamam ? ad : `${ad}${ayrinti ? ` — ${ayrinti}` : ""}`);
  console.log(`  ${tamam ? "✓" : "✗"} ${ad}${ayrinti ? `  ${ayrinti}` : ""}`);
};

const t = await chromium.launch({ args: ["--no-sandbox"] });
const c = await t.newContext({ viewport: { width: GENISLIK, height: DOKUNMA ? 844 : 900 }, hasTouch: DOKUNMA, isMobile: DOKUNMA, colorScheme: TEMA });
const p = await c.newPage();
const git = async (yol, bekle) => {
  await p.goto(TABAN + yol, { waitUntil: "domcontentloaded", timeout: 120000 });
  await p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), TEMA);
  if (bekle) await p.waitForSelector(bekle, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(900);
};

/* ── MÜŞTERİLER ──────────────────────────────────────────────── */
console.log("— Müşteriler —");
await git("/panel/platform/musteriler", ".kl-liste tbody tr");
const mu = await p.evaluate(() => {
  const g = (s) => [...document.querySelectorAll(s)];
  const gorunur = (e) => e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().height > 0;
  const bas = document.querySelector(".talep-bas");
  const arac = document.querySelector(".kl-arac");
  const sekme = document.querySelector(".kl-sekme");
  const y = (e) => (e ? Math.round(e.getBoundingClientRect().top) : null);
  return {
    baslik: document.querySelector(".talep-bas h1")?.textContent.trim(),
    istatistikDugmesi: gorunur(document.querySelector(".mu-istatistik")),
    serit: g(".kayit-serit").length,
    arama: gorunur(document.querySelector(".kl-arac .kb-arama")),
    filtreler: gorunur(document.querySelector(".kl-filtre-dugme")),
    yeniMusteri: g(".kl-arac-eylem button, .kl-arac-eylem a").map((e) => e.textContent.trim()),
    sutunlar: g(".kl-liste thead th").map((e) => e.textContent.trim()).filter(Boolean),
    sekmeler: g(".kl-sekme a").map((e) => e.textContent.replace(/\s+/g, " ").trim()),
    /* Panodaki sıra: başlık → araç çubuğu → sekmeler → tablo */
    sirali: y(bas) < y(arac) && y(arac) < y(sekme) && y(sekme) < y(document.querySelector(".kl-liste tbody")),
    csv: g("button, a").some((e) => /CSV indir/i.test(e.textContent ?? "")),
    secimKutusu: g('.kl-liste tbody input[type="checkbox"][name="secim"]').length,
    satirIcerik: (() => { const tr = document.querySelector(".kl-liste tbody tr"); return tr ? [...tr.querySelectorAll("td")].map((td) => td.textContent.replace(/\s+/g, " ").trim()).filter(Boolean) : []; })(),
  };
});
not("başlık panodaki gibi", mu.baslik === "Müşteriler", mu.baslik ?? "—");
not("İstatistikler başlığın yanında tek düğme", mu.istatistikDugmesi, String(mu.istatistikDugmesi));
not("özet şeridi yok (panoda yok)", mu.serit === 0, `${mu.serit} şerit`);
not("araç çubuğu: arama · Filtreler · Yeni müşteri", mu.arama && mu.filtreler && mu.yeniMusteri.some((x) => /Yeni müşteri/.test(x)), `${mu.yeniMusteri.join(" · ")}`);
not("sütunlar panodan", mu.sutunlar.join(" · ").includes("Ad / Unvan") && mu.sutunlar.includes("Tür") && mu.sutunlar.includes("Durum") && mu.sutunlar.includes("Oluşturma tarihi"), mu.sutunlar.join(" · "));
not("sekme rayı tablonun üstünde, araç çubuğunun altında", mu.sirali, String(mu.sirali));
not("tür sekmeleri sayılarıyla duruyor", mu.sekmeler.length >= 3, mu.sekmeler.join(" · "));
not("CSV indir korundu", mu.csv, String(mu.csv));
not("toplu seçim kutuları korundu", mu.secimKutusu > 0, `${mu.secimKutusu} kutu`);

/* Arama ve filtre gerçekten süzüyor mu. */
await git("/panel/platform/musteriler?ara=Akademi", ".kl-liste");
const arama = await p.evaluate(() => document.querySelectorAll(".kl-liste tbody tr").length);
not("arama süzüyor", arama >= 1 && arama < 5, `${arama} satır`);
await git("/panel/platform/musteriler?urun=arvolab&filtre=1", ".kl-liste");
const cip = await p.evaluate(() => [...document.querySelectorAll(".kl-cip")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
not("filtre çipi görünüyor", cip.length >= 1, cip.join(" | "));

/* Seçili müşteri paneli. */
await git(`/panel/platform/musteriler?secili=${MUSTERI}`, ".kl-panel");
const panel = await p.evaluate(() => {
  const el = document.querySelector(".kl-panel");
  const metin = el?.textContent ?? "";
  return {
    baslik: el?.querySelector(".kl-panel-bas h2")?.textContent.trim() ?? null,
    durum: Boolean(el?.querySelector(".kl-panel-durum")),
    sekmeler: [...(el?.querySelectorAll(".kl-panel-sekmeler a") ?? [])].map((a) => a.textContent.trim()),
    alanlar: [...(el?.querySelectorAll(".kl-panel-alanlar dt") ?? [])].map((d) => d.textContent.trim()),
    saglik: /Sağlık/.test(metin),
    kart: /Müşteri kartını aç/.test(metin),
  };
});
not("panel seçili müşteriyi gösteriyor", Boolean(panel.baslik), panel.baslik ?? "—");
not("panelde durum rozeti ve sekmeler", panel.durum && panel.sekmeler.length >= 3, panel.sekmeler.join(" · "));
not("listeden çıkan bilgi panelde (Sağlık)", panel.saglik, String(panel.saglik));
not("müşteri kartına erişim duruyor", panel.kart, String(panel.kart));

/* ── ÖDEME ONAYLARI ──────────────────────────────────────────── */
console.log("— Ödeme onayları —");
await git("/panel/platform/payments", ".kl-liste tbody tr");
const od = await p.evaluate(() => ({
  baslik: document.querySelector(".talep-bas h1")?.textContent.trim(),
  serit: document.querySelectorAll(".kayit-serit").length,
  sekmeler: [...document.querySelectorAll(".kl-sekme a")].map((a) => a.textContent.replace(/\s+/g, " ").trim()),
  sutunlar: [...document.querySelectorAll(".kl-liste thead th")].map((e) => e.textContent.trim()).filter(Boolean),
}));
not("başlık sade", od.baslik === "Ödeme onayları", od.baslik ?? "—");
not("özet şeridi yok (panoda yok)", od.serit === 0, `${od.serit} şerit`);
not("Bekleyen ve Sonuçlanan sekmeleri var", od.sekmeler.some((x) => /Bekleyen/.test(x)) && od.sekmeler.some((x) => /Sonuçlanan/.test(x)), od.sekmeler.join(" · "));
not("sütunlar panodan", ["Tarih", "Müşteri", "Tür", "Tutar"].every((x) => od.sutunlar.includes(x)), od.sutunlar.join(" · "));

await git(`/panel/platform/payments?suzgec=bekleyen&secili=${ODEME}`, ".kl-panel");
const karar = await p.evaluate(() => {
  const el = document.querySelector(".kl-panel");
  const y = (x) => (x ? Math.round(x.getBoundingClientRect().top + window.scrollY) : null);
  const dugmeler = [...el.querySelectorAll("button")].filter((b) => /onayla|reddet/i.test(b.textContent ?? ""));
  return {
    baslik: el.querySelector(".kl-panel-bas h2")?.textContent.trim() ?? null,
    rozet: el.querySelector(".kl-panel-durum")?.textContent.trim() ?? null,
    tutarHero: el.querySelector(".fn-tutar-hero")?.textContent.trim() ?? null,
    alanlar: [...el.querySelectorAll(".kl-panel-alanlar dt")].map((d) => d.textContent.trim()),
    dekontY: y([...el.querySelectorAll("a,em")].find((a) => /dekont/i.test(a.textContent ?? ""))?.closest("p")),
    tutarY: y(el.querySelector(".fn-tutar-hero")),
    uyariY: y(el.querySelector(".k-not")),
    ilkDugmeY: dugmeler.length ? Math.min(...dugmeler.map((b) => y(b))) : null,
    dugme: dugmeler.map((b) => b.textContent.trim()),
    geri: el.querySelector(".kl-geri")?.getAttribute("href") ?? null,
  };
});
not("panel başlığı \"Ödeme detayı\"", karar.baslik === "Ödeme detayı", karar.baslik ?? "—");
not("durum rozeti başlıkta", Boolean(karar.rozet), karar.rozet ?? "—");
not("tutar büyük punto ve para birimiyle", Boolean(karar.tutarHero) && /[₺$]|USD|TRY/.test(karar.tutarHero), karar.tutarHero ?? "—");
not("tutar/dekont/uyarı karar düğmelerinden ÖNCE",
  karar.ilkDugmeY != null && [karar.tutarY, karar.dekontY, karar.uyariY].filter((v) => v != null).every((v) => v < karar.ilkDugmeY),
  `tutar ${karar.tutarY} · dekont ${karar.dekontY} · uyarı ${karar.uyariY} · düğme ${karar.ilkDugmeY}`);
not("Reddet ve Onayla duruyor", karar.dugme.length >= 2, karar.dugme.join(" · "));
if (DOKUNMA) not("telefonda \"Listeye dön\" üstte", Boolean(karar.geri), karar.geri ?? "yok");

await c.close(); await t.close();
console.log(kusurlar.length ? `\n✗ ${GENISLIK}px/${TEMA}: ${kusurlar.length} kusur\n  ` + kusurlar.join("\n  ") : `\n✓ ${GENISLIK}px/${TEMA}: ${notlar.length} kontrol da yerinde`);
process.exit(kusurlar.length ? 1 : 0);
