/*
  HİZMET KATALOĞU VE İŞ AKIŞI SÜRÜMLERİ (12.12.2026, Ayarlar yönetim merkezi
  ikinci teslim).

  1. Akış taslağı (organization_step_templates) üç alan kazanır: sorumlu
     rol, hedef süre (gün) ve "zorunlu". Taslak düzenlenebilir kalır.
  2. Yayımlanan akış DEĞİŞMEZ bir sürümdür (organization_akis_surumleri):
     taslağın o anki görevleri jsonb olarak kopyalanır, numarası türe göre
     artar. Yazan yalnızca public.akis_surumu_yayinla; tabloda istemciye
     INSERT/UPDATE/DELETE yok.
  3. Yeni iş, çalışma türünün EN SON yayımlanan sürümünden açılır ve hangi
     sürümden açıldığını saklar (operation_workflows.akis_surum_id). Hiç
     yayımlanmamış türde eski davranış sürer (taslak liste) — yayımlamamış
     kurumların işleri bu migration'la değişmesin.
     Eskiden taslak kaydedildiği anda yeni işlere iniyordu: yarım düzenlenmiş
     bir liste (adı silinmiş satır, henüz yazılmamış aşama) o arada açılan
     işe aynen kopyalanıyordu.
  4. Başlamış işin görevleri zaten işe KOPYALANIYOR; yeni sürüm onlara
     dokunmaz. Ek olarak sürüm kimliğini istemci değiştiremez.
  5. Zorunlu görev işten silinemez, zorunluluğu kaldırılamaz ve zorunlu
     görevler bitmeden iş "Tamamlandı"ya alınamaz.
  6. Hizmete özel alanlar (organization_hizmet_alanlari): hizmetten iş
     açılırken doldurulur, işe anlık görüntü olarak yazılır
     (operation_workflows.hizmet_alanlari) — alan sonradan değişse de işte
     girildiği etiketle kalır.

  Fonksiyon gövdeleri supabase/schema/canli-sema.sql'den alındı ve yalnızca
  yorumlarda anlatılan yerlerde değişti.
*/

-- 1. Taslak görev alanları ---------------------------------------------------
alter table public.organization_step_templates
  add column if not exists sorumlu_rol public.membership_role,
  add column if not exists hedef_sure_gun integer,
  add column if not exists zorunlu boolean not null default false;

alter table public.organization_step_templates drop constraint if exists organization_step_templates_hedef_sure_check;
alter table public.organization_step_templates add constraint organization_step_templates_hedef_sure_check
  check (hedef_sure_gun is null or (hedef_sure_gun >= 0 and hedef_sure_gun <= 365));

-- İşteki görev de rolü ve zorunluluğu taşır (sürümden kopyalanır).
alter table public.operation_steps
  add column if not exists sorumlu_rol public.membership_role,
  add column if not exists zorunlu boolean not null default false;

-- 2. Yayımlanan sürümler ----------------------------------------------------
create table if not exists public.organization_akis_surumleri (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  set_code text not null,
  surum integer not null,
  adimlar jsonb not null,
  adim_sayisi integer not null,
  yayin_notu text,
  yayinlayan uuid references auth.users(id) on delete set null,
  yayinlayan_adi text,
  yayinlandi_at timestamptz not null default now(),
  constraint organization_akis_surumleri_tekil unique (organization_id, set_code, surum),
  constraint organization_akis_surumleri_surum_check check (surum >= 1),
  constraint organization_akis_surumleri_adimlar_check check (jsonb_typeof(adimlar) = 'array' and adim_sayisi = jsonb_array_length(adimlar) and adim_sayisi >= 1),
  constraint organization_akis_surumleri_not_check check (yayin_notu is null or char_length(yayin_notu) <= 300),
  -- Tür silinince sürümleri de gider; o sürümden açılmış işler yalnızca bağı kaybeder (aşağıda set null).
  constraint organization_akis_surumleri_set_fkey foreign key (organization_id, set_code)
    references public.organization_step_template_sets(organization_id, code) on delete cascade on update cascade
);

create index if not exists organization_akis_surumleri_son_idx
  on public.organization_akis_surumleri (organization_id, set_code, surum desc);

alter table public.organization_akis_surumleri enable row level security;

drop policy if exists members_read_akis_surumleri on public.organization_akis_surumleri;
create policy members_read_akis_surumleri on public.organization_akis_surumleri
  for select to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = organization_akis_surumleri.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active));

