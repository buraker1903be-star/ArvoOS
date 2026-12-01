# Çok para birimi: geçiş, dağıtım penceresi ve geri dönüş

Dört migration, iki uygulama sürümü ve aralarındaki aralık. Bu
dosyadaki her satır `tests/db/` altında ölçülmüştü; ölçülmeyen bir
cümle buraya yazılmadı.

> **ARALIK 28.11.2026'DA KAPANDI; ölçümü 01.12.2026'da kaldırıldı.**
> Geçişin on migration'ı canlıya uygulandı ve 01.12.2026'da döküm
> (`supabase/schema/canli-sema.sql`) yenilendi: hepsi artık dökümün
> içinde, `BEKLEYEN_MIGRATIONLAR` listesinden çıktılar. "Aralık"
> şemasını kurmanın yolu listeden migration kesmekti; döküm yetişince o
> yol kalmadı (migration'ı geri almak gerekirdi). Aralığı ölçen üç dosya
> bu yüzden kaldırıldı — `para-birimi-gecis-sirasi` ve
> `yayin-sirasi-provasi` tümüyle, `fiyat-surum-araligi`'nın "eklemeli
> şema" yarısı. Yarım kalmış bir ölçüm, sessizce yeşil kalan bir teste
> dönerdi. Aşağıdaki tablolar o koşuların çıktısı; artık KAYIT, ölçüm
> değil. Geçişin kalıcı sonuçları (önce güncelle-yoksa ekle, imzanın
> veritabanından okunması, bileşik anahtar, ödeme birimi denetimi)
> aşağıdaki diğer dosyalarda sabitlenmeye devam ediyor.

Ölçüm dosyaları:

| Dosya | Ne sabitliyor |
| --- | --- |
| ~~`tests/db/para-birimi-gecis-sirasi.test.mjs`~~ | Migration bağımlılıkları ve uygulama sırası (kaldırıldı 01.12.2026) |
| `tests/db/fiyat-surum-araligi.test.mjs` | İki uygulama sürümü (aralık yarısı kaldırıldı 01.12.2026) |
| `tests/db/fiyat-eski-uygulama-uyumu.test.mjs` | Canlıdaki sürümün (main @ `5ef77c8e`) ürettiği SQL |
| `tests/db/para-birimi-geri-donus.test.mjs` | Hazırlanmış geri dönüş betiği |
| `tests/db/fiyat-para-birimi.test.mjs` | Bileşik anahtar ve kapsamlı yayım |
| `tests/db/odeme-para-birimi.test.mjs` | Ödeme onayında para birimi denetimi |

## 1. Migration'lar: gerçek bağımlılıklar ve uygulama sırası

Sıra: **114027 → 120350 → 122145 → 122230.**

| # | Dosya | Ne yapıyor | Gerçek bağımlılığı | Eksikse ne olur |
| --- | --- | --- | --- | --- |
| 1 | `20261128114027_fiyat_listesi_para_birimi` | `platform_fiyat_listesi.para_birimi` + ISO kısıtı; fiyat geçmişine birim; geçmiş tetikleyicisi | Yok (yalnızca canlı şema) | — |
| 2 | `20261128120350_lisans_para_birimi_ve_usd_anahtari` | Lisans satırlarına `para_birimi`; `platform_urun_para_ayarlari` (RLS + kurucu politikaları) | Yok (yalnızca canlı şema) | — |
| 3 | `20261128122145_fiyat_para_birimi_anahtari` | Birincil anahtar → `(kod, para_birimi)`; kapsam imzası `kod:birim:tutar`; `fiyat_kapsam_cozumle` 3 sütun; `fiyat_kapsam_yayimla` birim eşleşmesi | **#1** (sütun), ayrıca canlıda uygulanmış `20261127182525` + `20261127191104` | **Uygulama anında** hata: `para_birimi` sütunu yok (ölçüm: madde 1) |
| 4 | `20261128122230_odeme_para_birimi_dogrulamasi` | `private.para_birimi_coz`; iki dönem açma işlevi + havale onayında birim denetimi | **#2** (lisans sütunları) | Ön koşul bloğu düşürüyor: *"Önce 20261128120350 uygulanmalı"* |

İki çift var ve çiftler **birbirinden bağımsız**: fiyat tarafı (1→3) hiç
uygulanmamışken ödeme tarafı (2→4) çalışıyor, tersi de doğru. Zorunlu
olan, her çiftin **kendi içindeki** sıra.

**#4'e ön koşul bloğu neden eklendi.** plpgsql gövdesi sütunları
çalışma anında denetliyor (AGENTS.md). Ön koşul olmasaydı #2 olmadan
uygulanan #4 **hata vermeden** geçer, SQL Editor "Success" der ve iş
ilk havale onayında düşerdi — sebebi yalnızca sunucu günlüğünde.
29.10.2026'daki proforma migration'ı dört gün uygulanmadan kaldığı için
bu sınıf hata bu depoda zaten ölçülü.

## 2. Dağıtım penceresi: iki sürüm × iki şema

Uygulamanın yeni sürümü Vercel'e çıkıyor, migration'lar SQL Editor'den
elle uygulanıyor; arada bir **aralık** var. "Eklemeli şema" = #1 ve #2
uygulandı, #3 henüz uygulanmadı.

| Yol | Eklemeli şema · **yeni** sürüm | Eklemeli şema · **eski** sürüm | Bileşik şema · **yeni** sürüm | Bileşik şema · **eski** sürüm |
| --- | --- | --- | --- | --- |
| Fiyat okuma (konsol) | ✅ | ✅ tek satır görüyor | ✅ | ⚠️ `maybeSingle` iki satırda hata; USD tutarını TL sanıyor |
| Taslak kaydetme | ✅ güncelle-yoksa-ekle | ✅ `on conflict (kod)` | ✅ | ❌ `no unique or exclusion constraint` |
| Taslağı geri alma | ✅ birim süzgeçli | ✅ tek satır | ✅ | ⚠️ iki birimi birden geri alıyor |
| Yayından kaldırma | ✅ | ✅ | ✅ | ⚠️ iki birimi birden düşürüyor |
| Yayım (kapsam imzalı) | ✅ imza `kod:tutar` | ✅ imzasız çağrı | ✅ imza `kod:birim:tutar` | ✅ imzasız çağrı |
| Site fiyat okuma | ✅ TRY süzgeçli | ✅ | ✅ | ⚠️ USD satırı TL tablosunu eziyor |
| **USD fiyatı girme** | ❌ anahtar tek sütunlu (anlaşılır mesaj) | ❌ | ✅ | ❌ |
| Havale onayı (birim denetimi) | ✅ #4 uygulandıysa | ✅ | ✅ | ✅ |

İki şeyi bu tablo değiştirdi:

1. **`upsert` kaldırıldı.** Çatışma hedefi o anki birincil anahtarla
   birebir eşleşmek zorunda: `on conflict (kod)` bileşik şemada,
   `on conflict (kod, para_birimi)` eklemeli şemada düşüyor — yani
   upsert uygulamayı tek bir şema sürümüne çiviliyor. Yeni sürüm
   **önce güncelle, yoksa ekle** yapıyor ve iki şemada da çalışıyor.
2. **Kapsam imzası veritabanından okunuyor.** Biçim iki yerde
   yaşarken (uygulama + yayım işlevi) aralıkta ayrışıyordu: işlev
   `kod:tutar`, uygulama `kod:birim:tutar` üretiyor, imza hiç tutmuyor
   ve **yayım düğmesi hiç çalışmıyordu**. Artık imza
   `platform_fiyat_kapsam_imzasi()` çağrısından geliyor; önizlemeye
   giden, geri gelen ve RPC'ye gönderilen değer aynı metin. Okunamazsa
   düğme kapalı kalıyor — yanlış kapsamla yayımlamaktansa durmak doğru.

**Aralığın bilinen sınırı:** #3 uygulanmadan **USD fiyatı girilemiyor**
(aynı kodun ikinci satırı tek sütunlu anahtarı çiğniyor). Kabul
edilebilir, çünkü USD satışı yayımlanmış bir USD fiyatı istiyor
(`lib/satis-para-birimi.ts`), yani o aralıkta USD zaten kapalı.
Kurucuya ham `duplicate key` değil nedeni yazılıyor: *"USD fiyatı
henüz açılamıyor: fiyat listesinin para birimi geçişi tamamlanmadı."*

## 2b. Yayın sırası provası (ölçüm, 28.11.2026)

Geçiş on migration'a yayıldı. Aşağıdaki tablo ELLE YAZILMADI:
`tests/db/yayin-sirasi-provasi.test.mjs` her adımda şemayı sıfırdan
kurup altı yolu deniyor ve bu satırları yazdırıyordu. Dosya 01.12.2026'da
kaldırıldı (yukarıdaki nota bakın); tablo o koşunun kaydı.

| Adım | eski yazma | yeni yazma | USD satırı | yeni yayım | beklenti | birim kapısı |
| --- | --- | --- | --- | --- | --- | --- |
| S0 · geçiş öncesi | evet | evet | hayır | evet | hayır | hayır |
| S1 · `20261128114027` fiyat listesi para birimi | evet | evet | hayır | evet | hayır | hayır |
| S2 · `20261128120350` lisans birimi + USD anahtarı | evet | evet | hayır | evet | hayır | hayır |
| S3 · `20261128122145` bileşik anahtar | **hayır** | evet | **evet** | evet | hayır | hayır |
| S4 · `20261128122230` ödeme birimi denetimi | hayır | evet | evet | evet | hayır | **evet** |
| S5 · `20261128133418` ISO kısıtları | hayır | evet | evet | evet | hayır | evet |
| S6 · `20261128140008` tahsilat kırılımı | hayır | evet | evet | evet | hayır | evet |
| S7 · `20261128150343` beklenen tutar | hayır | evet | evet | evet | **evet** | evet |
| S8 · `20261128151822` ilk satın alma serbest | hayır | evet | evet | evet | evet | evet |
| S9 · `20261128153345` kiracı güncelleme | hayır | evet | evet | evet | evet | evet |
| S10 · `20261128164703` aylık tahsilat kırılımı | hayır | evet | evet | evet | evet | evet |

Okunuşu:

- **Yeni sürüm her adımda çalışıyor** — yazma da yayım da. Dağıtım ile
  migration arasındaki hiçbir ara durumda kör nokta yok.
- **Eski sürüm S3'e kadar çalışıyor.** S3'ten sonra `on conflict (kod)`
  düşüyor ve eski sürüme dönmek şema geri alınmadan mümkün değil.
- **USD fiyatı ancak S3'ten sonra girilebiliyor**: ikinci birim satırı
  tek sütunlu anahtarı çiğniyor. Yani USD satışı S3'ten önce
  açılamıyor; S1–S2 aralığı TRY için tamamen güvenli.
- **Ödeme birimi kapısı S4'te**, **beklenen tutar S7'de** açılıyor.

## 3. Geri dönüş

### Üç senaryo (28.11.2026, provası ölçüldü)

Geri dönüşün ne olduğu, **nerede durduğuna** bağlı. Üç durak var ve
üçünün cevabı farklı. Üretimde bugün koşan sürüm `main @ 5ef77c8e`
(Vercel `dpl_2nkGdn6vy6RxEgVXsRiRdDQb75nf`, `yonetim.arvo-os.com`); bir
önceki Production dağıtımı `d8244105` ve rollback adayı.

| | Nerede | Geri dönüş | Hedef dağıtım | Şemaya dokunulur mu |
| --- | --- | --- | --- | --- |
| **A** | Dokuz eklemeli migration uygulandı, yeni sürüm **dağıtılmadı** | **Hiçbir şey yapma.** Eski sürüm o dokuzla çalışıyor | — (zaten `5ef77c8e` koşuyor) | Hayır |
| **B** | Yeni sürüm dağıtıldı, `122145` ve `164703` **uygulanmadı** | **Yalnızca Vercel'den geri dön** | **BİRİNCİL: `5ef77c8e`** · yedek: `d8244105` | Hayır |
| **C** | `122145` ve `164703` **uygulandı** | Vercel'den dönmek **yetmez**; aşağıdaki iki kapı ayrı ayrı sorulur | **BİRİNCİL: `5ef77c8e`** · yedek: `d8244105` | Evet |

### Geri dönüş hedefi: `5ef77c8e` birincil, `d8244105` yedek

**Düzeltme (28.11.2026).** Bu plan bir ara B senaryosunun hedefini
`d8244105` yazıyordu. **Yanlıştı.** `d8244105` (PR #334) bugün koşan
sürümün BİR ÖNCESİ; yayından sonra ona dönmek **bir adım fazla** geri
gitmek, yani #335'in bütün Yönetim Merkezi işini de geri almak olur.

Doğru kural:

- **Birincil hedef: `5ef77c8e`** — `dpl_2nkGdn6vy6RxEgVXsRiRdDQb75nf`,
  bugün `yonetim.arvo-os.com`'a bağlı olan ve **yayın öncesinde canlıda
  çalışan** dağıtım. "Geri dönmek" tanım gereği buraya dönmektir:
  yayının geri alınması, bir önceki yayının da geri alınması değil.
- **Yedek hedef: `d8244105`** — `dpl_Ezw1hm2aSwmdGEcKvkbJbSkiBrro`
  (PR #334). Yalnızca `5ef77c8e` de kullanılamaz hâldeyse (örn. o
  dağıtımın kendisinde ayrı bir arıza çıkarsa) kullanılır. Rollback
  adayı olarak duruyor; `4bc40e23` ve `e766de8b` daha eski adaylar.

Yayından önce ön kontrol: `5ef77c8e`'nin dağıtım kimliğinin hâlâ
`yonetim.arvo-os.com`'a bağlı olduğu doğrulanır (salt okunur), çünkü
araya başka bir yayın girerse birincil hedef de değişir.

**A — dağıtımdan önce.** Dokuzun hepsi eski sürümün gördüğü sözleşmeyi
korur: sütunlar eklemeli, `status_check` üst küme, `transfer_fields`
gevşiyor, beklenti koruması yalnızca `old.beklenen_tutar is not null`
iken fırlıyor, tahsilat özetinin eski anahtarları duruyor ve eski sürüm
`currency` değerini açıkça yazdığı için varsayılanın kalkması onu
etkilemiyor. Ölçüm: `tests/db/fiyat-eski-uygulama-uyumu.test.mjs` (9),
`tests/db/fiyat-surum-araligi.test.mjs` (11). Geri dönüş kararı
verilirse yapılacak bir şey yok; dokuz migration yerinde kalabilir,
çünkü hiçbiri eski sürümü kırmıyor.

**B — dağıtım sonrası, iki geç migration öncesi.** Bu, geçişin
**en güvenli** durağı: uygulama katmanı tek tıkla geri alınabilir
(Vercel → `d8244105`), şema hiç değişmemiştir ve yeni sürümün yazdığı
veri (ödeme isteği beklentisi, lisans para birimi) eski sürüm
tarafından okunmaz ama **bozulmaz** da. Yayın sırasını bu yüzden
"dokuz → dağıtım → iki" kuruyoruz: pencerenin büyük kısmı B'de geçiyor.

**C — iki geç migration da uygulandıktan sonra.** Burada iki ayrı
kırılma var ve ikisi de eski sürümü vuruyor:

1. `122145` anahtarı `(kod, para_birimi)` yapıyor → eski sürümün
   `on conflict (kod)` yazması düşüyor (`urunler/actions.ts:74`, `:149`).
2. `164703` `platform_tahsilat_aylik`ı düşürüp **ay × birim** dönen yeni
   bir işlevle değiştiriyor → eski sürümün üç çağıranı (`rapor/page.tsx:87`,
   `tahsilat/page.tsx:128`, `lib/aylik-musteri-raporu.ts`) birim sütunsuz
   şekli bekliyor.

İki hazır betik birlikte çalıştırılır; **aralarında bağımlılık yok,
sıra önemsiz**:

```
supabase/geri-donus/20261128122145-geri-al.sql
supabase/geri-donus/20261128164703-geri-al.sql
```

**Prova: `tests/db/dagitim-sonrasi-geri-donus.test.mjs` (5 senaryo).**
Ölçülenler:

- Geri dönüş ÖNCESİ iki yolun ikisi de kırık: fiyat upsert'i
  `no unique or exclusion constraint` veriyor, aylık işlev `birim`
  sütunlu ve aynı ay için iki satır dönüyor.
- İki betikten SONRA eski sürümün **fiyat kaydetmesi** çalışıyor
  (anahtar `(kod)`, taslak 549.000 yazıldı, `para_birimi` sütunu
  kalıyor ve varsayılan TRY devreye giriyor) ve **kapsam imzası** eski
  biçime (`kod:tutar`) dönüyor — yarım bir geri dönüş, geri dönüş
  değil.
- İki betikten SONRA eski sürümün **aylık tahsilat raporu** çalışıyor:
  13 ay = 13 satır, `birim` sütunu yok, yedi eski sütun yerinde, yetki
  yalnızca `service_role`.
- **Geri dönüşün bedeli sayıyla:** eski işlev birimleri ayırmıyor;
  100.000 TRY + 11.900 USD tek toplama katılıp **111.900** çıkıyor.
  Hata değil, eski davranışın kendisi — ve geri dönüşün neden son çare
  olduğunun kanıtı.
- Betikler **iki kez** çalıştırılabiliyor (kriz anında tekrar denenir).

#### C'de İKİ KAPI AYRI AYRI SORULUR

İki betiğin ölçütü **aynı şey değil** ve karıştırmak para kütüğünde
yanlış rakam demek:

| Betik | Neye bakar | Engel ölçütü |
| --- | --- | --- |
| `20261128122145-geri-al.sql` (fiyat anahtarı) | **USD FİYAT SATIRI** — `platform_fiyat_listesi` | Aynı kodun iki birimde satırı varsa **reddeder** |
| `20261128164703-geri-al.sql` (aylık rapor) | **USD TAHSİLAT KAYDI** — raporun penceresindeki onaylı + bekleyen USD ödemeler | Pencerede bir tek USD kayıt varsa **reddeder** |

Her iki betik de ölçümü KENDİ içinde yapıp düşüyor; "önce bak sonra
çalıştır" diye bir el adımı yok.

**Yayından önce iki sayı (salt okunur):**

```sql
-- 1) Fiyat anahtarı kapısı: aynı kodun iki birimi var mı?
select kod, count(*) from public.platform_fiyat_listesi group by kod having count(*) > 1;

-- 2) Aylık rapor kapısı: raporun penceresinde USD tahsilat var mı?
select count(*) filter (where status = 'approved') as onayli_usd,
       count(*) filter (where status = 'pending')  as bekleyen_usd
  from public.organization_payment_requests
 where currency = 'USD'
   and coalesce(reviewed_at, created_at) >= date_trunc('month', timezone('Europe/Istanbul', now())) - interval '36 months';
```

Dört bileşim ve cevapları:

| | USD fiyat satırı | USD tahsilat | Fiyat anahtarı | Aylık rapor |
| --- | --- | --- | --- | --- |
| **C1** | yok | yok | **Geri al** | **Geri al** |
| **C2** | var | yok | **Reddedilir** → ileri düzeltme | **Geri al** |
| **C3** | yok | var | **Geri al** | **Reddedilir** → ileri düzeltme |
| **C4** | var | var | **Reddedilir** | **Reddedilir** |

Ölçüm: `tests/db/dagitim-sonrasi-geri-donus.test.mjs` (7 senaryo) —
C2 ve C3 iki yönde de sınandı, bekleyen USD havalenin de kapıyı
kapattığı ayrıca ölçüldü (rapor onu "bekleyen" serisinde gösteriyor).

#### C3/C4 · Rapor USD tahsilat içeriyorsa eski işlev GERİ YÜKLENMEZ

Eski gövde birimleri ayırmıyor, hepsini tek `sum(amount)` içinde
topluyor: 100.000 TRY + 11.900 USD **111.900** çıkar. **Boş bir grafik
kabul edilebilir, yanlış bir toplam edilemez** — para kütüğünde yanlış
rakam, eksik rakamdan kötüdür.

**Para birimi ayrımını KORUYAN ileri yönlü düzeltme:**

1. **Aylık işlevi OLDUĞU GİBİ BIRAK** (ay × birim). Betik zaten
   reddediyor; elle `drop/create` ile zorlamayın.
2. **Uygulama katmanını ileri düzelt:** `5ef77c8e`'ye dönmek yerine
   yeni sürüm üzerinde düzeltici bir dağıtım çıkarın. Rapor ve grafik
   birim birim çalışmaya devam eder; geri dönüş zaten bu tabloda
   "yalnızca uygulama kullanılamaz hâldeyse" diye tanımlı.
3. **Eski sürüme dönmek ZORUNLUYSA** ve rapor USD içeriyorsa, raporun
   DOĞRU olmaması değil ÇALIŞMAMASI seçilir: `npm run db:new` ile
   `platform_tahsilat_aylik(integer)` eski imzasını geri veren ama
   pencerede USD kayıt varken `raise exception` eden bir ara sürüm
   yazılır. Eski sürümün aylık raporu hata ekranı gösterir (kurucu
   nedenini okur), **şeritteki özet sayılar** (`platform_tahsilat_ozeti`,
   birim kırılımlı) doğru kalır ve hiçbir yerde karışık toplam
   görünmez.
4. USD tahsilat kayıtları **hiçbir senaryoda silinmez ya da
   gizlenmez**: tahsil edilmiş para kütükten çıkarılamaz.

C2/C4'te fiyat yazma yolu için seçenekler aşağıda; iki kapı bağımsız
olduğu için biri reddedilirken öteki uygulanabilir.

**C2/C4'te fiyat anahtarı geri dönüşü güvenli DEĞİL → ileri yönlü düzeltme yolu:**

1. **USD satışını anahtardan kapat** (`platform_urun_para_ayarlari`,
   veritabanından; dağıtım beklemiyor). Yeni satın alma USD'ye
   düşmüyor, var olan USD abonelik kendi biriminde kalıyor.
2. **Aylık işlevi geri al** (`20261128164703-geri-al.sql`) — raporu
   çalışır hâle getirir, bağımsızdır.
3. **Fiyat yazma yolu için üç seçenek**, kurucunun kararı:
   - a) **Arşivle, sonra geri al:** `20261128122145-usd-arsivle.sql`
     USD satırlarını `platform_fiyat_listesi_usd_arsivi`'ne taşır
     (fiyat geçmişine dokunmaz), sonra anahtar geri dönüşü çalışır.
     İleri yönde geri yükleme `insert` cümlesi arşiv betiğinin sonunda
     yorum olarak hazır. Ölçüm:
     `tests/db/para-birimi-geri-donus.test.mjs` → *"ARŞİVLE → GERİ AL,
     geçmiş korunuyor, ileri yönde geri yüklenebiliyor"*.
   - b) **Yeni bir migration ile düzelt:** hatayı tespit edip
     `npm run db:new` ile ileri yönlü düzeltme yaz. Varsayılan yol bu.
   - c) **Yeni sürümde kal, fiyat düzenlemesini geçici durdur:** USD
     satışı kapalıyken fiyat yazma yolu yeni sürümde çalışmaya devam
     ediyor; yalnızca eski sürüme dönmek mümkün değil.

