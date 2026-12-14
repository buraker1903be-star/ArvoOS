/*
  Doçentlik: kriter seti onayı AÇIK ATAMAYA bağlanır (14.12.2026).

  Eskiden (20261213213533) onayı rol veriyordu: owner/admin/manager olan
  herkes resmî kriter setini yayımlayabiliyordu; yani her şef, uzman
  olarak hiç belirlenmemiş olsa da adaylara puan dağıtacak seti
  açabiliyordu. Artık onay yalnızca kurumun bu iş için ADIYLA atadığı
  kişilerde (docentlik_kriter_uzmanlari). Rolden otomatik onay yok;
  Kurum Sahibi de atanmadıkça onaylayamaz. Kilitlenme yok: sahip ve
  yönetici atamayı yapabilir, kendini de atayabilir (AGENTS.md → Kurum
  Sahibi kısıtlanamaz kuralı ATAMA yetkisinde korunur).

  Uzman puanı girme (docentlik_uzman_puani_kaydet) bu değişikliğin
  dışında; o, formun değerlendirmesi, kriter yayımı değil.
*/

create table if not exists public.docentlik_kriter_uzmanlari (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  uzman_ad text,
  atayan_user_id uuid references auth.users(id) on delete set null,
  atayan_ad text,
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

alter table public.docentlik_kriter_uzmanlari enable row level security;

-- Kimin onay verebildiği kurumun üyelerine açık: "bu seti kim onaylayabilir" sorusu ekranda cevaplı.
drop policy if exists members_read_docentlik_kriter_uzmanlari on public.docentlik_kriter_uzmanlari;
create policy members_read_docentlik_kriter_uzmanlari on public.docentlik_kriter_uzmanlari
  for select to authenticated
  using (private.arvo_docentlik_acik(organization_id) and private.arvo_docentlik_rol(organization_id) is not null);

-- Yazma yalnızca atama işleviyle (istemci tabloya doğrudan satır ekleyip kendini uzman yapamasın).
revoke all on table public.docentlik_kriter_uzmanlari from public, anon, authenticated;
grant select on table public.docentlik_kriter_uzmanlari to authenticated;
grant all on table public.docentlik_kriter_uzmanlari to service_role;

-- Oturumdaki kişi bu kurumda atanmış ve hâlâ etkin üye mi.
create or replace function private.arvo_docentlik_kriter_uzmani_mi(p_organization uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1 from public.docentlik_kriter_uzmanlari u
    join public.organization_memberships m on m.organization_id = u.organization_id and m.user_id = u.user_id and m.is_active
    where u.organization_id = p_organization and u.user_id = (select auth.uid()))
$function$;
revoke all on function private.arvo_docentlik_kriter_uzmani_mi(uuid) from public, anon;
grant execute on function private.arvo_docentlik_kriter_uzmani_mi(uuid) to authenticated, service_role;

/*
  Atama / kaldırma: yalnızca owner/admin (crm.docentlik.kriter ile aynı
  kapı). Atanan kişi kurumun etkin üyesi olmalı; operasyoncu atanamaz
  (hesaplayıcıyı açamıyor).
*/
create or replace function public.docentlik_kriter_uzmani_ata(p_organization uuid, p_user uuid, p_ata boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_rol text;
  v_ad text;
  v_atayan text;
begin
  if not private.arvo_docentlik_acik(p_organization) then
    raise exception 'Doçentlik hesaplayıcısı bu kurumda açık değil.' using errcode = '42501';
  end if;
  if coalesce(private.arvo_docentlik_rol(p_organization), '') not in ('owner', 'admin') then
    raise exception 'Kriter onay uzmanını yalnızca yönetici atayabilir.' using errcode = '42501';
  end if;
  if not coalesce(p_ata, false) then
    delete from public.docentlik_kriter_uzmanlari where organization_id = p_organization and user_id = p_user;
    return;
  end if;
  select m.role::text into v_rol from public.organization_memberships m
  where m.organization_id = p_organization and m.user_id = p_user and m.is_active limit 1;
  if v_rol is null then
    raise exception 'Atanacak kişi bu kurumun etkin üyesi değil.' using errcode = 'check_violation';
  end if;
  if v_rol = 'operasyoncu' then
    raise exception 'Operasyon rolündeki kişi doçentlik hesaplayıcısını açamaz; önce rolünü değiştirin.' using errcode = 'check_violation';
  end if;
  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u left join public.hr_employees e on e.user_id = u.id and e.organization_id = p_organization
  where u.id = p_user;
  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_atayan
  from auth.users u left join public.hr_employees e on e.user_id = u.id and e.organization_id = p_organization
  where u.id = (select auth.uid());
  insert into public.docentlik_kriter_uzmanlari (organization_id, user_id, uzman_ad, atayan_user_id, atayan_ad)
  values (p_organization, p_user, v_ad, (select auth.uid()), v_atayan)
  on conflict (organization_id, user_id) do nothing;
end;
$function$;
revoke all on function public.docentlik_kriter_uzmani_ata(uuid, uuid, boolean) from public, anon;
grant execute on function public.docentlik_kriter_uzmani_ata(uuid, uuid, boolean) to authenticated, service_role;

/*
  Onay. Gövde 20261213213533 ile aynı; değişen tek şey yetki satırı:
  eskiden owner/admin/manager rolü yetiyordu, artık açık atama gerekiyor.
*/
create or replace function public.docentlik_kriter_setini_dogrula(
  p_id uuid, p_kaynak_adi text, p_kaynak_url text, p_kaynak_tarihi date, p_notu text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  s public.docentlik_kriter_setleri%rowtype;
  v_ad text;
  v_kaynaksiz text;
begin
  select * into s from public.docentlik_kriter_setleri where id = p_id for update;
  if s.id is null then
    raise exception 'Kriter seti bulunamadı.' using errcode = 'P0002';
  end if;
  -- Rol yetmez: onayı yalnızca bu kurumda AÇIKÇA atanmış kriter onay uzmanı verir (Kurum Sahibi dahil).
  if not private.arvo_docentlik_acik(s.organization_id)
     or not private.arvo_docentlik_kriter_uzmani_mi(s.organization_id) then
    raise exception 'Kriter setini yalnızca kurumun atadığı kriter onay uzmanı onaylayabilir.' using errcode = '42501';
  end if;
  if s.tur = 'demo' then
    raise exception 'Demo kriter seti onaylanamaz; resmî ÜAK belgesinden bir set hazırlayın.' using errcode = 'check_violation';
  end if;
  if s.durum <> 'taslak' then
    raise exception 'Yalnızca taslak kriter seti doğrulanabilir.' using errcode = 'check_violation';
  end if;
  if s.donem_belgesi_url is null then
    raise exception 'Bu başvuru döneminin resmî belgesi henüz yayımlanmadı; set taslakta kalır.' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(s.kurallar->'maddeler') is distinct from 'array' or jsonb_array_length(s.kurallar->'maddeler') = 0 then
    raise exception 'Kural tablosu boş bir set doğrulanamaz.' using errcode = 'check_violation';
  end if;
  v_kaynaksiz := private.arvo_docentlik_kaynaksiz(s.kurallar);
  if v_kaynaksiz is not null then
    raise exception 'Her madde ve koşulun kaynak bağlantısı ve sayfası olmalı (eksik: %).', v_kaynaksiz using errcode = 'check_violation';
  end if;
  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = s.organization_id
  where u.id = (select auth.uid());

  update public.docentlik_kriter_setleri set durum = 'geri_cekildi'
   where organization_id = s.organization_id and temel_alan = s.temel_alan and donem = s.donem
     and durum = 'dogrulandi';
  update public.docentlik_kriter_setleri
     set durum = 'dogrulandi',
         kaynak_adi = nullif(btrim(p_kaynak_adi), ''),
         kaynak_url = nullif(btrim(p_kaynak_url), ''),
         kaynak_tarihi = p_kaynak_tarihi,
         dogrulama_notu = nullif(btrim(coalesce(p_notu, '')), ''),
         dogrulayan_user_id = (select auth.uid()),
         dogrulayan_ad = v_ad,
         dogrulama_at = now()
   where id = s.id;
end;
$function$;
revoke all on function public.docentlik_kriter_setini_dogrula(uuid, text, text, date, text) from public, anon;
grant execute on function public.docentlik_kriter_setini_dogrula(uuid, text, text, date, text) to authenticated, service_role;
