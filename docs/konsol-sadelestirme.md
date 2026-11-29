# Yönetim Merkezi sadeleştirmesi — envanter ve yeni yerleşim

Kapsam: **Müşteriler**, **Ürünler**, **ArvoLab → Fiyat basamakları**.
Giriş sayfası kapsam dışı. Para birimi, yetki ve yayım kurallarına
dokunulmuyor; bu belge yalnızca **nerede durduğunu** değiştiriyor.

Yöntem: önce her ekrandaki eylem, filtre ve durum tek tek yazıldı
(kaynaktan okunarak, ezberden değil), sonra her birinin yeni yeri
kaydedildi. "Kalkıyor" yazan tek bir yol yok — her satırın bir yeni
yeri var.

---

## 1. Müşteriler

### Envanter

| # | Öğe | Tür | Bugün nerede |
|---|---|---|---|
| M1 | Tür segmenti: Tümü / Kurumsal / Bireysel / Arvo (+sayı) | filtre | araç satırı, solda |
| M2 | Arama (ad, e-posta, telefon, ürün) | filtre | araç satırı |
| M3 | Filtreler düğmesi (+ etkin sayısı rozeti) | eylem | araç satırı |
| M4 | Ürün süzgeci | filtre | Filtreler kutusu |
| M5 | Panel kullanımı süzgeci | filtre | Filtreler kutusu |
| M6 | Resmi bilgi süzgeci | filtre | Filtreler kutusu |
| M7 | Sıralama | filtre | Filtreler kutusu |
| M8 | Etkin filtre çipleri + "Hepsini temizle" | durum + eylem | araç satırının altı |
| M9 | Yeni müşteri (sihirbaz) | eylem | araç satırı, sağda (birincil) |
| M10 | Seç / N seçili / Seçimi kaldır | eylem | toplu işlem satırı |
| M11 | CSV indir | eylem | toplu işlem satırı |
| M12 | Duyuru gönder | eylem | toplu işlem satırı |
| M13 | Hatırlatma e-postası | eylem | toplu işlem satırı |
| M14 | **Beklenen aylık** (TRY/USD) | ölçüm | **üst şerit** |
| M15 | **Grup içi değer** | ölçüm | **üst şerit** (koşullu) |
| M16 | **Dikkat gerektiren** (sayı) | ölçüm | **üst şerit** |
| M17 | **Beklenen aylık** | ölçüm | **sağ panel · İstatistikler** |
| M18 | **Kullanımda** (N kurumdan) | ölçüm | **sağ panel · İstatistikler** |
| M19 | Bireysel ödüyor (N denemede) | ölçüm | sağ panel · İstatistikler |
| M20 | Erişimi kapalı | ölçüm | sağ panel · İstatistikler |
| M21 | Ürüne göre kırılım | kırılım | sağ panel · İstatistikler |
| M22 | Duruma göre kırılım | kırılım | sağ panel · İstatistikler |
| M23 | **Dikkat · N** sekmesi + listeler | durum | sağ panel |
| M24 | **Grup içi** sekmesi + liste + toplam | durum | sağ panel |
| M25 | Bireysel sekmesi notu | durum | listenin üstü |
| M26 | Eksik kapsam uyarısı | durum | listenin üstü |

### Tekrarlanan ölçümler

Dört tekrar var; dördü de aynı sayıyı iki ayrı yüzeyde gösteriyor:

| Tekrar | Üstte | Sağda |
|---|---|---|
| **Beklenen aylık** | M14, birebir aynı değer | M17 |
| **Kullanımda** | M14'ün alt satırı ("N kurum kullanımda") | M18, kendi kutusu |
| **Grup içi değer** | M15, toplam | M24, sekme + aynı toplam |
| **Dikkat gerektiren** | M16, sayı | M23, sekme etiketindeki sayı |

### Yeni yerleşim

Kural: **üstte karar, sağda kırılım.** Üst şerit "bugün neye bakmalıyım"
sorusunu yanıtlar; sağ panel seçilen kaydın ve bütünün ayrıntısını verir.

| Öğe | Yeni yer | Gerekçe |
|---|---|---|
| M14 Beklenen aylık | **üst şerit** (tek yer) | karar sayısı; sağdaki kopyası kalkıyor |
| M16 Dikkat gerektiren | **üst şerit** (tek yer) | karar sayısı; sağda sekme etiketinde sayı olarak kalıyor (gezinme, tekrar değil) |
| M18 Kullanımda | **üst şerit**, kendi maddesi | üstteki alt satırdan çıkıp maddeye yükseliyor; sağdaki kutusu kalkıyor |
| M17 Beklenen aylık (sağ) | **kalkıyor** | M14'ün birebir kopyası |
| M15 Grup içi değer (üst) | **sağ panel · Grup içi** | karar sayısı değil ("müşteri gelirine girmez"); listesiyle birlikte tek yerde |

