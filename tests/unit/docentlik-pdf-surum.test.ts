import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pdfSayfaMetinleri } from "../../lib/pdf/sayfa-metni.ts";
import { belgeKimligi, temelAlanAdi, uakAdresiOnerisi } from "../../lib/docentlik/uak-belge.ts";
import { TEMEL_ALANLAR } from "../../lib/docentlik/beyan.ts";
import { kaynaklariDenetle, sayfalariDuzelt, sayiGeciyor, type BelgeMetni } from "../../lib/docentlik/kaynak-denetimi.ts";
import { surumFarki } from "../../lib/docentlik/surum-farki.ts";
import { kuralDegeri, onayEngeli, setDurumu, dogrulamaOzeti, cozulmemisDesteklenmeyen } from "../../lib/docentlik/kriter-durumu.ts";
import { kurallariDenetle, onPuanHesapla, type KriterKurallari, type KriterSeti } from "../../lib/docentlik/puan.ts";
import type { AdayBeyani } from "../../lib/docentlik/beyan.ts";

/*
  ÜAK PDF'İNDEN TASLAK · DÖNEM · SÜRÜM (15.12.2026). Gerçek Eğitim
  Bilimleri Tablo 1 PDF'i (6acce3cd9d98b.pdf, 5 sayfa) ve ondan türetilen,
  başlığında "TEST KOPYASI" yazan 2027 Mart sürüm testi PDF'i.

  Kurallar ELLE hazırlanmış örnek (tests/fixtures/docentlik-arvoai-egitim*.json);
  gerçek ArvoAI çıktısı DEĞİL. Burada sınanan: PDF kimliği okuması,
  kaynak denetimi, sürüm farkı ve puan motorunun bu kurallarla hesabı.
*/
const oku = (ad: string) => readFileSync(new URL(`../fixtures/${ad}`, import.meta.url));
const pdf1 = oku("uak/tablo1-egitim-bilimleri.pdf");
const pdf2 = oku("uak/tablo1-egitim-2027-mart-TEST.pdf");
const kayit1 = JSON.parse(oku("docentlik-arvoai-egitim.json").toString("utf8"));
const kayit2 = JSON.parse(oku("docentlik-arvoai-egitim-test-kopya.json").toString("utf8"));
const sayfa1 = pdfSayfaMetinleri(new Uint8Array(pdf1)).sayfalar;
const sayfa2 = pdfSayfaMetinleri(new Uint8Array(pdf2)).sayfalar;
const belge1: BelgeMetni[] = [{ url: kayit1.belgeler[0].url, sayfalar: sayfa1 }];
const belge2: BelgeMetni[] = [{ url: kayit2.belgeler[0].url, sayfalar: sayfa2 }];
const v1 = (): KriterKurallari => structuredClone(kayit1.kurallar);
const v2 = (): KriterKurallari => structuredClone(kayit2.kurallar);
/* Örnek setlerin desteklenmeyen kuralı kalmadı (15.12.2026, ansiklopedi motor kuralı oldu); o davranışı sınayan testler kendi kuralını ekler. */
function ornekDestekli(k: KriterKurallari): KriterKurallari {
  // Kaynak gerçek PDF'teki cümle: denetim onu doğrulamalı ki engel "kaynağı eksik" değil "çözülmedi" olsun.
  const url = k.kosullar[0].kaynak!.url;
  (k.desteklenmeyen ??= []).push({ kod: "m4_ornek", ad: "Madde 4 · örnek kural", aciklama: "Puan motorunun tanımadığı bir hüküm.", kaynak: { url, sayfa: 2, bent: "Madde 4 · ansiklopedi", alinti: "ansiklopedi maddelerinin üç veya daha çok maddesi bir kitap bölümü kabul edilir." } });
  return k;
}

