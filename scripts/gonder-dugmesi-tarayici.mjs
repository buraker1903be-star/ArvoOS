/*
  ORTAK GÖNDERİM DÜĞMESİ — TARAYICI DÜZEYİ BİLEŞEN SINAMASI (10.11.2026).

  CI'DA DEĞİL. app/panel/components/gonder-dugmesi.tsx'i GERÇEK React 19 ve
  gerçek Chromium'da (Playwright) çalıştırır; form işlemi sunucu yerine
  taklit bir async işlevdir (gerçek kayıt, ödeme ya da ağ yok). Bu bir
  UYGULAMA testi değildir: oturum, sunucu işlemi ve sayfa düzeni burada
  yok; yalnızca düğmenin işlem durumuna bağlı kilidini sınar.

  Senaryolar:
    1. Hızlı çift tıklama → işlem bir kez çalışır.
    2. 9 sn süren işlem → 6,5 sn'de hâlâ kilitli (eski 6 sn kilidi burada
       açılırdı); 8 sn'den sonra "Hâlâ işleniyor"; bitince yeniden açılır.
    3. Hata → düğme hemen açılır, yeniden deneme işlemi bir kez daha çalıştırır.
    4. Bağımsız iki form → biri işlenirken öteki kilitlenmez.
    5. Aynı formda Enter ile örtük gönderim işlem sürerken yeni işlem başlatmaz.
    6. (11.12.2026) Çekmecede başarı, kapanış GECİKİRKEN (bildirim geç
       gelmiş gibi): işlem bittikten sonra çift tıklama ve Enter ikinci
       işlem başlatmaz; çekmece yeniden açılınca düğme açılır.
    7. Çekmecede hata: düğme hemen açılır, yazılan değerler (metin, seçim,
       işaret) React'in sıfırlamasından sonra yerinde; yeniden deneme bir kez.
    8. Çekmece dışındaki formda başarı: düğme eskisi gibi hemen açılır.
    9–11. Çekmece kilidi (cekmece-gonderim-kilidi.ts), DÜZ gönder düğmesiyle:
       işlem sürerken ve başarıdan sonra kapanış beklenirken çift tıklama ve
       Enter tek işlem; hatada değerler yerinde ve yeniden deneme bir kez;
       yeniden açılışta kilit yok.
    12. `data-gonderim-kilidi="kendi"` form çekmece kilidine girmez.
    13. Başarı bildirimi İŞLEM BİTTİKTEN 1,2 sn SONRA okunabiliyor (geç
       bildirim): ortak ve düz düğmede aradaki çift tıklama ve Enter ikinci
       işlem başlatmaz; bildirim gelince çekmece kapanır.
    14. Geç gelen HATA, çekmece beklerken sürekli yeniden çiziliyorken (bağlam
       nesnesi her çizimde yeni): kilit kalkar, değerler geri yazılır. İlk
       sürümde etki bağlama bağlıydı ve yeniden çizim bekleyen sonucu iptal
       ediyordu: düğme hiç açılmıyordu (gerçek uygulamada ölçüldü).
    15–16. (11.12.2026) Kayıt başarılı, bildirim HİÇ GELMİYOR ya da 2,5 sn'lik
       beklemeden SONRA (4 sn) geliyor: sonuç çerezi ("b1", lib/panel-action.ts)
       yanıtla gelir; 3 sn'de çift tıklama ve Enter ikinci işlem başlatmaz,
       çekmeceyi kilit kapatır. Eskiden kilit 2,5 sn'de kalkıyor, ikinci
       tıklama ikinci kaydı açıyordu.
    17. Mesajsız başarı ("b0"): çekmece bilerek açık kalır, kilit hemen kalkar.
  Sonuç çerezi için sayfa http'den sunulur (file:// çerez tutmuyor).
  Sonuç bildirimi (FlashToast) burada taklit: `arvo:islem-sonuclandi`
  olayına ayardaki sonucu yazan bir dinleyici.

  Kullanım: node scripts/gonder-dugmesi-tarayici.mjs  (çıkış kodu 0 = hepsi geçti)
  Gereksinim: npm ci; Playwright ve Chromium (bu depoda kurulu).
*/
import { build } from "esbuild";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// Playwright bu ortamda global kurulu (require ile her dizinden bulunuyor); depoda bağımlılık değil.
const { chromium } = createRequire(import.meta.url)("playwright");

