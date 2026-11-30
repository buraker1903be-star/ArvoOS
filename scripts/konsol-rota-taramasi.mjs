/*
  YÖNETİM MERKEZİ — 30 ROTANIN TARAMASI (30.11.2026).

  Envanterdeki her rotayı üç boyda (1440×900, 390×844, 390×667) ve iki
  temada açıp dört şeyi ÖLÇER. Gözle bakmak otuz rotada ölçek
  tutmuyor; bir sayı ya düşüyor ya düşmüyor.

   1. ERİŞİM — ilk kayda ya da sayfanın ana eylemine ulaşmak için
      gereken kaydırma. Liste sayfasında ilk satırın TAMAMI, form
      sayfasında birincil düğme. Sıfır ise ekran katlanmanın üstünde.
   2. AÇILIR MENÜLER — her `details.os-menu` tek tek açılıp paneli
      ekranın içinde mi diye bakılıyor. 29.11.2026'da üç ayrı menü
      ekranın solundan taşmış ve bomboş beyaz bir kutu olarak
      görünmüştü; kural tek yerde düzeltildi ama denetimi burada.
   3. KLAVYE ODAK SIRASI — Tab ile gezilen ilk yirmi öğenin ekrandaki
      Y sırasıyla uyumu. CSS `order`/`flex-direction` görsel sırayı
      değiştirir, DOM sırasını DEĞİŞTİRMEZ: Tahsilatlar'da grafik
      mobilde listenin altına alınınca liste 29. durağa düşmüştü.
   4. KABUK TUTARLILIĞI — başlık var mı, yatay taşma var mı, ekranda
      ham hata metni var mı.

  Ölçüm yazmıyor, yalnızca okuyor.

  node scripts/konsol-rota-taramasi.mjs [--taban=<adres>] [--rota=<ad>]
       [--cikti=<dosya.json>] [--kare=<dizin>]

  `--rota` tek bir rotayı ad ya da yol parçasıyla süzer.
  `--kare` verilirse her rota/boy/tema için görüntü de alınır.
*/
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const { chromium } = createRequire(import.meta.url)("playwright");

const bayrak = (ad) => {
  const e = process.argv.slice(2).find((x) => x.startsWith(`--${ad}=`));
  return e ? e.slice(ad.length + 3) : null;
};
const bilinmeyen = process.argv.slice(2).filter((x) => !/^--(taban|rota|cikti|kare)=/.test(x) && !["--kor-deneme", "--sifirla"].includes(x));
if (bilinmeyen.length) {
  console.error(`Tanınmayan argüman: ${bilinmeyen.join(" ")}`);
  console.error("Kullanım: node scripts/konsol-rota-taramasi.mjs [--taban=<adres>] [--rota=<ad>] [--cikti=<dosya>] [--kare=<dizin>]");
  process.exit(2);
}