**Hangi durumda hangisi:** eski sürüme dönmek ZORUNLU değilse (b) ya da
(c); eski sürüme dönmek zorunluysa ve USD satırları gözden çıkarılabilir
değilse (a). "USD satırlarını topluca sil" hiçbir senaryoda yok.

### Geri alınan iddia

28.11.2026'da bir ara **"USD satırları yayından kaldırılırsa eski
sürüme dönmek güvenli"** yazılmıştı. **Yanlıştı, geri alındı.**
`on conflict (kod)` satırların İÇERİĞİNE değil **anahtara** bakıyor:
veritabanında hiç USD satırı olmasa bile düşüyor
(`fiyat-surum-araligi` → *"tek satır varken bile upsert düşüyor"*).
Yayından kaldırmak yalnızca **site okumasını** düzeltiyor, yazma
yolunu düzeltmiyor.

Ayrıca **canlı fiyatları topluca yayından kaldırmak bir geri dönüş
adımı değil** ve plana girmiyor: yayından kalkan basamak ücretler
sayfasında "Teklif"e düşer, kurulumun "liste fiyatını uygula" tutarı
boşalır. Müşteriye görünen bir değişiklik, sessiz bir tedbir değil.

### Varsayılan: ileri yönlü düzeltme

#3 uygulandıktan sonra **Vercel'den bir önceki dağıtıma dönmek bir geri
dönüş değildir** — eski sürüm o şemada fiyat taslağı kaydedemez. Bu
yüzden varsayılan yol ileri yönlü düzeltme:

