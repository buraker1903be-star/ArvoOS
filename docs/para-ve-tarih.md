# Para ve tarih

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

- **Para kuruş cinsinden tamsayıdır.** Form alanındaki tutar
  `kurusOku` ile okunur (`lib/turkish-amount.ts`; altında
  `parseTurkishAmount` var — "1.500" bin ayırıcılıdır, 1,5 değil).
  `Math.round(Number(formData.get("amount")) * 100)` yazmak Türkçe'de
  doğal olan yazımı BİNDE BİRE indiriyor ve bunu `input type="number"`
  de engellemiyor: 15.10.2026'da cari hesabın tahsilat kutusunda ölçüldü
  (Chrome, tr-TR) — kutuya 5.000 yazılınca value "5.000",
  valueAsNumber 5, checkValidity() true, kütüğe ₺5,00. On üç yerde
  böyleydi, sözleşme ve teklif tutarları dahil; `npm run check:rakamlar`
  artık bu kalıbı da arıyor (yüzde hesapları, yani bölmeden sonra gelen
  `* 100`, kuralın dışında). **Para kutusu `type="number"` DEĞİL**, metin
  + `inputMode="decimal"`: sayı kutusu iki ayırıcılı bir tutarı
  ("1.234.567") geçerli saymıyor, kutuyu boşaltıyor ve kullanıcı doğru
  yazdığı hâlde "bu alanı doldurun" uyarısı alıyor. Varsayılan değer
  `liraYazisi()` ile Türkçe yazılır ("30.000,00"), kutunun altındaki
  canlı önizleme de `parseTurkishAmount`'tan geçer — yoksa önizleme NaN
  alıp "girilmemiş" der. Denetim bu kutuları da arıyor. Bölüştürmede
  artan kuruş baştaki taksitlere eklenir; toplam her zaman birebir tutar.
- **Tarih Türkiye saatiyle.** Sunucu UTC'de çalışıyor; gün anahtarı için
  `todayInIstanbul`, karşılaştırma için `istanbulMidnight`.
  `new Date().toISOString().slice(0,10)` gece 00:00–03:00 arasında bir önceki
  günü verir.
