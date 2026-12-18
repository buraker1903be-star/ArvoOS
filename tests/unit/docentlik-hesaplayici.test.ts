import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pdfSayfaMetinleri } from "../../lib/pdf/sayfa-metni.ts";
import { adayBeyaniniOku, teslimEksikleri, type AdayBeyani, type AdayYayini } from "../../lib/docentlik/beyan.ts";
import { ansiklopediBolumleri, kurallariDenetle, onPuanHesapla, type KriterKurallari, type KriterSeti } from "../../lib/docentlik/puan.ts";
import { onHesapla, sonucDurumu, type OnHesapSeti } from "../../lib/docentlik/on-hesap.ts";
import { alintilariTamamla, kaynaklariDenetle, sayiGeciyor, type BelgeMetni } from "../../lib/docentlik/kaynak-denetimi.ts";
import { belirsizleriIncelemeyeAl, belirsizYeri, sayfaKapsami, sayfaRaporuOku } from "../../lib/docentlik/sayfa-kapsami.ts";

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

describe("ansiklopedi maddeleri (Madde 4 · üç madde bir kitap bölümü)", () => {
  /* Eskiden "puan motoru hesaplamıyor" denen sekizinci kural: gerçek ArvoAI çıkarımında (4b6f3ef8) Madde 4'ü dışarıda bırakıp toplamı 10 puan düşürdü. */
  const ans = (kitap: string) => yayin({ tur: "ans", indeks: "bkci", q: "", kitap });
  const bolum = madde(aday((x) => { x.yayinlar = [yayin({ tur: "bol", indeks: "bkci", q: "", kitap: "A" })]; }), "m4").sayilan;

  test("aynı ansiklopediden üç madde bir kitap bölümü kadar puan alır; iki madde puan almaz", () => {
    assert.ok(bolum > 0);
    assert.equal(madde(aday((x) => { x.yayinlar = [ans("Eğitim Ansiklopedisi"), ans("eğitim  ansiklopedisi"), ans("Eğitim Ansiklopedisi")]; }), "m4").sayilan, bolum);
    assert.equal(madde(aday((x) => { x.yayinlar = [ans("E"), ans("E")]; }), "m4").sayilan, 0);
    const r = onPuanHesapla(aday((x) => { x.yayinlar = [ans("E"), ans("E"), ans("E")]; }), SET()).yayinlar;
    assert.match(r[2].not ?? "", /bir kitap bölümü olarak puanlandı/);
    assert.doesNotMatch(r[2].not ?? "", /tek başına puanlanmaz/);
  });
  test("altı madde iki bölüm; ama bölümler aynı ansiklopediden olduğu için aynı kitap kuralı tek bölümü sayar", () => {
    const b = aday((x) => { x.yayinlar = Array.from({ length: 6 }, () => ans("E")); });
    const r = ansiklopediBolumleri(b, kurallar().genel!.ansiklopedi);
    assert.deepEqual([...r.bolum], [2, 5]);
    assert.match(r.not.get(0)!, /3 madde bir kitap bölümü sayılır \(6 madde → 2 bölüm\)/);
    assert.equal(madde(b, "m4").sayilan, bolum);
  });
  test("iki ayrı ansiklopedi ayrı sayılır; kural yoksa her madde notla puansız", () => {
    const b = aday((x) => { x.yayinlar = [ans("E"), ans("F"), ans("E"), ans("F"), ans("E"), ans("F")]; });
    assert.deepEqual([...ansiklopediBolumleri(b, kurallar().genel!.ansiklopedi).bolum].sort(), [4, 5]);
    const r = ansiklopediBolumleri(b, undefined);
    assert.equal(r.bolum.size, 0);
    assert.match(r.not.get(0)!, /ansiklopedi maddesi puanlanmıyor/);
  });
  test("ansiklopedi adı yazılmamış madde teslimde eksik sayılır", () => {
    const b = aday((x) => { x.yayinlar = [ans("")]; });
    assert.ok(teslimEksikleri(b).some((e) => /ansiklopedinin adını yazın/.test(e)));
  });
});

