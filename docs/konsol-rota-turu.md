# Yönetim Merkezi · 30 rotanın turu

#341'de iki ekranda (Müşteriler, Ödeme onayları) bitirilen iş
envanterin tamamına uygulanıyor. Envanter: `scripts/konsol-rotalari.json`.
Giriş sayfası kapsam dışında.

Korunanlar: yetkiler, doğrudan bağlantılar, URL süzgeçleri, geri dönüş
ve finans işlemleri.

## Ölçüm

`node scripts/konsol-rota-taramasi.mjs` — her rota **üç boyda**
(1440×900, 390×844, 390×667) ve **iki temada**, aynı veriyle
(PGlite önizlemesi, `ARVOOS_ONIZLEME_FDA=1`).

| Ölçüt | Ne ölçülüyor |
| --- | --- |
| Erişim | İlk kayda ya da ana eyleme ulaşmak için gereken kaydırma. Neyin ölçüldüğü çıktıya yazılıyor. |
| Açılır menüler | Her `details.os-menu` açılıp paneli ekranın içinde mi diye bakılıyor. |
| Klavye odak sırası | Tab'la ilk yirmi durak; bir ekran boyundan büyük geri sıçrama, görsel sırayla DOM sırasının ayrıştığı yer. |
| Kabuk | Başlık, yatay taşma, ekranda ham hata metni. |

### Ölçüm aracında kapatılan iki kör nokta

İlk tarama `/panel/notifications`'ı "ekranda hata metni" diye
işaretledi. Hata üründe değildi: önizlemenin **rpc zinciri** düz bir
nesneydi, `range` orada tanımlı olmadığı için sayfa hata ekranına
düşüyordu. Aynı zincirde `select/eq/order` hiçbir şey yapmayan boş
işlemlerdi — yani önizleme üretimden **başka bir sırada** ya da fazla
satırla çizip doğru görünüyordu. İkisi de kapatıldı
(`scripts/onizleme/postgrest.ts`).

Hedef ölçütü de bir ekranı kaçırıyordu: Ürünler kendi tablo sınıfını
(`.url-tablo`) kullandığı için hedefi "—" çıkmıştı. Genel bir tablo
satırı yedeği eklendi.

## Taban (main · 914f76da)

Kaydırma = ilk kayda/ana eyleme ulaşmak için gereken piksel; aralık
altı kombinasyonun en düşüğü–en yükseği (en yüksek hep 390×667).

