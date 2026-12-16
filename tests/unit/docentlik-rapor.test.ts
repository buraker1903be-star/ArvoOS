import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { AdayBeyani, AdayYayini } from "../../lib/docentlik/beyan.ts";
import { onPuanHesapla, type KriterSeti } from "../../lib/docentlik/puan.ts";
import { ekSoruGirdisi, raporOlustur } from "../../lib/docentlik/rapor.ts";

/* ÜAK Tablo 10'dan kaynaklı kurallar (ArvoAI kaydı) ve örnek beyan (Dr. Elif Kaya). */
const KAYIT = JSON.parse(readFileSync(new URL("../fixtures/docentlik-arvoai-kaydi.json", import.meta.url), "utf8"));
const BEYAN: AdayBeyani = JSON.parse(readFileSync(new URL("../fixtures/docentlik-ornek-beyan.json", import.meta.url), "utf8"));
const SET: KriterSeti = { id: "s1", ad: "Sağlık Bilimleri · ÜAK", surum: 1, temel_alan: "Sağlık Bilimleri", donem: "2026-10", kurallar: KAYIT.kurallar };
const yayin = (ek: Partial<AdayYayini>): AdayYayini => ({ baslik: "Makale", tur: "mak", indeks: "scie", q: "1", durum: "yay", yazar_sayisi: 1, sira: 1, sorumlu: false, tezden: false, tarih: "2022-05-01", ...ek });

function rapor(b: AdayBeyani, durum: "dogrulandi" | "bekleniyor" = "dogrulandi") {
  const onPuan = durum === "dogrulandi" ? onPuanHesapla(b, SET) : null;
  return { onPuan, r: raporOlustur({ beyan: b, onPuan, kurallar: durum === "dogrulandi" ? SET.kurallar : null, kriterDurumu: durum }) };
}

