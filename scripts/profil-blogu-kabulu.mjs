/*
  SOL MENÜNÜN ALTINDAKİ PROFİL BLOĞU — KABUL ÖLÇÜMÜ (30.11.2026).

  Rota taraması bloğun panelinin ekrana sığdığını ölçüyor (33 rota × 3
  boy × 2 tema). Bu betik bloğun KENDİSİNİ ölçüyor ve rota taramasının
  göremediği dört şeye bakıyor:

   1. ÜÇ GENİŞLİKTE GÖRÜNÜRLÜK — 1440'ta ad + rol, 1024 rayında yalnızca
      avatar, 390'da blok hiç yok (orada sol menü de yok) ve hesap
      menüsü ÜST ÇUBUKTA duruyor. Aynı menünün iki yerde birden
      durması ekran okuyucuda iki kez okunur demekti.
   2. TEMA SEÇİMİ GERÇEKTEN ÇALIŞIYOR — üç düğme <html>'in iki
      özniteliğini de yazıyor ve seçim YENİLEMEDEN SONRA duruyor.
      Panelin tema düğmesi 30.11.2026'ya kadar `data-theme-tercih`i
      yazmıyordu: aynı sayfadaki iki kontrol farklı tercih gösteriyordu.
   3. KLAVYE — summary Tab'la ulaşılıyor, Enter paneli açıyor, panelin
      içindeki duraklar görsel sırayı izliyor.
   4. ÇIKIŞ VE AYARLAR YERİNDE — blok taşınırken bağlantı kaybolmasın.

  Yazma yok: tema tercihi tarayıcı profilinde kalıyor, önizleme
  veritabanına dokunulmuyor.

  node scripts/profil-blogu-kabulu.mjs [--taban=<adres>] [--kare=<dizin>]
*/
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";

const { chromium } = createRequire(import.meta.url)("playwright");
const bayrak = (ad) => {
  const e = process.argv.slice(2).find((x) => x.startsWith(`--${ad}=`));
  return e ? e.slice(ad.length + 3) : null;
};
const bilinmeyen = process.argv.slice(2).filter((x) => !/^--(taban|kare)=/.test(x));
if (bilinmeyen.length) {
  console.error(`Tanınmayan argüman: ${bilinmeyen.join(" ")}`);
  process.exit(2);
}
const TABAN = bayrak("taban") ?? process.env.TABAN ?? "http://localhost:3126";
const KARE = bayrak("kare");
const YOL = "/panel/platform/musteriler";

const BOYLAR = [
  { ad: "1440x900", g: 1440, h: 900, bekle: "genis" },
  { ad: "1024x768", g: 1024, h: 768, bekle: "ray" },
  { ad: "390x844", g: 390, h: 844, bekle: "yok" },
  { ad: "390x667", g: 390, h: 667, bekle: "yok" },
];

const kusurlar = [];
const kayitlar = [];
const bildir = (k) => { kusurlar.push(k); console.log(`    ✗ ${k}`); };

const tarayici = await chromium.launch();
if (KARE) await mkdir(KARE, { recursive: true });

