# İzole önizleme: test oturumları ve üç kontrol akışı (165b040d)

PR #343. **Doğrulanmış sürüm `165b040d`** — CI Kontrol #1893 geçti ve
bu belgedeki akışların tamamı o sürümde ölçüldü.

Kurulumda dalın ucu alınıyor, SHA değil: dal ucunda uygulama kodu
(`app/`, `lib/`, `supabase/`, `scripts/`) `165b040d` ile **birebir
aynı**, yalnızca bu kılavuz ve kanıt dosyaları daha yeni —
`git diff 165b040d..HEAD` bunu gösterir. `git checkout 165b040d`
derseniz aynı uygulamayı ama kılavuzun **düzeltilmemiş** hâlini
alırsınız (eski checkout komutu ve `--hostname`'siz önizleme satırı).

Bu belge, Yönetim Merkezi'ni **izole önizlemede**
denemek içindir: gerçek müşteri verisi yok, gerçek e-posta gitmiyor,
canlıya hiçbir şey yazılmıyor.

## Paylaşılabilir bir adres YOK — nedeni

Önizleme `127.0.0.1:3126`'da, geliştirme kabında koşuyor; dışarıya açık
bir adresi yok ve kap kapanınca veritabanı da gidiyor (PGlite bellekte).
Dışarı açmak da doğru olmazdı: önizlemenin oturumu **şifresiz** (altında
gerçek kimlik sağlayıcı yok), yani herkese açık bir adres kurucu
paneline şifresiz giriş demek olurdu.

**PR'ın Vercel önizlemesi bu iş için kullanılamaz:** o dağıtım CANLI
Supabase'e bağlanıyor. Orada açılan oturum gerçek bir oturumdur, yazma
akışları gerçek kayıtlara dokunur. Rol denemesi ve bakım duyurusu için
kullanmayın.

## Kurulum (tek seferlik)

```bash
git clone https://github.com/buraker1903be-star/ArvoOS.git
```

```bash
cd ArvoOS && git checkout claude/yonetim-merkezi-referans && npm ci
```

## Çalıştırma (iki terminal)

Sahte e-posta sağlayıcısı — bakım duyurusunun postaları buraya düşer,
dışarı çıkmaz:

```bash
node scripts/sahte-posta.mjs --port=3129
```

Önizleme (PGlite + canlı şema, test oturumları açık):

```bash
ARVOOS_ONIZLEME=1 ARVOOS_ONIZLEME_DB=1 ARVOOS_ONIZLEME_TEST_OTURUMLARI=1 \
  RESEND_API_KEY=onizleme-sahte RESEND_API_URL=http://127.0.0.1:3129 \
  npx next dev --hostname 127.0.0.1 -p 3126
```

Panel: <http://127.0.0.1:3126/panel>

> Sunucu yalnızca `127.0.0.1`'e bağlanıyor: dışarıdan erişime açılmıyor
> ve bu belgedeki adresler de onunla aynı yazılıyor. `localhost`
> çoğu makinede aynı yere çıkar, ama önce `::1`'e çözülen bir
> kurulumda bağlantı reddedilir; `127.0.0.1` her iki durumda da çalışır.

Veriyi başa almak (her akıştan önce önerilir):

```bash
curl -X POST http://127.0.0.1:3126/onizleme-sifirla
```

## İki test oturumu

Oturum bir çerezle seçiliyor; giriş ekranı yok. Geçiş için adres çubuğuna:

| Rol | Bağlantı | Yetkisi |
| --- | --- | --- |
| **Finans yetkilisi** (kurucu) | <http://127.0.0.1:3126/onizleme-oturum?kullanici=kurucu> | bütün alanlar |
| **Teknik personel** | <http://127.0.0.1:3126/onizleme-oturum?kullanici=cccc1111-0000-4000-8000-000000000001> | müşteriler, destek, ürünler, sistem — **finans YOK** |

Hangi oturumda olduğunuzu **sol alttaki profil bloğundan** görürsünüz:
`KO · Kurucu / Owner` ya da `TP · Teknik Personel`. `&devam=/panel/...`
ekleyerek doğrudan bir ekrana dönebilirsiniz.

> Rol satırında ikisinde de "Kurucu / Owner" yazar: konsolu açmak için
> Arvo kurumunda `owner` üyeliği gerekiyor, **ayrılan şey konsol
> alanları** (`platform_kurucu_alanlari`). Teknik personelde finans
> alanı kapalı.

---

## Akış 1 — Müşteri çekmecesinde sekmeler ve listeye dönüş

*Finans yetkilisi oturumunda.*

1. <http://127.0.0.1:3126/panel/platform/musteriler?sira=gelir&filtre=1>
   — süzgeç kutusu açık, liste gelire göre sıralı.
2. Listeyi biraz aşağı kaydırın, sonra **Akademi Yayıncılık** satırına tıklayın.
   Sağda çekmece açılır; tam sayfaya ATLAMAZ.
3. Çekmecedeki dört sekmeyi gezin: **Bilgiler · Ürünler ve Lisans ·
   Ödemeler · Hareketler**. Adres `&pencere=…` ile değişir, liste solda kalır.
4. Çekmeceyi **Esc** ile kapatın.
   Beklenen: `?sira=gelir&filtre=1` adreste duruyor **ve kaydırma konumu
   aynı yerde**.
5. Tarayıcının **geri/ileri** tuşları sekmeler arasında gezinir; **F5**
   açık sekmeyi korur.
6. Doğrudan adres hâlâ tam sayfayı açar:
   <http://127.0.0.1:3126/panel/platform/musteriler/11111111-1111-4111-8111-111111111111>

> Klavyeyle: listede **Tab** ile satıra gelip **Enter**; kapatmak için **Esc**.

## Akış 2 — Teknik rolde fiyatların gizlenmesi

Aynı ekranı iki oturumda yan yana açın (biri normal, biri gizli pencere).

1. **Finans yetkilisi:** <http://127.0.0.1:3126/panel/platform/musteriler>
   → sağdaki şeritte **"Beklenen aylık"** (₺4.500,00 · 119,00 USD),
   sıralama listesinde **"Gelire göre"**, seçili kaydın çekmecesinde
   **Aylık** satırı ve **Ödemeler** sekmesi, "CSV indir" dosyasında
   **Aylık (KDV dahil)** sütunu.

   > Tutar LİSTE SATIRINDA değil. 29.11.2026'da onaylı tasarım panosu
   > sütunları "Ad / Unvan · Tür · Durum · Oluşturma tarihi"ne indirdi;
   > tutar seçili kaydın çekmecesine taşındı
   > (`app/panel/platform/musteriler/page.tsx`). Bu satır eskiden
   > "satırlarda aylık tutar" diyordu ve kabulü yapan kişi olmayan bir
   > sütunu arıyordu (30.11.2026, yerel kabul turunda ölçüldü).
2. **Teknik personele geçin:**
   <http://127.0.0.1:3126/onizleme-oturum?kullanici=cccc1111-0000-4000-8000-000000000001&devam=/panel/platform/musteriler>
3. Aynı ekranda beklenen: **hiçbir tutar yok**, "Gelire göre" seçeneği
   yok, çekmecede **Ödemeler sekmesi yok**, CSV'de **o sütun hiç yok**.
   Ölçülen CSV başlıkları:

   | Oturum | Başlık satırı |
   | --- | --- |
   | Finans yetkilisi | `…;Durum;`**`Aylık (KDV dahil)`**`;Yenileme;Kayıt` |
   | Teknik personel | `…;Durum;Yenileme;Kayıt` |

   **Paket adı, lisans durumu ve kalan AI kredisi görünmeye devam eder.**
4. Adresi elle yazmayı deneyin:
   `…/musteriler/11111111-1111-4111-8111-111111111111?pencere=odemeler`
   → sekme açılmaz, yerine yetki uyarısı çıkar. Tutar sayfa kaynağına da
   (HTML/RSC) girmez; menüden gizlemek tek başına yeterli değil.

> Not: `sira=gelir` taşıyan bir adres teknik rolde sıralamayı düşürür —
> o sıralama finans verisinden türüyor. Beklenen davranış.

## Akış 3 — ArvoLab'a özel planlı bakım duyurusu

*Finans yetkilisi ya da teknik personel — ikisinde de `sistem` alanı açık.*

1. <http://127.0.0.1:3126/panel/platform/bakim>
2. Doldurun: başlık (ör. "ArvoLab planlı bakım"), mesaj, **Başlangıç /
   Bitiş** (Türkiye saati; varsayılan yarın +2 saat), **Hedef ürünler**
   → yalnızca **ArvoLab**.
3. **Bakımı yayımla.** Bildirim: *"Bakım duyurusu yayımlandı (ArvoLab)"*.
4. Geçmiş kartında kayıt belirir:
   - aralık Türkiye saatiyle, durum rozeti **Planlandı**,
   - **Panel bildirimi · Tamamlandı · 1 gitti**,
   - **E-posta · Tamamlandı · 2 gitti** (iki kanal AYRI).
   - Ürün süzgeci: `Tümü 1 · ArvoOS 0 · ArvoLab 1 · ArvoARC 0 · ArvoCal 0`.
5. Postaların nereye gittiğini görün — dışarı çıkmadılar:

```bash
curl -s http://127.0.0.1:3129/__kayit | python3 -m json.tool
```

   Ölçülen çıktı: `uye@akademi.test` (ArvoLab lisansı açık kurumun
   yetkilisi) ve `ayse@ornek.test` (bireysel ArvoLab abonesi) — toplam 2.
   **`yetkisiz@ornek.test` (Ege Danışmanlık) yok** — ArvoLab lisansı yok.
   `mehmet@ornek.test` de yok: o ArvoARC abonesi.

### Denemeye değer üç kenar durum

- **Geçersiz aralık:** bitişi başlangıçtan önceye alın → sunucu reddeder,
  *"Bitiş, başlangıçtan sonra olmalı."*
- **Kanal hatası ve yeniden deneme:** bir adresi düşürtün, yayımlayın,
  sonra düzeltip "Düşenleri yeniden dene"ye basın. Panel kanalı
  "Tamamlandı" kalır, e-posta "Kısmen gitti" olur ve yeniden deneme
  **yalnızca düşen alıcıyı** toplar:

```bash
curl -s -X POST -H 'Content-Type: application/json' -d '{"dusen":"akademi.test"}' http://127.0.0.1:3129/__ayar
```

```bash
curl -s -X POST -H 'Content-Type: application/json' -d '{"dusen":null}' http://127.0.0.1:3129/__ayar
```

- **Çift tıklama:** "Bakımı yayımla"ya iki kez basın → ikinci duyuru
  açılmaz, ikinci posta çıkmaz.

---

## Bu önizlemede neyin kanıtı yok

- **Depolama:** PGlite'ta Supabase Storage yok; dekont bağlantısı yetkiye
  bakarak üretiliyor ama gerçek kova politikasının kanıtı değil.
- **ArvoLab köprüsü:** kapalı, bu yüzden lisans sekmesinde kalan AI
  kredisi `—` görünür. "Gerçek sıfır" ve "Sınırsız" hâlleri birim
  testlerinde (`tests/unit` → `krediDurumu`).
- **Sütun düzeyinde yetkiler:** düzenek Supabase varsayılanını taklit
  ediyor; sütun yetkisi yalnızca canlıda var.

Ölçülmüş kabul sonuçları: `docs/kanit/butunlesik-kabul.md`.
