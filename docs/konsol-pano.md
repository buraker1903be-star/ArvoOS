# Onaylı tasarım panosunun uygulanması

29.11.2026. Pano: Müşteriler (masaüstü/mobil, açık tema) ve Ödeme
onayları (masaüstü/mobil, koyu tema). Panodaki dört görünüm
eşleştirildi, ardından her iki ekranın öteki teması aynı yerleşimle
tamamlandı.

Karşılaştırma kareleri: `docs/kanit/pano-karsilastirma/` (pano ↔
çalışan ekran, aynı genişlikte). Çalışan ekranın sekiz karesi:
`docs/kanit/pano/`.

## Panodan alınanlar

| Öğe | Uygulandı |
| --- | --- |
| Vurgu rengi | panonun canlı mavisi; birincil düğme, seçili satır, etkin sekme altı, seçili menü öğesi |
| Müşteriler başlığı | "Müşteriler" + yanında tek "İstatistikler" düğmesi |
| Müşteriler araç çubuğu | arama · Filtreler · **+ Yeni müşteri**, panodaki sırada, tek satır |
| Tür sekmeleri | araç çubuğunun ALTINDA, tablonun üstünde; altı çizili, sayılı |
| Müşteriler sütunları | Ad / Unvan · Tür · Durum · Oluşturma tarihi |
| Liste satırı | tek satır; durum hap değil **nokta + yazı**; tür sessiz hap |
| Seçili kayıt | açık mavi zemin + sol kenarda mavi çizgi |
| Müşteri paneli | ad + durum + sekmeler + alan/değer listesi, sağ sütunda |
| Telefonda Müşteriler | liste ana görünüm; kayıt seçilince detay tam genişlikte |
| Ödeme onayları başlığı | yalnızca "Ödeme onayları" |
| Ödeme sekmeleri | Bekleyen / Sonuçlanan solda, altı çizili |
| Ödeme sütunları | Tarih · Müşteri · Tür · Tutar |
| Karar paneli | başlık "Ödeme detayı" + durum rozeti, altında **tutar büyük punto**, alan listesi, dekont, en altta Reddet + Onayla (masaüstünde panelin dibine yapışık, eşit genişlikte) |
| Telefonda ödeme | "‹ Listeye dön" üstte, karar düğmeleri altta |

## Panodan AYRILAN noktalar — yeri ve nedeni

