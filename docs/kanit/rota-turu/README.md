# Rota turu · önce / sonra

Dokuz ekranın **main (914f76da)** ve bu turdaki hâli, aynı veriyle
(PGlite önizlemesi, `ARVOOS_ONIZLEME_FDA=1`, tohum sıfırlanmış) ve
aynı kadrajda. İki boy: **1440×900 açık tema** ve **390×667 koyu
tema** — ikinci boy, şeritlerin en çok yer tuttuğu yer.

`kiyas-*.png` dosyaları ikisini yan yana koyuyor; ham kareler
`*-once.png` ve `*-sonra.png`.

| Ekran | İlk kayda/ana eyleme kaydırma (390×667) |
| --- | --- |
| Kullanıcılar | 49 → **0 px** |
| Kurulumlar | 0–3 → **0 px** (erişim zaten iyiydi; iş tutarlılıktı) |
| Abonelikler | 278 → **0 px** |
| Sistem sağlığı | 914 → **541 px** (aynı hedefle) · doğru hedefle **93 px** |
| Bireysel aboneler | 63 → **0 px** |
| Duyuru | 309 → **288 px** (kalanı formun kendi boyu) |
| Modül matrisi | 164 → **0 px** |
| Yenileme takvimi | 144 → **0 px** |
| Ek hizmet fiyatları | 217 → **122 px** |

Sistem sağlığının iki sayısı: taban "ilk tablo satırı"nı hedef
alıyordu; o hedef bu ekran için yanlış, çünkü ilk kayıt listenin
üstündeki teşhis kartı ("ne bozuldu, neden, ne yapmalı"). Kalan
541 pikselin tamamı iki tane 339 px'lik teşhis kartı.

Ölçümün nasıl alındığı, rota başına eylem → yeni konum kaydı ve tur
boyunca ölçüm aracında kapatılan kör noktalar:
`docs/konsol-rota-turu.md`.