describe("ÜAK PDF kimliği", () => {
  test("gerçek PDF: Tablo 1 · Eğitim Bilimleri, dönem YOK (tahmin edilmez)", () => {
    assert.equal(createHash("sha256").update(pdf1).digest("hex"), kayit1.belgeler[0].sha256);
    assert.equal(sayfa1.length, 5);
    const k = belgeKimligi(sayfa1);
    assert.equal(k.tabloNo, 1);
    assert.equal(k.temelAlan, "Eğitim Bilimleri");
    assert.equal(k.donem, null);
    assert.deepEqual(k.donemKanitlari, []);
  });

  test("test kopyası: aynı tablo, dönem 2027 Mart ilk sayfada yazıyor", () => {
    const k = belgeKimligi(sayfa2);
    assert.equal(k.tabloNo, 1);
    assert.equal(k.temelAlan, "Eğitim Bilimleri");
    assert.equal(k.donem, "2027-03");
    assert.equal(k.donemKanitlari[0].sayfa, 1);
  });

  test("akış testlerinin sayfa metni fikstürü PDF'lerden çıkarılanla aynı", () => {
    const f = JSON.parse(oku("uak/egitim-sayfa-metinleri.json").toString("utf8"));
    assert.deepEqual(f[kayit1.belgeler[0].url], sayfa1);
    assert.deepEqual(f[kayit2.belgeler[0].url], sayfa2);
  });

  /*
    16.12.2026: ÜAK Tablo 11'in başlığı "SOSYAL, BEŞERİ VE İDARİ BİLİMLER"
    (şapkasız); listedeki ad "Beşerî". Eskiden belge reddediliyordu.
  */
  test("gerçek PDF: Tablo 11 · Sosyal, Beşerî ve İdari Bilimler (başlıktaki şapkasız yazım tanınır)", () => {
    const pdf11 = oku("uak/tablo11-sosyal-beseri-idari.pdf");
    assert.equal(createHash("sha256").update(pdf11).digest("hex"), "2db064f6762165d614e60fd04524b1efbf53c08c55e03f71f91d3f1dbf35cba9");
    const s = pdfSayfaMetinleri(new Uint8Array(pdf11)).sayfalar;
    assert.equal(s.length, 6);
    const k = belgeKimligi(s);
    assert.equal(k.tabloNo, 11);
    assert.equal(k.temelAlan, "Sosyal, Beşerî ve İdari Bilimler");
    assert.match(k.baslik ?? "", /BEŞERİ VE İDARİ/);
    assert.equal(k.donem, null);
  });

  test("temel alan adı: şapka, büyük harf ve boşluk farkı aynı alana; başka alana kaymaz", () => {
    assert.equal(temelAlanAdi("Sosyal, Beşeri ve İdari Bilimler"), "Sosyal, Beşerî ve İdari Bilimler");
    assert.equal(temelAlanAdi("SOSYAL, BEŞERİ VE İDARİ BİLİMLER"), "Sosyal, Beşerî ve İdari Bilimler");
    assert.equal(temelAlanAdi("Sosyal,  Beşerî ve İdari  Bilimler"), "Sosyal, Beşerî ve İdari Bilimler");
    for (const a of TEMEL_ALANLAR) assert.equal(temelAlanAdi(a), a);
    assert.equal(temelAlanAdi("Sosyal Bilimler"), null);
    assert.equal(temelAlanAdi("Egitim Bilimleri"), null); // ğ ayırt edici, düşürülmez
  });

  test("ÜAK adresi yalnızca ÜAK dosya adı kalıbında önerilir", () => {
    assert.equal(uakAdresiOnerisi("6acce3cd9d98b.pdf"), "https://www.uak.gov.tr/documents/documents/6acce3cd9d98b.pdf");
    assert.equal(uakAdresiOnerisi("tablo1-egitim.pdf"), "");
  });
});