revoke all on table public.organization_akis_surumleri from public, anon, authenticated;
grant select on table public.organization_akis_surumleri to authenticated;
grant all on table public.organization_akis_surumleri to service_role;

-- 3. İşin sürümü, hizmeti ve hizmet alanları ---------------------------------
alter table public.operation_workflows
  add column if not exists akis_surum_id uuid,
  add column if not exists hizmet_turu text,
  add column if not exists hizmet_alanlari jsonb not null default '[]'::jsonb;

alter table public.operation_workflows drop constraint if exists operation_workflows_akis_surum_fkey;
alter table public.operation_workflows add constraint operation_workflows_akis_surum_fkey
  foreign key (akis_surum_id) references public.organization_akis_surumleri(id) on delete set null;
alter table public.operation_workflows drop constraint if exists operation_workflows_hizmet_turu_check;
alter table public.operation_workflows add constraint operation_workflows_hizmet_turu_check
  check (hizmet_turu is null or (char_length(hizmet_turu) >= 2 and char_length(hizmet_turu) <= 120));
alter table public.operation_workflows drop constraint if exists operation_workflows_hizmet_alanlari_check;
alter table public.operation_workflows add constraint operation_workflows_hizmet_alanlari_check
  check (jsonb_typeof(hizmet_alanlari) = 'array' and jsonb_array_length(hizmet_alanlari) <= 20);

-- 4. Hizmete özel alanlar ----------------------------------------------------
create table if not exists public.organization_hizmet_alanlari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  hizmet_adi text not null,
  etiket text not null,
  tur text not null,
  secenekler text[] not null default '{}',
  zorunlu boolean not null default false,
  sira integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_hizmet_alanlari_hizmet_check check (char_length(hizmet_adi) between 2 and 120),
  constraint organization_hizmet_alanlari_etiket_check check (char_length(etiket) between 2 and 80),
  constraint organization_hizmet_alanlari_tur_check check (tur = any (array['metin', 'sayi', 'tarih', 'secim', 'onay'])),
  constraint organization_hizmet_alanlari_secenek_check check (
    cardinality(secenekler) <= 20 and array_position(secenekler, null) is null
    and (tur <> 'secim' or cardinality(secenekler) >= 2)),
  constraint organization_hizmet_alanlari_sira_check check (sira >= 0)
);

create index if not exists organization_hizmet_alanlari_hizmet_idx
  on public.organization_hizmet_alanlari (organization_id, hizmet_adi, sira);

alter table public.organization_hizmet_alanlari enable row level security;

-- Hizmet türleriyle aynı kural (20261012110702): herkes okur, owner/admin yazar.
drop policy if exists members_read_hizmet_alanlari on public.organization_hizmet_alanlari;
create policy members_read_hizmet_alanlari on public.organization_hizmet_alanlari
  for select to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = organization_hizmet_alanlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active));

drop policy if exists admins_manage_hizmet_alanlari on public.organization_hizmet_alanlari;
create policy admins_manage_hizmet_alanlari on public.organization_hizmet_alanlari
  for all to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = organization_hizmet_alanlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active
                   and m.role = any (array['owner'::public.membership_role, 'admin'::public.membership_role])))
  with check (exists (select 1 from public.organization_memberships m
                 where m.organization_id = organization_hizmet_alanlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active
                   and m.role = any (array['owner'::public.membership_role, 'admin'::public.membership_role])));

revoke all on table public.organization_hizmet_alanlari from public, anon, authenticated;
grant select, insert, update, delete on table public.organization_hizmet_alanlari to authenticated;
grant all on table public.organization_hizmet_alanlari to service_role;

