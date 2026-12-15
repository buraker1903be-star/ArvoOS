import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pdfSayfaMetinleri } from "../../lib/pdf/sayfa-metni.ts";
import { adayBeyaniniOku, teslimEksikleri, type AdayBeyani, type AdayYayini } from "../../lib/docentlik/beyan.ts";
import { onPuanHesapla, type KriterKurallari, type KriterSeti } from "../../lib/docentlik/puan.ts";
import { onHesapla, sonucDurumu, type OnHesapSeti } from "../../lib/docentlik/on-hesap.ts";
import { kaynaklariDenetle, sayiGeciyor, type BelgeMetni } from "../../lib/docentlik/kaynak-denetimi.ts";
import { belirsizleriIncelemeyeAl, sayfaKapsami, sayfaRaporuOku } from "../../lib/docentlik/sayfa-kapsami.ts";

/*
  DOÇENTLİK HESAPLAYICI UÇTAN UCA (15.12.2026). Eğitim Bilimleri Tablo
  1'in eskiden "puan motoru hesaplamıyor" denen yedi kuralı tek tek:
  her biri PDF'te açıkça tanımlı, artık beyandan hesaplanıyor. Beyanda
  bilgisi olmayan (eski teslim) aday için kural UYGULANAMAZ ve madde
  dışarıda kalır: Kısmi ön hesaplama, neden yazılı.
*/
const oku = (ad: string) => readFileSync(new URL(`../fixtures/${ad}`, import.meta.url));
const kayit = JSON.parse(oku("docentlik-arvoai-egitim.json").toString("utf8"));
const sayfalar = pdfSayfaMetinleri(new Uint8Array(oku("uak/tablo1-egitim-bilimleri.pdf"))).sayfalar;
const URL_ = kayit.belgeler[0].url as string;
const belge: BelgeMetni[] = [{ url: URL_, sayfalar }];
const kurallar = (): KriterKurallari => {
  const k: KriterKurallari = structuredClone(kayit.kurallar);
  for (const d of k.desteklenmeyen ?? []) d.cozum = { karar: "elle", notu: "Uzman elle değerlendirir." };
  return k;
};
const SET = (k = kurallar()): KriterSeti => ({ id: "e1", ad: "Eğitim Bilimleri · ÜAK Tablo 1", surum: 1, temel_alan: "Eğitim Bilimleri", donem: "2026-10", kurallar: k });
const ON = (k = kurallar()): OnHesapSeti => ({ ...SET(k), durum: "taslak", donem_durumu: "dogrulandi" });
const HEDEF = { temel_alan: "Eğitim Bilimleri", donem: "2026-10" };

const yayin = (ek: Partial<AdayYayini>): AdayYayini => ({
  baslik: "Makale", tur: "mak", indeks: "ssci", q: "1", durum: "yay", yazar_sayisi: 1, sira: 1, sorumlu: false, tezden: false, tarih: "2022-05-01",
  kitap: "", ders_kitabi: false, toplanti: "", editor_yoksis: false, komite_temsilci: false, ...ek,
});
/* Bugünkü formdan boş bir aday: yeni alanların hepsi TANIMLI (0 / boş / hayır). */
function aday(ek: (b: AdayBeyani) => void = () => {}): AdayBeyani {
  const b = adayBeyaniniOku(new FormData());
  b.kisisel.ad = "Dr. Deneme"; b.kisisel.doktora_tarihi = "2020-01-15";
  b.basvuru.temel_alan = "Eğitim Bilimleri"; b.basvuru.donem = "2026-10";
  b.beyan = true;
  ek(b);
  return b;
}
const madde = (b: AdayBeyani, kod: string, k = kurallar()) => onPuanHesapla(b, SET(k)).maddeler.find((m) => m.kod === kod)!;

