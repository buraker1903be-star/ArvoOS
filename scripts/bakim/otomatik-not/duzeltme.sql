-- OTOMATİK NOT DÜZELTMESİ (#349) — VERİ DEĞİŞTİRİR.
-- Canlıda çalıştırmak için kurum sahibinin AYRI ve AÇIK onayı gerekir;
-- önce sayim.sql çalıştırılıp sonuç onaylanmış olmalı. Yalnızca #346
-- canlıda yeni not biçimini kullanmaya başladıktan sonra: dosya bunu
-- başta kendisi denetler (ön koşul) ve tutmazsa hiçbir şey yazmadan durur.
--
-- Ne yapar:
--   1. Yalnızca 'otomatik' sınıfındaki notların özgün gövdesini
--      private.otomatik_not_yedegi'ne yazar (geri alma için).
--   2. Bu notların gövdesini "Geri dönen müşteri" yapar. Satırın kimliği,
--      yazarı, tarihi ve edited_at'i DEĞİŞMEZ (sistem düzeltmesi, kullanıcı
--      düzenlemesi değil). 'inceleme', 'elle' ve 'yeni' notlara dokunmaz.
--   3. Bu notlardan üretilmiş BİLDİRİMLERİ de düzeltir: bildirim metnini
--      private.arvo_bildirim_metni yorumun ilk 300 karakterinden kopyalıyor,
--      yani ayrıntı alıcıların bildirim kayıtlarında da duruyor. Yalnızca
--      metni hâlâ yorumun ilk 300 karakteri olan bildirimler; özgün metin
--      private.otomatik_not_bildirim_yedegi'ne yazılır.
--      GİDEN ANLIK BİLDİRİMLER (arvo_push_duyur) GERİ ALINAMAZ.
--   4. Sonuç sayılarını gösterir ve İŞLEMİ AÇIK BIRAKIR: sayılar sayımla
--      uyuşuyorsa operatör "commit;", uyuşmuyorsa "rollback;" yazar.
--
-- İkinci kez çalıştırmak zararsız: yedekte olan not yeniden yedeklenmez,
-- gövdesi zaten sabit olan not yeniden yazılmaz.
-- Geri alma: geri-alma.sql.
begin;

-- ÖN KOŞUL: #346 canlıda yeni not biçimini kullanıyor olmalı. Değilse
-- temizlik sırasında eski biçimde yeni notlar yazılmaya devam eder.
-- Koşul tutmazsa işlem hata verir ve HİÇBİR ŞEY YAZILMAZ (operatör "rollback;").
do $$
declare
  ilk_yeni timestamptz;
begin
  -- İlk YENİ biçimli not: bu düzeltmenin daha önce sabit metne çevirdiği
  -- eski notlar sayılmaz (yedekte duruyorlar), yoksa ikinci çalıştırma
  -- kendi düzeltmesine takılırdı.
  if to_regclass('private.otomatik_not_yedegi') is null then
    select min(c.created_at) into ilk_yeni
    from public.crm_internal_comments c
    where c.body = 'Geri dönen müşteri';
  else
    execute $q$
      select min(c.created_at)
      from public.crm_internal_comments c
      where c.body = 'Geri dönen müşteri'
        and not exists (select 1 from private.otomatik_not_yedegi y where y.comment_id = c.id)
    $q$ into ilk_yeni;
  end if;
  if ilk_yeni is null then
    raise exception 'Ön koşul tutmadı: canlıda henüz yeni biçimde ("Geri dönen müşteri") not yok; #346 yayında değil ya da yayından sonra hiç not yazılmadı. Düzeltme yapılmadı.';
  end if;
  -- İlk yeni nottan SONRA KOD tarafından eski biçimde yazılmış not var mı.
  -- Yalnızca kodun yazdığı notlar (talebi oluşturan, talepten en geç 10 dk
  -- sonra, talep bağlamında): elle yapıştırılmış eski bir metin engellemez.
  if exists (
    select 1
    from public.crm_internal_comments c
    join public.crm_opportunities o on o.id = c.opportunity_id
    where c.created_at > ilk_yeni
      and (string_to_array(c.body, E'\n'))[1] ~ '^Geri dönen müşteri: bu telefon numarasıyla geçmişte .+ bulundu\.$'
      and c.context_type = 'request' and c.context_id = c.opportunity_id
      and c.created_by = o.created_by
      and c.created_at between o.created_at and o.created_at + interval '10 minutes'
  ) then
    raise exception 'Ön koşul tutmadı: ilk yeni biçimli nottan (%) sonra kod eski biçimde not yazmış; eski kod hâlâ bir yerde çalışıyor olabilir. Düzeltme yapılmadı.', ilk_yeni;
  end if;
