/*
  Doçentlik: demo kriter seti ile resmî kriter setini ayırır (13.12.2026).

  Eskiden (20261213200910) önizlemedeki örnek kriter seti "dogrulandi"
  olarak tohumlanıyordu ve GERÇEK bir adayın formu da onunla otomatik ön
  puan alıyordu: resmî ÜAK tablosuyla madde madde karşılaştırılmamış bir
  set, adaya "ön puanınız 51" dedirtebiliyordu. Artık:

  - Kriter setinin türü var: 'resmi' (ÜAK belgesinden hazırlanır) ya da
    'demo' (örnek). Demo set HİÇBİR ZAMAN doğrulanamaz.
  - Demo set yalnızca "deneme" (test verisi) olarak açılmış formu puanlar;
    o formun sonucu kriter_durumu = 'demo' olarak ayrı yazılır.
  - Gerçek form yalnızca yetkili uzmanın onayladığı resmî setle puanlanır;
    yoksa "kriter doğrulaması bekleniyor".
  - Resmî set, başvuru döneminin belgesi (donem_belgesi_url) yayımlanmadan
    ve her madde ile koşul kaynağını (https bağlantı + sayfa) taşımadan
    onaylanamaz. Önceki dönemin tablosundan hazırlanan set taslakta kalır.
  - Onay "yetkili uzman"da: owner/admin/manager (uygulamada
    crm.docentlik.uzman). Taslağı düzenlemek owner/admin'de kalır.
*/

-- 1. Kriter seti türü ve dönem belgesi -----------------------------------------
alter table public.docentlik_kriter_setleri
  add column if not exists tur text not null default 'resmi',
  add column if not exists donem_belgesi_url text;

alter table public.docentlik_kriter_setleri
  drop constraint if exists docentlik_kriter_setleri_tur_check,
  add constraint docentlik_kriter_setleri_tur_check check (tur = any (array['resmi', 'demo'])),
  drop constraint if exists docentlik_kriter_setleri_demo_check,
  -- Demo set doğrulanamaz: örnek bir tablo hiçbir zaman resmî kriter yerine geçmesin.
  add constraint docentlik_kriter_setleri_demo_check check (tur = 'resmi' or durum <> 'dogrulandi'),
  drop constraint if exists docentlik_kriter_setleri_donem_belgesi_check,
  add constraint docentlik_kriter_setleri_donem_belgesi_check check (
    donem_belgesi_url is null or (donem_belgesi_url ~ '^https://' and char_length(donem_belgesi_url) <= 500)),
  drop constraint if exists docentlik_kriter_setleri_dogrulanmis_belge_check,
  add constraint docentlik_kriter_setleri_dogrulanmis_belge_check check (
    durum = 'taslak' or tur = 'demo' or donem_belgesi_url is not null);

-- Doğrulanmış set dondurulur; tür ve dönem belgesi de artık dondurulan alanlarda.
create or replace function private.arvo_docentlik_kriter_dondur()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if old.durum = 'geri_cekildi' then
    raise exception 'Geri çekilmiş kriter seti değiştirilemez.' using errcode = 'check_violation';
  end if;
  if old.durum = 'dogrulandi' then
    if new.durum <> 'geri_cekildi'
       or new.kurallar is distinct from old.kurallar
       or new.temel_alan is distinct from old.temel_alan
       or new.donem is distinct from old.donem
       or new.surum is distinct from old.surum
       or new.tur is distinct from old.tur
       or new.donem_belgesi_url is distinct from old.donem_belgesi_url
       or new.kaynak_adi is distinct from old.kaynak_adi
       or new.kaynak_url is distinct from old.kaynak_url
       or new.kaynak_tarihi is distinct from old.kaynak_tarihi
       or new.dogrulama_at is distinct from old.dogrulama_at then
      raise exception 'Doğrulanmış kriter seti değiştirilemez; yeni sürüm oluşturun.' using errcode = 'check_violation';
    end if;
  end if;
  if old.tur is distinct from new.tur then
    raise exception 'Kriter setinin türü değiştirilemez.' using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function private.arvo_docentlik_kriter_dondur() from public, anon;