describe("yedi kural · beyandan hesap", () => {
  test("1 · yabancı uyruklu / denklik adayı: TR Dizin yerine 1. madde a–c yayını", () => {
    const yayinlar = [yayin({ indeks: "ulh", q: "", tarih: "2022-01-01" }), yayin({ indeks: "esci", q: "", tarih: "2022-02-01" })];
    const tc = aday((b) => { b.yayinlar = yayinlar; });
    const yabanci = aday((b) => { b.yayinlar = yayinlar; b.basvuru.aday_turu = "yabanci"; });
    const k2 = (b: AdayBeyani) => onPuanHesapla(b, SET()).kosullar.find((c) => c.kod === "m2_iki")!;
    assert.equal(k2(tc).karsilaniyor, false, "T.C. adayında TR Dizin makalesi şart");
    assert.equal(k2(yabanci).karsilaniyor, true, "yabancı uyruklu adayda ESCI makalesi TR Dizin'in yerine geçer");
    assert.match(k2(yabanci).mevcut, /istisna/);
    const denklik = aday((b) => { b.yayinlar = [yayinlar[0], yayin({ indeks: "uld", q: "", tarih: "2022-02-01" })]; b.basvuru.aday_turu = "denklik"; });
    assert.equal(k2(denklik).karsilaniyor, false, "1. madde d (diğer uluslararası) istisnaya girmez");
  });

  test("2 · ders kitabı puanlanmaz; aynı kitaptan yalnızca bir bölüm (en yüksek puanlı)", () => {
    const b = aday((x) => { x.yayinlar = [
      yayin({ baslik: "Ders kitabı", tur: "kit", indeks: "bkci", q: "", ders_kitabi: true }),
      yayin({ baslik: "Bölüm A", tur: "bol", indeks: "bkci", q: "", kitap: "Eğitim El Kitabı" }),
      yayin({ baslik: "Bölüm B", tur: "bol", indeks: "bkci", q: "", kitap: "  eğitim el kitabı " }),
    ]; });
    const p = onPuanHesapla(b, SET());
    assert.equal(p.maddeler.find((m) => m.kod === "m4")!.sayilan, 10, "yalnızca bir BKCI bölümü (10)");
    assert.match(p.yayinlar[0].not ?? "", /Ders kitabı bu maddede puanlanmaz/);
    assert.match(p.yayinlar[2].not ?? "", /Aynı kitaptan yalnızca bir bölüm/);
    const ayri = aday((x) => { x.yayinlar = [yayin({ tur: "bol", indeks: "bkci", q: "", kitap: "A" }), yayin({ tur: "bol", indeks: "bkci", q: "", kitap: "B" })]; });
    assert.equal(madde(ayri, "m4").sayilan, 20, "farklı kitaplar ikisi de (tavan 20)");
  });

  test("3 · atıf yalnızca kendine atıf hariç / aynı yayında tek sayıldığı teyit edilince puanlanır", () => {
    const teyitli = aday((b) => { b.atif = { wos: 2, scopus: 0, bkci: 0, trd: 1, diger: 0, teyit: true }; });
    assert.equal(madde(teyitli, "m5").sayilan, 8);
    assert.equal(madde(teyitli, "m5").disarida ?? null, null);
    assert.ok(teslimEksikleri({ ...teyitli, atif: { ...teyitli.atif, teyit: false } }).some((e) => /Atıf sayılarının/.test(e)), "yeni formda teyitsiz atıf gönderilemez");
  });

  test("4 · ikinci / eş danışman asıl danışman puanının yarısını alır", () => {
    const b = aday((x) => { x.faaliyet.doktora_tez = 1; x.faaliyet.doktora_tez_es = 1; x.faaliyet.yl_tez_es = 1; });
    assert.equal(madde(b, "m6").sayilan, 5 + 2.5 + 1.5);
  });

  test("5 · aynı bilimsel toplantıdan en fazla bir çalışma; komite şartı olmayan diğer toplantı puanlanmaz", () => {
    const b = aday((x) => { x.yayinlar = [
      yayin({ baslik: "CPCI", tur: "bil", indeks: "cpci", q: "", toplanti: "ECER 2022" }),
      yayin({ baslik: "Aynı toplantı CPCI", tur: "bil", indeks: "cpci", q: "", toplanti: "ecer 2022" }),
      yayin({ baslik: "Ulusal kongre", tur: "bil", indeks: "uld", q: "", toplanti: "UEBK 2021", komite_temsilci: false }),
    ]; });
    const p = onPuanHesapla(b, SET());
    assert.equal(p.maddeler.find((m) => m.kod === "m8")!.sayilan, 5);
    assert.match(p.yayinlar[1].not ?? "", /Aynı bilimsel toplantıdan/);
    assert.match(p.yayinlar[2].not ?? "", /Şart sağlanmadı: Düzenleme komitesinde/);
  });

  test("6 · yıllık programda iki farklı yıl ders 2 puan; doktora sonrası 2 yıl kadro 2 puan almış sayılır", () => {
    assert.equal(madde(aday((b) => { b.ders.yillik_yil = 4; }), "m9").sayilan, 4);
    assert.equal(madde(aday((b) => { b.ders.kadro_yil = 2; }), "m9").sayilan, 2);
    assert.equal(madde(aday((b) => { b.ders.kadro_yil = 1; }), "m9").sayilan, 0);
    assert.equal(madde(aday((b) => { b.ders.yariyil = 12; b.ders.yillik_yil = 2; b.ders.kadro_yil = 5; }), "m9").sayilan, 6, "tavan 6");
  });

  test("7 · patent puanı buluşçu sayısına bölünür", () => {
    const b = aday((x) => { x.patentler = [{ tur: "patent_ulusal", kisi: 4 }, { tur: "patent_uluslararasi", kisi: 1 }]; x.faaliyet.patent_ulusal = 1; x.faaliyet.patent_uluslararasi = 1; });
    assert.equal(madde(b, "m10").sayilan, 10 / 4 + 20);
  });

  test("YÖKSİS editör şartı: diğer kitapta bölüm yalnızca editör YÖKSİS'e kayıtlıysa", () => {
    const b = (e: boolean) => aday((x) => { x.yayinlar = [yayin({ tur: "bol", indeks: "trd", q: "", kitap: "K", editor_yoksis: e })]; });
    assert.equal(madde(b(true), "m4").sayilan, 3);
    assert.equal(madde(b(false), "m4").sayilan, 0);
  });

  test("bütün yeni kurallar kaynaklı ve gerçek PDF'te sayfasında, sayısıyla (0,5 = 'yarısını')", () => {
    const d = kaynaklariDenetle(kurallar(), belge).sonuclar;
    for (const yer of ["genel:aday_istisnasi", "genel:kitap_kisitlari", "genel:ayni_toplanti_tek", "genel:atif_sayimi", "genel:es_danisman", "genel:kadro_yili", "genel:patent_kisi_bolme", "faaliyet:ders_yillik", "yayin_sart:19", "yayin_sart:27", "genel:q_tanimi", "genel:yayimlanmis_tanimi", "nitel:bilim_alani"]) {
      const r = d.find((x) => x.yer === yer);
      assert.equal(r?.durum, "tamam", `${yer}: ${r?.aciklama}`);
    }
    assert.ok(sayiGeciyor("ikinci danışman ise yarısını alır.", 0.5));
    assert.ok(!sayiGeciyor("dört farklı yarıyılda ders", 0.5), "yarıyıl yarım değil");
  });
});