describe("belirsiz hüküm yalnız ilgili kuralı etkiler (yer)", () => {
  /* Gerçek ArvoAI kabulünde (4b6f3ef8) beş sayfadaki belirsiz işaretler madde düzeyinde uygulandı: 107,5 olması gereken aday 80,5 çıktı. */
  const tam = (ek: (b: AdayBeyani) => void = () => {}): AdayBeyani => {
    const b: AdayBeyani = JSON.parse(oku("docentlik-ornek-beyan-egitim.json").toString("utf8"));
    b.atif.teyit = true; b.faaliyet.doktora_tez_es = 0; b.faaliyet.yl_tez_es = 0; b.ders.yillik_yil = 0; b.ders.kadro_yil = 0; b.patentler = [];
    b.yayinlar.forEach((y, i) => Object.assign(y, { kitap: "K", toplanti: `T${i}`, ders_kitabi: false, editor_yoksis: false, komite_temsilci: true }));
    ek(b);
    return b;
  };
  const belirsiz = (yer: string): KriterKurallari => {
    const k = kurallar();
    (k.desteklenmeyen ??= []).push({ kod: "s_belirsiz", ad: "Belirsiz hüküm", aciklama: "Örnek belirsizlik", yer });
    return k;
  };

  test("koşulu niteleyen belirsizlik: puan aynı, yalnız o koşul incelemede (Kısmi)", () => {
    const p = onHesapla(tam(), ON(belirsiz("kosul:m5_bes")), belge, HEDEF);
    assert.equal(p.toplam, 107.5);
    assert.deepEqual(p.disarida, []);
    assert.match(p.kosullar.find((c) => c.kod === "m5_bes")!.inceleme ?? "", /Belirsiz hüküm: Örnek belirsizlik/);
    assert.ok(p.kosullar.filter((c) => c.kod !== "m5_bes").every((c) => !c.inceleme));
    assert.equal(p.hesap?.durum, "kismi");
    assert.deepEqual(p.hesap?.nedenler, [], "genel neden değil");
  });
  test("yabancı aday istisnası belirsizse yalnız istisna adayının koşulu incelemede; T.C. adayı etkilenmez", () => {
    const tc = onHesapla(tam(), ON(belirsiz("genel:aday_istisnasi")), belge, HEDEF);
    assert.equal(tc.hesap?.durum, "on_hesap");
    assert.equal(tc.toplam, 107.5);
    const yab = onHesapla(tam((b) => { b.basvuru.aday_turu = "yabanci"; }), ON(belirsiz("genel:aday_istisnasi")), belge, HEDEF);
    assert.match(yab.kosullar.find((c) => c.kod === "m2_iki")!.inceleme ?? "", /Belirsiz hüküm/);
    assert.deepEqual(yab.disarida, []);
  });
  test("'yayımlanmış makale' tanımı belirsizse yalnız henüz sayılmayan yayını olan maddeye not düşer", () => {
    assert.equal(onHesapla(tam(), ON(belirsiz("genel:yayimlanmis_tanimi")), belge, HEDEF).hesap?.durum, "on_hesap");
    const p = onHesapla(tam((b) => { b.yayinlar[0].durum = "kabul"; }), ON(belirsiz("genel:yayimlanmis_tanimi")), belge, HEDEF);
    assert.deepEqual(p.disarida, [], "dışarıda bırakmaz");
    assert.ok(p.maddeler.some((m) => /Belirsiz hüküm/.test(m.inceleme ?? "")));
  });
  test("adayın kullanmadığı kural (patent bölme) sonucu etkilemez; kullanan adayda o madde dışarıda", () => {
    assert.equal(onHesapla(tam(), ON(belirsiz("genel:patent_kisi_bolme")), belge, HEDEF).hesap?.durum, "on_hesap");
    const p = onHesapla(tam((b) => { b.patentler = [{ tur: "ulusal", kisi: 2 }] as never; b.faaliyet.patent_ulusal = 1; }), ON(belirsiz("genel:patent_kisi_bolme")), belge, HEDEF);
    assert.deepEqual(p.disarida?.map((d) => d.madde), ["m10"]);
  });
});

describe("belirsiz alıntının bağlı olduğu kural (belirsizYeri)", () => {
  const k = kurallar();
  const istisna = k.genel!.aday_istisnasi!.kaynak!;
  test("modelin verdiği yer geçerliyse o; geçersizse alıntıdan bulunur", () => {
    assert.equal(belirsizYeri(k, { sayfa: 1, url: URL_ }, { alinti: "herhangi bir uzun cümle ama yer verilmiş", yer: "kosul:m5_bes" }), "kosul:m5_bes");
    assert.equal(belirsizYeri(k, { sayfa: 1, url: URL_ }, { alinti: istisna.alinti!, yer: "kosul:yok" }), "genel:aday_istisnasi");
  });
  test("model alıntıyı cümlenin ortasından kesse de (gerçek çıktıdaki gibi) kural bulunur", () => {
    const a = istisna.alinti!;
    const parca = a.slice(Math.floor(a.length / 4), Math.floor(a.length / 4) + 60);
    assert.equal(belirsizYeri(k, { sayfa: 1, url: URL_ }, { alinti: `… ${parca} …` }), "genel:aday_istisnasi");
  });
  test("kısa ya da hiçbir kurala benzemeyen alıntı: yer yok (madde ya da genel neden)", () => {
    assert.equal(belirsizYeri(k, { sayfa: 1, url: URL_ }, { alinti: "kısa" }), null);
    assert.equal(belirsizYeri(k, { sayfa: 1, url: URL_ }, { alinti: "Bu cümle belgede hiçbir kurala benzemeyen uydurma bir hükümdür, eşleşmemeli." }), null);
  });
});