describe("doçentlik ÜAK raporu", () => {
  test("toplam kayıttaki hesaptır; her yayın satırı ÜAK bendi, hesaplama ve kaynak sayfasıyla", () => {
    const { onPuan, r } = rapor(BEYAN);
    assert.equal(r.toplam, onPuan!.toplam);
    assert.equal(r.doktoraSonrasi, onPuan!.doktoraSonrasi);
    const yayinlar = r.satirlar.filter((s) => s.bolum === "Yayın");
    assert.equal(yayinlar.length, BEYAN.yayinlar.length);
    for (const s of yayinlar.filter((x) => x.durum === "sayildi")) {
      assert.ok(s.bent, `bent yok: ${s.beyan}`);
      assert.ok(s.kaynak && s.kaynak.sayfa >= 1 && s.kaynak.url.startsWith("https://"), `kaynak yok: ${s.beyan}`);
      assert.match(s.hesaplama, /×/);
      assert.equal(typeof s.puan, "number");
    }
    // Madde satırları kayıttaki madde puanlarıyla birebir.
    assert.deepEqual(r.maddeler.map((m) => [m.kod, m.sayilan]), onPuan!.maddeler.map((m) => [m.kod, m.sayilan]));
    assert.equal(r.kosullar.length, onPuan!.kosullar.length);
  });

  test("Q dilimi bilinmeyen SCIE makale 0 DEĞİL: 'Bilgi bekleniyor', puan boş, toplam 'hariç' diye uyarılı ve hazır ek soru", () => {
    const b: AdayBeyani = { ...BEYAN, yayinlar: [yayin({ baslik: "Dilimi bilinmeyen makale", q: "" })] };
    const { r } = rapor(b);
    const s = r.satirlar.find((x) => x.bolum === "Yayın")!;
    assert.equal(s.durum, "bilgi_bekleniyor");
    assert.equal(s.puan, null);
    assert.equal(r.bilgiBekleyen, 1);
    assert.match(r.uyarilar[0], /HARİÇ hesaplandı, sıfır sayılmadı/);
    const soru = r.ekSorular.find((x) => x.anahtar === "q:0")!;
    assert.match(soru.soru, /JCR çeyrek dilimi/);
    assert.match(soru.madde, /^m1 · /);
    assert.ok(soru.neden.length > 20);
  });

  test("yayın tarihi eksikse örnekteki soru hazırlanır; doktora tarihi ve dil koşulu da sorulur", () => {
    const b: AdayBeyani = {
      ...BEYAN,
      kisisel: { ...BEYAN.kisisel, doktora_tarihi: "2018-06-01" },
      yayinlar: [yayin({ baslik: "Tarihsiz makale", tarih: "" })],
      dil: { tur: "", puan: 0, tarih: "" },
    };
    const { r } = rapor(b);
    const tarih = r.ekSorular.find((x) => x.anahtar === "tarih:0")!;
    assert.equal(tarih.soru, "“Tarihsiz makale” başlıklı yayınınızın ilk yayımlanma tarihi nedir? Tarihi gösteren yayın sayfasını paylaşabilir misiniz?");
    assert.match(tarih.neden, /doktora\/uzmanlık bitiş tarihinden sonra/);
    assert.ok(r.ekSorular.some((x) => x.anahtar === "dil"));
    const b2: AdayBeyani = { ...b, kisisel: { ...b.kisisel, doktora_tarihi: "" } };
    assert.ok(rapor(b2).r.ekSorular.some((x) => x.anahtar === "doktora_tarihi"));
  });

  test("kriter doğrulanmamışsa hiçbir satıra puan yazılmaz (0 değil) ve toplam yok", () => {
    const { r } = rapor(BEYAN, "bekleniyor");
    assert.equal(r.toplam, null);
    assert.ok(r.satirlar.length > 0);
    assert.ok(r.satirlar.every((s) => s.durum === "kriter_bekleniyor" && s.puan === null));
    assert.equal(r.maddeler.length, 0);
  });

  test("kriter beklenirken de yayın tarihi ve JCR dilimi sorulur (set onayını beklemeden)", () => {
    const b: AdayBeyani = { ...BEYAN, kisisel: { ...BEYAN.kisisel, doktora_tarihi: "2018-06-01" }, yayinlar: [yayin({ baslik: "Tarihsiz dilimsiz", q: "", tarih: "" })] };
    const { r } = rapor(b, "bekleniyor");
    const anahtarlar = r.ekSorular.map((x) => x.anahtar);
    assert.ok(anahtarlar.includes("q:0") && anahtarlar.includes("tarih:0"), anahtarlar.join(","));
    assert.match(r.ekSorular.find((x) => x.anahtar === "tarih:0")!.madde, /kriter doğrulaması bekleniyor/);
    assert.equal(r.satirlar[0].puan, null);
  });

  test("ArvoAI ek soru girdisi yalnızca madde + eksik; sorular adayın iletişim bilgisini taşımaz ve 300 karakteri aşmaz", () => {
    const b: AdayBeyani = {
      ...BEYAN,
      kisisel: { ...BEYAN.kisisel, telefon: "0532 111 22 33", eposta: "elif.kaya@ornek.test", doktora_tarihi: "" },
      yayinlar: [yayin({ baslik: "A".repeat(200), q: "", tarih: "" }), yayin({ baslik: "Kabul edilen", durum: "baski" })],
      dil: { tur: "toefl", puan: 90, tarih: "2023-01-01" },
    };
    const { r } = rapor(b);
    assert.ok(r.ekSorular.length >= 4);
    for (const g of ekSoruGirdisi(r.ekSorular)) assert.deepEqual(Object.keys(g).sort(), ["eksik", "madde"]);
    const tum = JSON.stringify(ekSoruGirdisi(r.ekSorular)) + JSON.stringify(r.ekSorular.map((x) => x.soru));
    for (const gizli of ["0532", "ornek.test", "Elif", "Kaya"]) assert.ok(!tum.includes(gizli), `${gizli} sızdı`);
    for (const s of r.ekSorular) assert.ok(s.soru.length <= 300, s.soru);
  });
});

