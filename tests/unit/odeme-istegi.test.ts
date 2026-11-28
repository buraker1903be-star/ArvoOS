/*
  ÖDEME İSTEĞİNİN BEKLENTİSİ (28.11.2026).

  Sınanan kural: beklenen tutarı SUNUCU hesaplıyor ve satılamayan bir
  birimde ya da teklif usulü bir basamakta istek HİÇ açılmıyor. Sessiz
  TRY'ye düşüş yok.
*/
import assert from "node:assert/strict";
import test from "node:test";
import { beklentiHesapla, hesapIstegeUyuyorMu, EN_COK_ADET } from "@/lib/odeme-istegi";
import { urunParaDurumu, type UrunGirdisi } from "@/lib/satis-para-birimi";
import { tutar } from "@/lib/para";

const durum = (ek: Partial<UrunGirdisi> = {}) => urunParaDurumu({
  urun: "arvolab",
  fiyatliBirimler: ["TRY", "USD"],
  kanal: {
    TRY: { havaleHesabiVar: true, kartDogrulandi: true },
    USD: { havaleHesabiVar: true, kartDogrulandi: false },
  },
  usdAcik: false,
  usdVarsayilanAday: true,
  ...ek,
});

/** Araştırmacı: TRY 4.990,00 · USD 119,00. */
const fiyat = (birim: "TRY" | "USD") => (birim === "TRY" ? 499_000 : 11_900);

test("varsayılan birimde beklenen tutar sunucudan çıkıyor", () => {
  const b = beklentiHesapla({ planKodu: "arvolab-arastirmaci", durum: durum(), birimliTutar: fiyat, adet: 1, kisiBasi: true });
  assert.equal(b.acilabilir, true);
  if (!b.acilabilir) return;
  /* ArvoLab aday ve USD satılabilir: varsayılan USD. */
  assert.deepEqual(b.tutar, tutar(11_900, "USD"));
  assert.equal(b.yazi, "119,00 USD");
});

test("kişi başı planda çarpım yazıyor ve tutar kullanıcı sayısıyla çarpılıyor", () => {
  const b = beklentiHesapla({ planKodu: "arvolab-arastirmaci", durum: durum(), birimliTutar: fiyat, adet: 3, kisiBasi: true });
  assert.equal(b.acilabilir, true);
  if (!b.acilabilir) return;
  assert.deepEqual(b.tutar, tutar(35_700, "USD"));
  assert.match(b.yazi, /3 × 119,00 USD/);
});

test("müşterinin seçtiği birim satılamıyorsa istek AÇILMIYOR, TRY'ye düşmüyor", () => {
  /* USD kanalı yok: USD seçimi karşılanamıyor. */
  const d = durum({ kanal: {
    TRY: { havaleHesabiVar: true, kartDogrulandi: true },
    USD: { havaleHesabiVar: false, kartDogrulandi: false },
  } });
  const b = beklentiHesapla({ planKodu: "arvolab-arastirmaci", secilenBirim: "USD", durum: d, birimliTutar: fiyat, adet: 1, kisiBasi: true });
  assert.equal(b.acilabilir, false);
  if (b.acilabilir) return;
  assert.match(b.neden, /USD/);
  assert.doesNotMatch(b.neden, /TRY ile açıldı/);
});

test("teklif usulü basamakta istek açılmıyor", () => {
  const b = beklentiHesapla({
    planKodu: "arvolab-kurum", durum: durum(), birimliTutar: () => null, adet: 1, kisiBasi: false,
  });
  assert.equal(b.acilabilir, false);
  if (b.acilabilir) return;
  assert.match(b.neden, /teklif usulü/i);
});

test("kurum başına basamakta kullanıcı sayısı verilemiyor", () => {
  const b = beklentiHesapla({ planKodu: "arvolab-kurum", durum: durum(), birimliTutar: fiyat, adet: 4, kisiBasi: false });
  assert.equal(b.acilabilir, false);
});

test("kullanıcı sayısı sınırları", () => {
  for (const adet of [0, -1, 1.5, EN_COK_ADET + 1]) {
    const b = beklentiHesapla({ planKodu: "arvolab-arastirmaci", durum: durum(), birimliTutar: fiyat, adet, kisiBasi: true });
    assert.equal(b.acilabilir, false, `adet ${adet} kabul edilmemeli`);
  }
});

test("banka hesabı isteğin birimiyle karşılaştırılıyor", () => {
  assert.deepEqual(hesapIstegeUyuyorMu("USD", "USD"), { uygun: true });
  const olmaz = hesapIstegeUyuyorMu("USD", "TRY");
  assert.equal(olmaz.uygun, false);
  if (olmaz.uygun) return;
  assert.match(olmaz.neden, /isteği USD.*hesabı TRY/i);
  /* Birimi tanımsız hesap: bildirim alınmıyor. */
  assert.equal(hesapIstegeUyuyorMu("USD", null).uygun, false);
  /* Beklentisi olmayan eski istek: karar onay aşamasında. */
  assert.deepEqual(hesapIstegeUyuyorMu(null, "TRY"), { uygun: true });
});
