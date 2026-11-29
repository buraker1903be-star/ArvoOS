/*
  SADELEŞTİRME KORUMA KABULÜ (29.11.2026).

  Sadeleştirme NEYİ TAŞIDIĞINI değil, NEYİ BOZMADIĞINI kanıtlamalı.
  Betik üç ekranda korunması istenen davranışları gerçek ekranda
  çalıştırıyor:

    Müşteriler  filtre değerleri adreste duruyor mu · bir çipi
                kaldırmak YALNIZCA onu kaldırıyor mu · CSV düğmesi
                erişilebilir mi · toplu seçim eylemleri açıyor mu
    Ürünler     dönem ve görünüm seçimi adrese yazılıyor mu (mevcut
                URL davranışı) · dönem menüsü dokununca açılıyor mu
    Fiyat       TRY ve USD ayrı hücre mi · taslak eylemleri
                (kutu/Kaydet/Geri al/Koda dön) erişilebilir mi ·
                toplu yayım onayı zorunlu mu

  SALT OKUNUR: hiçbir form gönderilmiyor, hiçbir kutuya yazılmıyor.
  Tıklanan tek şeyler gezinme bağlantıları ve menü açma.

  Kullanım: GENISLIK=390|1440 TEMA=light|dark node scripts/sadelestirme-kabulu.mjs
*/
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
const { chromium } = req("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const GENISLIK = Number(process.env.GENISLIK ?? 1440);
const TEMA = process.env.TEMA ?? "light";
const DOKUNMA = GENISLIK <= 500;

const kusurlar = [];
const notlar = [];
const not = (ad, tamam, ek = "") => {
  (tamam ? notlar : kusurlar).push(`${ad}${ek ? ` — ${ek}` : ""}`);
  console.log(`  ${tamam ? "✓" : "✗"} ${ad}${ek ? `  ${ek}` : ""}`);
};

const t = await chromium.launch({ args: ["--no-sandbox"] });
const c = await t.newContext({
  viewport: { width: GENISLIK, height: GENISLIK <= 500 ? 844 : 1000 },
  hasTouch: DOKUNMA, isMobile: DOKUNMA, colorScheme: TEMA,
});
const p = await c.newPage();
const tema = async () => p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), TEMA);

console.log(`\n═══ ${GENISLIK} px · ${TEMA} ═══`);

/* ── MÜŞTERİLER ─────────────────────────────────────────────── */
console.log("— Müşteriler —");
const SUZGECLI = "/panel/platform/musteriler?filtre=1&urun=arvolab&etkinlik=sessiz";
await p.goto(TABAN + SUZGECLI, { waitUntil: "domcontentloaded", timeout: 120000 });
await tema();
await p.waitForSelector(".kayit-serit", { timeout: 60000 });
await p.waitForTimeout(900);

const secilenler = await p.evaluate(() =>
  [...document.querySelectorAll(".kl-filtre-govde .kb-secici-deger")].map((e) => e.textContent.trim()));
not("filtre değerleri seçicilerde duruyor", secilenler.some((x) => /ArvoLab/.test(x)) && secilenler.some((x) => /Sessiz/.test(x)), secilenler.join(" | "));

const cipler = await p.evaluate(() => [...document.querySelectorAll(".kl-cip")].map((e) => e.textContent.replace(/\s+/g, " ").trim()));
not("etkin filtre çipleri var", cipler.length === 2, `${cipler.length}: ${cipler.join(" · ")}`);

/* TEK TEK KALDIRMA: bir çipe basınca yalnızca o süzgeç düşmeli. */
const ilkCip = p.locator(".kl-cip").first();
await ilkCip.click();
await p.waitForTimeout(900);
const adres = new URL(p.url());
not("bir çipi kaldırmak yalnızca onu kaldırdı",
  !adres.searchParams.get("urun") && adres.searchParams.get("etkinlik") === "sessiz",
  `urun=${adres.searchParams.get("urun") ?? "—"} etkinlik=${adres.searchParams.get("etkinlik") ?? "—"}`);

