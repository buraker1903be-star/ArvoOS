/*
  FİNANS GÖRÜNÜRLÜĞÜ — KABUL ÖLÇÜMÜ (30.11.2026).

  Kurum sahibinin kararı: LİSANS ÜCRETİ FİNANS VERİSİDİR. Finans alanı
  kapalı bir kurucu (teknik rol) müşteri listesinde, çekmecede ve tam
  müşteri kartında ücreti ya da ondan türetilmiş bir toplamı
  GÖRMEMELİ; paket adı, lisans durumu ve kalan AI kredisi
  GÖRMELİ.

  Betik iki oturumu da ölçüyor, çünkü yalnızca "kapandı mı" diye
  bakmak yarım bir kabul: yetkili kullanıcıda tutarların DURMAYA DEVAM
  ETTİĞİ de sınanıyor. Bir alanı herkese kapatmak da bir hatadır.

  Yüzeyler: sayfa HTML'i (RSC yükü dahil), dışa aktarılan CSV dosyası,
  sıralama seçenekleri, konsol araması.

  node scripts/finans-gorunurlugu-kabulu.mjs --taban=<adres> [--kisitli]
*/
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const { chromium } = createRequire(import.meta.url)("playwright");
const bayrak = (ad) => {
  const e = process.argv.slice(2).find((x) => x.startsWith(`--${ad}=`));
  return e ? e.slice(ad.length + 3) : null;
};
const bilinmeyen = process.argv.slice(2).filter((x) => !/^--(taban|cikti)=/.test(x) && x !== "--kisitli");
if (bilinmeyen.length) { console.error(`Tanınmayan argüman: ${bilinmeyen.join(" ")}`); process.exit(2); }
const TABAN = bayrak("taban") ?? "http://localhost:3126";
const CIKTI = bayrak("cikti");
const KISITLI = process.argv.includes("--kisitli");
const LISTE = "/panel/platform/musteriler";

/*
  TUTAR DESENİ. Tarih (20.12.2026) ve oran (1 / 25) eşleşmiyor; para
  simgesi ya da ISO kodu ŞART. Kuruş iki hane.
*/
const TUTAR = /(₺\s?[0-9][0-9.]*,[0-9]{2})|([0-9][0-9.]*,[0-9]{2}\s?(USD|EUR|TRY))/g;

const kusurlar = [];
const kayit = {};
const bildir = (k) => { kusurlar.push(k); console.log(`    ✗ ${k}`); };
const bilgi = (k) => console.log(`    · ${k}`);

const tarayici = await chromium.launch();
const baglam = await tarayici.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const sayfa = await baglam.newPage();

await sayfa.goto(`${TABAN}${LISTE}`, { waitUntil: "networkidle" });
const SECIM = await sayfa.evaluate(() => {
  const a = [...document.querySelectorAll('.kl-liste-govde a[href*="secili=kurum%3A"]')][0];
  return a ? new URL(a.href).searchParams.get("secili") : null;
});
if (!SECIM) { console.error("Listede kurumsal satır yok."); process.exit(2); }
const KURUM_ID = SECIM.replace("kurum:", "");
console.log(`${KISITLI ? "TEKNİK ROL" : "TAM YETKİ"} · ölçülen kayıt ${SECIM}`);

/*
  SAYFA VERİSİ = GÖRÜNEN METİN + RSC YÜKÜ. Ekranda gizlenen ama
  istemciye gönderilen bir alan da sızıntıdır; HTML kaynağının
  tamamına bakılıyor.
*/
async function yuzey(ad, yol) {
  await sayfa.goto(`${TABAN}${yol}`, { waitUntil: "networkidle" });
  await sayfa.waitForTimeout(400);
  const o = await sayfa.evaluate(() => ({
    metin: document.body.innerText.replace(/\s+/g, " "),
    kaynak: document.documentElement.outerHTML,
  }));
  const ekranda = [...new Set(o.metin.match(TUTAR) ?? [])];
  const kaynakta = [...new Set(o.kaynak.match(TUTAR) ?? [])];
  kayit[ad] = { ekranda, kaynakta };
  if (KISITLI) {
    if (ekranda.length) bildir(`${ad}: ekranda tutar var → ${ekranda.join(", ")}`);
    if (kaynakta.length) bildir(`${ad}: sayfa verisinde tutar var (ekranda görünmese de) → ${kaynakta.slice(0, 4).join(", ")}`);
  } else if (!ekranda.length && ad !== "ara") {
    /* "ara" dışarıda: orada tutarın olup olmaması eşleşen proforma
       olmasına bağlı, yetkiye değil. Onun kabulü kartın varlığı. */
    bildir(`${ad}: yetkili kullanıcıda tutar GÖRÜNMÜYOR — kapı fazla geniş`);
  }
  bilgi(`${ad}: ekranda ${ekranda.length}, kaynakta ${kaynakta.length} tutar`);
  return o;
}

