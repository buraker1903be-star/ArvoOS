# Yönetim Merkezi · 3. dilim: belge zinciri ve tekilleştirme

Zincir: **proforma → doğrulanmış ödeme → abonelik/kredi → tahsilat →
finansın yüklediği nihai fatura.** Altyapı büyük ölçüde zaten vardı;
bu turda yapılan iş onu **tamamlamak ve kurallarını sınamak** oldu.

## Zincirin durumu

| Kural | Durum | Nerede |
| --- | --- | --- |
| Proforma ödeme ÖNCESİNDE oluşur | vardı | `lib/proforma.ts`, yenileme için `lib/otomatik-proforma.ts` (dönem bitişinden 3 gün önce) |
| Doğrulanmış ödeme aboneliği açar | vardı | `private.arvo_activate_license_period` / `_product_period` |
| Doğrulanmış ödeme ek krediyi yükler | vardı | `lib/ai-kredi-yukleme.ts`, PayTR geri çağrısı |
| Ödeme başına TEK tahsilat | vardı | `arvo_record_paytr_payment` → `(provider, merchant_oid)` tekilliği |
| Nihai fatura PDF'i tahsilata bağlanır | vardı | `app/panel/platform/tahsilat/actions.ts` (finans yetkisi + yalnızca ONAYLANMIŞ ödeme + ödeme başına tek fatura) |
| Proforma cari ekstreye borç yazmaz | vardı (yapısal) | Konsolda tahakkuk tarafı yok; hesap yalnızca onaylanmış ödemelerden yürüyor |
| Bireysel belgeye abone erişir | vardı | Köprü aboneyi `external_user_id`'den çözüyor |
| **Kurumsal belgeye yalnızca kurum yöneticisi erişir** | **eksikti, eklendi** | `lib/kurum-belge-yetkisi.ts` + `app/api/bridge/subscription/route.ts` |

### Kapatılan açık

`org_billing` ucu 26.10.2026'dan beri şöyle çalışıyordu: *"Yetki
ArvoLab'da: çağıran kullanıcının o kurumun yöneticisi olduğunu ArvoLab
doğruluyor; burası paylaşılan anahtarla korunuyor."* Yani ArvoOS,
gövdede gelen `organizationId`'yi **doğrulamadan** o kurumun bütün
ödemelerini, proformalarını ve fatura PDF'lerinin imzalı adreslerini
veriyordu. Köprü anahtarını taşıyan bir çağıran — ya da üründeki bir
hata — başka kurumun belgelerini isteyebilirdi.

Karar artık ArvoOS'ta da veriliyor:

- Kimlik eşleşmesi gerçek: ArvoOS üyeleri ArvoLab'a KENDİ auth
  kimlikleriyle gönderiyor (`pushArvolabMembers`), yani köprüdeki
  `userId` ArvoOS'un `auth.users.id`'si.
- Yetki **rol listesiyle değil yetenek anahtarıyla**: panelde
  "Abonelik ve faturalama"yı açan `finance.lisans.yonet`. Kurum bunu
  Ayarlar → Yetkilendirme'den rol ve kişi düzeyinde değiştirebiliyor;
  Kurum Sahibi kısıtlanamıyor.
- **Okunamamak "yetkisi var" demek değil**: üyelik ya da kural okuması
  düşerse erişim KAPALI. Belge erişiminde açık geçmek, geçici bir
  arızada başka kurumun faturalarını göndermek olurdu.
- Üye olmayanla yetkisi olmayan aynı `403` yanıtını alıyor: ayırmak
  kimin hangi kurumda olduğunu sızdırırdı.

## Kabul

### `tests/db/belge-zinciri.test.mjs` (4 senaryo)

| Senaryo | Sonuç |
| --- | --- |
| Proforma ödemeden önce oluşuyor, **tahsilat toplamını ve `platform_tahsilat_ozeti`'ni değiştirmiyor**, ödeme kaydı yaratmıyor | ✓ |
| Doğrulanmış ödeme TEK tahsilat üretiyor; aynı dekontun ikinci onayı ikinci satır yazmıyor | ✓ |
| Nihai fatura onaylanmış tahsilata bağlanıyor; ödemesiz fatura reddediliyor; iki ödemeye birden bağlanamıyor | ✓ |
| Kurumsal belgeyi başka kurumun yöneticisi okuyamıyor; kendi kurumunun yöneticisi okuyabiliyor | ✓ |

### `tests/pg/odeme-bildirimi-esanzamanli.test.mjs` (2 senaryo)

PGlite tek bağlantılı; eşzamanlılık orada **ölçülemiyor** (AGENTS.md).
Bu iki senaryo gerçek bir PostgreSQL kümesinde iki ayrı `psql`
oturumuyla koşuyor:

| Senaryo | Sonuç |
| --- | --- |
| Sıralı iki bildirim: ilki `recorded`, ikincisi değil; tahsilat ve dönem değişmiyor | ✓ |
| **Eşzamanlı** iki bildirim (A işlemi açıkken B aynı anahtarla çağırıyor): yalnızca biri `recorded`, `payment_provider_events`'te **tek satır** | ✓ |

**Kör deneme:** B'nin bildirimi farklı bir `merchant_oid` ile
gönderildiğinde test düşüyor (`iki oturum da "recorded" dedi`), yani
eşzamanlılık iddiası gerçekten ölçülüyor.

### `tests/unit/kurum-belge-yetkisi.test.ts` (4 senaryo)

Kurum Sahibi her koşulda görür (kurala "kapalı" yazılsa bile) · üye
olmayan ve pasif üye göremez · yetkisi açılmış rol görür, kişi
istisnası rolün üstünde · **okunamamak "yetkisi var" demek değil**.

## Ölçerken bulunan ve düzeltilenler (testlerin kendisinde)

1. **Sıralı test boşa geçiyordu**: sayım yanlış tablo adını
   (`paytr_odemeleri`) okuyor, iki kez `undefined` döndürüyor ve
   "değişmedi" iddiası hiçbir şey ölçmüyordu. Eşzamanlı senaryo bunu
   ortaya çıkardı; artık ilk bildirimin `recorded` dediği ve sayımın
   `1` olduğu ayrıca sabitleniyor.
2. **Eşzamanlı kurgu kilitleniyordu**: iki çağrı da beklenmeden
   gönderilince B kilidi önce kapıyor, A ona takılıyor ve kimse commit
   etmediği için test 30 saniye donuyordu. Dizilim gerçek senaryoya
   çevrildi (ikinci bildirim birincinin üstüne gelir).

## Bu dilimde yapılmayanlar

- **Yıllık yenilemenin ön bildirim süresi** ayrıca tanımlanmadı:
  bugün aylıkla aynı (dönem bitişinden 3 gün önce). Referans paketin
  kendi notu da "ayrıca tanımlanabilir" diyor — karar gerektiriyor.
- Paket adları, kredi satış miktarları ve dil kapsamı mevcut
  kurallarıyla bırakıldı.