describe("yalnız doktora sonrası dersler (Madde 9)", () => {
  /* Gerçek ArvoAI kabulünde (e9073498) bu hüküm "desteklenmeyen" yazıldı ve Madde 9'u (4 puan) dışarıda bıraktı; form ders sorularını zaten yalnız doktora sonrası için soruyor. */
  test("kural maddenin dayanağında görünür, puanı değiştirmez; ders girmeyen adayda dayanak değil", () => {
    const b = aday((x) => { x.ders.yariyil = 4; });
    const ile = onHesapla(b, ON(), belge, HEDEF).maddeler.find((m) => m.kod === "m9")!;
    const k = kurallar(); delete k.genel!.ders_doktora_sonrasi;
    const olmadan = onHesapla(b, ON(k), belge, HEDEF).maddeler.find((m) => m.kod === "m9")!;
    assert.ok(ile.yerler?.includes("genel:ders_doktora_sonrasi"));
    assert.equal(ile.sayilan, olmadan.sayilan);
    assert.ok(ile.sayilan > 0);
    assert.ok(!onHesapla(aday(), ON(), belge, HEDEF).maddeler.find((m) => m.kod === "m9")?.yerler?.includes("genel:ders_doktora_sonrasi"));
  });
  test("bilinmeyen maddeye bağlanan kural yapı hatası", () => {
    const k = kurallar(); k.genel!.ders_doktora_sonrasi = { madde: "m99" };
    assert.ok(kurallariDenetle(k).hatalar.some((h) => /ders_doktora_sonrasi/.test(h)));
  });
});

describe("kısa alıntı: PDF'in kendi satırlarıyla tamamlama; doğrulanmayan atıf dışarıda", () => {
  /* Gerçek ArvoAI kabulü 0eb13bc9: atıf puanları (3, 2, 2, 1) doğru, alıntı yalnız a) bendi → Madde 5 0/8, toplam 99,5. */
  const kisa = () => { const k = kurallar(); k.atif.kaynak = { url: URL_, sayfa: 2, bent: "Madde 5 a", alinti: "a) SCIE, SSCI, AHCI, ESCI veya Scopus kapsamında yapılan atıf  3" }; return k; };
  const tam = (): AdayBeyani => {
    const b: AdayBeyani = JSON.parse(oku("docentlik-ornek-beyan-egitim.json").toString("utf8"));
    b.atif.teyit = true; b.faaliyet.doktora_tez_es = 0; b.faaliyet.yl_tez_es = 0; b.ders.yillik_yil = 0; b.ders.kadro_yil = 0; b.patentler = [];
    b.yayinlar.forEach((y, i) => Object.assign(y, { kitap: "K", toplanti: `T${i}`, ders_kitabi: false, editor_yoksis: false, komite_temsilci: true }));
    return b;
  };

  test("alıntı sayfada birebir ama sayılar eksik: sonraki satırlarla, aynı maddede kalarak tamamlanır", () => {
    const k = kisa();
    assert.equal(kaynaklariDenetle(k, belge).sonuclar.find((r) => r.yer === "atif")!.durum, "sayi_alintida_yok");
    assert.equal(alintilariTamamla(k, belge), 1);
    assert.match(k.atif.kaynak!.alinti!, /^a\) SCIE.*b\) BKCI.*c\) TR Dizin.*d\) Diğer uluslararası\/ulusal kitap veya dergide yapılan atıf 1$/);
    assert.equal(k.atif.kaynak!.alinti_tamamlandi, "a) SCIE, SSCI, AHCI, ESCI veya Scopus kapsamında yapılan atıf  3");
    assert.equal(kaynaklariDenetle(k, belge).sonuclar.find((r) => r.yer === "atif")!.durum, "tamam");
    assert.equal(alintilariTamamla(k, belge), 0, "ikinci kez dokunmaz");
  });
  test("sayfada olmayan alıntı ve madde başlığına kadar bulunamayan sayı: değişmez", () => {
    const k = kurallar();
    k.atif.kaynak = { url: URL_, sayfa: 2, bent: "Madde 5", alinti: "uydurma bir atıf hükmü cümlesi" };
    const fazla = kisa(); fazla.atif.diger = 7;
    assert.equal(alintilariTamamla(k, belge) + alintilariTamamla(fazla, belge), 0);
    assert.equal(fazla.atif.kaynak!.alinti_tamamlandi, undefined);
  });
  test("tamamlanamayan atıf kuralı: Madde 5 dışarıda, olası puanı yazılı (Kısmi)", () => {
    const k = kisa(); k.atif.diger = 7;
    const p = onHesapla(tam(), ON(k), belge, HEDEF);
    const m5 = p.disarida?.find((d) => d.madde === "m5");
    assert.ok(m5, JSON.stringify(p.disarida));
    assert.match(m5!.neden, /doğrulanmadı · Atıf puanları: Kuralın sayısı alıntıda geçmiyor/);
    assert.ok(m5!.olasi > 0);
    assert.equal(p.toplam, 107.5 - 8);
    assert.equal(p.hesap?.durum, "kismi");
  });
});
