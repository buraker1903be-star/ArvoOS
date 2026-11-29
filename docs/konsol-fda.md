# Finans · Destek · Ayarlar — envanter ve yeni yerleşim

29.11.2026. Önce **ne var** (eylem, filtre, durum, erişim yolu), sonra
**nereye gidiyor**. "Kalkıyor" yazan tek bir satır yok: taşınan her
öğenin yeni bir adresi var.

## Ölçülmüş taban (önce)

Telefonda içerik 72 px'te başlıyor; dock 781'de. "Hedef" ilk kayıt ya
da ekranın birincil eylemi.

| Ekran | başlık | özet şeridi | araya giren | hedefin üstü | 390×667 kaydırma | 390×844 kaydırma |
| --- | --- | --- | --- | --- | --- | --- |
| Tahsilatlar | 149 | 158 · 4 kutu | **aylık grafik 400 px** | **798** | **275 px** | **98 px** |
| Ödeme onayları | 149 | 191 · 4 kutu | — | 526 | 0 | 0 |
| Sözleşme onayları | 149 | 175 · 4 kutu | — | 428 | 0 | 0 |
| Destek | 169 | **265 · 6 kutu** | — | 619 | **79 px** | 0 |
| Ayarlar | 149 | 158 · 4 kutu | — | 527 | 0 | 0 |

İki ekranda liste katlanmanın altında: Tahsilatlar (grafik listeyi 843
pikseline itiyor) ve Destek (altı kutuluk şerit).

---

## 1. Finans

### 1a. Tahsilatlar · `/panel/platform/tahsilat`

