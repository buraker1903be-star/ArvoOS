/*
  HİZMET DEVRİ VE TEK AKIŞ SEÇME KURALI (13.12.2026).

  20261212235711 hizmet kataloğunu ve yayımlanan akış sürümlerini kurdu, ama
  hizmet yalnızca Operasyon'daki "Yeni iş" formundan işe yazılıyordu: CRM
  talebinde seçilen hizmet ve (artık talepte sorulan) özel alan yanıtları
  operasyona devirle açılan işe hiç ulaşmıyordu. Akış seçimi de iki yolda
  ayrıydı — Yeni iş formu hizmetin akışını kendisi çözüyor, devir ise
  talebin "çalışma türü"nü devralıyordu — ve hizmete bağlı akış hiç
  yayımlanmamışsa iş TASLAKTAN açılıyordu.

  1. crm_opportunities.hizmet_alanlari: talepte girilen özel alan yanıtları
     (işteki ile aynı biçim: [{alan_id, etiket, tur, zorunlu, deger}]).
     Talebin hizmeti değişirse yanıtlar eski hizmete ait olduğu için
     tetikleyiciyle boşalır.
  2. private.arvo_hizmet_akisi(org, hizmet): hizmete bağlı aktif akışın
     kodu. Eşleşme TypeScript'teki calismaTuruBul ile aynı: baş/son boşluk
     ve Türkçe büyük/küçük harf duyarsız; birden çok akış aynı hizmeti
     taşırsa (uygulama buna izin vermiyor, veritabanı kısıtı yok) kodu
     alfabetik ilk olan. İki tarafı tests/fixtures/akis-secimi.json sınar.
  3. TEK KURAL (private.arvo_workflow_turu_devral, BEFORE INSERT; iki yol da
     buradan geçer):
       a. Sözleşmeden açılan iş hizmeti, yanıtları ve çalışma türünü
          talepten devralır (operasyona_devret değişmedi).
       b. Hizmete bağlı akış VARSA iş o akışla açılır — formda ya da
          talepte seçilmiş tür bunu ezmez — ve akışın YAYIMLANMIŞ bir
          sürümü olmalıdır; yoksa iş açılmaz (taslaktan görev üretilmez).
       c. Akış bağlanmamış hizmette ya da hizmetsiz işte eski davranış:
          seçilen tür, yoksa öntanımlı; görevler add_standard_operation_steps
          ile (yayımlanmış sürüm → taslak → iş planı → standart 8 adım).
*/

-- 1. Talepteki özel alan yanıtları ------------------------------------------
alter table public.crm_opportunities
  add column if not exists hizmet_alanlari jsonb not null default '[]'::jsonb;
alter table public.crm_opportunities drop constraint if exists crm_opportunities_hizmet_alanlari_check;
alter table public.crm_opportunities add constraint crm_opportunities_hizmet_alanlari_check
  check (jsonb_typeof(hizmet_alanlari) = 'array' and jsonb_array_length(hizmet_alanlari) <= 20);

-- Hizmet değişince yanıtlar eski hizmete ait kalır; aynı güncellemede yeni
-- yanıtlar yazılmadıysa boşaltılır. Eskiden (yanıt sütunu yokken) bu soru yoktu.
create or replace function private.arvo_talep_hizmet_yanitlari()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if nullif(btrim(coalesce(new.request_details ->> 'service_type', '')), '')
       is distinct from nullif(btrim(coalesce(old.request_details ->> 'service_type', '')), '')
     and new.hizmet_alanlari is not distinct from old.hizmet_alanlari then
    new.hizmet_alanlari := '[]'::jsonb;
  end if;
  return new;
end;
$function$;
revoke all on function private.arvo_talep_hizmet_yanitlari() from public, anon, authenticated;

drop trigger if exists arvo_talep_hizmet_yanitlari on public.crm_opportunities;
create trigger arvo_talep_hizmet_yanitlari
  before update of request_details, hizmet_alanlari on public.crm_opportunities
  for each row execute function private.arvo_talep_hizmet_yanitlari();

