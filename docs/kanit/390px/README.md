# 390 px kareler — Müşteriler özeti ve Ürünler dönem seçicisi

Dört kare, iki gerçek rota, açık ve koyu tema. Önizleme sunucusu uzun
tutar tohumuyla koşuyor:

```bash
ARVOOS_ONIZLEME=1 ARVOOS_ONIZLEME_DB=1 ARVOOS_ONIZLEME_UZUN_TUTAR=1 npx next dev -p 3126
```

Kareleri ve ölçümleri üreten betik: `scripts/mobil-iki-rota.mjs`.
Kare bir şeyin iyi göründüğünü söyler; ölçüm sığıp sığmadığını.

## Müşteriler özeti — uzun TRY + USD

"Beklenen aylık" iki birimli bir toplam taşıyor
(`₺1.234.567,89 · 98.765,43 USD`). Madde telefonda yarım şerit
genişliğinde (166 px); değer `nowrap` iken kutuya sığmayıp yandaki
"Grup içi değer" maddesinin üstüne taşıyordu. Artık " · " ayıracından
sarıyor — tutarın içinde boşluk olmadığı için sayı ortadan bölünmüyor
ve birim kodu kendi sayısıyla kalıyor.

| Açık tema | Koyu tema |
|---|---|
| ![Müşteriler özeti, açık tema](musteriler-ozet-light.png) | ![Müşteriler özeti, koyu tema](musteriler-ozet-dark.png) |

Ölçüm (iki temada da aynı): kutu kesişmesi yok, taşan değer yok,
"Beklenen aylık" 166×86, sağ kenar 195 — yandaki madde 195'te
başlıyor, sayfa genişliği 390 = pencere.

## Ürünler — "Son 30 gün" seçicisi

Seçici tam görünüyor ve **gerçek bir dokunuşla** (tap) açılıyor;
kare açık menüyü gösteriyor.

| Açık tema | Koyu tema |
|---|---|
| ![Ürünler dönem seçicisi, açık tema](urunler-donem-light.png) | ![Ürünler dönem seçicisi, koyu tema](urunler-donem-dark.png) |

Ölçüm: 103×44, tam görünür, kesilmiyor, üstünü örten katman yok,
dokununca açıldı (liste kutusu ve üç girdi doğrulandı).