| # | Yer | Pano | Uygulama | Neden |
| --- | --- | --- | --- | --- |
| 1 | Üst bar | "Komut ara (⌘K)", zil, "AA Ahmet Arslan ▾" | aynı düzen; ek olarak tarih-saat ve tema düğmesi, avatarda baş harfler | Tema düğmesi panonun İKİ temasına geçmenin yolu; silmek panonun kendi koyu görünümünü erişilemez yapardı. Tarih-saat üretimde duran bir öğe ve panonun kapsamı bu iki ekran. |
| 2 | Kenar menüsü | düz liste: Genel Bakış, Müşteriler, Ödemeler, Ödeme onayları, Raporlar, Uygulamalar, Ayarlar | üretimdeki modül yapısı korundu ("Ana menüye dön" + modül + bölümleri) | Talimat: "ekrandaki örnek menü adları mevcut rotaları veya yetkileri yeniden tanımlamasın". Menünün **biçimi** (satır boyu, seçili öğenin mavi zemini) panoya getirildi, adları ve hiyerarşisi korundu. |
| 3 | Müşteriler, sekmelerin altı | satır yok | "Seç" ve "CSV indir" satırı duruyor | CSV ve toplu işlem korunacak dendi; panoda ikisi de yok. En az yer kaplayan yer burası: tablonun hemen üstünde tek satır. |
| 4 | Liste satırının sonu | ⋯ | › (panele götüren ok) | Panodaki ⋯ bir satır menüsü ima ediyor; üründe satırın tek eylemi kaydı sağ panelde açmak. Olmayan bir menünün simgesini koymak yanlış söz olurdu. |
| 5 | Müşteri paneli alanları | Unvan, Vergi No, Vergi Dairesi, Müşteri Kodu, Oluşturma Tarihi, Durum | Tür, Ürünler, Paket, Kullanıcı, Aylık, Yenileme, Kayıt tarihi, Panel kullanımı, Resmi bilgi, Sağlık | Panodaki alanlar örnek; bunlar kaydın GERÇEK alanları. Resmi bilgiler (unvan, vergi no, vergi dairesi) müşteri kartının kendi sekmesinde ve panelden "Müşteri kartını aç" ile bir tık uzakta. |
| 6 | Müşteri paneli sekmeleri | Genel Bilgiler, İletişim, Faturalama, Hareketler | Genel Bilgiler, Kullanıcılar, Lisanslar, Geçmiş | Var olan rotalar bunlar; panodaki adlar örnek. |
| 7 | Ödeme sekmeleri | iki sekme: Bekleyen (3), Sonuçlanan (18) | dört sekme: Tümü, Bekleyen, Karşılıksız, Sonuçlanan | "Karşılıksız" gerçek bir durum (PayTR ödedi, kayıt oluşmadı) ve acil; raydan kaldırmak onu gömerdi. Karar akışları korunacak dendi. |
| 8 | Ödeme paneli alanları | Müşteri, Ödeme türü, Tarih, Banka, IBAN, Açıklama | Müşteri, Referans, Ürün, Paket, Beklenen, Ödeme yolu, Banka, Bildirim (+ karar sonrası Karar ve Karar notu) | Onay öncesi görülmesi gereken alanlar bunlar; "Beklenen" ile bildirilen tutarın farkı kararın kendisi. IBAN üründe bildirimde tutulmuyor. |
| 9 | Telefonda karar düğmeleri | kartın altında, ekranda görünür | içerik akışının sonunda (kaydırılarak); **masaüstünde** panelin dibine yapışık ve görünür | Panonun örnek kartı kısa (6 alan). Üründe aynı panelde Referans, Ürün, Paket, **Beklenen**, Ödeme yolu, Banka, Bildirim, dekont, müşteri notu, fark uyarısı ve inceleme notu alanı var. Dar ekranda düğmeleri yapıştırdığımda çubuk (y=722) FARK UYARISINI (y=752) örttü: kurucu "beklenen tutarla uyuşmuyor" satırını görmeden onaylayabiliyordu. "Uyarılar karar alanından önce görülsün" kuralı panonun yerleşiminden önce geldiği için dar ekranda yapışma kapatıldı; `pano-kabulu` bu çakışmayı ölçüyor (örtülme hâlinde düşüyor). Geniş ekranda çakışma yok — tutar 197, dekont 502, uyarı 608, düğme 828 aynı anda görünüyor — orada çubuk panodaki gibi panelin dibinde. |
| 10 | Mobil Müşteriler satırı | ad + tür + durum | aynı | — (fark yok; tutar/yenileme/sağlık işaretleri panele alındı) |
| 11 | "İstatistikler" düğmesinin yatay yeri | LİSTE sütununun sağ ucunda (panonun başlık satırı yalnızca listenin üstünde) | SAYFA başlık satırının sağ ucunda | Ölçüldü (1440 px): başlık satırı 264…1416, liste sütunu 264…896, panel 896…1416; düğme 1235…1367 — panodaki yerinden ~470 px sağda. Başlık satırını liste sütununa daraltmak konsolun ortak iskeletini (`talep-bas`) yalnızca bu iki ekranda bozardı; AGENTS.md "yeni panel sayfası kardeş sayfanın iskeletiyle yazılır" diyor ve otuz küsur ekran aynı satırı kullanıyor. Düğme panonun istediği gibi BAŞLIK SATIRINDA ve tek; yalnızca satır daha geniş. Görsel kabulde "liste sütununa çekilsin" denirse iskeleti bu iki ekran için ayırmak ayrı bir karar. |
| 12 | Müşteriler başlığındaki "⋯" | yok | Kullanıcılar · Bireysel aboneler · Abonelikler menüsü (1375…1416) | Üretimde duran üç rota; panoda karşılıkları yok. Talimat gereği mevcut rotalar yeniden tanımlanmadı, menü de silinmedi — silmek üç ekrana giden tek yolu kapatırdı. |

## Korunduğu ölçülen işlevler

`node scripts/pano-kabulu.mjs` — 1440/390 × açık/koyu dörtlüsünde
**24–25 kontrol**: arama süzüyor, filtre çipi çıkıyor, CSV indir ve
toplu seçim kutuları duruyor, müşteri paneli ve müşteri kartı
erişimi duruyor, ödeme sekmeleri ve sütunları yerinde, tutar/dekont/
uyarı karar düğmelerinden önce, Reddet ve Onayla duruyor, telefonda
"Listeye dön" üstte.

Yazma akışları (ayrı betikler, izole önizleme): havale onayı ve
reddi, destek yanıtı, Ayarlar yetki kaydı ve yetkisiz isteğin
reddi — hepsi bu turdan sonra da temiz.
