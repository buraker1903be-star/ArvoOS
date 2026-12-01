# Liste ve genel bakış sayfaları

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

## Liste sayfaları

Dört büyük liste (talepler, teklifler, sözleşmeler, işler) 11.10.2026'da
aynı yapıya geçti. Yeni bir liste yazarken ya da bunlara dokunurken:

- **Süzme, sayma ve sayfalama SUNUCUDA.** Kurumun bütün kayıtlarını
  çekip bellekte süzmek, kayıt sayısı büyüdükçe yavaşlamakla kalmıyor;
  PostgREST'in satır tavanına çarptığı gün sayılar sessizce eksiliyor
  (`npm run check:rakamlar` bu sınıfı arıyor). Sayfa boyu ve son sayfa
  hesabı `lib/liste-sayfalama.ts`'te.
- **Arama için düz bir GÖRÜNÜM.** Müşteri adı, e-posta ve telefon
  fırsat kaydında, temsilci adı personel tablosunda; PostgREST tek bir
  `or` içinde ana tabloyla gömülü tabloyu birleştiremiyor. Görünümler:
  `crm_talep_liste`, `crm_teklif_liste`, `crm_sozlesme_liste`,
  `operasyon_is_liste`. Hepsi `security_invoker` — RLS çağıranın
  yetkisiyle işliyor; invoker OLMAYAN bir görünüm tablo RLS'ini atlar.
- **Telefon araması rakam anahtarıyla.** Veritabanı
  `arvo_search_digits` ile on haneli yerel numaraya iniyor; arama
  terimi de aynı indirgemeden geçmeli (`lib/liste-arama.ts`), yoksa
  telefonla arama hiçbir şey bulmaz.
- **Kartın sayıları ÖZET İŞLEVİNDEN**, listeden değil: sayfalanmış
  listeden hesaplanan "ortalama" sessizce "bu sayfanın ortalaması"
  olur. Şerit sayıları ise `head` sorgularından ve listeyle AYNI
  süzgeç kümesinden gelir — iki ayrı yerde kurulan süzgeç, listede bir
  şey gösterip rozette başka sayı yazmanın en kolay yolu.
- **Yan sorgu, kullanacağı dizinin BAŞ sütununu da bağlamalı.** Liste
  görünümlerindeki `lateral` sayaçları (adımlar, okunmamış mesaj, son
  yorum, cari hareketleri) sayfalamadan ÖNCE, süzgece uyan her satır
  için bir kez işliyor; dizine oturmayan biri listeyi tek başına
  yavaşlatıyor. Talep görünümünün yorum yan sorgusu yalnızca
  `opportunity_id` ile süzüyordu, dizin ise
  `(organization_id, opportunity_id, created_at DESC)`: baş sütun
  bağlanmadığı için `max()` her talebin bütün yorumlarını okuyordu
  (20 000 satırda 188 ms → 4 ms, `20261011141558`). Yeni bir yan sorgu
  yazarken `canli-sema.sql`'deki dizine bakıp sütun sırasını eşleyin.
- **Türetilmiş kural NEREDE yaşayacak, üç seçenek var ve üçü de
  kullanıldı.** Yalnızca kendi satırına bakıyorsa üretilmiş sütun
  (`crm_proposals.teklif_grubu` — indekslenebilir). Başka tabloya
  bakıyorsa görünümün ifadesi (`sozlesme_grubu`: iş akışının durumuna
  da bakıyor) — bu durumda TypeScript'teki ikiziyle arasına ORTAK BİR
  ÖRNEK TABLOSU konur (`tests/fixtures/*-gruplari.json`), iki test
  birden aynı tabloyu sınar. Kural bir listeyse (aşama kümeleri) işleve
  PARAMETRE olarak geçilir; SQL'e kopyalanmaz.

## Genel bakış sayfaları

Dört genel bakış (CRM, operasyon, finans, ana ekran) 11–12.10.2026'da
listelerle aynı yapıya geçti:

- **Kartın sayıları ÖZET İŞLEVİNDEN, listesi altı satırdan.**
  `crm_genel_bakis_ozeti`, `operasyon_genel_bakis_ozeti`,
  `cari_tahsilat_ozeti`. Eskiden kurumun bütün kayıtları çekilip her
  sayı bellekte hesaplanıyordu; satır tavanına çarpıldığı gün kartlar
  ve grafikler sessizce eksiliyordu.
- **Grafik dilimleri veritabanında, Türkiye gününe göre.** Ekran
  yalnızca boş günleri dolduruyor (`gunlukSeriDilimler`). İki taraf
  aynı gün sınırını kullanmazsa günün ilk ve son kaydı yanlış dilime
  düşer. Beklenen günü testte ELLE hesaplamayın, tohumun yazdığı
  satıra sorun: UTC'de 21:00'den sonra iki takvim ayrışıyor.
- **Görünümden okurken sütunları sayın.** Liste görünümlerinin yan
  sorguları (adım, mesaj, son yorum, cari hareketi) `select("*")` ile
  boşuna işliyor; sütun istenmeyince Postgres yan sorguyu tamamen
  atıyor. Kart adım yüzdesi gösteriyorsa görünümü, göstermiyorsa
  tabloyu okuyun.
- **Her sınırsız okuma hata değil.** Prim (ömür boyu biriken bakiye),
  cari bakiyesi ve taksit merdiveni bilerek tüm zamanları okuyor;
  pencereyle daraltmak para hesabını bozar. Böyle bir okumanın
  gerekçesi dosyada yazılı olmalı, yoksa bir sonraki "iyileştirme"
  onu sessizce kırar.
