import { paraYaz, topla, type Tutar } from "@/lib/para";

/*
  ÇOK PARA BİRİMLİ TOPLAMIN EKRANDAKİ YAZIMI (29.11.2026).

  `toplamYaz` tek satır üretiyor: "₺1.234.567,89 · 98.765,43 USD".
  Geniş bir hücrede doğru, ama telefonda özet kutusu 166 piksel: satır
  sarıyor ve ayırıcı nokta satır BAŞINA düşüyor — iki ayrı para birimi
  tek bir tutar gibi okunuyordu (Müşteriler ekranında ölçüldü,
  28.11.2026). Her birim kendi satırında.

  Yazım tek yerde, çünkü aynı kutu dört ekranda var (Müşteriler,
  Tahsilatlar, Ödeme onayları, Sözleşme onayları) ve dördü ayrı
  yazılsaydı biri ötekinden sapardı — bu depoda tam olarak bu sınıf
  hata birkaç kez yaşandı.

  Kalem yoksa `bos`: sıfır ile "veri yok" ayrı şeyler. Para ekranlarında
  sıfır gerçek bir cevap olduğu için varsayılan "₺0,00".
*/
export function birimSatirlari(kalemler: readonly Tutar[], bos = "₺0,00") {
  /* `topla` birim başına tek kalem veriyor ve satış para birimi
     sırasını koruyor; çağıran zaten toplanmış bir dizi verse de
     ikinci kez toplamak sonucu değiştirmiyor. */
  const toplam = topla(kalemler);
  if (!toplam.length) return bos;
  return toplam.map((t) => <span key={t.paraBirimi} className="serit-birim">{paraYaz(t)}</span>);
}
