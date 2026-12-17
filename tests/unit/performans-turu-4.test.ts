/*
  PERFORMANS TURU 4 (17.12.2026): kaldırılan tekrarlı okumaların geri
  gelmemesi. Her madde ölçülmüş bir maliyetin karşılığı; kaynak metninde
  aranıyor çünkü sorgular Supabase'e dokunuyor (birim testi koşturamaz).
*/
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const oku = (dosya: string) => fs.readFileSync(path.join(process.cwd(), dosya), "utf8");

describe("İşler listesi", () => {
  test("liste sorgusu görev sayılarını görünümden İSTEMEZ (yan sorgu her süzülen işte koşuyordu)", () => {
    const kaynak = oku("app/panel/operations/isler/is-listesi.tsx");
    const sutunlar = /const IS_SATIRI_SUTUNLARI = "([^"]+)"/.exec(kaynak)?.[1] ?? "";
    assert.ok(sutunlar.includes("okunmamis_mesaj"), "sütun listesi bulunamadı");
    assert.ok(!/adim_toplam|adim_tamam|ilerleme_yuzdesi|asama_sirasi|sorumlu_adlari/.test(sutunlar), sutunlar);
  });
});

describe("Doçentlik", () => {
  test("sekme sayıları tek işlevden; liste yalnızca Aday formları sekmesinde okunur", () => {
    const kaynak = oku("app/panel/docentlik/page.tsx");
    assert.ok(kaynak.includes(`supabase.rpc("docentlik_form_sayilari"`), "tek taramalı sayım çağrılmıyor");
    // Eskiden sayımlar her sekmede FORM_SEKMELERI.map ile ayrı ayrı istekti; artık yalnızca işlev yokken (geri dönüş).
    assert.ok(!/\.\.\.FORM_SEKMELERI\.map\(\(s\) => sayac\(s\.kod\)\)/.test(kaynak));
    assert.ok(/formSekmesiAcik\s*\n?\s*\?\s*suz\(temel\(/.test(kaynak), "liste sekmeden bağımsız okunuyor");
  });

  test("'Yeni sürüm' çekmecesi kuralları sayfaya gömmez, açılışta okur", () => {
    const kaynak = oku("app/panel/docentlik/kriter-setleri.tsx");
    assert.ok(/yeni && kaynak \? <KurallarJsonAlani setId=\{kaynak\.id\}/.test(kaynak));
    const eylem = oku("app/panel/docentlik/kriter-actions.ts");
    const govde = eylem.slice(eylem.indexOf("export async function kriterKurallariOku"));
    assert.ok(govde.includes(`docentlikBaglami("crm.docentlik.kriter")`), "okuma, yazmayla aynı yetkiyi istemeli");
  });
});

describe("Üst çubuk", () => {
  test("birleşik ilk okuma bağlamı bir kez okur; bağlam alan yardımcılar dışa açık eylem DEĞİL", () => {
    const eylem = oku("app/panel/os/os-cevrimici-actions.ts");
    assert.equal((eylem.match(/getPanelContext\(\)/g) ?? []).length, 1);
    for (const f of ["app/panel/hr/oturumlar/cevrimici-veri.ts", "app/panel/crm/portal-cevrimici-veri.ts"]) {
      const k = oku(f);
      assert.ok(!/^["']use server["'];?\s*$/m.test(k), `${f} sahte bağlamla çağrılabilir olmamalı`);
      assert.ok(k.startsWith('import "server-only";'), f);
    }
  });
});

describe("Boş durum", () => {
  test("Teklif/Sözleşme: aramada sonuç yokken 'Henüz … yok' denmez", () => {
    for (const f of ["app/panel/crm/proposals/teklif-listesi.tsx", "app/panel/crm/contracts/sozlesme-listesi.tsx"]) {
      const k = oku(f);
      assert.ok(k.includes("const hicKayitYok = tumSayi === 0 && !search && !temsilci;"), f);
      assert.ok(!/tumSayi === 0 \?/.test(k), `${f}: boş durum hâlâ süzgeçli sayıya bakıyor`);
    }
  });
});