const KOK = path.resolve(import.meta.dirname, "..");
const dizin = fs.mkdtempSync(path.join(os.tmpdir(), "gonder-dugmesi-"));
const giris = path.join(dizin, "giris.tsx");
fs.writeFileSync(giris, `
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { GonderDugmesi } from ${JSON.stringify(path.join(KOK, "app/panel/components/gonder-dugmesi.tsx"))};
import { CekmeceBaglami } from ${JSON.stringify(path.join(KOK, "app/panel/components/cekmece-baglami.ts"))};
import { ISLEM_SONUCLANDI } from ${JSON.stringify(path.join(KOK, "app/panel/components/islem-sonucu.ts"))};
import { useCekmeceGonderimKilidi } from ${JSON.stringify(path.join(KOK, "app/panel/components/cekmece-gonderim-kilidi.ts"))};
const sayac = { a: 0, b: 0, c: 0, d: 0, e: 0 };
const ayar = { sure: 300, hata: false, sonuc: null, kapanisGecikmesi: 1500, bildirimGecikmesi: 0, islemCerezi: null };
// Sunucu işleminin yanıtı gibi: sonuç çerezi işlem bittiğinde yazılmış olur (lib/panel-action.ts → arvo_islem).
const cerezYaz = () => { if (ayar.islemCerezi) document.cookie = "arvo_islem=" + ayar.islemCerezi + "; path=/"; };
const bildirim = { hazir: null, verildi: false };
window.__sayac = sayac; window.__ayar = ayar;
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));
async function islemA() {
  sayac.a += 1;
  await bekle(ayar.sure);
  // runPanelAction gibi: hata fırlatılmaz, sonuç olarak döner (Next'te çerezle bildirilir).
  if (ayar.hata) { window.__sonHata = true; return; }
}
async function islemB() { sayac.b += 1; await bekle(300); }
async function islemC() { sayac.c += 1; bildirim.hazir = null; bildirim.verildi = false; await bekle(ayar.sure); cerezYaz(); }
async function islemD() { sayac.d += 1; bildirim.hazir = null; bildirim.verildi = false; await bekle(ayar.sure); cerezYaz(); }
async function islemE() { sayac.e += 1; await bekle(ayar.sure); }
// Taklit çekmece: PanelDrawer'ın bağlamı ve "başarıda kapanma" kararı; kapanış GECİKMELİ.
function Cekmece({ children }) {
  const [acik, setAcik] = useState(true);
  const [acilis, setAcilis] = useState({ sira: 0, detay: null });
  const kapaniyor = useRef(false);
  const pencereRef = useRef(null);
  const [, setTik] = useState(0);
  useEffect(() => { const z = setInterval(() => { if (ayar.tikle) setTik((t) => t + 1); }, 120); return () => clearInterval(z); }, []);
  /* PanelDrawer'ın basariylaKapat'ı gibi: bildirim beklenmeden kapatma (kilit çağırır). */
  const basariylaKapat = () => { if (kapaniyor.current) return true; window.__kendiKapatti = (window.__kendiKapatti || 0) + 1; kapaniyor.current = true; setTimeout(() => setAcik(false), ayar.kapanisGecikmesi); return true; };
  const kilitleriKaldir = useCekmeceGonderimKilidi(pencereRef, () => kapaniyor.current, true, basariylaKapat);
  window.__cekmece = {
    basari: () => { kapaniyor.current = true; setTimeout(() => setAcik(false), ayar.kapanisGecikmesi); },
    ac: () => { kapaniyor.current = false; kilitleriKaldir(); setAcilis((o) => ({ sira: o.sira + 1, detay: null })); setAcik(true); },
    acik: () => acik,
  };
  return <div id="cekmece" ref={pencereRef} data-acik={acik ? "1" : "0"} inert={!acik}><CekmeceBaglami.Provider value={{ acilis, baslikAyarla: () => {}, kapat: () => setAcik(false), basaridaKapaniyor: () => kapaniyor.current }}>{children}</CekmeceBaglami.Provider></div>;
}
// Taklit FlashToast: sonucu olayın üstüne yazar; başarıda çekmeceye haber verir.
window.addEventListener(ISLEM_SONUCLANDI, (olay) => {
  if (ayar.bildirimGecikmesi > 0) {
    // Geç bildirim: çerez işlem bittikten sonra okunabilir hâle geliyor; bir kez verilir (FlashToast çerezi siler).
    if (bildirim.hazir === null) bildirim.hazir = performance.now() + ayar.bildirimGecikmesi;
    if (performance.now() < bildirim.hazir || bildirim.verildi) { olay.detail.sonuc = null; return; }
    bildirim.verildi = true;
  }
  olay.detail.sonuc = ayar.sonuc;
  if (ayar.sonuc === "basari" && window.__cekmeceHedef) window.__cekmece?.basari();
});
function Uygulama() {
  return (<>
    <form id="a" action={islemA}><input id="a-girdi" name="x" defaultValue="1" /><GonderDugmesi>Kaydet</GonderDugmesi></form>
    <form id="b" action={islemB}><GonderDugmesi>Başka form</GonderDugmesi></form>
    <Cekmece>
      <form id="c" action={islemC}>
        <input id="c-ad" name="ad" defaultValue="" />
        <select id="c-sec" name="sec" defaultValue="bir"><option value="bir">Bir</option><option value="iki">İki</option></select>
        <input id="c-isaret" type="checkbox" name="isaret" />
        <textarea id="c-not" name="not" defaultValue="" />
        <GonderDugmesi>Çekmecede kaydet</GonderDugmesi>
      </form>
      <form id="d" action={islemD}>
        <input id="d-ad" name="ad" defaultValue="" />
        <select id="d-sec" name="sec" defaultValue="bir"><option value="bir">Bir</option><option value="iki">İki</option></select>
        <button type="submit">Düz kaydet</button>
      </form>
      <form id="e" action={islemE} data-gonderim-kilidi="kendi">
        <input id="e-ad" name="ad" defaultValue="" />
        <button type="submit">Kendi kilidi</button>
      </form>
    </Cekmece>
  </>);
}
createRoot(document.getElementById("kok")).render(<Uygulama />);
`);
await build({
  entryPoints: [giris], bundle: true, outfile: path.join(dizin, "paket.js"), format: "iife",
  jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, logLevel: "error",
  nodePaths: [path.join(KOK, "node_modules")],
});
// Bileşenin kendi CSS'i (gonder-dugmesi.css) esbuild'de ayrı dosyaya çıkıyor; bağlanmazsa
// gecikmeli etiket sınanmış olmaz (ilk sürümde bağlı değildi ve kontrol yanlışlıkla geçiyordu).
const css = fs.existsSync(path.join(dizin, "paket.css")) ? '<link rel="stylesheet" href="paket.css">' : "";
if (!css) throw new Error("gonder-dugmesi.css pakete girmedi");
fs.writeFileSync(path.join(dizin, "index.html"), `<!doctype html><meta charset="utf-8">${css}<div id="kok"></div><script src="paket.js"></script>`);

