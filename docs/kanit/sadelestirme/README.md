# Sadeleştirme — önce / sonra

Üç ekran, iki genişlik (1440 · 390), iki tema; **aynı veri**.
Envanter ve yeni yerleşim: [`docs/konsol-sadelestirme.md`](../../konsol-sadelestirme.md).

Önizleme uzun TRY/USD tutarlarıyla koşuyor, Müşteriler adresi iki
**açık filtre** taşıyor (Ürün: ArvoLab, Kullanım: Sessiz) ve fiyat
tohumunda **bekleyen taslak** var — sadeleştirme boş ekranda değil,
dolu ekranda sınanmalı.

```bash
ARVOOS_ONIZLEME=1 ARVOOS_ONIZLEME_DB=1 ARVOOS_ONIZLEME_UZUN_TUTAR=1 npx next dev -p 3126
node scripts/sadelestirme-kareleri.mjs <dizin>
```

"Önce" kareleri envanter commit'inden (`e81333f7`), "sonra" kareleri
bu daldan. Kareler gözden geçirmede okunabilsin diye yarı ölçekte
kaydedildi.

## Müşteriler

Üstte karar, sağda kırılım. "Beklenen aylık" ekranda iki kez
yazılıyordu (uzun TRY+USD toplamı iki yüzeyde birden); "Kullanımda"
üstte alt satır, sağda kutuydu. Üst şerit artık üç karar sayısı,
sağ panel yalnızca kırılım. Üstteki "Dikkat gerektiren" sayısı
sağdaki sekmeyle **aynı kümeyi** sayıyor — eskiden şerit 0 derken
sekme 3 diyordu.

| Önce | Sonra |
|---|---|
| ![](musteriler-1440-light-once.png) | ![](musteriler-1440-light-sonra.png) |
| ![](musteriler-1440-dark-once.png) | ![](musteriler-1440-dark-sonra.png) |
| ![](musteriler-390-light-once.png) | ![](musteriler-390-light-sonra.png) |
| ![](musteriler-390-dark-once.png) | ![](musteriler-390-dark-sonra.png) |

## Ürünler

Başlık, sekmeler ve dönem seçicisi tek hizalı satırda. Eskiden etkin
sekme de "Ürünler" yazdığı için başlık alt alta iki kez okunuyordu ve
seçici üçüncü bir hizadaydı. Telefonda sağ grup kendi satırına iniyor.

| Önce | Sonra |
|---|---|
| ![](urunler-1440-light-once.png) | ![](urunler-1440-light-sonra.png) |
| ![](urunler-1440-dark-once.png) | ![](urunler-1440-dark-sonra.png) |
| ![](urunler-390-light-once.png) | ![](urunler-390-light-sonra.png) |
| ![](urunler-390-dark-once.png) | ![](urunler-390-dark-sonra.png) |

## ArvoLab · Fiyat basamakları

Kareler **tabloya kırpılı**: 1440'ta "Satış para birimi" kartı ekranı
doldurduğu için tam sayfa karesinde değişen bölge alta düşüyordu.

Birinci satır artık yürürlükteki tutar: birim etiketi + tutar +
kaynak rozeti (`konsoldan` / `kodda`), taslak varsa ayrı bir `taslak`
rozeti. Kutu ve Kaydet altta, kendi eylem satırında. TRY ve USD ayrı
hücreler; biri ötekine kopyalanmıyor.

| Önce | Sonra |
|---|---|
| ![](fiyat-1440-light-once.png) | ![](fiyat-1440-light-sonra.png) |
| ![](fiyat-1440-dark-once.png) | ![](fiyat-1440-dark-sonra.png) |
| ![](fiyat-390-light-once.png) | ![](fiyat-390-light-sonra.png) |
| ![](fiyat-390-dark-once.png) | ![](fiyat-390-dark-sonra.png) |
