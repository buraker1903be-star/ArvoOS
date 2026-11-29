/*
  İZOLE ORTAMDA İKİ YAZMA AKIŞI (29.11.2026).

  1. AYARLAR — MOBİL YETKİ FORMU. Yetkili kurucuyla telefonda kaydet,
     sayfayı yenileyip değişikliğin kalıcı olduğunu doğrula. Sonra
     AYNI işlemi yetkisiz kullanıcıyla dene: ekranda form çizilmemeli
     VE sunucu isteği reddetmeli. İkincisi önemli, çünkü paneldeki
     gizleme yalnızca ekranı kapatır — sunucu işlemi doğrudan
     çağrılabilir (depo değişmezi).
  2. ÖDEME REDDİ. Kabul raporu şimdiye kadar yalnızca ret düğmesinin
     ve not alanının VARLIĞINI gösteriyordu; burada ret tamamlanıp
     kaydın doğru duruma geçtiği doğrulanıyor.

  Yalnızca yerel önizleme: sıfırlama ucu başka yerde yok.
*/
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const TABAN = process.env.TABAN ?? "http://localhost:3126";
if (!/^http:\/\/localhost:/.test(TABAN)) { console.error("Yalnızca yerel önizlemede koşar."); process.exit(2); }
const GENISLIK = Number(process.env.GENISLIK ?? 390);
const DOKUNMA = GENISLIK <= 860;
const COOKIE = "onizleme_oturum";
const IKINCI_KURUCU = "bbbb0000-0000-4000-8000-000000000001";

const kusurlar = [];
const not = (ad, tamam, ayrinti = "") => {
  if (!tamam) kusurlar.push(`${ad}${ayrinti ? ` — ${ayrinti}` : ""}`);
  console.log(`  ${tamam ? "✓" : "✗"} ${ad}${ayrinti ? `  ${ayrinti}` : ""}`);
};
const sifirla = async () => {
  const y = await fetch(`${TABAN}/onizleme-sifirla`, { method: "POST" });
  if (!y.ok) { console.error(`Sıfırlanamadı (${y.status}); npm run onizleme:db`); process.exit(2); }
};

const t = await chromium.launch({ args: ["--no-sandbox"] });
const baglam = async (kullanici) => {
  const c = await t.newContext({ viewport: { width: GENISLIK, height: 844 }, hasTouch: DOKUNMA, isMobile: DOKUNMA });
  if (kullanici) await c.addCookies([{ name: COOKIE, value: kullanici, url: TABAN }]);
  return c;
};