/*
  Her madde ve koşulun kaynağı var mı: { kaynak: { url: "https://…", sayfa: n } }.
  Uzman onayının ön şartı; eksik kaynaklı satırın kodunu döndürür (yoksa null).
*/
create or replace function private.arvo_docentlik_kaynaksiz(p_kurallar jsonb)
returns text
language sql
immutable
set search_path to ''
as $function$
  select coalesce(e->>'kod', '?')
  from (
    select jsonb_array_elements(case when jsonb_typeof(p_kurallar->'maddeler') = 'array' then p_kurallar->'maddeler' else '[]'::jsonb end) as e
    union all
    select jsonb_array_elements(case when jsonb_typeof(p_kurallar->'kosullar') = 'array' then p_kurallar->'kosullar' else '[]'::jsonb end)
  ) x
  where coalesce(e#>>'{kaynak,url}', '') !~ '^https://'
     -- OR kısa devre garantisi vermez: sayıya çevirme yalnızca sayı türünde.
     or not (case when jsonb_typeof(e#>'{kaynak,sayfa}') = 'number' then (e#>>'{kaynak,sayfa}')::numeric >= 1 else false end)
  limit 1;
$function$;
revoke all on function private.arvo_docentlik_kaynaksiz(jsonb) from public, anon;
grant execute on function private.arvo_docentlik_kaynaksiz(jsonb) to authenticated, service_role;

/*
  Taslak kaydet: dönem belgesinin adresi de yazılır (yayımlanmadıysa boş).
  Eski imza SİLİNMEZ, yeni imzaya yönlenir (aşağıda): 20261213200910'un
  grant satırları eski imzayı adıyla anıyor ve düzenek (tests/db/ortam.mjs)
  yetkileri o sırayla yeniden kuruyor; silinen imza orada düşerdi.
*/
create or replace function public.docentlik_kriter_taslagi_kaydet(
  p_organization uuid, p_id uuid, p_temel_alan text, p_donem text, p_ad text, p_kurallar jsonb, p_donem_belgesi_url text)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_surum integer;
  v_belge text := nullif(btrim(coalesce(p_donem_belgesi_url, '')), '');
begin
  if not private.arvo_docentlik_acik(p_organization) then
    raise exception 'Doçentlik hesaplayıcısı bu kurumda açık değil.' using errcode = '42501';
  end if;
  if coalesce(private.arvo_docentlik_rol(p_organization), '') not in ('owner', 'admin') then
    raise exception 'Kriter setlerini yalnızca yönetici düzenleyebilir.' using errcode = '42501';
  end if;
  if p_kurallar is null or jsonb_typeof(p_kurallar) <> 'object' then
    raise exception 'Kurallar bir JSON nesnesi olmalı.' using errcode = 'check_violation';
  end if;
  if v_belge is not null and v_belge !~ '^https://' then
    raise exception 'Dönem belgesinin adresi https:// ile başlamalı.' using errcode = 'check_violation';
  end if;
  if p_id is null then
    select coalesce(max(surum), 0) + 1 into v_surum from public.docentlik_kriter_setleri
    where organization_id = p_organization and temel_alan = btrim(p_temel_alan) and donem = p_donem;
    insert into public.docentlik_kriter_setleri (organization_id, temel_alan, donem, surum, ad, kurallar, donem_belgesi_url, created_by)
    values (p_organization, btrim(p_temel_alan), p_donem, v_surum, btrim(p_ad), p_kurallar, v_belge, (select auth.uid()))
    returning id into v_id;
    return v_id;
  end if;
  update public.docentlik_kriter_setleri
     set ad = btrim(p_ad), kurallar = p_kurallar, donem_belgesi_url = v_belge
   where id = p_id and organization_id = p_organization and durum = 'taslak'
  returning id into v_id;
  if v_id is null then
    raise exception 'Yalnızca taslak kriter seti düzenlenebilir.' using errcode = 'check_violation';
  end if;
  return v_id;
end;
$function$;
revoke all on function public.docentlik_kriter_taslagi_kaydet(uuid, uuid, text, text, text, jsonb, text) from public, anon;
grant execute on function public.docentlik_kriter_taslagi_kaydet(uuid, uuid, text, text, text, jsonb, text) to authenticated, service_role;

-- Eski imza: var olan taslağın dönem belgesini KORUYARAK yeni imzaya yönlenir (sessizce boşaltmasın).
create or replace function public.docentlik_kriter_taslagi_kaydet(
  p_organization uuid, p_id uuid, p_temel_alan text, p_donem text, p_ad text, p_kurallar jsonb)
returns uuid
language sql
security definer
set search_path to ''
as $function$
  select public.docentlik_kriter_taslagi_kaydet(p_organization, p_id, p_temel_alan, p_donem, p_ad, p_kurallar,
    (select s.donem_belgesi_url from public.docentlik_kriter_setleri s where s.id = p_id and s.organization_id = p_organization));
$function$;
revoke all on function public.docentlik_kriter_taslagi_kaydet(uuid, uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.docentlik_kriter_taslagi_kaydet(uuid, uuid, text, text, text, jsonb) to authenticated, service_role;

/*
  Uzman onayı. Eskiden yalnızca owner/admin onaylıyordu ve kaynağın adı +
  adresi yetiyordu; madde düzeyinde kaynak ve dönem belgesi aranmıyordu,
  demo set de onaylanabiliyordu.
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
  if not private.arvo_docentlik_acik(s.organization_id)
     or coalesce(private.arvo_docentlik_rol(s.organization_id), '') not in ('owner', 'admin', 'manager') then
    raise exception 'Kriter setini yalnızca yetkili uzman onaylayabilir.' using errcode = '42501';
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

-- 2. Deneme formu ve 'demo' sonuç durumu ------------------------------------------
alter table public.docentlik_formlari
  add column if not exists deneme boolean not null default false;

alter table public.docentlik_formlari
  drop constraint if exists docentlik_formlari_kriter_check,
  add constraint docentlik_formlari_kriter_check check (
    kriter_durumu is null or kriter_durumu = any (array['dogrulandi', 'demo', 'bekleniyor'])),
  drop constraint if exists docentlik_formlari_teslim_check,
  add constraint docentlik_formlari_teslim_check check (
    (teslim_at is null and teslim is null and on_puan is null and kriter_durumu is null)
    or (teslim_at is not null and teslim is not null and kriter_durumu is not null
        and ((kriter_durumu in ('dogrulandi', 'demo') and kriter_set_id is not null and on_puan is not null)
             or (kriter_durumu = 'bekleniyor' and kriter_set_id is null and on_puan is null)))),
  drop constraint if exists docentlik_formlari_demo_check,
  -- Demo puanı yalnızca test verisinde: gerçek adayın formu 'demo' durumuna düşemez.
  add constraint docentlik_formlari_demo_check check (kriter_durumu is distinct from 'demo' or deneme);

-- Deneme işareti sonradan değişmez: gerçek bir formu "deneme" yapıp demo puan aldırmak kapalı.
create or replace function private.arvo_docentlik_formu_koru()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if new.deneme is distinct from old.deneme then
    raise exception 'Formun deneme işareti sonradan değiştirilemez.' using errcode = 'check_violation';
  end if;
  if old.teslim_at is not null and (
       new.teslim is distinct from old.teslim
       or new.teslim_at is distinct from old.teslim_at
       or new.on_puan is distinct from old.on_puan
       or new.kriter_set_id is distinct from old.kriter_set_id
       or new.kriter_durumu is distinct from old.kriter_durumu) then
    raise exception 'Teslim edilmiş formun ön puanı ve beyanı değiştirilemez.' using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function private.arvo_docentlik_formu_koru() from public, anon;

/*
  Bağlantı oluştur: deneme (test verisi) işareti eklendi; gövde
  20261213200910 ile aynı. Eski imza gerçek (deneme olmayan) form açan bir
  yönlendirme olarak kalır (gerekçe: taslak kaydetteki not).
*/
create or replace function public.docentlik_formu_olustur(
  p_opportunity uuid, p_aday_ad text, p_aday_eposta text, p_temel_alan text, p_donem text, p_gun integer, p_anahtar text,
  p_deneme boolean)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  o record;
  v_id uuid;
  v_ad text;
begin
  select id, organization_id into o from public.crm_opportunities where id = p_opportunity;
  if o.id is null then
    raise exception 'Talep bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.arvo_docentlik_acik(o.organization_id) then
    raise exception 'Doçentlik hesaplayıcısı bu kurumda açık değil.' using errcode = '42501';
  end if;
  if not private.arvo_can_access_opportunity(o.id)
     or coalesce(private.arvo_docentlik_rol(o.organization_id), '') = 'operasyoncu' then
    raise exception 'Bu talep için form bağlantısı oluşturma yetkiniz yok.' using errcode = '42501';
  end if;
  if p_gun is null or p_gun < 1 or p_gun > 60 then
    raise exception 'Geçerlilik süresi 1 ile 60 gün arasında olmalı.' using errcode = 'check_violation';
  end if;
  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = o.organization_id
  where u.id = (select auth.uid());

  insert into public.docentlik_formlari
    (organization_id, opportunity_id, aday_ad, aday_eposta, temel_alan, donem, son_gecerlilik, olusturan_user_id, olusturan_ad, deneme)
  values (o.organization_id, o.id, btrim(p_aday_ad), nullif(btrim(coalesce(p_aday_eposta, '')), ''),
          nullif(btrim(coalesce(p_temel_alan, '')), ''), nullif(btrim(coalesce(p_donem, '')), ''),
          now() + make_interval(days => p_gun), (select auth.uid()), v_ad, coalesce(p_deneme, false))
  returning id into v_id;
  insert into public.docentlik_form_baglantilari (form_id, anahtar) values (v_id, p_anahtar);
  return v_id;
end;
$function$;
revoke all on function public.docentlik_formu_olustur(uuid, text, text, text, text, integer, text, boolean) from public, anon;
grant execute on function public.docentlik_formu_olustur(uuid, text, text, text, text, integer, text, boolean) to authenticated, service_role;

create or replace function public.docentlik_formu_olustur(
  p_opportunity uuid, p_aday_ad text, p_aday_eposta text, p_temel_alan text, p_donem text, p_gun integer, p_anahtar text)
returns uuid
language sql
security definer
set search_path to ''
as $function$
  select public.docentlik_formu_olustur(p_opportunity, p_aday_ad, p_aday_eposta, p_temel_alan, p_donem, p_gun, p_anahtar, false);
$function$;
revoke all on function public.docentlik_formu_olustur(uuid, text, text, text, text, integer, text) from public, anon;
grant execute on function public.docentlik_formu_olustur(uuid, text, text, text, text, integer, text) to authenticated, service_role;

/*
  Teslim. Eskiden verilen set yalnızca "doğrulanmış mı" diye bakılıyordu.
  Artık: doğrulanmış resmî set → 'dogrulandi'; demo set → yalnızca deneme
  formunda, 'demo'; başka her şey reddedilir. Set verilmezse 'bekleniyor'.
*/
create or replace function public.arvo_docentlik_teslim(
  p_anahtar text, p_veri jsonb, p_temel_alan text, p_donem text, p_kriter_set uuid, p_on_puan jsonb, p_ozet text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  s public.docentlik_kriter_setleri%rowtype;
  v_temsilci uuid;
  v_durum text;
begin
  f := private.arvo_docentlik_acik_form(p_anahtar);
  if p_veri is null or jsonb_typeof(p_veri) <> 'object' or octet_length(p_veri::text) > 200000 then
    raise exception 'Form okunamadı.' using errcode = 'check_violation';
  end if;
  if p_donem is null or p_donem !~ '^[0-9]{4}-(03|10)$' or coalesce(btrim(p_temel_alan), '') = '' then
    raise exception 'Temel alan ve başvuru dönemi seçilmeli.' using errcode = 'check_violation';
  end if;
  if p_kriter_set is not null then
    select * into s from public.docentlik_kriter_setleri
    where id = p_kriter_set and organization_id = f.organization_id
      and temel_alan = btrim(p_temel_alan) and donem = p_donem;
    if s.id is not null and s.tur = 'resmi' and s.durum = 'dogrulandi' then
      v_durum := 'dogrulandi';
    elsif s.id is not null and s.tur = 'demo' and s.durum = 'taslak' and f.deneme then
      v_durum := 'demo';
    else
      raise exception 'Kriter seti bu alan ve dönem için doğrulanmış değil.' using errcode = 'check_violation';
    end if;
    if p_on_puan is null or jsonb_typeof(p_on_puan) <> 'object' then
      raise exception 'Ön puan hesaplanamadı.' using errcode = 'check_violation';
    end if;
  else
    v_durum := 'bekleniyor';
  end if;

  update public.docentlik_formlari
     set teslim = p_veri, teslim_at = now(), taslak = null,
         temel_alan = btrim(p_temel_alan), donem = p_donem,
         kriter_set_id = p_kriter_set, kriter_durumu = v_durum,
         on_puan = case when v_durum = 'bekleniyor' then null else p_on_puan end
   where id = f.id;

  if f.olusturan_user_id is not null then
    insert into public.crm_internal_comments (organization_id, opportunity_id, context_type, context_id, body, created_by)
    values (f.organization_id, f.opportunity_id, 'request', f.opportunity_id,
            left(coalesce(nullif(btrim(p_ozet), ''), 'Doçentlik ön değerlendirme formu teslim edildi.'), 4000),
            f.olusturan_user_id);
  end if;

  select e.user_id into v_temsilci
  from public.crm_opportunities o join public.hr_employees e on e.id = o.assigned_employee_id and e.organization_id = o.organization_id
  where o.id = f.opportunity_id;

  insert into public.notifications (organization_id, user_id, audience, category, title, message, action_url, metadata)
  select f.organization_id, kisi, 'organization', 'docentlik_formu',
         'Doçentlik formu teslim edildi',
         f.aday_ad || case v_durum
           when 'dogrulandi' then ' · ön puan hazır'
           when 'demo' then ' · deneme formu, demo puan'
           else ' · kriter doğrulaması bekleniyor' end,
         '/panel/docentlik/' || f.id::text,
         jsonb_build_object('form_id', f.id, 'opportunity_id', f.opportunity_id, 'kriter_durumu', v_durum)
  from (select distinct unnest(array[f.olusturan_user_id, v_temsilci]) as kisi) k
  where kisi is not null;
  return v_durum;
end;
$function$;
revoke all on function public.arvo_docentlik_teslim(text, jsonb, text, text, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.arvo_docentlik_teslim(text, jsonb, text, text, uuid, jsonb, text) to service_role;
