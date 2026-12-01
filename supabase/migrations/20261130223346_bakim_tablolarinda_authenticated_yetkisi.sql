/*
  BAKIM TABLOLARINDA VE ÖZET GÖRÜNÜMÜNDE authenticated'IN FAZLA
  YETKİSİ ALINIYOR (30.11.2026, 20261130130628'in ardından ölçüldü).

  Eskiden `authenticated` bu iki tabloda ve özet görünümünde SEKİZ
  hakkın tamamına sahipti: SELECT, INSERT, UPDATE, DELETE, TRUNCATE,
  REFERENCES, TRIGGER, MAINTAIN. Niyet bu değildi — nesneleri kuran
  migration `grant select, insert` ve `grant select` yazıyor.
  Fazlalığın kaynağı şu: Supabase `public` şemasında yeni
  tablolara/görünümlere varsayılan olarak ALL veriyor
  (pg_default_acl), ve o migration'ın temizlik satırı
  `revoke all … from public, anon` yalnızca PUBLIC ile anon'u
  kapsıyor. `authenticated` hiç dokunulmadığı için varsayılan
  yerinde kaldı, arkadan gelen `grant`'ler de zaten var olanın
  üstüne yazdığı için hiçbir şeyi değiştirmedi. Canlıda ölçüldü:
  izinler DOĞRUDAN verilmiş (grantor postgres), rol üyeliğiyle
  devralınan bir şey yok.

  BU BİR AÇIK DEĞİLDİ, AMA YETKİ TEK KATMANA İNMİŞTİ. RLS açık ve
  tablolarda yalnızca SELECT/INSERT politikası var, bu yüzden
  UPDATE ile DELETE satır bulamıyor. İki şey yine de yanlıştı:

   - TRUNCATE RLS'E TABİ DEĞİL. Bugün erişilebilir bir yol yok
     (PostgREST yalnızca select/insert/update/delete konuşuyor,
     oturum sahibine ham SQL yolu açık değil), ama korumanın
     tamamını "o yoldan SQL çalıştırılamıyor" varsayımına
     dayandırmak, AGENTS.md'deki "yetki üç yerdedir, üçü de
     gerekir" kuralının tersi.
   - Sonradan eklenecek bir UPDATE/DELETE politikası, yazarın
     beklediğinden geniş açılırdı: yetki katmanı zaten açık
     olduğu için politikayı yazan kişi tek kapıyı açtığını
     sanırken ikisini birden açmış olurdu.

  Görünümde fazlalığın ayrı bir anlamı var: `platform_bakim_ozeti`
  `security_invoker = true` ile kurulu, yani alttaki tablonun
  RLS'i çağıranın yetkisiyle işliyor. Görünüme yazma hakkı bugün
  bir şey yapmıyor (gruplayan bir görünüm güncellenemez), ama
  TRUNCATE ve MAINTAIN orada da gereksiz duruyordu.

  Aynı durum `platform_duyurulari` ve `platform_musteri_notlari`
  gibi aynı yolla kurulmuş eski tablolarda da var; bu migration
  BİLEREK yalnızca bakım üçlüsünü düzeltiyor (dar kapsam).
  Varsayılan kuralın (pg_default_acl) kendisi de değiştirilmiyor:
  o, bütün şemayı etkileyen ayrı bir karar.

  GEREKEN YETKİ KODDAN OKUNDU, tahmin edilmedi
  (app/panel/platform/bakim):

    platform_bakim_duyurulari — kullanıcı oturumu INSERT (actions.ts
      satır 177) ve SELECT (page.tsx satır 69-80) yapıyor. `yayimlandi`
      güncellemesi SUNUCU ANAHTARIYLA (actions.ts satır 204), yani
      authenticated'ın UPDATE'e ihtiyacı yok.
    platform_bakim_gonderimleri — bütün yazmalar sunucu anahtarıyla
      (insert satır 94, update satır 107). Kullanıcı oturumu yalnızca
      okuyor.
    platform_bakim_ozeti — kullanıcı oturumu okuyor (page.tsx satır
      92): teslim sayıları şeritte buradan geliyor. Yalnızca SELECT.

  service_role'a dokunulmuyor: gönderim satırlarını, `yayimlandi`
  damgasını ve yeniden deneme talebini o yazıyor.
*/

/* revoke + yeniden grant, tek tek revoke yerine: hangi hakların
   varsayılandan geldiğini saymak yerine kapıyı kapatıp yalnızca
   gerekeni açmak, bir sonraki Postgres sürümünün ekleyeceği yeni
   bir hakka (MAINTAIN 17'de geldi) karşı da dayanıklı. */
revoke all on table public.platform_bakim_duyurulari from authenticated;
grant select, insert on table public.platform_bakim_duyurulari to authenticated;

revoke all on table public.platform_bakim_gonderimleri from authenticated;
grant select on table public.platform_bakim_gonderimleri to authenticated;

/* Görünüm de `on table` ile ele alınıyor: Postgres görünümleri bu
   dilbilgisinde tablo sayıyor, ayrı bir anahtar sözcük yok. */
revoke all on table public.platform_bakim_ozeti from authenticated;
grant select on table public.platform_bakim_ozeti to authenticated;
