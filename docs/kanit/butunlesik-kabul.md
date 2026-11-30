# Bütünleşik kabul — Yönetim Merkezi

**Test edilen uygulama kodu:** `a593700c` (PR #343, taslak)
**CI:** Kontrol #1879 → **success**
(https://github.com/buraker1903be-star/ArvoOS/actions/runs/46435416274)

Bu kaydın commit'i a593700c'den sonra geliyor; aradaki fark YALNIZCA kabul
betiği ve kanıt dosyaları (`docs/kanit/`, `scripts/`), uygulama kodu birebir
aynı — PR açıklamasında `git diff` ile gösteriliyor.
**Ortam:** izole önizleme (`ARVOOS_ONIZLEME_DB=1`, PGlite + canlı şema, port 3126),
e-posta **sahte sağlayıcıyla** (`scripts/sahte-posta.mjs`, `RESEND_API_URL`).
Gerçek müşteriye e-posta gönderilmedi, üretime dağıtım ve birleştirme yapılmadı.

Oturumlar ayrı koşuldu:

| Oturum | Nasıl açıldı |
| --- | --- |
| Finans yetkilisi (tam yetki) | varsayılan önizleme |
| Teknik rol (finans kapalı) | `ARVOOS_ONIZLEME_KISITLI=1` |
| Teknik rol (sistem kapalı) | `ARVOOS_ONIZLEME_KISITLI=musteriler,destek,urunler,finans` |

---

## 1 · Navigasyon, profil ve müşteri çekmecesi

| Ölçüm | Kapsam | Sonuç |
| --- | --- | --- |
| Rota taraması | 38 rota × 3 boy × 2 tema (erişim kaydırması, açılır liste sığması, odak sırası, kesilen/bitişik tutar, çakışan komşu) | **PASS** — kusur yok |
| Profil bloğu | 4 boy × 2 tema (1440/1024/390×844/390×667) | **PASS** — geniş / ray / gizli üç hâli de doğru |
| Müşteri çekmecesi (finans yetkilisi) | dört sekme, süzgeç + kaydırma (120→120), klavye + Esc, geri/ileri/yenileme/doğrudan bağlantı, tam sayfa | **PASS** |
| Müşteri çekmecesi (teknik rol) | aynı dizi, üç sekme (Ödemeler yok), kaydırma 120→120 | **PASS** |
| Kalan AI kredisi | köprü kapalı → `—` | **PASS** (köprü kapalı hâli). "Gerçek sıfır" ve "Sınırsız" hâlleri önizlemede üretilemiyor (ArvoLab köprüsü yok); onları `tests/unit` → `krediDurumu` sabitliyor. |

Görseller: `docs/kanit/musteri-cekmecesi/` (açık/koyu × 1440×900 / 390×844 / 390×667),
`docs/kanit/bakim/` (açık/koyu × masaüstü/mobil).

**Ölçüm düzeltmesi:** çekmece betiği süzgeç olarak `sira=gelir` kullanıyordu.
Teknik rolde bu sıralama YOK ve sayfa onu adresten düşürüyor (lisans
ücretinden türeyen sıralama finans verisi), bu yüzden betik dört kusur
bildiriyordu — ekran hatası değil, ölçüm hatası. Teknik rol artık role açık
bir sıralamayla (`yeni`) ölçülüyor.

## 2 · Fiyat görünürlüğü: iki oturumun karşılaştırması

Aynı kayıt (Akademi Yayıncılık), aynı altı yüzey. "ekran" = görünen metin,
"kaynak" = HTML'in tamamı (RSC yükü dahil) — ekranda gizlenip istemciye
gönderilen alan da sızıntıdır.

| Yüzey | Finans yetkilisi | Teknik rol |
| --- | --- | --- |
| Müşteri listesi | ekran 2 / kaynak 5 tutar | **0 / 0** |
| Çekmece · Bilgiler | 2 / 4 | **0 / 0** |
| Çekmece · Ürünler ve Lisans | 2 / 4 | **0 / 0** |
| Tam kart · Bilgiler | 2 / 2 | **0 / 0** |
| Tam kart · Ürünler ve Lisans | 3 / 3 | **0 / 0** |
| Konsol araması | Proformalar kartı **var** | Proformalar kartı **yok** |
| CSV dışa aktarma | `Aylık (KDV dahil)` sütunu + ₺4.500,00 · 119,00 USD · ₺4.990,00 · 29,00 USD | sütun **yok**, tutar **yok** |
| "Gelire göre" sıralama | var | yok |
| Ücret alanını doğrudan gönderme | 450000 → **100** (yazdı) | 450000 → **450000** (yazmadı; form kutusu da yok) |
| Paket adı / lisans durumu / kalan kredi | görünür | **görünür** |

**PASS.** Yetkili tarafın ölçülmesi, yetkisiz taraftaki "0 tutar" cümlesinin
kör olmadığının kanıtı: aynı betik aynı yüzeylerde tutarları buluyor.

## 3 · Belge zinciri ve yinelenen ödeme

| Ölçüm | Nasıl | Sonuç |
| --- | --- | --- |
| Ödeme onayı → lisans dönemi uzadı | arayüzden (`konsol-islem-kabulu`), yenilemeden sonra da kalıcı | **PASS** |
| Tutar uyuşmazlığı uyarısı onaydan önce okunuyor, ret kalıcı | arayüzden | **PASS** |
| Yetkisiz hesap: ekran kapalı, karar formu yok, kayıt değişmedi | arayüzden | **PASS** |
| Dekont: yetkilide bağlantı var (1), yetkisizde yok (0) | arayüzden | **PASS** |
| Proforma ödeme öncesi oluşuyor, cari ekstreye borç yazmıyor | `tests/db/belge-zinciri` | **PASS** |
| Doğrulanmış ödeme: tek makbuz, tek dönem uzaması | `tests/db/belge-zinciri` | **PASS** |
| Nihai fatura ilgili tahsilata bağlı | `tests/db/belge-zinciri` | **PASS** |
| **Yinelenen** ödeme bildirimi (sıralı) | `tests/db/belge-zinciri` — ikincisi "recorded" demiyor, sayım değişmiyor | **PASS** |
| **Eşzamanlı** iki ödeme bildirimi | `tests/pg` (iki gerçek psql oturumu) — tek tahsilat satırı | **PASS** |
| Kurumsal belge: yalnızca yetkili hesap | gerçek köprü ucu (`/api/bridge/subscription`): yetkili **200** (proformalar+ödemeler döndü), başka kurumun kullanıcısı **403**, kimliksiz **400**, yanlış köprü anahtarı **401**; ayrıca `tests/db` RLS (kendi kurumu 1 satır, yabancı 0) | **PASS** |
| Bireysel belge: yalnızca abonenin kendisi | köprü ucu `billing`, iki abonenin de ödemesi varken (`ARVOOS_ONIZLEME_BIREYSEL_BELGE=1`) | **PASS** — Ayşe yalnızca kendi ödemesini görüyor (49900, `BIREYSEL-AYSE-1`), Mehmet yalnızca kendininkini (2900, `BIREYSEL-MEHMET-1`), Mehmet ArvoLab ürününü sorunca **boş**, kayıtsız kimlik **boş** |

## 4 · Planlı bakım

| # | Senaryo | Sonuç |
| --- | --- | --- |
| 1 | ArvoLab'a özel hedefleme | **PASS** — alıcı hedef üründen (1 kurum), hedef dışı 1 kurum almadı; ArvoLab bireysel abonesi aldı, ArvoARC abonesi almadı |
| 2 | Çoklu ürün + ortak alıcı | **PASS** — ortak kurum panel bildirimini 1 kez aldı, 3 adresin her birine bir posta |
| 3 | Geçersiz saat aralığı | **PASS** — sunucu reddetti, bildirim: "Bitiş, başlangıçtan sonra olmalı." |
| 4 | Kanal hatası | **PASS** — panel 1 tamam / 0 hata, e-posta 1 tamam / 1 hata, ekran "Kısmen gitti" |
| 5 | Yeniden deneme | **PASS** — e-posta 2 tamam / 0 hata, başarılı alıcıya ikinci posta yok |
| 6 | Çift tıklama (aynı istek anahtarı) | **PASS** — ikinci duyuru yok, ikinci gönderim satırı yok, posta çıkmadı |
| 7 | Doğrudan sunucu çağrısı (yetkili) | **PASS** — yazdı; yetkisiz ölçümünün kör olmadığının kanıtı |
| — | Yetkisiz yayımlama (sistem kapalı) | **PASS** — form çizilmedi, "bulunamadı" ekranı, doğrudan çağrı yazmadı (0 → 0) |
| — | **Eşzamanlı** e-posta yeniden denemesi | **PASS** — `tests/pg`: iki oturumdan biri alıcıyı alıyor, ikincisi kilitte bekleyip eli boş dönüyor; bayat satır yine denenebiliyor; fonksiyon anon/authenticated'a kapalı |

**Kör deneme** (`--kor-deneme`): 6. senaryoda tekilleştirme devre dışı
bırakılınca ölçüm **düştü** (2 duyuru, 2 fazla posta) — denetim görüyor.

## 5 · Otomatik sınamalar (a593700c)

| Süit | Sonuç |
| --- | --- |
| `tests/unit` | 1897 / 1897 |
| `tests/db` | 720 / 720 |
| `tests/pg` | 16 / 16 (atlanan yok) |
| CI "Kontrol" #1879 | success |

## Özet

**PASS: 30 · FAIL: 0 · DOĞRULANAMADI: 0**

### İlk turda DOĞRULANAMADI olan madde ve nasıl kapatıldı

Bireysel belge erişimi ilk ölçümde **DOĞRULANAMADI** idi: köprü ucu üç kimlikte
de boş dönüyordu, çünkü varsayılan önizleme tohumunda hiç bireysel ödeme yok.
"Yalıtıldı" ile "herkese boş" aynı görünüyordu — yani ölçüm bir şey
söylemiyordu. İsteğe bağlı bir tohum anahtarı eklendi
(`ARVOOS_ONIZLEME_BIREYSEL_BELGE=1`, uzun tutar ve FDA tohumlarıyla aynı
kalıp; varsayılan tohum değişmedi, böylece yukarıdaki ölçülmüş sayılar
etkilenmiyor) ve İKİ abonenin de ödemesi tohumlandı: tek taraflı bir tohumda
"boş döndü" cevabı yine veri yokluğu olabilirdi.

**Not:** aboneler `external_user_id`'yi `gen_random_uuid()` ile alıyor ve
önizleme veritabanı her sunucu başlangıcında yeniden kuruluyor — kimlikleri
koşan örnekten okuyun, önceki koşudan taşımayın (ilk denemede böyle yapıldı
ve dört çağrı da boş döndü).

---

## Yerel kabul turu (30.11.2026, dal ucu `d7e753b9`)

Devir notundaki "sıradaki iş" — `docs/onizleme-test-oturumlari.md`'deki üç
akış — yerelde, bu kez **test oturumu çerezi** yoluyla koşuldu
(`ARVOOS_ONIZLEME_TEST_OTURUMLARI=1` + `/onizleme-oturum?kullanici=…`).
Bulut turu teknik rolü ortam değişkeniyle kuruyordu
(`ARVOOS_ONIZLEME_KISITLI=1`); yani bu tur aynı kuralı **başka bir
mekanizmadan** doğruluyor. Uygulama kodu `165b040d` ile birebir aynı
(`git diff 165b040d..d7e753b9 -- app lib supabase scripts` boş).

| Ölçüm | Nasıl | Sonuç |
| --- | --- | --- |
| Çekmece dört sekme, adres `&secili=…&pencere=…` | arayüzden | **PASS** |
| Esc çekmeceyi kapatır, `?sira=gelir&filtre=1` kalır | arayüzden | **PASS** |
| Liste kaydırma konumu korunur | `.kl-liste-govde` scrollTop 180 → 180 | **PASS** |
| F5 açık sekmeyi korur | `aria-current="page"` Ödemeler'de | **PASS** |
| Doğrudan adres tam kartı açar | `/musteriler/<id>` | **PASS** |
| Teknik rolde tutar ekranda ve KAYNAKTA yok | `RSC: 1` yükünde `4.500` aranarak | **PASS** |
| Teknik rolde "Gelire göre" ve "Beklenen aylık" yok | arayüzden | **PASS** |
| `?pencere=odemeler` elle yazılınca | sekme yok + "Ödemeler bölümü Finans yetkisi gerektiriyor; Bilgiler sekmesi açıldı." | **PASS** |
| CSV başlıkları | finans: `…;Durum;Aylık (KDV dahil);Yenileme;Kayıt` · teknik: `…;Durum;Yenileme;Kayıt` | **PASS** |
| Bakım duyurusu ArvoLab'a | rozet Planlandı, Panel bildirimi 1 gitti, E-posta 2 gitti (ayrı kanallar), süzgeç `Tümü 1 · ArvoLab 1` | **PASS** |
| Postanın gerçek alıcıları | sahte sağlayıcı kütüğü: `uye@akademi.test`, `ayse@ornek.test` — `yetkisiz@ornek.test` ve `mehmet@ornek.test` YOK | **PASS** |
| Geçersiz aralık | "Bitiş, başlangıçtan sonra olmalı." + geçmişte yeni kayıt yok | **PASS** |
| Kanal hatası ve yeniden deneme | E-posta "Kısmen gitti · 1 gitti · 1 düştü" → yeniden denemede **yalnızca** `uye@akademi.test`; panel kanalı "Tamamlandı" kaldı | **PASS** |
| Çift tıklama | tek duyuru, o duyuru için toplam 2 posta (4 değil) | **PASS** |

**Ölçülemeyen:** kaydırma konumu varsayılan tohumdaki **beş** müşteriyle
1440×900'de hiç kaymıyor; ölçüm için pencere 1440×560'a indirildi. Daha
kalabalık bir liste bu adımı gerçek koşulda sınamıyor.

**Düzeltildi:** `onizleme-test-oturumlari.md` finans yetkilisinin
"satırlarda aylık tutar" göreceğini yazıyordu. 29.11.2026'daki onaylı
tasarım panosu o sütunu kaldırdı; tutar şeritte, çekmecede ve CSV'de.
Kabulü yapan kişi olmayan bir sütunu arayacaktı.

### Görsel kanıt — 390 px açık tema, müşteri çekmecesi · Kullanıcılar

![Telefonda (390 px, açık tema) Akademi Yayıncılık çekmecesi: Listeye dön bağlantısı, başlık ve müşteri türü, aktif Kullanıcılar sekmesi, kullanıcı satırı (ad, rol, durum) ve Müşteri kartını aç düğmesi](goruntuler/390-acik-musteri-cekmecesi-kullanicilar.jpg)

İzole önizlemeden (`ARVOOS_ONIZLEME_DB=1`, PGlite + canlı şema, port 3126),
dal ucu `ec04b89f` ile alındı. Kare, çekmecenin geçişi BİTTİKTEN sonra
çekildi: `document.getAnimations()` ile beklendi ve karedeki yedi öğenin
yedisi de `opacity: 1` ölçüldü — Listeye dön, başlık, müşteri türü, aktif
sekme, ad, rol, durum.

Üst çubuktaki şerit (`nav-progress`) DOM'da kalıyor ve parıltı keyframe'i
sonsuz dönüyor; `opacity: 0` olduğu için kareye girmiyor. "Animasyon
bitti mi" sorusu bu yüzden çalışan animasyon sayısıyla değil, çekmecenin
kendi öğelerinin görünürlüğüyle yanıtlandı.

Kullanıcı satırında ad yerine e-posta yazıyor: bu hesabın `profiles`,
personel ve auth üstverisinde adı yok ve çekmece böyle hâllerde
e-postayı başlık yapıyor (`cekmece.tsx`; "Adı kayıtlı değil" yazan üç
satır arasında kimin kim olduğu ayırt edilemiyordu).
