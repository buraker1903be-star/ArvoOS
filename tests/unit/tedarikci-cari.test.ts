/*
  Tedarikçi carisi (18.12.2026, lib/finans/tedarikci-cari.ts): borç
  maliyetten ve tek başına alış faturasından (19.12.2026), ödeme
  tedarikçi ödemesinden; maliyete bağlı alış faturası aynı borcun belgesi
  (ikinci kez sayılmaz); kısmi ödeme yalnızca ödenen
  kadar düşer; para birimleri ayrı ekstrede; eski metin adlar yalnızca
  birebir ve tekil eşleşmede "güvenilir".
*/
import { test } from "node:test";
import assert from "node:assert/strict";
import { metinEslesmeleri, tedarikciEkstreleri, tedarikciHareketleri, tedarikciOzeti, type AlisFaturasi, type TedarikciMaliyeti } from "../../lib/finans/tedarikci-cari";

const maliyet = (ek: Partial<TedarikciMaliyeti> & { kaynak: string; toplam: number }): TedarikciMaliyeti => ({
  aciklama: "Baskı", tarih: "2026-12-01", odenen: 0, kalan: ek.toplam - (ek.odenen ?? 0), durum: "planlanan", paraBirimi: "TRY", odemeler: [], ...ek,
});
const fatura = (ek: Partial<AlisFaturasi> & { id: string }): AlisFaturasi => ({
  fatura_no: "AF-1", maliyet_kalemi_id: null, gider_id: null, belge_tarihi: "2026-12-01", vade_tarihi: null, toplam: 120000, para_birimi: "TRY", ...ek,
});

test("bağlı maliyet ve alış faturası aynı borç: tek hareket, fatura belge olarak", () => {
  const m = maliyet({ kaynak: "kalem:k1", toplam: 100000 });
  const h = tedarikciHareketleri([m], [fatura({ id: "f1", maliyet_kalemi_id: "k1" })]).get("TRY")!;
  assert.equal(h.length, 1);
  assert.equal(h[0].borc, 100000, "tutar maliyetten (ödemeler maliyete yazılıyor)");
  assert.deepEqual(h[0].faturalar.map((f) => f.no), ["AF-1"]);
  const [e] = tedarikciEkstreleri(new Map([["TRY", h]]), "2026-01-01", "2026-12-31");
  assert.equal(e.kapanis, 100000, "fatura bakiyeyi ikinci kez artırmaz");
});

test("maliyete bağlı olmayan alış faturası tek başına borçtur (eskiden bakiyeye girmiyordu)", () => {
  const h = tedarikciHareketleri([], [fatura({ id: "f2", belge_tarihi: "2026-12-03" })]).get("TRY")!;
  assert.deepEqual(h.map((x) => [x.tur, x.borc, x.tarih]), [["fatura", 120000, "2026-12-03"]]);
  assert.deepEqual(h[0].faturalar.map((f) => f.id), ["f2"], "satır faturanın kendisini açar");
  const [e] = tedarikciEkstreleri(new Map([["TRY", h]]), "2026-01-01", "2026-12-31");
  assert.equal(e.kapanis, 120000);
});

test("bağlı + tek başına fatura + kısmi ödeme birlikte: her borç bir kez", () => {
  const m = maliyet({
    kaynak: "kalem:k9", toplam: 600000, odenen: 250000, kalan: 350000, durum: "kismi",
    odemeler: [{ id: "o9", tutar: 250000, odeme_tarihi: "2026-12-10", odeme_yontemi: "havale_eft" }],
  });
  const faturalar = [fatura({ id: "fb", maliyet_kalemi_id: "k9", toplam: 600000 }), fatura({ id: "ft", fatura_no: "AF-2", toplam: 180000, belge_tarihi: "2026-12-05", vade_tarihi: "2026-12-08" })];
  const [e] = tedarikciEkstreleri(tedarikciHareketleri([m], faturalar), "2026-01-01", "2026-12-31");
  assert.deepEqual(e.satirlar.map((s) => [s.tur, s.borc, s.alacak, s.bakiye]), [
    ["borc", 600000, 0, 600000], ["fatura", 180000, 0, 780000], ["odeme", 0, 250000, 530000],
  ]);
  assert.equal(e.kapanis, 350000 + 180000, "kapanış = maliyetin kalanı + tek başına fatura");
  const oz = tedarikciOzeti([m], faturalar, "2026-12-18");
  assert.deepEqual(oz.acik, [{ birim: "TRY", tutar: 530000 }]);
  assert.deepEqual(oz.gecikmis, [{ birim: "TRY", tutar: 180000 }], "vadesi geçmiş tek başına fatura gecikmişte; kısmi maliyetin vadesi gelmedi");
  assert.equal(oz.sonOdeme, "2026-12-10", "son ödeme = gerçekleşen son ödeme");
  assert.equal(oz.maliyetSayisi, 2);
});

