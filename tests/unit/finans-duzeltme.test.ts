import { test } from "node:test";
import assert from "node:assert/strict";
import { baglantiAdresi, baslangicDegeri, DUZELTME_ALANLARI, duzeltmeCoz, duzeltmeEylemleri, duzeltmeIstegi, faturaGiderFarki, faturadanDuzenlenebilir, faturadanKilitliMi, formDegerleri, gerekceDenetle } from "../../lib/finans/duzeltme";

/*
  Finans kaydı düzeltme/silme (18.12.2026): menü yalnızca
  finance.kayit.duzelt ile görünür, adres değişkeni bozuksa çekmece
  açılmaz, formdan gelen para kuruş tamsayıdır ("1.500" bin ayırıcılı).
*/
const ID = "11111111-2222-4333-8444-555555555555";
const form = (o: Record<string, string>) => (ad: string) => (ad in o ? o[ad] : null);

test("menü: yetki yoksa ya da kayıt kilitliyse Düzenle/Sil yok", () => {
  const adres = (i: string) => `/x?${i}=tahsilat:${ID}`;
  assert.deepEqual(duzeltmeEylemleri({ duzeltir: false, adres }), []);
  assert.deepEqual(duzeltmeEylemleri({ duzeltir: true, kilitli: true, adres }), []);
  const l = duzeltmeEylemleri({ duzeltir: true, adres });
  assert.deepEqual(l.map((e) => [e.anahtar, e.ton, e.href]), [["duzelt", "normal", `/x?duzelt=tahsilat:${ID}`], ["sil", "tehlike", `/x?sil=tahsilat:${ID}`]]);
  assert.equal(duzeltmeEylemleri({ duzeltir: true, adres, silEtiketi: "İptal et" })[1].etiket, "İptal et");
});

test("adres: yalnızca bilinen tür ve geçerli kimlik", () => {
  assert.deepEqual(duzeltmeCoz(`odeme:${ID}`), { tur: "odeme", id: ID });
  assert.equal(duzeltmeCoz(`taksit:${ID}`), null, "taksit sözleşmeden düzeltilir");
  assert.equal(duzeltmeCoz("odeme:abc"), null);
  assert.equal(duzeltmeCoz(undefined), null);
  assert.deepEqual(duzeltmeIstegi({ sil: `gider:${ID}` }), { islem: "sil", tur: "gider", id: ID });
});

test("form: para kuruş, Türkçe yazım; zorunlu boş alan hata", () => {
  assert.deepEqual(formDegerleri("tahsilat", form({ tutar: "1.500,25", tarih: "2026-12-01", odeme_yontemi: "nakit", aciklama: "" })),
    { degerler: { tutar: 150025, tarih: "2026-12-01", odeme_yontemi: "nakit", aciklama: "" }, hata: null });
  assert.match(formDegerleri("tahsilat", form({ tutar: "", tarih: "2026-12-01" })).hata ?? "", /Tutar/);
  assert.match(formDegerleri("tahsilat", form({ tutar: "0", tarih: "2026-12-01" })).hata ?? "", /geçersiz/);
  assert.match(formDegerleri("odeme", form({ tutar: "10", tarih: "2026-12-01", odeme_yontemi: "bitcoin" })).hata ?? "", /Ödeme yöntemi/);
  assert.deepEqual(formDegerleri("fatura", form({ ara_toplam: "0", kdv_orani: "20", fatura_no: "A", belge_tarihi: "2026-12-01" })).degerler.ara_toplam, 0);
});

test("form: PDF'li faturada belge bilgileri gönderilmez", () => {
  const r = formDegerleri("fatura", form({ fatura_no: "X", belge_tarihi: "2026-01-01", ara_toplam: "5", kdv_orani: "1", vade: "2026-02-01", aciklama: "a" }), true);
  assert.deepEqual(Object.keys(r.degerler).sort(), ["aciklama", "vade"]);
});

test("başlangıç değeri ve gerekçe", () => {
  const tutar = DUZELTME_ALANLARI.tahsilat[0];
  assert.equal(baslangicDegeri(tutar, 123456789), "1.234.567,89");
  assert.equal(baslangicDegeri(DUZELTME_ALANLARI.fatura[4], 20.5), "20,5");
  assert.ok(gerekceDenetle("kısa").hata);
  assert.equal(gerekceDenetle("  Dekonta göre düzeltildi ").gerekce, "Dekonta göre düzeltildi");
});

test("bağlantı adresleri kaynağa gider", () => {
  assert.equal(baglantiAdresi({ tur: "maliyet", kimlik: ID, etiket: "", etki: "" }), `/panel/finance/maliyetler?maliyet=kalem:${ID}`);
  assert.equal(baglantiAdresi({ tur: "pdf", kimlik: null, etiket: "", etki: "" }), null);
});

test("faturadan açılan giderde tutar ve vade formda yok; başlık ve kategori düzenlenir (20261219121401)", () => {
  const ad = (d: Record<string, unknown>) => faturadanDuzenlenebilir("gider", d).map((a) => a.ad);
  assert.deepEqual(ad({ faturadan: true }), ["aciklama", "kategori"]);
  assert.deepEqual(ad({}), ["aciklama", "kategori", "tutar", "vade"]);
  assert.equal(faturadanKilitliMi("maliyet", { faturadan: true }), false);
  // Formdan gelmeyen alan gönderilmez: kilitli giderin formu tutarı RPC'ye taşımaz.
  const form = new Map([["aciklama", "Alış faturası AF-1"], ["kategori", "Alış faturası"]]);
  const { degerler, hata } = formDegerleri("gider", (k) => form.get(k) ?? null);
  assert.equal(hata, null);
  assert.deepEqual(Object.keys(degerler).sort(), ["aciklama", "kategori"]);
});

test("elle bağlanan giderin tutar farkı: fatura − gider, eşitse ya da para birimi farklıysa yok", () => {
  assert.equal(faturaGiderFarki({ toplam: 132000, para_birimi: "TRY" }, { amount: 120000, currency: "TRY" }), 12000);
  assert.equal(faturaGiderFarki({ toplam: 120000 }, { amount: 120000 }), null);
  assert.equal(faturaGiderFarki({ toplam: 120000, para_birimi: "USD" }, { amount: 100000, currency: "TRY" }), null);
  assert.equal(faturaGiderFarki({ toplam: 120000 }, null), null);
  assert.equal(baglantiAdresi({ tur: "tedarikci", kimlik: ID, etiket: "", etki: "" }), `/panel/finance/tedarikciler?tedarikci=${ID}`);
});