describe("örnek kuralların kaynak denetimi", () => {
  /* 15.12.2026: 81 → 93; yedi desteklenmeyen kural motor kuralı oldu, şartlar, tanımlar ve nitel şartlar eklendi. Aynı gün 94: ansiklopedi desteklenmeyenden genel kurala geçti (sayı aynı), "yalnız doktora sonrası dersler" eklendi. */
  test("v1: yapı hatasız, 94 kuralın hepsi gerçek PDF'te sayfasında ve sayısıyla", () => {
    assert.deepEqual(kurallariDenetle(v1()).hatalar, []);
    const d = kaynaklariDenetle(v1(), belge1);
    assert.equal(d.sonuclar.length, 94);
    assert.deepEqual(d.sonuclar.filter((s) => s.durum !== "tamam").map((s) => `${s.yer}: ${s.aciklama}`), []);
  });

  test("v2: test kopyasında hepsi tamam", () => {
    assert.deepEqual(kurallariDenetle(v2()).hatalar, []);
    const d = kaynaklariDenetle(v2(), belge2);
    assert.deepEqual(d.sonuclar.filter((s) => s.durum !== "tamam").map((s) => s.yer), []);
  });

  test("ilk sayfanın beş genel kuralı AYRI kurallar, kaynakları sayfa 1", () => {
    const k = v1();
    const d = kaynaklariDenetle(k, belge1).sonuclar;
    const bak = (yer: string) => { const r = d.find((x) => x.yer === yer)!; assert.equal(r.durum, "tamam", yer); assert.equal(r.kaynak!.sayfa, 1, yer); return kuralDegeri(k, yer); };
    assert.equal(bak("kosul:toplam"), "En az 100 puan");
    assert.match(bak("kosul:doktora_sonrasi"), /En az 90 puan doktora unvanından sonra \(madde 3 hariç\)/);
    assert.match(bak("haric"), /madde 3/);
    assert.match(bak("genel:tez_yayinlari"), /yalnızca madde 3/);
    assert.match(bak("genel:tek_bolum"), /tek bentte/);
    assert.equal(bak("ortak_yazarlik"), "Puan yazar sayısına eşit bölünür");
  });

  test("alıntı başka sayfadaysa sayfa düzeltilir ve iz bırakılır", () => {
    const k = v1();
    k.kosullar.find((c) => c.kod === "toplam")!.kaynak!.sayfa = 3;
    assert.equal(sayfalariDuzelt(k, belge1), 1);
    const kaynak = k.kosullar.find((c) => c.kod === "toplam")!.kaynak!;
    assert.equal(kaynak.sayfa, 1);
    assert.equal(kaynak.sayfa_duzeltildi, 3);
  });

  test("'biri' sözcüğü 1 sayılır, 'birinci' sayılmaz", () => {
    assert.ok(sayiGeciyor("biri TR Dizin kapsamındaki dergilerde", 1));
    assert.ok(!sayiGeciyor("birinci yazar olarak", 1));
  });
});

describe("sürüm farkı (v1 → 2027 Mart test kopyası)", () => {
  test("değişen Q1 puanı ve madde 5 tavanı, kaldırılan m13 b), eklenen m7 koşulu", () => {
    const f = surumFarki(v1(), v2());
    assert.deepEqual(f.degisen.map((r) => [r.eski, r.yeni]).sort(), [["En çok 10 puan", "En çok 12 puan"], ["30 puan", "35 puan"]].sort());
    assert.equal(f.kaldirilan.length, 1);
    assert.match(f.kaldirilan[0].anahtar, /yurtdisi/);
    assert.equal(f.eklenen.length, 1);
    assert.match(f.eklenen[0].anahtar, /m7_uc/);
    assert.ok(f.ayni > 70);
  });

  test("aynı kurallar: fark yok; yalnızca kaynak değişirse fark yok", () => {
    const b = v1();
    b.kosullar[0].kaynak!.sayfa = 2;
    const f = surumFarki(v1(), b);
    assert.equal(f.eklenen.length + f.degisen.length + f.kaldirilan.length, 0);
  });

  test("önceki sürümde uzmanın çözdüğü desteklenmeyen kural 'değişti' sayılmaz", () => {
    // Önizleme kabulünde (092ad482) ölçüldü: v1 onaylanırken yedi kurala karar yazıldı, fark 2 yerine 9 değişen gösterdi.
    const eski = ornekDestekli(v1());
    for (const d of eski.desteklenmeyen ?? []) d.cozum = { karar: "elle", notu: "Uzman elle değerlendirir." };
    const f = surumFarki(eski, ornekDestekli(v2()));
    assert.equal(f.degisen.length, 2);
    const metin = ornekDestekli(v1());
    metin.desteklenmeyen![0].aciklama += " (ÜAK metni değişti)";
    assert.equal(surumFarki(metin, ornekDestekli(v1())).degisen.length, 1);
  });
});