/*
  TOPLU İŞLEM SÜZGEÇ KUTUSU KAPALIYKEN sınanıyor — ekranın olağan
  hâli bu. Kutu AÇIKKEN 390 px'te seçim kutusu sayfanın sonunda
  kalıyor ve sabit alt çubuğun altına giriyor: ekranda görünüyor
  (y=804) ama tıklanmıyor. Bu MEVCUT bir kusur, sadeleştirmeden
  gelmiyor — belge yüksekliği iki sürümde de 914 px ve kök neden
  `main.plt`'nin sabit yüksekliği (ch 772 / sh 842), dock 781–844.
  Ayrı ele alınması için PR'da bildirildi; burada kapsamı dışında
  tutmak yerine ÖLÇÜLÜP yazılıyor (aşağıda).
*/
await p.goto(TABAN + "/panel/platform/musteriler", { waitUntil: "domcontentloaded", timeout: 120000 });
await tema();
await p.waitForSelector(".mu-toplu", { timeout: 60000 });
await p.waitForTimeout(700);
const csv = p.locator(".mu-toplu button", { hasText: "CSV indir" }).first();
const csvKutu = (await csv.count()) ? await csv.boundingBox() : null;
not("CSV indir erişilebilir", Boolean(csvKutu && csvKutu.width > 2 && csvKutu.height >= (DOKUNMA ? 44 : 40)),
  csvKutu ? `${Math.round(csvKutu.width)}×${Math.round(csvKutu.height)}` : "yok");

/* TOPLU İŞLEM: seçim yapınca seçime bağlı eylemler beliriyor. */
const hepsi = p.locator('.mu-toplu-hepsi input[type="checkbox"]').first();
/* HATA YUTULMUYOR: `.catch(() => {})` ile sessizce geçilince seçim hiç
   yapılmıyor ve betik bunu "eylemler açılmadı" diye bildiriyordu —
   ekranda kusur yokken. */
let secimHatasi = null;
await hepsi.check({ timeout: 10000 }).catch((h) => { secimHatasi = h.message.split("\n")[0].slice(0, 90); });
await p.waitForTimeout(700);
if (secimHatasi) not("toplu seçim kutusu işaretlenebiliyor", false, secimHatasi);
const eylemler = await p.evaluate(() => [...document.querySelectorAll(".mu-toplu button")].map((b) => b.textContent.trim()));
not("toplu seçim eylemleri açıyor", eylemler.some((x) => /Hatırlatma/.test(x)) && eylemler.some((x) => /Duyuru/.test(x)), eylemler.join(" · "));

/* MEVCUT KUSURUN ÖLÇÜSÜ: süzgeç kutusu açıkken seçim kutusu dock'un altında mı. */
if (DOKUNMA) {
  await p.goto(TABAN + SUZGECLI, { waitUntil: "domcontentloaded", timeout: 120000 });
  await tema();
  await p.waitForSelector(".mu-toplu", { timeout: 60000 });
  await p.waitForTimeout(800);
  await p.evaluate(() => window.scrollTo(0, 99999));
  await p.waitForTimeout(400);
  const o = await p.evaluate(() => {
    const e = document.querySelector('.mu-toplu-hepsi input[type="checkbox"]');
    const d = document.querySelector(".os-dock");
    const k = e?.getBoundingClientRect(); const dk = d?.getBoundingClientRect();
    return { kutuY: k ? Math.round(k.y) : null, dockUst: dk ? Math.round(dk.top) : null, altinda: Boolean(k && dk && k.y + k.height > dk.top) };
  });
  console.log(`  · (mevcut kusur) süzgeç AÇIKKEN seçim kutusu y=${o.kutuY}, dock üstü ${o.dockUst} → dock altında: ${o.altinda}`);
}

/* ── ÜRÜNLER ────────────────────────────────────────────────── */
console.log("— Ürünler —");
await p.goto(`${TABAN}/panel/platform/urunler`, { waitUntil: "domcontentloaded", timeout: 120000 });
await tema();
await p.waitForSelector(".urun-arac", { timeout: 60000 });
await p.waitForTimeout(900);

const ozet = p.locator("details.kds-donem summary").first();
await (DOKUNMA ? ozet.tap() : ozet.click());
await p.waitForTimeout(500);
const menu = await p.evaluate(() => {
  const d = document.querySelector("details.kds-donem");
  const l = d?.querySelector(".os-menu-list");
  const r = l?.getBoundingClientRect();
  return {
    acik: Boolean(d?.hasAttribute("open")),
    girdi: l ? [...l.querySelectorAll("a")].map((a) => ({ ad: a.textContent.trim(), href: a.getAttribute("href") })) : [],
    /* Panelin ekranın İÇİNDE olup olmadığı. Açılmış olması yetmiyor. */
    sol: r ? Math.round(r.left) : null, sag: r ? Math.round(r.right) : null, gen: window.innerWidth,
  };
});
not("dönem menüsü açıldı", menu.acik && menu.girdi.length >= 2, `${menu.girdi.length} girdi`);
/*
  AÇILDI ≠ OKUNABİLİR (29.11.2026). Bu denetim önce yalnızca `open`
  ve href'lere bakıyordu; 390 px'te menü AÇILIYOR ama paneli
  `right:0` yüzünden x=−105'ten başlıyor, yani 105 pikseli ekranın
  dışında kalıyordu ve etiketler görünmüyordu. Denetim yeşil, ekran
  boş. Konum da ölçülüyor.
*/
not("dönem menüsü ekranın İÇİNDE",
  menu.sol !== null && menu.sol >= 0 && menu.sag <= menu.gen,
  `panel ${menu.sol}…${menu.sag} / ${menu.gen}px`);
