# Arvo Yönetim Merkezi — referans paketine göre boşluk listesi

Referans: kurum sahibinin verdiği statik paket (`CLAUDE-CODE.md`,
`UYGULAMA-NOTLARI.md`, `dist/`). Paket üretim deposunun dışında
açılıyor ve `python3 -m http.server 8080 --directory dist` ile
koşuyor. İlk talimattaki bağlantı ChatGPT girişi istediği için
(401 "Sign in required") açılamıyordu; paket onun yerini aldı.

Paketin kendi kuralı: **örnek finans kayıtlarını ve tarayıcı tabanlı
rol simülasyonunu üretime taşıma.** Ekranlar gerçek kimlik, yetki ve
veri altyapısını kullanacak.

## Referans ekranları

`#overview` · `#customers` · `#customers/ece` · `#products` ·
`#billing` · `#support` · `#maintenance` · `#health`

## Depodaki karşılıkları

### Hazır olanlar

| Şartname | Depoda |
| --- | --- |
| ArvoLab OS 5 düğme/girdi/seçim/onay kutusu ortak modülden | `lib/konsol/kontrol.ts` + `app/panel/components/konsol-kontrol.tsx` (`KDugme`, `KGirdi`, `KSecim`, `KArama`, `KAlan`, `KIkonDugme`); CSS `app/panel/konsol-bilesen.css`. ArvoLab'daki `os5-` bloğunun birebir uyarlaması, yalnızca önek `kb-`. |
| Kompakt 32 px kontrol, dokunmatikte 44 px | Ortak kontrol token'larında (`--ctl-h`, `--ctl-h-sm`) |
| Üstte arama çubuğu | `os-bar` içinde, kaydırmada sabit |
| Destek talepleri kuyruğu | `/panel/platform/destek` (#340'ta sadeleşti) |
| Sistem sağlığı | `/panel/platform/saglik` (PR #342'de sadeleşti) |
| Tahsilatlar, ödeme onayları, abonelikler | `/panel/platform/tahsilat`, `…/payments`, `…/billing` |
| Yedi günlük deneme, dönem hesabı | `lib/abonelik-donemi.ts`, `trial_ends_at` |
| Yenileme proforması dönem bitişinden 3 gün önce | `lib/otomatik-proforma.ts` + `lib/otomatik-proforma-isi.ts` (cron) |
| Proforma, fatura, makbuz üretimi | `lib/proforma.ts`, `lib/faturalama-koprusu.ts`, `lib/proforma-gonderim.ts` |
| AI kredi paketi ve yükleme | `lib/ai-kredi-paketleri.ts`, `lib/ai-kredi-yukleme.ts` |
| Finans kapısı | `app/panel/components/finance-access-gate.tsx`, `konsolAlaniniAc(kapsam, "finans")` |
| Kurumlara duyuru | `/panel/platform/duyuru` (başlık, mesaj, hedef, e-posta kutusu) |

### Eksik ya da kısmi

| Şartname | Durum | Yapılacak |
| --- | --- | --- |
| Sol menü: Müşteriler → **Müşteri Dizini**, **Denemeler** | kısmi | İkinci kat bugün "Müşteriler · Kullanıcılar · Duyuru · Aylık rapor". Denemeler ekranı yok. |
| Sol menü: Ürünler → **Ürün Kataloğu, ArvoOS, ArvoLab, ArvoCal, ArvoArc, ArvoLab Kredileri** | eksik | Ürünler'in ikinci katı 27.11'de kaldırılmıştı; referans onu geri istiyor, üstelik ürün başına girişle. Kredi ekranı yok. |
| Profil bloğu menünün **altında**, gerçek ad soyad + rol | kısmi | Bugün üst barda (`OsKullaniciMenusu`), ad ve rol menünün içinde. |
| Profil menüsünde **dil** | eksik | Konsolda dil seçimi yok (ArvoLab'da `lib/dil.ts` var). |
| Profil menüsünde tema ve Ayarlar | kısmi | Tema üst barda ayrı düğme; Ayarlar menüde. |
| Bireysel + kurumsal **tek dizin** | kısmi | İkisi aynı listede ama bireyseller ayrı ekranda da yönetiliyor (`/subscribers`). |
| Ad soyad, **unvan** ve e-posta ile arama | kısmi | Arama ad/unvan/vergi no üzerinden; e-posta ve kişi adı kapsamı doğrulanacak. |
| Satırın tamamı **sağ çekmeceyi** açsın | eksik | Bugün satır sağ **sütun panelini** açıyor (`kl-panel`), çekmece değil. |
| Çekmece sekmeleri: Bilgiler · Lisanslar · **Fatura ve Tahsilatlar** · Etkinlik Kaydı | eksik | Panelde alan listesi var; dört sekme yok. |
| Lisanslar'da **kalan AI kredisi**, ArvoLab Pro'da "Sınırsız" | eksik | Kredi tüketimi ArvoLab'dan okunuyor (`lib/urun-kullanimi`), müşteri kartında gösterilmiyor. |
| Finans sekmesi yalnızca yetkili role | kısmi | Sayfa düzeyinde kapı var; çekmece sekmesi için ayrıca gerekecek. |
| **Teknik rol** finans alanlarını API/arama/dışa aktarmada da görmesin | kısmi | Sayfa kapısı var; arama sonuçları ve CSV için alan düzeyinde süzme doğrulanacak. |
| Belge sırası: proforma → ödeme → aktivasyon → makbuz → **finansın yüklediği nihai fatura PDF'i** | kısmi | Proforma ve makbuz var; nihai PDF yükleyip tahsilata bağlama akışı yok. |
| **Yinelenen ödeme bildirimi** ikinci makbuz/kredi/uzatma üretmesin | doğrulanacak | PayTR olay tekilleştirmesi var (`payment_provider_events`); üç sonucun hepsi için ayrı sınanacak. |
| Proforma cari ekstreye borç **yazmaz** | doğrulanacak | Kural yazılı; ekstre tarafında test yok. |
| Bireysel/kurumsal **belge alıcısı** ayrımı | kısmi | Kurumda Kurum Sahibi'ne gidiyor; "yalnızca kurum yöneticisine açılır" dosya erişiminde de sınanacak. |
| Planlı Bakım: **başlangıç/bitiş zamanı**, **çoklu ürün**, ürün bazında geçmiş | eksik | Duyuru ekranında tek hedef ve zaman aralığı yok. |
| İki kanalın (panel + e-posta) **teslim durumu ayrı** izlensin, tekrar denemeler tekilleştirilsin | eksik | Gönderim var, kanal bazında teslim kaydı yok. |

### Girilmemiş veriler — karar bekliyor

Referansın kendi notu: *"ArvoArc katalog bilgisi, paket fiyatları ve
ArvoLab Standart/Plus üretim kredi limitleri henüz girilmedi."*

Buna bağlı iki çelişki var ve ikisi de ne inşa edileceğini
değiştiriyor:

1. **Paket adları.** Şartname ArvoOS, ArvoLab ve ArvoCal için
   Standart / Plus / Pro diyor. Mevcut katalogda (`lib/site/pricing.ts`)
   ArvoOS Başlangıç/Kurumsal/Özel kurum, ArvoLab Araştırmacı/Kurum,
   ArvoCal Tek salon/Çok şube/Zincir. Plan kodları veritabanı check
   kısıtlarında, lisanslarda, ödeme isteklerinde ve üç ürün
   köprüsünde yazılı — adları değiştirmek ayrı bir geçiş turu ve
   geri dönüş planı ister. Fiyatlar da henüz girilmemiş.
2. **Kredi paketleri.** Şartname 100/250/500/1.000 diyor; katalogda
   500/2.500/10.000 var ve satılan kredi sipariş kaydında saklanıyor
   (`ai_credit_orders.kredi`).

Bu iki başlık karar gelene kadar **mevcut katalogdan** okunmaya devam
ediyor; ekranlar katalogdaki adı ve tutarı gösteriyor.

## Sıra

1. Navigasyon ve profil bloğu
2. Müşteri dizini ve detay çekmecesi
3. Belge zinciri ve tekilleştirme (sunucuda)
4. Teknik rol: finans alanları sunucuda kapalı
5. Planlı bakım: zaman aralığı, çoklu ürün, iki kanal
6. Kabul: iki tema, iki boy, klavye ve rol testleri

Her adım izole önizlemede (PGlite) ölçülüp kanıtlanıyor; test
ortamında gerçek müşteriye e-posta gönderilmiyor ve üretime dağıtım
yapılmıyor.