/* ---------- Örnek aday: motor hesabı ile uzmanın elle hesabı bent bent ---------- */

/* Örnek aday önizleme tohumuyla ORTAK fikstürde (scripts/onizleme/pglite.ts → Dr. Can Öztürk): önizlemede uzman aynı adayı elle hesaplar. */
/* Fikstür eski biçimde (15.12.2026 öncesi teslim); uzman hesabı bugünkü formun cevaplarıyla: atıf teyitli, her bildiri ayrı toplantıda ve komitede temsilci var. */
const ornekAday = (): AdayBeyani => {
  const b: AdayBeyani = JSON.parse(oku("docentlik-ornek-beyan-egitim.json").toString("utf8"));
  b.atif.teyit = true;
  b.faaliyet.doktora_tez_es = 0; b.faaliyet.yl_tez_es = 0;
  b.ders.yillik_yil = 0; b.ders.kadro_yil = 0;
  b.patentler = [];
  b.yayinlar.forEach((y, i) => Object.assign(y, { kitap: y.tur === "bol" ? "Eğitim Politikaları El Kitabı" : "", toplanti: `Toplantı ${i + 1}`, ders_kitabi: false, editor_yoksis: false, komite_temsilci: true }));
  return b;
};

describe("örnek aday · Eğitim Bilimleri v1", () => {
  const set: KriterSeti = { id: "e1", ad: "Eğitim Bilimleri · ÜAK Tablo 1", surum: 1, temel_alan: "Eğitim Bilimleri", donem: "2026-10", kurallar: v1() };
  const p = onPuanHesapla(ornekAday(), set);

  test("bent bent uzman hesabıyla aynı", () => {
    /*
      Uzmanın elle hesabı (eşit pay = puan / yazar sayısı):
        m1  Q1 30/3=10 + Q2 20 + Q3 15                 = 45
        m2  TR Dizin 10/2=5 + ulusal hakemli 4          = 9
        m3  tezden SSCI Q1 → madde 3 a) 20/2            = 10  (m1'de puanlanmaz)
        m4  BKCI bölüm                                  = 10
        m5  atıf WoS 2×3 + TR Dizin 1×2                 = 8
        m6  doktora tez danışmanlığı 1×5                = 5
        m7  proje araştırmacı 1×10                      = 10
        m8  CPCI 5 + ulusal bildiri 3/2=1,5             = 6,5
        m9  8 yarıyıl ders: her 4 farklı yarıyıl 2 puan = 4
        toplam 107,5 · doktora sonrası (madde 3 hariç) 97,5
    */
    const uzman: Record<string, number> = { m1: 45, m2: 9, m3: 10, m4: 10, m5: 8, m6: 5, m7: 10, m8: 6.5, m9: 4 };
    const motor = Object.fromEntries(p.maddeler.filter((m) => m.sayilan > 0).map((m) => [m.kod, m.sayilan]));
    assert.deepEqual(motor, uzman);
    assert.equal(p.toplam, 107.5);
    assert.equal(p.doktoraSonrasi, 97.5);
  });

  test("tez yayını yalnızca madde 3'te; her yayın tek bentte", () => {
    const tez = p.yayinlar.find((r) => r.baslik.startsWith("Doktora tezinden"))!;
    assert.equal(tez.madde, "m3");
    assert.equal(tez.puan, 10);
    assert.equal(new Set(p.yayinlar.map((r) => r.baslik)).size, p.yayinlar.length);
  });

  test("koşullar: 100 ve 90 eşikleri dahil hepsi karşılanıyor", () => {
    const k = Object.fromEntries(p.kosullar.map((c) => [c.kod, c.karsilaniyor]));
    assert.deepEqual(k, { toplam: true, doktora_sonrasi: true, m1_q: true, m2_iki: true, m3_bir: true, m5_bes: true, m8_bes: true, m9_iki: true });
  });

  /*
    Örnek kurallarda satırların süzgeci de tez işaretini taşıyor; genel
    kuralın KENDİ etkisini ölçmek için satırlardan tez işareti kaldırılır:
    genel kural varken tez yayını madde 3'e, yokken ilk eşleşen madde 1'e.
  */
  test("genel 'tez yayınları yalnızca madde 3' kuralı tek başına da uygulanır", () => {
    const tezsiz = () => { const k = v1(); for (const r of k.yayin_puanlari) delete r.tezden; return k; };
    const bul = (k: KriterKurallari) => onPuanHesapla(ornekAday(), { ...set, kurallar: k }).yayinlar.find((r) => r.baslik.startsWith("Doktora tezinden"))!.madde;
    assert.equal(bul(tezsiz()), "m3");
    const k = tezsiz();
    delete k.genel!.tez_yayinlari;
    assert.equal(bul(k), "m1");
  });
});