const sonuclar = [];
const kontrol = (ad, kosul, ayrinti = "") => sonuclar.push([kosul ? "GEÇTİ" : "KALDI", ad, ayrinti]);

const sunucu = http.createServer((istek, yanit) => {
  const dosya = path.join(dizin, path.basename(new URL(istek.url, "http://x").pathname) || "index.html");
  if (!fs.existsSync(dosya)) { yanit.writeHead(404).end(); return; }
  yanit.writeHead(200, { "content-type": dosya.endsWith(".js") ? "text/javascript" : dosya.endsWith(".css") ? "text/css" : "text/html; charset=utf-8" }).end(fs.readFileSync(dosya));
});
await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
const tarayici = await chromium.launch();
const sayfa = await tarayici.newPage();
await sayfa.goto(`http://127.0.0.1:${sunucu.address().port}/index.html`);
const A = sayfa.locator("#a button");
const B = sayfa.locator("#b button");
const sayac = () => sayfa.evaluate(() => ({ ...window.__sayac }));
const ayarla = (a) => sayfa.evaluate((x) => Object.assign(window.__ayar, x), a);

// 1. Hızlı çift tıklama
await ayarla({ sure: 600, hata: false });
await A.click(); await A.click({ force: true, timeout: 200 }).catch(() => {});
await A.dblclick({ force: true, timeout: 200 }).catch(() => {});
await sayfa.waitForTimeout(900);
kontrol("Hızlı çift tıklama → işlem bir kez", (await sayac()).a === 1, `çağrı: ${(await sayac()).a}`);
kontrol("İşlem bitince düğme açık", await A.isEnabled());

