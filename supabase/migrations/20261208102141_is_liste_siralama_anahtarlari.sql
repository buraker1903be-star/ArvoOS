-- İşler listesi: Öncelik, Aşama, İlerleme ve Sorumlu sütunlarına sıralama anahtarı (08.12.2026).
--
-- Bu dört sütun 03.12.2026'dan beri listede görünüyor ama sıralanamıyordu:
-- değerleri sunucuda SAYFA BAŞINA hesaplanıyordu (adımlar, ek sorumlular)
-- ve bellekte sıralamak "yüklenmiş grubun sırası" olurdu (AGENTS.md, Liste
-- sayfaları). Liste artık kaydırdıkça grup grup yükleniyor; sıralama
-- süzgece uyan BÜTÜN kayıtlar üzerinde, gruplar ayrılmadan önce yapılmalı.
-- Bu yüzden anahtarlar görünüme ekleniyor ve sıralama veritabanında:
--
--   oncelik_sirasi    düşük 1 · normal 2 · yüksek 3 · acil 4 (iş önceliği;
--                     metin sırası "high < low < normal < urgent" olurdu).
--   asama_sirasi      güncel aşamanın iş akışındaki sırası: tamamlanmamış
--                     İLK görevin aşaması, aşamalar ilk göründükleri
--                     sırayla numaralı (lib/operasyon-panosu isAsamalari ile
--                     aynı kural; aşama adı yoksa görev adı). Bütün görevler
--                     bitmişse aşama sayısı + 1 (listede "Tamamlandı"), görevi
--                     olmayan işte boş (en sona).
--   ilerleme_yuzdesi  tamamlanan görev / görev × 100, yuvarlanmış
--                     (ops-shared adimIlerlemesi ile aynı; görev yoksa 0).
--   sorumlu_adlari    asıl ve ek sorumluların adları alfabetik sırayla,
--                     virgülle; birden çok sorumlu varsa bu dizgi
--                     karşılaştırılıyor. Atanmamış iş boş (en sona).
--
-- Görünüm security_invoker kalır (RLS çağıranın yetkisiyle). Yeni sütunlar
-- SONA ekleniyor: create or replace view yalnızca sona ekleyebilir.
-- operasyon_is_suz görünümün satır tipini döndürüyor; aynı gövdeyle yeniden
-- yazılıyor ki yeni sütunları da taşısın (gövde canli-sema.sql'den).
--
-- Yan sorgular yalnızca kendi işinin satırlarına bakar: operation_steps
-- workflow_id dizini, operation_workflow_assignees birincil anahtarı
-- (workflow_id, employee_id) ile.

create or replace view public.operasyon_is_liste with (security_invoker=true, security_barrier=true) as
 SELECT w.id,
    w.organization_id,
    w.title,
    w.customer_name,
    w.description,
    w.status,
    w.priority,
    w.start_date,
    w.due_date,
    w.delivered_at,
    w.created_at,
    w.contract_id,
    w.assigned_employee_id,
    w.waiting_party,
    w.waiting_since,
    COALESCE(adim.toplam, 0::bigint) AS adim_toplam,
    COALESCE(adim.tamam, 0::bigint) AS adim_tamam,
    COALESCE(mesaj.okunmamis, 0::bigint) AS okunmamis_mesaj,
    sozlesme.opportunity_id,
    sozlesme.invoice_id,
        CASE
            WHEN private.arvo_musteri_verisi_acik(w.organization_id, 'crm'::text) THEN musteri.contact_phone
            ELSE NULL::text
        END AS contact_phone,
        CASE
            WHEN private.arvo_musteri_verisi_acik(w.organization_id, 'crm'::text) THEN musteri.contact_email
            ELSE NULL::text
        END AS contact_email,
    w.updated_at,
        CASE w.priority
            WHEN 'low'::text THEN 1
            WHEN 'normal'::text THEN 2
            WHEN 'high'::text THEN 3
            WHEN 'urgent'::text THEN 4
            ELSE 2
        END AS oncelik_sirasi,
    asama.sira AS asama_sirasi,
        CASE
            WHEN COALESCE(adim.toplam, 0::bigint) > 0 THEN round(adim.tamam::numeric * 100::numeric / adim.toplam::numeric)::integer
            ELSE 0
        END AS ilerleme_yuzdesi,
    sorumlu.adlar AS sorumlu_adlari
   FROM operation_workflows w
     LEFT JOIN LATERAL ( SELECT count(*) AS toplam,
            count(*) FILTER (WHERE s.is_completed) AS tamam
           FROM operation_steps s
          WHERE s.workflow_id = w.id) adim ON true
     LEFT JOIN LATERAL ( SELECT count(*) AS okunmamis
           FROM customer_file_messages m
          WHERE m.workflow_id = w.id AND m.sender_type = 'customer'::text AND m.read_at IS NULL) mesaj ON true
     LEFT JOIN ops_contracts sozlesme ON sozlesme.id = w.contract_id
     LEFT JOIN ops_opportunities musteri ON musteri.id = sozlesme.opportunity_id
     LEFT JOIN LATERAL ( SELECT
                CASE
                    WHEN count(*) = 0 THEN NULL::integer
                    WHEN count(*) FILTER (WHERE NOT g.is_completed) = 0 THEN count(DISTINCT g.anahtar)::integer + 1
                    ELSE count(DISTINCT g.anahtar) FILTER (WHERE g.sort_order <= (
                        SELECT min(a.sort_order) FROM operation_steps a WHERE a.workflow_id = w.id AND NOT a.is_completed))::integer
                END AS sira
           FROM ( SELECT s.sort_order,
                    s.is_completed,
                    lower(regexp_replace(btrim(COALESCE(NULLIF(btrim(s.phase_title), ''::text), s.title)), '\s+'::text, ' '::text, 'g'::text)) AS anahtar
                   FROM operation_steps s
                  WHERE s.workflow_id = w.id) g) asama ON true
     LEFT JOIN LATERAL ( SELECT string_agg(e.full_name, ', '::text ORDER BY lower(e.full_name), e.full_name) AS adlar
           FROM hr_employees e
          WHERE e.id = w.assigned_employee_id
             OR e.id IN ( SELECT a.employee_id
                   FROM operation_workflow_assignees a
                  WHERE a.workflow_id = w.id)) sorumlu ON true;

CREATE OR REPLACE FUNCTION public.operasyon_is_suz(p_org uuid, p_desen text, p_sorumlu text)
 RETURNS SETOF operasyon_is_liste
 LANGUAGE sql
 STABLE
AS $function$
  select w.*
  from public.operasyon_is_liste w
  where w.organization_id = p_org
    and w.status <> 'cancelled' and w.status <> 'archived'
    and (
      p_desen is null
      or w.title ilike '%' || p_desen || '%'
      or w.customer_name ilike '%' || p_desen || '%'
    )
    and (
      p_sorumlu is null
      or (p_sorumlu = 'atanmamis' and w.assigned_employee_id is null
          and not exists (select 1 from public.operation_workflow_assignees a where a.workflow_id = w.id))
      or w.assigned_employee_id::text = p_sorumlu
      or exists (
        select 1 from public.operation_workflow_assignees a
        where a.workflow_id = w.id and a.employee_id::text = p_sorumlu
      )
    )
$function$;
