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
ekranlarda kabul satırı. Tur ilerledikçe doldurulur.
