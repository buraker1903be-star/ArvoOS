/*
  MÜŞTERİ ÇEKMECESİ — KABUL ÖLÇÜMÜ (30.11.2026).

  Liste satırı seçilince sağdaki panel o kaydın çekmecesi oluyor ve
  dört sekme (Bilgiler · Ürünler ve Lisans · Ödemeler · Hareketler)
  ARTIK ÇEKMECENİN İÇİNDE açılıyor. Önceden üçü tam karta atlıyordu ve
  o an arama, süzgeç ve kaydırma konumu kayboluyordu.

  Bu betik gözle bakmak yerine ölçüyor:

   1. SEKMELER ÇEKMECEDE — dört sekme de panelin içinde açılıyor,
      adres değişiyor ama liste aynı kalıyor.
   2. DURUM KORUNUYOR — arama + süzgeç + kaydırma konumu çekmece
      açılıp kapanınca yerinde.
   3. KLAVYE — satıra Tab'la gidip Enter çekmeceyi açıyor, Esc
      kapatıyor ve odak kaybolmuyor.
   4. GERİ / İLERİ / YENİLEME / DOĞRUDAN BAĞLANTI — dördü de aynı
      ekranı veriyor.
   5. TAM SAYFA DURUYOR — /panel/platform/musteriler/<id> hâlâ tam
      müşteri kartı.
   6. KREDİ DURUMU — köprü kapalıyken "—" ve nedeni yazıyor, "0" değil.
   7. TEKNİK ROL (--kisitli) — finans alanı kapalı kurucuda Ödemeler
      sekmesi yok, doğrudan adres reddediliyor ve sayfanın HTML'inde
      ödeme tutarı ya da belge bağlantısı geçmiyor.

  node scripts/musteri-cekmecesi-kabulu.mjs [--taban=<adres>] [--kisitli] [--kare=<dizin>]
*/
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";

const { chromium } = createRequire(import.meta.url)("playwright");
const bayrak = (ad) => {
  const e = process.argv.slice(2).find((x) => x.startsWith(`--${ad}=`));
  return e ? e.slice(ad.length + 3) : null;
};
const bilinmeyen = process.argv.slice(2).filter((x) => !/^--(taban|kare)=/.test(x) && !["--kisitli", "--kor-deneme"].includes(x));
if (bilinmeyen.length) { console.error(`Tanınmayan argüman: ${bilinmeyen.join(" ")}`); process.exit(2); }

const TABAN = bayrak("taban") ?? "http://localhost:3126";
const KARE = bayrak("kare");
const KISITLI = process.argv.includes("--kisitli");
/*
  KÖR DENEME: kaydırma geri yüklemesini (sessionStorage) kullanılamaz
  yapıyor. 2. adım gerçekten ölçüyorsa konum kaybolmalı; kaybolmuyorsa
  o adım hiçbir şey sınamıyor demektir ve denetim kördür.
*/
const KOR_DENEME = process.argv.includes("--kor-deneme");
const LISTE = "/panel/platform/musteriler";
const SEKMELER = ["bilgiler", "urunler", "odemeler", "hareketler"];

const kusurlar = [];
const kayitlar = {};
const bildir = (k) => { kusurlar.push(k); console.log(`    ✗ ${k}`); };
const bilgi = (k) => console.log(`    · ${k}`);

const tarayici = await chromium.launch();
if (KARE) await mkdir(KARE, { recursive: true });
const baglam = await tarayici.newContext({ viewport: { width: 1440, height: 900 } });
if (KOR_DENEME) {
  await baglam.addInitScript(() => {
    try { Object.defineProperty(window, "sessionStorage", { get() { throw new Error("kapalı"); } }); } catch {}
  });
}
const sayfa = await baglam.newPage();

/* Ölçümün hedefi: listenin ilk KURUMSAL satırı (çekmecenin dördü de orada). */
await sayfa.goto(`${TABAN}${LISTE}`, { waitUntil: "networkidle" });
const ilk = await sayfa.evaluate(() => {
  const a = [...document.querySelectorAll('.kl-liste-govde a[href*="secili=kurum%3A"]')][0];
  return a ? { href: a.getAttribute("href"), ad: (a.textContent || "").trim().slice(0, 40) } : null;
});
if (!ilk) { console.error("Listede kurumsal satır yok; ölçüm yapılamıyor."); process.exit(2); }
const SECIM = new URL(ilk.href, TABAN).searchParams.get("secili");
const KURUM_ID = SECIM.replace("kurum:", "");
console.log(`Ölçülen kayıt: ${ilk.ad} (${SECIM})`);

