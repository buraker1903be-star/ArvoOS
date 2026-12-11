-- OTOMATİK NOT DÜZELTMESİNİ GERİ ALMA (#349) — VERİ DEĞİŞTİRİR.
-- Canlıda çalıştırmak için kurum sahibinin AYRI ve AÇIK onayı gerekir.
-- Yedekteki notların gövdesini ve bildirimlerin metnini özgün hâline döndürür; yalnızca gövdesi
-- hâlâ "Geri dönen müşteri" olanları (düzeltmeden sonra elle değiştirilmiş
-- bir nota dokunmaz). İşlemi açık bırakır.
begin;

update public.crm_internal_comments c
set body = y.eski_govde
from private.otomatik_not_yedegi y
where y.comment_id = c.id
  and c.body = 'Geri dönen müşteri';

update public.notifications n
set message = b.eski_mesaj
from private.otomatik_not_bildirim_yedegi b
where b.notification_id = n.id
  and n.message = 'Geri dönen müşteri';

select
  (select count(*) from private.otomatik_not_yedegi)                              as yedekte,
  (select count(*) from public.crm_internal_comments c
     join private.otomatik_not_yedegi y on y.comment_id = c.id
    where c.body = y.eski_govde)                                                   as ozgun_haline_donen,
  (select count(*) from public.notifications n
     join private.otomatik_not_bildirim_yedegi b on b.notification_id = n.id
    where n.message = b.eski_mesaj)                                                as bildirim_ozgun_haline_donen;
-- Uyuşuyorsa: commit;  (yedek tablo bilerek silinmez)
-- Uyuşmuyorsa: rollback;
