import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { cekmeceSekmeleri, cekmeceSekmesi, krediDurumu } from "../../lib/konsol/musteri-cekmecesi";

/*
  Çekmecenin sekme kararı. Yetki MENÜDE gizlemekle bitmiyor; bu modül
  kararın kendisi, sayfa da aynı karara bakıp sorguyu hiç çalıştırmıyor.
*/
describe("müşteri çekmecesi sekmeleri", () => {
  test("finans kapalıyken Ödemeler sekmesi hiç yok", () => {
    assert.deepEqual(cekmeceSekmeleri("kurumsal", true).map((s) => s.kod), ["bilgiler", "kullanicilar", "urunler", "odemeler", "hareketler"]);
    assert.deepEqual(cekmeceSekmeleri("kurumsal", false).map((s) => s.kod), ["bilgiler", "kullanicilar", "urunler", "hareketler"]);
  });

  test("bireysel abonede Hareketler yok: etkinlik kütüğü kuruma bağlı", () => {
    assert.deepEqual(cekmeceSekmeleri("bireysel", true).map((s) => s.kod), ["bilgiler", "kullanicilar", "urunler", "odemeler"]);
    assert.deepEqual(cekmeceSekmeleri("bireysel", false).map((s) => s.kod), ["bilgiler", "kullanicilar", "urunler"]);
  });

  /*
    KULLANICILAR HER TÜRDE VAR (30.11.2026, mockup). Bireyselde kaynak
    başka — aboneliğin kendi hesabı — ama sekme duruyor: kurucunun ilk
    sorduğu şey "bu abonelik kimin hesabında" ve sekmeyi gizlemek
    cevabı iki tık uzağa, tam karta atardı.
  */
  test("Kullanıcılar sekmesi finanstan ve türden BAĞIMSIZ", () => {
    for (const tur of ["kurumsal", "bireysel", "grup", "arvo"] as const) {
      for (const finans of [true, false]) {
        assert.ok(cekmeceSekmeleri(tur, finans).some((s) => s.kod === "kullanicilar"), `${tur}/${finans}`);
      }
    }
    assert.deepEqual(cekmeceSekmesi("kullanicilar", "bireysel", false), { sekme: "kullanicilar", yetkisiz: false });
  });

  /*
    ADRES ANAHTARLARI DEĞİŞMEDİ. Ekran adları mockup'a göre yenilendi
    (Bilgiler → Genel Bilgiler, Ürünler ve Lisans → Lisanslar,
    Hareketler → Geçmiş) ama `pencere=` değerleri aynı kaldı: bayat
    bir yer imi ya da kabul kılavuzundaki bir adres sessizce
    "Genel Bilgiler"e düşmesin.
  */
  test("ekran adı mockup'tan, adres anahtarı eski", () => {
    const adlar = Object.fromEntries(cekmeceSekmeleri("kurumsal", true).map((s) => [s.kod, s.ad]));
    assert.deepEqual(adlar, {
      bilgiler: "Genel Bilgiler",
      kullanicilar: "Kullanıcılar",
      urunler: "Lisanslar",
      odemeler: "Ödemeler",
      hareketler: "Geçmiş",
    });
    assert.equal(cekmeceSekmesi("urunler", "kurumsal", true).sekme, "urunler");
    assert.equal(cekmeceSekmesi("hareketler", "kurumsal", true).sekme, "hareketler");
  });

  test("grup markası ve Arvo'nun kendi kaydı kurumsal sayılıyor", () => {
    for (const tur of ["grup", "arvo"] as const) {
      assert.ok(cekmeceSekmeleri(tur, true).some((s) => s.kod === "hareketler"), tur);
    }
  });

  test("tanınmayan pencere değeri bilgilere düşüyor, uyarı yok", () => {
    assert.deepEqual(cekmeceSekmesi("yokboyle", "kurumsal", true), { sekme: "bilgiler", yetkisiz: false });
    assert.deepEqual(cekmeceSekmesi(undefined, "kurumsal", true), { sekme: "bilgiler", yetkisiz: false });
  });

  test("yetkisi olmayan doğrudan adres SESSİZCE düşmüyor", () => {
    /* Finans kapalı kurucu ?pencere=odemeler ile gelirse ekran neden
       başka bir şey gösterdiğini söylemeli. */
    assert.deepEqual(cekmeceSekmesi("odemeler", "kurumsal", false), { sekme: "bilgiler", yetkisiz: true });
    assert.deepEqual(cekmeceSekmesi("odemeler", "kurumsal", true), { sekme: "odemeler", yetkisiz: false });
  });

  test("kaynağı olmayan sekme yetki sorunu değil", () => {
    /* Bireyselde "hareketler" yetkiyle ilgili değil; uyarı çizilmiyor. */
    assert.deepEqual(cekmeceSekmesi("hareketler", "bireysel", true), { sekme: "bilgiler", yetkisiz: false });
  });
});

describe("kalan AI kredisinin dört hâli", () => {
  test("köprü kapalı ile okunamadı AYRI", () => {
    /* İkisi de ekranda "—" ama sebebi farklı ve kullanıcıya farklı
       yazılıyor: biri kurulum eksiği, öteki arıza. */
    assert.deepEqual(krediDurumu(false, null), { hal: "kapali" });
    assert.deepEqual(krediDurumu(false, { aylikLimit: 500, aylikKalan: 100 }), { hal: "kapali" });
    assert.deepEqual(krediDurumu(true, null), { hal: "okunamadi" });
  });

  test("GERÇEK SIFIR bir cevaptır, okunamadı değil", () => {
    assert.deepEqual(krediDurumu(true, { aylikLimit: 500, aylikKalan: 0 }), { hal: "sayi", kalan: 0, limit: 500 });
  });

  test("Sınırsız yalnızca kaynak öyle söylerse", () => {
    assert.deepEqual(krediDurumu(true, { aylikLimit: null, aylikKalan: null }), { hal: "sinirsiz" });
    /* Limit var ama kalan yoksa rakam UYDURULMUYOR: kalanı limit kadar
       saymak, hakkını bitirmiş kurumu dolu gösterirdi. */
    assert.deepEqual(krediDurumu(true, { aylikLimit: 500, aylikKalan: null }), { hal: "okunamadi" });
  });

  test("normal değer rakamla", () => {
    assert.deepEqual(krediDurumu(true, { aylikLimit: 2500, aylikKalan: 1200 }), { hal: "sayi", kalan: 1200, limit: 2500 });
  });
});
