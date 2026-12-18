import { test } from "node:test";
import assert from "node:assert/strict";
import { murekkepOrani, murekkepStili } from "../../lib/logo-murekkep-yerlesimi.ts";

/*
  AkademikMerkez'in renkli logosu 1920×1080'lik tuvalin ortasında ince
  bir şerit (18.12.2026'da canlıdan ölçülen biçim). Kırpılmış çizimde
  kapsayıcı yazının oranında olmalı ve görsel mürekkebin başlangıcı
  kadar sola/yukarı kaymalı; yoksa logo 44 px'lik kutuda ~15 px kalıyor.
*/
test("boşluklu tuvalde görünür alan oranla çıkarılıyor", () => {
  const k = murekkepOrani({ en: 1920, boy: 1080, x: 160, y: 370, w: 1600, h: 340 });
  assert.ok(k);
  assert.equal(Math.round(k.oran * 1000) / 1000, 4.706);
  const stil = murekkepStili(k);
  assert.equal(stil["--logo-gorsel-en"], "120%");
  assert.equal(stil["--logo-gorsel-sol"], "-10%");
  assert.equal(stil["--logo-gorsel-ust"], "-108.8235%");
});

test("boşluğu olmayan, bozuk ya da boş ölçü kırpılmıyor", () => {
  assert.equal(murekkepOrani({ en: 2017, boy: 430, x: 0, y: 0, w: 2017, h: 430 }), null);
  assert.equal(murekkepOrani({ en: 2017, boy: 430, x: 5, y: 2, w: 2010, h: 427 }), null);
  assert.equal(murekkepOrani({ en: 100, boy: 100, x: 50, y: 50, w: 2, h: 2 }), null);
  assert.equal(murekkepOrani({ en: 100, boy: 100, x: 90, y: 0, w: 20, h: 10 }), null);
  assert.equal(murekkepOrani({ en: 0, boy: 100, x: 0, y: 0, w: 10, h: 10 }), null);
  assert.equal(murekkepOrani({ en: 100, boy: 100, x: Number.NaN, y: 0, w: 10, h: 10 }), null);
});