test("tek başına faturanın vadesi gelmediyse ya da vadesi yoksa gecikmiş sayılmaz; birimi ayrı", () => {
  const faturalar = [
    fatura({ id: "a", toplam: 10000, vade_tarihi: "2026-12-18" }),
    fatura({ id: "b", toplam: 20000 }),
    fatura({ id: "c", toplam: 5000, para_birimi: "USD", vade_tarihi: "2026-11-01" }),
  ];
  const oz = tedarikciOzeti([], faturalar, "2026-12-18");
  assert.deepEqual(oz.acik, [{ birim: "TRY", tutar: 30000 }, { birim: "USD", tutar: 5000 }]);
  assert.deepEqual(oz.gecikmis, [{ birim: "USD", tutar: 5000 }], "vade bugünse henüz gecikmemiş");
  const e = tedarikciEkstreleri(tedarikciHareketleri([], faturalar), "2026-01-01", "2026-12-31");
  assert.deepEqual(e.map((x) => [x.birim, x.kapanis]), [["TRY", 30000], ["USD", 5000]]);
});

test("başka bir maliyete bağlı fatura bu tedarikçide borç yazmaz", () => {
  const h = tedarikciHareketleri([maliyet({ kaynak: "gider:g7", toplam: 1000 })], [fatura({ id: "x", maliyet_kalemi_id: "yabanci" })]).get("TRY")!;
  assert.deepEqual(h.map((x) => [x.tur, x.borc]), [["borc", 1000]]);
  assert.equal(h[0].faturalar.length, 0);
  assert.deepEqual(tedarikciOzeti([], [fatura({ id: "x", gider_id: "yabanci" })], "2026-12-18").acik, []);
});

test("kısmi ödeme yalnızca ödenen kadar düşer; açılış/kapanış dönem sınırına göre", () => {
  const m = maliyet({
    kaynak: "gider:g1", toplam: 100000, odenen: 30000, kalan: 70000, durum: "kismi", tarih: "2026-11-10",
    odemeler: [{ id: "o1", tutar: 30000, odeme_tarihi: "2026-12-05", odeme_yontemi: "havale_eft" }],
  });
  const h = tedarikciHareketleri([m], []);
  const [aralik] = tedarikciEkstreleri(h, "2026-12-01", "2026-12-31");
  assert.equal(aralik.acilis, 100000, "borç dönemden önce");
  assert.equal(aralik.donemAlacak, 30000);
  assert.equal(aralik.kapanis, 70000, "kalan = Giderler'deki Kalan");
  assert.deepEqual(aralik.satirlar.map((s) => [s.tur, s.bakiye]), [["odeme", 70000]]);
  const oz = tedarikciOzeti([m]);
  assert.deepEqual(oz.acik, [{ birim: "TRY", tutar: 70000 }]);
  assert.equal(oz.sonOdeme, "2026-12-05");
});

test("aynı gün borç ödemeden önce sıralanır, işlem sonrası bakiye doğru akar", () => {
  const m = maliyet({ kaynak: "kalem:k2", toplam: 50000, odenen: 50000, kalan: 0, durum: "odendi", odemeler: [{ id: "o2", tutar: 50000, odeme_tarihi: "2026-12-01", odeme_yontemi: "nakit" }] });
  const [e] = tedarikciEkstreleri(tedarikciHareketleri([m], []), "2026-12-01", "2026-12-01");
  assert.deepEqual(e.satirlar.map((s) => [s.tur, s.bakiye]), [["borc", 50000], ["odeme", 0]]);
  assert.equal(e.kapanis, 0);
});

test("eski 'ödendi' işareti (ödeme satırı yok): fark ödeme sayılır, Giderler ile aynı", () => {
  const m = maliyet({ kaynak: "gider:g2", toplam: 20000, odenen: 20000, kalan: 0, durum: "odendi" });
  const [e] = tedarikciEkstreleri(tedarikciHareketleri([m], []), "2026-01-01", "2026-12-31");
  assert.equal(e.kapanis, 0);
  assert.equal(e.satirlar.at(-1)!.tur, "isaret");
});

test("para birimleri ayrı ekstre ve ayrı toplam; TRY önce", () => {
  const l = [
    maliyet({ kaynak: "gider:u1", toplam: 10000, paraBirimi: "USD", durum: "vadesi_gecen" }),
    maliyet({ kaynak: "kalem:t1", toplam: 40000 }),
  ];
  const e = tedarikciEkstreleri(tedarikciHareketleri(l, []), "2026-01-01", "2026-12-31");
  assert.deepEqual(e.map((x) => [x.birim, x.kapanis]), [["TRY", 40000], ["USD", 10000]]);
  const oz = tedarikciOzeti(l);
  assert.deepEqual(oz.acik, [{ birim: "TRY", tutar: 40000 }, { birim: "USD", tutar: 10000 }]);
  assert.deepEqual(oz.gecikmis, [{ birim: "USD", tutar: 10000 }], "gecikmiş = vadesi geçen satırların kalanı");
  assert.equal(oz.sonOdeme, null);
});

