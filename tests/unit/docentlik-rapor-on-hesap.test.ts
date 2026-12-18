import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pdfSayfaMetinleri } from "../../lib/pdf/sayfa-metni.ts";
import type { AdayBeyani } from "../../lib/docentlik/beyan.ts";
import type { KriterKurallari } from "../../lib/docentlik/puan.ts";
import { onHesapla, type OnHesapSeti } from "../../lib/docentlik/on-hesap.ts";
import { raporOlustur } from "../../lib/docentlik/rapor.ts";
import { raporAkisi, raporAlanlari } from "../../lib/docentlik/rapor-belgesi.ts";
import { pdfUret, sutunEnleri } from "../../lib/teslim-paketi/pdf.ts";
import { yaziTipiOku } from "../../lib/teslim-paketi/ttf.ts";
import type { BelgeMetni } from "../../lib/docentlik/kaynak-denetimi.ts";

/*
  ÖN HESAPLAMA RAPORA AYNI KAYITTAN GİRER (17.12.2026, DR-2026-0002).
  Dr. Can Öztürk'ün eski teslimi (Eğitim Bilimleri · Ekim 2026, PDF'ten
  çıkarılmış taslak set): aday detayı 88 · Kısmi gösterirken Raporu aç ve
  PDF indir "Kriter doğrulaması bekleniyor" diyordu ve PDF'te bu metin
  dar sütunda "doğrulama / sı" diye bölünüyordu.
*/
const oku = (ad: string) => readFileSync(new URL(`../fixtures/${ad}`, import.meta.url));
const kayit = JSON.parse(oku("docentlik-arvoai-egitim.json").toString("utf8"));
const belge: BelgeMetni[] = [{ url: kayit.belgeler[0].url, sayfalar: pdfSayfaMetinleri(new Uint8Array(oku("uak/tablo1-egitim-bilimleri.pdf"))).sayfalar }];
const kurallar = (): KriterKurallari => {
  const k: KriterKurallari = structuredClone(kayit.kurallar);
  for (const d of k.desteklenmeyen ?? []) d.cozum = { karar: "elle", notu: "Uzman elle değerlendirir." };
  return k;
};
const SET: OnHesapSeti = { id: "e1", ad: "Eğitim Bilimleri · ÜAK Tablo 1 (Ekim 2026 PDF test seti)", surum: 1, temel_alan: "Eğitim Bilimleri", donem: "2026-10", kurallar: kurallar(), durum: "taslak", donem_durumu: "dogrulandi" };
const beyan = (): AdayBeyani => JSON.parse(oku("docentlik-ornek-beyan-egitim.json").toString("utf8"));
const onPuan = onHesapla(beyan(), SET, belge, { temel_alan: "Eğitim Bilimleri", donem: "2026-10" });
const r = raporOlustur({ beyan: beyan(), onPuan, kurallar: SET.kurallar, kriterDurumu: "on_hesap" });
const girdi = { aday: "Dr. Can Öztürk", temelAlan: "Eğitim Bilimleri", donem: "2026-10", deneme: false, setSurumu: { ad: SET.ad, surum: 1 }, rapor: r, karsilastirma: null, uzmanPuan: null, uzmanAd: null, kabulAd: null };