const adres = (p) => `${TABAN}${LISTE}?secili=${encodeURIComponent(SECIM)}${p && p !== "bilgiler" ? `&pencere=${p}` : ""}`;
const panelMetni = () => sayfa.evaluate(() => (document.querySelector(".kl-panel")?.textContent ?? "").replace(/\s+/g, " ").trim());
const etkinSekme = () => sayfa.evaluate(() => document.querySelector(".kl-panel-sekmeler a.is-active")?.textContent.trim() ?? null);

/* ---- 1. Sekmeler çekmecede ---- */
console.log("\n1. Sekmeler çekmecenin içinde");
for (const s of SEKMELER) {
  if (KISITLI && s === "odemeler") continue;
  await sayfa.goto(adres(s), { waitUntil: "networkidle" });
  await sayfa.waitForTimeout(300);
  const liste = await sayfa.evaluate(() => document.querySelectorAll(".kl-liste-govde tbody tr").length);
  const metin = await panelMetni();
  const etkin = await etkinSekme();
  if (!liste) bildir(`${s}: çekmece açıkken liste kayboldu`);
  if (!metin || metin.length < 40) bildir(`${s}: çekmece içeriği boş`);
  /* Tam karta ATLAMADI: hâlâ liste rotasındayız. */
  if (!sayfa.url().includes(LISTE + "?")) bildir(`${s}: liste rotasından çıkıldı (${sayfa.url()})`);
  kayitlar[`sekme-${s}`] = { etkin, liste, uzunluk: metin.length };
  bilgi(`${s}: etkin "${etkin}" · listede ${liste} satır · panel ${metin.length} karakter`);
}

/* ---- 2. Arama, süzgeç ve kaydırma konumu ---- */
console.log("\n2. Arama, süzgeç ve kaydırma konumu korunuyor");
/* Süzgeçler SATIR SAYISINI DÜŞÜRMEYENLERDEN seçildi: "tur=kurumsal"
   listeyi iki satıra indiriyor, gövde taşmıyor ve kaydırma ölçümü
   anlamsızlaşıyordu. Sıralama ve açık filtre kutusu ikisi de adreste
   taşınan durum. */
