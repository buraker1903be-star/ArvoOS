/*
  PLANLI BAKIM — KABUL ÖLÇÜMÜ (30.11.2026).

  Referans paketin istediği altı senaryo, izole önizlemede (PGlite +
  canlı şema) ve SAHTE e-posta sağlayıcısıyla ölçülüyor
  (scripts/sahte-posta.mjs): gerçek müşteriye posta gitmiyor ama
  e-posta kanalı GERÇEKTEN çalışıyor — "anahtar yok" kipinde kanal hiç
  denenmediği için hata ve yeniden deneme ölçülemezdi.

    1  ArvoLab'a özel hedefleme (hedef dışı kurum almıyor)
    2  Çoklu ürün + ortak alıcı (aynı kişi kanal başına BİR kez)
    3  Geçersiz saat aralığı (sunucu reddediyor)
    4  Kanal hatası (panel tamam, e-posta kısmen)
    5  Yeniden deneme (yalnızca düşen alıcı, ikinci posta yok)
    6  Çift tıklama / aynı istek anahtarı (ikinci duyuru yok)

  Yetkisiz yayımlama ayrı koşuda: önizleme ARVOOS_ONIZLEME_KISITLI=1
  ile açılır ve betik `--kisitli` ile çağrılır. Orada ekran 404
  dönüyor VE sunucu işlemi doğrudan çağrıldığında reddediliyor
  (menüden gizlemek yetmez — AGENTS.md).

  KÖR DENEME (--kor-deneme): 6. senaryoda ikinci gönderim YENİ bir
  istek anahtarıyla yapılır, yani tekilleştirme devre dışı kalır.
  Betiğin o turda DÜŞMESİ gerekir; düşmezse denetim kördür.

  node scripts/bakim-kabulu.mjs --taban=http://localhost:3126 [--posta=http://127.0.0.1:3129] [--kisitli] [--kor-deneme]
*/
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

const { chromium } = createRequire(import.meta.url)("playwright");
const bayrak = (ad) => {
  const e = process.argv.slice(2).find((x) => x.startsWith(`--${ad}=`));
  return e ? e.slice(ad.length + 3) : null;
};
const bilinmeyen = process.argv.slice(2).filter((x) => !/^--(taban|posta|cikti)=/.test(x) && !["--kisitli", "--kor-deneme"].includes(x));
if (bilinmeyen.length) { console.error(`Tanınmayan argüman: ${bilinmeyen.join(" ")}`); process.exit(2); }
const TABAN = bayrak("taban") ?? "http://localhost:3126";
const POSTA = bayrak("posta") ?? "http://127.0.0.1:3129";
const CIKTI = bayrak("cikti") ?? "docs/kanit/bakim";
const KISITLI = process.argv.includes("--kisitli");
const KOR = process.argv.includes("--kor-deneme");
const YOL = "/panel/platform/bakim";

const kusurlar = [];
const kayit = {};
const bildir = (k) => { kusurlar.push(k); console.log(`    ✗ ${k}`); };
const gecti = (k) => console.log(`    ✓ ${k}`);
const bilgi = (k) => console.log(`    · ${k}`);