// 2. 9 sn süren işlem
await ayarla({ sure: 9000 });
const once = (await sayac()).a;
await A.click();
await sayfa.waitForTimeout(1000);
const uzunGorunur = () => sayfa.locator("#a .gonder-bekleme-uzun").isVisible();
const kisaGorunur = () => sayfa.locator("#a .gonder-bekleme-kisa").isVisible();
kontrol("1 sn'de yalnızca kısa bekleme metni görünür", (await kisaGorunur()) && !(await uzunGorunur()));
await sayfa.waitForTimeout(5500);
await A.click({ force: true, timeout: 200 }).catch(() => {});
kontrol("6,5 sn'de hâlâ kilitli, ikinci gönderim yok", (await A.isDisabled()) && (await sayac()).a === once + 1, `devre dışı: ${await A.isDisabled()}`);
await sayfa.waitForTimeout(2000);
kontrol("8 sn'yi aşınca belirsizlik açıklanıyor (uzun metin görünür, kısa gizli, düğme hâlâ kilitli)", (await uzunGorunur()) && !(await kisaGorunur()) && (await A.isDisabled()));
await sayfa.waitForTimeout(1000);
kontrol("İşlem bitince yeniden açık, etiket geri döndü", (await A.isEnabled()) && (await A.textContent()) === "Kaydet", await A.textContent());

// 3. Hata sonrası yeniden deneme
await ayarla({ sure: 300, hata: true, sonuc: "hata" });
const once3 = (await sayac()).a;
await sayfa.locator("#a-girdi").fill("yazılan değer");
await A.click();
await sayfa.waitForTimeout(500);
kontrol("Hatadan sonra düğme açık", await A.isEnabled());
kontrol("Hatadan sonra yazılan değer yerinde (çekmece dışı form)", (await sayfa.locator("#a-girdi").inputValue()) === "yazılan değer", await sayfa.locator("#a-girdi").inputValue());
await ayarla({ hata: false, sonuc: null });
await A.click();
await sayfa.waitForTimeout(500);
kontrol("Yeniden deneme işlemi bir kez daha çalıştırdı", (await sayac()).a === once3 + 2, `çağrı farkı: ${(await sayac()).a - once3}`);

// 4. Bağımsız formlar
await ayarla({ sure: 1500 });
await A.click();
await sayfa.waitForTimeout(100);
kontrol("A işlenirken B kilitli değil", await B.isEnabled());
await B.click();
await sayfa.waitForTimeout(500);
kontrol("B kendi işlemini çalıştırdı", (await sayac()).b === 1);
await sayfa.waitForTimeout(1200);

// 5. Enter ile örtük gönderim
await ayarla({ sure: 1000 });
const once5 = (await sayac()).a;
await A.click();
await sayfa.locator("#a-girdi").press("Enter");
await sayfa.waitForTimeout(1300);
kontrol("İşlem sürerken Enter yeni işlem başlatmadı", (await sayac()).a === once5 + 1, `çağrı farkı: ${(await sayac()).a - once5}`);

// 6. Çekmecede başarı, kapanış gecikirken
const C = sayfa.locator("#c button");
await sayfa.evaluate(() => { window.__cekmeceHedef = true; });
await ayarla({ sure: 400, sonuc: "basari", kapanisGecikmesi: 1500 });
await sayfa.locator("#c-ad").fill("Yeni kayıt");
const once6 = (await sayac()).c;
await C.click();
await sayfa.waitForTimeout(80);
await C.click({ force: true, timeout: 200 }).catch(() => {});
await sayfa.waitForTimeout(500); // işlem bitti (400 ms), çekmece hâlâ açık (kapanış 1,5 sn sonra)
const acikMi = await sayfa.locator("#cekmece").getAttribute("data-acik");
const kilitliMi = await C.isDisabled();
await C.dblclick({ force: true, timeout: 200 }).catch(() => {});
await sayfa.locator("#c-ad").press("Enter").catch(() => {});
await sayfa.waitForTimeout(200);
kontrol("Başarıdan sonra kapanış beklenirken çekmece açık ve düğme kilitli", acikMi === "1" && kilitliMi, `açık: ${acikMi}, kilitli: ${kilitliMi}`);
kontrol("Kapanış beklenirken çift tıklama ve Enter ikinci işlem başlatmadı", (await sayac()).c === once6 + 1, `çağrı farkı: ${(await sayac()).c - once6}`);
await sayfa.waitForTimeout(1200);
kontrol("Gecikmeli kapanış geldi", (await sayfa.locator("#cekmece").getAttribute("data-acik")) === "0");
await sayfa.evaluate(() => window.__cekmece.ac());
await sayfa.waitForTimeout(100);
kontrol("Çekmece yeniden açılınca düğme açık", (await C.isEnabled()) && (await C.textContent()) === "Çekmecede kaydet", await C.textContent());