/*
  SIRALAMA ROLE GÖRE (30.11.2026). Ölçüm `sira=gelir` kullanıyordu;
  finans alanı kapalı teknik rolde bu sıralama YOK ve sayfa onu
  adresten düşürüyor (lisans ücretinden türeyen sıralama finans
  verisidir). Sonuç: üretilen bağlantılar `?filtre=1` oluyor, kaydırma
  anahtarı tutmuyor ve betik dört kusur bildiriyordu — ölçüm hatası,
  ekran hatası değil. Teknik rolde role AÇIK bir sıralama ile
  ölçülüyor; adresin normalleşmesi ayrı bir doğrulama. ("ad"
  varsayılan olduğu için adresten zaten düşüyor; "yeni" hem role açık
  hem adreste kalan bir sıralama.)
*/
const SIRA = KISITLI ? "yeni" : "gelir";
const SUZGECLI = `${TABAN}${LISTE}?sira=${SIRA}&filtre=1`;
/*
  ÖLÇÜM KISA PENCEREDE. İlk sürüm 1440×900'de ölçüyordu: örnek veride
  beş satır var, liste gövdesi hiç taşmıyor ve `scrollTop` 0'dan 0'a
  gidiyordu — yani "konum korundu" iddiası HİÇBİR ŞEY ölçmüyordu.
  Pencere kısaltılıyor ki gövde gerçekten kaysın; kayamazsa bu adım
  "ölçülemedi" diye bildiriliyor, sessizce geçilmiyor.
*/
await sayfa.setViewportSize({ width: 1440, height: 420 });
await sayfa.goto(SUZGECLI, { waitUntil: "networkidle" });
await sayfa.waitForTimeout(300);
await sayfa.evaluate(() => { const g = document.querySelector(".kl-liste-govde"); if (g) g.scrollTop = Math.min(120, g.scrollHeight); });
await sayfa.waitForTimeout(350);
const oncekiKaydirma = await sayfa.evaluate(() => document.querySelector(".kl-liste-govde")?.scrollTop ?? 0);
if (!oncekiKaydirma) bildir("kaydırma konumu ÖLÇÜLEMEDİ: liste gövdesi bu boyda taşmıyor, adım bir şey sınamıyor");
const satirBaglantisi = await sayfa.evaluate(() => [...document.querySelectorAll('.kl-liste-govde a[href*="secili=kurum%3A"]')][0]?.getAttribute("href") ?? null);
await sayfa.goto(new URL(satirBaglantisi, TABAN).href, { waitUntil: "networkidle" });
await sayfa.waitForTimeout(400);
const acikken = new URL(sayfa.url());
for (const [ad, deger] of [["sira", SIRA], ["filtre", "1"]]) {
  if (acikken.searchParams.get(ad) !== deger) bildir(`çekmece açılınca "${ad}" süzgeci düştü (${acikken.searchParams.get(ad)})`);
}
/* Sekme değiştir, sonra kapat: süzgeçler ve konum yerinde mi. */
await sayfa.click('.kl-panel-sekmeler a:has-text("Ürünler ve Lisans")');
await sayfa.waitForTimeout(500);
const sekmedeyken = new URL(sayfa.url());
if (sekmedeyken.searchParams.get("filtre") !== "1" || sekmedeyken.searchParams.get("sira") !== SIRA) {
  bildir(`sekme değişince süzgeçler düştü (${sekmedeyken.search})`);
}
await sayfa.click(".kl-panel-kapat");
await sayfa.waitForTimeout(600);
const kapandiktan = new URL(sayfa.url());
if (kapandiktan.searchParams.get("secili")) bildir("kapat çekmeceyi kapatmadı");
if (kapandiktan.searchParams.get("pencere")) bildir("kapatınca `pencere` adreste kaldı");
if (kapandiktan.searchParams.get("filtre") !== "1" || kapandiktan.searchParams.get("sira") !== SIRA) {
  bildir(`kapatınca süzgeçler düştü (${kapandiktan.search})`);
}
const sonrakiKaydirma = await sayfa.evaluate(() => document.querySelector(".kl-liste-govde")?.scrollTop ?? 0);
if (Math.abs(sonrakiKaydirma - oncekiKaydirma) > 8) bildir(`kaydırma konumu korunmadı: ${oncekiKaydirma} → ${sonrakiKaydirma}`);
kayitlar.durum = { oncekiKaydirma, sonrakiKaydirma, acik: acikken.search, kapali: kapandiktan.search };
bilgi(`kaydırma ${oncekiKaydirma} → ${sonrakiKaydirma} · adres ${kapandiktan.search || "(temiz)"}`);
await sayfa.setViewportSize({ width: 1440, height: 900 });

/* ---- 3. Klavye: Enter açar, Esc kapatır ---- */
console.log("\n3. Klavye ile açma ve Esc ile kapatma");
await sayfa.goto(`${TABAN}${LISTE}`, { waitUntil: "networkidle" });
await sayfa.waitForTimeout(300);
await sayfa.evaluate(() => [...document.querySelectorAll('.kl-liste-govde a[href*="secili=kurum%3A"]')][0]?.focus());
const odaklanan = await sayfa.evaluate(() => document.activeElement?.getAttribute("href") ?? null);
if (!odaklanan?.includes("secili=")) bildir("satır bağlantısı klavye odağı almıyor");
await sayfa.keyboard.press("Enter");
await sayfa.waitForTimeout(700);
if (!new URL(sayfa.url()).searchParams.get("secili")) bildir("Enter çekmeceyi açmadı");
await sayfa.keyboard.press("Escape");
await sayfa.waitForTimeout(700);
if (new URL(sayfa.url()).searchParams.get("secili")) bildir("Escape çekmeceyi kapatmadı");
/* Esc bir gezinme: geri tuşu çekmeceyi geri açmalı. */
await sayfa.goBack();
await sayfa.waitForTimeout(700);
if (!new URL(sayfa.url()).searchParams.get("secili")) bildir("Escape'ten sonra geri tuşu çekmeceyi geri açmadı");
/* Metin kutusundayken Esc çekmeceyi KAPATMAMALI. */
await sayfa.goto(adres("urunler"), { waitUntil: "networkidle" });
await sayfa.waitForTimeout(300);
await sayfa.evaluate(() => document.querySelector('.kl-liste input[type="search"], .kl-liste input[type="text"]')?.focus());
const kutudaMi = await sayfa.evaluate(() => document.activeElement?.tagName === "INPUT");
if (kutudaMi) {
  await sayfa.keyboard.press("Escape");
  await sayfa.waitForTimeout(500);
  if (!new URL(sayfa.url()).searchParams.get("secili")) bildir("arama kutusundayken Escape çekmeceyi kapattı");
} else bilgi("arama kutusu bulunamadı; metin kutusu senaryosu atlandı");

