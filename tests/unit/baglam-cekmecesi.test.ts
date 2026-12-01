import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BAGLAM_ANAHTARI, BAGLAM_BETIGI, BAGLAM_KAPALI, BAGLAM_OZNITELIGI, kapaliDegeri, kapaliMi } from "../../lib/baglam-cekmecesi";
import { YANMENU_ANAHTARI, YANMENU_OZNITELIGI } from "../../lib/konsol/gezinme";

const oku = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("tercih okuma: yalnızca 'kapali' kapalı sayılır", () => {
  assert.equal(kapaliMi(BAGLAM_KAPALI), true);
  /* Kaydı olmayan ya da bozuk değer taşıyan kullanıcı çekmeceyi AÇIK
     görür: bölümleri kaybetmektense açık başlamak. */
  for (const bozuk of [null, undefined, "", "acik", "KAPALI", 1, {}]) assert.equal(kapaliMi(bozuk), false);
});

test("tercih yazma: iki değer, tek yazım", () => {
  assert.equal(kapaliMi(kapaliDegeri(true)), true);
  assert.equal(kapaliMi(kapaliDegeri(false)), false);
});

test("çekmece tercihi ana menünün tercihinden bağımsız", () => {
  /* Tek anahtar ya da öznitelik olsaydı "menüyü daralt" bölümleri de saklardı. */
  assert.notEqual(BAGLAM_ANAHTARI, YANMENU_ANAHTARI);
  assert.notEqual(BAGLAM_OZNITELIGI, YANMENU_OZNITELIGI);
});

test("ön boyama betiği özniteliği yazıyor, sekmeler arası eşitliyor ve kök yerleşimde", () => {
  assert.match(BAGLAM_BETIGI, new RegExp(BAGLAM_ANAHTARI.replace(/\./g, "\\.")));
  assert.match(BAGLAM_BETIGI, new RegExp(BAGLAM_OZNITELIGI));
  assert.match(BAGLAM_BETIGI, /"storage"/);
  assert.match(oku("app/layout.tsx"), /BAGLAM_BETIGI/, "kök yerleşim çekmecenin ön boyama betiğini gömmüyor");
  /* Kapalı hâlin görünümü CSS'te; öznitelik orada aranmıyorsa betik boşa çalışır. */
  assert.match(oku("app/panel/os/os-musteri-kabugu.css"), new RegExp(`\\[${BAGLAM_OZNITELIGI}="${BAGLAM_KAPALI}"\\]`));
});
