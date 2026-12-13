-- docentlik_on_degerlendirme
--
-- DOÇENTLİK PUAN HESAPLAYICISI: CRM'DEN ADAY FORMU VE ÖN PUAN (13.12.2026).
--
-- Eskiden AkademikMerkez'in danışmanı adaya tek dosyalık bir HTML form
-- gönderiyordu; aday formu tarayıcıda doldurup bir JSON dosyası indiriyor,
-- dosyayı e-postayla danışmana yolluyordu. Puan adayın tarayıcısında, dosyaya
-- gömülü eşiklerle hesaplanıyordu: eşikler kimin, hangi resmî metinden, hangi
-- başvuru dönemi için aldığı belli değildi ve teslim CRM kaydına hiç
-- ulaşmıyordu (danışman elle aktarıyordu). ArvoLab'daki eski hesaplayıcı
-- 20.11.2026'da ürün kararıyla kaldırılmıştı.
--
-- Bu migration:
--   1. docentlik_kurum_ayarlari: hesaplayıcının açık olduğu kurumlar. İlk
--      aşamada yalnızca AkademikMerkez (aşağıda slug ile). Satırı yalnızca
--      platform yazar (service_role).
--   2. docentlik_kriter_setleri: temel alan + başvuru dönemi için SÜRÜMLÜ
--      kriter seti. Ön puan yalnızca "dogrulandi" bir setle hesaplanır;
--      doğrulama kaynağı (resmî metnin adı, https adresi, yayım tarihi) ve
--      doğrulayan kişi kayda girer. Doğrulanmış set değiştirilemez; değişiklik
--      yeni sürümle yapılır, eskisi "geri_cekildi" olur.
--   3. docentlik_formlari: adaya özel, süreli ve iptal edilebilir form.
--      Taslak, teslim, sunucuda hesaplanan ön puan ve AYRI tutulan uzman
--      onaylı puan. Ön puan bir kez yazıldıktan sonra değişmez (tetikleyici).
--   4. docentlik_form_baglantilari: adayın bağlantısındaki anahtar. Ayrı
--      tablo ve istemciye HİÇ açık değil: anahtar yalnızca aday kapısına
--      (service_role) ve yetkisi doğrulanmış sunucu koduna görünür.
--   5. docentlik_form_belgeleri: adayın yüklediği belgelerin kaydı; dosya
--      özel depoda ('docentlik-belgeleri').
--
-- Tablolara istemciden YAZMA yok: yalnızca SELECT (RLS) ve definer işlevler.

-- 0. Yardımcılar ---------------------------------------------------------------
create table if not exists public.docentlik_kurum_ayarlari (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  acik boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.docentlik_kurum_ayarlari enable row level security;

drop policy if exists members_read_docentlik_ayari on public.docentlik_kurum_ayarlari;
create policy members_read_docentlik_ayari on public.docentlik_kurum_ayarlari
  for select to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = docentlik_kurum_ayarlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active));

revoke all on table public.docentlik_kurum_ayarlari from public, anon, authenticated;
grant select on table public.docentlik_kurum_ayarlari to authenticated;
grant all on table public.docentlik_kurum_ayarlari to service_role;