/* ── 1. AYARLAR: YETKİLİ KURUCU KAYDEDİYOR ───────────────────── */
console.log(`— Ayarlar · yetkili kurucu (${GENISLIK}px) —`);
await sifirla();
let c = await baglam(null);
let p = await c.newPage();
await p.goto(`${TABAN}/panel/platform/ayarlar?bolum=yetkiler`, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForSelector(".sy-yetki-duzen", { timeout: 60000 });
await p.waitForTimeout(900);
await p.locator(".sy-yetki-duzen .sy-alan-duzen > summary").first().click();
await p.waitForTimeout(400);

/* Sunucu işleminin kimliği: yetkisiz denemede aynısı kullanılacak. */
const eylemKimligi = await p.evaluate(() => {
  const i = [...document.querySelectorAll(".sy-alan-formu input[type=hidden]")].find((x) => x.name.startsWith("$ACTION_ID_"));
  return i ? i.name : null;
});
not("kaydet formu telefonda çizildi", Boolean(eylemKimligi), eylemKimligi ? "sunucu işlemi bağlı" : "form yok");

/* Tam yetkiyi kaldır, iki alan seç, kaydet. */
await p.locator('.sy-alan-formu input[name="tam"]').first().uncheck();
await p.locator('.sy-alan-formu input[name="alan"][value="finans"]').first().check();
await p.locator('.sy-alan-formu input[name="alan"][value="destek"]').first().check();
await p.locator(".sy-alan-formu button[type=submit]").first().click();
await p.waitForTimeout(2200);

/* YENİLE: kalıcılık ancak yeni bir istekte görülür. */
await p.goto(`${TABAN}/panel/platform/ayarlar?bolum=yetkiler`, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForSelector(".sy-yetki-duzen", { timeout: 60000 });
await p.waitForTimeout(1000);
const kayitli = await p.evaluate(() => {
  const metin = document.querySelector(".talep-bilgi")?.textContent ?? "";
  const ozet = document.querySelector(".sy-yetki-duzen .sy-alan-duzen > summary")?.textContent.replace(/\s+/g, " ").trim() ?? "";
  return { kisitli: /Kısıtlı/.test(metin), finansDestek: /Finans/.test(metin) && /Destek/.test(metin), ozet };
});
not("yenilemeden sonra kayıt kalıcı: kurucu Kısıtlı", kayitli.kisitli, kayitli.ozet);
not("seçilen iki alan yazılı (Finans, Destek)", kayitli.finansDestek, kayitli.ozet);
await c.close();

/* ── 2. AYARLAR: YETKİSİZ KULLANICI AYNI İŞLEMİ DENİYOR ──────── */
console.log("— Ayarlar · yetkisiz (kısıtlı) kurucu —");
c = await baglam(IKINCI_KURUCU);
p = await c.newPage();
await p.goto(`${TABAN}/panel/platform/ayarlar?bolum=yetkiler`, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForTimeout(1500);
const yetkisizEkran = await p.evaluate(() => ({
  duzenAlani: document.querySelectorAll(".sy-yetki-duzen").length,
  form: document.querySelectorAll(".sy-alan-formu").length,
  sayfaAcildi: Boolean(document.querySelector("main")),
}));
not("yetkisiz kullanıcıya düzenleme formu ÇİZİLMİYOR",
  yetkisizEkran.duzenAlani === 0 && yetkisizEkran.form === 0,
  `alan ${yetkisizEkran.duzenAlani} · form ${yetkisizEkran.form}`);

/*
  EKRANI GİZLEMEK YETMEZ. Sunucu işlemi doğrudan çağrılabilir; istek
  yetkili oturumdan alınan işlem kimliğiyle, yetkisiz kullanıcının
  çerezi kullanılarak gönderiliyor.
*/
let sunucuCevabi = { durum: 0, mesaj: null };
if (eylemKimligi) {
  const govde = new FormData();
  govde.set(eylemKimligi, "");
  govde.set("user_id", IKINCI_KURUCU);
  govde.set("tam", "1");
  const y = await fetch(`${TABAN}/panel/platform/ayarlar?bolum=yetkiler`, {
    method: "POST", body: govde, redirect: "manual",
    headers: { cookie: `${COOKIE}=${IKINCI_KURUCU}` },
  });
  /*
    RET KANITI ÇEREZDE, GÖVDEDE DEĞİL. İlk sürüm yanıt gövdesinde
    /yetki/ arıyordu ve bu KÖR bir denetimdi: sayfanın her yerinde
    "Kurucu yetkileri" geçiyor, yazma başarılı olsa bile geçerdi.
    runPanelAction hata mesajını `arvo_flash` çerezine yazıyor
    (lib/panel-action.ts) — yetkisiz isteğin reddedildiğinin tek
    doğrudan sinyali bu.
  */
  const cerezler = (y.headers.getSetCookie?.() ?? []).join("; ");
  const eslesme = /arvo_flash=([^;]*)/.exec(cerezler);
  sunucuCevabi = { durum: y.status, mesaj: eslesme ? decodeURIComponent(decodeURIComponent(eslesme[1])) : null };
}
not("sunucu yetkisiz isteği reddetti ve sebebini yazdı",
  Boolean(sunucuCevabi.mesaj) && /yetki/i.test(sunucuCevabi.mesaj ?? ""),
  `HTTP ${sunucuCevabi.durum} · flash: ${sunucuCevabi.mesaj ?? "yok"}`);

/* Kayıt gerçekten değişmemiş mi: yetkili oturumla bak. */
await c.close();
c = await baglam(null);
p = await c.newPage();
await p.goto(`${TABAN}/panel/platform/ayarlar?bolum=yetkiler`, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForTimeout(1200);
/* Yetkisiz istek `tam=1` göndermişti; kayıt hâlâ KISITLI ve aynı iki
   alanla duruyorsa yazma gerçekten olmamış demektir. */
const sonrasi = await p.evaluate(() => {
  const metin = document.querySelector(".talep-bilgi")?.textContent ?? "";
  return { kisitli: /Kısıtlı/.test(metin), finansDestek: /Finans/.test(metin) && /Destek/.test(metin), tamYetki: /Tam yetki/.test(metin) };
});
not("yetkisiz denemeden sonra kayıt DEĞİŞMEDİ (Kısıtlı · Finans, Destek)",
  sonrasi.kisitli && sonrasi.finansDestek, JSON.stringify(sonrasi));
await c.close();

/* ── 3. ÖDEME REDDİ UÇTAN UCA ────────────────────────────────── */
console.log("— Ödeme reddi —");
await sifirla();
c = await baglam(null);
p = await c.newPage();
await p.goto(`${TABAN}/panel/platform/payments?suzgec=bekleyen`, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForSelector(".kl-liste tbody tr", { timeout: 60000 });
await p.waitForTimeout(900);
const adres = await p.evaluate(() => document.querySelector(".kl-liste tbody tr a[href*='secili=']")?.getAttribute("href") ?? null);
const kimlik = decodeURIComponent(new URL(adres, TABAN).searchParams.get("secili") ?? "");
not("reddedilecek bildirim bulundu", Boolean(kimlik), kimlik);
await p.goto(TABAN + adres, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForSelector(".kl-panel", { timeout: 60000 });
await p.waitForTimeout(800);

/* Ret sebebi: panelde not alanı var; sunucu boş sebebi kabul ediyorsa
   bile biz gerçek bir sebep yazıyoruz — ekranın beklediği akış bu. */
const notAlani = p.locator(".kl-panel textarea, .kl-panel input[name='review_note']").first();
if (await notAlani.count()) await notAlani.fill("Önizleme kabul testi: dekont tutarı bildirimle uyuşmuyor.");
await p.locator(".kl-panel button", { hasText: /reddet/i }).first().click();
await p.waitForTimeout(1500);
const pencere = p.locator("dialog button", { hasText: /reddet|evet|onayla/i }).first();
if (await pencere.count() > 0 && await pencere.isVisible().catch(() => false)) {
  await pencere.click();
  await p.waitForTimeout(1800);
}
await p.waitForTimeout(1500);

const sonuc = await p.evaluate(async (k) => {
  const al = async (s) => {
    const y = await fetch(s, { headers: { "RSC": "0" } });
    const h = await y.text();
    return h;
  };
  return { bekleyen: await al("/panel/platform/payments?suzgec=bekleyen"), sonuclanan: await al("/panel/platform/payments?suzgec=sonuclanan"), k };
}, kimlik).catch(() => null);

await p.goto(`${TABAN}/panel/platform/payments?suzgec=sonuclanan`, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForTimeout(1200);
const sonuclanan = await p.evaluate((k) => {
  const satirlar = [...document.querySelectorAll(".kl-liste tbody tr")];
  const bizim = satirlar.find((tr) => decodeURIComponent(tr.querySelector("a[href*='secili=']")?.getAttribute("href") ?? "").includes(k));
  return { bulundu: Boolean(bizim), durum: bizim?.textContent.replace(/\s+/g, " ").trim().slice(0, 90) ?? null, adet: satirlar.length };
}, kimlik);
not("reddedilen bildirim Sonuçlanan sekmesinde", sonuclanan.bulundu, sonuclanan.durum ?? `${sonuclanan.adet} satır`);
not("durumu \"Reddedildi\"", /Reddedildi/i.test(sonuclanan.durum ?? ""), sonuclanan.durum ?? "—");

await p.goto(`${TABAN}/panel/platform/payments?suzgec=bekleyen`, { waitUntil: "domcontentloaded", timeout: 120000 });
await p.waitForTimeout(1000);
const bekleyendeYok = await p.evaluate((k) => ![...document.querySelectorAll(".kl-liste tbody tr a[href*='secili=']")]
  .map((a) => decodeURIComponent(a.getAttribute("href") ?? "")).some((h) => h.includes(k)), kimlik);
not("aynı bildirim Bekleyen sekmesinde DEĞİL", bekleyendeYok, String(bekleyendeYok));

await sifirla();
await c.close(); await t.close();
console.log(kusurlar.length ? `\n✗ ${GENISLIK}px: ${kusurlar.length} kusur\n  ` + kusurlar.join("\n  ") : `\n✓ ${GENISLIK}px: yetki kaydı kalıcı, yetkisiz istek reddediliyor, ret kaydı doğru duruma geçiyor`);
process.exit(kusurlar.length ? 1 : 0);