const TABAN = bayrak("taban") ?? process.env.TABAN ?? "http://localhost:3126";
const SUZGEC = bayrak("rota");
const CIKTI = bayrak("cikti");
const KARE = bayrak("kare");
/*
  KÖR DENEME: liste gövdesinin çocuklarını GÖRSEL olarak ters
  çeviriyor, DOM sırasına dokunmadan. Odak denetiminin aradığı sınıf
  tam olarak bu — CSS görsel sırayı değiştirir, Tab sırasını
  değiştirmez (Tahsilatlar'da grafik mobilde listenin altına alınınca
  liste 29. durağa düşmüştü). Denetim bunu yakalamıyorsa kör demektir.
*/
const KOR_DENEME = process.argv.includes("--kor-deneme");
/*
  AYNI VERİYLE ÖLÇMEK (30.11.2026). Ölçüm önizleme veritabanından
  okuyor ve o veritabanına yazan testler var: yazma akışı denemesi
  bir duyuru gönderdikten sonra Duyuru ekranının geçmiş tablosu
  dolunca hedef "birincil eylem"den "ilk tablo satırı"na kaydı ve
  288 px, 442 px göründü. Rakam değişmişti, ekran değil. `--sifirla`
  taramadan önce tohumu geri yükleyerek koşuları karşılaştırılabilir
  tutuyor.
*/
const SIFIRLA = process.argv.includes("--sifirla");
/*
  Deneme stilini iki kez düzeltmek gerekti ve ikisi de denetimin ne
  ölçtüğünü netleştirdi:

   1. `.kl-liste-govde`yi çevirmek hiçbir şey yapmadı — tek çocuğu
      tablo sarmalayıcısı.
   2. Satırları çevirmek de yakalanmadı, HAKLI OLARAK: beş kısa satır
      ters çevrilince ardışık geri adım bir satır boyu (~55 px), yani
      ekran boyunun çok altında. Denetim küçük geri adımları
      kovalamıyor; aynı satırdaki iki düğme de öyle görünür.

  Denetimin aradığı sınıf bir BÖLÜMÜN yer değiştirmesi. Stil liste
  sütununun çocuklarını çeviriyor: başlık ve sekme rayı görsel olarak
  en alta iner, DOM'da ilk sırada kalır.
*/
const KOR_STIL = ".kl-liste, .talep-akis { display: flex; flex-direction: column-reverse; }";

const BOYLAR = [
  { ad: "1440x900", g: 1440, h: 900 },
  { ad: "390x844", g: 390, h: 844 },
  { ad: "390x667", g: 390, h: 667 },
];
const TEMALAR = ["light", "dark"];

const rotalar = JSON.parse(await readFile("scripts/konsol-rotalari.json", "utf8"))
  .filter((r) => !SUZGEC || r.ad.includes(SUZGEC) || r.yol.includes(SUZGEC));

if (!rotalar.length) {
  console.error(`"${SUZGEC}" ile eşleşen rota yok.`);
  process.exit(2);
}
if (KARE) await mkdir(KARE, { recursive: true });

