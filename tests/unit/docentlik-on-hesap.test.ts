import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pdfSayfaMetinleri } from "../../lib/pdf/sayfa-metni.ts";
import { destekMaddesi, onayliHesapla, onHesapla, onHesapOzeti, sonucDurumu, type OnHesapSeti } from "../../lib/docentlik/on-hesap.ts";
import { onPuanHesapla, type KriterKurallari } from "../../lib/docentlik/puan.ts";
import type { BelgeMetni } from "../../lib/docentlik/kaynak-denetimi.ts";
import type { AdayBeyani } from "../../lib/docentlik/beyan.ts";

/*
  OTOMATİK ÖN HESAPLAMA (15.12.2026). Gerçek Eğitim Bilimleri Tablo 1
  PDF'i ve ondan ELLE hazırlanmış kurallar (gerçek ArvoAI çıktısı değil):
  kaynak denetimini geçen kural kullanılır, geçmeyen puan kuralı
  sayılmaz, etkilediği madde/koşul "İnceleme gerekli" olur; dönem/alan
  eşleşmezse sonucun tamamı incelemeye düşer; onaylı setle yeniden
  hesaplanınca "Doğrulandı".
*/
const oku = (ad: string) => readFileSync(new URL(`../fixtures/${ad}`, import.meta.url));
const kayit = JSON.parse(oku("docentlik-arvoai-egitim.json").toString("utf8"));
const sayfalar = pdfSayfaMetinleri(new Uint8Array(oku("uak/tablo1-egitim-bilimleri.pdf"))).sayfalar;
const belge: BelgeMetni[] = [{ url: kayit.belgeler[0].url, sayfalar }];
/* Fikstür 15.12.2026'dan ÖNCE teslim edilmiş bir beyan (yeni alanlar yok): önizlemedeki D6 formu da bu. */
const eskiAday = (): AdayBeyani => JSON.parse(oku("docentlik-ornek-beyan-egitim.json").toString("utf8"));
/* Aynı aday bugünkü formla: atıf teyidi, danışmanlık rolü, kitap/toplantı adı, komite temsilcisi, patent satırları. */
function aday(): AdayBeyani {
  const b = eskiAday();
  b.atif.teyit = true;
  b.faaliyet.doktora_tez_es = 0; b.faaliyet.yl_tez_es = 0;
  b.ders.yillik_yil = 0; b.ders.kadro_yil = 0;
  b.patentler = [];
  b.basvuru.aday_turu = "";
  b.yayinlar.forEach((y, i) => {
    y.kitap = y.tur === "bol" ? "Eğitim Politikaları El Kitabı" : "";
    y.toplanti = y.tur === "bil" || y.tur === "bilo" ? `Toplantı ${i + 1}` : "";
    y.ders_kitabi = false; y.editor_yoksis = false; y.komite_temsilci = true;
  });
  return b;
}
const HEDEF = { temel_alan: "Eğitim Bilimleri", donem: "2026-10" };

/* Desteklenmeyen kurallar uzmanca çözülmüş taslak: yalnızca denetlenen etki görünsün. */
function kurallar(cozulmus = true): KriterKurallari {
  const k: KriterKurallari = structuredClone(kayit.kurallar);
  /* 15.12.2026'dan beri örnek setin desteklenmeyen kuralı yok (ansiklopedi maddeleri motor kuralı oldu);
     desteklenmeyen kural davranışı bu örnek kuralla sınanıyor. */
  (k.desteklenmeyen ??= []).push({
    kod: "m4_ornek", ad: "Madde 4 · örnek kural", aciklama: "Puan motorunun tanımadığı bir Madde 4 hükmü.",
    kaynak: { url: "https://www.uak.gov.tr/documents/documents/6acce3cd9d98b.pdf", sayfa: 2, bent: "Madde 4", alinti: "örnek" },
  });
  if (cozulmus) for (const d of k.desteklenmeyen ?? []) d.cozum = { karar: "elle", notu: "Uzman elle değerlendirir." };
  return k;
}
const set = (k = kurallar(), ek: Partial<OnHesapSeti> = {}): OnHesapSeti =>
  ({ id: "set-1", ad: "Eğitim Bilimleri Tablo 1", surum: 2, temel_alan: "Eğitim Bilimleri", donem: "2026-10", kurallar: k, durum: "taslak", donem_durumu: "dogrulandi", ...ek });