-- 2. Hizmete bağlı akış ------------------------------------------------------
-- translate: Postgres'in lower()'ı C harmanlamasında Türkçe büyük harfleri
-- küçültmüyor; JS'in toLocaleLowerCase("tr") ile aynı sonucu bu verir.
create or replace function private.arvo_hizmet_anahtari(p text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select nullif(lower(translate(btrim(coalesce(p, '')), 'İIŞĞÜÖÇ', 'iışğüöç')), '')
$function$;
revoke all on function private.arvo_hizmet_anahtari(text) from public, anon;
grant execute on function private.arvo_hizmet_anahtari(text) to authenticated, service_role;

create or replace function private.arvo_hizmet_akisi(p_org uuid, p_hizmet text)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select s.code
  from public.organization_step_template_sets s
  where s.organization_id = p_org and s.is_active
    and private.arvo_hizmet_anahtari(p_hizmet) is not null
    and exists (select 1 from unnest(s.hizmet_turleri) h
                where private.arvo_hizmet_anahtari(h) = private.arvo_hizmet_anahtari(p_hizmet))
  order by s.code
  limit 1
$function$;
revoke all on function private.arvo_hizmet_akisi(uuid, text) from public, anon;
grant execute on function private.arvo_hizmet_akisi(uuid, text) to authenticated, service_role;

/*
  Kuralın kendisi (tetikleyici ve testler buradan okur): hangi tür, hizmet
  akışı mı, yayımlanmış sürümü var mı. Kurum üyesi olmayan çağırana boş
  döner — security definer, başka kurumun akış adını sızdırmasın.
*/
create or replace function public.is_akisi_secimi(p_org uuid, p_hizmet text, p_secilen text)
returns table(set_code text, hizmet_akisi boolean, yayinda boolean, akis_adi text)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_bagli text;
begin
  if (select auth.uid()) is not null and not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.is_active) then
    return;
  end if;
  v_bagli := private.arvo_hizmet_akisi(p_org, p_hizmet);
  set_code := coalesce(v_bagli, nullif(btrim(coalesce(p_secilen, '')), ''));
  hizmet_akisi := v_bagli is not null;
  yayinda := set_code is not null and exists (
    select 1 from public.organization_akis_surumleri v
    where v.organization_id = p_org and v.set_code = is_akisi_secimi.set_code);
  select s.name into akis_adi from public.organization_step_template_sets s
  where s.organization_id = p_org and s.code = is_akisi_secimi.set_code;
  return next;
end;
$function$;
revoke all on function public.is_akisi_secimi(uuid, text, text) from public, anon;
grant execute on function public.is_akisi_secimi(uuid, text, text) to authenticated, service_role;

-- 3. Tek kural: iş eklenirken ----------------------------------------------
-- Gövde supabase/schema/canli-sema.sql'den (20261001070615); eklenenler yorumlu.
CREATE OR REPLACE FUNCTION private.arvo_workflow_turu_devral()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tur text;
  v_hizmet text;
  v_yanitlar jsonb;
  v_secim record;
begin
  if new.contract_id is not null then
    select o.step_template_set,
           left(nullif(btrim(coalesce(o.request_details ->> 'service_type', '')), ''), 120),
           o.hizmet_alanlari
    into v_tur, v_hizmet, v_yanitlar
    from public.crm_contracts c
    join public.crm_opportunities o
      on o.id = c.opportunity_id and o.organization_id = c.organization_id
    where c.id = new.contract_id and c.organization_id = new.organization_id;
    if new.step_template_set is null then
      new.step_template_set := v_tur;
    end if;
    -- (20261213102346) Talepte seçilen hizmet ve yanıtları işe taşınır.
    -- Eskiden devirle açılan iş hizmetsiz açılıyordu.
    if new.hizmet_turu is null and char_length(coalesce(v_hizmet, '')) >= 2 then
      new.hizmet_turu := v_hizmet;
      if coalesce(jsonb_array_length(new.hizmet_alanlari), 0) = 0
         and jsonb_typeof(v_yanitlar) = 'array' then
        new.hizmet_alanlari := v_yanitlar;
      end if;
    end if;
  end if;

  -- (20261213102346) Hizmete bağlı akış seçimi ezer ve yayımlanmış sürüm ister.
  if new.hizmet_turu is not null then
    select * into v_secim from public.is_akisi_secimi(new.organization_id, new.hizmet_turu, new.step_template_set);
    if v_secim.hizmet_akisi then
      if not v_secim.yayinda then
        raise exception '“%” hizmetinin iş akışı (“%”) henüz yayımlanmadı. Taslaktan görev üretilmez; Kurum Sahibi ya da Yönetici akışı Ayarlar → İş Akışları''ndan yayımlamalı.',
          new.hizmet_turu, coalesce(v_secim.akis_adi, v_secim.set_code)
          using errcode = 'check_violation';
      end if;
      new.step_template_set := v_secim.set_code;
    end if;
  end if;
  return new;
end;
$function$
;
revoke all on function private.arvo_workflow_turu_devral() from public, anon, authenticated;
