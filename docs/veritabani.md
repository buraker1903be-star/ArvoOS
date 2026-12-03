# Veritabanı

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

Migration'lar `supabase/migrations/` altında. Yeni dosyayı **`npm run db:new -- <ad>`**
ile açın; sürümü son migration'ın ardına kendisi yerleştirir (elle yazılan
damgalarda "…250000" gibi geçersiz saatler oluştu). `npm run check:migrations`
CI'da çalışır. Mevcut bir migration düzenlenmez; yenisi eklenir. Yeni tablo eklerken RLS'i açıp
politikalarını aynı migration'da yazın.

**Uygulanmamış migration denetimi** (02.11.2026). Migration'lar SQL
Editor'den elle uygulanıyor ve 29.10.2026'daki otomatik proforma
migration'ı canlıya dört gün uygulanmadan kaldı: proforma müşteriye
gitmedi, sebep yalnızca sunucu günlüğündeydi. Artık Sistem sağlığı →
Veritabanı (ve konsol ana sayfasının Sorunlar kuyruğu) kodun beklediği
tabloları, sütunları, işlevleri ve tetikleyicileri canlıda arıyor
(`platform_sema_eksikleri`). Bakılan nesneler `lib/migration-izleri.json`'da,
`tests/db/ortam.mjs`'teki `BEKLEYEN_MIGRATIONLAR`'dan üretiliyor: listeye bir
migration ekleyince **`npm run migration:izleri`** çalıştırın —
`check:migrations` dosya güncel değilse CI'ı düşürüyor. Denetim yalnızca
YARATILAN nesneye bakar; kısıt/politika değişikliği ya da var olan bir
işlevin yeniden yazılması buradan görünmez.

**ArvoARC 19 Eylül 2026'dan beri ayrı Supabase projesinde** (`obaskcdxaaezjglayash`;
ArvoOS `oahshpkgdzrraqdzjqau`'da kaldı). Bu projedeki `arc_*` tabloları geçişten
kalma salt okunur yedek: onlara migration yazmayın, kod eklemeyin. ArvoARC'ın kurum,
lisans, modül ve personel kopyasını `lib/arc-bridge.ts` yazar (Platform sayfası
köprünün durumunu gösterir). Ayrıntı: ArvoARC/AYRILMA.md.

Bu deponun migration'ları şemanın tamamını kurmaz (`crm_contracts`, `crm_proposals`, `hr_employees`,
`organization_memberships` gibi çekirdek tabloların `CREATE`'i hiçbir
migration'da yok). Canlı şemanın tam anlık görüntüsü
`supabase/schema/canli-sema.sql`: ArvoARC'taki `scripts/sema-disa-aktar.sql`
bu projede çalıştırılır ve çıktısı iki betikle dosyaya çevrilir — ikisi
de hedef depoyu ikinci argümandan alır:

```
eval "$(supabase db dump --linked --dry-run 2>&1 | grep '^export PG')"
```

```
/opt/homebrew/opt/libpq/bin/psql -q -A -t -X -v ON_ERROR_STOP=1 -f ../ArvoARC/scripts/sema-disa-aktar.sql -o /tmp/dokum.txt
```

```
node ../ArvoARC/scripts/sema-kaydet.mjs /tmp/dokum.txt .
```

```
node ../ArvoARC/scripts/sema-katalog.mjs .
```

`db dump --dry-run` hiçbir şey yazmıyor, yalnızca geçici bir oturum rolü
için `export PG*` satırlarını basıyor; `eval` onları alıyor. Yolun
tamamı salt okunur. SQL Editor'den de çalıştırılabilir ama sonuç
**"Download CSV"** ile indirilmeli (hücreyi elle kopyalamayın: tırnak
kaçışları bozuluyor) — `psql -o` ile dosya bayt bayt aynı geliyor ve ara
adım hiç olmuyor.

Bir fonksiyonun canlıdaki gövdesini ya da bir tablonun
gerçek sütunlarını oradan okuyun — buradaki eski migration'dan değil.
Migration uyguladıktan sonra anlık görüntüyü yenileyin; akış testleri onu
kurar.

**Görünümün satır tipini döndüren fonksiyon dökümde SONRA gelir.**
`returns setof crm_talep_liste` yazan bir fonksiyon (liste süzgeçleri
böyle) görünümden önce yazılırsa dökümden kurulan veritabanı hiç ayağa
kalkmaz: 13.10.2026'da 423 akış testi tek hatayla düştü (`type
"crm_talep_liste" does not exist`). Dışa aktarma betiği bunu artık
katalogdan ayırıyor (ArvoARC/scripts/sema-disa-aktar.sql); yeni bir
döküm almadan önce betiğin güncel olduğundan emin olun.

**plpgsql gövdesi sütunları çalışma anında denetler.** Var olmayan bir sütuna
başvuran fonksiyon oluşurken hata vermez, ilk çağrıda düşer. Yeni ya da
değiştirilmiş her fonksiyonu gerçek tablo yapısıyla en az bir kez çalıştırın;
`submit_site_lead` bu yüzden 5 gün boyunca her geçerli başvuruyu düşürdü.

**security definer fonksiyonun yetkisini açıkça yazın.** Postgres yeni
fonksiyonu varsayılan olarak herkese (`public`) açar. Her security definer
fonksiyonun ardından `revoke all … from public, anon` ve yalnızca gereken
rollere `grant` yazın; anon'a açılan fonksiyon kendi yetki kontrolünü
yapmalıdır.
