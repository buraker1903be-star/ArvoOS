import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MASAUSTU_EN_AZ,
  TELEFON_EN_FAZLA,
  YANMENU_ANAHTARI,
  YANMENU_BETIGI,
  YANMENU_DAR,
  YANMENU_OZNITELIGI,
  darDegeri,
  darMi,
} from "../../lib/konsol/gezinme";

const oku = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("tercih okuma: yalnızca 'dar' dar sayılır", () => {
  assert.equal(darMi(YANMENU_DAR), true);
  /* Kaydı olmayan ya da bozuk değer taşıyan kullanıcı menüyü AÇIK
     görür: menüsüz kalmaktansa geniş başlamak. */
  for (const bozuk of [null, undefined, "", "acik", "DAR", 1, {}]) assert.equal(darMi(bozuk), false);
});

test("tercih yazma: iki değer, tek yazım", () => {
  assert.equal(darDegeri(true), YANMENU_DAR);
  assert.equal(darDegeri(false), "acik");
  assert.equal(darMi(darDegeri(true)), true);
  assert.equal(darMi(darDegeri(false)), false);
});

test("kırılımlar CSS ile aynı sayıları kullanıyor", () => {
  /* CSS değişkeni medya sorgusunda kullanılamıyor; sayı iki yerde
     yazılı ve ayrışırsa tablet görünümü ile tercihin geçerli olduğu
     genişlik birbirini tutmaz. */
  assert.equal(MASAUSTU_EN_AZ, 1200);
  assert.equal(TELEFON_EN_FAZLA, 760);
  const css = oku("app/panel/os/os-yanmenu.css");
  assert.match(css, new RegExp(`min-width:\\s*${MASAUSTU_EN_AZ}px`));
  assert.match(css, new RegExp(`min-width:\\s*${TELEFON_EN_FAZLA + 1}px`));
});

test("ön boyama betiği özniteliği yazıyor ve sekmeler arası eşitliyor", () => {
  /* Betik olmazsa dar tercihli kullanıcı her açılışta menünün
     240 px'ten 64 px'e kaydığını görür. */
  assert.match(YANMENU_BETIGI, new RegExp(YANMENU_ANAHTARI.replace(/\./g, "\\.")));
  assert.match(YANMENU_BETIGI, new RegExp(YANMENU_OZNITELIGI));
  assert.match(YANMENU_BETIGI, /"storage"/);
  const yerlesim = oku("app/layout.tsx");
  assert.match(yerlesim, /YANMENU_BETIGI/, "kök yerleşim ön boyama betiğini gömmüyor");
});

test("dar görünüm kuralları yalnızca masaüstü sorgusunun içinde", () => {
  /*
    Tablet zaten ray; tercihi orada uygulamak bir şeyi değiştirmez ama
    kuralın masaüstü sorgusunun DIŞINA yazılması telefonda alt çubuğun
    yanında bir de menü çizerdi.
  */
  const css = oku("app/panel/os/os-yanmenu.css");
  const bloklar = css.split("@media");
  for (const blok of bloklar.slice(1)) {
    if (!blok.includes(`[${YANMENU_OZNITELIGI}=`)) continue;
    assert.match(blok.split("{")[0], new RegExp(`min-width:\\s*${MASAUSTU_EN_AZ}px`),
      "dar tercih kuralı masaüstü sorgusunun dışında");
  }
  assert.ok(css.includes(`html[${YANMENU_OZNITELIGI}="${YANMENU_DAR}"]`), "dar tercih kuralı hiç yok");
});

