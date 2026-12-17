import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  donemAraligi, donemYazisi, donemdeMi, durumGrubu, isleriSirala, mesajHtml, olcutGunu, ozetHesapla, raporAkisi, raporDosyaAdi,
  toplamTutarlar, varsayilanMesaj, type HamIs, type RaporIsi, type RaporModeli,
} from "../../lib/is-raporu.ts";
import { pdfUret } from "../../lib/teslim-paketi/pdf.ts";
import { yaziTipiOku } from "../../lib/teslim-paketi/ttf.ts";
import { pdfSayfaMetinleri } from "../../lib/pdf/sayfa-metni.ts";

/* İŞ RAPORU (17.12.2026): dönem, kapsam kuralı, durum grupları, tutar gizliliği ve çok sayfalı PDF. */

const YT = {
  duz: yaziTipiOku(readFileSync("lib/teslim-paketi/yazi-tipi/DejaVuSerif.ttf"), "DejaVuSerif"),
  kalin: yaziTipiOku(readFileSync("lib/teslim-paketi/yazi-tipi/DejaVuSerif-Bold.ttf"), "DejaVuSerif-Bold"),
};

const is = (o: Partial<HamIs>): HamIs => ({ id: "x", title: "İş", customer_name: "Müşteri", status: "in_progress", due_date: null, created_at: "2026-11-20T09:00:00Z", delivered_at: null, updated_at: null, ...o });

describe("iş raporu: dönem", () => {
  test("hazır dönemler pazartesiden ve ay sınırından", () => {
    // 17.12.2026 perşembe
    assert.deepEqual(donemAraligi("bu-hafta", "2026-12-17"), { bas: "2026-12-14", son: "2026-12-20" });
    assert.deepEqual(donemAraligi("gecen-hafta", "2026-12-17"), { bas: "2026-12-07", son: "2026-12-13" });
    assert.deepEqual(donemAraligi("bu-ay", "2026-12-17"), { bas: "2026-12-01", son: "2026-12-31" });
    assert.deepEqual(donemAraligi("gecen-ay", "2026-01-05"), { bas: "2025-12-01", son: "2025-12-31" });
    assert.deepEqual(donemAraligi("bu-ay", "2028-02-10"), { bas: "2028-02-01", son: "2028-02-29" });
  });
  test("özel dönem doğrulanır", () => {
    assert.ok("hata" in donemAraligi("ozel", "2026-12-17", { bas: "2026-12-10" }));
    assert.ok("hata" in donemAraligi("ozel", "2026-12-17", { bas: "2026-12-10", son: "2026-12-01" }));
    assert.ok("hata" in donemAraligi("ozel", "2026-12-17", { bas: "2026-02-30", son: "2026-03-01" }));
    assert.ok("hata" in donemAraligi("ozel", "2026-12-17", { bas: "2025-01-01", son: "2026-12-01" }));
    assert.deepEqual(donemAraligi("ozel", "2026-12-17", { bas: "2026-11-28", son: "2026-12-04" }), { bas: "2026-11-28", son: "2026-12-04" });
  });
  test("dönem yazısı", () => {
    assert.equal(donemYazisi("2026-12-01", "2026-12-31"), "1–31 Aralık 2026");
    assert.equal(donemYazisi("2026-11-28", "2026-12-04"), "28 Kasım – 4 Aralık 2026");
    assert.equal(donemYazisi("2026-12-30", "2027-01-05"), "30 Aralık 2026 – 5 Ocak 2027");
  });
});

describe("iş raporu: kapsam ve durum", () => {
  test("dönemde açık olan iş girer; dönemden önce biten ya da sonra açılan girmez", () => {
    assert.equal(donemdeMi(is({}), "2026-12-01", "2026-12-31"), true);
    assert.equal(donemdeMi(is({ created_at: "2027-01-02T09:00:00Z" }), "2026-12-01", "2026-12-31"), false);
    assert.equal(donemdeMi(is({ status: "completed", delivered_at: "2026-11-30T10:00:00Z" }), "2026-12-01", "2026-12-31"), false);
    assert.equal(donemdeMi(is({ status: "completed", delivered_at: "2026-12-05T10:00:00Z" }), "2026-12-01", "2026-12-31"), true);
    assert.equal(donemdeMi(is({ status: "cancelled" }), "2026-12-01", "2026-12-31"), false);
  });
  test("teslim günü Türkiye saatiyle: 30.11 22:30 UTC = 1 Aralık", () => {
    assert.equal(donemdeMi(is({ status: "completed", delivered_at: "2026-11-30T22:30:00Z" }), "2026-12-01", "2026-12-31"), true);
  });
  test("grup önceliği: tamamlandı > gecikti > onay > devam; ölçüt dönem sonu ya da bugün", () => {
    assert.equal(durumGrubu({ status: "completed", due_date: "2026-01-01" }, true, "2026-12-17"), "tamamlandi");
    assert.equal(durumGrubu({ status: "in_progress", due_date: "2026-12-10" }, true, "2026-12-17"), "gecikti");
    assert.equal(durumGrubu({ status: "in_progress", due_date: "2026-12-20" }, true, "2026-12-17"), "onay");
    assert.equal(durumGrubu({ status: "planned", due_date: null }, false, "2026-12-17"), "devam");
    assert.equal(olcutGunu("2026-12-31", "2026-12-17"), "2026-12-17");
    assert.equal(olcutGunu("2026-11-30", "2026-12-17"), "2026-11-30");
  });
});

