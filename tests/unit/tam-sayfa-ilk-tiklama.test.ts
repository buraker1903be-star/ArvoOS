import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";

/*
  CRM VE OPERASYON: SATIRA İLK TIKLAMA TAM SAYFA DETAYI AÇAR — kaynak
  düzeyinde regresyon (10.12.2026).

  Talepler, Teklifler, Sözleşmeler ve İşler'de satıra ilk tıklama kaydın
  kendi adresine gidiyor (/panel/crm/requests/<id>, …/proposals/<id>,
  …/contracts/<id>, /panel/operations/<id>); arada detay çekmecesi
  (?kayit_ac=) açılmıyor. Eskiden ilk tıklama çekmeceyi açıyor, tam sayfaya
  ancak çekmecedeki "Tam sayfada aç" ile geçiliyordu.

  Davranış tarayıcıda; burada sabitlenen, onu taşıyan dört bağ:
  1. listenin ilk hücresindeki bağlantı ve telefon satırının başlığı
     `data-tam-sayfa` taşıyor (KayitYakalayici bu işareti görünce çekmeceye
     çevirmiyor),
  2. liste `<SatirTiklama tamSayfa />` kuruyor,
  3. SatirTiklama işaretli bağlantıda doğrudan router.push yapıyor —
     çekmece yolundan (kayittaAc) ÖNCE,
  4. satır menüsünün "Detayı aç"ı da aynı adrese gidiyor.
  Tarayıcı kanıtı: kanit/arvoos-346/tam-sayfa/tam-sayfa-kabul.mjs (iki
  motorda, masaüstü ve telefon, doğrudan satıra tıklayarak).
*/

const kok = path.resolve(import.meta.dirname, "../..");
const oku = (gorece: string) => fs.readFileSync(path.join(kok, gorece), "utf8");

const LISTELER = [
  { ad: "Talepler", govde: "app/panel/crm/talep-listesi.tsx", kuran: "app/panel/crm/talep-listesi.tsx", adres: "/panel/crm/requests/" },
  { ad: "Teklifler", govde: "app/panel/crm/proposals/teklif-listesi.tsx", kuran: "app/panel/crm/proposals/teklif-listesi.tsx", adres: "/panel/crm/proposals/" },
  { ad: "Sözleşmeler", govde: "app/panel/crm/contracts/sozlesme-listesi.tsx", kuran: "app/panel/crm/contracts/sozlesme-listesi.tsx", adres: "/panel/crm/contracts/" },
  { ad: "İşler", govde: "app/panel/operations/isler/is-listesi.tsx", kuran: "app/panel/operations/isler/page.tsx", adres: "/panel/operations/" },
];

for (const L of LISTELER) {
  test(`${L.ad}: satırın bağlantısı kaydın tam sayfa adresine işaretli (data-tam-sayfa)`, () => {
    const metin = oku(L.govde);
    const bag = [...metin.matchAll(/<Link className="crm-row-link"[^>]*>/g)].map((m) => m[0]);
    assert.ok(bag.length > 0, `${L.govde}: crm-row-link bağlantısı yok`);
    for (const b of bag) {
      assert.match(b, /data-tam-sayfa=""/, `${L.govde}: satır bağlantısı data-tam-sayfa taşımıyor — ilk tıklama çekmeceye düşer`);
      assert.ok(b.includes(`href={\`${L.adres}\${`), `${L.govde}: satır bağlantısı ${L.adres}<id> adresine gitmiyor`);
    }
  });

  test(`${L.ad}: telefon satırı da tam sayfa (MobilSatir tamSayfa)`, () => {
    const metin = oku(L.govde);
    const mobil = metin.match(/<MobilSatir\b[\s\S]*?\/>/g) ?? [];
    assert.ok(mobil.length > 0, `${L.govde}: MobilSatir yok`);
    for (const m of mobil) assert.match(m, /\btamSayfa\b/, `${L.govde}: MobilSatir tamSayfa almıyor — telefonda ilk dokunuş çekmece açar`);
  });

  test(`${L.ad}: liste SatirTiklama'yı tam sayfa kipinde kuruyor`, () => {
    assert.match(oku(L.kuran), /<SatirTiklama tamSayfa \/>/, `${L.kuran}: <SatirTiklama tamSayfa /> yok`);
  });
}

test("SatirTiklama işaretli satırda çekmece yolundan ÖNCE doğrudan sayfaya gidiyor", () => {
  const metin = oku("app/panel/crm/satir-tiklama.tsx");
  const tam = metin.search(/bag\?\.dataset\.tamSayfa !== undefined\) \{ listeDonusunuKaydet\(adres, kap\); router\.push\(adres\); return; \}/);
  const cekmece = metin.search(/kayittaAc\(router, adres/);
  assert.ok(tam > 0, "tam sayfa dalı (listeDonusunuKaydet + router.push) bulunamadı");
  assert.ok(cekmece > tam, "çekmece yolu (kayittaAc) tam sayfa dalından önce çalışıyor");
});

test("Telefon satırının başlığı işareti bağlantıya yazıyor", () => {
  assert.match(oku("app/panel/crm/table-cells.tsx"), /className="ms-baslik"[^>]*data-tam-sayfa=\{tamSayfa \? "" : undefined\}/);
});

test("Kayıt yakalayıcı data-tam-sayfa bağlantısını çekmeceye çevirmiyor", () => {
  assert.match(oku("app/panel/components/kayit-gezinme.tsx"), /a\.dataset\.tamSayfa !== undefined[^\n]*return;/);
});

test("Satır menüsünün Detayı aç'ı tam sayfaya gidiyor", () => {
  assert.match(oku("lib/crm-kayit-eylemleri.ts"), /anahtar: "ac", etiket: "Detayı aç",[^}]*tamSayfa: true/);
  assert.match(oku("app/panel/crm/kayit-menusu/kayit-menusu.tsx"), /eylem\.anahtar === "ac" && eylem\.tamSayfa && kayit\.detay\) \{[^}]*router\.push\(kayit\.detay\)/);
});