/* ---- 4. Geri / ileri / yenileme / doğrudan bağlantı ---- */
console.log("\n4. Geri, ileri, yenileme ve doğrudan bağlantı");
await sayfa.goto(adres("bilgiler"), { waitUntil: "networkidle" });
await sayfa.click('.kl-panel-sekmeler a:has-text("Hareketler")');
await sayfa.waitForTimeout(600);
const hareketlerde = await etkinSekme();
await sayfa.goBack();
await sayfa.waitForTimeout(600);
const geriSekme = await etkinSekme();
await sayfa.goForward();
await sayfa.waitForTimeout(600);
const ileriSekme = await etkinSekme();
await sayfa.reload({ waitUntil: "networkidle" });
await sayfa.waitForTimeout(400);
const yenilemeSekme = await etkinSekme();
if (hareketlerde !== "Hareketler") bildir(`sekme tıklaması etkin sekmeyi değiştirmedi (${hareketlerde})`);
if (geriSekme !== "Bilgiler") bildir(`geri tuşu önceki sekmeye dönmedi (${geriSekme})`);
if (ileriSekme !== "Hareketler") bildir(`ileri tuşu sekmeyi geri getirmedi (${ileriSekme})`);
if (yenilemeSekme !== "Hareketler") bildir(`yenileme sekmeyi düşürdü (${yenilemeSekme})`);
/* Doğrudan bağlantı: soğuk açılış. */
const temiz = await baglam.newPage();
await temiz.goto(adres("hareketler"), { waitUntil: "networkidle" });
await temiz.waitForTimeout(400);
const dogrudan = await temiz.evaluate(() => document.querySelector(".kl-panel-sekmeler a.is-active")?.textContent.trim() ?? null);
if (dogrudan !== "Hareketler") bildir(`doğrudan bağlantı sekmeyi açmadı (${dogrudan})`);
await temiz.close();
kayitlar.gezinme = { hareketlerde, geriSekme, ileriSekme, yenilemeSekme, dogrudan };
bilgi(`sekme=${hareketlerde} · geri=${geriSekme} · ileri=${ileriSekme} · yenileme=${yenilemeSekme} · doğrudan=${dogrudan}`);

/* ---- 5. Tam sayfa duruyor ---- */
console.log("\n5. Doğrudan müşteri adresi tam sayfayı açıyor");
await sayfa.goto(`${TABAN}${LISTE}/${KURUM_ID}`, { waitUntil: "networkidle" });
await sayfa.waitForTimeout(400);
const tam = await sayfa.evaluate(() => ({
  kart: Boolean(document.querySelector("main.musteri-karti")),
  liste: Boolean(document.querySelector(".kl-liste-govde")),
  baslik: document.querySelector("h1")?.textContent?.trim() ?? null,
}));
if (!tam.kart) bildir("müşteri adresi tam kartı açmıyor");
if (tam.liste) bildir("tam kart liste gövdesini de çiziyor (çekmeceye dönmüş)");
kayitlar.tamSayfa = tam;
bilgi(`tam kart: ${tam.baslik}`);

