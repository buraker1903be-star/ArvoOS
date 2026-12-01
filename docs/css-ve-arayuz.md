# CSS ve panel arayüzü

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

- **Sayfa, kullandığı sınıfın CSS'ini kendi import etmeli.** Next rotanın
  CSS'ini o rotanın modül ağacından topluyor: sayfa (ya da içindeki bir
  bileşen/layout) dosyayı import etmiyorsa o rotada stil YOK — hata da
  yok. Posta konuşma ekranı `talep-*` düzen sınıflarını kullanıp
  `kayit-detay.css`'i import etmiyordu: listeden tıklayınca doğru
  görünüyor (önceki sayfanın CSS'i yüklü), sayfa YENİLENİNCE düzen
  dağılıyordu (10.10.2026). Bir bileşen her yerde kullanılıyorsa CSS'ini
  kendisi import etsin. `npm run check:css` bunu CI'da denetliyor.
- **Yeni panel sayfası, kardeş sayfanın iskeletiyle yazılır.** Düzen
  parçaları hazır: başlık `talep-bas`, özet şeridi `kayit-serit`,
  kart `panel-card`, liste `crm-data-table`, form eylem satırı
  `kayit-formu-eylem`, düğmeler `panel-primary` / `panel-secondary`.
  Sabit yükseklikli liste sayfasında (`main.liste-sayfa`) kaydırmayı
  KART yapar: kabuk `talep-bilgi`, kaydırma alanı `talep-tablo`.
  29.10.2026'da Hedefler ekranı kendi sınıflarıyla yazıldı ve bir
  kısmı bu depoda hiç tanımlı değildi (başka depodan taşınmış):
  ekran kartsız, düğmesi düz yazı olarak canlıya çıktı; sonra da
  kendi "flex:1" kuralı panelin `>:not(.talep-izgara):not(.talep-bilgi)`
  kuralına özgüllükte yenilip başlığı üst çubuğun altına kaydırdı.
- **Hiçbir CSS'te karşılığı olmayan sınıf yazılmaz.** `check:css`
  ikinci bir denetim daha yapıyor: `className`'de YAZILI olup hiçbir
  CSS'te (ve gömülü `<style>` şablonlarında) tanımı olmayan adları
  bildiriyor. Bugün var olanlar `BILINEN_BORC` listesinde — muafiyet
  değil borç: yenisi eklenemiyor, listedeki biri tanımlanınca ya da
  kullanımdan kalkınca denetim "listeden çıkar" diyor. Karşılığı
  derlemede üretilen bir dosya (Tailwind) `stil-tamam: <sebep>` ile
  dışarıda kalır. Denetimin beyni ayrı ve testli
  (`scripts/stil-sinif-ayikla.mjs`).
- **Bulanık (`backdrop-filter`) bir kutunun içindeki `position:fixed`
  çocuk EKRANA göre konumlanmaz.** `backdrop-filter` (ve `transform`,
  `filter`, `perspective`, `contain`, `will-change`) kutuyu fixed
  çocukları için bir KAPSAYICI BLOK yapar. Pazarlama sitesinin mobil
  menüsü bu yüzden 13.09.2026'daki yeniden tasarımdan 13.10.2026'ya
  kadar hiç açılmadı: yaprak `position:fixed; inset:var(--header-h) 0 0`
  ile yazılmıştı, açık cam başlığın içinde çözülüyordu ve üstten 52,
  alttan 0 — yüksekliği SIFIR bir kutu. React tarafı kusursuz
  çalışıyordu (hidden kalkıyor, burger çarpıya dönüyor), hata da yoktu;
  ekranda hiçbir şey yoktu. Bulanık bir kabuğun içine kaplama
  yazarken konumu açıkça kabuğa göre kurun (`position:absolute;
  top:100%`), ya da kaplamayı kabuğun DIŞINA taşıyın.
- **CSS'i toplu düzenledikten sonra `npm run build` alın.** Denetimlerin
  hiçbiri CSS'in AYRIŞTIRILABİLDİĞİNİ söylemiyor: `check:css` sınıfların
  rotaya girip girmediğine ve token'lara bakıyor, PostCSS hoşgörülü
  olduğu için bozuk bir seçiciyi sessizce okuyup geçiyor, derleme de
  CI'da yapılmıyor. 14.10.2026'da ölü CSS temizleyen bir betik
  `:is(...)` listesini virgülden bölerken parantezi hesaba katmadı,
  `.panel-root :is(` öneki düştü ve üretim derlemesi dört saat düştü —
  o süre boyunca hiçbir değişiklik canlıya çıkmadı. Denetime seçici
  parantez dengesi eklendi (`check-css-tokens.mjs`), ama o yalnızca bu
  hatayı tutuyor: toplu düzenlemenin karşılığı derleme almaktır.

- **Müşteriye giden sayfalarda `ad-` öneki yasak.** Teklif ve sözleşme
  belgelerinin sınıfları `doc-` ile başlar. `ad-root`, `ad-sheet` gibi adlar
  reklam engelleyicilerin kozmetik filtresine takılıyor ve belge, hiçbir hata
  vermeden bomboş görünüyordu — imzaya gönderilen sözleşme dahil.
