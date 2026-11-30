/*
  ROTA TURU — DEĞİŞEN EKRANLARIN YAZMA VE GEZİNME AKIŞLARI (30.11.2026).

  Tur boyunca başlıklar, şeritler ve raylar yer değiştirdi. Görünüm
  ölçümü (`konsol-rota-taramasi.mjs`) bir düğmenin YERİNİ söylüyor,
  ÇALIŞTIĞINI söylemiyor. Bu betik ekranların yazma yollarını ve
  URL süzgeçlerini uçtan uca koşuyor — izole PGlite önizlemesinde,
  gerçek veritabanına dokunmadan.

  Koşulan akışlar:
   1. Kurulumlar  — "Yeni müşteri" sihirbazı açılıyor (düğme liste
                    sütununun başlık satırına taşındı)
   2. Duyuru      — duyuru gönderiliyor ve "Gönderilenler"e düşüyor
   3. Bireysel abone — plan kaydediliyor, yenilemede kalıcı
   4. Abonelikler — görünüm rayının dört girişi doğru listeyi açıyor
                    ve `durum` süzgeci rayla birlikte çalışıyor
   5. Yenileme takvimi — paneldeki "Dikkat isteyen" süzgeci
   6. Fiyatlar    — rayın üç görünümü ve ürün süzgeci

  node scripts/rota-turu-yazma.mjs [--taban=<adres>]
*/
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");

const bayrak = (ad) => {
  const e = process.argv.slice(2).find((x) => x.startsWith(`--${ad}=`));
  return e ? e.slice(ad.length + 3) : null;
};
const bilinmeyen = process.argv.slice(2).filter((x) => !/^--taban=/.test(x));
if (bilinmeyen.length) {
  console.error(`Tanınmayan argüman: ${bilinmeyen.join(" ")}\nKullanım: node scripts/rota-turu-yazma.mjs [--taban=<adres>]`);
  process.exit(2);
}
const TABAN = bayrak("taban") ?? process.env.TABAN ?? "http://localhost:3126";

const kusurlar = [], notlar = [];
const not = (ad, tamam, ayrinti = "") => {
  (tamam ? notlar : kusurlar).push(tamam ? ad : `${ad}${ayrinti ? ` — ${ayrinti}` : ""}`);
  console.log(`  ${tamam ? "✓" : "✗"} ${ad}${ayrinti ? `  ${ayrinti}` : ""}`);
};

