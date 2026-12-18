import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adayBeyaniniOku, donemAdi, donemSecenekleri, teslimEksikleri, type AdayBeyani, type AdayYayini } from "../../lib/docentlik/beyan.ts";
import { doktoraSonrasiMi, kaynaksizlar, kurallariDenetle, onPuanHesapla, paylasimKatsayisi, teslimOzeti, type KriterSeti } from "../../lib/docentlik/puan.ts";

const kurallar = JSON.parse(readFileSync(new URL("../fixtures/docentlik-saglik-kurallari.json", import.meta.url), "utf8"));
const SET: KriterSeti = { id: "s1", ad: "Sağlık Bilimleri · Mart 2027", surum: 1, temel_alan: "Sağlık Bilimleri", donem: "2027-03", kurallar };

const yayin = (ek: Partial<AdayYayini>): AdayYayini => ({
  baslik: "Makale", tur: "mak", indeks: "scie", q: "1", durum: "yay", yazar_sayisi: 1, sira: 1, sorumlu: false, tezden: false, tarih: "2022-05-01", ...ek,
});

function beyan(ek: Partial<AdayBeyani> = {}): AdayBeyani {
  const fd = new FormData();
  const b = adayBeyaniniOku(fd);
  return { ...b, kisisel: { ...b.kisisel, ad: "Dr. Ayşe Demir", doktora_tarihi: "2020-01-15" }, basvuru: { ...b.basvuru, temel_alan: "Sağlık Bilimleri", donem: "2027-03" }, beyan: true, ...ek };
}

describe("doçentlik beyanı", () => {
  test("FormData'dan okunur: yayın satırları boşluklu numaralarla, başlıksız satır atlanır, sıra yazar sayısını aşmaz", () => {
    const fd = new FormData();
    fd.set("ad", "  Dr. Ayşe Demir ");
    fd.set("temel_alan", "Sağlık Bilimleri");
    fd.set("donem", "2027-03");
    fd.set("doktora_tarihi", "2020-01-15");
    fd.set("yayin_0_baslik", "Birinci");
    fd.set("yayin_0_indeks", "trd");
    fd.set("yayin_0_yazar_sayisi", "3");
    fd.set("yayin_0_sira", "9");
    fd.set("yayin_4_baslik", "Beşinci");
    fd.set("yayin_4_tur", "uydurma");
    fd.set("yayin_4_tezden", "on");
    fd.set("yayin_2_baslik", "   ");
    fd.set("atif_wos", "-4");
    fd.set("atif_trd", "2,7");
    fd.set("faaliyet_h5", "on");
    fd.set("atif_teyit", "on");
    fd.set("beyan", "on");
    const b = adayBeyaniniOku(fd);
    assert.equal(b.kisisel.ad, "Dr. Ayşe Demir");
    assert.deepEqual(b.yayinlar.map((y) => y.baslik), ["Birinci", "Beşinci"]);
    assert.equal(b.yayinlar[0]!.sira, 3);
    assert.equal(b.yayinlar[1]!.tur, "mak");
    assert.equal(b.yayinlar[1]!.tezden, true);
    assert.equal(b.atif.wos, 0);
    assert.equal(b.atif.trd, 2);
    assert.equal(b.faaliyet.h5, true);
    assert.deepEqual(teslimEksikleri(b), []);
  });

  test("teslim eksikleri: ad, temel alan, dönem ve beyan", () => {
    assert.equal(teslimEksikleri(adayBeyaniniOku(new FormData())).length, 4);
  });

  test("dönemler Mart ve Ekim; dönem ayı içindeyken o dönem de listede", () => {
    assert.deepEqual(donemSecenekleri("2026-12-13"), ["2027-03", "2027-10", "2028-03", "2028-10"]);
    assert.deepEqual(donemSecenekleri("2027-03-05", 2), ["2027-03", "2027-10"]);
    assert.equal(donemAdi("2027-10"), "Ekim 2027");
    assert.equal(donemAdi("2027-05"), "—");
  });
});

