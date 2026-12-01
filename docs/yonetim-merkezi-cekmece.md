# Yönetim Merkezi · 2. dilim: müşteri dizini ve detay çekmecesi

Referans paketinin "Müşteri dizini ve detay çekmecesi" maddesi.
Birinci dilim: `docs/yonetim-merkezi-navigasyon.md`.

## Önce doğrulama: mevcut yapı yetiyor mu?

Evet — ve bu yüzden **intercepting route kullanılmadı.**

Depoda zaten şu vardı: satır seçimi adreste (`?secili=kurum:<id>`),
sağda `kl-panel`, `adres()` yardımcısı bütün süzgeçleri taşıyor,
`KonsolListeKaydirma` kaydırma konumunu `sessionStorage`da tutuyor ve
`KonsolPanelSekmeleri` adres tabanlı sekme çiziyor. Eksik olan tek şey
sekmelerin HEDEFİYDİ: üçü tam karta atlıyordu
(`${href}?pencere=kullanicilar` gibi) ve o an liste, arama, süzgeç ve
kaydırma konumu kayboluyordu.

Çözüm bir parametre: `?secili=…&pencere=…`. İçerik sunucuda çiziliyor,
liste aynı istekte yeniden geliyor, adresin geri kalanı değişmiyor.

Intercepting route (`(.)musteriler/[id]`) ancak **tam kartın kendisini**
liste üstünde bir kaplama olarak açmak isteseydik gerekirdi. Şartname
bunun tersini söylüyor: *"Doğrudan müşteri detay adresi tam sayfayı
açmaya devam etsin."* Yeni bir yönlendirme katmanı eklemeden karşılanan
bir ihtiyaç için o katmanı kurmak, iki ayrı render yolu ve iki ayrı
yetki yüzeyi demekti.

## Önceki eylem → yeni konum

| Önceki eylem | Yeni konum |
| --- | --- |
| Panelde yalnızca "Genel Bilgiler"; Kullanıcılar / Lisanslar / Geçmiş sekmeleri TAM KARTA atlıyor | Dört sekme çekmecenin içinde: **Bilgiler · Ürünler ve Lisans · Ödemeler · Hareketler** |
| Sekmeye basınca arama, süzgeç ve kaydırma konumu kayboluyor | Hepsi duruyor; adres yalnızca `pencere` ile uzuyor |
| Çekmeceyi kapatmak için kapat bağlantısına Tab'lamak gerekiyor | **Esc** kapatıyor (`KonsolPanelEsc`); geri tuşu geri açıyor |
| Kalan AI kredisi hiçbir müşteri ekranında yok | Lisans sekmesinde, **yalnızca açılan müşteri için**, ArvoLab köprüsünden |
| "Ödemeler ve proformalar" sekmesi finans yetkisi olmayan kurucuya da açık; ödeme sorgusu sekmeden bağımsız çalışıyor | Sekme çizilmiyor, doğrudan adres reddediliyor, **sorgu hiç kurulmuyor** |
| Müşteri kartının şeridinde "Toplam tahsilat" herkese görünüyor | Finans alanı kapalıyken kutu çizilmiyor |
| Hareketler çizelgesi proforma TUTARLARINI taşıyor | Finans kapalıyken proforma/fatura satırları okunmuyor ve ekran bunu yazıyor |
| "Müşteri kartını aç" hep Bilgiler'den açıyor | Açık sekmeyle aynı bölümden açıyor |

## Ölçümler (izole PGlite önizlemesi)

`scripts/musteri-cekmecesi-kabulu.mjs` — yedi başlık, ölçülmüş sonuç:

| Ölçüm | Sonuç |
| --- | --- |
| Dört sekme çekmecede açılıyor, liste yerinde kalıyor | ✓ (her sekmede 5 satırlık liste duruyor) |
| Süzgeç (`sira=gelir`, `filtre=1`) çekmece açılıp kapanınca | ✓ korunuyor |
| Liste kaydırma konumu | ✓ 120 px → 120 px |
| Klavye: satıra odak + Enter açıyor | ✓ |
| Esc kapatıyor; geri tuşu geri açıyor | ✓ |
| Arama kutusundayken Esc çekmeceyi kapatmıyor | ✓ |
| Geri / ileri / yenileme / doğrudan bağlantı | ✓ dördü de aynı sekmeyi veriyor |
| `/panel/platform/musteriler/<id>` hâlâ tam sayfa | ✓ (`main.musteri-karti`, liste gövdesi yok) |
| Kalan AI kredisi, köprü kapalıyken | ✓ "— · köprü yapılandırılmamış" (sıfır değil) |
| Teknik rol: Ödemeler sekmesi | ✓ çizilmiyor |
| Teknik rol: doğrudan `?pencere=odemeler` (çekmece ve tam kart) | ✓ uyarı + Bilgiler |
| Teknik rol: belge bağlantısı | ✓ 0 |
| Rota taraması 36 rota × 3 boy × 2 tema | ✓ kusur yok |