console.log("\n1. Liste, çekmece ve tam kart");
await yuzey("liste", LISTE);
await yuzey("cekmece-bilgiler", `${LISTE}?secili=${encodeURIComponent(SECIM)}`);
await yuzey("cekmece-lisans", `${LISTE}?secili=${encodeURIComponent(SECIM)}&pencere=urunler`);
await yuzey("kart-bilgiler", `${LISTE}/${KURUM_ID}`);
await yuzey("kart-lisans", `${LISTE}/${KURUM_ID}?pencere=urunler`);
/*
  ARAMADA ÖLÇÜLEN ŞEY KART: örnek veride eşleşen proforma olmayabilir
  ve "tutar görünmüyor" demek yetkiyi değil VERİYİ ölçerdi. Finans
  kapalıyken proforma sorgusu hiç kurulmuyor, yani kart da yok.
*/
const aramaSayfasi = await yuzey("ara", "/panel/platform/ara?q=aka");
const proformaKarti = aramaSayfasi.metin.includes("Proformalar");
kayit.ara = { ...kayit.ara, proformaKarti };
if (KISITLI && proformaKarti) bildir("aramada Proformalar kartı teknik role çiziliyor");
if (!KISITLI && !proformaKarti) bildir("aramada Proformalar kartı yetkili kullanıcıda yok");
bilgi(`aramada Proformalar kartı: ${proformaKarti}`);

console.log("\n2. Teknik rolde görünmeye DEVAM etmesi gerekenler");
await sayfa.goto(`${TABAN}${LISTE}?secili=${encodeURIComponent(SECIM)}&pencere=urunler`, { waitUntil: "networkidle" });
await sayfa.waitForTimeout(400);
const kalanlar = await sayfa.evaluate(() => {
  const p = document.querySelector(".kl-panel");
  const t = (p?.textContent ?? "").replace(/\s+/g, " ");
  return {
    paket: /Özel kurum|paket|Paket/.test(t),
    durum: /Aktif|Deneme|Askıda|Kullanımda/.test(t),
    kredi: t.includes("Kalan AI kredisi"),
    metin: t.slice(0, 260),
  };
});
if (!kalanlar.paket) bildir("lisans sekmesinde PAKET adı yok");
if (!kalanlar.durum) bildir("lisans sekmesinde LİSANS DURUMU yok");
if (!kalanlar.kredi) bildir("lisans sekmesinde KALAN AI KREDİSİ yok");
kayit.kalanlar = kalanlar;
bilgi(`paket=${kalanlar.paket} · durum=${kalanlar.durum} · kredi=${kalanlar.kredi}`);

console.log("\n3. Sıralama seçenekleri");
await sayfa.goto(`${TABAN}${LISTE}?filtre=1`, { waitUntil: "networkidle" });
await sayfa.waitForTimeout(400);
/*
  SEÇENEKLER AÇILIR KUTUNUN İÇİNDE: `innerText` kapalı listeyi
  görmüyor ve ilk ölçüm "yetkili kullanıcıda da yok" demişti — hata
  ölçümdeydi. Sayfanın tamamına (RSC yükü dahil) bakılıyor; zaten
  aradığımız şey "bu seçenek İSTEMCİYE GİTTİ Mİ".
*/
const siralar = await sayfa.evaluate(() => ({
  gelirSecenegi: document.documentElement.outerHTML.includes("Gelire göre"),
}));
if (KISITLI && siralar.gelirSecenegi) bildir('"Gelire göre" sıralaması teknik rolde duruyor');
if (!KISITLI && !siralar.gelirSecenegi) bildir('"Gelire göre" sıralaması yetkili kullanıcıda yok');
kayit.siralama = siralar;
bilgi(`"Gelire göre" seçeneği: ${siralar.gelirSecenegi}`);

console.log("\n4. Dışa aktarma (CSV)");
await sayfa.goto(`${TABAN}${LISTE}`, { waitUntil: "networkidle" });
await sayfa.waitForTimeout(500);
const indirme = sayfa.waitForEvent("download", { timeout: 15000 }).catch(() => null);
await sayfa.evaluate(() => {
  const d = [...document.querySelectorAll("button")].find((b) => /CSV/i.test(b.textContent ?? ""));
  d?.click();
});
const dosya = await indirme;
if (!dosya) bildir("CSV indirilemedi; dışa aktarma ölçülemedi");
else {
  const yolu = await dosya.path();
  const icerik = await readFile(yolu, "utf8");
  const basliklar = icerik.split("\n")[0] ?? "";
  const tutarlar = [...new Set(icerik.match(TUTAR) ?? [])];
  kayit.csv = { basliklar: basliklar.trim().slice(0, 240), tutarlar };
  if (KISITLI) {
    if (/Aylık/i.test(basliklar)) bildir(`CSV'de "Aylık" sütunu duruyor: ${basliklar.trim()}`);
    if (tutarlar.length) bildir(`CSV'de tutar var → ${tutarlar.join(", ")}`);
  } else {
    if (!/Aylık/i.test(basliklar)) bildir('yetkili kullanıcının CSV\'sinde "Aylık" sütunu yok');
    if (!tutarlar.length) bildir("yetkili kullanıcının CSV'sinde hiç tutar yok");
  }
  bilgi(`CSV başlıkları: ${basliklar.trim().slice(0, 150)}`);
  bilgi(`CSV'deki tutarlar: ${tutarlar.join(", ") || "yok"}`);
}

