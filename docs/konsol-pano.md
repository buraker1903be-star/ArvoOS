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
| Müşteriler başlığı | "Müşteriler" + yanında tek "İstatistikler" düğmesi, **liste sütununun sağ ucunda** (başlık satırı listenin üstünde, sağ kart onunla aynı hizada başlıyor) |
| Müşteriler araç çubuğu | arama · Filtreler · **+ Yeni müşteri**, panodaki sırada, tek satır |
| Tür sekmeleri | araç çubuğunun ALTINDA, tablonun üstünde; altı çizili, sayılı |
| Müşteriler sütunları | Ad / Unvan · Tür · Durum · Oluşturma tarihi |
| Liste satırı | tek satır; durum hap değil **nokta + yazı**; tür sessiz hap |
| Seçili kayıt | açık mavi zemin + sol kenarda mavi çizgi |
| Müşteri paneli | ad + durum + sekmeler + alan/değer listesi, sağ sütunda |
| Telefonda Müşteriler | liste ana görünüm; kayıt seçilince detay tam genişlikte; **satırın sağında yön oku (›)** |
| Ödeme onayları başlığı | yalnızca "Ödeme onayları" |
| Ödeme sekmeleri | Bekleyen / Sonuçlanan solda, altı çizili |
| Ödeme sütunları | Tarih · Müşteri · Tür · Tutar |
| Karar paneli | başlık "Ödeme detayı" + durum rozeti, altında **tutar büyük punto**, alan listesi, dekont, en altta Reddet + Onayla (masaüstünde panelin dibine yapışık, eşit genişlikte) |
| Telefonda ödeme | "‹ Listeye dön" üstte, karar düğmeleri altta (normal akışta) |
| Telefonda ödeme başlığı | **tutar ve durum rozeti tek satır**, "Ödeme detayı" onların üstünde küçük etiket |
| Telefonda ödeme alanları | **etiket solda, değer sağda** (iki sütun); uzun metin taşıyan alan tek sütun |
| Dekont | **ataçlı, çerçeveli düğme** — ortak kontrolün ikincil düğme biçimi |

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
| 9 | Telefonda karar düğmeleri | kartın altında, ekranda görünür | normal akışta, içeriğin sonunda; **masaüstünde** panelin dibine yapışık | Panonun örnek kartı kısa ve uyarısız (6 alan). Üründe aynı panelde Referans, Ürün, Paket, **Beklenen**, dekont, müşteri notu, fark uyarısı ve inceleme notu alanı var. Dar ekranda yapıştırmak, çubuğun (y=722) fark uyarısını (y=752) örtmesi demekti — `scripts/odeme-ortusme.mjs` bunu ölçüyor ve kör deneme hâlâ yakalıyor. Bu turda düğmelere erişim yapıştırarak değil **dikey boşluk azaltılarak** iyileştirildi: uyuşmazlıklı kayıtta 390×844'te gereken kaydırma 331 → 114 px, 390×667'de 508 → 291 px; uyarısız kayıtta 271 → **0** px (844'te tek ekrana sığıyor) ve 448 → 169 px. |
| 10 | Mobil Müşteriler satırı | ad + tür + durum | aynı | — (fark yok; tutar/yenileme/sağlık işaretleri panele alındı) |
| 11 | ~~"İstatistikler" düğmesinin yatay yeri~~ | liste sütununun sağ ucunda | **artık aynı yerde** | ÇÖZÜLDÜ (29.11.2026). Başlık satırı liste sütununun İÇİNE alındı; düğme 1235…1367'den 695…827'ye geldi, liste sütunu 264…896. Sağa dolgu vererek hizalamak mümkün değildi (panel sütunu `minmax(360px, 520px)`, sabit genişlik yok); ızgaranın doğrudan çocuğu da olamazdı (liste/panel dışındaki her çocuk iki gözü birden kaplıyor). Yan etkisi panoyla AYNI yönde: sağ kart artık başlıkla aynı hizada başlıyor. |
| 12 | Müşteriler başlığındaki "⋯" | yok | Kullanıcılar · Bireysel aboneler · Abonelikler menüsü (1375…1416) | Üretimde duran üç rota; panoda karşılıkları yok. Talimat gereği mevcut rotalar yeniden tanımlanmadı, menü de silinmedi — silmek üç ekrana giden tek yolu kapatırdı. |
| 13 | Karar panelinde "İnceleme notu" alanı ve altındaki "Müşteri kartı" bağlantısı | ikisi de yok | ikisi de duruyor | Not rette ZORUNLU (müşteri görüyor; sebepsiz ret, sebebini söylememek demek) ve karar sunucuda da bu alanı istiyor. "Müşteri kartı" ödeme kaydından kuruma giden tek yol. Panonun örnek kartı karar akışını değil yerleşimi gösteriyor. |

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