// 7. Çekmecede hata: değerler korunur, yeniden deneme bir kez
await ayarla({ sure: 300, sonuc: "hata" });
await sayfa.locator("#c-ad").fill("Satış");
await sayfa.locator("#c-sec").selectOption("iki");
await sayfa.locator("#c-isaret").check();
await sayfa.locator("#c-not").fill("Açıklama satırı");
const once7 = (await sayac()).c;
await C.click();
await sayfa.waitForTimeout(600);
const degerler = await sayfa.evaluate(() => ({ ad: document.querySelector("#c-ad").value, sec: document.querySelector("#c-sec").value, isaret: document.querySelector("#c-isaret").checked, not: document.querySelector("#c-not").value }));
kontrol("Hatadan sonra çekmece açık, düğme açık", (await sayfa.locator("#cekmece").getAttribute("data-acik")) === "1" && (await C.isEnabled()));
kontrol("Hatadan sonra metin, seçim, işaret ve not yerinde", degerler.ad === "Satış" && degerler.sec === "iki" && degerler.isaret === true && degerler.not === "Açıklama satırı", JSON.stringify(degerler));
await ayarla({ sonuc: "basari", kapanisGecikmesi: 300 });
await C.click();
await sayfa.waitForTimeout(900);
kontrol("Yeniden deneme bir kez çalıştı ve çekmece kapandı", (await sayac()).c === once7 + 2 && (await sayfa.locator("#cekmece").getAttribute("data-acik")) === "0", `çağrı farkı: ${(await sayac()).c - once7}`);
await sayfa.evaluate(() => { window.__cekmeceHedef = false; });

// 9. Düz düğme, çekmece kilidi: işlem sürerken çift tıklama + Enter
const D = sayfa.locator("#d button");
const durum = () => sayfa.locator("#cekmece").getAttribute("data-acik");
await sayfa.evaluate(() => window.__cekmece.ac());
await sayfa.waitForTimeout(100);
await ayarla({ sure: 800, sonuc: null });
const once9 = (await sayac()).d;
await D.click();
await D.click({ timeout: 300 }).catch(() => {});
await sayfa.locator("#d-ad").press("Enter");
await D.dblclick({ timeout: 300 }).catch(() => {});
await sayfa.waitForTimeout(1100);
kontrol("Düz düğme: işlem sürerken çift tıklama ve Enter tek işlem", (await sayac()).d === once9 + 1, `çağrı farkı: ${(await sayac()).d - once9}`);
// Bildirim yazmayan işlem: kilit bildirim bekleme süresi (SONUC_BEKLEME_MS = 2,5 sn) dolunca kalkar.
await sayfa.waitForTimeout(2600);
const once9b = (await sayac()).d;
await D.click();
await sayfa.waitForTimeout(1000);
kontrol("Düz düğme: sonuç bildirilmeyen işlemden sonra (bekleme süresi dolunca) yeniden gönderilebiliyor", (await sayac()).d === once9b + 1, `çağrı farkı: ${(await sayac()).d - once9b}`);
await sayfa.waitForTimeout(2600);

// 10. Düz düğme: başarıdan sonra kapanış gecikirken
await sayfa.evaluate(() => { window.__cekmeceHedef = true; });
await ayarla({ sure: 300, sonuc: "basari", kapanisGecikmesi: 1500 });
const once10 = (await sayac()).d;
await D.click();
await sayfa.waitForTimeout(500);
const acik10 = await durum();
await D.click({ timeout: 300 }).catch(() => {});
await sayfa.locator("#d-ad").press("Enter").catch(() => {});
await D.dblclick({ timeout: 300 }).catch(() => {});
await sayfa.waitForTimeout(300);
kontrol("Düz düğme: kapanış beklenirken (çekmece açık) çift tıklama ve Enter ikinci işlem başlatmadı", acik10 === "1" && (await sayac()).d === once10 + 1, `açık: ${acik10}, çağrı farkı: ${(await sayac()).d - once10}`);
await sayfa.waitForTimeout(1200);
await sayfa.evaluate(() => window.__cekmece.ac());
await sayfa.waitForTimeout(100);
await ayarla({ sonuc: null });
const once10b = (await sayac()).d;
await D.click();
await sayfa.waitForTimeout(600);
kontrol("Düz düğme: yeniden açılan çekmecede kilit yok", (await sayac()).d === once10b + 1, `çağrı farkı: ${(await sayac()).d - once10b}`);
await sayfa.waitForTimeout(2600); // bildirimsiz işlemin bekleme süresi