-- 5. Yayımlama -------------------------------------------------------------
create or replace function public.akis_surumu_yayinla(p_set text, p_not text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid;
  v_adimlar jsonb;
  v_sayi integer;
  v_son record;
  v_id uuid;
  v_surum integer;
  v_ad text;
begin
  if v_uid is null then
    raise exception 'Oturum gerekli.' using errcode = 'insufficient_privilege';
  end if;

  -- Taslağı düzenleyebilen yayımlar: taslak tablosunun yazma kuralıyla aynı (owner/admin).
  select m.organization_id into v_org
  from public.organization_memberships m
  join public.organization_step_template_sets s on s.organization_id = m.organization_id and s.code = p_set
  where m.user_id = v_uid and m.is_active
    and m.role = any (array['owner'::public.membership_role, 'admin'::public.membership_role])
  limit 1;
  if v_org is null then
    raise exception 'Bu iş akışını yayımlama yetkiniz yok.' using errcode = 'insufficient_privilege';
  end if;

  if p_not is not null and char_length(p_not) > 300 then
    raise exception 'Yayın notu en çok 300 karakter olabilir.' using errcode = 'check_violation';
  end if;

  -- Aynı tür için iki yayın aynı numarayı almasın.
  perform pg_advisory_xact_lock(hashtext('akis_surumu:' || v_org::text || ':' || p_set));

  select coalesce(jsonb_agg(jsonb_build_object(
           'code', t.code, 'title', t.title, 'phase_title', t.phase_title,
           'sort_order', t.sort_order, 'day_offset', t.day_offset,
           'hedef_sure_gun', t.hedef_sure_gun, 'sorumlu_rol', t.sorumlu_rol, 'zorunlu', t.zorunlu)
         order by t.sort_order, t.code), '[]'::jsonb),
         count(*)
  into v_adimlar, v_sayi
  from public.organization_step_templates t
  where t.organization_id = v_org and t.set_code = p_set and t.is_active;

  if v_sayi = 0 then
    raise exception 'Görev listesi boş; yayımlamadan önce en az bir görev yazın.' using errcode = 'check_violation';
  end if;

  select v.surum, v.adimlar into v_son
  from public.organization_akis_surumleri v
  where v.organization_id = v_org and v.set_code = p_set
  order by v.surum desc limit 1;

  if v_son.surum is not null and v_son.adimlar = v_adimlar then
    raise exception 'Taslak, yayımlanan %. sürümle aynı; yayımlanacak değişiklik yok.', v_son.surum using errcode = 'check_violation';
  end if;
  v_surum := coalesce(v_son.surum, 0) + 1;

  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = v_org
  where u.id = v_uid limit 1;

  insert into public.organization_akis_surumleri (organization_id, set_code, surum, adimlar, adim_sayisi, yayin_notu, yayinlayan, yayinlayan_adi)
  values (v_org, p_set, v_surum, v_adimlar, v_sayi, nullif(btrim(coalesce(p_not, '')), ''), v_uid, v_ad)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'surum', v_surum, 'adim_sayisi', v_sayi);
end;
$function$;

revoke all on function public.akis_surumu_yayinla(text, text) from public, anon;
grant execute on function public.akis_surumu_yayinla(text, text) to authenticated, service_role;

