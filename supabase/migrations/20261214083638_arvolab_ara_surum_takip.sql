-- Takip portalındaki ArvoLab ara sürümü (14.12.2026).
--
-- Uzman metni ArvoLab'da yazıyor; işten açılan çalışmanın PAYLAŞILAN
-- sürümü müşteriye takip portalında gösteriliyor ve müşteri seçtiği metne
-- yorum bırakabiliyor (ArvoLab migration 20261214083132). Sürüm de yorum
-- da ArvoLab'da duruyor; ArvoOS'un bilmesi gereken iki şey var:
--
--   1. Takip kodu hangi işe ait? Portal sunucusu ArvoLab'a iş kimliğiyle
--      sorar; iş kimliği istemciden ALINMAZ (müşteri başka bir işin
--      kimliğini yazıp onun sürümünü okuyabilirdi), koddan türetilir.
--      Kod çözümü öteki portal işlevleriyle (arvo_tracking_sorular) aynı:
--      biçim temizliği, en az 6 karakter, sözleşmenin takibi açık.
--   2. Müşteri yorum yazınca işin operasyon sorumlusu haberdar olsun.
--      ArvoLab kendi kullanıcısına (çalışmanın sahibine) bildirir; ArvoOS
--      paneli ayrıca işin sorumlusuna, iş sayfasına götüren bir bildirim.
--
-- İkisi de yalnızca service_role: takip kapısı (arvo_tracking_guard) hız
-- sınırını uyguladıktan sonra sunucu çağırır.

create or replace function public.arvo_tracking_is(p_tracking_code text)
returns table (workflow_id uuid, organization_id uuid)
language sql
stable
security definer
set search_path to ''
as $function$
  select c.workflow_id, c.organization_id
  from public.crm_contracts c
  where upper(c.tracking_code) = upper(regexp_replace(btrim(coalesce(p_tracking_code, '')), '[^A-Za-z0-9]', '', 'g'))
    and char_length(coalesce(c.tracking_code, '')) >= 6
    and private.arvo_contract_tracking_open(c.status, c.tracking_open_before_signature)
    and c.workflow_id is not null
  limit 1
$function$;
revoke all on function public.arvo_tracking_is(text) from public, anon, authenticated;
grant execute on function public.arvo_tracking_is(text) to service_role;

/*
  Müşteri ara sürüme yorum yazdı: işin operasyon sorumlusuna bildirim.
  Sorumlu yoksa (atanmamış iş) satır yazılmaz; yorum ArvoLab'da ve iş
  sayfasının ArvoLab kartında zaten görünüyor. Kişiye yazılıyor (kurum
  geneline değil): yorum o işi yürüten uzmanın işi.
*/
create or replace function public.arvo_tracking_ara_surum_yorumu_bildir(p_tracking_code text, p_alinti text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  c public.crm_contracts%rowtype;
  v_musteri text;
  v_operasyon_uid uuid;
begin
  select * into c from public.crm_contracts x
  where upper(x.tracking_code) = upper(regexp_replace(btrim(coalesce(p_tracking_code, '')), '[^A-Za-z0-9]', '', 'g'))
    and char_length(coalesce(x.tracking_code, '')) >= 6
    and private.arvo_contract_tracking_open(x.status, x.tracking_open_before_signature)
    and x.workflow_id is not null
  limit 1;
  if c.id is null then
    raise exception 'Takip kodu geçersiz.' using errcode = 'P0002';
  end if;

  select e.user_id into v_operasyon_uid
  from public.operation_workflows w join public.hr_employees e on e.id = w.assigned_employee_id and e.organization_id = w.organization_id
  where w.id = c.workflow_id;
  if v_operasyon_uid is null then
    return;
  end if;
  select o.customer_name into v_musteri from public.crm_opportunities o where o.id = c.opportunity_id;

  insert into public.notifications (organization_id, user_id, audience, category, title, message, action_url, metadata)
  values (c.organization_id, v_operasyon_uid, 'organization', 'musteri_ara_surum_yorumu',
    'Müşteri ara sürüme yorum yazdı',
    coalesce(v_musteri, 'Müşteri') || ' · “' || left(btrim(coalesce(p_alinti, '')), 120) || '”',
    '/panel/operations/' || c.workflow_id::text,
    jsonb_build_object('contract_id', c.id, 'workflow_id', c.workflow_id));
end;
$function$;
revoke all on function public.arvo_tracking_ara_surum_yorumu_bildir(text, text) from public, anon, authenticated;
grant execute on function public.arvo_tracking_ara_surum_yorumu_bildir(text, text) to service_role;
