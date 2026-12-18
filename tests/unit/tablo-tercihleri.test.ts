import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOS_TERCIH, EN_DAR, EN_GENIS, TABLO_SUTUNLARI, gorunurSutunlar, kullaniciKatalogu, siralamaCoz, sonrakiSiralama, sutunuTasi, sutunuYerlestir, tabloMu, tercihTemizle, type Sutun,
} from "../../lib/tablo-tercihleri";

/* Tablo sütun tercihi ve sıralama (lib/tablo-tercihleri.ts). */
const anahtarlar = (l: Sutun[]) => l.map((s) => s.anahtar);

test("varsayılan düzen değişmedi: eklenebilir sütunlar gizli gelir", () => {
  const k = kullaniciKatalogu("crm_teklifler", null, () => true);
  assert.deepEqual(anahtarlar(gorunurSutunlar(k, BOS_TERCIH)), ["no", "musteri", "hizmet", "temsilci", "tutar", "durum", "gecerlilik", "takip"]);
  const s = kullaniciKatalogu("crm_sozlesmeler", null, () => true);
  assert.deepEqual(anahtarlar(gorunurSutunlar(s, BOS_TERCIH)), ["no", "musteri", "hizmet", "temsilci", "tutar", "durum", "teslim", "takip"]);
});

test("katalog: çizilen sütunlar ∩ yetki; müşteri panelinde talepte ayrı hizmet sütunu yok", () => {
  const cizilen = TABLO_SUTUNLARI.crm_talepler.map((s) => s.anahtar).filter((a) => a !== "hizmet");
  const k = kullaniciKatalogu("crm_talepler", cizilen, () => true);
  assert.ok(!anahtarlar(k).includes("hizmet"));
  assert.deepEqual(anahtarlar(gorunurSutunlar(k, BOS_TERCIH)), ["no", "konu", "musteri", "temsilci", "durum", "teslim", "takip"]);
});

test("yetki isteyen sütun yetkisizde katalogda yok, kayıtlı tercih onu açamaz", () => {
  const katalog: Sutun[] = [{ anahtar: "no", ad: "No", sabit: true }, { anahtar: "tutar", ad: "Tutar", yetki: "x.tutar" }, { anahtar: "durum", ad: "Durum" }, { anahtar: "ek", ad: "Ek", varsayilanGizli: true, yetki: "x.ek" }];
  const yetkisiz = katalog.filter((s) => !s.yetki);
  const t = tercihTemizle({ gizli: ["tutar", "durum"], acik: ["ek"], sira: ["tutar", "durum"], genislik: { tutar: 200 } }, yetkisiz);
  assert.deepEqual(t, { gizli: ["durum"], acik: [], sira: ["durum"], genislik: {} });
});

test("sabit sütun gizlenemez; yalnızca eklenebilir sütun açılır; bozuk değerler düşer; genişlik sınırda", () => {
  const katalog = TABLO_SUTUNLARI.crm_teklifler;
  const t = tercihTemizle({ gizli: ["no", "musteri", "tutar", "tutar", "yorum", 5], acik: ["yorum", "tutar", "gonderim"], genislik: { tutar: 10, musteri: 9999, durum: "abc", yok: 200 } }, katalog);
  assert.deepEqual(t.gizli, ["tutar"]);
  assert.deepEqual(t.acik, ["yorum", "gonderim"]);
  assert.deepEqual(t.genislik, { tutar: EN_DAR, musteri: EN_GENIS });
  assert.deepEqual(anahtarlar(gorunurSutunlar(katalog, t)), ["no", "musteri", "hizmet", "temsilci", "durum", "gecerlilik", "takip", "yorum", "gonderim"]);
});

test("sıra: kullanıcının sırası, sola/sağa taşıma görünenler arasında", () => {
  const katalog = TABLO_SUTUNLARI.crm_sozlesmeler;
  const t = { ...BOS_TERCIH, acik: ["imzaDurumu"] };
  const yeni = sutunuTasi(katalog, t, "imzaDurumu", -1);
  assert.deepEqual(anahtarlar(gorunurSutunlar(katalog, { ...t, sira: yeni })).slice(-3), ["teslim", "imzaDurumu", "takip"]);
  assert.deepEqual(sutunuTasi(katalog, t, "no", -1).slice(0, 2), ["no", "musteri"], "en baştaki sola gitmez");
});

test("sürükle-bırak yerleştirme; gizlenip yeniden açılan sütun kayıtlı konumuna döner", () => {
  const katalog = TABLO_SUTUNLARI.crm_teklifler;
  const t = { ...BOS_TERCIH };
  const sira = sutunuYerlestir(katalog, t, "durum", "musteri", "once");
  assert.deepEqual(anahtarlar(gorunurSutunlar(katalog, { ...t, sira })).slice(0, 4), ["no", "durum", "musteri", "hizmet"]);
  assert.deepEqual(sutunuYerlestir(katalog, t, "durum", "durum", "sonra"), anahtarlar(katalog), "kendi üstüne bırakmak sırayı değiştirmez");
  // "durum" ikinci sırada; gizlenince araya giren taşımalar onun tam sıradaki yerini bozmaz.
  const gizli = { ...t, sira, gizli: ["durum"] };
  const sira2 = sutunuTasi(katalog, gizli, "tutar", -1);
  assert.equal(sira2.indexOf("durum"), 1);
  const acildi = { ...gizli, sira: sira2, gizli: [] };
  assert.deepEqual(anahtarlar(gorunurSutunlar(katalog, acildi)).slice(0, 3), ["no", "durum", "musteri"]);
  assert.equal(anahtarlar(gorunurSutunlar(katalog, acildi)).length, anahtarlar(gorunurSutunlar(katalog, t)).length);
});