describe("Kısmi ön hesaplama", () => {
  /* Bu tarihten önce teslim edilmiş beyan: yeni alanlar yok. */
  const eski = (): AdayBeyani => JSON.parse(oku("docentlik-ornek-beyan-egitim.json").toString("utf8"));

  test("eski teslim: atıf teyidi, danışman rolü ve toplantı adı yok → m5, m6, m8 dışarıda, nedenleri ve olası puanları yazılı", () => {
    const p = onHesapla(eski(), ON(), belge, HEDEF);
    assert.equal(p.hesap?.durum, "kismi");
    const d = Object.fromEntries((p.disarida ?? []).map((x) => [x.madde, x]));
    assert.deepEqual(Object.keys(d).sort(), ["m5", "m6", "m8"]);
    assert.match(d.m5.neden, /teyit edilmedi/);
    assert.match(d.m6.neden, /asıl mı ikinci\/eş mi/);
    assert.match(d.m8.neden, /toplantı adı beyanda yok|Düzenleme komitesinde/);
    assert.equal(d.m5.olasi, 8);
    assert.equal(p.toplam, 107.5 - 8 - 5 - 6.5, "dışarıdaki maddeler toplama girmez");
    const m5 = p.kosullar.find((c) => c.kod === "m5_bes")!;
    assert.equal(m5.karsilaniyor, false);
    assert.match(m5.inceleme ?? "", /Dışarıda kalan maddeye bağlı: Atıf/);
    assert.equal(sonucDurumu("on_hesap", p), "kismi");
  });

  test("koşul dışarıdaki madde olmadan da karşılanıyorsa 'karşılanıyor' (inceleme değil)", () => {
    const p = onHesapla(eski(), ON(), belge, HEDEF);
    const m1 = p.kosullar.find((c) => c.kod === "m1_q")!;
    assert.equal(m1.karsilaniyor, true);
    assert.equal(m1.inceleme ?? null, null);
  });

  test("bugünkü formla aynı aday: dışarıda madde yok, toplam uzman hesabıyla aynı (107,5)", () => {
    const b = eski();
    b.atif.teyit = true; b.faaliyet.doktora_tez_es = 0; b.faaliyet.yl_tez_es = 0; b.ders.yillik_yil = 0; b.ders.kadro_yil = 0; b.patentler = [];
    b.yayinlar.forEach((y, i) => Object.assign(y, { kitap: "K", toplanti: `T${i}`, ders_kitabi: false, editor_yoksis: false, komite_temsilci: true }));
    const p = onHesapla(b, ON(), belge, HEDEF);
    assert.deepEqual(p.disarida, []);
    assert.equal(p.toplam, 107.5);
    assert.equal(p.hesap?.durum, "on_hesap");
  });

  test("kitap adı girilmemiş iki bölüm: aynı kitap kuralı uygulanamaz → madde dışarıda", () => {
    const b = aday((x) => { x.yayinlar = [yayin({ tur: "bol", indeks: "bkci", q: "" }), yayin({ tur: "bol", indeks: "bkci", q: "" })]; });
    const p = onPuanHesapla(b, SET());
    assert.match(p.maddeler.find((m) => m.kod === "m4")!.disarida ?? "", /kitap adı beyanda yok/);
  });

  test("patent satırı olmayan eski beyan: kişi sayısına bölünemez → m10 dışarıda", () => {
    const b = aday((x) => { delete x.patentler; x.faaliyet.patent_ulusal = 1; });
    assert.match(madde(b, "m10").disarida ?? "", /buluşçu sayısı/);
  });
});