-- 6. Yeni işin görevleri: önce yayımlanan sürüm ------------------------------
CREATE OR REPLACE FUNCTION public.add_standard_operation_steps(target_workflow_id uuid, target_organization_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  wf record;
  plan jsonb;
  set_kodu text;
  eklenen integer := 0;
  surum record;
begin
  if exists (select 1 from public.operation_steps s where s.workflow_id = target_workflow_id) then
    return;
  end if;

  select w.contract_id, w.step_template_set, coalesce(w.start_date, current_date) as start_date
  into wf
  from public.operation_workflows w
  where w.id = target_workflow_id and w.organization_id = target_organization_id;

  set_kodu := coalesce(
    wf.step_template_set,
    (select s.code from public.organization_step_template_sets s
      where s.organization_id = target_organization_id and s.is_default and s.is_active),
    'varsayilan');

  -- (20261212235711) Türün yayımlanmış sürümü varsa iş ONDAN açılır ve
  -- sürümü saklar; taslaktaki yayımlanmamış değişiklik yeni işe inmez.
  select v.id, v.adimlar into surum
  from public.organization_akis_surumleri v
  where v.organization_id = target_organization_id and v.set_code = set_kodu
  order by v.surum desc limit 1;

  if surum.id is not null then
    insert into public.operation_steps (organization_id, workflow_id, title, sort_order, due_date, phase_title, sorumlu_rol, zorunlu)
    select target_organization_id, target_workflow_id, a.value ->> 'title', (a.value ->> 'sort_order')::int,
      case when a.value ->> 'day_offset' is null then null else wf.start_date + (a.value ->> 'day_offset')::int end,
      a.value ->> 'phase_title',
      (a.value ->> 'sorumlu_rol')::public.membership_role,
      coalesce((a.value ->> 'zorunlu')::boolean, false)
    from jsonb_array_elements(surum.adimlar) with ordinality as a(value, sira)
    order by a.sira;
    get diagnostics eklenen = row_count;
    if eklenen > 0 then
      update public.operation_workflows set akis_surum_id = surum.id where id = target_workflow_id;
      return;
    end if;
  end if;

  -- Hiç yayımlanmamış tür: eski davranış, taslak liste (rol ve zorunluluk dahil).
  insert into public.operation_steps (organization_id, workflow_id, title, sort_order, due_date, phase_title, sorumlu_rol, zorunlu)
  select target_organization_id, target_workflow_id, t.title, t.sort_order,
    case when t.day_offset is null then null else wf.start_date + t.day_offset end,
    t.phase_title, t.sorumlu_rol, t.zorunlu
  from public.organization_step_templates t
  where t.organization_id = target_organization_id and t.is_active and t.set_code = set_kodu
  order by t.sort_order, t.code;
  get diagnostics eklenen = row_count;
  if eklenen > 0 then return; end if;

  if wf.contract_id is not null then
    select c.work_plan into plan
    from public.crm_contracts c
    where c.id = wf.contract_id and c.organization_id = target_organization_id;
  end if;

  if jsonb_typeof(plan) = 'array' and jsonb_array_length(plan) > 0 then
    insert into public.operation_steps (organization_id, workflow_id, title, sort_order, due_date)
    select target_organization_id, target_workflow_id,
      left(trim(item.value ->> 'title'), 180),
      (row_number() over (order by item.value ->> 'due_date', (item.value ->> 'sequence')::int))::int * 10,
      nullif(item.value ->> 'due_date', '')::date
    from jsonb_array_elements(plan) as item(value)
    where char_length(trim(coalesce(item.value ->> 'title', ''))) >= 2;
    get diagnostics eklenen = row_count;
    if eklenen > 0 then return; end if;
  end if;

  insert into public.operation_steps (organization_id, workflow_id, title, sort_order)
  select target_organization_id, target_workflow_id, item.title, item.sort_order
  from (values
    ('İş Kabul Edildi'::text, 10),
    ('Hazırlık Yapılıyor'::text, 20),
    ('Hazırlanıyor'::text, 30),
    ('İç Kontrol Yapılıyor'::text, 40),
    ('Hazırlandı'::text, 50),
    ('Müşteri İlişkileri Talimatı Bekleniyor'::text, 60),
    ('Revizyonlar Yapılıyor'::text, 70),
    ('Evrak Teslimine Hazır'::text, 80)
  ) as item(title, sort_order);
end;
$function$;

-- 7. Türü değiştirmek de yayımlanan sürümü kullanır ---------------------------
CREATE OR REPLACE FUNCTION public.arvo_is_turunu_degistir(p_workflow uuid, p_set text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_is record;
  v_eklenen integer;
  v_silinen integer;
  v_korunan integer;
  v_taban integer;
  v_eski uuid[];
  v_surum record;
  v_adimlar jsonb;
begin
  if (select auth.uid()) is null or not private.arvo_can_access_workflow(p_workflow) then
    raise exception 'Bu işin çalışma türünü değiştirme yetkiniz yok.' using errcode = '42501';
  end if;

  select w.id, w.organization_id, w.archived_at, w.status, coalesce(w.start_date, current_date) as baslangic
  into v_is from public.operation_workflows w where w.id = p_workflow;
  if v_is.id is null then
    raise exception 'İş bulunamadı.' using errcode = 'P0002';
  end if;
  if v_is.status = 'archived' or v_is.archived_at is not null then
    raise exception 'Arşivdeki işin türü değiştirilemez; önce arşivden çıkarın.' using errcode = 'check_violation';
  end if;
  if not exists (
    select 1 from public.organization_step_template_sets s
    where s.organization_id = v_is.organization_id and s.code = p_set and s.is_active
  ) then
    raise exception 'Seçilen çalışma türü bulunamadı.' using errcode = 'P0002';
  end if;

  -- (20261212235711) Kaynak: türün son yayımlanan sürümü; hiç yayımlanmadıysa taslak.
  select v.id, v.adimlar into v_surum
  from public.organization_akis_surumleri v
  where v.organization_id = v_is.organization_id and v.set_code = p_set
  order by v.surum desc limit 1;
  if v_surum.id is not null then
    v_adimlar := v_surum.adimlar;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
             'title', t.title, 'phase_title', t.phase_title, 'sort_order', t.sort_order,
             'day_offset', t.day_offset, 'sorumlu_rol', t.sorumlu_rol, 'zorunlu', t.zorunlu)
           order by t.sort_order, t.code), '[]'::jsonb)
    into v_adimlar
    from public.organization_step_templates t
    where t.organization_id = v_is.organization_id and t.set_code = p_set and t.is_active;
  end if;
  if jsonb_array_length(v_adimlar) = 0 then
    raise exception 'Bu çalışma türünün görev listesi boş; önce Adım şablonu sayfasından görevlerini yazın.' using errcode = 'check_violation';
  end if;

  select count(*) into v_korunan from public.operation_steps s
  where s.workflow_id = p_workflow and s.is_completed;
  select coalesce(max(s.sort_order), 0) into v_taban from public.operation_steps s
  where s.workflow_id = p_workflow and s.is_completed;

  select coalesce(array_agg(s.id), '{}') into v_eski from public.operation_steps s
  where s.workflow_id = p_workflow and not s.is_completed;

  insert into public.operation_steps (organization_id, workflow_id, title, sort_order, due_date, phase_title, sorumlu_rol, zorunlu)
  select v_is.organization_id, p_workflow, a.value ->> 'title', v_taban + (a.value ->> 'sort_order')::int,
    case when a.value ->> 'day_offset' is null then null else v_is.baslangic + (a.value ->> 'day_offset')::int end,
    a.value ->> 'phase_title',
    (a.value ->> 'sorumlu_rol')::public.membership_role,
    coalesce((a.value ->> 'zorunlu')::boolean, false)
  from jsonb_array_elements(v_adimlar) with ordinality as a(value, sira)
  where not exists (
    select 1 from public.operation_steps k
    where k.workflow_id = p_workflow and k.is_completed and lower(trim(k.title)) = lower(trim(a.value ->> 'title'))
  )
  order by a.sira;
  get diagnostics v_eklenen = row_count;

  delete from public.operation_steps s where s.id = any(v_eski);
  get diagnostics v_silinen = row_count;

  update public.operation_workflows
  set step_template_set = p_set, akis_surum_id = v_surum.id, updated_at = now()
  where id = p_workflow;

  return jsonb_build_object('eklenen', v_eklenen, 'silinen', v_silinen, 'korunan', v_korunan);