test("sıralama: kolon adresten değil katalogdan; sayfa başı hesaplanan sütun sıralanmaz", () => {
  const k = TABLO_SUTUNLARI.crm_talepler;
  assert.deepEqual(siralamaCoz(k, "teslim", "azalan"), { anahtar: "teslim", kolon: "expected_close_date", tur: "tarih", artan: false });
  assert.equal(siralamaCoz(k, "yorum", "artan"), null);
  assert.equal(siralamaCoz(k, "title; drop table", "artan"), null);
  assert.equal(siralamaCoz(k, undefined, undefined), null);
  assert.deepEqual(sonrakiSiralama(null, "musteri"), { sirala: "musteri", yon: "artan" });
  assert.deepEqual(sonrakiSiralama(siralamaCoz(k, "musteri", "artan"), "musteri"), { sirala: "musteri", yon: "azalan" });
  assert.deepEqual(sonrakiSiralama(siralamaCoz(k, "musteri", "azalan"), "musteri"), { sirala: "musteri", yon: "artan" });
});

test("boş/bozuk girdi boş tercih; tablo anahtarı sabit listeden", () => {
  assert.deepEqual(tercihTemizle(null, TABLO_SUTUNLARI.crm_talepler), BOS_TERCIH);
  assert.deepEqual(tercihTemizle({ gizli: "durum", genislik: [] }, TABLO_SUTUNLARI.crm_talepler), BOS_TERCIH);
  assert.ok(tabloMu("crm_talepler") && !tabloMu("users") && !tabloMu(undefined));
});

/* İşler (03.12.2026): varsayılan sütunlar mockup'taki sırada; tablo adı tercih tablosunun kısıtına uyuyor. */
test("operasyon_isler: varsayılan İş, Müşteri, Aşama, Sorumlu, Teslim, Durum; eklenebilirler gizli", () => {
  const k = kullaniciKatalogu("operasyon_isler", null, () => true);
  assert.deepEqual(anahtarlar(gorunurSutunlar(k, BOS_TERCIH)), ["is", "musteri", "asama", "sorumlu", "teslim", "durum"]);
  assert.ok(tabloMu("operasyon_isler"));
  assert.match("operasyon_isler", /^[a-z_]{2,40}$/);
  const s = siralamaCoz(k, "teslim", "artan");
  assert.equal(s?.kolon, "due_date");
  assert.equal(s?.artan, true);
  /* 08.12.2026: Aşama, Sorumlu, Öncelik, İlerleme de sıralanıyor — görünümdeki anahtarlarla (eskiden null). */
  assert.deepEqual(
    ["asama", "sorumlu", "oncelik", "ilerleme"].map((a) => [siralamaCoz(k, a, "azalan")?.kolon, siralamaCoz(k, a, "azalan")?.artan]),
    [["asama_sirasi", false], ["sorumlu_adlari", false], ["oncelik_sirasi", false], ["ilerleme_yuzdesi", false]],
  );
  /* Yalnızca görünümde karşılığı olmayan sütun sıralanmıyor. */
  assert.equal(siralamaCoz(k, "sonTemas", "artan"), null);
});

test("İK Personel Listesi: oturum sütunları varsayılan kapalı, yalnız hr.oturum.gor ile seçilebilir", () => {
  const OTURUM = ["oturumDurumu", "sonGiris", "sonGorulme", "sonCikis", "bugunSure"];
  const yetkili = kullaniciKatalogu("ik_personel", null, () => true);
  // Varsayılan düzen eskisiyle aynı: oturum sütunları menüde var, tabloda yok.
  assert.deepEqual(anahtarlar(gorunurSutunlar(yetkili, BOS_TERCIH)), ["personel", "departman", "gorev", "erisim", "durum"]);
  assert.ok(OTURUM.every((a) => yetkili.some((s) => s.anahtar === a)));
  // Oturum durumu ile Çalışma durumu ayrı sütun.
  assert.notEqual(yetkili.find((s) => s.anahtar === "oturumDurumu")?.ad, yetkili.find((s) => s.anahtar === "durum")?.ad);
  const acik = tercihTemizle({ acik: OTURUM }, yetkili);
  assert.deepEqual(anahtarlar(gorunurSutunlar(yetkili, acik)).slice(-5), OTURUM);
  // Yetkisiz: katalogda yok; daha önce kaydedilmiş (ya da elle yazılmış) tercih de açamaz.
  const yetkisiz = kullaniciKatalogu("ik_personel", null, (y) => y !== "hr.oturum.gor");
  assert.ok(OTURUM.every((a) => !yetkisiz.some((s) => s.anahtar === a)));
  assert.deepEqual(anahtarlar(gorunurSutunlar(yetkisiz, tercihTemizle({ acik: OTURUM }, yetkisiz))), ["personel", "departman", "gorev", "erisim", "durum"]);
  assert.ok(tabloMu("ik_personel"));
});