const tarayici = await chromium.launch({ args: ["--no-sandbox"] });
/* Telefon boyu: taşınan başlık ve raylar en çok orada sıkışıyor. */
const baglam = await tarayici.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const p = await baglam.newPage();
const git = async (yol, bekle) => {
  await p.goto(TABAN + yol, { waitUntil: "domcontentloaded", timeout: 120000 });
  if (bekle) await p.waitForSelector(bekle, { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(800);
};
const metin = () => p.evaluate(() => document.body.innerText.replace(/\s+/g, " "));

/* ── 1. Kurulumlar: sihirbaz ─────────────────────────────────── */
console.log("— Kurulumlar —");
await git("/panel/platform/kurulumlar", ".kl-liste");
const sihirbazDugmesi = p.locator(".kl-liste .talep-bas button, .kl-liste .talep-bas [role='button']").first();
not("\"Yeni müşteri\" başlık satırında", await sihirbazDugmesi.isVisible().catch(() => false));
await sihirbazDugmesi.click().catch(() => {});
await p.waitForTimeout(900);
not("sihirbaz açılıyor", (await metin()).includes("Yeni müşteri kurulumu"));
await p.keyboard.press("Escape");

/* ── 2. Duyuru: gönder ───────────────────────────────────────── */
console.log("— Duyuru —");
await git("/panel/platform/duyuru", "form.kayit-formu");
const baslik = `Tur denemesi ${Date.now().toString().slice(-6)}`;
await p.fill("input[name='baslik']", baslik);
await p.fill("textarea[name='metin']", "Rota turu yazma akışı denemesi; izole önizleme veritabanına yazılıyor.");
/* Uyarı metni kararın yanında mı: gönder düğmesiyle aynı satırda. */
const uyariYanda = await p.evaluate(() => {
  const dugme = [...document.querySelectorAll("button")].find((b) => /Duyuruyu gönder/.test(b.textContent ?? ""));
  const satir = dugme?.closest(".kayit-formu-eylem");
  return Boolean(satir && /geri alınamaz/.test(satir.textContent ?? ""));
});
not("\"geri alınamaz\" uyarısı gönder düğmesinin yanında", uyariYanda);
await p.locator("button:has-text('Duyuruyu gönder')").first().click();
await p.waitForTimeout(2500);
await git("/panel/platform/duyuru", "form.kayit-formu");
not("duyuru \"Gönderilenler\"e düştü", (await metin()).includes(baslik), baslik);

/* ── 3. Bireysel abone planı ─────────────────────────────────── */
console.log("— Bireysel abone planı —");
/*
  TELEFONDA PANEL `?ozet=1` İLE AÇILIYOR. İlk koşuda bu betik paneli
  doğrudan arıyordu ve bulamadı — haklıydı: şerit panele taşınmıştı
  ama telefonda paneli açacak düğme yoktu, yani sayılar o ekranlarda
  ULAŞILAMAZ olmuştu. Düğme eklendi (KonsolOzetDugmesi); denetim de
  artık düğmeyi ve açılan paneli ayrı ayrı sınıyor.
*/
await git("/panel/platform/subscribers", ".kl-duzen");
not("telefonda İstatistikler düğmesi var", await p.locator(".mu-istatistik").first().isVisible().catch(() => false));
await git("/panel/platform/subscribers?ozet=1", ".kl-panel");
not("düğme paneli açıyor", await p.locator(".kl-panel").first().isVisible().catch(() => false));
/* Panelin "Planlar" sekmesine geç ve deneme süresini değiştir. */
await p.locator(".kl-panel").getByText(/Planlar/).first().click().catch(() => {});
await p.waitForTimeout(600);
const gunKutusu = p.locator("input[name='trial_days']").first();
const yeniGun = String(7 + (Date.now() % 5));
if (await gunKutusu.isVisible().catch(() => false)) {
  await gunKutusu.fill(yeniGun);
  await p.locator("button:has-text('Kaydet')").first().click();
  await p.waitForTimeout(2500);
  await git("/panel/platform/subscribers?ozet=1", ".kl-panel");
  await p.locator(".kl-panel").getByText(/Planlar/).first().click().catch(() => {});
  await p.waitForTimeout(600);
  const kalici = await p.locator("input[name='trial_days']").first().inputValue().catch(() => "");
  not("deneme süresi kaydedildi ve yenilemede kalıcı", kalici === yeniGun, `${kalici} / beklenen ${yeniGun}`);
} else {
  not("deneme süresi kutusu bulundu", false, "panelin Planlar sekmesi açılmadı");
}

/* ── 4. Abonelikler: görünüm rayı ve durum süzgeci ───────────── */
console.log("— Abonelikler —");
for (const [yol, beklenen] of [
  ["/panel/platform/billing", "Abonelikler"],
  ["/panel/platform/billing?bolum=sorunlar", "Ödeme sorunları"],
  ["/panel/platform/billing?bolum=hatirlatma", "Dönem sonu yaklaşanlar"],
  ["/panel/platform/billing?gorunum=takvim", "Yenileme takvimi"],
]) {
  await git(yol, ".kl-sekme");
  const etkin = await p.locator(".kl-sekme a.is-active").first().textContent().catch(() => "");
  not(`ray doğru girişi işaretliyor: ${beklenen}`, (etkin ?? "").includes(beklenen), (etkin ?? "").trim());
}
await git("/panel/platform/billing?durum=geciken", ".kl-liste");
not("durum süzgeci rayla birlikte çalışıyor (?durum=geciken)",
  await p.evaluate(() => {
    const secili = [...document.querySelectorAll(".ek-segment a")].find((a) => a.classList.contains("is-active"));
    return /gecik/i.test(secili?.textContent ?? "");
  }));

/* ── 5. Yenileme takvimi: panelden süzgeç ────────────────────── */
console.log("— Yenileme takvimi —");
await git("/panel/platform/billing?gorunum=takvim&ozet=1", ".kl-panel");
const dikkatBaglantisi = p.locator(".kl-panel a[href*='filtre=dikkat']").first();
not("paneldeki \"Dikkat isteyen\" bağlantısı duruyor", await dikkatBaglantisi.isVisible().catch(() => false));
await git("/panel/platform/billing?gorunum=takvim&filtre=dikkat", ".kl-liste");
not("süzgeç uygulanıyor", (await metin()).includes("Dikkat isteyen"));

/* ── 6. Fiyatlar: rayın üç görünümü ──────────────────────────── */
console.log("— Fiyatlar —");
for (const [yol, beklenen] of [
  ["/panel/platform/fiyatlar?gorunum=karsilastirma", "Fiyat listesi"],
  ["/panel/platform/fiyatlar?gorunum=karsilastirma&bolum=paket", "Paket limitleri"],
  ["/panel/platform/fiyatlar?gorunum=karsilastirma&bolum=gecmis", "Fiyat geçmişi"],
]) {
  await git(yol, ".kl-sekme");
  const etkin = await p.locator(".kl-sekme a.is-active").first().textContent().catch(() => "");
  not(`fiyat rayı: ${beklenen}`, (etkin ?? "").includes(beklenen), (etkin ?? "").trim());
}
await git("/panel/platform/fiyatlar?urun=ek", ".kl-sekme");
not("ürün süzgeci korunuyor (?urun=ek)",
  await p.evaluate(() => [...document.querySelectorAll(".ek-segment a")].some((a) => a.classList.contains("is-active") && /Ek hizmet/i.test(a.textContent ?? ""))));

await baglam.close();
await tarayici.close();

console.log(kusurlar.length
  ? `\n✗ ${kusurlar.length} kusur\n  ` + kusurlar.join("\n  ")
  : `\n✓ ${notlar.length} kontrol da yerinde: değişen ekranların yazma ve süzgeç yolları çalışıyor`);
process.exit(kusurlar.length ? 1 : 0);