describe("PDF'in sayfa sayfa işlenişi", () => {
  const okuma = (k: KriterKurallari) => { k.cikarim = { saglayici: "t", model: null, tarih: "2026-12-15", pdfler: [{ url: URL_, ad: "Tablo 1", sha256: "x", sayfa_sayisi: 5 }], tamam: 0, sorunlu: 0, sayfalar: sayfaRaporuOku(kayit.sayfalar, URL_, 5) }; return k; };

  test("beş sayfa işlendi; s. 5 (dipnot ve tanımlar) kurallara dayanak; belirsiz işaretli kuralın sayfası incelemede", () => {
    const s = sayfaKapsami(okuma(kurallar()), belge);
    assert.equal(s.length, 5);
    // Kayıttaki örnek işaret: madde 7 c (Ar-Ge) "belirsiz" (s. 3).
    assert.deepEqual(s.map((x) => x.durum), ["islendi", "islendi", "incelemede", "islendi", "islendi"], JSON.stringify(s.map((x) => [x.sayfa, x.durum, x.neden])));
    assert.ok(s[4].kural >= 2, "Q tanımı ve yayımlanmış makale tanımı s. 5'e bağlı");
    assert.ok(s[0].kural > 10);
  });

  test("hiçbir kurala bağlanmayan hüküm sayfası ve okunamayan hüküm 'incelemede'", () => {
    const k = okuma(kurallar());
    delete k.genel!.q_tanimi; delete k.genel!.yayimlanmis_tanimi;
    k.nitel_sartlar = k.nitel_sartlar!.filter((n) => n.kaynak?.sayfa !== 5);
    k.cikarim!.sayfalar![4].icerik = ["dipnot", "tanim"];
    k.cikarim!.sayfalar![2].belirsiz = [{ alinti: "Aynı bilimsel toplantıda sunulan en fazla bir çalışma puanlanabilir.", neden: "Örnek: toplantı tanımı belirsiz", madde: "m8" }];
    const s = sayfaKapsami(k, belge);
    assert.equal(s[4].durum, "incelemede");
    assert.match(s[4].neden ?? "", /hiçbir kurala bağlanmadı/);
    assert.equal(s[2].durum, "incelemede");
    assert.match(s[2].neden ?? "", /2 hüküm okunamadı/, "model raporundaki 1 + belirsiz işaretli 1 kural");
  });

  test("metni çıkarılamayan sayfa (taranmış) incelemede", () => {
    const s = sayfaKapsami(kurallar(), [{ url: URL_, sayfalar: [...sayfalar.slice(0, 4), "Sayfa 5 / 5"] }]);
    assert.match(s[4].neden ?? "", /metin çıkarılamadı/);
  });

  test("okunamayan hüküm desteklenmeyen kurala çevrilir; maddesi verilmişse yalnız o maddeyi etkiler", () => {
    const k = kurallar();
    const n = belirsizleriIncelemeyeAl(k, [{ url: URL_, sayfa: 2, icerik: ["kural_tablosu"], ozet: "", belirsiz: [{ alinti: "ansiklopedi maddelerinin üç veya daha çok maddesi", neden: "zaten var" }, { alinti: "Yayınlanan kitabın tüm bölümleri başvurulan", neden: "Örnek", madde: "m4" }] }]);
    assert.equal(n, 2);
    const d = k.desteklenmeyen!.find((x) => x.kod === "s2_belirsiz_2")!;
    assert.equal(d.kaynak?.bent, "Madde 4 · belirsiz hüküm");
    assert.equal(belirsizleriIncelemeyeAl(k, [{ url: URL_, sayfa: 2, icerik: [], ozet: "", belirsiz: [{ alinti: "Yayınlanan kitabın tüm bölümleri başvurulan", neden: "tekrar" }] }]), 0, "aynı alıntı iki kez eklenmez");
  });

  test("model raporu süzülür: belge dışı sayfa ve kısa alıntı düşer", () => {
    const r = sayfaRaporuOku([{ sayfa: 9, icerik: ["x"] }, { sayfa: 2, icerik: ["kural_tablosu", 4], ozet: "ok", belirsiz: [{ alinti: "kısa", neden: "" }] }, "çöp"], URL_, 5);
    assert.deepEqual(r, [{ url: URL_, sayfa: 2, icerik: ["kural_tablosu"], ozet: "ok", belirsiz: [] }]);
  });
});