not("dönem seçimi ADRESE yazılıyor (mevcut URL davranışı)",
  menu.girdi.every((g) => /[?&]donem=/.test(g.href || "") || g.href === "/panel/platform/urunler"),
  menu.girdi.map((g) => g.href).join(" | "));

const sekmeler = await p.evaluate(() => [...document.querySelectorAll(".urun-arac .ek-segment a")].map((a) => ({ ad: a.textContent.trim(), href: a.getAttribute("href"), etkin: a.classList.contains("is-active") })));
not("görünüm sekmeleri adres tabanlı", sekmeler.length === 2 && sekmeler.some((s) => /gorunum=moduller/.test(s.href || "")), sekmeler.map((s) => `${s.ad}${s.etkin ? "*" : ""}`).join(" · "));

/* Seçim gerçekten uygulanıyor mu: dönem adresiyle aç ve etikete bak. */
await p.goto(`${TABAN}/panel/platform/urunler?donem=90g`, { waitUntil: "domcontentloaded", timeout: 120000 });
await tema();
await p.waitForTimeout(900);
const etiket = await p.evaluate(() => document.querySelector("details.kds-donem summary")?.textContent.trim() ?? "");
not("adresteki dönem seçime yansıyor", /90/.test(etiket), `etiket: ${etiket}`);

/* ── FİYAT BASAMAKLARI ──────────────────────────────────────── */
console.log("— ArvoLab · Fiyat basamakları —");
await p.goto(`${TABAN}/panel/platform/urunler/arvolab?bolum=fiyat`, { waitUntil: "domcontentloaded", timeout: 120000 });
await tema();
await p.waitForSelector(".plt-fiyat-tablo", { timeout: 60000 });
await p.waitForTimeout(1100);

const fiyat = await p.evaluate(() => {
  const birimler = [...document.querySelectorAll(".plt-fiyat-birim")].map((e) => e.textContent.trim());
  const satir = document.querySelector(".plt-fiyat-tablo tbody tr");
  const hucreler = satir ? [...satir.querySelectorAll("td.crm-col-amount")] : [];
  const gorunur = (e) => { const k = e.getBoundingClientRect(); return k.width > 2 && k.height > 2; };
  return {
    birimler: [...new Set(birimler)],
    hucreAdet: hucreler.length,
    /* Her hücre KENDİ kutusunu ve Kaydet'ini taşıyor mu. */
    hucreBasinaKutu: hucreler.map((h) => h.querySelectorAll("input[name='tutar']").length),
    kutuGorunur: [...document.querySelectorAll("input[name='tutar']")].filter(gorunur).length,
    kaydetGorunur: [...document.querySelectorAll("button")].filter((b) => /^Kaydet$/.test(b.textContent.trim()) && gorunur(b)).length,
    geriAl: [...document.querySelectorAll("button")].filter((b) => /^Geri al$/.test(b.textContent.trim()) && gorunur(b)).length,
    kodaDon: [...document.querySelectorAll("button")].filter((b) => /^Koda dön$/.test(b.textContent.trim()) && gorunur(b)).length,
    taslakRozeti: document.querySelectorAll('.plt-fiyat-rozet[data-tone="warning"]').length,
    /*
      İKİ ONAY KUTUSU VAR ve ikisi ayrı şeyi soruyor:
        kapsam-onayi → HER ZAMAN, "bu kapsamı yayımlıyorum"
        onay         → YALNIZCA uyarı varken, "uyarıları okudum"
      İlk ölçümüm yalnızca `onay`a bakıyordu ve uyarısız tohumda
      "onay 0" deyip kusur bildirdi; oysa her zaman duran kutu
      ötekiydi. Betiğin kusuruydu, ekranın değil.
    */
    kapsamOnayi: document.querySelectorAll('input[name="kapsam-onayi"]').length,
    kapsamOnayiZorunlu: [...document.querySelectorAll('input[name="kapsam-onayi"]')].every((e) => e.required),
    uyariSayisi: document.querySelectorAll(".plt-fiyat-uyari, [data-uyari]").length,
    onayKutusu: document.querySelectorAll('input[name="onay"]').length,
    onayZorunlu: [...document.querySelectorAll('input[name="onay"]')].every((e) => e.required),
    kapsamAlani: document.querySelectorAll('input[name="kapsam"]').length,
    yayimDugmesi: [...document.querySelectorAll("button")].filter((b) => /değişikliği yayımla/.test(b.textContent)).length,
  };
});
not("TRY ve USD ayrı hücrelerde", fiyat.birimler.includes("TRY") && fiyat.birimler.includes("USD") && fiyat.hucreAdet === 2, fiyat.birimler.join(" · "));
not("her birim kendi tutar kutusunu taşıyor", fiyat.hucreBasinaKutu.every((n) => n === 1), JSON.stringify(fiyat.hucreBasinaKutu));
not("taslak eylemleri erişilebilir", fiyat.kutuGorunur > 0 && fiyat.kaydetGorunur > 0, `kutu ${fiyat.kutuGorunur} · Kaydet ${fiyat.kaydetGorunur} · Geri al ${fiyat.geriAl} · Koda dön ${fiyat.kodaDon}`);
not("bekleyen taslak rozetle görünüyor", fiyat.taslakRozeti > 0, `${fiyat.taslakRozeti} rozet`);
not("toplu yayım onayı zorunlu (kapsam-onayi)",
  fiyat.kapsamOnayi > 0 && fiyat.kapsamOnayiZorunlu && fiyat.kapsamAlani > 0 && fiyat.yayimDugmesi > 0,
  `kapsam-onayi ${fiyat.kapsamOnayi} (zorunlu: ${fiyat.kapsamOnayiZorunlu}) · kapsam imzası ${fiyat.kapsamAlani} · yayım düğmesi ${fiyat.yayimDugmesi}`);
