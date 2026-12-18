import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/*
  "AKTİF TALEP" TEK KURAL (30.11.2026). Talepler listesinin Aktif'iyle
  aynı anlama gelen sayaçlar (CRM Genel Bakış "Yeni talepler", personel
  detayındaki açık talepler) kümeyi lib/talep-asamalari.ts'ten alır.
  Eskiden üç yerde üç ayrı liste vardı ve ayrışmıştı (Genel Bakış'ta
  proposal_ready yoktu, Talepler'de ve personel detayında akademik
  aşamaların hiçbiri yoktu).

  Ayrı ölçüler kendi tanımında kalır: "bugün açılan" (oluşturma tarihi),
  yeni talep serisi, teklif bekleyen vb. bu testin konusu değil.
*/
const AYNI_OLCU = ["app/panel/crm/talep-listesi.tsx", "app/panel/crm/genel-bakis/page.tsx", "app/panel/hr/[id]/page.tsx"];

test("Aktif ile aynı ölçüdeki sayaçlar ortak kümeyi kullanıyor", () => {
  for (const dosya of AYNI_OLCU) assert.match(readFileSync(dosya, "utf8"), /TALEP_ACIK_ASAMALARI/, dosya);
});

test("uygulamada açık talep kümesi elle yazılmıyor", () => {
  const tara = (dizin: string): string[] => readdirSync(dizin).flatMap((ad) => {
    const yol = join(dizin, ad);
    return statSync(yol).isDirectory() ? tara(yol) : /\.(ts|tsx)$/.test(ad) ? [yol] : [];
  });
  /* crm/actions.ts'teki ["lead","qualified","proposal","lost"] farklı bir şey:
     talep ekranında ELLE seçilebilen aşamaların beyaz listesi. */
  const istisna = new Set(["app/panel/crm/actions.ts"]);
  /* Yorumlar ayıklanıyor: "Eskiden burada sabit [...] vardı" notları kod değil. */
  const kod = (yol: string) => readFileSync(yol, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const bulunan = tara("app").filter((yol) => !istisna.has(yol)).filter((yol) => /\[\s*"lead",\s*"qualified"/.test(kod(yol)));
  assert.deepEqual(bulunan, []);
});
