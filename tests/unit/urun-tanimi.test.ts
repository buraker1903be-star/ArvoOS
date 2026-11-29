import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { ORTAM_DEGISKENI_DESENI, URUN_KODU_DESENI, URUN_ROZETI_DESENI, urunTaniminiOku } from "../../lib/urun-tanimi";

/*
  PANELDEN GİRİLEN ÜRÜN TANIMININ DOĞRULAMASI.

  Doğrulama veritabanı kısıtlarının ikizi: kısıt son söz, buradaki
  denetim kurucuya Türkçe sebep veriyor. İkisinin AYRIŞMASI, formun
  kabul ettiği bir değerin veritabanında düşmesi demek — 30.10.2026'da
  proformada tam bu oldu (form ArvoARC'ı sunuyor, kayıt kısıta takılıyor).

  Son testler desenleri migration'daki kısıt ifadelerinden okuyup
  karşılaştırıyor: birini gevşetip ötekini bırakmak yakalanıyor.
*/

const form = (alanlar: Record<string, string>) => {
  const fd = new FormData();
  for (const [ad, deger] of Object.entries(alanlar)) fd.set(ad, deger);
  return fd;
};

const tamForm = (artir: Record<string, string> = {}) =>
  form({ kod: "arvodesk", ad: "ArvoDesk", rozet: "DK", aciklama: "Masaüstü destek", ...artir });

test("geçerli form okunuyor; kod küçük, rozet büyük harfe çevriliyor", () => {
  const t = urunTaniminiOku(tamForm({ kod: "ArvoDesk", rozet: "dk" }));
  assert.equal(t.kod, "arvodesk");
  assert.equal(t.rozet, "DK");
  assert.equal(t.sira, 100);
  assert.equal(t.adres, null);
  assert.equal(t.kopru_adresi, null);
  assert.equal(t.kopru_sir_degiskeni, null);
});

test("bozuk kod reddediliyor", () => {
  for (const kod of ["", "A", "1desk", "arvo desk", "arvo-desk", "arvo.desk", "x".repeat(32)]) {
    assert.throws(() => urunTaniminiOku(tamForm({ kod })), /Ürün kodu/, `kabul edilmemeli: "${kod}"`);
  }
});

test("rozet iki karakter ve benzersiz olmak zorunda", () => {
  for (const rozet of ["", "D", "DKX", "D-", "Dİ"]) {
    assert.throws(() => urunTaniminiOku(tamForm({ rozet })), /Rozet/, `kabul edilmemeli: "${rozet}"`);
  }
  /* Rakam serbest: ürün adları hep "Arvo" ile başladığı için harf
     çiftleri hızla tükeniyor. */
  assert.equal(urunTaniminiOku(tamForm({ rozet: "D2" })).rozet, "D2");
});

test("ad ve açıklama sınırları", () => {
  assert.throws(() => urunTaniminiOku(tamForm({ ad: "" })), /Ürün adı/);
  assert.throws(() => urunTaniminiOku(tamForm({ ad: "a".repeat(61) })), /Ürün adı/);
  assert.throws(() => urunTaniminiOku(tamForm({ aciklama: "a".repeat(201) })), /Açıklama/);
});

/*
  ADRES NORMALLEŞTİRİLİYOR: kısıt makine adını küçük harf bekliyor ve
  kurucunun "https://Cal.Arvo-OS.com" yazması bir hata değil.
*/
test("adres normalleştiriliyor; genel olmayan adres reddediliyor", () => {
  assert.equal(
    urunTaniminiOku(tamForm({ adres: "https://Desk.Arvo-OS.com/Giris" })).adres,
    "https://desk.arvo-os.com/Giris",
  );
  /* Sorgu ve çıpa atılıyor: yoklama adresinde işi yok. */
  assert.equal(
    urunTaniminiOku(tamForm({ kopru_adresi: "https://desk.arvo-os.com/k?x=1#y" })).kopru_adresi,
    "https://desk.arvo-os.com/k",
  );
  for (const adres of ["http://desk.arvo-os.com", "https://localhost/k", "https://169.254.169.254/"]) {
    assert.throws(() => urunTaniminiOku(tamForm({ adres })), /genel bir adres/, adres);
  }
});

test("köprü anahtarı: değişken ADI isteniyor, NEXT_PUBLIC_ yasak, adres şart", () => {
  const t = urunTaniminiOku(tamForm({ kopru_adresi: "https://desk.arvo-os.com/k", kopru_sir_degiskeni: "arvodesk_bridge_secret" }));
  assert.equal(t.kopru_sir_degiskeni, "ARVODESK_BRIDGE_SECRET");

  assert.throws(
    () => urunTaniminiOku(tamForm({ kopru_adresi: "https://desk.arvo-os.com/k", kopru_sir_degiskeni: "NEXT_PUBLIC_DESK" })),
    /tarayıcıya gönderilir/,
  );
  /* Adressiz anahtar "köprü kurdum" yanılgısı verirdi. */
  assert.throws(() => urunTaniminiOku(tamForm({ kopru_sir_degiskeni: "DESK_SECRET" })), /köprü adresi de gerekiyor/);
  assert.throws(
    () => urunTaniminiOku(tamForm({ kopru_adresi: "https://desk.arvo-os.com/k", kopru_sir_degiskeni: "a b" })),
    /değişken adı/,
  );
});

test("sıra tam sayı ve aralıkta", () => {
  assert.equal(urunTaniminiOku(tamForm({ sira: "25" })).sira, 25);
  for (const sira of ["-1", "10000", "1,5", "abc"]) {
    assert.throws(() => urunTaniminiOku(tamForm({ sira })), /Sıra/, sira);
  }
});

/* `acik` doğrulamanın DIŞINDA: liste durumunu tablodaki anahtar
   yönetiyor. Formda olsaydı, alanı taşımayan bir düzenleme kapalı bir
   ürünü sessizce yeniden açardı. */
test("liste durumu form alanlarından okunmuyor", () => {
  const t = urunTaniminiOku(tamForm({ acik: "hayir" })) as Record<string, unknown>;
  assert.equal("acik" in t, false);
});

/*
  DESENLER MIGRATION'DAKİ KISITLARLA AYNI OLMALI.

  Kısıttaki düzenli ifade metin olarak okunup JS'e çevriliyor: ikisi de
  POSIX/JS'de aynı anlamı taşıyan basit desenler (karakter sınıfı,
  tekrar). Biri gevşetilirse burada düşer.
*/
test("kod, rozet ve değişken desenleri migration'daki kısıtlarla aynı", () => {
  const klasor = path.resolve(import.meta.dirname, "../../supabase/migrations");
  const dosya = readdirSync(klasor).find((ad) => ad.endsWith("_panelden_urun_tanimi.sql"))!;
  const metin = readFileSync(path.join(klasor, dosya), "utf8");

  const kisit = (ad: string) => {
    const bulunan = metin.match(new RegExp(`add constraint ${ad}[\\s\\S]*?~ '([^']+)'`));
    assert.ok(bulunan, `${ad} kısıtı bulunamadı`);
    return bulunan![1];
  };

  assert.equal(kisit("platform_urunleri_kod_check"), URUN_KODU_DESENI.source);
  assert.equal(kisit("platform_urunleri_rozet_check"), URUN_ROZETI_DESENI.source);
  assert.equal(kisit("platform_urunleri_kopru_degisken_check"), ORTAM_DEGISKENI_DESENI.source);
});