/* Uyarı onayı KOŞULLU: uyarı varsa olmalı ve zorunlu olmalı, yoksa hiç çizilmemeli. */
not("uyarı onayı kuralı", fiyat.onayKutusu === 0 || fiyat.onayZorunlu,
  fiyat.onayKutusu ? `uyarı var: onay kutusu zorunlu (${fiyat.onayZorunlu})` : "uyarı yok: onay kutusu çizilmiyor (beklenen)");

/* ── TELEFON ÖZETİ: İKİ KUTU, AYRI BİRİM, PANELE YOL ────────
   29.11.2026 turu. Şerit telefonda iki karar sayısı taşıyor;
   "Kullanımda" ve toplam kurum sağdaki İstatistikler panelinde.
   O panel 860 px altında `display:none` olduğu için taşımanın
   şartı görünür bir YOL: yoksa bilgi taşınmış değil kaybolmuş
   olur. Üç kuralın üçü de burada ölçülüyor. */
console.log("— Müşteriler telefon özeti —");
await p.goto(`${TABAN}/panel/platform/musteriler?urun=arvolab&etkinlik=sessiz`, { waitUntil: "domcontentloaded", timeout: 120000 });
await tema();
await p.waitForSelector(".kl-liste tbody tr", { timeout: 60000 });
await p.waitForTimeout(900);
const ozetDurumu = await p.evaluate(() => {
  const yol = document.querySelector(".kl-ozet-yolu");
  const yr = yol?.getBoundingClientRect();
  return {
    kutular: [...document.querySelectorAll(".kayit-serit dl > div dt")].map((e) => e.textContent.trim()),
    birimSatiri: [...document.querySelectorAll(".kayit-serit .serit-birim")].map((e) => e.textContent.trim()),
    yolGorunur: Boolean(yol) && getComputedStyle(yol).display !== "none" && (yr?.height ?? 0) > 0,
    yolYuksekligi: Math.round(yr?.height ?? 0),
    panelGorunur: getComputedStyle(document.querySelector(".kl-panel")).display !== "none",
  };
});
not("şeritte yalnızca iki karar sayısı", ozetDurumu.kutular.length === 2 && ozetDurumu.kutular.includes("Beklenen aylık") && ozetDurumu.kutular.includes("Dikkat gerektiren"), ozetDurumu.kutular.join(" · "));
not("TRY ve USD ayrı satırlarda", ozetDurumu.birimSatiri.length === 2 && /₺/.test(ozetDurumu.birimSatiri[0]) && /USD/.test(ozetDurumu.birimSatiri[1]), ozetDurumu.birimSatiri.join(" | "));
/* Geniş ekranda panel zaten yanda; yol yalnızca telefonda gerekli. */
if (GENISLIK <= 860) {
  not("telefonda İstatistikler yolu görünür ve dokunulabilir", ozetDurumu.yolGorunur && ozetDurumu.yolYuksekligi >= 40, `${ozetDurumu.yolYuksekligi}px`);
  await p.locator(".kl-ozet-yolu").first().click();
  await p.waitForLoadState("domcontentloaded");
  await p.waitForTimeout(900);
  const acik = await p.evaluate(() => {
    const panel = document.querySelector(".kl-panel");
    const metin = panel?.textContent ?? "";
    return {
      adres: location.search,
      panel: panel ? getComputedStyle(panel).display !== "none" : false,
      kullanimda: /Kullanımda/.test(metin), kurumdan: /kurumdan/.test(metin),
      geri: document.querySelector(".kl-geri")?.getAttribute("href") ?? null,
    };
  });
  not("yol paneli açıyor ve Kullanımda orada", acik.panel && acik.kullanimda && acik.kurumdan && /ozet=1/.test(acik.adres), `${acik.adres} · Kullanımda ${acik.kullanimda} · kurumdan ${acik.kurumdan}`);
  /* Dönüş süzgeçleri KORUMALI: panele gidip gelmek filtreyi düşürmemeli. */
  not("geri dönüş süzgeçleri koruyor", /urun=arvolab/.test(acik.geri ?? "") && /etkinlik=sessiz/.test(acik.geri ?? "") && !/ozet=/.test(acik.geri ?? ""), acik.geri ?? "geri bağlantısı yok");
} else {
  not("geniş ekranda panel zaten yanda, yol gizli", !ozetDurumu.yolGorunur && ozetDurumu.panelGorunur, `yol ${ozetDurumu.yolGorunur} · panel ${ozetDurumu.panelGorunur}`);
  const kirilim = await p.evaluate(() => /Kullanımda/.test(document.querySelector(".kl-panel")?.textContent ?? "") && /kurumdan/.test(document.querySelector(".kl-panel")?.textContent ?? ""));
  not("Kullanımda ve toplam kurum panelde", kirilim, String(kirilim));
}