describe("doçentlik ön puanı", () => {
  test("doktora sonrası: aynı gün sayılmaz, tarih yoksa bilinmiyor", () => {
    assert.equal(doktoraSonrasiMi("2020-01-15", "2020-01-15"), false);
    assert.equal(doktoraSonrasiMi("2020-01-16", "2020-01-15"), true);
    assert.equal(doktoraSonrasiMi("", "2020-01-15"), null);
  });

  test("başlıca yazar katsayısı: iki yazarda 0,8 / 0,5, çok yazarda 0,5 / 0,5÷(n−1); kitapta eşit bölüşüm", () => {
    const k = kurallar.ortak_yazarlik;
    assert.equal(paylasimKatsayisi(k, yayin({ yazar_sayisi: 2, sira: 1 })), 0.8);
    assert.equal(paylasimKatsayisi(k, yayin({ yazar_sayisi: 2, sira: 2 })), 0.5);
    assert.equal(paylasimKatsayisi(k, yayin({ yazar_sayisi: 5, sira: 3, sorumlu: true })), 0.5);
    assert.equal(paylasimKatsayisi(k, yayin({ yazar_sayisi: 5, sira: 3 })), 0.125);
    assert.equal(paylasimKatsayisi(k, yayin({ tur: "kit", yazar_sayisi: 4, sira: 1 })), 0.25);
    assert.equal(paylasimKatsayisi({ kural: "esit" }, yayin({ yazar_sayisi: 3, sira: 1 })), 1 / 3);
  });

  test("madde tavanı: atıf 10'u aşmaz, ham toplam ayrı tutulur", () => {
    const b = beyan({ atif: { wos: 10, scopus: 0, bkci: 0, trd: 0, diger: 0 } });
    const s = onPuanHesapla(b, SET);
    const m5 = s.maddeler.find((m) => m.kod === "m5")!;
    assert.equal(m5.ham, 30);
    assert.equal(m5.sayilan, 10);
    assert.equal(s.toplam, 10);
    assert.equal(s.hamToplam, 30);
  });

  test("yayımlanmamış yayın puana katılmaz ama bekleyen puanda görünür; tezden yayın doktora sonrasına girmez", () => {
    const b = beyan({ yayinlar: [
      yayin({ baslik: "Hakemde", durum: "gon" }),
      yayin({ baslik: "Tezden", tezden: true, q: "", tarih: "2021-02-01" }),
      yayin({ baslik: "Q2", q: "2" }),
    ] });
    const s = onPuanHesapla(b, SET);
    assert.equal(s.bekleyenPuan, 30);
    assert.equal(s.yayinlar[0]!.sayildi, false);
    assert.equal(s.maddeler.find((m) => m.kod === "m3")!.sayilan, 20);
    assert.equal(s.toplam, 40);
    assert.equal(s.doktoraSonrasi, 20);
  });

  test("tarihi olmayan yayın doktora sonrasına sayılmaz ve uyarılır; Q bilinmeyen en düşük dilimden", () => {
    const s = onPuanHesapla(beyan({ yayinlar: [yayin({ q: "", tarih: "" })] }), SET);
    assert.equal(s.toplam, 10);
    assert.equal(s.doktoraSonrasi, 0);
    assert.match(s.yayinlar[0]!.not ?? "", /Q dilimi bilinmiyor/);
    assert.match(s.uyarilar.join(" "), /tarihi girilmediği/);
  });

  test("bütün koşulları karşılayan aday: 100+ puan, eksik yok", () => {
    const b = beyan({
      yayinlar: [
        yayin({ baslik: "A" }), yayin({ baslik: "B", q: "2" }), yayin({ baslik: "C", q: "2", yazar_sayisi: 3, sira: 1 }),
        yayin({ baslik: "D", indeks: "trd" }), yayin({ baslik: "E", indeks: "trd" }), yayin({ baslik: "F", indeks: "ulh", yazar_sayisi: 2, sira: 2 }),
        yayin({ baslik: "Tez", tezden: true, indeks: "trd", tarih: "2019-06-01" }),
        yayin({ baslik: "Bildiri", tur: "bil", indeks: "cpci" }),
      ],
      atif: { wos: 2, scopus: 0, bkci: 0, trd: 0, diger: 0 },
      ders: { yariyil: 4 },
      dil: { tur: "yds", puan: 72.5, tarih: "2023-04-01" },
    });
    const s = onPuanHesapla(b, SET);
    // 30 + 20 + 10 (0,5×20) + 10 + 10 + 2 (0,5×4) + 8 (tez) + 5 + 6 + 2 = 103
    assert.equal(s.toplam, 103);
    assert.equal(s.doktoraSonrasi, 95);
    assert.deepEqual(s.eksikler, []);
    assert.ok(s.kosullar.every((k) => k.karsilaniyor));
  });

  test("eksikler koşul adıyla ve açıkla yazılır; doktora tarihi yoksa doktora sonrası ölçülemez", () => {
    const b = beyan({ kisisel: { ...beyan().kisisel, doktora_tarihi: "" }, yayinlar: [yayin({})] });
    const s = onPuanHesapla(b, SET);
    assert.ok(s.eksikler.some((e) => e.startsWith("Toplam puan: 70 puan")));
    assert.ok(s.eksikler.some((e) => e.startsWith("Doktora sonrası puan: Doktora bitiş tarihi")));
    assert.ok(s.eksikler.some((e) => e.startsWith("Yabancı dil")));
    assert.match(teslimOzeti("Dr. Ayşe Demir", "Mart 2027", "Sağlık Bilimleri", s), /Beyana dayalı ön puan: 30/);
    assert.match(teslimOzeti("Dr. Ayşe Demir", "Ekim 2027", "Sağlık Bilimleri", null), /Kriter doğrulaması bekleniyor/);
  });

  test("kural denetimi bozuk seti reddeder, örnek seti kabul eder", () => {
    assert.deepEqual(kurallariDenetle(kurallar).hatalar, []);
    const bozuk = { ...kurallar, yayin_puanlari: [{ madde: "m99", puan: 5, ad: "x", turler: ["mak"], indeksler: ["trd"] }] };
    assert.match(kurallariDenetle(bozuk).hatalar.join(" "), /bilinmeyen madde "m99"/);
    assert.ok(kurallariDenetle(null).hatalar.length > 0);
  });

  test("örnek (demo) set madde kaynağı taşımaz: uzman onayına giremez", () => {
    assert.ok(kaynaksizlar(kurallar).length > 0);
  });
});