test("metin adlar: birebir ve tekil eşleşme güvenilir, gerisi belirsiz ya da eşleşmiyor", () => {
  const tedarikciler = [
    { id: "a", name: "Paraşüt Yazılım Teknolojileri A.Ş." },
    { id: "b", name: "Turkcell" },
    { id: "c", name: "Kırtasiye Dünyası" },
    { id: "d", name: "KIRTASİYE DÜNYASI" },
  ];
  const r = metinEslesmeleri([
    { kaynak: "gider:1", ad: "PARAŞÜT YAZILIM TEKNOLOJİLERİ A.Ş." },
    { kaynak: "gider:2", ad: "Parasut  Yazilim Teknolojileri A.S." },
    { kaynak: "gider:3", ad: "Turkcell İletişim Hizmetleri A.Ş." },
    { kaynak: "gider:4", ad: "Kırtasiye Dünyası" },
    { kaynak: "gider:5", ad: "Gizem Atar" },
  ], tedarikciler);
  const bul = (ad: string) => r.find((x) => x.ad.startsWith(ad))!;
  assert.equal(bul("PARAŞÜT").sonuc, "guvenilir");
  assert.deepEqual(bul("PARAŞÜT").kayitlar, ["gider:1", "gider:2"], "büyük/küçük harf, aksan ve noktalama aynı ad");
  assert.equal(bul("Turkcell").sonuc, "belirsiz", "biri ötekini içeriyor: elle karar");
  assert.equal(bul("Kırtasiye").sonuc, "belirsiz", "iki tedarikçi aynı adda");
  assert.equal(bul("Gizem").sonuc, "eslesmiyor");
});

test("borç fatura tarihinde: ileri vadeli ₺1.200 faturaya bugün ₺500 → bugüne kadar ekstre ₺700, gecikmiş yok (19.12.2026)", () => {
  // Eskiden genel giderin borcu vadesine (2027-01-18) tarihleniyordu: dönem bugünde bitince ödeme görünüyor,
  // borç görünmüyor ve ekstre "Fazla ödeme ₺500" diyordu.
  const m = maliyet({
    kaynak: "gider:g1", tarih: "2026-12-19", toplam: 120000, odenen: 50000, kalan: 70000, durum: "kismi",
    odemeler: [{ id: "o1", tutar: 50000, odeme_tarihi: "2026-12-19", odeme_yontemi: "havale_eft" }],
  });
  const f = fatura({ id: "f1", gider_id: "g1", belge_tarihi: "2026-12-18", vade_tarihi: "2027-01-18" });
  const h = tedarikciHareketleri([m], [f]);
  const borc = h.get("TRY")!.filter((x) => x.tur === "borc");
  assert.deepEqual(borc.map((x) => [x.tarih, x.borc]), [["2026-12-18", 120000]], "tek borç, fatura tarihinde");
  const [e] = tedarikciEkstreleri(h, "2026-01-01", "2026-12-19");
  assert.equal(e.kapanis, 70000);
  const o = tedarikciOzeti([m], [], "2026-12-19");
  assert.deepEqual(o.acik, [{ birim: "TRY", tutar: 70000 }]);
  assert.deepEqual(o.gecikmis, [], "vade gelmedi → gecikmiş yok");
});

test("faturasız gider kayıt tarihinde; birden çok bağlı faturada en eskisi; gecikme vadeden", () => {
  const faturasiz = maliyet({ kaynak: "gider:g2", tarih: "2026-11-05", toplam: 30000, durum: "vadesi_gecen" });
  const h = tedarikciHareketleri([faturasiz], []).get("TRY")!;
  assert.equal(h[0].tarih, "2026-11-05");
  const iki = maliyet({ kaynak: "kalem:k2", tarih: "2026-12-10", toplam: 50000 });
  const h2 = tedarikciHareketleri([iki], [fatura({ id: "a", maliyet_kalemi_id: "k2", belge_tarihi: "2026-12-07" }), fatura({ id: "b", maliyet_kalemi_id: "k2", belge_tarihi: "2026-12-03" })]).get("TRY")!;
  assert.deepEqual(h2.map((x) => [x.tur, x.tarih]), [["borc", "2026-12-03"]], "iki fatura yine tek borç, en eski fatura tarihi");
  assert.deepEqual(tedarikciOzeti([faturasiz], [], "2026-12-19").gecikmis, [{ birim: "TRY", tutar: 30000 }], "vadesi geçmiş (durum) → gecikmiş");
});