/*
  5. DOĞRUDAN GÖNDERİM. Ekranda kutuyu gizlemek yetmez: form doğrudan
  da gönderilebilir (AGENTS.md · yetki üç yerde). Teknik rolün lisans
  formuna `monthly_fee` alanı ENJEKTE edilip gönderiliyor; sonra
  kayıttaki ücret veritabanından okunuyor. Değişmişse yetki yalnızca
  ekranda duruyor demektir.
*/
{
  console.log("\n5. Doğrudan gönderim: enjekte edilen ücret alanı");
  const sorgu = async (sql) => {
    const y = await sayfa.evaluate(async (s) => {
      const c = await fetch(`/onizleme-sorgu?sql=${encodeURIComponent(s)}`);
      return c.json();
    }, sql);
    return y;
  };
  const ONCE = await sorgu(`select monthly_fee from public.organization_licenses where organization_id = '${KURUM_ID}'`);
  const oncekiUcret = ONCE?.rows?.[0]?.monthly_fee ?? null;
  await sayfa.goto(`${TABAN}${LISTE}/${KURUM_ID}?pencere=urunler`, { waitUntil: "networkidle" });
  await sayfa.waitForTimeout(600);
  /* Lisans formu "Düzenle" ile açılan pencerede. */
  const acildi = await sayfa.evaluate(() => {
    const d = [...document.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === "Düzenle");
    d?.click();
    return Boolean(d);
  });
  await sayfa.waitForTimeout(1200);
  const gonderildi = await sayfa.evaluate(() => {
    const form = [...document.querySelectorAll("form")].find((f) => f.querySelector('[name="plan_code"]'));
    if (!form) return { form: false };
    let kutu = form.querySelector('[name="monthly_fee"]');
    const vardi = Boolean(kutu);
    if (!kutu) {
      kutu = document.createElement("input");
      kutu.type = "hidden"; kutu.name = "monthly_fee";
      form.appendChild(kutu);
    }
    /* React denetimli kutuya doğrudan `value` yazmak bileşenin
       durumunu değiştirmiyor; yerel setter + input olayı gerekiyor. */
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(kutu, "1,00");
    kutu.dispatchEvent(new Event("input", { bubbles: true }));
    return { form: true, kutuVardi: vardi };
  });
  /*
    GERÇEK DÜĞMEYE TIKLANIYOR. İlk sürüm `form.requestSubmit()`
    çağırıyordu ve sunucu işlemi HİÇ çalışmıyordu: yetkili oturumda
    da ücret değişmedi, yani ölçüm kördü (kör deneme söyledi).
  */
  await sayfa.evaluate(() => {
    const form = [...document.querySelectorAll("form")].find((f) => f.querySelector('[name="plan_code"]'));
    [...(form?.querySelectorAll('button[type="submit"], button:not([type])') ?? [])].pop()?.click();
  });
  await sayfa.waitForTimeout(3500);
  const SONRA = await sorgu(`select monthly_fee from public.organization_licenses where organization_id = '${KURUM_ID}'`);
  const sonrakiUcret = SONRA?.rows?.[0]?.monthly_fee ?? null;
  kayit.dogrudanGonderim = { acildi, ...gonderildi, oncekiUcret, sonrakiUcret };
  if (!gonderildi.form) bildir("lisans formu bulunamadı; doğrudan gönderim ÖLÇÜLEMEDİ");
  else {
    if (KISITLI && gonderildi.kutuVardi) bildir("teknik rolde ücret kutusu formda duruyor");
    if (!KISITLI && !gonderildi.kutuVardi) bildir("yetkili oturumda ücret kutusu formda YOK — kapı fazla geniş");
    const degisti = String(sonrakiUcret) !== String(oncekiUcret);
    if (KISITLI && degisti) bildir(`enjekte edilen ücret YAZILDI: ${oncekiUcret} → ${sonrakiUcret}`);
    /* Kör deneme: yetkili oturumda yazılmadıysa form hiç gönderilmemiş
       demektir ve teknik roldeki "yazılmadı" sonucu da boştur. */
    if (!KISITLI && !degisti) bildir(`yetkili oturumda enjekte edilen ücret YAZILMADI (${oncekiUcret}) — bu adım kör, teknik roldeki sonucu kanıtlamıyor`);
    bilgi(`ücret ${oncekiUcret} → ${sonrakiUcret} (form kutusu vardı mı: ${gonderildi.kutuVardi})`);
  }
}

await tarayici.close();
if (CIKTI) { await mkdir(CIKTI.replace(/\/[^/]+$/, ""), { recursive: true }); await writeFile(CIKTI, JSON.stringify(kayit, null, 2)); }
console.log(kusurlar.length
  ? `\n✗ ${kusurlar.length} kusur`
  : `\n✓ Finans görünürlüğü (${KISITLI ? "teknik rol" : "tam yetki"}): kusur yok`);
process.exit(kusurlar.length ? 1 : 0);
