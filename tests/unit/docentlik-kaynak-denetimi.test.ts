import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { anahtar, kaynaklariDenetle, kurallarinKaynaklari, sayiGeciyor, type BelgeMetni } from "../../lib/docentlik/kaynak-denetimi.ts";
import { kurallariDenetle, type KriterKurallari } from "../../lib/docentlik/puan.ts";

/*
  KRİTER KAYNAK DENETİMİ (14.12.2026): her kural ÜAK PDF'inin sayfasına,
  bendine ve o sayfada geçen alıntıya bağlı; kuralın sayısı alıntıda.
*/
const kayit = JSON.parse(readFileSync(new URL("../fixtures/docentlik-arvoai-kaydi.json", import.meta.url), "utf8"));
const sayfalar = JSON.parse(readFileSync(new URL("../fixtures/uak/sayfa-metinleri.json", import.meta.url), "utf8"));
const belgeler: BelgeMetni[] = kayit.belgeler.map((b: { url: string }) => ({ url: b.url, sayfalar: sayfalar[b.url] }));
const kurallar = (): KriterKurallari => structuredClone(kayit.kurallar);
const resmi = JSON.parse(readFileSync(new URL("../../lib/docentlik/resmi/saglik-bilimleri.json", import.meta.url), "utf8"));

describe("kriter kaynak denetimi", () => {
  test("ArvoAI kaydı: 74 kuralın hepsi sayfasında, sayıları alıntıda; resmî taslak aynı kurallar", () => {
    assert.deepEqual(kurallariDenetle(kurallar()).hatalar, []);
    const d = kaynaklariDenetle(kurallar(), belgeler);
    // 74: bu kayıtta "hariç" listesinin kaynağı yok, ayrı kural sayılmaz (kaynak-denetimi.ts → haric).
    assert.equal(d.sonuclar.length, 74);
    assert.deepEqual(d.sonuclar.filter((s) => s.durum !== "tamam").map((s) => s.yer), []);
    assert.deepEqual(resmi, kayit.kurallar);
  });

  test("yer adları veritabanıyla aynı biçimde (madde/yayin sırası/faaliyet/atif/ortak_yazarlik/grup/kosul)", () => {
    const yerler = kurallarinKaynaklari(kurallar()).map((y) => y.yer);
    assert.deepEqual(yerler.slice(0, 2), ["madde:m1", "madde:m2"]);
    assert.ok(yerler.includes("yayin:28") && !yerler.includes("yayin:29"));
    for (const y of ["faaliyet:ders_yariyil", "atif", "ortak_yazarlik", "grup:m3_gh", "grup:m4_cd", "kosul:K10"]) assert.ok(yerler.includes(y), y);
  });

  test("alıntı başka sayfadaysa hangi sayfada olduğunu söyler; hiç geçmiyorsa ayrı mesaj", () => {
    const k = kurallar();
    k.yayin_puanlari[10].kaynak!.sayfa = 2;
    k.maddeler[0].kaynak!.alinti = "Bu cümle belgede hiç geçmiyor ama yeterince uzun.";
    const s = kaynaklariDenetle(k, belgeler).sonuclar;
    const q1 = s.find((x) => x.yer === "yayin:11")!;
    assert.equal(q1.durum, "alinti_sayfada_yok");
    assert.equal(q1.bulunduguSayfa, 1);
    assert.match(q1.aciklama!, /s\. 2 metninde yok, s\. 1 metninde geçiyor/);
    assert.match(s.find((x) => x.yer === "madde:m1")!.aciklama!, /hiçbir sayfasında/);
  });

  test("uydurulmuş eşik: alıntı doğru ama kuralın sayısı alıntıda yok", () => {
    const k = kurallar();
    k.yayin_puanlari[10].puan = 35; // Q1 makale 30 değil 35 yazılmış
    const q1 = kaynaklariDenetle(k, belgeler).sonuclar.find((x) => x.yer === "yayin:11")!;
    assert.equal(q1.durum, "sayi_alintida_yok");
    assert.deepEqual(q1.eksikSayilar, [35]);
  });

  test("kaynak, bent, alıntı ya da belge eksikliği ayrı ayrı işaretlenir", () => {
    const k = kurallar();
    delete k.atif.kaynak;
    k.ortak_yazarlik.kaynak!.bent = " ";
    k.kosullar[2].kaynak!.alinti = "kısa";
    const d = kaynaklariDenetle(k, belgeler.slice(0, 1));
    const durum = (yer: string) => d.sonuclar.find((x) => x.yer === yer)!.durum;
    assert.equal(durum("atif"), "kaynak_yok");
    assert.equal(durum("ortak_yazarlik"), "bent_yok");
    assert.equal(durum("kosul:K3"), "alinti_yok");
    assert.equal(durum("kosul:K1"), "belge_yok", "kılavuz yüklenmedi");
  });

  test("sayı rakamla ya da yazıyla; başka sayının parçası sayılmaz", () => {
    assert.ok(sayiGeciyor("tam puanın 0.8’ini alır", 0.8));
    assert.ok(sayiGeciyor("katsayı 0,5 olur", 0.5));
    assert.ok(sayiGeciyor("en az doksan (90) puan", 90));
    assert.ok(sayiGeciyor("en az elli beş puan", 55));
    assert.ok(sayiGeciyor("en az ikisinde başlıca yazar", 2));
    assert.ok(sayiGeciyor("en az üç makalede", 3));
    assert.ok(!sayiGeciyor("2020 yılında", 20));
    assert.ok(!sayiGeciyor("10.5 puan", 10));
    assert.ok(!sayiGeciyor("birlikte yazılan", 1));
    assert.ok(!sayiGeciyor("önce", 10));
  });

  test("anahtar: boşluk, satır sonu ve PDF'in sözcük içi boşluğu karşılaştırmaya girmez", () => {
    assert.equal(anahtar("Lisansüstü Tezlerden Ür etilmiş\nYayın"), anahtar("Lisansüstü Tezlerden Üretilmiş Yayın"));
    assert.equal(anahtar("Tablo 10’da – x"), "Tablo10'da-x");
  });
});
