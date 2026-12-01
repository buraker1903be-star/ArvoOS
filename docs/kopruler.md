# Ürün köprüleri, WhatsApp ve panel bildirimi

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

## Kapıdan geçen çağrılar

- **WhatsApp'a doğrudan çağrı yapılmaz.** Dört ürün de kapıdan geçer
  (`app/api/bridge/whatsapp` → `lib/whatsapp-gateway.ts`): tek yerde erişim
  anahtarı, tek yerde mesaj kaydı, tek yerde hata haritası. Gönderen kararı
  (kurumun kendi numarası mı Arvo'nunki mi) kapıdadır; ürün seçmez. Meta'nın
  kuralı gereği iş tarafının başlattığı mesaj onaylı şablonla gider, serbest
  metin yalnızca müşterinin son mesajından sonraki 24 saat içinde.
- **Ürünlerin panel bildirimi de kapıdan geçer.** WhatsApp'ta olduğu
  gibi: ürün `notifications` tablosuna doğrudan yazmaz,
  `app/api/bridge/bildirim`'e çağırır. Yazma mantığı tek yerde
  (`lib/panel-bildirimi.ts`), yetki de tek yerde
  (`lib/kopru-yetki.ts`) — ikinci uç yazılırken ikisi de
  kopyalanacaktı. Satır KURUMA yazılır (`audience: "organization"`,
  `user_id` yok): kişiye özel satır anlık bildirim tetikleyicisini
  çalıştırıyor ve her siparişin herkesin telefonunu çaldırması
  istenen bir şey değil. Her bildirimde yineleme anahtarı verin;
  ödeme sağlayıcısı bildirimini tekrarlıyor ve tarama aynı kaydı her
  turda yeniden görüyor.

## Ürün köprüleri

ArvoARC, ArvoLab ve ArvoCal kendi Supabase projelerinde; lisansı,
modül erişimini ve personeli oradaki kopyadan okuyorlar, kopyayı
ArvoOS yazıyor (`lib/arc-bridge.ts`, `lib/arvolab.ts`,
`lib/randevu-bridge.ts`). Köprü durursa ürün son bilinen durumla
çalışmaya devam eder — ama yeni lisans ulaşmaz.

**Ürünün adı ArvoCal, kodu `randevu`.** Ürün 28.10.2026'da
ArvoRandevu → ArvoBook → ArvoCal oldu, adresi 29.10.2026'da
cal.arvo-os.com'a geçti; kod adı bilerek değişmedi. Eski adres
(randevu.arvo-os.com) aynı gün yönlendirme bırakılmadan kaldırıldı,
artık açılmıyor — hiçbir metne geri yazmayın. `product = 'randevu'`
lisans, abonelik, ödeme isteği, proforma ve WhatsApp mesaj satırlarının
check kısıtlarında; dosya adı `lib/randevu-bridge.ts`, ortam değişkeni
`RANDEVU_BRIDGE_SECRET`, demo formunun `interest` değeri `'randevu'`. Yani
**metinde ArvoCal, kodda `randevu`** — ikisini eşitlemeye çalışmak çalışan
aboneliği ve köprüyü kırar. Adres `PRODUCT_APPS.randevu`'da, tek yerde.

**Yansıtma tek yerden:** `lib/urun-yansitma.ts`. Lisans formu, modül
erişim anahtarı ve "yeniden yansıt" düğmesi onu çağırır. Sonucu hata
metnine çeviren karar da tek ve saf: `lib/yansitma-hatasi.ts`
(testi `tests/unit/yansitma-hatasi.test.ts`).

Bu yapı 17.10.2026'da kuruldu, çünkü karar üç ayrı yerde elle
yazılıydı ve sapmıştı: "köprü kapalı" (`not_configured`) hâli ArvoLab
ile ArvoCal'da hata sayılıyor, **ArvoARC'ta sayılmıyordu**. Ortam
değişkenleri girilmemiş ya da girilip yeniden dağıtılmamış bir
kurulumda ArvoARC lisansı yansımıyor, kurucu ekranında işlem BAŞARILI
görünüyordu — mağaza hiç açılmıyor ve sebebi hiçbir yerde yazmıyordu.
Yeni bir ürün köprüsü eklerken üç hâli (yazıldı / yazılamadı / köprü
kapalı) yeniden düşünmeyin, tabloya satır ekleyin.

Ödeme onayında köprü çağrıları BİLEREK sessiz
(`syncArcTenantQuietly`): ödeme kararı veritabanına yazıldıktan sonra
köprü hatası kararı geri almaz, kaçan yansıma on dakikalık eşitlemede
yakalanır.