1. USD satışını kapat. Anahtar veritabanında
   (`platform_urun_para_ayarlari.usd_satis_acik`), dağıtım beklemiyor;
   kart ve otomatik yenileme zaten kapalı. Kapanınca yeni satış TRY'ye
   döner, mevcut abonelikler kendi biriminde kalır.
2. Gerekiyorsa USD **taslağını** geri al (yayındaki satırlara
   dokunmadan): `taslagiGeriAl`, birim süzgeçli.
3. Hatayı yeni bir migration ile düzelt. Mevcut migration düzenlenmez
   (AGENTS.md).

### Son çare: hazırlanmış şema geri dönüş betiği

`supabase/geri-donus/20261128122145-geri-al.sql` — **numaralı migration
değil**, elle çalıştırılır (numaralı olsaydı her dağıtımda geçişi geri
alırdı). Anahtarı `(kod)`'a döndürüyor ve imza/çözümleme/yayım
işlevlerini `20261127182525` + `20261127191104` hâline alıyor; ondan
sonra **eski sürüm yeniden çalışıyor** (ölçüldü).

- `para_birimi` **sütunu kalıyor**: eski sürüm sütunu yazmıyor,
  varsayılan TRY devreye giriyor; düşürmek fiyat geçmişindeki birimi de
  götürürdü.