**Görünürlük koşulu eski şeritle eşleştirildi.** Şerit maddesi
`grup \|\| arvo` ile çiziliyordu, sağdaki sekme ve bölüm ise yalnızca
`grup` ile. Madde sağ panele taşınınca açık kaldı: **yalnızca Arvo
kaydı** olan bir kurulumda toplam hesaplanıyor ama hiçbir yerde
görünmüyordu. Kapsam ile görünürlük artık tek yerden türüyor
(`lib/konsol/grup-ici.ts`): görünürlük, toplamın kapsadığı kümenin
boş olmamasıdır — ikisi bir daha ayrışamaz.

| Kurulum | Sekme | Kapsam | Toplam |
|---|---|---|---|
| yalnızca Arvo | görünür | 1 kayıt | `₺325,00 · 49,00 USD` |
| yalnızca grup markası | görünür | 1 kayıt | `₺325,00 · 49,00 USD` |
| ikisi birlikte | görünür | 2 kayıt (önce grup, sonra Arvo) | `₺650,00 · 98,00 USD` |
| ikisi de yok | **gizli** | — | — |

Dördü de gerçek ekranda ölçüldü (`scripts/grup-ici-kabulu.mjs`,
tohum anahtarı `ARVOOS_ONIZLEME_GRUP_KURULUMU`) ve saf kural birim
testinde sabitlendi (`tests/unit/grup-ici.test.ts`). TRY ve USD
toplamda **ayrı** yazılıyor; tek sayıya toplanmıyor.
| M19 Bireysel ödüyor | sağ panel · İstatistikler | kırılım |
| M20 Erişimi kapalı | sağ panel · İstatistikler | kırılım |
| M21–M22 kırılımlar | sağ panel · İstatistikler | değişmiyor |
| M23 Dikkat listesi | sağ panel · Dikkat | değişmiyor |
| M24 Grup içi liste + toplam | sağ panel · Grup içi | değişmiyor; üstten gelen toplamı da o taşıyor |
| M1–M13, M25, M26 | **değişmiyor** | arama, Filtreler, Yeni müşteri, CSV, toplu seçim ve etkin filtreler yerinde kalıyor |

Üst şerit üç maddede kalıyor: **Beklenen aylık · Kullanımda · Dikkat
gerektiren**. Sağ panelin İstatistikler kutuları dörtten ikiye iniyor
(Bireysel ödüyor, Erişimi kapalı) ve kırılımlar olduğu gibi duruyor.

---

## 2. Ürünler

### Envanter

| # | Öğe | Tür | Bugün nerede |
|---|---|---|---|
| U1 | Görünüm sekmeleri: Ürünler / Modül matrisi | filtre | 1. satır, solda |
| U2 | "⋯" menüsü: Ek hizmet fiyatları, Fiyat karşılaştırma, Bireysel abone planları, Sistem sağlığı | eylem | 1. satır, sağda |
| U3 | `<h1>Ürünler</h1>` | başlık | 2. satır, solda |
| U4 | Dönem seçicisi (Son 30 gün / 90 gün / 12 ay) | filtre | 2. satır, sağda |
| U5 | Ürün satırı → detay bağlantısı | eylem | tablo |
| U6 | Dış bağlantı (app/lab/arc/cal adresi) | eylem | tablo, "Bağlantı" sütunu |
| U7 | Aktif müşteri (bugün) | ölçüm | tablo |
| U8 | Tahsilat (seçili dönem) | ölçüm | tablo |
| U9 | Sağlık rozeti | durum | tablo, ürün adının yanında |

### Sorun

Başlık iki kez okunuyor: **U3 `<h1>Ürünler</h1>`** ile **U1'in etkin
sekmesi "Ürünler"** aynı sözcük, alt alta iki satırda. Dönem seçicisi
(U4) sekmelerden ayrı bir satırda ve sağa yaslı; başlıkla sekme
arasında hizalanmıyor.

### Yeni yerleşim