end $$;

create table if not exists private.otomatik_not_yedegi (
  comment_id uuid primary key,
  organization_id uuid not null,
  opportunity_id uuid not null,
  eski_govde text not null,
  duzeltildi_at timestamptz not null default now()
);
create table if not exists private.otomatik_not_bildirim_yedegi (
  notification_id uuid primary key,
  comment_id uuid not null,
  eski_mesaj text not null,
  duzeltildi_at timestamptz not null default now()
);
-- Yedekler eski metni, yani sızan ayrıntıyı taşıyor: hiçbir uygulama rolü okuyamaz.
alter table private.otomatik_not_yedegi enable row level security;
alter table private.otomatik_not_bildirim_yedegi enable row level security;
revoke all on table private.otomatik_not_yedegi from public, anon, authenticated;
revoke all on table private.otomatik_not_bildirim_yedegi from public, anon, authenticated;

with
-- SINIF:BAŞLA
-- Otomatik "geri dönen müşteri" notlarının sınıflandırması (#349).
-- Bu blok sayim.sql ve duzeltme.sql'de BİREBİR aynı olmalı;
-- tests/db/otomatik-not-temizligi.test.mjs bunu denetliyor.
--
-- Sınıflar:
--   otomatik : eski kodun yazdığı not; metin İMZASI ve yazılış ÜSTVERİSİ
--              birlikte tutuyor. Düzeltilir.
--   inceleme : metnin bir kısmı tutuyor ama imza ya da üstveri eksik
--              (elle düzenlenmiş, başka biri yazmış, talepten çok sonra
--              yazılmış, ek satır eklenmiş, kesilmiş, farklı bağlam).
--              DOKUNULMAZ; elle karar verilir.
--   yeni     : #349 sonrası sabit not ("Geri dönen müşteri"). Dokunulmaz.
--   elle     : adayların geri kalanı (ör. personelin kendi yazdığı
--              "Geri dönen müşteri, geçen ay da aradı."). Dokunulmaz.
--
-- Metin imzası (üç tarihsel biçimin ortak iskeleti, bkz. docs/otomatik-not-temizligi.md):
--   ilk satır  ^Geri dönen müşteri: bu telefon numarasıyla geçmişte .+ bulundu\.$
--   ara satır  yalnızca "Son temas: ….", "Son kayıtlar:", "• …", "…ve N kayıt daha."
--   son satır  birebir "Bu not talep girişinde otomatik eklendi."
-- Üstveri (notu yazan kod: crm/actions.ts → createOpportunity → noteReturningCustomer):
--   context_type = 'request' ve context_id = opportunity_id
--   created_by = talebi oluşturan kişi
--   created_at, talebin oluşturulmasından en geç 10 dakika sonra
--   edited_at boş (sonradan elle düzenlenmemiş)
--   gövde 3900 karakterden kısa (kod gövdeyi 3900'de kesiyordu; kesilmiş not imzasız kalır)
siniflandirma as (
  select s.*,
    case
      when s.body = 'Geri dönen müşteri' then 'yeni'
      when s.ilk_satir and s.son_satir and s.ara_satirlar
       and s.baglam_dogru and s.yazan_olusturan and s.zaman_dogru and s.duzenlenmemis and s.kesilmemis then 'otomatik'
      when s.ilk_satir or s.son_satir then 'inceleme'
      else 'elle'
    end as sinif,
    case
      when s.body ~ '\(toplam [^)]*\)' then 'B1/B2 (tutarlı)'
      when s.ilk_satir then 'B3 (tutarsız)'
      else null
    end as bicim
  from (
    select c.id, c.organization_id, c.opportunity_id, c.body, c.created_by, c.created_at, c.edited_at,
      (string_to_array(c.body, E'\n'))[1] ~ '^Geri dönen müşteri: bu telefon numarasıyla geçmişte .+ bulundu\.$' as ilk_satir,
      (string_to_array(c.body, E'\n'))[array_length(string_to_array(c.body, E'\n'), 1)] = 'Bu not talep girişinde otomatik eklendi.' as son_satir,
      coalesce((
        select bool_and(satir ~ '^(Son temas: .+\.|Son kayıtlar:|• .+|…ve [0-9]+ kayıt daha\.)$')
        from unnest((string_to_array(c.body, E'\n'))[2:array_length(string_to_array(c.body, E'\n'), 1) - 1]) as satir
      ), true) as ara_satirlar,
      (c.context_type = 'request' and c.context_id = c.opportunity_id) as baglam_dogru,
      (c.created_by = o.created_by) as yazan_olusturan,
      (c.created_at >= o.created_at and c.created_at <= o.created_at + interval '10 minutes') as zaman_dogru,
      (c.edited_at is null) as duzenlenmemis,
      (length(c.body) < 3900) as kesilmemis
    from public.crm_internal_comments c
    join public.crm_opportunities o on o.id = c.opportunity_id
    where c.body like 'Geri dönen müşteri%'
       or c.body like '%Bu not talep girişinde otomatik eklendi.%'
  ) s
)
-- SINIF:BİT
insert into private.otomatik_not_yedegi (comment_id, organization_id, opportunity_id, eski_govde)
select id, organization_id, opportunity_id, body
from siniflandirma
where sinif = 'otomatik'
on conflict (comment_id) do nothing;

update public.crm_internal_comments c
set body = 'Geri dönen müşteri'
from private.otomatik_not_yedegi y
where y.comment_id = c.id
  and c.body = y.eski_govde;

insert into private.otomatik_not_bildirim_yedegi (notification_id, comment_id, eski_mesaj)
select n.id, y.comment_id, n.message
from public.notifications n
join private.otomatik_not_yedegi y
  on n.category = 'internal_comment'
 and n.metadata->>'comment_id' = y.comment_id::text
 and n.message = left(y.eski_govde, 300)
on conflict (notification_id) do nothing;

update public.notifications n
set message = 'Geri dönen müşteri'
from private.otomatik_not_bildirim_yedegi b
where b.notification_id = n.id
  and n.message = b.eski_mesaj;

-- Doğrulama: yedekteki her not ve bildirim artık sabit metinde mi.
select
  (select count(*) from private.otomatik_not_yedegi)                                  as yedekte,
  (select count(*) from public.crm_internal_comments c
     join private.otomatik_not_yedegi y on y.comment_id = c.id
    where c.body = 'Geri dönen müşteri')                                               as sabit_metinde,
  (select count(*) from public.crm_internal_comments c
     join private.otomatik_not_yedegi y on y.comment_id = c.id
    where c.body <> 'Geri dönen müşteri')                                              as yedekte_ama_degismemis,
  (select count(*) from private.otomatik_not_bildirim_yedegi)                         as bildirim_yedekte,
  (select count(*) from public.notifications n
     join private.otomatik_not_bildirim_yedegi b on b.notification_id = n.id
    where n.message = 'Geri dönen müşteri')                                            as bildirim_sabit_metinde;
-- Sayılar sayim.sql'deki 'otomatik' toplamıyla uyuşuyorsa:  commit;
-- Uyuşmuyorsa:                                               rollback;