/* ── HER AÇILIR MENÜ EKRANIN İÇİNDE ──────────────────────────
   Tek tek menü kovalamak yerine SÜPÜRME. Sebebi iki kez yaşandı ve
   ikisi de aynı kök: `.os-menu-list` `right:0` ile tetikleyicisinin
   sağ kenarına yaslanıyor; tetikleyici sola gelince panel ekranın
   dışına çıkıyor. Önce dönem seçicisinde (x=−105), sonra Ürünler'in
   "⋯" menüsünde (x=−53) — ikincisini bu turun düzen değişikliği
   getirdi. Menü AÇILIYOR, konsolda hata yok, panel boş görünüyor:
   yani hiçbir denetim bağırmıyor. Artık üç ekrandaki her görünür
   menü açılıp konumu ölçülüyor. */
console.log("— Açılır menüler —");
const tasanlar = [];
for (const rota of ["/panel/platform/musteriler", "/panel/platform/urunler", "/panel/platform/fiyatlar?urun=arvolab"]) {
  await p.goto(TABAN + rota, { waitUntil: "domcontentloaded", timeout: 120000 });
  await tema();
  await p.waitForTimeout(1200);
  const menuler = p.locator("details.os-menu");
  for (let i = 0; i < (await menuler.count()); i++) {
    const d = menuler.nth(i);
    const ozetim = d.locator("summary").first();
    if (!(await ozetim.isVisible().catch(() => false))) continue;
    await (DOKUNMA ? ozetim.tap() : ozetim.click());
    await p.waitForTimeout(350);
    const yer = await d.evaluate((el, gen) => {
      const l = el.querySelector(".os-menu-list");
      if (!l) return null;
      const r = l.getBoundingClientRect();
      return { ad: (el.querySelector("summary")?.textContent || "⋯").trim().slice(0, 18), sol: Math.round(r.left), sag: Math.round(r.right), ic: r.left >= 0 && r.right <= gen };
    }, GENISLIK);
    if (yer && !yer.ic) tasanlar.push(`${rota} · ${yer.ad}: ${yer.sol}…${yer.sag}`);
    await ozetim.click().catch(() => {});
    await p.waitForTimeout(150);
  }
}
not("açılır menülerin hepsi ekranın içinde", tasanlar.length === 0, tasanlar.length ? tasanlar.join(" | ") : "taşan yok");

await c.close(); await t.close();
console.log(kusurlar.length ? `\n✗ ${GENISLIK}px/${TEMA}: ${kusurlar.length} kusur\n  ` + kusurlar.join("\n  ") : `\n✓ ${GENISLIK}px/${TEMA}: ${notlar.length} koruma da yerinde`);
process.exit(kusurlar.length ? 1 : 0);