const satir = (n: number, grup: RaporIsi["grup"], ek: Partial<RaporIsi> = {}): RaporIsi => ({
  id: `i${n}`, musteri: `Çağlar Öztürk Şirketi ${n}`, is: `İş ${n}: ğüşıöç ĞÜŞİÖÇ uzun açıklama metni satır sığmasın diye uzatılmış bir başlık`,
  sorumlu: "Merve Arslan", asama: "Saha çalışması", grup, durum: grup, teslim: "2026-12-20", ...ek,
});

function model(isler: RaporIsi[], tutarGoster: boolean): RaporModeli {
  return {
    kurum: { ad: "Deneme Kurumu", unvan: "Deneme Kurumu A.Ş." }, donem: { bas: "2026-12-01", son: "2026-12-31", yazi: "1–31 Aralık 2026" },
    hazirlayan: "Merve Arslan", olusturma: "2026-12-17T08:00:00.000Z", olusturmaYazisi: "17 Aralık 2026 11:00", kapsam: ["Aktif işler"],
    ozet: ozetHesapla(isler), isler: isleriSirala(isler), not: "Değerlendirme: işler yolunda.\nSonraki adım: teslim.", tutarGoster,
    toplamTutar: tutarGoster ? toplamTutarlar(isler) : [],
  };
}

describe("iş raporu: özet, sıra, tutar", () => {
  test("özet sayıları ve sıra (geciken üstte)", () => {
    const l = [satir(1, "tamamlandi"), satir(2, "gecikti"), satir(3, "devam"), satir(4, "onay")];
    assert.deepEqual(ozetHesapla(l), { tamamlandi: 1, gecikti: 1, onay: 1, devam: 1, toplam: 4 });
    assert.deepEqual(isleriSirala(l).map((x) => x.grup), ["gecikti", "onay", "devam", "tamamlandi"]);
  });
  test("finans yetkisi yoksa akışta Tutar sütunu ve para yazısı YOK", () => {
    const l = [satir(1, "devam", { tutar: 1234500, paraBirimi: "TRY" })];
    const gizli = JSON.stringify(raporAkisi(model(l, false)));
    assert.doesNotMatch(gizli, /Tutar|12\.345|₺/);
    const acik = JSON.stringify(raporAkisi(model(l, true)));
    assert.match(acik, /Tutar/);
    assert.match(acik, /12\.345,00/);
  });
  test("dosya adı ve e-posta metni; HTML kaçırılır", () => {
    assert.equal(raporDosyaAdi(model([], false)), "İş raporu 2026-12-01 2026-12-31 - Merve Arslan.pdf");
    assert.match(varsayilanMesaj(model([satir(1, "devam")], false), "Selin Aydın"), /Merhaba Selin Aydın,/);
    assert.equal(mesajHtml("a <b> & c").includes("&lt;b&gt; &amp; c"), true);
  });
});

describe("iş raporu: PDF", () => {
  test("çok sayfalı tablo: her sayfada sütun başlıkları, Türkçe harfler, Sayfa X / Y", () => {
    const l = Array.from({ length: 70 }, (_, i) => satir(i + 1, (["tamamlandi", "gecikti", "devam", "onay"] as const)[i % 4]));
    const m = model(l, false);
    const pdf = pdfUret(raporAkisi(m), { sayfa: "A4", ust: 3.2, alt: 2.2, sol: 1.8, sag: 1.8, sayfaNumarasi: false, baslikNumarasi: false }, YT,
      { baslik: "İş Raporu" }, { logo: null, harf: "D", unvan: "Deneme Kurumu A.Ş.", altSol: "İş raporu · 1–31 Aralık 2026 · Merve Arslan" });
    /* Metin çıkarıcı kelime arasına çift boşluk koyabiliyor; karşılaştırma tek boşlukla. */
    const sayfalar = pdfSayfaMetinleri(pdf).sayfalar.map((s) => s.replace(/[ \t]+/g, " "));
    assert.ok(sayfalar.length >= 3, `sayfa: ${sayfalar.length}`);
    const tablolu = sayfalar.filter((s) => /İş \d+:/.test(s));
    assert.ok(tablolu.length >= 3, `tablolu sayfa: ${tablolu.length}`);
    for (const s of tablolu) {
      for (const b of ["Müşteri", "Sorumlu", "Aşama", "Durum", "Teslim"]) assert.ok(s.includes(b), `başlık ${b} yok: ${s.slice(0, 200)}`);
    }
    sayfalar.forEach((s, i) => {
      assert.ok(s.includes(`Sayfa ${i + 1} / ${sayfalar.length}`));
      assert.match(s, /Deneme Kurumu A\.Ş\./);
    });
    const hepsi = sayfalar.join("\n");
    assert.match(hepsi, /ğüşıöç ĞÜŞİÖÇ/);
    assert.match(hepsi, /İş 70:/);
    // Doğal sıra: aynı grupta "İş 2" "İş 10"dan önce.
    const sira = isleriSirala(l.filter((x) => x.grup === "tamamlandi")).map((x) => x.id);
    assert.deepEqual(sira.slice(0, 3), ["i1", "i5", "i9"]);
    assert.doesNotMatch(hepsi, /Tutar/);
  });
  test("aynı model aynı baytları üretir (e-posta eki = indirilen PDF)", () => {
    const m = model([satir(1, "devam")], false);
    const uret = () => pdfUret(raporAkisi(m), { sayfa: "A4", ust: 3.2, alt: 2.2, sol: 1.8, sag: 1.8, sayfaNumarasi: false, baslikNumarasi: false }, YT, { baslik: "İş Raporu" },
      { logo: null, harf: "D", unvan: "Deneme", altSol: "x" });
    assert.ok(uret().equals(uret()));
  });
});
