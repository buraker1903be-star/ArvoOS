import assert from "node:assert/strict";
import test from "node:test";
import { kAciklamaBaglantisi, kAlanKimlikleri, kDugmeSinifi, kHarfleAra, kSeciciTusu } from "@/lib/konsol/kontrol";

/*
  Konsol kontrol ailesinin saf kararları. Bu testler ÜRETİMİN kullandığı
  fonksiyonları çağırıyor (kendi kopyasını değil): bileşenler
  app/panel/components/konsol-kontrol.tsx içinde bu modülü çağırır.
*/

test("düğme sınıfları: tür, boy, tam genişlik ve ek sınıf", () => {
  assert.equal(kDugmeSinifi(), "kb-dugme kb-dugme--birincil");
  assert.equal(kDugmeSinifi({ tur: "ikincil" }), "kb-dugme kb-dugme--ikincil");
  assert.equal(kDugmeSinifi({ tur: "sessiz", boyut: "sik" }), "kb-dugme kb-dugme--sessiz kb-dugme--sik");
  assert.equal(kDugmeSinifi({ tur: "tehlike", tamGenislik: true }), "kb-dugme kb-dugme--tehlike kb-dugme--tam");
  /* Ek sınıf EN SONDA: yerleşim kuralı (flex: none gibi) tür sınıfını ezebilmeli. */
  assert.equal(kDugmeSinifi({ ek: "kl-filtre-dugme" }), "kb-dugme kb-dugme--birincil kl-filtre-dugme");
});

test("alan kimlikleri tek kökten türer", () => {
  /* Kontrolün aria-describedby'ı ile etiketin altındaki metinler aynı kökü kullanmalı; ayrışırsa bağlantı kopar. */
  assert.deepEqual(kAlanKimlikleri("musteri-ad"), { aciklama: "musteri-ad-aciklama", hata: "musteri-ad-hata" });
});

test("aria-describedby: önce hata, sonra açıklama; ikisi de yoksa öznitelik yazılmaz", () => {
  /*
    Sıra önemli: ekran okuyucu ilk kimliği önce okuyor, hatalı alanda
    kullanıcı önce NEYİN yanlış olduğunu duymalı. Boş metin geçersiz bir
    başvuru olduğu için hiçbiri yoksa undefined dönüyor.
  */
  assert.equal(kAciklamaBaglantisi("a", { aciklama: true, hata: true }), "a-hata a-aciklama");
  assert.equal(kAciklamaBaglantisi("a", { hata: true }), "a-hata");
  assert.equal(kAciklamaBaglantisi("a", { aciklama: true }), "a-aciklama");
  assert.equal(kAciklamaBaglantisi("a", {}), undefined);
});

test("seçici klavyesi: oklar uçlarda DURUR, Home/End uçlara gider", () => {
  /*
    Yerel <select> ile aynı his: ok tuşu listeyi SARMALAMAZ. Sekme
    rayında sarma doğru (döngüsel gezinme), seçenek listesinde değil —
    son seçenekte aşağı basınca başa dönmek seçimi kaybettiriyor.
  */
  assert.equal(kSeciciTusu("ArrowDown", 0, 3), 1);
  assert.equal(kSeciciTusu("ArrowDown", 2, 3), 2);
  assert.equal(kSeciciTusu("ArrowUp", 0, 3), 0);
  assert.equal(kSeciciTusu("Home", 2, 3), 0);
  assert.equal(kSeciciTusu("End", 0, 3), 2);
  assert.equal(kSeciciTusu("PageUp", 2, 3), 0);
  assert.equal(kSeciciTusu("PageDown", 0, 3), 2);
  assert.equal(kSeciciTusu("a", 1, 3), null, "listede olmayan tuş tarayıcıya bırakılır");
  assert.equal(kSeciciTusu("ArrowDown", 0, 0), null, "boş listede karar verilmez");
});

test("harfle arama: tek harf bir SONRAKİ eşleşmeye geçer, çok harf baştan eşleşir", () => {
  const etiketler = ["Tümü", "Taslak", "Teslim edildi", "Onayda"];
  /* Tek harf: aynı harfle başlayanlar arasında dolaşmak için bir sonrakine geçiyor. */
  const bir = kHarfleAra("t", etiketler, 0, { metin: "", zaman: 0 }, 1000);
  assert.equal(bir.sira, 1);
  /*
    AYNI HARFE ÜST ÜSTE BASMAK dolaşmaktır. Tampon "tt" oluyor; kaynaktaki
    hâliyle bu hiçbir etikete uymuyor ve seçim "Taslak"ta takılı kalıyordu
    (lib/konsol/kontrol.ts'teki gerekçe).
  */
  const iki = kHarfleAra("t", etiketler, bir.sira, bir.durum, 1100);
  assert.equal(iki.durum.metin, "tt");
  assert.equal(iki.sira, 2);
  /*
    ÇOK HARFLİ ARAMA bulunduğu yerden başlar ve İLERLETMEZ: "Tümü"
    üzerinde "ta" yazınca "Taslak" bulunur, ikinci harf seçimi bir
    sonrakine kaydırmaz. 700 ms sessizlik tamponu sıfırlıyor
    (tarayıcıların kendi eşiği), yani buradaki "t" yeni bir arama.
  */
  const yeni = kHarfleAra("t", etiketler, 0, iki.durum, 5000);
  assert.equal(yeni.durum.metin, "t");
  const cokHarf = kHarfleAra("a", etiketler, yeni.sira, yeni.durum, 5100);
  assert.equal(cokHarf.durum.metin, "ta");
  assert.equal(cokHarf.sira, 1, "Taslak; 'a' seçimi Teslim'e kaydırmadı");
  /* Sessizlikten sonra yine sıfırlanıyor. */
  const dort = kHarfleAra("o", etiketler, cokHarf.sira, cokHarf.durum, 9000);
  assert.equal(dort.durum.metin, "o");
  assert.equal(dort.sira, 3);
  /* Eşleşme yoksa -1: etkin seçenek yerinde kalır. */
  assert.equal(kHarfleAra("z", etiketler, 0, { metin: "", zaman: 0 }, 9000).sira, -1);
});