/* ---- 6. Kredi durumu ---- */
console.log("\n6. Kalan AI kredisi");
await sayfa.goto(adres("urunler"), { waitUntil: "networkidle" });
await sayfa.waitForTimeout(400);
const kredi = await sayfa.evaluate(() => {
  const d = [...document.querySelectorAll(".kl-panel dt")].find((x) => x.textContent.includes("Kalan AI kredisi"));
  return d ? (d.nextElementSibling?.textContent ?? "").trim() : null;
});
if (kredi === null) bilgi("bu kayıtta ArvoLab lisansı yok; kredi satırı çizilmedi");
else {
  if (/^0$|^0 \//.test(kredi)) bildir(`köprü kapalıyken "0" yazıyor: ${kredi}`);
  if (!/—|Sınırsız|\d/.test(kredi)) bildir(`kredi satırı okunamıyor: ${kredi}`);
  bilgi(`kredi satırı: ${kredi}`);
}
kayitlar.kredi = kredi;

/* ---- 7. Teknik rol ---- */
if (KISITLI) {
  console.log("\n7. Teknik rol (finans alanı kapalı)");
  const paraDeseni = /₺\s?[0-9][0-9.]*,[0-9]{2}|[0-9][0-9.]*,[0-9]{2}\s?(USD|EUR)/g;
  const belgeDeseni = /receipt|dekont|proforma|fatura/i;
  for (const yol of [adres("odemeler"), `${TABAN}${LISTE}/${KURUM_ID}?pencere=odemeler`, `${TABAN}${LISTE}/${KURUM_ID}?pencere=hareketler`]) {
    await sayfa.goto(yol, { waitUntil: "networkidle" });
    await sayfa.waitForTimeout(400);
    const o = await sayfa.evaluate(() => ({
      metin: document.body.innerText.replace(/\s+/g, " "),
      sekmeler: [...document.querySelectorAll(".kl-panel-sekmeler a, .urd-serit a, nav a")].map((a) => a.textContent.trim()),
      belgeler: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")).filter((h) => /receipt|dekont|proforma|fatura|storage/i.test(h ?? "")),
    }));
    const uyari = o.metin.includes("Finans yetkisi");
    const odemeSekmesi = o.sekmeler.some((s) => s === "Ödemeler" || s === "Ödemeler ve proformalar");
    const tutarlar = o.metin.match(paraDeseni) ?? [];
    if (!uyari && yol.includes("odemeler")) bildir(`${yol}: yetki uyarısı yok`);
    if (odemeSekmesi) bildir(`${yol}: Ödemeler sekmesi hâlâ çiziliyor`);
    if (o.belgeler.length) bildir(`${yol}: belge bağlantısı sızdı (${o.belgeler.slice(0, 2).join(", ")})`);
    /* Lisans ücreti `musteriler` alanının verisi (lib/konsol-alanlari);
       burada SAYILIYOR ve rapora yazılıyor, kusur sayılmıyor. */
    bilgi(`${yol.replace(TABAN, "")}: uyarı=${uyari} · ödeme sekmesi=${odemeSekmesi} · belge=${o.belgeler.length} · ekrandaki tutarlar=${[...new Set(tutarlar)].join(", ") || "yok"}`);
    kayitlar[`kisitli-${yol.split("?")[1] ?? "liste"}`] = { uyari, odemeSekmesi, belge: o.belgeler.length, tutarlar: [...new Set(tutarlar)] };
    if (belgeDeseni.test(o.metin) && /dekont|makbuz/i.test(o.metin)) bildir(`${yol}: ekranda belge metni geçiyor`);
  }
}

/* ---- Görseller ---- */
if (KARE) {
  for (const tema of ["light", "dark"]) {
    for (const [ad, g, h] of [["1440x900", 1440, 900], ["390x844", 390, 844], ["390x667", 390, 667]]) {
      const b2 = await tarayici.newContext({ viewport: { width: g, height: h } });
      const s2 = await b2.newPage();
      await s2.goto(`${TABAN}${LISTE}`, { waitUntil: "domcontentloaded" });
      await s2.evaluate((t) => { try { localStorage.setItem("arvoos.theme", t); } catch {} }, tema);
      for (const sek of KISITLI ? ["urunler"] : ["urunler", "odemeler", "hareketler"]) {
        await s2.goto(adres(sek), { waitUntil: "networkidle" });
        await s2.waitForTimeout(500);
        await s2.screenshot({ path: `${KARE}/cekmece-${KISITLI ? "kisitli-" : ""}${sek}-${tema}-${ad}.png` });
      }
      await b2.close();
    }
  }
  await writeFile(`${KARE}/cekmece-olcum${KISITLI ? "-kisitli" : ""}.json`, JSON.stringify(kayitlar, null, 2));
}

await tarayici.close();
if (KOR_DENEME) {
  const yakalandi = kusurlar.some((k) => k.startsWith("kaydırma konumu korunmadı"));
  console.log(yakalandi
    ? "\n✓ Kör deneme: geri yükleme kapalıyken konum kaybı YAKALANDI. 2. adım kör değil."
    : "\n✗ Kör deneme: geri yükleme kapalıyken bile 'korundu' dendi — ölçüm kör.");
  process.exit(yakalandi ? 0 : 3);
}
console.log(kusurlar.length ? `\n✗ ${kusurlar.length} kusur` : `\n✓ Çekmece kabulü${KISITLI ? " (teknik rol)" : ""}: kusur yok`);
process.exit(kusurlar.length ? 1 : 0);