const sorgu = async (sql) => {
  const y = await fetch(`${TABAN}/onizleme-sorgu?sql=${encodeURIComponent(sql)}`);
  const g = await y.json();
  if (!y.ok || g.hata) throw new Error(`sorgu düştü: ${g.hata ?? y.status} — ${sql}`);
  return g.rows;
};
const postaKaydi = async () => (await (await fetch(`${POSTA}/__kayit`)).json()).kayit;
const postaAyari = (dusen) => fetch(`${POSTA}/__ayar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ dusen }) });
const postaSifirla = () => fetch(`${POSTA}/__sifirla`, { method: "POST" });
const adresler = (liste) => [...new Set(liste.flatMap((m) => m.kime))].sort();

/* Sahte sağlayıcı ayakta mı: ölçüm ondan okunuyor, sessizce boş
   dönmesi "posta gitmedi" diye yanlış okunurdu. */
try { await postaKaydi(); } catch { console.error(`Sahte posta sağlayıcısı ${POSTA} adresinde yok. node scripts/sahte-posta.mjs ile başlatın.`); process.exit(2); }

const tarayici = await chromium.launch();
/*
  TÜRKÇE YEREL AYAR: `datetime-local` kutusunu TARAYICI biçimliyor.
  Varsayılan en-US kurulumda kanıt görselleri "12/01/2026, 04:45 PM"
  yazıyordu — kullanıcının gördüğü şey değil. Saat dilimi BİLEREK
  kabın UTC'si olarak bırakıldı: dilimi tarayıcıya sabitlemek,
  dilimsiz biçimlenen bir tarihi "doğru" gösterir ve saat dilimi
  denetiminin yakaladığı hata sınıfını görselde gizlerdi.
*/
const baglam = await tarayici.newContext({ viewport: { width: 1440, height: 900 }, locale: "tr-TR" });
const sayfa = await baglam.newPage();

/* ---------------------------------------------------------------- */
/* YETKİSİZ KOŞU                                                     */
/* ---------------------------------------------------------------- */
if (KISITLI) {
  console.log("TEKNİK ROL (sistem alanı kapalı)");
  const yanit = await sayfa.goto(`${TABAN}${YOL}`, { waitUntil: "networkidle" });
  const ekran = await sayfa.evaluate(() => ({
    metin: document.body.innerText.replace(/\s+/g, " "),
    form: Boolean(document.querySelector('form.kayit-formu [name="baslik"]')),
  }));
  /*
    DURUM KODU 200 BEKLENİYOR, 404 DEĞİL: app/panel/loading.tsx bütün
    panel sayfalarını tek Suspense sınırına alıyor, bu yüzden
    `notFound()` 404 EKRANINI gösterir ama HTTP 200 döner ("yumuşak
    404", AGENTS.md'de bilerek böyle bırakıldı — sayfa oturum
    arkasında, içerik hiç render edilmiyor). Ölçülen şey kod değil,
    EKRANIN KAPALI OLDUĞU.
  */
  bilgi(`HTTP ${yanit.status()} (panelde yumuşak 404 bekleniyor)`);
  kayit.ekran = { http: yanit.status(), formCizildi: ekran.form, metin: ekran.metin.slice(0, 200) };
  if (ekran.form) bildir("yayımlama formu çizildi: ekran kapalı değil");
  else gecti("yayımlama formu çizilmedi");
  if (/Bu sayfa açılamıyor|SAYFA BULUNAMADI/.test(ekran.metin)) gecti("panelin 'bulunamadı' ekranı gösterildi");
  else bildir(`beklenen 404 ekranı yok: ${ekran.metin.slice(0, 120)}`);

  /*
    SUNUCU İŞLEMİ DOĞRUDAN: form yok ama işlem uç noktası var.
    Next, betiksiz tarayıcı için formu `$ACTION_ID_<kimlik>` alanıyla
    gönderiyor; aynı gönderimi elle kuruyoruz. Kimlikler yetkili
    koşuda kaydedilmişti (kanit/bakim/islem-kimlikleri.json);
    yoksa bu adım ATLANMIŞ sayılır, "temiz" sayılmaz.
    (AGENTS.md: menüden gizlemek tek başına yeterli değil.)
  */
  let kimlikler = [];
  try { kimlikler = JSON.parse(await (await import("node:fs/promises")).readFile(`${CIKTI}/islem-kimlikleri.json`, "utf8")); } catch { /* yok */ }
  if (!kimlikler.length) bildir("işlem kimlikleri bulunamadı: doğrudan çağrı ATLANDI (önce yetkili koşuyu çalıştırın)");
  else {
    const once = (await sorgu("select count(*)::int as n from platform_bakim_duyurulari"))[0].n;
    for (const kimlik of kimlikler) {
      const govde = new FormData();
      govde.set(`$ACTION_ID_${kimlik}`, "");
      govde.set("istek_anahtari", randomUUID());
      govde.set("baslik", "Yetkisiz deneme");
      govde.set("mesaj", "Bu kayıt oluşmamalı.");
      govde.set("baslangic", "2026-12-20T02:00");
      govde.set("bitis", "2026-12-20T04:00");
      govde.set("urun", "arvolab");
      govde.set("duyuru_id", randomUUID());
      govde.set("kanal", "eposta");
      const y = await fetch(`${TABAN}${YOL}`, { method: "POST", body: govde, redirect: "manual" });
      bilgi(`doğrudan çağrı ${kimlik.slice(0, 8)}… → HTTP ${y.status}`);
    }
    const sonra = (await sorgu("select count(*)::int as n from platform_bakim_duyurulari"))[0].n;
    kayit.dogrudanCagri = { kimlikler, once, sonra };
    if (sonra === once) gecti(`doğrudan çağrı yazmadı: duyuru sayısı ${once} → ${sonra}`);
    else bildir(`doğrudan çağrı YAZDI: duyuru sayısı ${once} → ${sonra}`);
  }
  await tarayici.close();
  await mkdir(CIKTI, { recursive: true });
  await writeFile(`${CIKTI}/kisitli.json`, JSON.stringify({ kusurlar, kayit }, null, 2));
  console.log(kusurlar.length ? `\n${kusurlar.length} kusur` : "\nTemiz");
  process.exit(kusurlar.length ? 1 : 0);
}

/* ---------------------------------------------------------------- */
/* YETKİLİ KOŞU                                                      */
/* ---------------------------------------------------------------- */
console.log(`KURUCU · taban ${TABAN}${KOR ? " · KÖR DENEME (düşmesi gerekir)" : ""}`);
await fetch(`${TABAN}/onizleme-sifirla`, { method: "POST" });
await postaSifirla();
await postaAyari(null);

/** Formu doldurup yayımlar; dönen değer sayfanın bildirim metni. */
async function yayimla({ baslik, mesaj, urunler, baslangic, bitis, anahtar }) {
  await sayfa.goto(`${TABAN}${YOL}`, { waitUntil: "networkidle" });
  const kullanilan = await sayfa.evaluate(async (g) => {
    const yaz = (el, deger) => {
      const tip = el.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(tip.prototype, "value").set.call(el, deger);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const f = document.querySelector("form.kayit-formu");
    yaz(f.querySelector('[name="baslik"]'), g.baslik);
    yaz(f.querySelector('[name="mesaj"]'), g.mesaj);
    yaz(f.querySelector('[name="baslangic"]'), g.baslangic);
    yaz(f.querySelector('[name="bitis"]'), g.bitis);
    const anahtarAlani = f.querySelector('[name="istek_anahtari"]');
    if (g.anahtar) yaz(anahtarAlani, g.anahtar);
    for (const k of f.querySelectorAll('[name="urun"]')) k.checked = g.urunler.includes(k.value);
    return anahtarAlani.value;
  }, { baslik, mesaj, urunler, baslangic, bitis, anahtar: anahtar ?? null });
  /* GERÇEK DÜĞME: form.requestSubmit() sunucu işlemini
     çalıştırmıyor — önceki dilimde ölçüldü, enjeksiyon testi
     bu yüzden kör kalmıştı. */
  await sayfa.getByRole("button", { name: "Bakımı yayımla" }).click();
  await sayfa.waitForLoadState("networkidle");
  await sayfa.waitForTimeout(900);
  /*
    BİLDİRİM KUTUSUNDAN, sayfanın gövdesinden DEĞİL (30.11.2026).
    İlk ölçüm `document.body.innerText` içinde "bitiş" arıyordu ve
    formun "Bitiş (Türkiye saati)" ETİKETİNE takılıp geçersiz aralık
    senaryosunu HER ZAMAN geçiriyordu. Yanlış geçen bir kabul,
    hiç yazılmamış bir kabulden kötüdür.
  */
  const bildirim = await sayfa.evaluate(() => {
    const kutu = document.querySelector(".panel-toast .panel-toast-body");
    return (kutu?.textContent ?? "").replace(/\s+/g, " ").trim();
  });
  return { anahtar: kullanilan, bildirim };
}

const SON = "select id, baslik, urunler, yayimlandi from platform_bakim_duyurulari order by olusturuldu desc limit 1";
const gonderimler = (id) => sorgu(`select kanal, hedef, durum from platform_bakim_gonderimleri where duyuru_id = '${id}' order by kanal, hedef`);

/* --- 1. ArvoLab'a özel hedefleme ---------------------------------- */
console.log("\n1 · ArvoLab'a özel hedefleme");
{
  await yayimla({ baslik: "Kabul 1 ArvoLab", mesaj: "ArvoLab kısa süre kapalı.", urunler: ["arvolab"], baslangic: "2026-12-10T02:00", bitis: "2026-12-10T04:00" });
  const [duyuru] = await sorgu(SON);
  if (!duyuru || duyuru.baslik !== "Kabul 1 ArvoLab") { bildir("duyuru kaydedilmedi"); }
  else {
    const satirlar = await gonderimler(duyuru.id);
    /* Beklenen alıcı KURALDAN değil VERİDEN: hedef ürünün lisansı
       açık kurumlar (Arvo'nun kendi kaydı hariç). Beklentiyi elle
       yazmak, kuralı kendi kopyasıyla sınamak olurdu. */
    const beklenen = (await sorgu(`
      select o.id from organizations o
       join organization_product_licenses pl on pl.organization_id = o.id
       where o.kind <> 'internal' and pl.product = 'arvolab' and pl.status in ('active','trialing','past_due')
       order by 1`)).map((r) => r.id);
    const panel = satirlar.filter((s) => s.kanal === "panel").map((s) => s.hedef).sort();
    if (JSON.stringify(panel) === JSON.stringify([...beklenen].sort())) gecti(`panel alıcıları hedef üründen: ${panel.length} kurum`);
    else bildir(`panel alıcıları eşleşmedi: ${JSON.stringify(panel)} ≠ ${JSON.stringify(beklenen)}`);

    const disarida = (await sorgu(`
      select o.id, o.name from organizations o
       where o.kind <> 'internal' and o.id not in (
         select pl.organization_id from organization_product_licenses pl
          where pl.product = 'arvolab' and pl.status in ('active','trialing','past_due'))
       order by 2`));
    const sizan = disarida.filter((o) => satirlar.some((s) => s.hedef === o.id));
    if (!disarida.length) bildir("hedef dışı kurum yok: bu senaryo hiçbir şey ölçmüyor");
    else if (!sizan.length) gecti(`hedef dışı ${disarida.length} kurum almadı`);
    else bildir(`hedef dışı kuruma gitti: ${sizan.map((o) => o.name).join(", ")}`);

    const postalar = adresler(await postaKaydi());
    /* ArvoLab'ın BİREYSEL abonesi almalı, başka ürünün abonesi
       ALMAMALI: ikisi de veriden okunuyor. */
    const arvolabAbone = (await sorgu("select email from product_subscribers where product = 'arvolab' and status in ('active','trialing','past_due')")).map((r) => r.email);
    const otekiAbone = (await sorgu("select email from product_subscribers where product <> 'arvolab'")).map((r) => r.email);
    if (arvolabAbone.every((a) => postalar.includes(a))) gecti(`ArvoLab bireysel abonesi aldı (${arvolabAbone.join(", ")})`);
    else bildir(`ArvoLab bireysel abonesi almadı: ${JSON.stringify(arvolabAbone)} ∉ ${JSON.stringify(postalar)}`);
    const yanlis = otekiAbone.filter((a) => postalar.includes(a));
    if (!otekiAbone.length) bildir("başka ürünün abonesi yok: negatif kontrol ölçmüyor");
    else if (!yanlis.length) gecti(`başka ürünün abonesi almadı (${otekiAbone.join(", ")})`);
    else bildir(`başka ürünün abonesine gitti: ${yanlis.join(", ")}`);
    kayit.senaryo1 = { duyuru: duyuru.id, panel, postalar };
  }
}

/* --- 2. Çoklu ürün + ortak alıcı ---------------------------------- */
console.log("\n2 · Çoklu ürün, ortak alıcı");
{
  await postaSifirla();
  await yayimla({ baslik: "Kabul 2 Çoklu", mesaj: "ArvoOS ve ArvoLab birlikte kapalı.", urunler: ["arvolab", "arvoos"], baslangic: "2026-12-11T02:00", bitis: "2026-12-11T05:00" });
  const [duyuru] = await sorgu(SON);
  const satirlar = await gonderimler(duyuru.id);
  /* ORTAK ALICI GERÇEKTEN VAR MI: iki hedef ürüne de uyan bir kurum
     yoksa senaryo hiçbir şey ölçmez. */
  const ortak = (await sorgu(`
    select o.id, o.name from organizations o
     where o.kind <> 'internal'
       and exists (select 1 from organization_product_licenses pl where pl.organization_id = o.id and pl.product = 'arvolab' and pl.status in ('active','trialing','past_due'))
       and o.id in (select organization_id from organization_licenses where license_status in ('active','trialing','past_due'))`));
  if (!ortak.length) bildir("iki hedef ürüne de uyan kurum yok: tekilleştirme ölçülmüyor");
  else bilgi(`ortak alıcı: ${ortak.map((o) => o.name).join(", ")}`);
  for (const o of ortak) {
    const n = satirlar.filter((s) => s.kanal === "panel" && s.hedef === o.id).length;
    if (n === 1) gecti(`${o.name}: panel bildirimi 1 kez`);
    else bildir(`${o.name}: panel bildirimi ${n} kez`);
  }
  const cift = await sorgu(`select kanal, hedef, count(*)::int as n from platform_bakim_gonderimleri where duyuru_id = '${duyuru.id}' group by 1,2 having count(*) > 1`);
  if (!cift.length) gecti("hiçbir alıcı aynı kanalda iki satır almadı");
  else bildir(`yinelenen gönderim: ${JSON.stringify(cift)}`);
  const postalar = await postaKaydi();
  const cokKez = Object.entries(postalar.flatMap((m) => m.kime).reduce((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {})).filter(([, n]) => n > 1);
  if (!cokKez.length) gecti(`her adrese bir posta (${adresler(postalar).length} adres)`);
  else bildir(`aynı adrese birden çok posta: ${JSON.stringify(cokKez)}`);
  kayit.senaryo2 = { duyuru: duyuru.id, adresler: adresler(postalar) };
}

/* --- 3. Geçersiz saat aralığı ------------------------------------- */
console.log("\n3 · Geçersiz saat aralığı");
{
  const once = (await sorgu("select count(*)::int as n from platform_bakim_duyurulari"))[0].n;
  const { bildirim } = await yayimla({ baslik: "Kabul 3 Ters", mesaj: "Bu kayıt oluşmamalı.", urunler: ["arvolab"], baslangic: "2026-12-12T05:00", bitis: "2026-12-12T03:00" });
  const sonra = (await sorgu("select count(*)::int as n from platform_bakim_duyurulari"))[0].n;
  if (sonra === once) gecti(`sunucu reddetti: duyuru sayısı ${once} → ${sonra}`);
  else bildir(`geçersiz aralık KAYDEDİLDİ: ${once} → ${sonra}`);
  kayit.senaryo3 = { once, sonra, bildirim };
  if (!bildirim) bildir("bildirim kutusu boş: gerekçe kullanıcıya gösterilmedi");
  else if (/bitiş|aralık|sonra olmalı/i.test(bildirim)) gecti(`kullanıcıya Türkçe gerekçe yazıldı: "${bildirim.slice(0, 120)}"`);
  else bildir(`gerekçe anlaşılır değil: "${bildirim.slice(0, 160)}"`);
}

/* --- 4. Kanal hatası ---------------------------------------------- */
console.log("\n4 · Kanal hatası (e-posta düşüyor, panel gidiyor)");
let dusenDuyuru = null;
{
  await postaSifirla();
  /* Hedef adres VERİDEN: kurum yetkilisinin adresi düşürülüyor,
     bireysel abonenin adresi gidiyor — böylece kanal "kısmen". */
  const [yetkili] = await sorgu(`
    select u.email from auth.users u
     join organization_memberships m on m.user_id = u.id
     join organizations o on o.id = m.organization_id
     where o.kind <> 'internal' and m.role = 'owner'
       and o.id in (select organization_id from organization_product_licenses where product = 'arvolab' and status in ('active','trialing','past_due'))
     limit 1`);
  if (!yetkili) bildir("ArvoLab kurumunun yetkili adresi yok: kanal hatası ölçülmüyor");
  else {
    await postaAyari(yetkili.email);
    bilgi(`düşürülen adres: ${yetkili.email}`);
    await yayimla({ baslik: "Kabul 4 Kanal", mesaj: "E-posta sağlayıcısı düşecek.", urunler: ["arvolab"], baslangic: "2026-12-13T02:00", bitis: "2026-12-13T04:00" });
    const [duyuru] = await sorgu(SON);
    dusenDuyuru = duyuru.id;
    const ozet = await sorgu(`select kanal, tamam, hata, suruyor from platform_bakim_ozeti where duyuru_id = '${duyuru.id}' order by kanal`);
    const panel = ozet.find((o) => o.kanal === "panel");
    const eposta = ozet.find((o) => o.kanal === "eposta");
    if (panel && panel.hata === 0 && panel.tamam > 0) gecti(`panel kanalı etkilenmedi: ${panel.tamam} tamam, ${panel.hata} hata`);
    else bildir(`panel kanalı bozuldu: ${JSON.stringify(panel)}`);
    if (eposta && eposta.hata > 0) gecti(`e-posta kanalı düşen alıcıyı işaretledi: ${eposta.tamam} tamam, ${eposta.hata} hata`);
    else bildir(`e-posta hatası kaydedilmedi: ${JSON.stringify(eposta)}`);
    const ekran = await sayfa.evaluate(() => document.body.innerText.replace(/\s+/g, " "));
    if (/Kısmen gitti|Gönderilemedi/.test(ekran)) gecti("ekran gerçek kanal sonucunu yazıyor");
    else bildir("ekran kanal hatasını göstermedi");
    const dusenPosta = (await postaKaydi()).flatMap((m) => m.kime).filter((a) => a === yetkili.email);
    if (!dusenPosta.length) gecti("düşen adrese posta yazılmadı");
    else bildir(`düşen adres sağlayıcıya işlenmiş görünüyor: ${dusenPosta.length}`);
    kayit.senaryo4 = { duyuru: duyuru.id, ozet };
  }
}

/* --- 5. Yeniden deneme -------------------------------------------- */
console.log("\n5 · Yeniden deneme (yalnızca düşen alıcı)");
if (dusenDuyuru) {
  await postaAyari(null);
  const oncePosta = await postaKaydi();
  const onceSayim = oncePosta.flatMap((m) => m.kime).reduce((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {});
  await sayfa.goto(`${TABAN}${YOL}`, { waitUntil: "networkidle" });
  const dugmeler = sayfa.getByRole("button", { name: "Düşenleri yeniden dene" });
  const adet = await dugmeler.count();
  if (!adet) bildir("yeniden deneme düğmesi görünmüyor");
  else {
    bilgi(`yeniden deneme düğmesi: ${adet} kanal`);
    await dugmeler.first().click();
    await sayfa.waitForLoadState("networkidle");
    await sayfa.waitForTimeout(900);
    const ozet = await sorgu(`select kanal, tamam, hata, suruyor from platform_bakim_ozeti where duyuru_id = '${dusenDuyuru}' order by kanal`);
    const eposta = ozet.find((o) => o.kanal === "eposta");
    if (eposta && eposta.hata === 0 && eposta.tamam > 0) gecti(`e-posta kanalı tamamlandı: ${eposta.tamam} tamam, ${eposta.hata} hata`);
    else bildir(`yeniden deneme düşeni kurtarmadı: ${JSON.stringify(eposta)}`);
    const sonraSayim = (await postaKaydi()).flatMap((m) => m.kime).reduce((a, x) => ({ ...a, [x]: (a[x] ?? 0) + 1 }), {});
    const ikinciGiden = Object.entries(sonraSayim).filter(([a, n]) => n > (onceSayim[a] ?? 0) + (a in onceSayim ? 0 : 0) && (onceSayim[a] ?? 0) > 0);
    if (!ikinciGiden.length) gecti("başarılı alıcıya ikinci posta gitmedi");
    else bildir(`başarılı alıcıya ikinci posta: ${JSON.stringify(ikinciGiden)}`);
    kayit.senaryo5 = { ozet, onceSayim, sonraSayim };
  }
}

/* --- 6. Çift tıklama / aynı istek anahtarı ------------------------ */
console.log(`\n6 · Çift tıklama${KOR ? " — KÖR DENEME: tekilleştirme devre dışı" : ""}`);
{
  await postaSifirla();
  const anahtar = randomUUID();
  const ilk = await yayimla({ baslik: "Kabul 6 Çift", mesaj: "Aynı anahtarla iki gönderim.", urunler: ["arvolab"], baslangic: "2026-12-14T02:00", bitis: "2026-12-14T04:00", anahtar });
  const araPosta = (await postaKaydi()).length;
  /* İKİNCİ GÖNDERİM: tarayıcının çift tıklamasıyla aynı şey —
     AYNI form, AYNI anahtar. Kör denemede yeni anahtar veriliyor. */
  const ikinci = await yayimla({ baslik: "Kabul 6 Çift", mesaj: "Aynı anahtarla iki gönderim.", urunler: ["arvolab"], baslangic: "2026-12-14T02:00", bitis: "2026-12-14T04:00", anahtar: KOR ? randomUUID() : anahtar });
  /* ÖLÇÜMÜN KENDİSİ DOĞRU MU: iki gönderim gerçekten aynı anahtarı
     mı taşıdı? Gizli alana yazamadığımız bir durumda senaryo
     "tekilleştirme çalışmıyor" diye okunurdu. */
  if (!KOR && ilk.anahtar !== ikinci.anahtar) bildir(`iki gönderim farklı anahtar taşıdı (${ilk.anahtar?.slice(0, 8)} ≠ ${ikinci.anahtar?.slice(0, 8)}): senaryo kurulamadı`);
  else bilgi(`gönderimlerin anahtarı: ${ilk.anahtar?.slice(0, 8)}… / ${ikinci.anahtar?.slice(0, 8)}…`);
  /* Kayıt İSTEK ANAHTARIYLA aranıyor, başlıkla değil: önizleme
     veritabanı koşular arasında TEMİZLENMİYOR ve aynı başlıklı eski
     kayıtlar "ikinci duyuru açıldı" diye okunuyordu — ölçüm hatası,
     ürün hatası değil. */
  const anahtarlar = [...new Set([ilk.anahtar, ikinci.anahtar])].map((a) => `'${a}'`).join(",");
  const duyurular = await sorgu(`select id, istek_anahtari from platform_bakim_duyurulari where istek_anahtari in (${anahtarlar})`);
  if (duyurular.length === 1) gecti("ikinci gönderim yeni duyuru açmadı");
  else bildir(`ikinci duyuru açıldı: ${duyurular.length} kayıt`);
  const cift = await sorgu(`select duyuru_id, kanal, hedef, count(*)::int as n from platform_bakim_gonderimleri where duyuru_id in (${duyurular.map((d) => `'${d.id}'`).join(",") || "null"}) group by 1,2,3 having count(*) > 1`);
  if (!cift.length) gecti("aynı alıcıya ikinci gönderim satırı yok");
  else bildir(`yinelenen gönderim: ${JSON.stringify(cift)}`);
  const sonPosta = (await postaKaydi()).length;
  if (sonPosta === araPosta) gecti(`ikinci gönderimde posta çıkmadı (${araPosta} → ${sonPosta})`);
  else bildir(`ikinci gönderimde posta çıktı: ${araPosta} → ${sonPosta}`);
  kayit.senaryo6 = { duyurular: duyurular.length, araPosta, sonPosta };
}

/* --- 7. Doğrudan çağrının KÖR OLMADIĞI (yetkili tarafta yazıyor) --- */
console.log("\n7 · Doğrudan sunucu çağrısı (yetkili koşuda yazmalı)");
let islemKimlikleri = [];
{
  await sayfa.goto(`${TABAN}${YOL}`, { waitUntil: "networkidle" });
  islemKimlikleri = await sayfa.evaluate(() => [...new Set((document.documentElement.outerHTML.match(/\$ACTION_ID_[a-f0-9]+/g) ?? []).map((x) => x.replace("$ACTION_ID_", "")))]);
  /*
    Yetkisiz koşu aynı gönderimi yapıyor ve "yazmadı" diyor. O cümle
    ancak gönderimin BİÇİMİ DOĞRUYSA bir şey söyler: burada aynı
    gönderim yetkili oturumda yapılıyor ve YAZMASI isteniyor.
    Önceki dilimde enjeksiyon testi tam bu yüzden kör kalmıştı.
  */
  const anahtar = randomUUID();
  let yazan = null;
  for (const kimlik of islemKimlikleri) {
    const govde = new FormData();
    govde.set(`$ACTION_ID_${kimlik}`, "");
    govde.set("istek_anahtari", anahtar);
    govde.set("baslik", "Kabul 7 Doğrudan");
    govde.set("mesaj", "Doğrudan sunucu çağrısı.");
    govde.set("baslangic", "2026-12-15T02:00");
    govde.set("bitis", "2026-12-15T04:00");
    govde.set("urun", "arvolab");
    const y = await fetch(`${TABAN}${YOL}`, { method: "POST", body: govde, redirect: "manual" });
    const satir = await sorgu(`select count(*)::int as n from platform_bakim_duyurulari where istek_anahtari = '${anahtar}'`);
    bilgi(`${kimlik.slice(0, 8)}… → HTTP ${y.status}, kayıt ${satir[0].n}`);
    if (satir[0].n) { yazan = kimlik; break; }
  }
  if (yazan) gecti(`doğrudan çağrı yetkili oturumda yazdı (${yazan.slice(0, 8)}…): yetkisiz ölçümü kör değil`);
  else bildir("doğrudan çağrı yetkili oturumda da yazmadı: yetkisiz ölçümü HİÇBİR ŞEY söylemiyor");
  kayit.senaryo7 = { islemKimlikleri, yazan };
}

/* --- Görsel kanıt ------------------------------------------------- */
if (!KOR) {
  console.log("\nGörsel kanıt");
  await mkdir(CIKTI, { recursive: true });
  for (const [tema, boy, ad] of [["light", { width: 1440, height: 900 }, "masaustu-acik"], ["dark", { width: 1440, height: 900 }, "masaustu-koyu"], ["light", { width: 390, height: 844 }, "mobil-acik"], ["dark", { width: 390, height: 844 }, "mobil-koyu"]]) {
    await sayfa.setViewportSize(boy);
    await sayfa.emulateMedia({ colorScheme: tema });
    await sayfa.goto(`${TABAN}${YOL}`, { waitUntil: "networkidle" });
    await sayfa.waitForTimeout(500);
    await sayfa.screenshot({ path: `${CIKTI}/${ad}.png`, fullPage: true });
    bilgi(`${ad}.png`);
  }
  /* İşlem kimlikleri yetkisiz koşu için saklanıyor. */
  await writeFile(`${CIKTI}/islem-kimlikleri.json`, JSON.stringify(islemKimlikleri, null, 2));
  bilgi(`işlem kimlikleri: ${islemKimlikleri.length}`);
  await writeFile(`${CIKTI}/olcum.json`, JSON.stringify({ kusurlar, kayit }, null, 2));
}

await tarayici.close();
if (KOR) {
  console.log(kusurlar.length ? `\nKÖR DENEME DOĞRU: ${kusurlar.length} kusur bildirildi (denetim görüyor)` : "\nKÖR DENEME BAŞARISIZ: tekilleştirme kapalıyken de temiz dedi");
  process.exit(kusurlar.length ? 0 : 1);
}
console.log(kusurlar.length ? `\n${kusurlar.length} kusur` : "\nTemiz");
process.exit(kusurlar.length ? 1 : 0);
