-- 'İNCELEME' SINIFINDAKİ NOTLAR (#349) — SALT OKUNUR, AMA İÇERİK DÖNDÜRÜR.
-- Not gövdesini gösterir: canlıda çalıştırmak için kurum sahibinin AYRI ve
-- AÇIK onayı gerekir ve sonuç dışarı aktarılmaz. Her satırda hangi koşulun
-- tutmadığı yazar; karar her not için (düzelt / olduğu gibi bırak) elle verilir.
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
select id, organization_id, opportunity_id, created_at, edited_at, bicim,
       ilk_satir, son_satir, ara_satirlar, baglam_dogru, yazan_olusturan, zaman_dogru, duzenlenmemis, kesilmemis,
       body
from siniflandirma
where sinif = 'inceleme'
order by organization_id, created_at;