describe("ön hesaplama: denetimi geçen kurallar", () => {
  test("bütün kurallar PDF'le doğrulanıyorsa puan tam hesapla aynı, sonuç 'Ön hesaplama' (inceleme yok)", () => {
    const p = onHesapla(aday(), set(), belge, HEDEF);
    assert.equal(p.toplam, onPuanHesapla(aday(), set()).toplam);
    assert.equal(p.hesap?.durum, "on_hesap");
    assert.equal(p.hesap?.mod, "on_hesap");
    assert.equal(p.hesap?.setDurumu, "taslak");
    assert.deepEqual(p.hesap?.nedenler, []);
    assert.ok(p.maddeler.every((m) => !m.inceleme) && p.kosullar.every((c) => !c.inceleme));
    assert.equal(p.kriter.surum, 2);
  });

  test("her puanın dayanağı: yayının satırı bent, PDF sayfası, alıntı ve ÜAK adresiyle", () => {
    const p = onHesapla(aday(), set(), belge, HEDEF);
    const y = p.yayinlar.find((r) => r.sayildi && r.yer)!;
    const d = p.hesap!.dayanaklar[y.yer!];
    assert.ok(d.bent && d.sayfa! >= 1 && d.alinti!.length >= 8 && d.url!.startsWith("https://") && d.gecti, JSON.stringify(d));
    assert.ok(sayfalar[d.sayfa! - 1].replace(/\s+/g, "").includes(d.alinti!.replace(/\s+/g, "")), "alıntı gösterilen sayfada");
    const m1 = p.maddeler.find((m) => m.kod === "m1")!;
    assert.ok(m1.yerler?.includes("madde:m1") && m1.yerler.includes(y.yer!));
    assert.deepEqual(p.hesap!.pdfler.map((x) => x.url), [kayit.belgeler[0].url]);
  });

  test("adayın KULLANDIĞI yayın kuralı PDF'te doğrulanmıyorsa: puanı sayılmaz, madde ve ona dayanan koşul 'İnceleme gerekli'", () => {
    const tam = onHesapla(aday(), set(), belge, HEDEF);
    const y = tam.yayinlar.find((r) => r.sayildi && r.madde === "m1" && r.puan > 0)!;
    const k = kurallar();
    const i = Number(y.yer!.slice(6)) - 1;
    k.yayin_puanlari[i].kaynak!.alinti = "Bu cümle belgede hiç geçmiyor ve uydurulmuş bir eşiktir.";
    const p = onHesapla(aday(), set(k), belge, HEDEF);
    const yp = p.yayinlar.find((r) => r.sira === y.sira)!;
    assert.equal(yp.puan, 0);
    assert.equal(yp.birim, k.yayin_puanlari[i].puan, "birim puan belgedeki değer olarak görünür");
    assert.match(yp.inceleme ?? "", /hiçbir sayfasında geçmiyor/);
    assert.match(yp.not ?? "", /Kural doğrulanmadı; puan sayılmadı/);
    assert.ok(p.toplam < tam.toplam);
    assert.match(p.maddeler.find((m) => m.kod === "m1")!.inceleme ?? "", /geçmiyor/);
    assert.match(p.kosullar.find((c) => c.kod === "toplam")!.inceleme ?? "", /Dayandığı madde incelemede/);
    // 15.12.2026: maddeyle sınırlı sorun sonucun tamamını değil, kısmını etkiler.
    assert.equal(p.hesap?.durum, "kismi");
    assert.equal(p.hesap!.dayanaklar[y.yer!].gecti, false);
  });

  test("adayın KULLANMADIĞI kural bozuksa sonucu etkilemez", () => {
    const k = kurallar();
    const kullanilan = new Set(onHesapla(aday(), set(), belge, HEDEF).yayinlar.map((r) => r.yer));
    const i = k.yayin_puanlari.findIndex((_, j) => !kullanilan.has(`yayin:${j + 1}`));
    k.yayin_puanlari[i].kaynak!.sayfa = 99;
    const p = onHesapla(aday(), set(k), belge, HEDEF);
    assert.equal(p.hesap?.durum, "on_hesap");
    assert.equal(p.hesap!.dayanaklar[`yayin:${i + 1}`].gecti, false, "dayanak listesinde yine işaretli");
  });

  test("okunamayan (belirsiz) ve çelişkili işaretli kural kullanılmaz, nedeni yazılır", () => {
    const k = kurallar();
    k.atif.kaynak!.belirsiz = "WoS ve Scopus sütunları kaymış";
    const p = onHesapla(aday(), set(k), belge, HEDEF);
    assert.match(p.maddeler.find((m) => m.kod === k.atif.madde)!.inceleme ?? "", /Okunamadı: WoS ve Scopus/);
    // 15.12.2026'dan beri madde dışarıda ve olası puanı yazılı; eskiden puanlar sıfırlanıyor, madde "0" görünüyordu.
    const m5 = p.maddeler.find((m) => m.kod === k.atif.madde)!;
    assert.equal(m5.sayilan, 0, "atıf puanı sayılmadı");
    assert.match(m5.disarida ?? "", /doğrulanmadı · Atıf puanları: Okunamadı/);
    assert.ok((m5.olasi ?? 0) > 0, "olası puan yazılı");
    const k2 = kurallar();
    k2.kosullar.find((c) => c.kod === "m1_q")!.kaynak!.celiski = "İki PDF'te farklı eşik";
    const p2 = onHesapla(aday(), set(k2), belge, HEDEF);
    assert.match(p2.kosullar.find((c) => c.kod === "m1_q")!.inceleme ?? "", /Çelişkili: İki PDF/);
  });

  test("PDF yüklenmemişse hiçbir kural doğrulanamaz: sonuç İnceleme gerekli, puan hesabı yine görünür (yapı kuralları uygulanır)", () => {
    const p = onHesapla(aday(), set(), [], HEDEF);
    assert.equal(p.hesap?.durum, "inceleme_gerekli");
    assert.match(p.hesap!.nedenler.join(" "), /PDF'i yüklenmedi/);
    assert.equal(p.toplam, 0, "doğrulanmayan puan kuralı sayılmaz");
    const d = Object.values(p.hesap!.dayanaklar);
    assert.ok(d.every((x) => !x.gecti && x.neden), "hiçbiri geçmez, her birinin nedeni yazılı");
    assert.ok(d.filter((x) => /PDF'i yüklenmedi/.test(x.neden ?? "")).length >= d.length - 2, "neden çoğunlukla 'PDF yüklenmedi'");
  });
});

describe("ön hesaplama: dönem, alan ve desteklenmeyen kurallar", () => {
  test("dönem eşleşmiyor → sonucun tamamı İnceleme gerekli, iki dönem yazılı", () => {
    const p = onHesapla(aday(), set(kurallar(), { donem: "2026-03" }), belge, HEDEF);
    assert.equal(p.hesap?.durum, "inceleme_gerekli");
    assert.match(p.hesap!.nedenler.join(" "), /Mart 2026 dönemi için; başvuru Ekim 2026 döneminde/);
  });
  test("alan eşleşmiyor ve dönem PDF'te yazmıyor (doğrulanmadı) → ikisi de neden", () => {
    const p = onHesapla(aday(), set(kurallar(), { temel_alan: "Sosyal Bilimler", donem_durumu: "dogrulanacak" }), belge, HEDEF);
    const n = p.hesap!.nedenler.join(" ");
    assert.match(n, /Sosyal Bilimler alanı için; başvuru Eğitim Bilimleri/);
    assert.match(n, /dönemi PDF'te yazmıyor/);
  });
  test("çözülmemiş desteklenmeyen kural yalnızca kendi maddesini (aday o maddeyi kullanıyorsa) dışarıda bırakır: Kısmi ön hesaplama", () => {
    const k = kurallar(false);
    const tam = onHesapla(aday(), set(), belge, HEDEF);
    const p = onHesapla(aday(), set(k), belge, HEDEF);
    const m4 = p.maddeler.find((m) => m.kod === "m4")!;
    assert.match(m4.disarida ?? "", /Puan motoru hesaplamıyor: Madde 4 · örnek kural/);
    assert.ok(m4.yerler?.includes("destek:m4_ornek"));
    assert.equal(m4.sayilan, 0, "madde toplama girmedi");
    assert.equal(m4.olasi, tam.maddeler.find((m) => m.kod === "m4")!.sayilan, "olası puan bilgi olarak");
    assert.equal(p.toplam, tam.toplam - m4.olasi!);
    assert.deepEqual(p.disarida?.map((d) => d.madde), ["m4"]);
    assert.equal(p.hesap?.durum, "kismi");
    assert.equal(p.maddeler.find((m) => m.kod === "m1")!.inceleme ?? null, null, "m1'e bağlı desteklenmeyen kural yok");
    assert.deepEqual(p.hesap!.nedenler, [], "maddesine bağlanan kural genel neden değil");
    // Maddesi bulunamayan kural bütün sonucu etkiler.
    k.desteklenmeyen!.push({ kod: "genel_x", ad: "Genel istisna", aciklama: "Belgenin genel notu" });
    assert.match(onHesapla(aday(), set(k), belge, HEDEF).hesap!.nedenler.join(" "), /1 kural sonuca girmedi \(Genel istisna\)/);
  });
  test("desteklenmeyen kuralın maddesi: koddan ya da bentten", () => {
    const k = kurallar();
    assert.equal(destekMaddesi({ kod: "m10_bolum" }, k), "m10");
    assert.equal(destekMaddesi({ kod: "x", kaynak: { bent: "Madde 9 b) ve kadro" } }, k), "m9");
    assert.equal(destekMaddesi({ kod: "m99_yok" }, k), null);
  });
});

describe("uzman onayı → Doğrulandı", () => {
  test("onaylı setle yeniden hesap: Doğrulandı, kullanılan sürüm ve ön hesaplamanın özeti kayıtta", () => {
    const on = onHesapla(aday(), set(kurallar(false)), belge, HEDEF);
    const p = onayliHesapla(aday(), { ...set(), surum: 3 }, belge, on);
    assert.equal(p.hesap?.durum, "dogrulandi");
    assert.equal(p.hesap?.mod, "onayli");
    assert.equal(p.kriter.surum, 3);
    assert.deepEqual(p.hesap?.onceki, { toplam: on.toplam, doktoraSonrasi: on.doktoraSonrasi, kriter: { ad: on.kriter.ad, surum: 2 }, durum: "kismi" });
    assert.ok(p.yayinlar.some((y) => y.yer) && p.maddeler.some((m) => m.yerler?.length));
    assert.ok(Object.values(p.hesap!.dayanaklar).every((d) => d.gecti));
  });
  test("ekrandaki durum: kayıt 'dogrulandi' → Doğrulandı; 'on_hesap' → hesabın kararı; bekleniyor → yok", () => {
    const on = onHesapla(aday(), set(), belge, HEDEF);
    assert.equal(sonucDurumu("on_hesap", on), "on_hesap");
    assert.equal(sonucDurumu("on_hesap", { ...on, hesap: undefined }), "inceleme_gerekli", "hesap bilgisi yoksa temkinli");
    assert.equal(sonucDurumu("dogrulandi", on), "dogrulandi");
    assert.equal(sonucDurumu("bekleniyor", null), null);
  });
  test("CRM yorumu: 'Ön hesaplama · PDF ile kontrol edin', set sürümü ve taslak olduğu, inceleme nedenleri", () => {
    const p = onHesapla(aday(), set(kurallar(false), { donem: "2026-03" }), belge, HEDEF);
    const o = onHesapOzeti("Dr. Can Öztürk", "2026-10", "Eğitim Bilimleri", p);
    assert.match(o, /Ön hesaplama · PDF ile kontrol edin: [\d,]+ /);
    assert.match(o, /Eğitim Bilimleri Tablo 1 s2 \(uzman onayı bekleyen taslak\) · İnceleme gerekli/);
    assert.match(o, /İnceleme gerekli: Kriter seti Mart 2026/);
    assert.match(o, /İncelemede: /);
  });
});