// 11. Düz düğme: hata → değerler yerinde, yeniden deneme bir kez
await ayarla({ sure: 300, sonuc: "hata" });
await sayfa.locator("#d-ad").fill("Hatalı kayıt");
await sayfa.locator("#d-sec").selectOption("iki");
const once11 = (await sayac()).d;
await D.click();
await sayfa.waitForTimeout(600);
const d11 = await sayfa.evaluate(() => ({ ad: document.querySelector("#d-ad").value, sec: document.querySelector("#d-sec").value, mesgul: document.querySelector("#d").getAttribute("aria-busy") }));
kontrol("Düz düğme: hatadan sonra metin ve seçim yerinde, form meşgul değil", d11.ad === "Hatalı kayıt" && d11.sec === "iki" && d11.mesgul === null, JSON.stringify(d11));
await ayarla({ sonuc: null });
await D.click();
await sayfa.waitForTimeout(600);
kontrol("Düz düğme: hatadan sonra yeniden deneme bir kez çalıştı", (await sayac()).d === once11 + 2, `çağrı farkı: ${(await sayac()).d - once11}`);

// 12. Kendi kilidini yöneten form çekmece kilidine girmez
await ayarla({ sure: 600, sonuc: null });
const E = sayfa.locator("#e button");
const once12 = (await sayac()).e;
await E.click(); await sayfa.waitForTimeout(50); await E.click();
await sayfa.waitForTimeout(900);
kontrol("data-gonderim-kilidi=kendi: çekmece kilidi uygulanmadı (iki tıklama iki işlem)", (await sayac()).e === once12 + 2, `çağrı farkı: ${(await sayac()).e - once12}`);
await sayfa.evaluate(() => { window.__cekmeceHedef = false; });

// 13. Geç bildirim (1,2 sn): ortak düğme (C) ve düz düğme (D)
await sayfa.evaluate(() => { window.__cekmeceHedef = true; window.__cekmece.ac(); });
await sayfa.waitForTimeout(100);
for (const [ad, F, alan, sayacAdi] of [["ortak", C, "#c-ad", "c"], ["düz", D, "#d-ad", "d"]]) {
  await ayarla({ sure: 300, sonuc: "basari", kapanisGecikmesi: 0, bildirimGecikmesi: 1200 });
  const once13 = (await sayac())[sayacAdi];
  await F.click();
  await sayfa.waitForTimeout(600); // işlem bitti (300 ms), bildirim henüz yok
  const acik13 = await durum();
  await F.click({ force: true, timeout: 300 }).catch(() => {});
  await sayfa.locator(alan).press("Enter").catch(() => {});
  await F.dblclick({ force: true, timeout: 300 }).catch(() => {});
  await sayfa.waitForTimeout(1300);
  kontrol(`Geç bildirim (${ad} düğme): bildirim beklenirken çekmece açık, çift tıklama ve Enter tek işlem; bildirim gelince kapandı`,
    acik13 === "1" && (await sayac())[sayacAdi] === once13 + 1 && (await durum()) === "0", `açık: ${acik13}, çağrı farkı: ${(await sayac())[sayacAdi] - once13}, sonra: ${await durum()}`);
  await sayfa.evaluate(() => window.__cekmece.ac());
  await sayfa.waitForTimeout(100);
}
// 14. Geç gelen hata + sürekli yeniden çizim
await ayarla({ sure: 300, sonuc: "hata", bildirimGecikmesi: 900, tikle: true });
await sayfa.locator("#c-ad").fill("Geç hata");
const once14 = (await sayac()).c;
await C.click();
await sayfa.waitForTimeout(2000);
const d14 = { acik: await C.isEnabled(), ad: await sayfa.locator("#c-ad").inputValue(), cekmece: await durum() };
kontrol("Geç hata + yeniden çizim: kilit kalktı, değer geri yazıldı, çekmece açık", d14.acik && d14.ad === "Geç hata" && d14.cekmece === "1", JSON.stringify(d14));
await ayarla({ sonuc: null, bildirimGecikmesi: 0 });
await C.click();
await sayfa.waitForTimeout(3200);
kontrol("Geç hatadan sonra yeniden deneme bir kez çalıştı", (await sayac()).c === once14 + 2, `çağrı farkı: ${(await sayac()).c - once14}`);
await ayarla({ bildirimGecikmesi: 0, tikle: false });