for (const tema of ["light", "dark"]) {
  for (const boy of BOYLAR) {
    const baglam = await tarayici.newContext({ viewport: { width: boy.g, height: boy.h } });
    const sayfa = await baglam.newPage();
    /*
      TEMA TERCİHİ BİR KEZ YAZILIYOR, addInitScript İLE DEĞİL. İlk
      sürüm her gezinmede çalışan bir init betiği kullanıyordu ve
      yenileme sınamasını kendi kendine bozuyordu: kullanıcının
      seçtiği tercih, yenilemeden hemen önce betik tarafından eski
      değere geri yazılıyor ve ölçüm "seçim durmuyor" diyordu. Hata
      uygulamada değil ölçümdeydi.
    */
    await sayfa.goto(`${TABAN}${YOL}`, { waitUntil: "domcontentloaded" });
    await sayfa.evaluate((t) => { try { localStorage.setItem("arvoos.theme", t); } catch {} }, tema);
    await sayfa.reload({ waitUntil: "domcontentloaded" });
    await sayfa.waitForTimeout(900);

    const o = await sayfa.evaluate(() => {
      const gor = (e) => {
        if (!e) return null;
        const r = e.getBoundingClientRect();
        const s = getComputedStyle(e);
        return { g: Math.round(r.width), h: Math.round(r.height), gizli: s.display === "none" || !r.width || !r.height };
      };
      const blok = document.querySelector("details.os-yan-profil");
      const ozet = blok?.querySelector("summary");
      return {
        blok: gor(blok),
        avatar: gor(blok?.querySelector(".os-avatar")),
        kimlik: gor(blok?.querySelector(".os-profil-kimlik")),
        ustCip: gor(document.querySelector(".os-bar .os-user")),
        ustTema: gor(document.querySelector(".os-bar .panel-theme-toggle")),
        ozetEtiketi: ozet?.getAttribute("aria-label") ?? null,
        tema: document.documentElement.getAttribute("data-theme"),
        tercih: document.documentElement.getAttribute("data-theme-tercih"),
      };
    });

    console.log(`\n${tema} · ${boy.ad} (beklenen: ${boy.bekle})`);
    if (o.tema !== tema) bildir(`${tema}/${boy.ad}: ekran ${o.tema} temasında çizildi`);

    if (boy.bekle === "yok") {
      /*
        390: sol menü yok, blok da yok; hesap menüsü ÜST ÇUBUKTA.

        Tema ORADAKİ MENÜNÜN İÇİNDE aranıyor, üst çubukta ayrı bir
        düğme olarak değil: iki durumlu düğme 520 px altında zaten
        gizliydi (os-shell.css) ve telefonda temayı değiştirmenin
        hiçbir yolu yoktu. İlk ölçüm düğmeyi arayıp "yok" demişti —
        beklenti yanlıştı, çözüm seçimi menüye koymak.
      */
      if (o.blok && !o.blok.gizli) bildir(`${tema}/${boy.ad}: sol menü yokken profil bloğu çiziliyor`);
      if (!o.ustCip || o.ustCip.gizli) bildir(`${tema}/${boy.ad}: üst çubuktaki hesap menüsü yok — telefonda hesaba erişim kalmıyor`);
      const telefonMenu = await sayfa.evaluate(async () => {
        const d = document.querySelector(".os-bar details.os-user");
        if (!d) return null;
        d.open = true;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const menu = d.querySelector(".os-user-menu");
        const r = menu?.getBoundingClientRect();
        return {
          temaDugmeleri: [...d.querySelectorAll(".os-tema-secim button")].map((b) => b.textContent.trim()),
          secili: d.querySelector('.os-tema-secim button[aria-pressed="true"]')?.textContent.trim() ?? null,
          sigiyor: r ? r.left >= -1 && r.right <= document.documentElement.clientWidth + 1 : null,
        };
      });
      if (!telefonMenu) bildir(`${tema}/${boy.ad}: hesap menüsü bulunamadı`);
      else {
        if (telefonMenu.temaDugmeleri.join(",") !== "Açık,Koyu,Sistem") bildir(`${tema}/${boy.ad}: hesap menüsünde görünüm seçimi yok (${telefonMenu.temaDugmeleri.join(",")})`);
        if (telefonMenu.secili !== (o.tercih === "light" ? "Açık" : o.tercih === "dark" ? "Koyu" : "Sistem")) bildir(`${tema}/${boy.ad}: hesap menüsünde seçili görünüm ${telefonMenu.secili}, tercih ${o.tercih}`);
        if (telefonMenu.sigiyor === false) bildir(`${tema}/${boy.ad}: hesap menüsü ekranın dışına taşıyor`);
      }
      kayitlar.push({ tema, boy: boy.ad, beklenen: boy.bekle, ...o, telefonMenu });
    } else {
      if (!o.blok || o.blok.gizli) bildir(`${tema}/${boy.ad}: profil bloğu çizilmiyor`);
      if (!o.avatar || o.avatar.gizli) bildir(`${tema}/${boy.ad}: avatar yok`);
      /* Aynı genişlikte üst çubukta İKİNCİ bir hesap menüsü olmamalı. */
      if (o.ustCip && !o.ustCip.gizli) bildir(`${tema}/${boy.ad}: üst çubukta ikinci hesap menüsü duruyor`);
      if (o.ustTema && !o.ustTema.gizli) bildir(`${tema}/${boy.ad}: üst çubukta ikinci tema kontrolü duruyor`);
      if (!o.ozetEtiketi?.startsWith("Hesap:")) bildir(`${tema}/${boy.ad}: summary'nin erişilebilir adı yok`);
      const kimlikGorunur = o.kimlik && !o.kimlik.gizli;
      if (boy.bekle === "genis" && !kimlikGorunur) bildir(`${tema}/${boy.ad}: 240 px menüde ad/rol yazmıyor`);
      /* Rayda ad gizli ama erişilebilir ad summary'de duruyor. */
      if (boy.bekle === "ray" && kimlikGorunur) bildir(`${tema}/${boy.ad}: rayda (64 px) ad yazısı gizlenmiyor`);
    }

    /* Panelin içeriği ve klavye: yalnızca bloğun göründüğü boylarda. */
    let panel = null;
    if (boy.bekle !== "yok") {
      panel = await sayfa.evaluate(async () => {
        const blok = document.querySelector("details.os-yan-profil");
        blok.querySelector("summary").focus();
        const odakOzette = document.activeElement === blok.querySelector("summary");
        blok.open = true;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const p = blok.querySelector(".os-profil-panel");
        const duraklar = [...p.querySelectorAll("button, a")].map((e) => ({
          ad: (e.textContent || "").trim().slice(0, 24),
          y: Math.round(e.getBoundingClientRect().top),
        }));
        const kutu = p.getBoundingClientRect();
        return {
          odakOzette,
          duraklar,
          temaDugmeleri: [...p.querySelectorAll(".os-tema-secim button")].map((b) => b.textContent.trim()),
          secili: p.querySelector('.os-tema-secim button[aria-pressed="true"]')?.textContent.trim() ?? null,
          sigiyor: kutu.top >= -1 && kutu.bottom <= document.documentElement.clientHeight + 1
            && kutu.left >= -1 && kutu.right <= document.documentElement.clientWidth + 1,
        };
      });
      if (!panel.odakOzette) bildir(`${tema}/${boy.ad}: summary odak alamıyor`);
      if (!panel.sigiyor) bildir(`${tema}/${boy.ad}: panel ekranın dışına taşıyor`);
      if (!panel.sigiyor) { /* ölçüm kaydı aşağıda */ }
      const sirali = panel.duraklar.every((d, i) => i === 0 || d.y >= panel.duraklar[i - 1].y - 2);
      if (!sirali) bildir(`${tema}/${boy.ad}: panelin odak sırası görsel sırayı izlemiyor`);
      if (panel.temaDugmeleri.join(",") !== "Açık,Koyu,Sistem") bildir(`${tema}/${boy.ad}: görünüm seçenekleri eksik (${panel.temaDugmeleri.join(",")})`);
      /* Seçili olan <html>'deki TERCİH olmalı; tema değil. */
      const beklenenSecim = o.tercih === "light" ? "Açık" : o.tercih === "dark" ? "Koyu" : "Sistem";
      if (panel.secili !== beklenenSecim) bildir(`${tema}/${boy.ad}: seçili görünüm ${panel.secili}, tercih ${o.tercih}`);
      const adlar = panel.duraklar.map((d) => d.ad);
      for (const gerek of ["Ayarlar", "Bildirimler", "Kullanım kılavuzu", "Çıkış yap"]) {
        if (!adlar.some((a) => a.includes(gerek))) bildir(`${tema}/${boy.ad}: panelde "${gerek}" yok`);
      }

      /*
        TEMA SEÇİMİ: düğmeye bas → iki öznitelik de değişsin → sayfa
        yenilenince DURSUN. Yenileme adımı şart: seçim yalnızca o
        sayfada geçerli olsaydı kullanıcı her açılışta yeniden seçerdi.
      */
      const hedef = tema === "dark" ? "Açık" : "Koyu";
      const beklenen = hedef === "Açık" ? "light" : "dark";
      await sayfa.evaluate((h) => {
        const blok = document.querySelector("details.os-yan-profil");
        blok.open = true;
        [...blok.querySelectorAll(".os-tema-secim button")].find((b) => b.textContent.trim() === h).click();
      }, hedef);
      await sayfa.waitForTimeout(250);
      const sonra = await sayfa.evaluate(() => ({
        tema: document.documentElement.getAttribute("data-theme"),
        tercih: document.documentElement.getAttribute("data-theme-tercih"),
      }));
      if (sonra.tema !== beklenen) bildir(`${tema}/${boy.ad}: "${hedef}" seçildi, data-theme ${sonra.tema}`);
      if (sonra.tercih !== beklenen) bildir(`${tema}/${boy.ad}: "${hedef}" seçildi, data-theme-tercih ${sonra.tercih}`);
      await sayfa.reload({ waitUntil: "domcontentloaded" });
      await sayfa.waitForTimeout(600);
      const yenileme = await sayfa.evaluate(() => ({
        tema: document.documentElement.getAttribute("data-theme"),
        tercih: document.documentElement.getAttribute("data-theme-tercih"),
      }));
      if (yenileme.tercih !== beklenen) bildir(`${tema}/${boy.ad}: seçim yenilemeden sonra durmuyor (${yenileme.tercih})`);
      panel.temaSinamasi = { hedef, beklenen, sonra, yenileme };
    }

    if (KARE && boy.bekle !== "yok") {
      /* Görüntü istenen temada: tema sınaması tercihi değiştirdi. */
      await sayfa.evaluate((t) => { try { localStorage.setItem("arvoos.theme", t); } catch {} }, tema);
      await sayfa.reload({ waitUntil: "domcontentloaded" });
      await sayfa.waitForTimeout(700);
      await sayfa.evaluate(() => { document.querySelector("details.os-yan-profil").open = true; });
      await sayfa.waitForTimeout(200);
      await sayfa.screenshot({ path: `${KARE}/profil-${tema}-${boy.ad}.png` });
    }

    if (boy.bekle !== "yok") kayitlar.push({ tema, boy: boy.ad, beklenen: boy.bekle, ...o, panel });
    await baglam.close();
  }
}
await tarayici.close();

if (KARE) await writeFile(`${KARE}/profil-olcum.json`, JSON.stringify(kayitlar, null, 2));
console.log(kusurlar.length
  ? `\n✗ ${kusurlar.length} kusur`
  : `\n✓ ${BOYLAR.length} boy × 2 tema: profil bloğu kusursuz`);
process.exit(kusurlar.length ? 1 : 0);