| Öğe | Yeni yer | Gerekçe |
|---|---|---|
| U3 başlık | **tek satırda, solda** | sekme şeridiyle aynı satıra hizalanıyor |
| U1 sekmeler | **aynı satırda, başlığın yanında** | etkin sekme başlığı tekrarlamıyor |
| U4 dönem seçicisi | **aynı satırın sağında**; **telefonda kendi satırına** | 390 px'te üç öğe tek satıra sığmıyor |
| U2 "⋯" menüsü | satırın sağında, dönem seçicisinin yanında | değişmiyor |
| U5–U9 | **değişmiyor** | ürün detayı, dış bağlantı ve modül matrisi erişimi korunuyor |

---

## 3. ArvoLab → Fiyat basamakları

### Envanter

| # | Öğe | Tür | Bugün nerede |
|---|---|---|---|
| F1 | Yayındaki tutar (TRY) + yıllık karşılığı | ölçüm | satır, TRY hücresi |
| F2 | Yayındaki tutar (USD) + yıllık karşılığı | ölçüm | satır, USD hücresi |
| F3 | Kaynak: "konsoldan yayımlı" / "koddaki değer" | durum | her hücrede |
| F4 | Taslak tutar kutusu (birim başına) | eylem | her hücrede |
| F5 | Kaydet | eylem | her hücrede |
| F6 | Geri al (taslak bekliyorsa) | eylem | her hücrede |
| F7 | Koda dön (konsoldan yayımlıysa) | eylem | her hücrede |
| F8 | Satır durumu: "TRY → … · USD → …" bekleyen rozeti | durum | satır özeti |
| F9 | Koddaki değerleri taslağa al | eylem | bölüm altı |
| F10 | Konsoldan yayımlı / Yayım bekleyen sayaçları | ölçüm | "Yayın" kartı |
| F11 | Yayım önizlemesi (bekleyen bütün değişiklikler) | durum | "Yayın" kartı |
| F12 | Kapsam imzası + "Uyarıları okudum" onayı | eylem | önizleme |
| F13 | "N değişikliği yayımla" | eylem | önizleme |
| F14 | Denetim hataları / uyarıları | durum | önizleme |
| F15 | Başka ürüne ait bekleyenler uyarısı | durum | önizleme |

### Sorun

Bir satırda **geçerli fiyat** ile **taslak** aynı görsel ağırlıkta:
yayındaki tutar (F1/F2) düz metin, taslak kutusu (F4) hemen altında, ve
"konsoldan yayımlı / koddaki değer" (F3) üçüncü bir küçük satır. İlk
bakışta hangisinin **yürürlükte** olduğu ve hangisinin **beklediği**
ayırt edilmiyor. TRY ile USD ayrımı yalnızca sütun başlığından geliyor;
telefonda hücreler alt alta inince bu ayrım da zayıflıyor.

### Yeni yerleşim

| Öğe | Yeni yer | Gerekçe |
|---|---|---|
| F1/F2 geçerli fiyat | hücrenin **birincil satırı**, birim etiketiyle ("TRY" / "USD") | ilk bakışta yürürlükteki tutar |
| F3 kaynak | geçerli fiyatın yanında **rozet** ("konsoldan" / "kodda") | durum rozeti, küçük metin değil |
| F8 bekleyen durumu | hücrede **ayrı bir "taslak" rozeti** + satır özetinde | taslak varlığı tutara bakmadan görülüyor |
| F4/F5 kutu + Kaydet | geçerli fiyatın **altında, ayrı bir eylem satırı** | masaüstünde de telefonda da aynı sıra; telefonda ikisi de görünür kalıyor |
| F6/F7 Geri al, Koda dön | eylem satırının altında, yan yana | mevcut işlev aynen |
| F9–F15 | **değişmiyor** | "Koda dön", yayım önizlemesi ve toplu yayım onayı mevcut işlevlerini koruyor |

TRY ve USD **ayrı bloklar** olarak kalıyor; birindeki tutar ötekine
kopyalanmıyor (mevcut kural).

---

## Ortak kontroller

Üç ekranda da ArvoLab'dan uyarlanan ortak aile kullanılıyor:
`KArama`, `KSecici`, `KGirdi`, `KSecim`, `KDugme`, `KDugmeBaglanti`,
`KIkonDugme` (`app/panel/components/konsol-kontrol.tsx`,
`konsol-secici.tsx`; görünüm `app/panel/konsol-bilesen.css`). Yeni
kontrol üretilmiyor.

## Test verisi

Sadeleştirmenin sınanabilmesi için önizleme tohumunda şunlar bulunmalı:
uzun TRY ve USD tutarları, açık (etkin) filtreler ve bekleyen bir fiyat
taslağı. Uzun tutar `ARVOOS_ONIZLEME_UZUN_TUTAR=1` ile açılıyor.

