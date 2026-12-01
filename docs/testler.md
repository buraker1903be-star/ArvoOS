# Testler

<!-- AGENTS.md'den taşındı: her oturumda okunması gerekmeyen ayrıntılar. Metin değiştirilmeden, olduğu gibi aktarıldı. -->

`tests/unit/` yalnızca saf mantık modülleri içindir (Next/React/Supabase'e
dokunmayanlar). Bir hata düzeltince onu sabitleyen testi de ekleyin.

**`olarak()` bir `islem()` içinde çağrılmaz.** `olarak` kendi işlemini
açıp sonunda geri alıyor; bir `islem`'in içinde çağrıldığında DIŞ işlemi de
geri alıyor ve o noktadan sonraki her ifade kuralsız duruma bakıyor. Kuralı
kurup iki kez okuyan bir test ikinci okumada yanlış şeyi ölçüyor ve yeşil
kalıyor (06.10.2026'da üç dosyada vardı). `islem` içinde rol değiştirmek
için `rol(db, "authenticated", kullanici)` kullanın.

**`rol()` işlem dışında çağrılırsa test sessizce sahip olarak koşar.**
`set local role` yalnızca bir işlemin içinde geçerli; `islem()` olmadan
çağrılan `rol(db, "authenticated", kullanici)` hiçbir şey yapmıyor ve
sorgu veritabanı sahibiyle (RLS atlanarak) çalışıyor. Test yeşil
kalıyor ama ölçtüğü şey yok: 10.10.2026'da teklif liste görünümünün
"başka kurum göremez" senaryosu böyle yazıldı ve yabancı kullanıcı iki
satırı da gördü. `reddedilir()` de aynı sebeple işlem ister
(savepoint). Erişim sınayan her senaryo `islem()` içinde yazılır.

**Döküm artık TABLO, GÖRÜNÜM ve SÜTUN yetkilerini de taşıyor**
(01.12.2026). Dışa aktarma betiği her tablo/görünüm için
`revoke all on table … from public, anon, authenticated, service_role`
ve yalnızca canlıda var olan hakların `grant`'ini yazıyor; sütun
düzeyindeki haklar da (`grant select (…) on …`) tablodan sonra geliyor.
Düzenekteki toplu grant (`SUPABASE_VARSAYILAN_YETKI`) artık Supabase'in
VARSAYILANINI taklit ediyor, son sözü döküm söylüyor.

Eskiden betik yalnızca fonksiyon yetkilerini üretiyordu ve bir görünümü
anon'a kapatan tek şey migration'ın kendi `revoke` satırıydı: döküm
yenilendi diye o migration'ı listeden çıkarmak, "anon görünüme
erişemiyor" senaryosunu hiçbir şey ölçmeyen bir teste çeviriyordu
(11.10.2026, `crm_talep_liste`). Bedeli dökümün hiç yenilenememesiydi —
28.10.2026'dan 01.12.2026'ya kadar 41 migration birikti. Ölçüldü: döküm
yenilendikten sonra yetki satırları dökümden silinirse 8 dosyadaki 12
senaryo düşüyor (`bakim-yetkileri`, `sozlesme-onaylari`,
`platform-duyurulari`, `platform-musteri-notlari`, `urun-para-ayari`,
`maas-hakedis`, `paytr-kart-saklama`, `bakim-duyurusu`), yani yetki
gerçekten dökümden geliyor ve beklenen ret 42501 ile çıkıyor.

**Eski bir migration'ı yeniden uygulamak yeni korumayı düşürebilir.**
`tests/db/` dosyalarındaki `MIGRATIONLAR` listesi anlık görüntünün
ÜSTÜNE uygulanıyor: listede `create or replace function` içeren eski bir
migration varsa, aynı işlevin anlık görüntüdeki yeni gövdesini eski
hâline döndürür. Test o korumayı hiç sınamamış olur ama yeşil kalır —
09.10.2026'da `20261006190207` konuşma koruma işlevini eski sütun
listesiyle yeniden yaratıp çöp kutusu sütunlarının korumasını
düşürüyordu. Bir işlevi değiştiren migration'ı listeye SONDAN ekleyin ya
da eski olanı listeden çıkarın; kuralın gerçekten yürürlükte olduğunu
reddedilme bekleyen bir senaryoyla kanıtlayın. **`npm run
check:db-testleri` bunu CI'da denetliyor** (09.10.2026'da eklendi);
bilerek eski gövdeyle koşan bir satırın sonuna `govde-tamam: <sebep>`
yazılır.

**Bir işlevi yeniden yazarken gövdeyi anlık görüntüden alın**, eski bir
migration dosyasından değil. Çöp kutusu migration'ı konuşma korumasını
20261006190207'deki gövdeden türetti ve arada eklenmiş `okunmamis`
satırını düşürdü: koruma canlıda iki gün yoktu ve düzenek eski dosyayı
yeniden uyguladığı için test bunu söylemedi.

`tests/db/` (`npm run test:db`) canlı şemayı PGlite'a kurar ve akışları gerçek
fonksiyon/tetikleyicilerle, Supabase rolleriyle (anon, authenticated) koşar.
Bir tabloya koruma (tetikleyici, RLS) eklerken o tabloya yazan **meşru** yolların
senaryosu burada yeşil kalmalı; 19.09.2026'da teklif dondurma kuralı yalnızca
saldırı senaryolarıyla sınandı ve müşterinin onayını canlıda kırdı. Yeni
kuralı önce anlık görüntüye uygulayıp testleri çalıştırın.

**PGlite TEK BAĞLANTILIDIR; eşzamanlılık orada ölçülemez.** İki oturum
arasındaki kilitlenme, bir işlemin ötekini beklemesi ve READ
COMMITTED'ta her ifadenin kendi anlık görüntüsünü alması `tests/db`'nin
göremediği şeyler — "iki oturum" diye yazılan bir PGlite testi aslında
tek oturumda koşar ve yeşil kalır. Böyle bir kural sınanacaksa
`tests/pg/` (`npm run test:pg`): geçici bir gerçek PostgreSQL kümesi
kurulur (initdb + pg_ctl, unix soketi, canlıya dokunulmaz), şema
`tests/db/ortam.mjs`'teki AYNI sırayla yüklenir ve her oturum kendi
`psql` süreci olur. Küme bulunamazsa testler atlanır (çıkış 0) ve
nedeni yazılır. İlk kullanıcısı fiyat yayımının kapsam kilidi
(28.11.2026): onayla yazma arasına giren bir taslak.
