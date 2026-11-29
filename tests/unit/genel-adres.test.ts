import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { genelHttpsAdresMi } from "../../lib/genel-adres";
import { logoAdresiUygunMu } from "../../lib/posta-imza";

/*
  SUNUCUNUN ÇAĞIRACAĞI ADRES GENEL Mİ.

  Kural posta imzasının logo adresinden geldi (10.10.2026): adres kurum
  ayarlarından geliyor, sunucu onu indiriyor. 29.11.2026'da ikinci
  çağıran çıktı — panelden tanımlanan ürünün köprü adresi — ve kural
  ortak bir dosyaya alındı.

  ÖRNEKLER ORTAK BİR TABLODA (tests/fixtures/genel-adresler.json),
  çünkü kuralın bir ikizi de veritabanında: `public.arvo_genel_https_adres`
  kısıt ifadesinde çalışmak zorunda ve TS'teki işlevi çağıramıyor.
  İki test aynı tabloyu sınıyor (tests/db/urun-katalogu.test.mjs);
  biri gevşetilirse öteki düşer.
*/

type Ornek = { adres: string; genel: boolean; neden: string };

const ornekler: Ornek[] = JSON.parse(
  await readFile(new URL("../fixtures/genel-adresler.json", import.meta.url), "utf8"),
).ornekler;

test("ortak örnek tablosunun tamamı TS kuralıyla uyuşuyor", () => {
  assert.ok(ornekler.length >= 10, "tablo anlamlı bir örnek kümesi taşımalı");
  for (const o of ornekler) {
    assert.equal(genelHttpsAdresMi(o.adres), o.genel, `${o.adres || "(boş)"} — ${o.neden}`);
  }
});

test("null ve undefined de kapıdan geçmiyor", () => {
  assert.equal(genelHttpsAdresMi(null), false);
  assert.equal(genelHttpsAdresMi(undefined), false);
  /* Boşluklu girdi kırpılıyor: form alanından gelen " https://x.com " */
  assert.equal(genelHttpsAdresMi("  https://desk.arvo-os.com  "), true);
});

/*
  POSTA TARAFININ ADI KORUNUYOR. `logoAdresiUygunMu` çağıranları ve
  kendi testi bu adla yazılı; kural taşındığında ad da taşınsaydı
  değişiklik gereksiz yere yayılırdı.
*/
test("logoAdresiUygunMu aynı kuralı okuyor", () => {
  for (const o of ornekler) {
    assert.equal(logoAdresiUygunMu(o.adres), o.genel, o.adres || "(boş)");
  }
});
