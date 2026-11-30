# Planlı bakım (Yönetim Merkezi)

Referans paketin "Planlı Bakım" dilimi. Ekran **Sistem → Planlı bakım**
(`/panel/platform/bakim`); kural `lib/konsol/bakim-duyurusu.ts`, sunucu
işlemi `app/panel/platform/bakim/actions.ts`, tablolar migration
`20261130130628`.

## Neden ayrı bir ekran

Konsolda zaten "Kurumlara duyuru" var (`/panel/platform/duyuru`) ve
serbest metin için duruyor: tek hedef, zaman aralığı yok. Bakımın
söylemesi gereken şey metin değil **saat** — "ArvoLab 3 Aralık
02:00–04:00 arası kapalı" — ve birden fazla ürünü birden
ilgilendirebiliyor.

Altyapı ortak, ikinci bir kopya yazılmadı:

| Parça | Nereden geliyor |
| --- | --- |
| Alıcı kuralı (ürünün lisansı açık kurumlar) | `lib/platform-duyuru.ts` · `duyuruAlicilari` |
| Panel bildirimi yazma | `lib/panel-bildirimi.ts` · `panelBildirimiYaz` |
| Kurumun posta adresi | `lib/konsol/kurum-yetkilileri.ts` (duyuru ekranından buraya alındı) |
| E-posta gönderimi | `lib/eposta-gonder.ts` |

## Kurallar

- **Saatler Europe/Istanbul.** Kutular `datetime-local`; girdi
  `yerelAni()` ile Türkiye saatinden ana çevriliyor, gösterim
  `istanbulDateTime()` ile. Sunucu UTC'de koşuyor: dilimsiz okunan bir
  "02:00" üç saat kayardı.
- **Geçersiz aralık sunucuda reddediliyor** (`bakimDogrula`) ve
  veritabanı da reddediyor (`platform_bakim_araligi`). Üst sınır 30 gün.
- **Hedef en az bir, en çok dört ürün.** Kod adları `arvoos`,
  `arvolab`, `arc`, `randevu`; ekranda ArvoOS / ArvoLab / ArvoARC /
  **ArvoCal**. (Ürünün adı ArvoCal, kodu `randevu` — AGENTS.md.)
  Kısıtta `coalesce(array_length(...), 0)` var: boş dizide
  `array_length` NULL döndüğü için `between` kısıtı "yanlış" demiyor ve
  hiçbir ürüne gitmeyen duyuru kabul ediliyordu.
- **Alıcılar sunucuda, mevcut ürün üyeliklerinden.** Panel bildirimi
  hedef ürünlerin lisansı açık kurumlarına; e-posta o kurumların
  yetkililerine + hedef ürünlerin **bireysel abonelerine**.
- **Yayımlama yetkisi sunucuda:** kurucu + `sistem` alanı
  (`konsolAlaniniDogrula`). Menüden gizlemek yetmez.

## Tekilleştirme: üç kural, üçü de veritabanında

1. `platform_bakim_duyurulari.istek_anahtari` benzersiz → **çift
   tıklama** ikinci duyuru açmıyor; ikinci gönderim var olan kaydı
   buluyor.
2. `platform_bakim_gonderimleri (duyuru_id, kanal, hedef)` benzersiz →
   aynı alıcı aynı kanalda **bir kez**; birden fazla hedef üründe olan
   kişi de bir kez. **Eşzamanlı yayım** ve **yeniden deneme** de
   buradan eleniyor.
3. Panel bildiriminin kendi yineleme anahtarı (`dedupeKey`).

Satır **önce** açılıyor (talep), **sonra** gönderiliyor: çakışan istek
hiç göndermiyor. "Önce oku sonra yaz" iki istek arasında yarışırdı.

## İki kanal ayrı

Her alıcı × kanal için bir gönderim satırı var ve rozetler
`platform_bakim_ozeti` görünümünden (duyuru × kanal başına tek satır)
geliyor — gönderim satırlarının tamamını çekmek satır tavanı sorusunu
geri getirirdi. Kanal durumları: gönderim yok / gönderiliyor /
tamamlandı / kısmen gitti / gönderilemedi.

- Bir kanal düşerse öteki **tamam** kalıyor; "Düşenleri yeniden dene"
  yalnızca düşen alıcıları topluyor, başarılı alıcıya ikinci posta
  gitmiyor.
