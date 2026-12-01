/*
  SEÇİLEN TEMA YENİLEMEDEN SONRA DA DURUR.

  Görünen hata: panelde koyu tema seçiliyor, sayfa yenilenince aydınlığa
  dönüyordu. localStorage'da değer duruyordu ve kök yerleşimdeki betik de
  doğru çalışıyordu — nitelik hidrasyondan SONRA siliniyordu.

  Sebep ThemeToggle'ın başlangıç durumuydu: `document` sunucuda olmadığı
  için orası hep "light" veriyor, istemci ise gerçek değeri okuyordu.
  Kayıtlı tema koyuysa sunucunun çizdiğiyle istemcinin ilk çizimi
  uyuşmuyor; React kökü baştan çiziyor ve kendi ağacında `data-theme`
  diye bir nitelik olmadığı için betiğin eklediğini siliyor.

  01.10.2026'da yerel üretim derlemesinde iki denekle ölçüldü: aynı depo
  ve aynı sistem temasıyla, düğmesi OLMAYAN sayfada nitelik "dark"
  kalıyor, düğmesi OLAN sayfada null oluyordu. Tek fark bu bileşendi.

  Bu test iki tarafı da tutuyor: düğme ilk çizimde DOM okumayacak, kök
  yerleşim de kayıtlı temayı geri okumaya devam edecek. İkisinden biri
  giderse hata aynen geri gelir.
*/
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const oku = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

describe("tema kalıcılığı", () => {
  test("düğme ilk çizimde DOM okumuyor", () => {
    const kaynak = oku("app/panel/theme-toggle.tsx");
    /*
      Yasak kalıp: useState'in başlangıç değerini document'tan almak.
      Sunucuda document yok; o dal hep "light" veriyor ve uyuşmazlık
      doğuyor.
    */
    assert.ok(
      !/useState\s*[(<][\s\S]{0,300}?document\./.test(kaynak),
      "ThemeToggle başlangıç durumunu document'tan okuyor: hidrasyon uyuşmazlığı tema seçimini siler",
    );
    /* Sunucu/istemci farkının desteklenen yolu: ayrı sunucu anlık görüntüsü. */
    assert.match(kaynak, /useSyncExternalStore/);
  });

  /*
    26.11.2026: ön boyama betiği kök yerleşimin içinden lib/konsol-giris/tema.ts'e
    TAŞINDI (üç tercihli modele geçerken). Kural değişmedi, yeri değişti:
    testler betiği yeni kaynağından okuyor ve yerleşimin onu gömdüğünü
    ayrıca doğruluyor. Betik yerleşime gömülmezse kayıtlı tema geri
    okunmaz ve hata ilk hâliyle geri gelir.
  */
  test("kök yerleşim kayıtlı temayı geri okuyor", () => {
    const yerlesim = oku("app/layout.tsx");
    assert.match(yerlesim, /TEMA_BETIGI/, "kök yerleşim ön boyama betiğini gömmüyor");
    const betik = oku("lib/konsol-giris/tema.ts");
    assert.match(betik, /localStorage\.getItem\(K\)/);
    assert.match(betik, /TEMA_ANAHTARI = "arvoos\.theme"/);
    assert.match(betik, /setAttribute\("data-theme"/);
  });

  test("anahtar TEK yerde: düğme kendi kopyasını yazmıyor", () => {
    /*
      Anahtar 30.11.2026'ya kadar İKİ dosyada ayrı yazılıydı (düğmenin
      kendi `THEME_KEY` sabiti ve lib/konsol-giris/tema.ts); test ikisinin
      aynı kaldığını karşılaştırıyordu. Kopya artık yok: düğme de,
      profil menüsündeki görünüm seçimi de ortak uygulayıcıyı çağırıyor
      (app/_components/tema-istemci.ts) ve anahtar yalnızca kararın
      durduğu dosyada.

      Kural bu yüzden karşılaştırmadan YASAĞA döndü: düğme kendi anahtar
      sabitini yeniden tanımlarsa, ya da depolamaya doğrudan yazarsa
      sapma ihtimali geri gelir. Üçüncü tercihin (system) niteliği
      `data-theme-tercih` de yalnızca ortak uygulayıcıda yazılıyor;
      düğme onu atlayınca aynı sayfadaki iki kontrol farklı tercih
      gösteriyordu.
    */
    const dugme = oku("app/panel/theme-toggle.tsx");
    const betik = oku("lib/konsol-giris/tema.ts");
    assert.match(betik, /TEMA_ANAHTARI = "arvoos\.theme"/);
    assert.doesNotMatch(dugme, /THEME_KEY|"arvoos\.theme"/, "düğme tema anahtarının kendi kopyasını taşıyor");
    /* Çağrıya bakılıyor, YORUMA değil: dosyanın gerekçesi eski hatayı
       anlatmak için depolamanın adını yazıyor. */
    assert.doesNotMatch(dugme, /localStorage\.(set|get)Item/, "düğme depolamaya doğrudan yazıyor; ortak uygulayıcıyı atlıyor");
    assert.match(dugme, /temaTercihiniUygula/);
    /* Ortak uygulayıcı iki niteliği de yazmalı: tema ve TERCİH. */
    const uygulayici = oku("app/_components/tema-istemci.ts");
    assert.match(uygulayici, /setAttribute\("data-theme"/);
    assert.match(uygulayici, /setAttribute\("data-theme-tercih"/);
  });
});
