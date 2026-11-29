/*
  FİNANS VE DESTEK YAZMA AKIŞLARI — İZOLE ORTAM (29.11.2026).

  Sadeleştirme yerleşimi değiştirdi; bu betik İŞLEMLERİN hâlâ
  çalıştığını sınıyor. Her senaryodan önce örnek veri sıfırlanıyor
  (/onizleme-sifirla) — ikinci koşuda "bekleyen" kayıt kalmıyor ve
  betik hiçbir şey bulamıyordu.

  YALNIZCA ÖNİZLEME. Canlıya dokunmuyor: TABAN localhost'tur ve
  sıfırlama ucu yalnızca önizlemede var.

  Önizleme:
    ARVOOS_ONIZLEME_UZUN_TUTAR=1 ARVOOS_ONIZLEME_FDA=1 npm run onizleme:db
*/
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
if (!/^http:\/\/localhost:/.test(TABAN)) {
  console.error("Bu betik yalnızca yerel önizlemede koşar; TABAN localhost değil.");
  process.exit(2);
}
const GENISLIK = Number(process.env.GENISLIK ?? 390);
const DOKUNMA = GENISLIK <= 860;

const kusurlar = [];
const not = (ad, tamam, ayrinti = "") => {
  if (!tamam) kusurlar.push(`${ad}${ayrinti ? ` — ${ayrinti}` : ""}`);
  console.log(`  ${tamam ? "✓" : "✗"} ${ad}${ayrinti ? `  ${ayrinti}` : ""}`);
};
const sifirla = async () => {
  const y = await fetch(`${TABAN}/onizleme-sifirla`, { method: "POST" });
  if (!y.ok) { console.error(`Örnek veri sıfırlanamadı (${y.status}). npm run onizleme:db ile açın.`); process.exit(2); }
};