| # | Öğe | Tür | Bugün | Yeni yeri |
| --- | --- | --- | --- | --- |
| T1 | Kanal sekmeleri (Tümü/Havale/Kart/Bireysel) | filtre | araç satırı, adreste `?kanal=` | **aynı** |
| T2 | Öteki kanallar (Faturalar, Proformalar, Kartla ve otomatik, Banka hesapları) | erişim | "⋯" menüsü | **aynı** |
| T3 | Ödeme onayları · Abonelikler | erişim | "⋯" menüsü | **aynı** |
| T4 | Yeni proforma / Yeni banka hesabı | eylem | başlık satırı, kanala göre | **aynı** |
| T5 | Bu ay tahsil edilen | özet | şerit | **şeritte kalıyor, TRY/USD ayrı satırda** |
| T6 | Tüm zamanlar | özet | şerit | **şeritte kalıyor, TRY/USD ayrı satırda** |
| T7 | Onay bekleyen havale (sayı + tutar, → Ödeme onayları) | özet + erişim | şerit kutusu | **bekleyen iş satırı** — tek satır, her zaman görünür |
| T8 | İşlenemeyen kart ödemesi (→ payments#karsiliksiz) | özet + erişim | şerit kutusu | **bekleyen iş satırı** (aynı satır) |
| T9 | Aylık tahsilat grafiği (Son 12 ay) | görünüm | şeridin altında, 400 px | **listenin ALTINDA** (telefonda); geniş ekranda yeri değişmiyor |
| T10 | Tanınmayan para birimi uyarısı | durum | kartın başında | **aynı** |
| T11 | Proforma eşle / iptal, fatura yükle, banka hesabı düzenle/durum | eylem | ilgili kanal sekmesi | **aynı** |

**T7 + T8 neden şeritten çıkıyor:** ikisi de *Ödeme onayları* ekranının
kendi sayıları; orada hem şeritte hem sekmede yazıyorlar. Burada üçüncü
kez görünüyorlardı. Yeni yerleri daha görünür: şerit kutusu değil,
listenin hemen üstünde bir **bekleyen iş satırı** — "Onay bekleyen 2 ·
İşlenemeyen 0 → Ödeme onayları".

**T9 neden taşınıyor:** grafik telefonda 400 px ve listeyle kullanıcı
arasında duruyor. Tahsilat listesi 843 pikselinde başlıyor; ekran 844.

### 1b. Ödeme onayları · `/panel/platform/payments`

| # | Öğe | Tür | Bugün | Yeni yeri |
| --- | --- | --- | --- | --- |
| O1 | Durum sekmeleri (Tümü/Bekleyen/Karşılıksız/Sonuçlanan) + sayılar | filtre | araç satırı, adreste `?suzgec=` | **aynı** |
| O2 | İnceleme bekliyor (sayı + tutar) | özet | şerit | **şeritte kalıyor** (karar sayısı), tutar TRY/USD ayrı |
| O3 | Onaylanan (tutar) | özet | şerit | **şeritte kalıyor**, TRY/USD ayrı |
| O4 | Reddedilen (sayı) | özet | şerit | **İstatistikler paneli** (zaten orada da var) |
| O5 | Karşılıksız (sayı) | özet | şerit | **sekme** — sayı zaten sekmede |
| O6 | Tutar, para birimi, referans | karar bilgisi | panelde, karar formunun üstünde | **aynı** (kural) |
| O7 | Dekont | karar bilgisi | panelde, karar formunun üstünde | **aynı** (kural) |
| O8 | Fark uyarıları (`havaleUyariBasligi`) | karar bilgisi | panelde, karar formunun üstünde | **aynı** (kural) |
| O9 | Onayla / Reddet (`reviewBankTransferPayment`) | eylem | panel | **aynı** — sunucu işlemi ve yetki değişmiyor |
| O10 | Müşteri kartı bağlantısı | erişim | panel altı | **aynı** |
| O11 | Süzgeç dışı kayıt uyarısı + "Süzgeci temizle" | durum | panel | **aynı** |
| O12 | Tahsilatlar bağlantısı | erişim | başlık satırı | **aynı** |

### 1c. Sözleşme onayları · `/panel/platform/sozlesmeler`

| # | Öğe | Tür | Bugün | Yeni yeri |
| --- | --- | --- | --- | --- |
| S1 | Onay bekliyor (sayı) | özet | şerit | **şeritte kalıyor** |
| S2 | Bekleyen tutar | özet | şerit | **şeritte kalıyor**, TRY/USD ayrı |
| S3 | Onaylandı (sayı) | özet | şerit | **İstatistikler paneli** |
| S4 | Reddedildi (sayı) | özet | şerit | **İstatistikler paneli** |
| S5 | Liste (Müşteri/Sözleşme/Tutar/Durum) ve seçim (`?secili=`) | filtre/erişim | liste–panel | **aynı** |
| S6 | Kiracı seçimi + Onayla (modül açar) | eylem | istek kartı | **aynı** — kural ve onay penceresi değişmiyor |
| S7 | Sebep + Reddet (sebep zorunlu) | eylem | istek kartı | **aynı** |
| S8 | "Bu karar geri alınamaz" notu | durum | panel | **aynı** |
| S9 | Ödeme onayları · Abonelikler bağlantısı | erişim | başlık / kicker | **aynı** |

**Finans'ta dönem seçici YOK.** Üç ekranda da `kds-donem` ya da benzeri
bir dönem kontrolü bulunmuyor; tek dönem ifadesi aylık grafiğin sabit
"Son 12 ay · Türkiye takvimiyle" başlığı. Olmayan bir kontrolü
eklemiyorum; grafiğin dönem cümlesi görünür kalıyor (T9 taşınsa da
başlığıyla birlikte taşınıyor).

---

## 2. Destek · `/panel/platform/destek`

| # | Öğe | Tür | Bugün | Yeni yeri |
| --- | --- | --- | --- | --- |
| D1 | Kuyruk sekmeleri (Yanıt bekleyen / Müşteri bekleniyor / Kapananlar / Tümü) + sayılar | filtre | araç satırı, adreste `?durum=` | **aynı** |
| D2 | Yanıt bekleyen (sayı) | özet | şerit | **şeritte kalıyor** (sıra bizde olan iş) |
| D3 | 1 günü geçen | özet | şerit | **şeritte kalıyor** (geciken iş) |
| D4 | Acil / yüksek | özet | şerit | **İstatistikler paneli** |
| D5 | Müşteri bekleniyor | özet | şerit | **sekme** — sayı zaten sekmede |
| D6 | İlk yanıt (medyan) | özet | şerit | **İstatistikler paneli** |
| D7 | 24 saatte yanıt (%) | özet | şerit | **İstatistikler paneli** |
| D8 | Hazır yanıtlar | erişim | başlık satırı | **aynı** |
| D9 | Seçili görüşme (konu, kurum, kategori, öncelik, durum) | durum | sağ panel | **aynı** |
| D10 | Mesaj akışı | görünüm | sağ panel | **aynı** |
| D11 | Yanıt kutusu + hazır yanıt ekleme (`replySupportTicket`) | eylem | sağ panel | **aynı** |
| D12 | Durum değiştirme (`updateSupportTicketStatus`) | eylem | sağ panel | **aynı** |
| D13 | Kurum kartı bağlantısı | erişim | panel | **aynı** |
| D14 | `/panel/platform/destek/[id]` paylaşılabilir adres | erişim | ayrı rota, aynı bileşen | **aynı** |
| D15 | Listeye dönüşte kaydırma konumu (`KonsolListeKaydirma`) | durum | var | **aynı** — telefonda ölçülerek doğrulanıyor |

**Yinelenen başlık:** ekran "DESTEK" üst etiketi + "Destek talepleri"
başlığı + iki cümlelik açıklama taşıyor (169 px). Açıklama kuyruğun
nasıl çalıştığını anlatıyor; her gün bakan kurucu için ekranın beşte
biri. Açıklama kısalıyor, kural metni sekmenin boş durumunda kalıyor.

---

## 3. Ayarlar · `/panel/platform/ayarlar`

| # | Öğe | Tür | Bugün | Yeni yeri |
| --- | --- | --- | --- | --- |
| A1 | Bölüm sekmeleri (Kurucu yetkileri / Bağlantılar ve sırlar / İşlem kayıtları) | filtre | araç satırı, adreste `?bolum=` | **aynı — tek gezinme** |
| A2 | Kurucu (sayı, → yetkiler) | özet + erişim | şerit kutusu | **sekme** (aynı hedef, aynı sayı) |
| A3 | Entegrasyon (bağlı/toplam, → baglantilar) | özet + erişim | şerit kutusu | **bölümün kendi başlığı** |
| A4 | Sunucu sırları (tanımlı/toplam, → baglantilar) | özet + erişim | şerit kutusu | **bölümün kendi başlığı** |
| A5 | İşlem kaydı (sayı, → kayitlar) | özet + erişim | şerit kutusu | **sekme** |
| A6 | Kurucu listesi ve konsol durumu | durum | tablo | **aynı** |
| A7 | "Yetkiyi değiştir" + alan seçimi + Kaydet (`kurucuAlanlariniKaydet`) | eylem | tablo hücresinde `<details>` | **bölümün kendi eylem satırı** — kaydet bölümle hizalı |
| A8 | Kapsam okunamadı uyarısı | doğrulama | bölüm başında | **aynı** |
| A9 | Yetki kuralı notu | durum | bölüm sonunda | **aynı** |
| A10 | Entegrasyon/sır durumları ve bedelleri | durum | tablo | **aynı, başlıklı** |
| A11 | İşlem kayıtları | durum | tablo | **aynı, başlıklı** |
| A12 | Sistem sağlığı bağlantısı | erişim | başlık satırı | **aynı** |

**Şerit neden kalkıyor:** dört kutunun dördü de sekmelere giden
bağlantı. Aynı gezinme iki kere, biri 158 piksel. Sayılar bölüm
başlıklarına ve sekmelere taşınıyor; hiçbir sayı kaybolmuyor.

**A7 bugün telefonda ÖLÇÜLEMEDİ:** önizleme tohumunda tek kurucu var ve
kural gereği kimse kendi yetkisini değiştiremiyor, bu yüzden form hiç
çizilmiyor. Tohuma ikinci kurucu eklenip ölçülecek.

---

## Değişmeyenler

Onay ve ret kuralları, sunucu işlemleri ve yetki kontrolleri; destek
yazma işlemleri (kiracı paneliyle ORTAK `support/actions`); Ayarlar'ın
yetki kuralı (yalnızca tam yetkili kurucu, kendisi hariç). Bu turda
hiçbir sunucu işlemi, RLS politikası ya da yetki kararı değişmiyor.

---

## Sonuç — ölçülmüş (29.11.2026)

Önce = `dab8abc5`. **Aynı tohum iki tarafta da:**
`ARVOOS_ONIZLEME_UZUN_TUTAR=1 ARVOOS_ONIZLEME_FDA=1`. Tohum bu dalın
parçası olduğu için eski ağaca kopyalandı — ölçümün tek değişkeni
ürün kodu. `node scripts/fda-olcum.mjs`.

| Ekran | hedefin üstü | 390×667 kaydırma | 390×844 kaydırma |
| --- | --- | --- | --- |
| Tahsilatlar | 1377 → **548** (−829) | 858 → **29** | 681 → **0** |
| Ödeme onayları | 550 → **456** (−94) | 9 → **0** | 0 → 0 |
| Sözleşme onayları | 428 → **374** (−54) | 0 → 0 | 0 → 0 |
| Destek | 619 → **356** (−263) | 79 → **0** | 0 → 0 |
| Ayarlar | 527 → **408** (−119) | 0 → 0 | 0 → 0 |

Beş ekranda da ilk kayda ya da birincil eyleme **390×844'te hiç
kaydırmadan** ulaşılıyor; 390×667'de yalnızca Tahsilatlar 29 piksel
istiyor (önce 858).

Şerit ve başlık boyları (390 px): Tahsilatlar 158 → 105, Ödeme
onayları 215 → 121, Sözleşme onayları 175 → 121, Destek 265 → 100 ve
başlık 169 → 70, Ayarlar 158 → **0**.

### Kabul

`node scripts/fda-kabulu.mjs` — **26 koruma**, 1440/390 × açık/koyu
dörtlüsünün hepsinde. Ölçülenler arasında: kanal/durum/kuyruk
süzgeçlerinin adres davranışı, "⋯" menüsündeki erişim yolları,
bekleyen iş satırının Ödeme onaylarına gitmesi, grafiğin telefonda
listenin ALTINDA geniş ekranda ÜSTÜNDE olması, **tutar/dekont/uyarının
karar düğmelerinden önce** gelmesi, onay ve ret düğmelerinin durması,
destek kuralının iki cümlesinin de yanıt kutusunda olması, Ayarlar'da
sekmelerin sayıyı taşıması ve Kaydet'in dokunulabilir olması.

`node scripts/destek-donus.mjs` — telefonda konuşmadan listeye
dönünce süzgeç ve kaydırma korunuyor: 390×667 ve 390×844'te
**240 → 240**, adres `?durum=tumu`. Betik liste KAYMADIYSA kusur
sayıyor; ilk sürümü yanlış kabı kaydırıyordu ve 0'ı 0'la
karşılaştırıp yeşil kalıyordu.

`node scripts/fda-yazma.mjs` — izole ortamda, her senaryodan önce
örnek veri sıfırlanarak: havale onayı (o kaydın KENDİSİ Sonuçlanan
sekmesine geçiyor ve Bekleyen'de kalmıyor), ret düğmesi ve not alanı,
destek yanıtı (metin konuşmaya işleniyor, talep "Müşteri
bekleniyor"a geçiyor). 1440 ve 390 px'te temiz.

### Düzeltilen kusurlar

1. **Ayarlar'ın kaydet formu telefonda hiç çizilmiyordu.** Form
   tablonun "Konsol" hücresindeydi ve telefonda satırlar
   `MobilSatir`'a dönüyor: 390 px'te açıcının yüksekliği ölçüldü,
   **sıfır**. Konsol yetkisi telefondan değiştirilemiyordu; hata da
   yoktu, düğme de yoktu. Form bölümün kendi eylem alanına taşındı
   (yetki kuralı değişmedi, sunucu yeniden doğruluyor).
2. **Sözleşme kuyruğunda iki para birimi toplanıyordu.** "Bekleyen
   tutar" bütün istekleri tek sayıya topluyor ve İLK bulduğu birimle
   yazıyordu. Tutar kuruş cinsinden doğru olduğu için sayı
   inandırıcı görünüyordu. Artık birim başına ayrı satır.

### Kareler

`docs/kanit/fda/` — 60 kare, ekran kadrajında.

---

## İstenen iki ek kontrol (29.11.2026)

### 1. Grafiğin yeni yeri: klavye odağı ve ekran okuyucu

`node scripts/tahsilat-odak.mjs` — hesaplanmış bir sıra değil, **gerçek
Tab tuşlarıyla** gezinti.

İlk düzeltme grafiği telefonda CSS `order` ile taşıyordu ve **ölçüm onu
reddetti**: `order` görsel sırayı değiştiriyor ama DOM sırasını
değiştirmiyor, yani odak ve okuma sırası ayrışıyordu.

| | önce (`dab8abc5`) | `order` ile | şimdi (DOM'da) |
| --- | --- | --- | --- |
| ana içerikteki Tab durağı | 55 / 57 | 43 | **12** |
| listeye kaçıncı durakta | **29.** | 29. | **4.** |
| blok sıçraması | 1 | 1 | **0** |

Grafikte **26 odaklanabilir öğe** var (her ay bir çubuk, bir de "Tablo
olarak göster"): klavye kullanıcısı listeyi ekranda hemen üstte
görüyor ama ona ulaşmak için 26 durak geçiyordu. Yani düzeltmenin
amacı olan "listeye çabuk ulaş", klavye ve ekran okuyucu kullanıcısı
için tam tersine dönüyordu.

Sıra artık DOM'da: görsel, okuma ve odak sırası üçü de aynı — ve iki
genişlikte de aynı, çünkü iki farklı sıra tutmanın tek yolu ya `order`
(ayrışma) ya da içeriği iki kez çizmek (ekran okuyucuya iki grafik)
olurdu.

**Ekran okuyucu:** liste `<section aria-label="Tahsilatlar">`, başlıklar
belge sırasında (H1 Tahsilatlar → H2 Aylık tahsilat · TRY → H2 · USD) ve
hepsi artan Y'de. Grafik listeden sonra okunuyor.

**Kalan, bu turun kusuru olmayan bir not:** her liste satırında eylem
düğmesi ("Fatura yükle") ad bağlantısından önce odaklanıyor — aynı
görsel satırda 8 piksellik fark. `dab8abc5`'te de böyleydi; betik
bunu "satır içi ters sıra" olarak ayrı sayıp bildiriyor.

**Yan çıktı — bulunan ve düzeltilen bir kırpılma:** grafik DOM'da
listenin altına alınınca liste kartının **38 piksele kırpıldığı**
görüldü. `liste-sayfa` sözleşmesi sayfayı görünür alana sabitliyor ve
kartı `flex:1 1 auto` ile kalana yerleştiriyor; 626 piksellik grafik
varken kalan 38 piksel kalıyordu. Kusur **bu turdan önce de vardı**
(`dab8abc5`: kart yine 38 piksel ama grafiğin altında, y=933 —
katlanmanın altında olduğu için göze çarpmıyor, ekranda görünen satır
sayısı sıfır). Grafiği olan liste sayfası artık kendi boyunda:
kart 38 → **248 px**, tablo 147 px, iki satır görünür.

### 2. Ayarlar: mobil yetki formu ve yetkisiz kullanıcı

`node scripts/fda-yetki-ret.mjs`, izole önizlemede, 390 ve 1440 px'te.

| Adım | Sonuç |
| --- | --- |
| Yetkili kurucu telefonda formu açıyor | form çizildi, sunucu işlemi bağlı |
| Tam yetki kaldırılıp Finans + Destek seçiliyor, Kaydet | — |
| **Sayfa yenileniyor** | kurucu **Kısıtlı**, alanlar **Finans, Destek** — kayıt kalıcı |
| Yetkisiz (kısıtlı) kurucu aynı sayfayı açıyor | düzenleme alanı ve form **çizilmiyor** (0 / 0) |
| Yetkisiz kullanıcı sunucu işlemini **doğrudan** çağırıyor (`tam=1`) | sunucu reddetti: *"Bu işlem için konsolda Sistem yetkisi gerekiyor."* |
| Kayıt yeniden okunuyor | **değişmedi**: hâlâ Kısıtlı · Finans, Destek |

Doğrudan çağrı, yetkili oturumdan alınan sunucu işlemi kimliğiyle ve
yetkisiz kullanıcının çereziyle gönderiliyor — paneldeki gizleme
yalnızca ekranı kapattığı için asıl sınav bu.

**Bir denetimim kördü ve değiştirildi:** ret kanıtı önce yanıt
GÖVDESİNDE `/yetki/` arıyordu; sayfanın her yerinde "Kurucu yetkileri"
geçtiği için yazma başarılı olsa bile geçerdi. Kanıt artık
`runPanelAction`'ın yazdığı `arvo_flash` çerezi ve kaydın
değişmemiş olması.

### 3. Ödeme reddi uçtan uca

Kabul raporu şimdiye kadar yalnızca ret düğmesinin ve not alanının
VARLIĞINI gösteriyordu. Ret tamamlandı:

| Adım | Sonuç |
| --- | --- |
| Bekleyen bildirim seçiliyor, sebep yazılıp Reddet | — |
| Sonuçlanan sekmesi | **o kaydın kendisi** orada, durumu **"Reddedildi"** |
| Bekleyen sekmesi | aynı bildirim **yok** |

1440 ve 390 px'te aynı sonuç.