- **Yeniden deneme de alıcıyı TALEP EDİYOR** (`public.bakim_gonderim_talebi`,
  20261130135545). İlk hâlinde düşen satırlar okunup gönderiliyordu:
  yayımlamada satırı INSERT açtığı için yarış yoktu, yeniden denemede
  satır zaten açık — iki tıklama aynı listeyi okuyup aynı adrese iki
  posta gönderirdi. Karar artık tek bir `update … returning`'de:
  satırı `hata` → `gonderiliyor` çeviren gönderiyor, ikinci istek
  satır kilidinde bekleyip koşulu yeniden değerlendirince o satırı
  hiç almıyor. Gönderim ortasında düşmüş (5 dakikadan eski)
  `gonderiliyor` satırları da alınıyor, yoksa o alıcı bir daha hiç
  denenmezdi. Ölçümü
  `tests/pg/bakim-yeniden-deneme-esanzamanli.test.mjs` (PGlite tek
  bağlantılı; eşzamanlılık orada ölçülemez).
- Teslim satırlarını yalnızca sunucu anahtarı yazıyor; kurucu okuyor
  ama **düzeltemiyor** — teslim durumu bir ölçüm, elle doldurulacak bir
  alan değil.
- E-posta anahtarı yoksa satır **açılmıyor** ("gönderilemedi" demek,
  anahtar girilince denenecek bir işi hata göstermek olurdu).

## Ölçüm

`npm run test:unit` (10 birim testi),
`tests/pg/bakim-yeniden-deneme-esanzamanli.test.mjs` (3 senaryo:
eşzamanlı yeniden deneme, bayat satır, fonksiyon yetkisi),
`tests/db/bakim-duyurusu.test.mjs`
(5 senaryo: geçersiz aralık, boş/yanlış ürün kodu, çift anahtar, alıcı
tekilliği, RLS + görünüm yetkisi, teslim satırının elle
değiştirilemediği).

Kabul ölçümü: `scripts/bakim-kabulu.mjs` (ayrıntı
`docs/kanit/bakim/olcum.json`), sahte e-posta sağlayıcısıyla
(`scripts/sahte-posta.mjs`) — gerçek müşteriye posta gitmiyor ama
e-posta kanalı gerçekten çalışıyor.

```
node scripts/sahte-posta.mjs &
ARVOOS_ONIZLEME=1 ARVOOS_ONIZLEME_DB=1 RESEND_API_KEY=onizleme-sahte \
  RESEND_API_URL=http://127.0.0.1:3129 npx next dev -p 3126
node scripts/bakim-kabulu.mjs --taban=http://localhost:3126
node scripts/bakim-kabulu.mjs --taban=http://localhost:3126 --kor-deneme
```

Yetkisiz koşu önizlemeyi `ARVOOS_ONIZLEME_KISITLI=musteriler,destek,urunler,finans`
ile açar (sistem alanı kapalı) ve `--kisitli` ile koşar.

**Kör deneme** 6. senaryoda tekilleştirmeyi devre dışı bırakıyor
(ikinci gönderim yeni anahtarla): ölçüm o turda DÜŞMELİ, yoksa
denetim kördür. Ölçülen: 2 duyuru, 2 fazla posta → kusur bildirildi.
Yetkisiz koşudaki "doğrudan çağrı yazmadı" cümlesinin kör olmadığını
7. senaryo kanıtlıyor: aynı gönderim yetkili oturumda **yazıyor**.

## Düzenekte bulunan üç hata (ürün kodunda değil)

Ölçüm kurulurken önizlemenin kendisi yanlış ölçüyordu; üçü de
düzeltildi, yoksa doğru çalışan kod "bozuk" görünüp "düzeltilecekti":

- `insert(...).select(...).single()` önizlemede **dizi** döndürüyordu
  (gerçek Supabase tek nesne verir) → "duyuru kaydedilemedi".
- `.contains()` süzgeci desteklenmiyordu → ürün süzgeci sessizce her
  kaydı gösteriyordu.
- `auth.admin.getUserById` her zaman `null` dönüyordu → kuruma giden
  postanın alıcısı hiç bulunamıyor, yalnızca bireysel aboneye
  gidiyordu.

Ayrıca kabul betiğinin ilk hâli geçersiz aralık senaryosunu her zaman
geçiriyordu: gerekçeyi sayfanın gövdesinde arıyordu ve formun "Bitiş
(Türkiye saati)" **etiketine** takılıyordu. Artık bildirim kutusundan
okunuyor.

## Kapsam dışı

Yıllık yenileme politikası bu dilimde ele alınmadı.