end $function$;

-- 8. Korumalar --------------------------------------------------------------
/*
  İstemci (authenticated) işin sürüm bağını değiştiremez; zorunlu görevi
  silemez, zorunluluğunu ya da rolünü değiştiremez; zorunlu görevler
  bitmeden işi "Tamamlandı"ya alamaz. Yetkili sunucu işlevleri (security
  definer, sahip rolüyle çalışır) bu kısıtların dışında: türü değiştirmek
  açık görevleri yeni listeyle değiştiriyor. Koruma çağıranın rolüne
  (current_user) baktığı için security INVOKER.
*/
create or replace function private.arvo_akis_surumu_koru()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.akis_surum_id is distinct from old.akis_surum_id then
    raise exception 'İşin iş akışı sürümü değiştirilemez.' using errcode = 'insufficient_privilege';
  end if;
  if new.status = 'completed' and old.status is distinct from 'completed' and exists (
    select 1 from public.operation_steps s
    where s.workflow_id = new.id and s.zorunlu and not s.is_completed
  ) then
    raise exception 'Zorunlu görevler tamamlanmadan iş tamamlanamaz: %', (
      select string_agg(s.title, ', ' order by s.sort_order) from public.operation_steps s
      where s.workflow_id = new.id and s.zorunlu and not s.is_completed
    ) using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

drop trigger if exists arvo_akis_surumu_koru on public.operation_workflows;
create trigger arvo_akis_surumu_koru before update of akis_surum_id, status on public.operation_workflows
  for each row execute function private.arvo_akis_surumu_koru();

create or replace function private.arvo_zorunlu_gorev_koru()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    -- İşin kendisi silinirken (kaskat) görev de gider; iş hâlâ varsa zorunlu görev kalır.
    if old.zorunlu and exists (select 1 from public.operation_workflows w where w.id = old.workflow_id) then
      raise exception 'Zorunlu görev işten kaldırılamaz: %', old.title using errcode = 'check_violation';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    -- Elle eklenen görev akıştan gelmiyor: zorunlu ya da rollü yazılamaz.
    new.zorunlu := false;
    new.sorumlu_rol := null;
    return new;
  end if;
  if new.zorunlu is distinct from old.zorunlu or new.sorumlu_rol is distinct from old.sorumlu_rol then
    raise exception 'Görevin zorunluluğu ve sorumlu rolü iş akışından gelir; işte değiştirilemez.' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$function$;

drop trigger if exists arvo_zorunlu_gorev_koru on public.operation_steps;
create trigger arvo_zorunlu_gorev_koru before insert or update or delete on public.operation_steps
  for each row execute function private.arvo_zorunlu_gorev_koru();