test("ray geometrisi masaüstü bloğunda geri alınıyor", () => {
  /*
    30.11.2026'da yaşandı. ArvoLab hizalamasında ray satırına kare bir
    dokunma hedefi verildi (44 × 44) ve kural TABLET sorgusuna
    (`min-width: 761px`) yazıldı. O sorgu masaüstünü de kapsıyor:
    240 px'lik menüde satır 44 px genişliğinde kaldı ve etiketler tek
    harfe kırpıldı ("M", "D", "K"). Ekranda görülmeseydi fark
    edilmezdi — denetim değil göz yakalamıştı.

    Kural: rayın genişlik/kenar boşluğu ne zaman 761 bloğunda
    ayarlanırsa, 1200 bloğu onu açıkça geri almalı. Burada iki
    bloğun İÇERİĞİ karşılaştırılıyor, çünkü sorunun kendisi
    "miras alınan ölçü".
  */
  const css = oku("app/panel/os/os-yanmenu.css");
  const bloklar = css.split("@media").slice(1);
  const koşul = (b: string) => b.split("{")[0];
  const tablet = bloklar.filter((b) => new RegExp(`min-width:\\s*${TELEFON_EN_FAZLA + 1}px`).test(koşul(b)));
  const masaustu = bloklar.filter((b) => new RegExp(`min-width:\\s*${MASAUSTU_EN_AZ}px`).test(koşul(b)));
  assert.ok(tablet.length && masaustu.length, "iki sorgu da bulunamadı");

  const rayKare = tablet.some((b) => /\.os-yan-oge[^{]*\{[^}]*width:\s*44px/.test(b));
  assert.ok(rayKare, "ray satırının kare hedefi tablet sorgusunda yok — kural taşınmışsa bu test de güncellenmeli");

  /* Masaüstü bloğu genişliği ve kenar boşluğunu AÇIKÇA geri alıyor mu. */
  const geriAlim = masaustu.find((b) => /\.os-yan-oge[^{]*\{[^}]*width:\s*100%/.test(b));
  assert.ok(geriAlim, "masaüstü bloğu satır genişliğini 100%'e döndürmüyor: 240 px'lik menüde satır 44 px kalır");
  assert.match(geriAlim!, /margin-inline:\s*0/, "masaüstü bloğu rayın kenar boşluğunu geri almıyor");
});

test("sol menünün birincil sırası onaylı mockup'takiyle aynı", () => {
  /* Sıra yerleşimde yazılı; mockup: Ana Sayfa · Ürünler · Müşteriler ·
     Finans · Destek · Otomasyonlar. Uygulamalar ikincil bölümde.
     Otomasyonlar 26.11.2026'da eklendi: arka planda koşan işlerin
     durumu Ana Sayfa'da özet, burada tam liste. */
  const yerlesim = oku("app/panel/layout.tsx");
  assert.match(yerlesim, /yanMenuSirasi=\{\["home", "urunler", "musteriler", "finans", "destek", "otomasyonlar"\]\}/);
});

test("Ürünler modülünün ikinci katı ürüne giriyor, kendini tekrar etmiyor", () => {
  /*
    İki karar üst üste bindi, kural İKİSİNİ birden tutuyor.

    27.11.2026: modülün adı "Ürünler ve Fiyatlar", ikinci katının ilk
    girdisi yine "Ürünler"di — menü "Ürünler → Ürünler" diye okunuyor
    ve o tık hiçbir yere götürmüyordu. İkinci kat tamamen kaldırıldı.

    30.11.2026 (referans paket): ikinci kat geri geldi, ama artık
    kendini değil ÜRÜNÜ gösteriyor — "Ürün kataloğu" + dört ürün +
    "ArvoLab Kredileri". Yani 27.11'in yasağı duruyor (ilk girdinin adı
    modülün adı OLAMAZ), kaldırma kararı düştü.

    Menüde kısa/uzun ad ayrımı da bitti; ayrımın KENDİSİ hâlâ
    kullanılıyor (başka modüller için), onu ayrı bir test tutuyor.
  */
  const apps = oku("app/panel/os/konsol-apps.ts");
  const kayit = apps.slice(apps.indexOf('key: "urunler"'), apps.indexOf('key: "otomasyonlar"'));
  assert.match(kayit, /label: "Ürünler"/);
  /* Etiketin kendisine bakılıyor, kayıttaki YORUMA değil: gerekçe
     eski adı anlatmak için onu yazıyor. */
  assert.doesNotMatch(kayit, /label: "Ürünler ve Fiyatlar"/);
  /* İkinci kat var, ama hiçbir girdisi "Ürünler" DEĞİL: tekrar eden
     girdi 27.11'de kaldırılan hatanın ta kendisi. */
  assert.match(kayit, /bolumler:/);
  assert.match(kayit, /label: "Ürün kataloğu"/);
  assert.doesNotMatch(kayit, /{ key: "[^"]*", href: "[^"]*", label: "Ürünler" }/);
  /* Ürün girdileri elle değil PRODUCTS'tan: beşinci ürün menüye
     kendiliğinden girsin. */
  assert.match(kayit, /PRODUCTS\.map/);
  /* /panel/platform/fiyatlar hâlâ bu modüle düşmeli: ek hizmet
     fiyatları o adreste ve sol menüde Ürünler etkin kalmalı. */
  assert.match(kayit, /"\/panel\/platform\/fiyatlar"/);
});

test("kısa etiket düzeneği duruyor", () => {
  /* Ürünler artık kullanmıyor ama kural menünün kendisinde: dar
     menüde kisaEtiket, başlatıcıda tam ad. */
  const nav = oku("app/panel/os/os-navigasyon.tsx");
  assert.match(nav, /u\.kisaEtiket \?\? u\.label/);
});

test("sol menüde 'Uygulamalar' vurgusu PENCEREYE bağlı, rotaya değil", () => {
  /*
    26.11.2026 inceleme bulgusu: ürün detayında "Ürünler" ile
    "Uygulamalar" aynı anda seçili görünüyordu. Dock'ta kural doğru
    (orada yalnızca ilk dört giriş var, etkin uygulama dışarıda
    kalabiliyor); sol menüde beş birincil giriş olduğu için aynı kural
    iki vurgu demekti. Düğme bir sayfa değil pencere açıyor.
  */
  const tsx = oku("app/panel/os/os-navigasyon.tsx");
  const yan = tsx.slice(tsx.indexOf("function YanMenu"));
  /* Düğme is-active ALMIYOR: o sınıf etkin SAYFAYI işaretliyor ve
     ikisi aynı görünürse "hangi sayfadayım" okunmuyor. Pencere durumu
     aria-expanded'da, görünümü de ondan geliyor (os-yanmenu.css). */
  assert.match(yan, /aria-expanded=\{pencereAcik\}/);
  assert.doesNotMatch(yan, /pencereAcik \? "os-yan-oge is-active"/);
  assert.doesNotMatch(yan, /panelEtkin/);
  const css = oku("app/panel/os/os-yanmenu.css");
  assert.match(css, /\.os-yan-alt \.os-yan-oge\[aria-expanded="true"\]/);
  /* Durumun sıfırlanması: close(), Esc ve zemine tıklama aynı olayı
     veriyor, pencerenin kendisi dinliyor. Dinleyici düşerse düğme
     pencere kapandıktan sonra da vurgulu kalır. */
  assert.match(tsx, /onClose=\{\(\) => \{ setPencereAcik\(false\); setPanelModul\(null\); \}\}/);
  /* Dock DEĞİŞMEDİ: telefonun alt çubuğu rotaya bakmaya devam ediyor. */
  assert.match(tsx, /className=\{panelEtkin \? "os-dock-oge is-active"/);
});

test("ürün detayı içerik genişliğini kullanıyor: ızgara ve sağ sütun yok", () => {
  /*
    26.11.2026 inceleme bulgusu: ızgaranın tek çocuğu (ürün kartı)
    iki sütunluk bir şablonun birinci sütununda kalıyordu —
    768×600'de sağda 296 px boşluk, 1440×900'de kartın sağ kenarı
    dönem seçicisinden 350 px geride, metrikler alt alta. Kural o gün
    ızgarayı tek sütuna sabitleyerek düzeltildi.

    27.11.2026'da (onaylı mockup) sayfa ızgarayı tamamen bıraktı: tek
    sütun, sağ rayı yok. Aynı özelliğin daha sağlam hâli — bir sonraki
    "iki sütun" denemesi ızgarayı geri getirmek zorunda kalır ve bu
    test onu görür.
  */
  const sayfa = oku("app/panel/platform/urunler/[urun]/page.tsx");
  assert.match(sayfa, /<main className="plt urun-detay-sayfa">/);
  assert.doesNotMatch(sayfa, /className="[^"]*talep-izgara/);
  assert.doesNotMatch(sayfa, /className="[^"]*personel-iki/);
  assert.doesNotMatch(sayfa, /className="liste-sag"/);
  const css = oku("app/panel/platform/urunler/[urun]/urun-detay.css");
  assert.match(css, /\.urun-detay-sayfa \{ display: flex; flex-direction: column;/);
});

test("üst çubukta RESMÎ marka dosyaları kullanılıyor", () => {
  /*
    26.11.2026 inceleme bulgusu: dar menüde kırık görsel simgesi vardı ve
    menüdeki işaret resmî dosya değildi (public/brand/yonetim.svg, motifin
    iki çemberle çizilmiş yaklaşığı).

    Marka aynı gün onaylanan mockup'la sol menüden ÜST ÇUBUĞA taşındı:
    çubuk ekran boyunca kesintisiz ve marka bir kez görünüyor. Geniş
    ekranda resmî KELİME LOGOSU, telefonda resmî İŞARET duruyor.
  */
  const marka = oku("app/panel/os/arvoos-markasi.tsx");
  assert.match(marka, /\/brand\/arvoos-320\.png/);
  assert.match(marka, /\/brand\/arvoos-on-dark-320\.png/);
  assert.match(marka, /\/brand\/arvoos-simge-68\.png/);
  assert.match(marka, /\/brand\/arvoos-simge-on-dark-68\.png/);
  /* Yorumda geçiyor (neden değiştiğini anlatıyor); kullanımda geçmemeli. */
  assert.doesNotMatch(marka, /src="[^"]*yonetim\.svg/);

  const tsx = oku("app/panel/os/os-navigasyon.tsx");
  assert.doesNotMatch(tsx, /marka="yonetim"|kod: "yonetim"/);
  /* Telefonun üst çubuğundaki "◇" karakteri de kalktı. */
  assert.doesNotMatch(oku("app/panel/layout.tsx"), /aria-hidden="true">◇/);

  /*
    Hangi biçimin görüneceğine CSS karar veriyor; JS ile seçmek menü
    daraltılırken bir kare yanlış logo demek.
  */
  const css = oku("app/panel/os/os-yanmenu.css");
  /* Telefonda kelime logosu yerine işaret; 761 px'ten sonra tersi. */
  assert.match(css, /\.os-konsol \.os-konsol-logo \{ display: none; \}/);
  assert.match(css, /\.os-konsol \.os-konsol-logo \{ display: block; \}/);
  assert.match(css, /\.os-konsol \.os-brand-isaret \{ display: none; \}/);
  /* Marka BİR kez görünsün: sol menüde ikinci bir marka bloğu kalmadı. */
  assert.doesNotMatch(oku("app/panel/os/os-navigasyon.tsx"), /os-yan-marka/);
});

test("üç menü durumu üç farklı işaret taşıyor", () => {
  /*
    26.11.2026 inceleme bulgusu: açık temada üzerine gelinen "Destek",
    seçili "Genel Bakış" kadar baskın görünüyordu — iki zemin neredeyse
    aynı açıklıkta (#f9fafb / #eef1f6) ve hover yazısı daha koyuydu.
    Etkin girdi artık zemin + sol çubuk + kalın yazı taşıyor; üzerine
    gelme yalnızca nötr bir yıkama, odak ise halka.
  */
  const css = oku("app/panel/os/os-yanmenu.css");
  assert.match(css, /--os-yan-vurgu: color-mix/);
  assert.match(css, /--os-yan-etkin: color-mix/);
  /*
    29.11.2026: işaretin BİÇİMİ ArvoLab'ın kabuğuna geçti — 20 px'lik
    ::before yerine girdinin tam yüksekliğinde `inset` çubuk. Sınanan
    şey değişmedi: etkin girdi hâlâ ÜÇ işaret taşıyor (zemin + sol
    çubuk + kalın yazı) ve üzerine gelme yalnızca nötr bir yıkama.
  */
  assert.match(css, /\.os-yan-oge\.is-active \{[^}]*box-shadow: inset 3px 0 0 var\(--primary\)/);
  assert.match(css, /\.os-yan-oge\.is-active \{[^}]*font-weight: var\(--fw-semibold\)/);
  /*
    SEÇİLİ = ÜZERİNE GELİNEN + FAZLASI (29.11.2026). İki durum da yazıyı
    en güçlü mürekkebe (--ink) çekiyor; seçili olan üstüne vurgu zemini,
    sol çubuk ve kalın yazı koyuyor. Eskiden seçili yazı --primary idi ve
    İKİ TEMADA DA tersine dönüyordu: koyuda --primary brand-300'e düşüyor,
    seçili satır rgb(132,151,181) ile üzerine gelinenin rgb(242,244,247)
    beyazından SOLUK kalıyordu (tarayıcıda ölçüldü). Seçili girdinin
    --primary'ye dönmesi bu gerilemeyi geri getirir.
  */
  assert.match(css, /\.os-yan-oge\.is-active \{[^}]*color: var\(--ink\)/);
  assert.doesNotMatch(css, /\.os-yan-oge\.is-active \{[^}]*color: var\(--primary\)/);
  assert.match(css, /\.os-yan-oge\.is-active:hover \{[^}]*color: var\(--ink\)/);
  assert.doesNotMatch(css, /\.os-yan-oge\.is-active::before/);
  /* Odak halkası da ortak aileden (iki katmanlı); içe çizilen tek çizgi girdinin zemininde kayboluyordu. */
  assert.match(css, /\.os-yan-oge:focus-visible,[\s\S]{0,120}box-shadow: var\(--kb-odak-halka\)/);
  /* Etkin girdiye odaklanınca İKİ işaret birden okunabilsin. */
  assert.match(css, /\.os-yan-oge\.is-active:focus-visible \{ box-shadow: inset 3px 0 0 var\(--primary\), var\(--kb-odak-halka\)/);
  /* Üzerine gelme artık --surface-2 kullanmıyor: etkin zeminle aynı
     açıklıktaydı. */
  assert.doesNotMatch(css.slice(css.indexOf(".os-konsol .os-yan-oge:hover")), /^[\s\S]{0,200}--surface-2/);
});

test("Genel Bakış: dönem seçici başlık satırında, kartlar içerik boyunda", () => {
  /*
    26.11.2026 inceleme bulgusu: ürün tablosunun son satırı ile
    "Ürünler" bağlantısı arasında, boş "Öncelikli işler" ile "Bugünün
    işleri" arasında kartın payından artan boşluk kalıyordu. Kartlar
    kalan yüksekliği 3:2 bölüşüyor ve bağlantı margin-top:auto ile
    kartın dibine itiliyordu.
  */
  const sayfa = oku("app/panel/konsol-ana-sayfa.tsx");
  assert.match(sayfa, /eylem=\{<DonemSecici/);
  assert.doesNotMatch(sayfa, /konsol-arac/);

  const css = oku("app/panel/konsol-urun-performansi.css");
  assert.match(css, /\.konsol-genel>\.dash-card\{[^}]*flex:0 1 auto/);
  assert.match(css, /\.konsol-genel \.dash-card-link\{flex:none;margin-top:0\}/);
  assert.doesNotMatch(css, /flex:3 3 0|flex:2 2 0/);
  /* Geniş masaüstünde yan yana; eşik üç menü durumu için ayrı yazılı. */
  assert.match(css, /@media \(min-width:1328px\)\{[\s\S]{0,120}flex-direction:row/);
  assert.match(css, /html\[data-konsol-menu="dar"\] \.konsol-genel\{flex-direction:row/);
});

test("bağlamlı gezinme: rota → modül + alt bölüm", async () => {
  /*
    26.11.2026 ürün kararı: ana navigasyon etkin MODÜLÜ, sayfa içindeki
    navigasyon etkin ALT BÖLÜMÜ gösterir ve ikisi de URL'den çözülür.
    URL'den çözüldüğü için doğrudan giriş, yenileme ve geri/ileri aynı
    sonucu verir — durum bellekte tutulmuyor.
  */
  const { konsolUygulamalari } = await import("../../app/panel/os/konsol-apps");
  const { etkinUygulama } = await import("../../app/panel/os/os-apps");
  const { etkinBolum } = await import("../../app/panel/os/os-bolumler");
  const uygulamalar = konsolUygulamalari();

  const coz = (yol: string) => {
    const u = etkinUygulama(uygulamalar, yol);
    const b = u?.bolumler?.length ? etkinBolum(u.bolumler, yol, "") : null;
    return [u?.key, b?.key];
  };

  /* Brifteki akış: Ürünler → ArvoLab → Abonelikler → ürün listesine dönüş. */
  /*
    30.11.2026: ikinci kat ürün başına. "Ürün kataloğu" yalnızca TAM
    eşleşiyor — altındaki ürün girdileri onun yol önekini uzattığı için
    etkinBolum'ün `kokYol` kuralı devreye giriyor; yoksa ArvoLab
    sayfasında sol menüde "Ürün kataloğu" seçili görünürdü.
  */
  assert.deepEqual(coz("/panel/platform/urunler"), ["urunler", "katalog"]);
  assert.deepEqual(coz("/panel/platform/urunler/arvolab"), ["urunler", "urun-arvolab"]);
  assert.deepEqual(coz("/panel/platform/urunler/randevu"), ["urunler", "urun-randevu"]);
  assert.deepEqual(coz("/panel/platform/krediler"), ["urunler", "krediler"]);
  /* Fiyatlar modüle düşüyor ama ikinci katta karşılığı YOK: hiçbir
     girdiyi yanlış işaretlemek yerine hiçbirini işaretlemiyor. */
  assert.deepEqual(coz("/panel/platform/fiyatlar"), ["urunler", undefined]);
  assert.deepEqual(coz("/panel/platform/billing"), ["finans", "abonelikler"]);
  assert.deepEqual(coz("/panel/platform/urunler"), ["urunler", "katalog"]);

  /* Finans'ta alt bölüm geçişi. */
  assert.deepEqual(coz("/panel/platform/tahsilat"), ["finans", "tahsilatlar"]);
  assert.deepEqual(coz("/panel/platform/payments"), ["finans", "odemeler"]);

  /* Öteki modüller. */
  assert.deepEqual(coz("/panel/platform/musteriler"), ["musteriler", "musteriler"]);
  assert.deepEqual(coz("/panel/platform/denemeler"), ["musteriler", "denemeler"]);
  assert.deepEqual(coz("/panel/platform/saglik"), ["sistem", "saglik"]);
  assert.deepEqual(coz("/panel"), ["home", undefined]);

  /* Ürün detayında SOL menüde yalnızca "Ürünler" sayfa vurgusu taşır:
     etkin uygulama tek ve "Uygulamalar" düğmesi sayfa değil pencere. */
  const etkin = etkinUygulama(uygulamalar, "/panel/platform/urunler/arvolab");
  assert.equal(etkin?.key, "urunler");
  assert.equal(uygulamalar.filter((u) => etkinUygulama(uygulamalar, "/panel/platform/urunler/arvolab")?.key === u.key).length, 1);
});

test("iki katlı menü: geri dönüş düğme, bölümler bağlantı", () => {
  /*
    26.11.2026, onaylı mockup: modüle girince ana listenin yeri o
    modülün bölümlerine bırakılıyor. İki kural kodda yapısal:

    - "Ana menüye dön" bir DÜĞME. Bağlantı olsaydı tıklamak adresi
      değiştirir, açık sayfayı, süzgeçleri ve tarayıcı geçmişini
      kaybettirirdi — oysa yapılan iş yalnızca menüyü değiştirmek.
    - Bölümler BAĞLANTI: adres paylaşılabilsin, geri/ileri çalışsın.
      Seçim bileşenin durumunda tutulsaydı yenileme modülün girişine
      düşerdi (aynı hata ürün sekmelerinde bir kez yaşandı).
  */
  const tsx = oku("app/panel/os/os-navigasyon.tsx");
  const yan = tsx.slice(tsx.indexOf("function YanMenu"));
  assert.match(yan, /<button[\s\S]{0,200}className="os-yan-geri"/);
  assert.match(yan, /Ana menüye dön/);
  /* Bölüm satırı Link; alt kat bloğunda <button> ile çizilmiyor. */
  const altKat = yan.slice(yan.indexOf('className="os-yan-kat"'), yan.indexOf(") : ("));
  assert.match(altKat, /bolumler\.map/);
  assert.doesNotMatch(altKat.slice(altKat.indexOf("bolumler.map")), /<button/);

  /*
    Sol menünün ikinci katı yalnızca 240 px'lik panelde: rayda yalnızca
    ikon çiziliyor ve bölümlerin ikonu yok. Rayda aynı iş çekmecede
    (Uygulamalar penceresi).
  */
  assert.match(yan, /const genis = masaustu && !dar;/);
  /* Konsolda içerik üstü şerit HİÇ çizilmiyor (26.11.2026): aynı
     bağlantılar gezinmenin ikinci katında — geniş menüde alt menüde,
     rayda ve telefonda Uygulamalar penceresinde. Kiracı panelinde
     şerit duruyor, orada ikinci kat yok. */
  const yerlesim = oku("app/panel/layout.tsx");
  assert.equal((yerlesim.match(/<OsBolumMenusu/g) ?? []).length, 1);
  assert.match(yerlesim.slice(yerlesim.indexOf("konsolUygulamalariListesi")), /KONSOLDA İÇERİK ÜSTÜ BÖLÜM ŞERİDİ YOK/);
});

test("üst çubuk 56 px ve komut paleti ortada", () => {
  /* Onaylı mockup: konsolda çubuk kiracı panelinden ince (60 → 56) ve
     arama kutusu 500×36. Ortalama mutlak konumla: sol marka ile sağdaki
     düğmelerin genişliği eşit olmadığı için akışta ortalanmıyordu. */
  const css = oku("app/panel/os/os-yanmenu.css");
  assert.match(css, /\.panel-root\.os-root\.os-konsol \{ --os-bar-h: 56px; \}/);
  assert.match(css, /\.os-konsol \.os-search \{ height: 36px; max-width: 500px; \}/);
  assert.match(css, /\.os-konsol \.os-search \{[\s\S]{0,200}translate: -50% 0;/);
});

test("pencere de iki katlı: ray ve telefon bölümleri oradan açar", () => {
  /*
    26.11.2026, inceleme talebi. 64 px'lik rayda ve telefonda ikinci
    kat sol menüye sığmıyor (ad gizli, bölümlerin ikonu yok); o işi
    Uygulamalar penceresi üstleniyor.

    İki kural kodda yapısal:
    - Rayda bölümü olan modül satırı BAĞLANTI DEĞİL DÜĞME. Bağlantı
      olsaydı erişilebilirlik ağacı "sayfaya gider" derdi, oysa menü
      açılıyor. Modülün giriş adresi zaten bölümlerin ilki.
    - Penceredeki "Ana menüye dön" ile "Kapat" AYRI: biri bir üst
      kata çıkar, öteki pencereyi kapatır.
  */
  const tsx = oku("app/panel/os/os-navigasyon.tsx");
  assert.match(tsx, /if \(altiVar && !genis\) \{/);
  const ray = tsx.slice(tsx.indexOf("if (altiVar && !genis) {"), tsx.indexOf("</li>", tsx.indexOf("if (altiVar && !genis) {")));
  assert.match(ray, /<button/);
  assert.match(ray, /aria-haspopup="dialog"/);
  assert.match(ray, /onClick=\{\(\) => ac\(u\.key\)\}/);

  /* Pencerenin başlığında iki ayrı denetim. */
  assert.match(tsx, /className="os-uygulamalar-geri"[\s\S]{0,200}Ana menüye dön/);
  // 17.12.2026: etiket panel diline göre ("Kapat" / "Close").
  assert.match(tsx, /aria-label=\{dilEn \? "Close" : "Kapat"\} onClick=\{kapat\}/);
  /* Geri bir üst kata çıkar, pencereyi KAPATMAZ. */
  assert.match(tsx, /const anaMenuyeDon = \(\) => \{[\s\S]{0,120}setPanelModul\(null\);/);
  assert.doesNotMatch(tsx.slice(tsx.indexOf("const anaMenuyeDon"), tsx.indexOf("useEffect", tsx.indexOf("const anaMenuyeDon"))), /kapat\(\)/);
});

test("'Yeniden deneniyor' kaynağı kodda deneme kuyruğu", () => {
  /*
    26.11.2026 inceleme bulgusu: etiket köprünün kopuk olmasından ve
    cron'un periyodikliğinden çıkarılıyordu. Artık tek kaynağı
    paytr_otomatik_yenileme'nin deneme sayacı; ana sayfa da onu
    sayarak okuyor (head count — sınırlı listeden türetilmiyor).
  */
  const kural = oku("lib/konsol/otomasyonlar.ts");
  assert.match(kural, /baglanti_kesildi: \{ etiket: "Bağlantı kesildi"/);
  /* Köprü kopuk dalı artık "yeniden" yazmıyor. Çapa 27.11.2026'da
     değişti: dal ürün ADLARINI toplamak için filter'a geçti. */
  const esitleme = kural.slice(kural.indexOf("const kopuk = kopruler.filter"));
  assert.match(esitleme.slice(0, 400), /"baglanti_kesildi"/);
  assert.doesNotMatch(esitleme.slice(0, 400), /"yeniden"/);
  /* Ürün adı elimizdeyse satırda adıyla yazılıyor. */
  assert.match(kural, /ürününe ulaşılamıyor/);
  /* Köprüden gelen satırın kapsamı "şu an" — öteki satırlar son çalışma. */
  assert.match(esitleme.slice(0, 400), /"su_an"/);

  const sayfa = oku("app/panel/konsol-ana-sayfa.tsx");
  assert.match(sayfa, /paytr_otomatik_yenileme[\s\S]{0,160}count: "exact", head: true/);
  assert.match(sayfa, /lt\("deneme_sayisi", AZAMI_DENEME\)/);
});

test("ölçüm düzeneği otomasyon satırlarını kuraldan üretiyor", () => {
  /*
    27.11.2026 inceleme bulgusu: düzenekte üç satır SABİT metin ve
    sabit etiketle duruyordu. Kural değişince (köprü kopuk →
    "Yeniden deneniyor" yerine "Bağlantı kesildi") fixture eski
    hâlinde kaldı ve düzenek, üretimin üretemeyeceği bir durumu
    çizdi. Fixture artık yalnızca GİRDİ veriyor; etiketi kural
    yazıyor, yani düzenek üretimden sapamaz.
  */
  const duzenek = oku("scripts/genel-bakis-yerlesim-tarayici.mjs");
  assert.match(duzenek, /const OTOMASYONLAR = otomasyonlar\(cronDurumlari\(/);
  assert.match(duzenek, /import \{ otomasyonlar \} from/);
  /* Elle yazılmış etiket kalmadı. */
  assert.doesNotMatch(duzenek, /etiket: "Yeniden deneniyor"/);
  assert.doesNotMatch(duzenek, /etiket: "Tamamlandı"/);
  assert.match(duzenek, /OTOMASYON_SENARYO === "kuyruk"/);

  /*
    27.11.2026, ikinci bulgu: iki ayrı fixture aynı dünyayı anlatıp
    ÇELİŞİYORDU. Ürün tablosu ArvoCal'i "Sorunlu" gösterirken otomasyon
    kartına verilen köprü listesi "hepsi sağlıklı" diyor ve
    "Veri senkronizasyonu · Tamamlandı" çıkıyordu — üretimde olamayacak
    bir hâl. Köprü durumu artık ürün sağlığından TÜRETİLİYOR; elle
    yazılmış köprü listesi kalmadı.
  */
  assert.match(duzenek, /const KOPRULER = URUN_SAGLIK\.slice\(1\)\.map\(/);
  assert.doesNotMatch(duzenek, /KOPRULER = OTOMASYON_SENARYO/);
});

test("konsol kontrol ailesi ArvoLab'ın os5 ölçülerinde", () => {
  /*
    27.11.2026, Tur 2 · madde 4. İki aile aynı ölçekte yan yana
    çizilip ÖLÇÜLDÜ (scripts/bilesen-karsilastirma.mjs) ve iki sapma
    çıktı: kontrol yarıçapı 10 px (ArvoLab 4) ve kontrol yazısı 13 px
    (ArvoLab 14). Dosyanın kendi notu "düşük yarıçap" diyordu — not
    ile değer ayrışmıştı.

    Kaynak: ArvoLab c7a6b92 · app/styles/os5-tokens.css
      --os5-kontrol-h: 40px · --os5-kontrol-r: 4px · --os5-kontrol-dolgu: 12px
    ArvoLab deposu CI'da yok, o yüzden değerler burada sabitleniyor.
  */
  const css = oku("app/panel/konsol-bilesen.css");
  assert.match(css, /--kb-r:4px/);
  assert.match(css, /--kb-h:40px/);
  assert.match(css, /--kb-dolgu:12px/);
  /* Kontrol yazısı 14 px (--fs-base); 13 px (--fs-sm) ArvoLab'dan küçüktü. */
  assert.doesNotMatch(css, /font-size:var\(--fs-sm\)/);
  assert.match(css, /font-size:var\(--fs-base\)/);
});

test("profil bloğu sol menünün altında, rolü oturumdan alıyor", () => {
  /*
    30.11.2026, referans paket. Konsolda hesap menüsü sağ üstteydi ve
    rolü SABİT "Kurucu" yazıyordu: konsolu kısıtlı kurucu da açıyor
    (lib/konsol-alanlari) ve ona da "Kurucu" görünüyordu.

    Üç kuralı birden tutuyor:
      1. Blok sol menünün ALT bölümünde çiziliyor (daralt düğmesinin
         üstünde) ve sunucudan geliyor — ad, rol ve yetkiye bağlı
         bağlantılar oturumdan.
      2. Rol sabit değil, yukarıda çözülmüş `roleName`.
      3. Aynı genişlikte üst çubuktaki çip ve tema düğmesi GİZLİ:
         iki hesap menüsü birden dururdu ve ekran okuyucu ikisini de
         okurdu. Telefonda (sol menü yok) üst çubuktaki duruyor.
  */
  const nav = oku("app/panel/os/os-navigasyon.tsx");
  const alt = nav.slice(nav.indexOf('className="os-yan-alt"'), nav.indexOf('className="os-yan-daralt"'));
  assert.match(alt, /\{profil\}/, "profil bloğu menünün alt bölümünde çizilmiyor");

  const yerlesim = oku("app/panel/layout.tsx");
  assert.match(yerlesim, /yanProfil=\{<OsYanProfil ad=\{konsolAdim\} rol=\{roleName\}/);
  const profil = oku("app/panel/os/os-yan-profil.tsx");
  /* Yorumlar ayıklanıyor: bileşenin gerekçesi eski sabit değeri
     anlatmak için adını yazıyor. */
  const kod = profil.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(kod, /rol=\{?"/, "rol bileşende sabit yazılı");
  /* Rol kapalı blokta görünüyor; adla AYNI olduğunda (personel kaydı
     yoksa konsol adı role düşüyor) iki kez yazılmıyor. */
  assert.match(kod, /rol === ad \? null : <small>\{rol\}<\/small>/, "rol kapalı blokta görünmüyor");
  /* Ayarlar adresi yetkiden türetiliyor: sistem alanı kapalı olan
     kurucuya bağlantı verilmiyor. */
  assert.match(yerlesim, /konsolAyarlari/);

  const css = oku("app/panel/os/os-yanmenu.css");
  assert.match(css, /\.os-konsol \.os-bar \.os-user,\s*\n?\s*\.os-konsol \.os-bar \.panel-theme-toggle \{ display: none; \}/);
  /* Panel YUKARI açılıyor: blok menünün dibinde, aşağı açılan bir
     panel ekranın dışında kalırdı. */
  assert.match(css, /\.os-konsol \.os-profil-panel \{[\s\S]{0,200}bottom: 100%/);
});