/*
  SAYFADA ÖLÇÜLENLER. Tarayıcının içinde çalışıyor, bu yüzden tek
  parça bir fonksiyon: dışarıdan yalnızca ekran boyu geçiyor.
*/
const olc = ({ yukseklik }) => {
  const kutu = (e) => {
    if (!e) return null;
    const r = e.getBoundingClientRect();
    return { ust: Math.round(r.top), alt: Math.round(r.bottom), sol: Math.round(r.left), sag: Math.round(r.right) };
  };
  const gorunur = (e) => {
    if (!e) return false;
    const s = getComputedStyle(e);
    if (s.display === "none" || s.visibility === "hidden" || Number(s.opacity) === 0) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  /* Alt gezinme çubuğu görünürse katlanma çizgisi odur. */
  const dock = document.querySelector(".os-dock");
  const dockKutu = dock ? dock.getBoundingClientRect() : null;
  const katlanma = dockKutu && dockKutu.height > 0 ? Math.round(dockKutu.top) : yukseklik;

  /*
    HEDEF: ilk kayıt mı, ana eylem mi?

    Liste sayfasında ilk satır; yoksa sayfanın birincil düğmesi
    (ortak kontrolün birincil biçimi ya da `panel-primary`); o da
    yoksa ilk içerik kartı. Hangisinin ölçüldüğü çıktıya yazılıyor —
    "0 px" demek, neyin 0 olduğunu söylemeden işe yaramaz.
  */
  const adaylar = [
    /*
      TEŞHİS KARTI TABLODAN ÖNCE GELİR. Sistem sağlığı ve Kurulumlar
      "ne bozuldu, neden, ne yapmalı" kartını listenin ÜSTÜNDE
      gösteriyor; o ekranda ilk kayıt odur, tablo satırı değil.
      Kartı saymayıp tabloyu ölçmek, doğru sıralanmış bir ekranı
      "erişimi kötü" diye işaretliyordu (30.11.2026: ilk kart 358,
      ilk tablo satırı 1082 — arada iki tane 339 px'lik kart var).
    */
    [".kl-liste-govde .sy-teshisler > *", "ilk teşhis kartı"],
    [".kl-liste tbody tr", "ilk liste satırı"],
    [".talep-tablo tbody tr", "ilk tablo satırı"],
    [".crm-data-table tbody tr", "ilk tablo satırı"],
    [".k-ios-satir, .os-liste-satir", "ilk satır"],
    /* Genel yedek: ekranın kendi tablo sınıfı olabiliyor. Ürünler
       `.url-tablo` kullanıyor ve liste ölçütlerinin hiçbirine
       uymadığı için hedefi "—" çıkmıştı — ölçülmeyen bir ekran,
       ölçülüp geçen bir ekrandan daha kötüdür. */
    [".os-workspace table tbody tr", "ilk tablo satırı"],
    /* Ortak kontrolün birincil düğmesi `kb-dugme--birincil`
       (lib/konsol/kontrol.ts). İlk sürümde yalnızca eski iki sınıf
       yazılıydı ve ortak düğmeye geçmiş her ekranın ANA EYLEMİ
       ölçümde hiç görünmüyordu. */
    [".kb-dugme--birincil, .os5-dugme--birincil, .panel-primary", "birincil eylem"],
    [".panel-card, .talep-bilgi, .kayit-serit", "ilk kart"],
  ];
  let hedef = null, hedefAd = "—";
  for (const [secici, ad] of adaylar) {
    const hepsi = [...document.querySelectorAll(secici)].filter(gorunur);
    /*
      KAPSAYAN ADAYI ATLA. Ürün detayında `.panel-card` sekmelerin
      TAMAMINI saran 855 px'lik kabuk; "bu kartın tamamını görmek
      için 504 px kaydırmak gerekiyor" ölçümü o yüzden anlamsızdı —
      ölçülen şey bir kayıt değil, sayfanın kendisi. İçinde aynı
      ölçütten başka bir aday barındıran öğe atlanıyor, en içteki
      alınıyor.
    */
    const e = hepsi.find((x) => !hepsi.some((y) => y !== x && x.contains(y))) ?? hepsi[0];
    if (e) { hedef = e; hedefAd = ad; break; }
  }

  /*
    KAYDIRMA: hedefin TAMAMINI görmek için kaç piksel gerekiyor?
    Kaydıran kap sayfanın kendisi olmayabilir (konsolun liste
    sayfalarında sütun kayıyor), bu yüzden hedefin atalarında ilk
    kayabilen kap aranıyor.
  */
  const kayanAta = (e) => {
    for (let n = e?.parentElement; n && n !== document.documentElement; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return n;
    }
    return document.scrollingElement;
  };
  let kaydirma = null, hedefKutu = null;
  if (hedef) {
    hedefKutu = kutu(hedef);
    const kap = kayanAta(hedef);
    const kapAlt = kap === document.scrollingElement
      ? katlanma
      : Math.min(katlanma, Math.round(kap.getBoundingClientRect().bottom));
    kaydirma = Math.max(0, hedefKutu.alt - kapAlt);
  }

  /*
    AÇILIR MENÜLER. Her biri açılıp paneli ekranın içinde mi diye
    ölçülüyor, sonra kapatılıyor. `details` açılınca `toggle`
    tetikleniyor ve konumu düzelten betik (os-menu-kapat.tsx) orada
    çalışıyor — bu yüzden ölçüm bir kare bekliyor.
  */
  const menuler = [];
  for (const d of document.querySelectorAll("details.os-menu")) {
    const etiket = (d.querySelector("summary")?.getAttribute("aria-label")
      || d.querySelector("summary")?.textContent || "?").trim().slice(0, 24);
    menuler.push({ etiket, dugum: d });
  }

  return {
    katlanma,
    hedefAd,
    hedefKutu,
    kaydirma,
    menuSayisi: menuler.length,
    baslik: (document.querySelector("h1, .talep-bas h1, .kl-panel-bas h2")?.textContent ?? "").trim().slice(0, 40),
    /*
      KIRPILMIŞ PARA. Üç noktayla kesilen bir ad zararsız; kesilen bir
      TUTAR yanlış bilgidir. 30.11.2026'da Abonelikler'in istatistik
      kartında ölçüldü: "Tüm zamanlar ₺1.234.567,89 · 98.765,43 US…"
      — iki para birimi tek satıra sığmıyordu ve ikincisi yarım
      kalmıştı (318 px metin, 262 px yer).

      Yalnızca içinde para simgesi ya da ISO kodu geçen, çocuğu
      olmayan öğelere bakılıyor: her kırpılmayı bildiren bir denetim,
      herkesin susturmayı öğrendiği bir denetim olur.
    */
    kirpikPara: [...document.querySelectorAll(".os-workspace *")]
      .filter((e) => !e.children.length && e.scrollWidth > e.clientWidth + 1)
      .filter((e) => /[₺$€]|\b(TRY|USD|EUR)\b/.test(e.textContent ?? ""))
      .slice(0, 3)
      .map((e) => `${(e.textContent ?? "").trim().slice(0, 44)}… (${e.clientWidth}/${e.scrollWidth}px)`),
    /* Yatay taşma: gövdeden geniş çizilen her şey. Konsol kabuğunda
       html/body `overflow-x: clip`, yani taşma GÖRÜNMÜYOR ama içerik
       kesiliyor — ölçmeden fark edilmiyor. */
    yatayTasma: Math.max(0, Math.round((document.querySelector(".panel-content")?.scrollWidth ?? 0)
      - (document.querySelector(".panel-content")?.clientWidth ?? 0))),
    hataMetni: /Bir sorun oluştu|Hata kodu|Application error/.test(document.body.innerText) ? "VAR" : null,
  };
};

if (SIFIRLA) {
  const yanit = await fetch(`${TABAN}/onizleme-sifirla`, { method: "POST" }).catch(() => null);
  if (!yanit?.ok) {
    console.error(`✗ Tohum sıfırlanamadı (${TABAN}/onizleme-sifirla). Önizleme PGlite kipinde mi?`);
    process.exit(2);
  }
  console.log("Tohum sıfırlandı.\n");
}

const tarayici = await chromium.launch({ args: ["--no-sandbox"] });
const sonuclar = [];
let kusurSayisi = 0;

for (const rota of rotalar) {
  for (const boy of BOYLAR) {
    for (const tema of TEMALAR) {
      const mob = boy.g <= 860;
      const baglam = await tarayici.newContext({
        viewport: { width: boy.g, height: boy.h },
        hasTouch: mob, isMobile: mob, colorScheme: tema,
      });
      const sayfa = await baglam.newPage();
      const kayit = { rota: rota.ad, yol: rota.yol, boy: boy.ad, tema, kusurlar: [] };
      try {
        const yanit = await sayfa.goto(TABAN + rota.yol, { waitUntil: "domcontentloaded", timeout: 120000 });
        kayit.durum = yanit?.status() ?? null;
        await sayfa.evaluate((t) => document.documentElement.setAttribute("data-theme", t), tema);
        if (KOR_DENEME) await sayfa.addStyleTag({ content: KOR_STIL });
        await sayfa.waitForTimeout(900);

        const o = await sayfa.evaluate(olc, { yukseklik: boy.h });
        Object.assign(kayit, {
          baslik: o.baslik, hedef: o.hedefAd, kaydirma: o.kaydirma,
          yatayTasma: o.yatayTasma, menuSayisi: o.menuSayisi,
        });
        if (o.hataMetni) kayit.kusurlar.push("ekranda hata metni");
        for (const kirpik of o.kirpikPara) kayit.kusurlar.push(`kırpılmış tutar: ${kirpik}`);
        if (o.yatayTasma > 1) kayit.kusurlar.push(`yatay taşma ${o.yatayTasma}px`);
        if (!o.baslik) kayit.kusurlar.push("başlık yok");

        /* Menüler tek tek: aç → ölç → kapat. */
        const menuSonuc = await sayfa.evaluate(async () => {
          const cikti = [];
          const gen = document.documentElement.clientWidth;
          for (const d of document.querySelectorAll("details.os-menu")) {
            const ozet = d.querySelector("summary");
            const etiket = (ozet?.getAttribute("aria-label") || ozet?.textContent || "?").trim().slice(0, 24);
            if (!ozet || !ozet.getBoundingClientRect().width) continue;
            d.open = true;
            d.dispatchEvent(new Event("toggle"));
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
            const liste = d.querySelector(".os-menu-list");
            const r = liste?.getBoundingClientRect();
            cikti.push({
              etiket,
              sigiyor: r ? r.left >= -1 && r.right <= gen + 1 : null,
              sol: r ? Math.round(r.left) : null, sag: r ? Math.round(r.right) : null, gen,
            });
            d.open = false;
          }
          return cikti;
        });
        kayit.menuler = menuSonuc;
        for (const m of menuSonuc) {
          if (m.sigiyor === false) kayit.kusurlar.push(`menü ekran dışında: ${m.etiket} (${m.sol}…${m.sag} / ${m.gen}px)`);
        }

        /*
          KLAVYE ODAK SIRASI. Tab'la ilerleyip her durağın Y'sini
          alıyoruz; geriye doğru BÜYÜK bir sıçrama (bir ekran boyundan
          fazla yukarı) görsel sırayla DOM sırasının ayrıştığı yerdir.
          Küçük geri adımlar olağan: aynı satırdaki iki düğme.
        */
        await sayfa.evaluate(() => document.body.focus());
        const duraklar = [];
        for (let i = 0; i < 24; i += 1) {
          await sayfa.keyboard.press("Tab");
          const d = await sayfa.evaluate(() => {
            const e = document.activeElement;
            if (!e || e === document.body) return null;
            const r = e.getBoundingClientRect();
            return {
              y: Math.round(r.top),
              ad: (e.getAttribute("aria-label") || e.textContent || e.tagName).trim().slice(0, 22),
              /*
                SAYFANIN İÇİ Mİ, KABUK MU? Konsol kabuğu içeriği sol
                menüden ÖNCE çiziyor — klavye kullanıcısı menüyü
                atlayıp doğrudan içeriğe gelsin diye, bilerek. Uzun
                bir sayfada içeriğin sonundan menünün başına dönmek
                ekran boyundan büyük bir "geri sıçrama" üretiyor ve
                denetim bunu rota kusuru sanıyordu (30.11.2026:
                Yenilemeler ve Modül matrisi böyle işaretlendi,
                oysa ikisinde de sorun yoktu). Denetim artık yalnızca
                İÇERİK alanındaki duraklara bakıyor; aradığı şey
                CSS `order` ile görsel sırası değiştirilmiş bir
                bölüm (Tahsilatlar'da grafik listenin altına
                alınınca liste 29. durağa düşmüştü).
              */
              icerikte: Boolean(e.closest(".panel-content")),
            };
          });
          if (!d) break;
          duraklar.push(d);
        }
        /*
          TERS ÇİFT SAYISI. Önce "en büyük geri sıçrama ekran boyunu
          aşıyor mu" diye bakılıyordu; o eşik bir BÖLÜMÜN tek ekran
          içinde yer değiştirmesini kaçırıyor (liste sütununun
          çocukları ters çevrildiğinde sıçrama 550 px'te kalıyor ve
          900 px'lik eşiği geçmiyor). Şimdi okuma sırasıyla Tab
          sırası arasındaki uyumsuzluk sayılıyor: i < j iken durak i
          durak j'den AŞAĞIDAYSA bu bir ters çift.

          Satır içi zikzak sayılmıyor (24 px tolerans): aynı satırdaki
          iki düğme ya da iki sütunlu bir form doğru çalışıyor.
        */
        const icerikDuraklari = duraklar.filter((d) => d.icerikte);
        kayit.odakDuraklari = duraklar.length;
        kayit.icerikDuraklari = icerikDuraklari.length;
        let tersCift = 0, toplamCift = 0, ornek = null;
        for (let i = 0; i < icerikDuraklari.length; i += 1) {
          for (let j = i + 1; j < icerikDuraklari.length; j += 1) {
            toplamCift += 1;
            if (icerikDuraklari[i].y > icerikDuraklari[j].y + 24) {
              tersCift += 1;
              if (!ornek) ornek = `${icerikDuraklari[i].ad} (y=${icerikDuraklari[i].y}) → ${icerikDuraklari[j].ad} (y=${icerikDuraklari[j].y})`;
            }
          }
        }
        const oran = toplamCift ? tersCift / toplamCift : 0;
        kayit.odakTersOrani = Number(oran.toFixed(2));
        /* Eşik %20: dörtte bir çift ters ise sıra artık "birkaç
           düğme yan yana" ile açıklanamıyor. */
        if (toplamCift >= 6 && oran > 0.2) {
          kayit.kusurlar.push(`odak sırası görsel sırayı izlemiyor: ${tersCift}/${toplamCift} çift ters (${ornek})`);
        }

        if (KARE) {
          await sayfa.screenshot({ path: `${KARE}/${rota.ad}-${boy.ad}-${tema}.png` });
        }
      } catch (hata) {
        kayit.kusurlar.push(`açılmadı: ${String(hata).slice(0, 90)}`);
      }
      kusurSayisi += kayit.kusurlar.length;
      sonuclar.push(kayit);
      await baglam.close();
    }
  }
  const bu = sonuclar.filter((s) => s.rota === rota.ad);
  const kusur = bu.flatMap((s) => s.kusurlar);
  const kaydirmalar = bu.map((s) => s.kaydirma).filter((x) => x != null);
  console.log(`${kusur.length ? "✗" : "✓"} ${rota.ad.padEnd(26)} ` +
    `hedef: ${bu[0]?.hedef ?? "—"} · kaydırma ${kaydirmalar.length ? Math.min(...kaydirmalar) + "–" + Math.max(...kaydirmalar) : "—"}px` +
    (kusur.length ? `\n    ${[...new Set(kusur)].join("\n    ")}` : ""));
}

await tarayici.close();

if (CIKTI) {
  await writeFile(CIKTI, JSON.stringify(sonuclar, null, 1));
  console.log(`\nAyrıntı → ${CIKTI}`);
}
if (KOR_DENEME) {
  const yakalandi = sonuclar.some((s) => s.kusurlar.some((k) => k.startsWith("odak sırası")));
  console.log(yakalandi
    ? "\n✓ Kör deneme: ters çevrilmiş görsel sıra YAKALANDI. Odak denetimi kör değil."
    : "\n✗ Kör deneme: ters çevrilmiş görsel sıra yakalanmadı — denetim bu hatayı görmüyor.");
  process.exit(yakalandi ? 0 : 3);
}
const kusurluRota = new Set(sonuclar.filter((s) => s.kusurlar.length).map((s) => s.rota));
console.log(kusurSayisi
  ? `\n✗ ${kusurluRota.size}/${rotalar.length} rotada ${kusurSayisi} kusur`
  : `\n✓ ${rotalar.length} rota · ${BOYLAR.length} boy · ${TEMALAR.length} tema: kusur yok`);
process.exit(kusurSayisi ? 1 : 0);