describe("doçentlik raporu · ön hesaplama (Kısmi)", () => {
  test("puan, doktora sonrası ve durum kayıttaki hesaptan: 88 · Kısmi, sürüm 1", () => {
    assert.equal(r.kriterDurumu, "on_hesap");
    assert.equal(r.toplam, 88);
    assert.equal(r.toplam, onPuan.toplam);
    assert.equal(r.doktoraSonrasi, onPuan.doktoraSonrasi);
    assert.equal(r.hesapDurumu, "kismi");
    assert.equal(r.kriter?.surum, 1);
    assert.ok(!r.satirlar.some((s) => s.durum === "kriter_bekleniyor"), "ön hesaplamada hiçbir satır 'Kriter doğrulaması bekleniyor' değil");
  });

  test("toplama girmeyen üç madde gerekçe ve olası puanla; satırları puan değil 'Toplama girmedi'", () => {
    assert.deepEqual(r.disarida.map((d) => [d.kod, d.olasi]), [["m5", 8], ["m6", 5], ["m8", 6.5]].filter(([k]) => r.disarida.some((d) => d.kod === k)));
    assert.deepEqual(r.disarida.map((d) => d.kod).sort(), ["m5", "m6", "m8"]);
    for (const d of r.disarida) {
      assert.ok(d.neden.length > 10, `${d.kod} gerekçesiz`);
      assert.equal(d.neden, onPuan.disarida!.find((x) => x.madde === d.kod)!.neden);
      assert.ok(d.kaynak && d.kaynak.sayfa >= 1, `${d.kod} kaynak sayfası yok`);
    }
    for (const m of r.maddeler) {
      const kayitta = onPuan.maddeler.find((x) => x.kod === m.kod)!;
      assert.equal(m.sayilan, kayitta.sayilan);
      assert.equal(Boolean(m.disarida), ["m5", "m6", "m8"].includes(m.kod));
      assert.ok(m.kaynak && m.kaynak.sayfa >= 1, `${m.kod} kaynak sayfası yok`);
    }
    const atif = r.satirlar.find((s) => s.bolum === "Atıf")!;
    assert.equal(atif.durum, "disarida");
    assert.equal(atif.puan, null, "toplama girmeyen satıra puan yazılmaz");
    assert.match(atif.not ?? "", /Toplama girmedi \(madde olası 8 puan\)/);
    // Sayılan satırların puanı, dışarıdakiler hariç, madde hamlarıyla tutarlı: yayın satırları kayıttaki yayın puanı.
    r.satirlar.filter((s) => s.bolum === "Yayın" && s.durum === "sayildi").forEach((s) => assert.equal(typeof s.puan, "number"));
  });

  test("alanlar: alan · dönem · sürüm, 88 puan · Kısmi + uyarı, doktora sonrası 78, uzman puanı ayrı", () => {
    const a = Object.fromEntries(raporAlanlari(girdi).map((x) => [x.etiket, x]));
    assert.equal(a["Kriter seti sürümü"].deger, "Eğitim Bilimleri · Ekim 2026 · sürüm 1");
    assert.match(a["Kriter seti sürümü"].not ?? "", /uzman onayı bekliyor/);
    assert.equal(a["Beyana dayalı ön puan (ön hesaplama)"].deger, "88 puan · Kısmi ön hesaplama");
    assert.match(a["Beyana dayalı ön puan (ön hesaplama)"].not ?? "", /Ön hesaplama · PDF ile kontrol edin/);
    assert.equal(a["Doktora sonrası puan"].deger, `${onPuan.doktoraSonrasi.toLocaleString("tr-TR")} puan`);
    assert.equal(a["Uzman onaylı puan"].deger, "Uzman değerlendirmesi bekleniyor");
    assert.match(a["Uzman onaylı puan"].not ?? "", /uzman puanı değildir/);
    assert.match(r.uyarilar[0], /^Ön hesaplama · PDF ile kontrol edin/);
  });

  test("PDF: değerler, üç gerekçe ve uzun durum metni kelime ortasında bölünmeden", () => {
    const yt = {
      duz: yaziTipiOku(readFileSync("lib/teslim-paketi/yazi-tipi/DejaVuSerif.ttf"), "DejaVuSerif"),
      kalin: yaziTipiOku(readFileSync("lib/teslim-paketi/yazi-tipi/DejaVuSerif-Bold.ttf"), "DejaVuSerif-Bold"),
    };
    const akis = raporAkisi(girdi, { raporNo: "DR-2026-0002", tarih: "17 Aralık 2026", teslimTarihi: "15 Aralık 2026 16:51" });
    // Bekleyen (set yok) rapor da: "Kriter doğrulaması bekleniyor" en dar sütunda.
    const bekleyen = raporOlustur({ beyan: beyan(), onPuan: null, kurallar: null, kriterDurumu: "bekleniyor" });
    const akis2 = raporAkisi({ ...girdi, setSurumu: null, rapor: bekleyen }, { raporNo: "DR-2026-0002", tarih: "17 Aralık 2026", teslimTarihi: "15 Aralık 2026 16:51" });
    for (const [ad, a] of [["ön hesaplama", akis], ["kriter bekleniyor", akis2]] as const) {
      const pdf = pdfUret(a, { sayfa: "A4", ust: 3.2, alt: 2.2, sol: 2, sag: 2, sayfaNumarasi: false, baslikNumarasi: false }, yt, { baslik: "Rapor" });
      const metin = pdfSayfaMetinleri(new Uint8Array(pdf)).sayfalar.join("\n");
      assert.doesNotMatch(metin, /doğrulama\s*\n\s*sı/, `${ad}: "doğrulaması" kelime ortasında bölündü`);
      if (ad === "ön hesaplama") {
        for (const beklenen of ["88 puan · Kısmi ön hesaplama", "Eğitim Bilimleri · Ekim 2026 · sürüm 1", "Toplama girmeyen maddeler", "Ön hesaplama · PDF ile kontrol edin", "Uzman değerlendirmesi bekleniyor"]) {
          assert.ok(metin.replace(/\s+/g, " ").includes(beklenen), `PDF'te yok: ${beklenen}`);
        }
        for (const d of r.disarida) assert.ok(metin.replace(/\s+/g, " ").includes(d.neden.slice(0, 40)), `PDF'te gerekçe yok: ${d.kod}`);
      } else assert.match(metin.replace(/\s+/g, " "), /Kriter doğrulaması bekleniyor/);
    }
  });
});

describe("PDF tablo sütun genişliği", () => {
  test("en uzun kelimesi sığmayan sütun büyür, fark geniş sütunlardan oranla alınır; toplam korunur", () => {
    const e = sutunEnleri([200, 100, 50], [20, 20, 80], 350);
    assert.equal(e[2], 80);
    assert.ok(Math.abs(e.reduce((a, b) => a + b, 0) - 350) < 1e-6);
    assert.ok(Math.abs(e[0] / e[1] - 2) < 1e-6, "kalan sütunlar oranını korur");
  });
  test("en azlar sayfaya sığmıyorsa istenen genişlik aynen kalır (harf harf kırma son çare)", () => {
    assert.deepEqual(sutunEnleri([100, 100], [150, 150], 200), [100, 100]);
  });
  test("zaten sığan tablo değişmez", () => {
    assert.deepEqual(sutunEnleri([120, 80], [30, 30], 200), [120, 80]);
  });
});
