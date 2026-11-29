/*
  FİNANS · DESTEK · AYARLAR KABULÜ (29.11.2026).

  Sadeleştirmenin neyi BOZMADIĞINI ve bu turun kurallarının
  gerçekten yürürlükte olduğunu ölçer. Salt okuma: hiçbir karar
  verilmiyor, hiçbir yetki değiştirilmiyor — yazma akışları ayrı
  betikte (fda-yazma.mjs), çünkü onlar veriyi değiştiriyor.

  Önizleme:
    ARVOOS_ONIZLEME_UZUN_TUTAR=1 ARVOOS_ONIZLEME_FDA=1 npm run onizleme:db

  GENISLIK=1440|390 TEMA=light|dark node scripts/fda-kabulu.mjs
*/
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
const GENISLIK = Number(process.env.GENISLIK ?? 1440);
const TEMA = process.env.TEMA === "dark" ? "dark" : "light";
const DOKUNMA = GENISLIK <= 860;
const YUKSEKLIK = DOKUNMA ? 844 : 900;

const notlar = [];
const kusurlar = [];
const not = (ad, tamam, ayrinti = "") => {
  (tamam ? notlar : kusurlar).push(tamam ? ad : `${ad}${ayrinti ? ` — ${ayrinti}` : ""}`);
  console.log(`  ${tamam ? "✓" : "✗"} ${ad}${ayrinti ? `  ${ayrinti}` : ""}`);
};