- Lisans sütunları ve `platform_urun_para_ayarlari` kalıyor: ödeme
  tarafı fiyat anahtarına bağlı değil.
- Aynı kodun iki birimde satırı varsa betik **hiçbir şey yapmadan
  düşüyor** ve hangi satırın kalacağını kurucuya bırakıyor. Veri
  silmiyor.

### USD kayıtları oluştuktan sonra: geçmiş nasıl korunuyor

Tek sütunlu anahtar aynı kodun ikinci satırını taşıyamaz, yani USD
fiyat satırları yayımlandıktan sonra geri dönüş iki adım:

1. **`supabase/geri-donus/20261128122145-usd-arsivle.sql`** — USD
   satırlarının tamamını (tutar, taslak, yayım anı, kim)
   `platform_fiyat_listesi_usd_arsivi` tablosuna **taşıyor**, listeden
   kaldırıyor. **`platform_fiyat_gecmisi` hiç ellenmiyor:** geçmiş
   zaten orada ve `para_birimi` sütununu taşıyor, yani hangi birimde ne
   zaman ne yayımlandığı kayıtlı kalıyor. Arşiv kurucuya okunur,
   kiracıya ve anon'a kapalı.
2. **`…-geri-al.sql`** — artık geçiyor; anahtar `(kod)`a dönüyor ve
   eski sürümün yazma yolu çalışıyor.

