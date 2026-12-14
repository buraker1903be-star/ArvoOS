import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/*
  Müşteri panelinde görünür "Ctrl K" düğmesi yok, kısayol var (14.12.2026).
  Kurum sahibinin kararı: üst çubuktaki Ctrl K düğmesi kaldırıldı, klavye
  kısayolu korunuyor. Düğmeyi geri getiren ya da kısayolu düşüren bir
  değişiklik burada yakalanır.
*/
const oku = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

test("masaüstünde müşteri panelinin üst çubuğunda arama düğmesi gizli, tablette Ctrl K ipucu yok", () => {
  const css = oku("app/panel/os/os-musteri-kabugu.css");
  const masaustu = css.slice(css.indexOf("@media (min-width: 1200px)"));
  assert.match(masaustu, /\.panel-root\.os-yanli \.os-bar \.os-search \{ display: none; \}/);
  assert.match(css, /\.panel-root\.os-yanli \.os-bar \.os-search kbd \{ display: none; \}/);
  // Eskiden kompakt "Ctrl K" çipine çeviren kural vardı.
  assert.doesNotMatch(css, /\.os-yanli \.os-bar \.os-search kbd \{ padding: 0;/);
});

test("Ctrl+K / ⌘K kısayolu paleti açmaya devam ediyor", () => {
  const palet = oku("app/panel/os/os-command-palette.tsx");
  assert.match(palet, /\(olay\.ctrlKey \|\| olay\.metaKey\) && olay\.key\.toLocaleLowerCase\("en"\) === "k"/);
});