const t = await chromium.launch({ args: ["--no-sandbox"] });
const c = await t.newContext({ viewport: { width: GENISLIK, height: YUKSEKLIK }, hasTouch: DOKUNMA, isMobile: DOKUNMA, colorScheme: TEMA });
const p = await c.newPage();
const tema = () => p.evaluate((x) => document.documentElement.setAttribute("data-theme", x), TEMA);
const git = async (yol, bekle) => {
  await p.goto(TABAN + yol, { waitUntil: "domcontentloaded", timeout: 120000 });
  await tema();
  if (bekle) await p.waitForSelector(bekle, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(900);
};

/* ── TAHSİLATLAR ─────────────────────────────────────────────── */
console.log("— Tahsilatlar —");
await git("/panel/platform/tahsilat", ".kayit-serit");
const tah = await p.evaluate(() => {
  const g = (s) => [...document.querySelectorAll(s)];
  const gorunur = (e) => e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().height > 0;
  return {
    seritKutu: g(".kayit-serit dl > div dt").map((e) => e.textContent.trim()),
    birim: g(".kayit-serit .serit-birim").map((e) => e.textContent.trim()),
    bekleyen: g(".fn-bekleyen a").map((a) => ({ metin: a.textContent.replace(/\s+/g, " ").trim(), href: a.getAttribute("href"), gorunur: gorunur(a), h: Math.round(a.getBoundingClientRect().height) })),
    kanal: g(".ek-segment a").map((a) => ({ ad: a.textContent.replace(/\s+/g, " ").trim(), href: a.getAttribute("href") })),
    menu: g("details.talep-menu .os-menu-item").map((a) => a.textContent.trim()),
    grafik: (() => { const el = document.querySelector(".fn-grafik-yuva"); return el ? { var: true, baslik: el.textContent.replace(/\s+/g, " ").trim().slice(0, 40) } : { var: false }; })(),
    kartUst: Math.round(document.querySelector(".talep-bilgi")?.getBoundingClientRect().top ?? -1),
    kartYuksekligi: Math.round(document.querySelector(".talep-bilgi")?.getBoundingClientRect().height ?? 0),
    grafikUst: Math.round(document.querySelector(".fn-grafik-yuva")?.getBoundingClientRect().top ?? -1),
  };
});
not("şeritte yalnızca iki para kutusu", tah.seritKutu.length === 2 && tah.seritKutu.includes("Bu ay tahsil edilen") && tah.seritKutu.includes("Tüm zamanlar"), tah.seritKutu.join(" · "));
not("TRY ve USD ayrı satırlarda", tah.birim.length >= 2 && tah.birim.some((x) => /₺/.test(x)) && tah.birim.some((x) => /USD/.test(x)), tah.birim.join(" | "));
not("bekleyen iş satırı görünür ve Ödeme onaylarına gidiyor",
  tah.bekleyen.length === 2 && tah.bekleyen.every((b) => b.gorunur && /payments/.test(b.href ?? "")),
  tah.bekleyen.map((b) => `${b.metin} → ${b.href}`).join(" | "));
not("kanal süzgeci adreste", tah.kanal.length >= 4 && tah.kanal.some((k) => /kanal=havale/.test(k.href ?? "")), tah.kanal.map((k) => k.ad).join(" · "));
not("öteki kanallar ve ekranlar ⋯ menüsünde", tah.menu.length >= 5 && tah.menu.includes("Ödeme onayları"), tah.menu.join(" · "));
not("aylık grafik ve dönem cümlesi duruyor", tah.grafik.var && /Son 12 ay/.test(tah.grafik.baslik), tah.grafik.baslik ?? "yok");
/*
  GRAFİK HER GENİŞLİKTE LİSTENİN ALTINDA (29.11.2026, düzeltme).

  İlk sürüm bunu telefonda CSS `order` ile yapıyor, geniş ekranda
  grafiği üstte bırakıyordu. Ölçüm reddetti: `order` görsel sırayı
  değiştiriyor ama DOM sırasını değiştirmiyor, yani odak ve okuma
  sırası ayrışıyordu — grafikteki 26 odaklanabilir öğe (her ay bir
  çubuk) listenin ÖNÜNE düşüyordu ve listeye 29. Tab durağında
  ulaşılıyordu. İki ayrı sıra tutmanın tek yolu ya bu ayrışma ya da
  içeriği iki kez çizmekti (ekran okuyucuya iki grafik). Sıra artık
  DOM'da ve üç sıra da (görsel, okuma, odak) aynı.
*/
not("grafik listenin ALTINDA (iki genişlikte de)", tah.grafikUst > tah.kartUst, `kart ${tah.kartUst} · grafik ${tah.grafikUst}`);
not("liste kartı kırpılmıyor", tah.kartYuksekligi >= 120, `${tah.kartYuksekligi}px`);

/* ── ÖDEME ONAYLARI ──────────────────────────────────────────── */
console.log("— Ödeme onayları —");
await git("/panel/platform/payments", ".kl-liste tbody tr");
const od = await p.evaluate(() => ({
  seritKutu: [...document.querySelectorAll(".kayit-serit dl > div dt")].map((e) => e.textContent.trim()),
  birim: [...document.querySelectorAll(".kayit-serit .serit-birim")].map((e) => e.textContent.trim()),
  sekme: [...document.querySelectorAll(".ek-segment a")].map((a) => ({ ad: a.textContent.replace(/\s+/g, " ").trim(), href: a.getAttribute("href") })),
  satir: document.querySelectorAll(".kl-liste tbody tr").length,
}));
not("şeritte iki karar sayısı", od.seritKutu.length === 2, od.seritKutu.join(" · "));
not("durum sekmeleri ve süzgeç adreste", od.sekme.length === 4 && od.sekme.some((x) => /suzgec=bekleyen/.test(x.href ?? "")), od.sekme.map((x) => x.ad).join(" · "));

/*
  KARAR BİLGİSİ DÜĞMELERDEN ÖNCE — kural.

  Kayda ADRESTEN gidiliyor, tıklayarak değil: 390 px'te tablo hücresi
  gizli (satırlar MobilSatir'a dönüyor) ve tıklama hedefi iki
  genişlikte farklı bir düğüm. Seçim zaten adreste tutuluyor, yani
  bu gerçek yolun kendisi — iki genişlikte de aynı şeyi ölçüyoruz.
*/
const odemeHref = await p.evaluate(() => document.querySelector(".kl-liste tbody tr a[href*='secili=']")?.getAttribute("href") ?? null);
if (!odemeHref) { console.log("  ✗ listede seçilebilir bildirim yok"); process.exit(1); }
await git(odemeHref, ".kl-panel");
await p.waitForTimeout(600);
const karar = await p.evaluate(() => {
  const panel = document.querySelector(".kl-panel");
  if (!panel) return null;
  const y = (el) => (el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null);
  const metin = panel.textContent ?? "";
  const alanlar = panel.querySelector(".kl-panel-alanlar");
  const dekont = [...panel.querySelectorAll("a")].find((a) => /dekont/i.test(a.textContent ?? ""));
  const uyari = panel.querySelector(".k-not[data-ton='tehlike'], .k-not");
  const dugmeler = [...panel.querySelectorAll("button")].filter((b) => /onayla|reddet/i.test(b.textContent ?? ""));
  return {
    tutarYazili: /TRY|USD|₺/.test(alanlar?.textContent ?? ""),
    alanlarY: y(alanlar), dekontY: y(dekont), uyariY: y(uyari),
    ilkDugmeY: dugmeler.length ? Math.min(...dugmeler.map((b) => y(b))) : null,
    dugme: dugmeler.map((b) => b.textContent.trim()),
    paraBirimi: /TRY|USD/.test(metin),
  };
});
not("karar panelinde tutar ve para birimi yazılı", Boolean(karar?.tutarYazili), String(karar?.tutarYazili));
not("tutar/dekont/uyarı karar düğmelerinden ÖNCE",
  karar?.ilkDugmeY != null && [karar.alanlarY, karar.dekontY, karar.uyariY].filter((v) => v != null).every((v) => v < karar.ilkDugmeY),
  `alanlar ${karar?.alanlarY} · dekont ${karar?.dekontY} · uyarı ${karar?.uyariY} · ilk düğme ${karar?.ilkDugmeY}`);
not("onay ve ret düğmeleri duruyor", (karar?.dugme.length ?? 0) >= 2, (karar?.dugme ?? []).join(" · "));

/* ── SÖZLEŞME ONAYLARI ───────────────────────────────────────── */
console.log("— Sözleşme onayları —");
await git("/panel/platform/sozlesmeler", ".kayit-serit");
const sz = await p.evaluate(() => ({
  seritKutu: [...document.querySelectorAll(".kayit-serit dl > div dt")].map((e) => e.textContent.trim()),
  satir: document.querySelectorAll(".kl-liste tbody tr").length,
  istatistik: /Onaylandı/.test(document.querySelector(".kl-panel")?.textContent ?? "") && /Reddedildi/.test(document.querySelector(".kl-panel")?.textContent ?? ""),
}));
not("şeritte kuyruk sayısı ve bekleyen tutar", sz.seritKutu.length === 2 && sz.seritKutu.includes("Onay bekliyor"), sz.seritKutu.join(" · "));
not("Onaylandı/Reddedildi İstatistikler panelinde", sz.istatistik, String(sz.istatistik));

/* ── DESTEK ──────────────────────────────────────────────────── */
console.log("— Destek —");
await git("/panel/platform/destek", ".kl-liste tbody tr");
const ds = await p.evaluate(() => ({
  seritKutu: [...document.querySelectorAll(".kayit-serit dl > div dt")].map((e) => e.textContent.trim()),
  sekme: [...document.querySelectorAll(".ek-segment a")].map((a) => ({ ad: a.textContent.replace(/\s+/g, " ").trim(), href: a.getAttribute("href") })),
  basYuksekligi: Math.round(document.querySelector(".talep-bas")?.getBoundingClientRect().height ?? 0),
  istatistik: /İlk yanıt|24 saatte yanıt/.test(document.querySelector(".kl-panel")?.textContent ?? ""),
}));
not("şeritte sıra bizde olan iki sayı", ds.seritKutu.length === 2 && ds.seritKutu.includes("Yanıt bekleyen"), ds.seritKutu.join(" · "));
not("kuyruk sekmeleri ve sayıları duruyor", ds.sekme.length >= 3 && ds.sekme.some((x) => /durum=/.test(x.href ?? "")), ds.sekme.map((x) => x.ad).join(" · "));
not("yanıt hızı ölçümleri İstatistikler panelinde", ds.istatistik, String(ds.istatistik));

/* Konuşma: yanıt kutusu ve durum formu. Adresten, yukarıdaki gerekçeyle. */
const talepHref = await p.evaluate(() => document.querySelector(".kl-liste tbody tr a[href*='secili=']")?.getAttribute("href") ?? null);
if (!talepHref) { console.log("  ✗ listede seçilebilir talep yok"); process.exit(1); }
await git(talepHref, ".kl-panel");
await p.waitForTimeout(600);
const gor = await p.evaluate(() => {
  const panel = document.querySelector(".kl-panel");
  const metin = panel?.textContent ?? "";
  return {
    yanitKutusu: Boolean(panel?.querySelector("textarea, .destek-yanit textarea, input[name='body']")),
    gonder: [...(panel?.querySelectorAll("button") ?? [])].some((b) => /gönder/i.test(b.textContent ?? "")),
    durumFormu: Boolean(panel?.querySelector("form.destek-durum")),
    kuralTam: /Müşteri bekleniyor/.test(metin) && /kuyruğa döner/.test(metin),
    geri: panel?.querySelector(".kl-geri")?.getAttribute("href") ?? null,
  };
});
not("yanıt kutusu ve gönder düğmesi duruyor", gor.yanitKutusu && gor.gonder, `kutu ${gor.yanitKutusu} · gönder ${gor.gonder}`);
not("durum değiştirme formu duruyor", gor.durumFormu, String(gor.durumFormu));
not("kuralın İKİ cümlesi de yanıt kutusunda", gor.kuralTam, String(gor.kuralTam));

/* ── AYARLAR ─────────────────────────────────────────────────── */
console.log("— Ayarlar —");
await git("/panel/platform/ayarlar?bolum=yetkiler", ".ek-segment");
const ay = await p.evaluate(() => {
  const acici = document.querySelector(".sy-yetki-duzen .sy-alan-duzen > summary");
  const r = acici?.getBoundingClientRect();
  return {
    serit: document.querySelectorAll(".kayit-serit dl > div").length,
    sekme: [...document.querySelectorAll(".ek-segment a")].map((a) => a.textContent.replace(/\s+/g, " ").trim()),
    durumSatiri: document.querySelector(".sy-bolum-durum")?.textContent.trim() ?? null,
    aciciGorunur: Boolean(acici) && getComputedStyle(acici).display !== "none" && (r?.height ?? 0) > 0,
    aciciYuksekligi: Math.round(r?.height ?? 0),
  };
});
not("özet şeridi kalktı", ay.serit === 0, `${ay.serit} kutu`);
not("sekmeler sayıyı taşıyor", ay.sekme.length === 3 && ay.sekme.every((x) => /\d/.test(x)), ay.sekme.join(" · "));
not("bölümün durum satırı var", Boolean(ay.durumSatiri), ay.durumSatiri ?? "yok");
not("yetki düzenleme açıcısı erişilebilir", ay.aciciGorunur && ay.aciciYuksekligi >= 40, `${ay.aciciYuksekligi}px`);
if (ay.aciciGorunur) {
  await p.locator(".sy-yetki-duzen .sy-alan-duzen > summary").first().click();
  await p.waitForTimeout(500);
  const kaydet = await p.evaluate(() => {
    const b = document.querySelector(".sy-alan-formu button");
    if (!b) return null; const r = b.getBoundingClientRect();
    const dock = document.querySelector(".os-dock")?.getBoundingClientRect().top ?? window.innerHeight;
    return { h: Math.round(r.height), w: Math.round(r.width), dockUstunde: r.bottom <= dock || dock === 0, alan: document.querySelectorAll(".sy-alan-formu input[name='alan']").length };
  });
  not("Kaydet dokunulabilir ve dock'un üstünde", Boolean(kaydet) && kaydet.h >= 40 && kaydet.dockUstunde, JSON.stringify(kaydet));
  not("alan seçimi duruyor", (kaydet?.alan ?? 0) > 0, `${kaydet?.alan} alan`);
}

await c.close(); await t.close();
console.log(kusurlar.length ? `\n✗ ${GENISLIK}px/${TEMA}: ${kusurlar.length} kusur\n  ` + kusurlar.join("\n  ") : `\n✓ ${GENISLIK}px/${TEMA}: ${notlar.length} koruma da yerinde`);
process.exit(kusurlar.length ? 1 : 0);