/*
  RESMÎ SET (13.12.2026): ÜAK Sağlık Bilimleri Tablo 10'dan. Her madde ve
  koşul kaynak bağlantısı + sayfa taşır; tezden yayın yalnızca 3. maddede,
  Q dilimi bilinmeyen SCIE makalesi puanlanmaz, g+h ve c+d alt tavanı 5.
*/
describe("doçentlik resmî Sağlık Bilimleri seti", () => {
  const resmi = JSON.parse(readFileSync(new URL("../../lib/docentlik/resmi/saglik-bilimleri.json", import.meta.url), "utf8"));
  const RESMI: KriterSeti = { id: "r1", ad: "ÜAK Tablo 10", surum: 2, temel_alan: "Sağlık Bilimleri", donem: "2027-03", kurallar: resmi };
  const TABLO = "https://www.uak.gov.tr/documents/documents/6acce41f4f9a0.pdf";

  test("kural denetiminden geçer; her madde ve koşulun https kaynağı ve sayfası var; 13 madde", () => {
    assert.deepEqual(kurallariDenetle(resmi).hatalar, []);
    assert.deepEqual(kaynaksizlar(resmi), []);
    assert.equal(resmi.maddeler.length, 13);
    assert.ok(resmi.maddeler.every((m: { kaynak: { url: string } }) => m.kaynak.url === TABLO));
    assert.ok(resmi.yayin_puanlari.every((r: { kaynak?: { sayfa: number } }) => (r.kaynak?.sayfa ?? 0) >= 1));
  });

  test("eşikler tablodaki gibi: Q1 30, AHCI 20, TR Dizin 10, tezden SCIE 20, atıf WoS 3", () => {
    const puan = (y: Partial<AdayYayini>) => onPuanHesapla(beyan({ yayinlar: [yayin(y)] }), RESMI).yayinlar[0]!;
    assert.equal(puan({ q: "1" }).puan, 30);
    assert.equal(puan({ indeks: "ahci", q: "" }).puan, 20);
    assert.equal(puan({ indeks: "trd", q: "" }).madde, "m2");
    assert.equal(puan({ tezden: true }).madde, "m3");
    assert.equal(puan({ tezden: true }).puan, 20);
    assert.equal(resmi.atif.wos, 3);
  });

  test("Q dilimi bilinmeyen SCIE makalesi puanlanmaz ve notu doğru yazar", () => {
    const s = onPuanHesapla(beyan({ yayinlar: [yayin({ q: "" })] }), RESMI).yayinlar[0]!;
    assert.equal(s.puan, 0);
    assert.match(s.not ?? "", /dilim girilmeden puanlanmaz/);
    assert.doesNotMatch(s.not ?? "", /en düşük dilimi uygulandı/);
  });

  test("4. madde c+d alt tavanı 5: üç diğer kitap 15 değil 5 puan", () => {
    const kitap = (i: number) => yayin({ baslik: `Kitap ${i}`, tur: "kit", indeks: "yok", q: "" });
    const s = onPuanHesapla(beyan({ yayinlar: [kitap(1), kitap(2), kitap(3)] }), RESMI);
    const m4 = s.maddeler.find((m) => m.kod === "m4")!;
    assert.equal(m4.ham, 5);
    assert.equal(m4.hamSonra, 5);
    assert.match(s.yayinlar[1]!.not ?? "", /alt tavanı doldu/);
  });
});

describe("doçentlik form durumu", async () => {
  const { formDurumu, formSekmesi } = await import("../../lib/docentlik/form-durumu.ts");
  const simdi = Date.parse("2026-12-13T12:00:00Z");
  test("teslim > iptal > süre", () => {
    assert.equal(formDurumu({ teslim_at: "2026-12-01T00:00:00Z", iptal_at: null, son_gecerlilik: "2026-12-02T00:00:00Z" }, simdi), "teslim");
    assert.equal(formDurumu({ teslim_at: null, iptal_at: "2026-12-01T00:00:00Z", son_gecerlilik: "2026-12-30T00:00:00Z" }, simdi), "iptal");
    assert.equal(formDurumu({ teslim_at: null, iptal_at: null, son_gecerlilik: "2026-12-13T12:00:00Z" }, simdi), "suresi_doldu");
    assert.equal(formDurumu({ teslim_at: null, iptal_at: null, son_gecerlilik: "2026-12-14T00:00:00Z" }, simdi), "acik");
    assert.equal(formSekmesi("uydurma"), "tumu");
  });
});