**Tek yönlü bir kayıp değil:** 20261128122145 yeniden uygulandıktan
sonra arşivdeki satırlar listeye geri yazılıyor (hazır `insert`
arşivleme betiğinin sonunda yorumda). Üç adım da ölçülü:
`tests/db/para-birimi-geri-donus.test.mjs` → "ARŞİVLE → GERİ AL, geçmiş
korunuyor, ileri yönde geri yüklenebiliyor".

**Ödeme ve lisans tarafı geri alınmıyor, gerek de yok:** `para_birimi`
sütunları, beklenti sütunları ve ISO kısıtları yerinde kalıyor; eski
sürüm onları yazmıyor, varsayılanlar devreye giriyor. USD ödeme ve
lisans kayıtları olduğu gibi duruyor.

### Uygulanmamış migration denetimi

`npm run migration:izleri` çalıştırıldı; dördü de
`lib/migration-izleri.json`'da. Canlıda eksik kalan bir migration
Sistem sağlığı → Veritabanı ekranında ve konsolun Sorunlar kuyruğunda
görünüyor.

**Denetimin bu geçişteki körlüğü yazılı olsun:** izler yalnızca
YARATILAN nesneye bakıyor (AGENTS.md). #1, #2 ve #4 için bu yeterli
(yeni sütun, yeni tablo, yeni işlev `private.para_birimi_coz`). **#3
için değil:** izleri üç işlev adı ve üçü de zaten var — değişen şey
gövdeleri ve birincil anahtar, ikisi de izlerden görünmüyor. Yani
"#1, #2, #4 uygulandı ama #3 uygulanmadı" hâli ekranda **sorun olarak
çıkmaz**. Uygulandığı şöyle doğrulanır (SQL Editor, tek satır):

```sql
select string_agg(a.attname, ',' order by k.ord)
  from pg_constraint c
  join lateral unnest(c.conkey) with ordinality as k(attnum, ord) on true
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
 where c.conrelid = 'public.platform_fiyat_listesi'::regclass and c.contype = 'p';
```

`kod,para_birimi` → uygulandı. `kod` → uygulanmadı, aralıktayız.