create or replace function private.arvo_docentlik_acik(p_organization uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (select 1 from public.docentlik_kurum_ayarlari a
                 where a.organization_id = p_organization and a.acik)
$function$;
revoke all on function private.arvo_docentlik_acik(uuid) from public, anon;
grant execute on function private.arvo_docentlik_acik(uuid) to authenticated, service_role;

-- Etkin üyenin rolü (yoksa null).
create or replace function private.arvo_docentlik_rol(p_organization uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select m.role::text from public.organization_memberships m
  where m.organization_id = p_organization and m.user_id = (select auth.uid()) and m.is_active
  limit 1
$function$;
revoke all on function private.arvo_docentlik_rol(uuid) from public, anon;
grant execute on function private.arvo_docentlik_rol(uuid) to authenticated, service_role;

-- 1. Kriter setleri -------------------------------------------------------------
create table if not exists public.docentlik_kriter_setleri (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  temel_alan text not null,
  donem text not null,
  surum integer not null default 1,
  ad text not null,
  kurallar jsonb not null default '{}'::jsonb,
  durum text not null default 'taslak',
  kaynak_adi text,
  kaynak_url text,
  kaynak_tarihi date,
  dogrulayan_user_id uuid references auth.users(id) on delete set null,
  dogrulayan_ad text,
  dogrulama_at timestamptz,
  dogrulama_notu text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint docentlik_kriter_setleri_alan_check check (char_length(temel_alan) between 2 and 120),
  constraint docentlik_kriter_setleri_donem_check check (donem ~ '^[0-9]{4}-(03|10)$'),
  constraint docentlik_kriter_setleri_surum_check check (surum >= 1),
  constraint docentlik_kriter_setleri_ad_check check (char_length(ad) between 3 and 200),
  constraint docentlik_kriter_setleri_durum_check check (durum = any (array['taslak', 'dogrulandi', 'geri_cekildi'])),
  constraint docentlik_kriter_setleri_kurallar_check check (jsonb_typeof(kurallar) = 'object'),
  -- Doğrulanmış set kaynaksız olamaz: "kim, hangi metinden" sorusunun cevabı kayıtta.
  constraint docentlik_kriter_setleri_dogrulama_check check (
    durum = 'taslak'
    or (kaynak_adi is not null and char_length(kaynak_adi) between 3 and 300
        and kaynak_url ~ '^https://' and char_length(kaynak_url) <= 500
        and kaynak_tarihi is not null and dogrulama_at is not null)),
  constraint docentlik_kriter_setleri_surum_key unique (organization_id, temel_alan, donem, surum)
);

-- Bir alan + dönem için aynı anda tek doğrulanmış set: ön puan hangi setle hesaplandı sorusu tek cevaplı.
create unique index if not exists docentlik_kriter_setleri_tek_dogrulanmis
  on public.docentlik_kriter_setleri (organization_id, temel_alan, donem) where durum = 'dogrulandi';

alter table public.docentlik_kriter_setleri enable row level security;

drop policy if exists members_read_docentlik_kriter on public.docentlik_kriter_setleri;
create policy members_read_docentlik_kriter on public.docentlik_kriter_setleri
  for select to authenticated
  using (private.arvo_docentlik_acik(organization_id) and private.arvo_docentlik_rol(organization_id) is not null);

revoke all on table public.docentlik_kriter_setleri from public, anon, authenticated;
grant select on table public.docentlik_kriter_setleri to authenticated;
grant all on table public.docentlik_kriter_setleri to service_role;

/*
  Doğrulanmış set DONDURULUR: kurallar, alan, dönem ve kaynak değişmez;
  yalnızca "geri_cekildi"ye geçebilir. Eskiden (HTML formunda) eşik
  değişince geçmiş hesapların neye göre yapıldığı kayboluyordu.
*/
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
       or new.kaynak_adi is distinct from old.kaynak_adi
       or new.kaynak_url is distinct from old.kaynak_url
       or new.kaynak_tarihi is distinct from old.kaynak_tarihi
       or new.dogrulama_at is distinct from old.dogrulama_at then
      raise exception 'Doğrulanmış kriter seti değiştirilemez; yeni sürüm oluşturun.' using errcode = 'check_violation';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function private.arvo_docentlik_kriter_dondur() from public, anon;

drop trigger if exists docentlik_kriter_dondur on public.docentlik_kriter_setleri;
create trigger docentlik_kriter_dondur
  before update on public.docentlik_kriter_setleri
  for each row execute function private.arvo_docentlik_kriter_dondur();

/*
  Taslak kaydet: p_id null ise yeni taslak (aynı alan + dönemin bir sonraki
  sürümü), dolu ise var olan TASLAĞI günceller. Yetki: owner/admin
  (crm.docentlik.kriter, rlsBagli).
*/
create or replace function public.docentlik_kriter_taslagi_kaydet(
  p_organization uuid, p_id uuid, p_temel_alan text, p_donem text, p_ad text, p_kurallar jsonb)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_surum integer;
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
  if p_id is null then
    select coalesce(max(surum), 0) + 1 into v_surum from public.docentlik_kriter_setleri
    where organization_id = p_organization and temel_alan = btrim(p_temel_alan) and donem = p_donem;
    insert into public.docentlik_kriter_setleri (organization_id, temel_alan, donem, surum, ad, kurallar, created_by)
    values (p_organization, btrim(p_temel_alan), p_donem, v_surum, btrim(p_ad), p_kurallar, (select auth.uid()))
    returning id into v_id;
    return v_id;
  end if;
  update public.docentlik_kriter_setleri
     set ad = btrim(p_ad), kurallar = p_kurallar
   where id = p_id and organization_id = p_organization and durum = 'taslak'
  returning id into v_id;
  if v_id is null then
    raise exception 'Yalnızca taslak kriter seti düzenlenebilir.' using errcode = 'check_violation';
  end if;
  return v_id;
end;
$function$;
revoke all on function public.docentlik_kriter_taslagi_kaydet(uuid, uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.docentlik_kriter_taslagi_kaydet(uuid, uuid, text, text, text, jsonb) to authenticated, service_role;

/*
  Doğrula: resmî kaynağın adı, https adresi ve yayım tarihi zorunlu. Aynı
  alan + dönemde önceden doğrulanmış set varsa geri çekilir (tek
  doğrulanmış set). Doğrulayan kişinin adı kayda yazılır.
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
begin
  select * into s from public.docentlik_kriter_setleri where id = p_id for update;
  if s.id is null then
    raise exception 'Kriter seti bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.arvo_docentlik_acik(s.organization_id)
     or coalesce(private.arvo_docentlik_rol(s.organization_id), '') not in ('owner', 'admin') then
    raise exception 'Kriter setini yalnızca yönetici doğrulayabilir.' using errcode = '42501';
  end if;
  if s.durum <> 'taslak' then
    raise exception 'Yalnızca taslak kriter seti doğrulanabilir.' using errcode = 'check_violation';
  end if;
  if coalesce(s.kurallar->'maddeler', 'null'::jsonb) = 'null'::jsonb then
    raise exception 'Kural tablosu boş bir set doğrulanamaz.' using errcode = 'check_violation';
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

-- 2. Aday formları ---------------------------------------------------------------
create table if not exists public.docentlik_formlari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  -- Kaskat: talep silinirse formu da gider (müşteri soruları gibi); talep silme yolu panelde yok.
  opportunity_id uuid not null references public.crm_opportunities(id) on delete cascade,
  aday_ad text not null,
  aday_eposta text,
  temel_alan text,
  donem text,
  son_gecerlilik timestamptz not null,
  iptal_at timestamptz,
  iptal_eden uuid references auth.users(id) on delete set null,
  olusturan_user_id uuid references auth.users(id) on delete set null,
  olusturan_ad text,
  taslak jsonb,
  taslak_at timestamptz,
  teslim jsonb,
  teslim_at timestamptz,
  on_puan jsonb,
  kriter_set_id uuid references public.docentlik_kriter_setleri(id) on delete restrict,
  kriter_durumu text,
  uzman_puan numeric(6,2),
  uzman_notu text,
  uzman_user_id uuid references auth.users(id) on delete set null,
  uzman_ad text,
  uzman_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint docentlik_formlari_ad_check check (char_length(aday_ad) between 2 and 120),
  constraint docentlik_formlari_eposta_check check (aday_eposta is null or char_length(aday_eposta) <= 200),
  constraint docentlik_formlari_donem_check check (donem is null or donem ~ '^[0-9]{4}-(03|10)$'),
  constraint docentlik_formlari_kriter_check check (kriter_durumu is null or kriter_durumu = any (array['dogrulandi', 'bekleniyor'])),
  -- Teslim edilen form ya doğrulanmış setle puanlandı ya da "kriter doğrulaması bekleniyor".
  constraint docentlik_formlari_teslim_check check (
    (teslim_at is null and teslim is null and on_puan is null and kriter_durumu is null)
    or (teslim_at is not null and teslim is not null and kriter_durumu is not null
        and ((kriter_durumu = 'dogrulandi' and kriter_set_id is not null and on_puan is not null)
             or (kriter_durumu = 'bekleniyor' and kriter_set_id is null and on_puan is null)))),
  constraint docentlik_formlari_uzman_check check (
    (uzman_puan is null and uzman_at is null)
    or (uzman_puan is not null and uzman_puan between 0 and 1000 and uzman_at is not null and teslim_at is not null))
);

create index if not exists docentlik_formlari_kurum_idx
  on public.docentlik_formlari (organization_id, created_at desc);
create index if not exists docentlik_formlari_talep_idx
  on public.docentlik_formlari (organization_id, opportunity_id, created_at desc);

alter table public.docentlik_formlari enable row level security;

-- Talebi görebilen görür (satış temsilcisi, owner/admin/manager, işi yürüten); kurumda hesaplayıcı açık olmalı.
drop policy if exists members_read_docentlik_formlari on public.docentlik_formlari;
create policy members_read_docentlik_formlari on public.docentlik_formlari
  for select to authenticated
  using (private.arvo_docentlik_acik(organization_id) and private.arvo_can_access_opportunity(opportunity_id));

revoke all on table public.docentlik_formlari from public, anon, authenticated;
grant select on table public.docentlik_formlari to authenticated;
grant all on table public.docentlik_formlari to service_role;

/*
  Ön puan bir kez yazıldıktan sonra DEĞİŞMEZ. Uzman onaylı puan ayrı
  sütunlarda; uzmanın kararı ön puanı ezmesin, satışçı adaya ne
  söylendiğini her zaman görebilsin.
*/
create or replace function private.arvo_docentlik_formu_koru()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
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

drop trigger if exists docentlik_formu_koru on public.docentlik_formlari;
create trigger docentlik_formu_koru
  before update on public.docentlik_formlari
  for each row execute function private.arvo_docentlik_formu_koru();

-- 3. Bağlantı anahtarı -----------------------------------------------------------
create table if not exists public.docentlik_form_baglantilari (
  form_id uuid primary key references public.docentlik_formlari(id) on delete cascade,
  anahtar text not null unique,
  constraint docentlik_form_baglantilari_anahtar_check check (anahtar ~ '^[A-Za-z0-9_-]{32,128}$')
);
alter table public.docentlik_form_baglantilari enable row level security;
-- Politika YOK ve istemciye hak yok: anahtar yalnızca service_role ile okunur.
revoke all on table public.docentlik_form_baglantilari from public, anon, authenticated;
grant all on table public.docentlik_form_baglantilari to service_role;

-- 4. Belgeler ----------------------------------------------------------------------
create table if not exists public.docentlik_form_belgeleri (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  form_id uuid not null references public.docentlik_formlari(id) on delete cascade,
  tur text not null,
  ad text not null,
  yol text not null unique,
  boyut integer not null,
  mime text not null,
  created_at timestamptz not null default now(),
  constraint docentlik_form_belgeleri_tur_check check (tur = any (array[
    'cv', 'diploma', 'yayin', 'kabul', 'atif', 'ders', 'dil', 'proje', 'tez', 'kitap', 'bildiri', 'diger'])),
  constraint docentlik_form_belgeleri_ad_check check (char_length(ad) between 1 and 200),
  constraint docentlik_form_belgeleri_boyut_check check (boyut between 1 and 10485760)
);
create index if not exists docentlik_form_belgeleri_form_idx on public.docentlik_form_belgeleri (form_id, created_at);
alter table public.docentlik_form_belgeleri enable row level security;

drop policy if exists members_read_docentlik_belgeleri on public.docentlik_form_belgeleri;
create policy members_read_docentlik_belgeleri on public.docentlik_form_belgeleri
  for select to authenticated
  using (exists (select 1 from public.docentlik_formlari f
                 where f.id = docentlik_form_belgeleri.form_id
                   and private.arvo_docentlik_acik(f.organization_id)
                   and private.arvo_can_access_opportunity(f.opportunity_id)));

revoke all on table public.docentlik_form_belgeleri from public, anon, authenticated;
grant select on table public.docentlik_form_belgeleri to authenticated;
grant all on table public.docentlik_form_belgeleri to service_role;

-- 5. Panel işlevleri ---------------------------------------------------------------
/*
  Bağlantı oluştur. Anahtar sunucuda üretilir (crypto) ve buraya verilir;
  işlev yalnızca biçimini denetler. Talebi göremeyen bağlantı oluşturamaz.
  Süre 1–60 gün.
*/
create or replace function public.docentlik_formu_olustur(
  p_opportunity uuid, p_aday_ad text, p_aday_eposta text, p_temel_alan text, p_donem text, p_gun integer, p_anahtar text)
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
    (organization_id, opportunity_id, aday_ad, aday_eposta, temel_alan, donem, son_gecerlilik, olusturan_user_id, olusturan_ad)
  values (o.organization_id, o.id, btrim(p_aday_ad), nullif(btrim(coalesce(p_aday_eposta, '')), ''),
          nullif(btrim(coalesce(p_temel_alan, '')), ''), nullif(btrim(coalesce(p_donem, '')), ''),
          now() + make_interval(days => p_gun), (select auth.uid()), v_ad)
  returning id into v_id;
  insert into public.docentlik_form_baglantilari (form_id, anahtar) values (v_id, p_anahtar);
  return v_id;
end;
$function$;
revoke all on function public.docentlik_formu_olustur(uuid, text, text, text, text, integer, text) from public, anon;
grant execute on function public.docentlik_formu_olustur(uuid, text, text, text, text, integer, text) to authenticated, service_role;

create or replace function public.docentlik_formu_iptal(p_form uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
begin
  select * into f from public.docentlik_formlari where id = p_form for update;
  if f.id is null or not private.arvo_docentlik_acik(f.organization_id)
     or not private.arvo_can_access_opportunity(f.opportunity_id)
     or coalesce(private.arvo_docentlik_rol(f.organization_id), '') = 'operasyoncu' then
    raise exception 'Form bulunamadı ya da iptal yetkiniz yok.' using errcode = '42501';
  end if;
  if f.teslim_at is not null then
    raise exception 'Teslim edilmiş form iptal edilemez.' using errcode = 'check_violation';
  end if;
  if f.iptal_at is not null then
    return;
  end if;
  update public.docentlik_formlari set iptal_at = now(), iptal_eden = (select auth.uid()) where id = f.id;
end;
$function$;
revoke all on function public.docentlik_formu_iptal(uuid) from public, anon;
grant execute on function public.docentlik_formu_iptal(uuid) to authenticated, service_role;

/*
  Uzman onaylı puan: owner/admin/manager (crm.docentlik.uzman, rlsBagli).
  Ön puana DOKUNMAZ; tetikleyici de buna izin vermez.
*/
create or replace function public.docentlik_uzman_puani_kaydet(p_form uuid, p_puan numeric, p_notu text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  v_ad text;
begin
  select * into f from public.docentlik_formlari where id = p_form for update;
  if f.id is null or not private.arvo_docentlik_acik(f.organization_id)
     or coalesce(private.arvo_docentlik_rol(f.organization_id), '') not in ('owner', 'admin', 'manager') then
    raise exception 'Uzman puanını yalnızca yetkili uzman girebilir.' using errcode = '42501';
  end if;
  if f.teslim_at is null then
    raise exception 'Form henüz teslim edilmedi.' using errcode = 'check_violation';
  end if;
  if p_puan is null or p_puan < 0 or p_puan > 1000 then
    raise exception 'Uzman puanı 0 ile 1000 arasında olmalı.' using errcode = 'check_violation';
  end if;
  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = f.organization_id
  where u.id = (select auth.uid());
  update public.docentlik_formlari
     set uzman_puan = round(p_puan, 2), uzman_notu = nullif(btrim(coalesce(p_notu, '')), ''),
         uzman_user_id = (select auth.uid()), uzman_ad = v_ad, uzman_at = now()
   where id = f.id;
end;
$function$;
revoke all on function public.docentlik_uzman_puani_kaydet(uuid, numeric, text) from public, anon;
grant execute on function public.docentlik_uzman_puani_kaydet(uuid, numeric, text) to authenticated, service_role;

-- 6. Aday kapısı (yalnızca service_role) --------------------------------------------
/*
  Anahtarla formu bul. Durum: acik / teslim / iptal / suresi_doldu.
  Uzman puanı, ön puan ve personel alanları DÖNMEZ: aday bağlantısı uzman
  ekranlarına erişim sağlamaz.
*/
create or replace function public.arvo_docentlik_aday_formu(p_anahtar text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  v_kurum text;
begin
  select d.* into f from public.docentlik_form_baglantilari b
  join public.docentlik_formlari d on d.id = b.form_id
  where b.anahtar = p_anahtar;
  if f.id is null or not private.arvo_docentlik_acik(f.organization_id) then
    return null;
  end if;
  select coalesce(nullif(btrim(display_name), ''), name) into v_kurum from public.organizations where id = f.organization_id;
  return jsonb_build_object(
    'id', f.id,
    'kurum', v_kurum,
    'aday_ad', f.aday_ad,
    'aday_eposta', f.aday_eposta,
    'temel_alan', f.temel_alan,
    'donem', f.donem,
    'son_gecerlilik', f.son_gecerlilik,
    'teslim_at', f.teslim_at,
    'durum', case
      when f.teslim_at is not null then 'teslim'
      when f.iptal_at is not null then 'iptal'
      when f.son_gecerlilik <= now() then 'suresi_doldu'
      else 'acik' end,
    'taslak', case when f.teslim_at is null then f.taslak else null end,
    'taslak_at', f.taslak_at,
    'belgeler', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'tur', g.tur, 'ad', g.ad, 'boyut', g.boyut) order by g.created_at)
                          from public.docentlik_form_belgeleri g where g.form_id = f.id), '[]'::jsonb));
end;
$function$;
revoke all on function public.arvo_docentlik_aday_formu(text) from public, anon, authenticated;
grant execute on function public.arvo_docentlik_aday_formu(text) to service_role;

-- Açık formu kilitleyip döndürür; değilse nedeniyle hata verir.
create or replace function private.arvo_docentlik_acik_form(p_anahtar text)
returns public.docentlik_formlari
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
begin
  select d.* into f from public.docentlik_form_baglantilari b
  join public.docentlik_formlari d on d.id = b.form_id
  where b.anahtar = p_anahtar
  for update of d;
  if f.id is null or not private.arvo_docentlik_acik(f.organization_id) then
    raise exception 'Form bağlantısı geçersiz.' using errcode = 'P0002';
  end if;
  if f.teslim_at is not null then
    raise exception 'Bu form zaten teslim edildi.' using errcode = 'check_violation';
  end if;
  if f.iptal_at is not null then
    raise exception 'Bu form bağlantısı iptal edildi.' using errcode = 'check_violation';
  end if;
  if f.son_gecerlilik <= now() then
    raise exception 'Bu form bağlantısının süresi doldu.' using errcode = 'check_violation';
  end if;
  return f;
end;
$function$;
revoke all on function private.arvo_docentlik_acik_form(text) from public, anon, authenticated;
grant execute on function private.arvo_docentlik_acik_form(text) to service_role;

create or replace function public.arvo_docentlik_taslak_kaydet(p_anahtar text, p_veri jsonb)
returns timestamptz
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  v_an timestamptz := now();
begin
  f := private.arvo_docentlik_acik_form(p_anahtar);
  if p_veri is null or jsonb_typeof(p_veri) <> 'object' or octet_length(p_veri::text) > 200000 then
    raise exception 'Taslak okunamadı.' using errcode = 'check_violation';
  end if;
  update public.docentlik_formlari set taslak = p_veri, taslak_at = v_an where id = f.id;
  return v_an;
end;
$function$;
revoke all on function public.arvo_docentlik_taslak_kaydet(text, jsonb) from public, anon, authenticated;
grant execute on function public.arvo_docentlik_taslak_kaydet(text, jsonb) to service_role;

/*
  Teslim. Ön puan SUNUCUDA (lib/docentlik/puan.ts) doğrulanmış kriter
  setiyle hesaplanıp buraya verilir; set verilmediyse form "kriter
  doğrulaması bekleniyor" olarak teslim alınır. Verilen setin bu kurumun,
  bu alan + dönemin DOĞRULANMIŞ seti olduğu burada da denetlenir.
  Teslim CRM kaydına yazılır: talebin kurum içi yorumlarına özet, form
  oluşturana ve talebin temsilcisine bildirim.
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
    if not exists (select 1 from public.docentlik_kriter_setleri s
                   where s.id = p_kriter_set and s.organization_id = f.organization_id and s.durum = 'dogrulandi'
                     and s.temel_alan = btrim(p_temel_alan) and s.donem = p_donem) then
      raise exception 'Kriter seti bu alan ve dönem için doğrulanmış değil.' using errcode = 'check_violation';
    end if;
    if p_on_puan is null or jsonb_typeof(p_on_puan) <> 'object' then
      raise exception 'Ön puan hesaplanamadı.' using errcode = 'check_violation';
    end if;
    v_durum := 'dogrulandi';
  else
    v_durum := 'bekleniyor';
  end if;

  update public.docentlik_formlari
     set teslim = p_veri, teslim_at = now(), taslak = null,
         temel_alan = btrim(p_temel_alan), donem = p_donem,
         kriter_set_id = p_kriter_set, kriter_durumu = v_durum,
         on_puan = case when v_durum = 'dogrulandi' then p_on_puan else null end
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
         f.aday_ad || case when v_durum = 'dogrulandi' then ' · ön puan hazır' else ' · kriter doğrulaması bekleniyor' end,
         '/panel/docentlik/' || f.id::text,
         jsonb_build_object('form_id', f.id, 'opportunity_id', f.opportunity_id, 'kriter_durumu', v_durum)
  from (select distinct unnest(array[f.olusturan_user_id, v_temsilci]) as kisi) k
  where kisi is not null;
  return v_durum;
end;
$function$;
revoke all on function public.arvo_docentlik_teslim(text, jsonb, text, text, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.arvo_docentlik_teslim(text, jsonb, text, text, uuid, jsonb, text) to service_role;

create or replace function public.arvo_docentlik_belge_ekle(
  p_anahtar text, p_tur text, p_ad text, p_yol text, p_boyut integer, p_mime text)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  v_id uuid;
begin
  f := private.arvo_docentlik_acik_form(p_anahtar);
  if (select count(*) from public.docentlik_form_belgeleri where form_id = f.id) >= 40 then
    raise exception 'En çok 40 belge yüklenebilir.' using errcode = 'check_violation';
  end if;
  if p_yol is null or p_yol not like f.organization_id::text || '/' || f.id::text || '/%' then
    raise exception 'Belge yolu geçersiz.' using errcode = 'check_violation';
  end if;
  insert into public.docentlik_form_belgeleri (organization_id, form_id, tur, ad, yol, boyut, mime)
  values (f.organization_id, f.id, p_tur, left(btrim(p_ad), 200), p_yol, p_boyut, p_mime)
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.arvo_docentlik_belge_ekle(text, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.arvo_docentlik_belge_ekle(text, text, text, text, integer, text) to service_role;

-- Teslimden önce adayın kendi belgesini kaldırması; silinen yol döner (depodan da silinsin).
create or replace function public.arvo_docentlik_belge_sil(p_anahtar text, p_belge uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  v_yol text;
begin
  f := private.arvo_docentlik_acik_form(p_anahtar);
  delete from public.docentlik_form_belgeleri where id = p_belge and form_id = f.id returning yol into v_yol;
  if v_yol is null then
    raise exception 'Belge bulunamadı.' using errcode = 'P0002';
  end if;
  return v_yol;
end;
$function$;
revoke all on function public.arvo_docentlik_belge_sil(text, uuid) from public, anon, authenticated;
grant execute on function public.arvo_docentlik_belge_sil(text, uuid) to service_role;

-- 7. Depo ve ilk kurum ---------------------------------------------------------------
-- Belgeler: özel depo, politika yok; okuma/yazma yalnızca service_role (imzalı kısa ömürlü bağlantı).
do $depo$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('docentlik-belgeleri', 'docentlik-belgeleri', false, 10485760,
            array['application/pdf', 'image/jpeg', 'image/png',
                  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;
end
$depo$;

-- İlk aşama: yalnızca AkademikMerkez. Canlıya uygulamadan önce kurumun slug'ını doğrulayın.
insert into public.docentlik_kurum_ayarlari (organization_id)
select id from public.organizations where slug = 'akademikmerkez'
on conflict (organization_id) do nothing;