// 15–16. Başarı bildirimi kaybolur ya da 2,5 sn'den geç (4 sn) gelir; sonuç çerezi "b1"
await sayfa.evaluate(() => window.__cekmece.ac());
await sayfa.waitForTimeout(100);
for (const [durumAdi, gecikme] of [["kayboldu", 1e9], ["4 sn geç geldi", 4000]]) {
  for (const [ad, F, alan, sayacAdi] of [["ortak", C, "#c-ad", "c"], ["düz", D, "#d-ad", "d"]]) {
    await ayarla({ sure: 300, sonuc: "basari", islemCerezi: "b1", kapanisGecikmesi: 4000, bildirimGecikmesi: gecikme });
    const kendi = await sayfa.evaluate(() => window.__kendiKapatti || 0);
    const onceK = (await sayac())[sayacAdi];
    await sayfa.locator(alan).fill(`Kayıt ${durumAdi} ${ad}`);
    await F.click();
    await sayfa.waitForTimeout(3000); // işlem 300 ms'de bitti; 2,5 sn'lik bekleme de geçti, bildirim yok
    const acikK = await durum();
    await F.click({ force: true, timeout: 300 }).catch(() => {});
    await sayfa.locator(alan).press("Enter").catch(() => {});
    await F.dblclick({ force: true, timeout: 300 }).catch(() => {});
    await sayfa.waitForTimeout(1800);
    const kendiSonra = await sayfa.evaluate(() => window.__kendiKapatti || 0);
    kontrol(`Bildirim ${durumAdi} (${ad} düğme): 3 sn'de çift tıklama ve Enter tek işlem; çekmeceyi kilit kapattı`,
      acikK === "1" && (await sayac())[sayacAdi] === onceK + 1 && (await durum()) === "0" && kendiSonra === kendi + 1,
      `açık(3 sn): ${acikK}, çağrı farkı: ${(await sayac())[sayacAdi] - onceK}, sonra: ${await durum()}, kilit kapattı: ${kendiSonra - kendi}`);
    await sayfa.evaluate(() => window.__cekmece.ac());
    await sayfa.waitForTimeout(150);
  }
}
// 17. Mesajsız başarı ("b0"): çekmece bilerek açık kalır, kilit kalkar
await ayarla({ sure: 300, sonuc: null, islemCerezi: "b0", bildirimGecikmesi: 0, kapanisGecikmesi: 300 });
const once17 = (await sayac()).d;
await D.click(); await sayfa.waitForTimeout(700);
const acik17 = await durum();
await D.click(); await sayfa.waitForTimeout(700);
kontrol("Mesajsız başarı: çekmece açık kalır, kilit hemen kalkar (bilinçli ikinci gönderim çalışır)", acik17 === "1" && (await durum()) === "1" && (await sayac()).d === once17 + 2, `çağrı farkı: ${(await sayac()).d - once17}`);
await ayarla({ islemCerezi: null });
await sayfa.evaluate(() => { window.__cekmeceHedef = false; });

// 8. Çekmece dışı form başarıda hemen açılır
await ayarla({ sure: 300, sonuc: "basari" });
await A.click();
await sayfa.waitForTimeout(500);
kontrol("Çekmece dışındaki formda başarıdan sonra düğme hemen açık", await A.isEnabled());

await tarayici.close();
sunucu.close();
fs.rmSync(dizin, { recursive: true, force: true });
const g = Math.max(...sonuclar.map((s) => s[1].length));
for (const [d, ad, ay] of sonuclar) console.log(`${d.padEnd(6)} ${ad.padEnd(g)}  ${ay}`);
console.log(`\n${sonuclar.filter((s) => s[0] === "GEÇTİ").length}/${sonuclar.length} geçti (bileşen düzeyi; uygulama testi değil)`);
if (sonuclar.some((s) => s[0] !== "GEÇTİ")) process.exit(1);
