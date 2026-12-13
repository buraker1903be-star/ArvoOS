import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { aralikDisiMi, sayfasizAdres } from "../../lib/liste-sayfalama";

/*
  Aralık dışı sayfa (PGRST103) yönlendirilmez, yerinde "Bu sayfa
  bulunamadı" çizilir (13.12.2026): sayfa içi redirect() panelin Suspense
  sınırında doğrudan açılışta React #310 bırakıyordu.
*/
describe("aralık dışı sayfa", () => {
  test("ilk sayfa adresi yalnızca sayfayı düşürür; süzgeç ve sıralama kalır", () => {
    assert.equal(
      sayfasizAdres("/panel/documents", { tur: "sozlesme", status: "imzali", search: "Ada", siralama: "eski", sayfa: "99999" }),
      "/panel/documents?tur=sozlesme&status=imzali&search=Ada&siralama=eski",
    );
    assert.equal(sayfasizAdres("/panel/posta", { sayfa: "4" }), "/panel/posta");
    assert.equal(sayfasizAdres("/panel/notifications", { filtre: ["a", "b"], sayfa: "2" }), "/panel/notifications?filtre=a&filtre=b");
  });

  test("yalnızca PGRST103 aralık dışıdır; öteki hatalar değil", () => {
    assert.equal(aralikDisiMi({ code: "PGRST103" }), true);
    assert.equal(aralikDisiMi({ code: "P0001" }), false);
    assert.equal(aralikDisiMi(null), false);
  });

  test("hiçbir panel sayfası aralık dışında yönlendirmez", () => {
    const cagiranlar = execSync("grep -rlE 'aralikDisiMi\\(' app --include=*.tsx", { encoding: "utf8" }).split("\n").filter(Boolean);
    for (const f of cagiranlar) {
      const govde = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      assert.ok(!/aralikDisiMi\([^)]*\)\)\s*redirect\(/.test(govde), `${f}: aralık dışında redirect() var`);
    }
    for (const f of ["app/panel/documents/page.tsx", "app/panel/documents/[type]/[id]/access-logs/page.tsx",
      "app/panel/operations/arsiv/page.tsx", "app/panel/notifications/page.tsx", "app/panel/posta/page.tsx"]) {
      assert.ok(readFileSync(f, "utf8").includes("<SayfaBulunamadi ilkSayfa="), `${f}: SayfaBulunamadi çizilmiyor`);
    }
  });
});
