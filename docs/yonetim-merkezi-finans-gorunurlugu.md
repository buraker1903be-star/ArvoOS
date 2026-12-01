# Yönetim Merkezi · finans görünürlüğü (2. dilimin tamamlanması)

Kurum sahibinin kararı (30.11.2026): **lisans ücreti finans verisidir.**
Finans alanı kapalı bir kurucu (teknik rol) müşteri listesinde, özet
şeridinde, detay çekmecesinde ve tam müşteri kartında ücreti ya da
ondan türetilmiş bir toplamı görmez. Paket adı, lisans durumu ve kalan
AI kredisi erişilebilir kalır.

Bir önceki tur ödeme tutarlarını ve belgeleri kapatmıştı; ekranda kalan
tek tutar lisans ücretiydi ve kararı bu belge kapatıyor.

## Kapanan yüzeyler

| Yüzey | Ne yapıldı |
| --- | --- |
| Müşteriler listesi · satır | Satırda zaten tutar yok (29.11 pano düzeni) |
| Müşteriler · İstatistikler kartı | "Beklenen aylık" kutusu çizilmiyor |
| Müşteriler · "Grup içi" sekmesi | Sekme ve liste çizilmiyor (liste fiyatından türeyen tutarlar) |
| Müşteriler · sıralama | "Gelire göre" seçeneği yok — tutarı yazmasa da müşterileri ücretlerine göre diziyor |
| Müşteriler · CSV | "Aylık (KDV dahil)" **sütunu dosyadan çıkıyor** (boş sütun "ücreti yok" diye okunur) |
| Çekmece · Bilgiler | "Aylık" alanı yok |
| Çekmece · Ürünler ve Lisans | Satırların ücret sütunu yok |
| Tam kart · şerit | "Aylık tutar" / "Grup içi değer" kutusu yok |
| Tam kart · Bilgiler ürün listesi | Satırların ücret sütunu yok |
| Tam kart · Ürünler ve lisans | "Aylık ücret", "Liste" ve ek koltuk BEDELİ yok; aşım SAYISI duruyor (kapasite bilgisi) |
| Lisans formu | Ücret kutuları çizilmiyor **ve başlangıç değeri olarak da gönderilmiyor** |
| Konsol araması | Proforma kartı ve sorgusu zaten finansa bağlıydı (doğrulandı) |

## Sunucuda uygulama

- **Sayfa verisi**: ücret alanları istemciye hiç gönderilmiyor. Ekranda
  gizlemek yetmez — RSC yükü de ölçüldü (`kaynakta 0 tutar`).
- **Yazma**: `licenses/actions.ts` → `ucretKorumasi`. Finans kapalıyken
  `monthly_fee` ve `extra_user_fee` form verisinden OKUNMUYOR; kayıttaki
  değer korunuyor. Önceki değer okunamazsa işlem **düşüyor** — `?? null`
  yazmak, okuma arızasında ücreti sessizce sıfırlardı.
- **Dışa aktarma**: sütun sunucudan boş geliyor ve istemci başlığı da
  atıyor.
- **API**: ücret taşıyan tek uç nokta cron rotası (sunucudan sunucuya,
  gizli anahtarla); kullanıcıya açık bir uç nokta ücret döndürmüyor.

## Kabul (izole PGlite önizlemesi, gerçek yetki yolu)

Rol taklit edilmedi: `ARVOOS_ONIZLEME_KISITLI=1` finans alanı kapalı bir
kurucu tohumluyor, `platform_kurucu_alanlari → kapsamOku` çalışıyor.
`scripts/finans-gorunurlugu-kabulu.mjs`, iki oturum:

| Ölçüm | Teknik rol | Tam yetki |
| --- | --- | --- |
| Liste (ekran / sayfa verisi) | 0 / 0 tutar | 2 / 5 tutar |
| Çekmece · Bilgiler | 0 / 0 | 2 / 4 |
| Çekmece · Ürünler ve Lisans | 0 / 0 | 2 / 4 |
| Tam kart · Bilgiler | 0 / 0 | 2 / 2 |
| Tam kart · Ürünler ve lisans | 0 / 0 | 3 / 3 |
| Konsol araması · Proforma kartı | yok | var |
| "Gelire göre" sıralaması | yok | var |
| CSV başlıkları | `…;Durum;Yenileme;Kayıt` | `…;Durum;Aylık (KDV dahil);Yenileme;Kayıt` |
| CSV'deki tutarlar | yok | ₺4.500,00 · 119,00 USD · ₺4.990,00 · 29,00 USD |
| Paket adı / lisans durumu / kalan AI kredisi | **üçü de var** | var |
| Enjekte edilen `monthly_fee` ile doğrudan gönderim | 450000 → **450000** (yazılmadı) | 450000 → **100** (yazıldı) |

Son satır bu kabulün **kör denemesi**: yetkili oturumda enjekte edilen
değer yazılmasaydı, teknik roldeki "yazılmadı" sonucu da hiçbir şey
kanıtlamazdı. İlk sürüm tam olarak böyleydi — `form.requestSubmit()`
sunucu işlemini hiç çalıştırmıyordu ve ölçüm kördü; gerçek düğmeye
tıklanarak düzeltildi.

## Sınır

`musteriler` alanı kataloğu "Müşteri kartları, lisanslar, kullanıcılar…"
diyor; lisansın KENDİSİ (paket, durum, dönem, kapasite, kota) teknik
rolde açık kalıyor. Kapanan şey yalnızca PARA: ücret, liste fiyatı, ek
koltuk bedeli ve bunlardan türeyen toplamlar.