describe("set durumu ve onay engeli", () => {
  const taban = { tur: "resmi", durum: "taslak", donem: "2026-10", donem_belgesi_url: "https://www.uak.gov.tr/x", kurallar: v1(), kaynak_sha256: "a".repeat(64) };

  test("PDF'te dönem yoksa: Dönem doğrulanmalı; doğrulanınca gönderilene kadar personel incelemesinde", () => {
    assert.equal(setDurumu({ ...taban, donem_durumu: "dogrulanacak" }), "donem_dogrulama");
    assert.match(onayEngeli({ ...taban, donem_durumu: "dogrulanacak" }, null)!, /dönemi ÜAK duyurusundan doğrulamalı/);
    assert.equal(setDurumu({ ...taban, donem_durumu: "dogrulandi" }), "personel_incelemesi");
    assert.equal(setDurumu({ ...taban, donem_durumu: "dogrulandi", incelemeye_gonderildi_at: "2026-12-15T10:00:00Z" }), "uzman_incelemesi");
  });

  test("bütün kurallar uygun olsa da çözülmemiş desteklenmeyen kural onayı kapatır", () => {
    const k = ornekDestekli(v1());
    const s = { ...taban, kurallar: k, donem_durumu: "dogrulandi", incelemeye_gonderildi_at: "2026-12-15T10:00:00Z" };
    const sonuclar = kaynaklariDenetle(k, belge1).sonuclar;
    const hepsi = Object.fromEntries(sonuclar.map((r) => [r.yer, { karar: "uygun" as const }]));
    // Örnek setin desteklenmeyen kuralı kalmadı (eskiden yedi, sonra bir); örnek kural ekleniyor.
    assert.equal(cozulmemisDesteklenmeyen(k).length, 1);
    assert.match(onayEngeli(s, dogrulamaOzeti(sonuclar, hepsi))!, /1 kural çözülmedi/);
    for (const d of k.desteklenmeyen!) d.cozum = { karar: "elle", notu: "uzman bakar" };
    assert.equal(onayEngeli(s, dogrulamaOzeti(sonuclar, hepsi)), null);
  });
});