| # | Rota | Hedef | Kaydırma | Kusur | Karar |
| --- | --- | --- | --- | --- | --- |
| 1 | `/panel` | ilk tablo satırı | 0 | — | kabul |
| 2 | `/panel/platform` | ilk liste satırı | 0 | — | kabul (yönlendirme) |
| 3 | `/panel/platform/musteriler` | ilk liste satırı | 0 | — | kabul (#341) |
| 4 | `…/musteriler/[id]` | ilk kart | 0 | — | kabul |
| 5 | `…/kullanicilar` | ilk liste satırı | 0–49 | — | **işlenecek** |
| 6 | `…/subscribers` | ilk tablo satırı | 0–63 | — | **işlenecek** |
| 7 | `…/duyuru` | ilk kart | 0–324 | — | **işlenecek** |
| 8 | `…/rapor` | ilk kart | 0 | — | kabul |
| 9 | `…/tahsilat` | ilk tablo satırı | 0–29 | — | kabul |
| 10 | `…/payments` | ilk liste satırı | 0 | yatay taşma 3px | **işlenecek** |
| 11 | `…/billing` | ilk tablo satırı | 0–278 | — | **işlenecek** |
| 12 | `…/yenilemeler` | ilk tablo satırı | 0–138 | odak 680px geri | **işlenecek** |
| 13 | `…/sozlesmeler` | ilk liste satırı | 0 | — | kabul |
| 14 | `…/destek` | ilk liste satırı | 0 | — | kabul (#340) |
| 15 | `…/destek/[id]` | birincil eylem | 0 | — | kabul |
| 16 | `…/destek/hazir` | ilk kart | 0 | — | kabul |
| 17 | `…/urunler` | ilk tablo satırı | 0 | — | kabul |
| 18 | `…/urunler?gorunum=moduller` | ilk tablo satırı | 0–164 | odak 820px geri | **işlenecek** |
| 19 | `…/urunler/[urun]` | ilk kart | 0–504 | — | **işlenecek** |
| 20 | `…/moduller` | ilk tablo satırı | 0–164 | odak 820px geri | **işlenecek** (18 ile aynı bileşen) |
| 21 | `…/fiyatlar?urun=ek` | ilk tablo satırı | 0–217 | — | **işlenecek** |
| 22 | `…/fiyatlar?gorunum=karsilastirma` | ilk tablo satırı | 0–189 | — | **işlenecek** |
| 23 | `…/fiyatlar` | ilk tablo satırı | 0 | — | kabul (yönlendirme) |
| 24 | `…/saglik` | ilk tablo satırı | 16–914 | — | **işlenecek** |
| 25 | `…/saglik/is` | birincil eylem | 0 | — | kabul |
| 26 | `…/kurulumlar` | birincil eylem | 0 | — | **işlenecek** (ölçüm notu aşağıda) |
| 27 | `…/ayarlar` | ilk tablo satırı | 0 | — | kabul (#340) |
| 28 | `…/ara?q=` | ilk kart | 0 | — | kabul |
| 29 | `/panel/notifications` | ilk kart | 0 | — | kabul (hata ölçüm aracındaydı) |
| 30 | `/panel/kilavuz` | ilk kart | 0 | — | kabul |

**Kurulumlar'ın ölçüm notu:** varsayılan sekmede ("Yeni istek")
önizleme verisinde satır yok, bu yüzden hedef ilk kayıt değil
başlıktaki birincil eyleme düştü ve 0 çıktı. Boş bir sekme "erişim
iyi" demek değil; ekran yine de işleniyor.

## Rota başına kayıt

Her işlenen ekran için **önceki eylem → yeni konum**; dokunulmayan
ekranlarda kabul satırı.

### 1. tur · Kullanıcılar, Kurulumlar, Abonelikler, Sistem sağlığı

Dördü de aynı kalıba geçti: başlık satırı **liste sütununun içinde**,
altında ortak araç çubuğu ve altı çizili sekme rayı, sağda panel.

#### `/panel/platform/kullanicilar`

| Önceki eylem / bilgi | Yeni konum |
| --- | --- |
| Özet şeridi: Aktif · Pasif · Davet sayıları | Sekme rayı (zaten oradaydı) ve sağdaki İstatistikler kartı |
| Özet şeridi: "Kişi" kutusu + "N bireysel" | İstatistikler kartında yeni kutu |
| Başlık altı cümlesi (4 sayı) | Aynı sayılar rayda ve kartta; cümle kaldırıldı |
| "Müşteriler" düğmesi | Başlığın üstündeki MÜŞTERİLER etiketi (aynı hedef) |
| — | **Yeni:** İstatistikler düğmesi (`?ozet=1`) — kayıt seçiliyken karta dönüş yolu yoktu |

Kaydırma 390×667: **49 → 0 px**. `evre`, `ara`, `secili` süzgeçleri ve
davet tablosunun yetki kuralı değişmedi.

#### `/panel/platform/kurulumlar`

| Önceki eylem / bilgi | Yeni konum |
| --- | --- |
| Şerit: üç aşama sayısı | Sekme rayı ve İstatistikler kartı (ikisinde de vardı) |
| Şerit: "Ücreti girilmemiş" | İstatistikler kartı (zaten vardı) |
| Şerit: bekleyen isteklerin sözleşme tutarı | "Yeni kurulum" kutusunun alt satırı |
| Şerit: "N hatada ya da davet gitmedi" | "Kurulumu devam eden" kutusunun alt satırı, uyarı tonunda |
| Başlık altı tanıtım cümlesi | Kaldırıldı (ekranın kendisini anlatıyordu) |
| "Yeni müşteri" sihirbazı | Aynı yerde, liste sütununun başlık satırında |

Erişim zaten iyiydi (dolu sekmede 0–3 px) ve öyle kaldı; buradaki iş
tutarlılıktı. Düzen `talep-izgara`dan `kl-duzen`e geçti.

#### `/panel/platform/billing`

| Önceki eylem / bilgi | Yeni konum |
| --- | --- |
| Şerit: Beklenen aylık | İstatistikler kartı (zaten vardı; grup içi değer alt satıra eklendi) |
| Şerit: Bu ay tahsil edilen + tüm zamanlar | İstatistikler kartında **iki kutu**, tahsilat bağlantısıyla |
| Şerit: Aktif abonelik · Ödemesi gecikmiş | Kartın "Duruma göre" kırılımı (zaten vardı) |
| "Abonelikler / Yenileme takvimi" çubuğu | Görünüm rayı (liste sütununda) |
| Liste içindeki "Ödeme sorunları / Dönem sonu yaklaşanlar" rayı | Aynı görünüm rayı — dördü de başka bir LİSTE açıyor |
| Durum süzgeci (hepsi/aktif/deneme/gecikmiş/ücretsiz/kapalı) | Yerinde: listeyi değiştirmiyor, daraltıyor |
| Başlık altı cümlesi (3 sayı) | Kaldırıldı |

Kaydırma 390×667: **278 → 0 px**. `durum`, `bolum`, `gorunum`, `filtre`
süzgeçleri ve "Sözleşme onayları" bağlantısı korundu.

#### `/panel/platform/saglik`

| Önceki eylem / bilgi | Yeni konum |
| --- | --- |
| Yedi kutuluk şerit: "Açık sorun" toplamı | Başlığın altında tek satır durum |
| Şerit: Zamanlanmış iş ve Köprü oranları | Sağdaki "Sorun özeti" listesinin ilk iki satırı |
| Şerit: Kota · Kurulum · Ödeme · Platform ayarı | Aynı listede zaten vardı |
| Şerit: "N kurulum sürüyor" | "Kurulum hatası" satırının alt yazısı |
| "Her şey yolunda" ayrı notu | Aynı tek satır duruma katıldı |
| Yenile · Kurulumlar düğmeleri | Liste sütununun başlık satırı |

Kaydırma 390×667, **tabanla aynı hedefe göre** (ilk tablo satırı):
914 → 541 px. O hedef bu ekran için yanlış — ilk kayıt listenin
üstündeki teşhis kartı; doğru hedefle **0–93 px**. Kalan 541 pikselin
tamamı iki teşhis kartı (her biri 339 px).

**Yan etki:** sekiz sekmeli ray liste sütununa sığmayıp sayfayı 264 px
taşırıyordu. `kl-sekme` artık taşınca kendi içinde kayıyor — bu
düzeltme bütün konsol raylarını ilgilendiriyor.