describe("doçentlik raporu · ekran ve PDF aynı metin", async () => {
  const { raporAlanlari, raporAkisi, onPuanYazisi } = await import("../../lib/docentlik/rapor-belgesi.ts");
  const girdi = (r: ReturnType<typeof rapor>["r"], ek: Record<string, unknown> = {}) => ({
    aday: "Dr. Elif Kaya", temelAlan: "Sağlık Bilimleri", donem: "2026-10", deneme: false,
    setSurumu: r.toplam === null ? null : { ad: SET.ad, surum: SET.surum }, rapor: r, karsilastirma: null,
    uzmanPuan: null, uzmanAd: null, kabulAd: null, ...ek,
  });

  test("ayrı alanlar: temel alan/dönem, set sürümü, ön puan, doktora sonrası, uzman puanı, zorunlu koşullar", () => {
    const { r } = rapor(BEYAN);
    const alanlar = raporAlanlari(girdi(r));
    assert.deepEqual(alanlar.map((a) => a.etiket), ["Temel alan / dönem", "Kriter seti sürümü", "Beyana dayalı ön puan", "Doktora sonrası puan", "Uzman onaylı puan", "Zorunlu koşullar"]);
    assert.equal(alanlar[0].deger, "Sağlık Bilimleri · Ekim 2026");
    assert.equal(alanlar[1].deger, "Sağlık Bilimleri · Ekim 2026 · sürüm 1");
    assert.equal(alanlar[2].deger, onPuanYazisi(r));
    assert.equal(alanlar[4].deger, "Uzman değerlendirmesi bekleniyor");
  });

  test("kriter beklenirken hiçbir yerde sayı yok: 'Kriter doğrulaması bekleniyor'", () => {
    const { r } = rapor(BEYAN, "bekleniyor");
    const alanlar = raporAlanlari(girdi(r));
    assert.equal(alanlar[1].deger, "Kriter doğrulaması bekleniyor");
    assert.equal(alanlar[2].deger, "Kriter doğrulaması bekleniyor");
  });

  test("PDF akışı ekrandaki satırların hepsini ve toplamı taşır", () => {
    const { r } = rapor(BEYAN);
    const akis = raporAkisi(girdi(r), { raporNo: "DR-2026-0001", tarih: "14 Aralık 2026", teslimTarihi: "12 Aralık 2026 10:00" });
    const metin = JSON.stringify(akis);
    for (const s of r.satirlar) assert.ok(metin.includes(JSON.stringify(s.hesaplama).slice(1, -1)), s.hesaplama);
    assert.ok(metin.includes(onPuanYazisi(r)));
    const dokum = akis.find((o) => o.tur === "tablo" && JSON.stringify(o).includes("PDF kaynak sayfası"));
    assert.ok(dokum && dokum.tur === "tablo" && dokum.satirlar.length === r.satirlar.length + 1);
  });

  test("bilgi bekleyen satır PDF'te de 'Bilgi bekleniyor' (0 yazılmaz)", () => {
    const b: AdayBeyani = { ...BEYAN, yayinlar: [yayin({ baslik: "Dilimsiz", q: "" })] };
    const { r } = rapor(b);
    const akis = raporAkisi(girdi(r), { raporNo: "DR", tarih: "t", teslimTarihi: "t" });
    const dokum = akis.find((o) => o.tur === "tablo" && JSON.stringify(o).includes("Sayılan puan"));
    assert.ok(dokum && dokum.tur === "tablo");
    const satir = dokum.satirlar.find((s) => JSON.stringify(s).includes("Dilimsiz"))!;
    assert.match(JSON.stringify(satir.hucreler[3]), /Bilgi bekleniyor/);
  });
});