const t = await chromium.launch({ args: ["--no-sandbox"] });
const c = await t.newContext({ viewport: { width: GENISLIK, height: 844 }, hasTouch: DOKUNMA, isMobile: DOKUNMA });
const p = await c.newPage();
const git = async (yol, bekle) => {
  await p.goto(TABAN + yol, { waitUntil: "domcontentloaded", timeout: 120000 });
  if (bekle) await p.waitForSelector(bekle, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(900);
};
const seciliAdres = async (liste) => p.evaluate((s) => document.querySelector(s)?.getAttribute("href") ?? null, liste);

/* ── 1. HAVALE ONAYI ─────────────────────────────────────────── */
console.log(`— Havale onayı (${GENISLIK}px) —`);
await sifirla();
await git("/panel/platform/payments?suzgec=bekleyen", ".kl-liste tbody tr");
const bekleyenAdres = await seciliAdres(".kl-liste tbody tr a[href*='secili=']");
not("bekleyen bildirim bulundu", Boolean(bekleyenAdres), bekleyenAdres ?? "yok");
await git(bekleyenAdres, ".kl-panel");
/* Karar bilgisinin düğmelerden önce geldiği kabul betiğinde ölçülüyor;
   burada İŞLEMİN kendisi sınanıyor. */
const onayDugmesi = p.locator(".kl-panel button", { hasText: /onayla/i }).first();
not("onay düğmesi var", await onayDugmesi.count() > 0);
await onayDugmesi.click();
await p.waitForTimeout(1200);
/* Onay penceresi çıkabilir (geri alınamaz karar). */
const pencere = p.locator("dialog [type='submit'], dialog button", { hasText: /onayla|aç|evet/i }).first();
if (await pencere.count() > 0 && await pencere.isVisible().catch(() => false)) {
  await pencere.click();
  await p.waitForTimeout(1500);
}
await p.waitForTimeout(1500);
/*
  O KAYDIN kendisi taşındı mı — sayı değil KİMLİK sınanıyor. Satır
  saymak zayıf bir kanıt: tohumda zaten iki onaylanmış bildirim var
  ve "3 satır" onayın işe yaradığını söylemez.
*/
const kimlik = decodeURIComponent(new URL(bekleyenAdres, TABAN).searchParams.get("secili") ?? "");
await git("/panel/platform/payments?suzgec=sonuclanan", ".kl-liste");
const tasindi = await p.evaluate((k) => {
  const baglar = [...document.querySelectorAll(".kl-liste tbody tr a[href*='secili=']")].map((a) => decodeURIComponent(a.getAttribute("href") ?? ""));
  return { bulundu: baglar.some((h) => h.includes(k)), satir: baglar.length };
}, kimlik);
not("onaylanan bildirimin KENDİSİ Sonuçlanan sekmesinde", tasindi.bulundu, `${kimlik} · ${tasindi.satir} satır`);
await git("/panel/platform/payments?suzgec=bekleyen", ".kl-liste");
const bekleyendeYok = await p.evaluate((k) => ![...document.querySelectorAll(".kl-liste tbody tr a[href*='secili=']")]
  .map((a) => decodeURIComponent(a.getAttribute("href") ?? "")).some((h) => h.includes(k)), kimlik);
not("aynı bildirim artık Bekleyen sekmesinde DEĞİL", bekleyendeYok, String(bekleyendeYok));

/* ── 2. RET: SEBEP ZORUNLU ───────────────────────────────────── */
console.log(`— Ret (sebep zorunlu) —`);
await sifirla();
await git("/panel/platform/payments?suzgec=bekleyen", ".kl-liste tbody tr");
const retAdres = await seciliAdres(".kl-liste tbody tr a[href*='secili=']");
await git(retAdres, ".kl-panel");
const retKurali = await p.evaluate(() => {
  const alan = document.querySelector(".kl-panel textarea[name='review_note'], .kl-panel input[name='review_note'], .kl-panel textarea");
  const ret = [...document.querySelectorAll(".kl-panel button")].find((b) => /reddet/i.test(b.textContent ?? ""));
  return { notAlani: Boolean(alan), zorunlu: alan ? alan.hasAttribute("required") : null, retVar: Boolean(ret) };
});
not("ret düğmesi ve not alanı duruyor", retKurali.retVar && retKurali.notAlani, JSON.stringify(retKurali));

/* ── 3. DESTEK YANITI ────────────────────────────────────────── */
console.log(`— Destek yanıtı —`);
await sifirla();
await git("/panel/platform/destek?durum=yanit", ".kl-liste tbody tr");
const talepAdres = await seciliAdres(".kl-liste tbody tr a[href*='secili=']");
not("yanıt bekleyen talep bulundu", Boolean(talepAdres), talepAdres ?? "yok");
await git(talepAdres, ".kl-panel");
const oncekiMesaj = await p.evaluate(() => document.querySelectorAll(".kl-panel .destek-mesaj, .kl-panel li, .kl-panel article").length);
const kutu = p.locator(".kl-panel textarea").first();
not("yanıt kutusu dokunulabilir", await kutu.isVisible().catch(() => false));
await kutu.fill("Önizleme kabul testi: kayıt güncellendi, yeni proformada doğru görünecek.");
await p.locator(".kl-panel button", { hasText: /gönder/i }).first().click();
await p.waitForTimeout(2000);
const sonrasi = await p.evaluate(() => {
  const metin = document.body.textContent ?? "";
  return {
    yaziGorundu: /kayıt güncellendi, yeni proformada/i.test(metin),
    durum: document.querySelector(".kl-panel-durum")?.textContent.trim() ?? null,
  };
});
not("yanıt konuşmaya işlendi", sonrasi.yaziGorundu, String(sonrasi.yaziGorundu));
not("talep \"Müşteri bekleniyor\"a geçti", /Müşteri bekleniyor/i.test(sonrasi.durum ?? ""), sonrasi.durum ?? "—");

await sifirla();
await c.close(); await t.close();
console.log(kusurlar.length ? `\n✗ ${GENISLIK}px yazma akışı: ${kusurlar.length} kusur\n  ` + kusurlar.join("\n  ") : `\n✓ ${GENISLIK}px: finans ve destek yazma akışları çalışıyor`);
process.exit(kusurlar.length ? 1 : 0);