---

## Koruma kabulü (29.11.2026)

`node scripts/sadelestirme-kabulu.mjs` üç ekranın korunması istenen
davranışlarını ölçüyor — yazma yok, yalnızca okuma ve tıklama.
17 koruma, dört kombinasyonun **hepsinde** geçiyor (1440/390 ×
açık/koyu):

| Ekran | Korunan |
| --- | --- |
| Müşteriler | süzgeç değerleri seçicide · iki etkin çip · tek çipe dokunmak YALNIZCA onu kaldırıyor · CSV indir ≥44 px · toplu seçim Duyuru + Hatırlatma açıyor |
| Ürünler | dönem menüsü açılıyor **ve ekranın içinde** · her girdi `?donem=` yazıyor · görünüm sekmeleri adreste (`gorunum=moduller`) · `?donem=90g` özet etiketine yansıyor |
| Fiyat basamakları | TRY ve USD ayrı hücre · birim başına tek tutar kutusu · taslak eylemleri görünür (kutu 4 · Kaydet 4 · Geri al 2 · Koda dön 2) · 2 taslak rozeti · `kapsam-onayi` var ve zorunlu · uyarı onayı yalnızca uyarı varken zorunlu |

Üç etkileşimin kareleri: `docs/kanit/koruma/` (390 px, açık + koyu).
Çip kaldırmada adres `?urun=arvolab&etkinlik=sessiz` → `?etkinlik=sessiz`:
kaldırılan süzgeç gidiyor, öteki kalıyor.

### Telefonda ilk müşteri satırına ulaşmak — önce/sonra

`node scripts/ilk-satir-kaydirma.mjs`, aynı tohumla (`UZUN_TUTAR=1`)
iki sürümde. **Önce** = `e81333f7` (sadeleştirme kodundan bir önceki),
**sonra** = dal başı.

| | ilk satır | gereken kaydırma | kaydırmasız tam satır |
| --- | --- | --- | --- |
| önce · 390×844 | 556–680 | **0 px** | 2 |
| sonra · 390×844 | 556–680 | **0 px** | 2 |
| önce · 390×667 | 556–680 | **76 px** | 0 |
| sonra · 390×667 | 556–680 | **76 px** | 0 |

**Sadeleştirme telefonda kaydırmayı AZALTMIYOR** ve bu ölçülmüş bir
sonuç, tahmin değil: özet şeridi iki sürümde de ÜÇ kutu taşıyor
(`.kayit-serit > dl`, 166+166 px ızgara → 2 satır, 160 px). Sadeleştirme
kutu SAYISINI değil hangi üç kutu olduğunu değiştirdi: "Grup içi değer"
sağ panele indi, yerine "Kullanımda" çıktı. Şeridin üstündeki yığın da
aynı: başlık 44 px, şerit 182 px, araç satırı 164 px → liste 330 px'te,
ilk satır 556 px'te başlıyor.

Yani bu turun kazancı kaydırma değil, **okunabilirlik**: üstte karar
sayısı, sağda ayrıntılı dökümler. Kaydırmayı gerçekten kısaltmak
şeridi telefonda iki kutuya indirmeyi (≈98 px) gerektirir; onaylı
görünümü değiştireceği için yapılmadı, karar ayrı.

### Düzeltme: telefonda açılır menüler ekran dışına çıkıyordu

Kareleri çekerken çıktı: dönem menüsü açılıyor, konsolda hata yok,
panel **boş beyaz** görünüyor. Sebep `.os-menu-list`'in `right:0`
kuralı — menü tetikleyicisinin SAĞ kenarına yaslanıyor. Bu, "⋯"
sayfa başlığının sağ ucundayken doğru; sola yakın bir tetikleyicide
220 px'lik panel ekranın dışına taşıyor ve etiketler orada kalıyor.

390 px'te üç ayrı yerde ölçüldü:

| menü | panel (önce) | panel (sonra) |
| --- | --- | --- |
| dönem seçicisi (Ürünler, ürün detayı, Ana Sayfa) | −105…115 | 8…228 ✓ |
| ölçüt seçicisi (Ana Sayfa) | −74…146 | 8…228 ✓ |
| "⋯" (Ürünler) | −53…167 | 8…228 ✓ |
| "⋯" (Fiyat basamakları) | −53…167 | 8…228 ✓ |