**Teknik rolün ekranında kalan tek tutar lisans ücreti** (₺4.500,00 ·
119,00 USD). Bu `musteriler` alanının verisi: alan kataloğu
(`lib/konsol-alanlari`) "Müşteri kartları, **lisanslar**, kullanıcılar…"
diyor ve aynı tutar Müşteriler listesinin satırında, şeridinde ve
istatistik kartında da var. Ödeme tutarı, dekont, proforma ve fatura
kapandı. Lisans ücretinin de kapanması gerekiyorsa bu, Müşteriler
listesini de kapsayan ayrı bir karardır — tek başına kartı kapatmak,
aynı sayıyı bir ekran ötede gösterirken "kapattık" demek olurdu.

## Kredinin dört hâli

`lib/konsol/musteri-cekmecesi.ts` → `krediDurumu`, birim testli:

| Hâl | Ekran | Neden ayrı |
| --- | --- | --- |
| Köprü yapılandırılmamış | `— · köprü yapılandırılmamış` | Soru sorulmadı bile |
| Okunamadı | `— · ArvoLab'dan okunamadı` | Arıza; "0" yazmak müşteriye gereksiz kredi aldırır |
| Sınırsız | `Sınırsız` | **Yalnızca kaynak böyle söylerse** (ArvoLab aylık limiti null) |
| Sayı | `1.200 / 2.500` | **Gerçek sıfır da bir cevaptır** ve okunamadıdan farklıdır |

"Sınırsız" pakete bakılarak YAZILMIYOR: katalogda öyle işaretlenmiş bir
paket yok (paket adları kararı ayrı).

## Ölçerken bulunan ve düzeltilenler

1. **Çekmecede iki blok çakışıyordu**: `.talep-tablo` kartın dibine
   yapışsın diye `margin-bottom: -20px` taşıyor; bu "liste son eleman"
   kabulüne dayanıyor ve lisans listesinin ardından gelen "Kalan AI
   kredisi" satırı listenin üstüne bindi (liste 198–318, alan listesi
   298–319). Ardında bir şey varken alttaki eksi pay sıfırlanıyor.
2. **Ürün rozetleri ayırt edilemiyordu**: baş harf alıcı "ArvoOS" ile
   "ArvoLab"ın ikisine de "AR" yazıyordu. Rozet artık `PRODUCTS.badge`.
3. **"Onay bekleyen" sınırlı listeden sayılıyordu** (`.limit(10)` +
   `filter().length`) — `npm run check:rakamlar` yakaladı. Sayım
   veritabanına taşındı; sınırlı listenin "onaylanan toplamı" ise
   tamamen kaldırıldı (gerçek toplam kartın şeridinde).
4. **Ölçümün kendisi kördü**: kaydırma sınaması 1440×900'de
   koşuyordu, örnek veride liste taşmıyor ve `scrollTop` 0'dan 0'a
   gidiyordu. Pencere kısaltıldı; taşmazsa adım artık "ölçülemedi"
   diye düşüyor.

## Denetime eklenenler

- **Çakışan komşular**: `.kl-panel` ve `.kl-liste` sütunlarının ardışık
  çocukları birbirinin üstüne binmemeli (eşik 2 px). Yatay taşma
  denetimi bu sınıfı görmüyordu.
- Rota envanterine çekmecenin üç sekmesi eklendi (33 → 36 rota).
- Kör deneme artık DÖRT denetimi birden sınıyor: odak sırası, dikey
  taşma, bitişik tutar, çakışan komşular — dördü de yakalanıyor.
- `scripts/musteri-cekmecesi-kabulu.mjs --kor-deneme`: kaydırma geri
  yüklemesini kapatıp konum kaybının yakalandığını kanıtlıyor.
- Önizlemeye `ARVOOS_ONIZLEME_KISITLI=1`: finans alanı kapalı bir
  kurucu tohumluyor. Rol TAKLİT EDİLMİYOR — gerçek yetki yolu
  (`platform_kurucu_alanlari` → `kapsamOku`) çalışıyor.

## Bu dilimde yapılmayanlar

- **Bireysel abonede "Hareketler" sekmesi yok**: etkinlik kütüğü
  (`activity_logs`) kuruma bağlı, abonenin karşılığı yok. Boş bir sekme
  "bu müşterinin hareketi yok" diye okunurdu; oysa kaynak yok.
- **Bireysel abonenin kalan AI kredisi okunamıyor**: ArvoLab'ın bakiye
  işlevi kurum kimliği alıyor. Ekran bunu yazıyor; eksik entegrasyon.
- Paket adları, ek kredi miktarları ve konsolun dil kapsamı mevcut
  katalog ve depo kurallarıyla bırakıldı (üç karar ayrı ele alınacak).