Üçüncüsü **bu turun gerilemesi**: sağ grubu kendi satırına alıp sola
hizalayınca "⋯" x=334'ten x=123'e indi, sağa yaslı menüsü de dışarı
çıktı. Birinciyi ve ikinciyi tur getirmedi, ama aynı kökten.

Aynı kök üç kez çıkınca nokta yaması yanlış araç: hizayı değiştiren
bir sonraki dokunuş dördüncüsünü getirir. Kural, menüleri zaten
yöneten bileşende (`app/panel/os/os-menu-kapat.tsx`): menü açılınca
paneli ölçüp gerekiyorsa `translateX` ile içeri alıyor. CSS yönü
seçmeye devam ediyor; bu yalnızca taşanı kurtarıyor. Zaten yerinde
olan menüler kıpırdamıyor — Müşteriler'in "⋯"i 158…378'de,
1440 px'teki menüler 1196…1416'da kaldı (ölçüldü).

Süpürme: 11 konsol rotası × 2 genişlik, **17 menü açıldı, taşan yok.**

Kabul betiği bunu KAÇIRMIŞTI — `open` ve href'lere bakıyordu, konuma
bakmıyordu. Artık iki denetim var: dönem menüsünün konumu ve üç
ekrandaki HER görünür menüyü açıp ölçen bir süpürme. Körlüğün
kapandığı kanıtlandı: düzeltme geçici kapatılınca betik
`panel -105…115 / 390px` diyerek düşüyor.

---

## Müşteriler telefon özeti (29.11.2026, ikinci tur)

Birinci turda ölçüm "kaydırma değişmedi" demişti: şerit üç kutu
taşıyordu ve iki sütunlu ızgarada üç kutu iki satır ediyor. Bu tur
şeridi telefonda **iki karar sayısına** indirdi.

| | yeni yeri |
| --- | --- |
| Beklenen aylık | üst şeritte kaldı, **TRY ve USD ayrı satırlarda** |
| Dikkat gerektiren | üst şeritte kaldı |
| Kullanımda + "N kurumdan" | **İstatistikler paneli** (ilk kutu) |

**Paneli telefonda açan bir yol gerekti.** Sağ sütun 860 px altında
`display:none`; ölçüldü. "Kullanımda"yı oraya taşıyıp yol açmamak
bilgiyi taşımak değil kaybetmek olurdu. Yol `?ozet=1` ile adreste —
seçimle aynı kural: paylaşılabilir, yenileme aynı ekranı getirir,
"Listeye dön" süzgeçleri koruyarak geri döner. Kayıt seçiliyse özet
kapanıyor; iki panel aynı sütunu paylaşıyor.

**Bağlantı başlık satırında, şeritte değil.** Önce şeride konmuştu:
44 px'lik dokunma hedefi şeride kendi satırını açtı ve kazancın
yarısını geri aldı — 390×667'de kaydırma 187 → 166, yalnızca 21 px.
Başlık satırı zaten çiziliyor ve 390 px'te "Müşteriler" ile "⋯"
arasında boş yer var; oraya alınınca dikey maliyet sıfır oldu.

### Ölçüm — aynı veri, aynı filtre durumu (iki süzgeç açık)

`node scripts/musteri-ozet-olcumu.mjs`, önce = `3729e87e`.
İlk müşteri satırının TAMAMINI görmek için gereken kaydırma; sabit alt
çubuk hesaba katılı.

| | önce | sonra | kazanç |
| --- | --- | --- | --- |
| özet şeridi | 182 px · 3 kutu | **105 px · 2 kutu** | **77 px** |
| ilk satırın üst kenarı | 668 px | **590 px** | **78 px** |
| **390×667 gereken kaydırma** | 187 px | **110 px** | **77 px** |
| **390×844 gereken kaydırma** | 10 px | **0 px** | **10 px — kaydırma kalktı** |

Dört ölçüm de açık ve koyu temada birebir aynı çıktı.

Kareler: `docs/kanit/musteri-ozeti/` — önce/sonra × 667 ve 844 ×
açık/koyu, artı panelin telefonda açılmış hâli. Kareler EKRAN
kadrajında (tam sayfa değil): ölçülen şey ekranda ne görünüyor, tam
sayfa karesi tam da gizlemek istediğimiz kaydırmayı görünmez yapar.

Kabul betiğine dört denetim eklendi (şeritte iki kutu, TRY/USD ayrı
satır, telefonda yolun görünürlüğü ve paneli açması, dönüşün
süzgeçleri koruması). Kör olmadıkları eski sürüme karşı koşularak
kanıtlandı: üçü birden düşüyor.
