-- docentlik_kvkk_aydinlatma_ve_rapor
--
-- DOÇENTLİK ADAY FORMU · KVKK AYDINLATMA, AYRI AÇIK RIZA VE RAPOR NUMARASI (14.12.2026).
--
-- Eskiden aday formu hiçbir aydınlatma göstermeden kişisel veriyi
-- topluyordu; tek bir "bilgilerin doğruluğunu ve kullanılmasını kabul
-- ediyorum" kutusu hem doğruluk beyanını hem de rızayı aynı işarete
-- bağlıyordu. KVKK m.10 aydınlatmayı veri toplanmadan ÖNCE ister; açık rıza
-- (m.5/1) başka bir beyana bağlanamaz, ayrı bir eylemle verilir.
--
-- Bu migration:
--   1. docentlik_kurum_ayarlari'na kurumun aydınlatma metni (veri sorumlusu,
--      amaç, hukuki sebep, toplama yöntemi, aktarım, haklar), sürümü ve
--      ONAYI. Metin her kaydedilişte yeni sürüm olur ve onayı düşer: kurum
--      metni gözden geçirip onaylamadan aday formu veri toplamaz.
--   2. docentlik_formlari'na adayın okuduğu metnin ANLIK GÖRÜNTÜSÜ ve
--      zamanı, ayrı açık rıza (verildi / geri alındı) ve rapor numarası.
--   3. private.arvo_docentlik_acik_form yeniden yazıldı (gövde
--      20261213200910'dan): onaylı metin yoksa ya da aday okumadıysa taslak,
--      belge ve teslim reddedilir. Eskiden yalnızca bağlantının açıklığına
--      bakıyordu.
--   4. Aday kapısı (arvo_docentlik_aday_formu) yeniden yazıldı: onaylı
--      metni, adayın okuma ve rıza durumunu ve kurum logosunu da döndürür.
--   5. public.arvo_docentlik_aydinlatma_okundu / arvo_docentlik_acik_riza:
--      aday kapısından (service_role).
--   6. public.docentlik_aydinlatma_kaydet / docentlik_aydinlatma_onayla:
--      panelden; yalnızca Kurum Sahibi ve yönetici (kriter seti taslağıyla
--      aynı kural: crm.docentlik.kriter).
--   7. Rapor numarası (DR-YYYY-NNNN) teslim anında tetikleyiciyle verilir;
--      ekran ve PDF aynı numarayı okur.

-- 1. Kurum metni --------------------------------------------------------------------
alter table public.docentlik_kurum_ayarlari
  add column if not exists aydinlatma jsonb,
  add column if not exists acik_riza_metni text,
  add column if not exists aydinlatma_surum integer not null default 0,
  add column if not exists aydinlatma_kaydeden_ad text,
  add column if not exists aydinlatma_kayit_at timestamptz,
  add column if not exists aydinlatma_onay_at timestamptz,
  add column if not exists aydinlatma_onaylayan uuid references auth.users(id) on delete set null,
  add column if not exists aydinlatma_onaylayan_ad text;

alter table public.docentlik_kurum_ayarlari
  drop constraint if exists docentlik_kurum_ayarlari_aydinlatma_check;
alter table public.docentlik_kurum_ayarlari
  add constraint docentlik_kurum_ayarlari_aydinlatma_check check (aydinlatma is null or jsonb_typeof(aydinlatma) = 'object');
alter table public.docentlik_kurum_ayarlari
  drop constraint if exists docentlik_kurum_ayarlari_onay_check;
-- Onay ancak metin varken olur.
alter table public.docentlik_kurum_ayarlari
  add constraint docentlik_kurum_ayarlari_onay_check check (aydinlatma_onay_at is null or aydinlatma is not null);

-- 2. Formdaki iz ----------------------------------------------------------------------
alter table public.docentlik_formlari
  add column if not exists aydinlatma_surum integer,
  add column if not exists aydinlatma_metni jsonb,
  add column if not exists aydinlatma_okundu_at timestamptz,
  add column if not exists acik_riza_metni text,
  add column if not exists acik_riza_at timestamptz,
  add column if not exists acik_riza_geri_at timestamptz,
  add column if not exists rapor_no text;

create unique index if not exists docentlik_formlari_rapor_no_key
  on public.docentlik_formlari (organization_id, rapor_no) where rapor_no is not null;

/*
  Okunan metin, rıza ve rapor numarası bir kez yazılınca değişmez: kayıt
  adayın NEYİ okuyup neye rıza verdiğinin kanıtı. Rıza geri alınabilir ama
  verildiği an silinmez, geri alındığı an ayrıca yazılır. Ayrı tetikleyici:
  arvo_docentlik_formu_koru'nun gövdesine dokunulmadı.
*/
create or replace function private.arvo_docentlik_kvkk_koru()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if old.aydinlatma_okundu_at is not null and (
       new.aydinlatma_okundu_at is distinct from old.aydinlatma_okundu_at
       or new.aydinlatma_metni is distinct from old.aydinlatma_metni
       or new.aydinlatma_surum is distinct from old.aydinlatma_surum) then
    raise exception 'Okunan aydınlatma metninin kaydı değiştirilemez.' using errcode = 'check_violation';
  end if;
  if old.acik_riza_at is not null and new.acik_riza_at is distinct from old.acik_riza_at then
    raise exception 'Verilen açık rızanın kaydı değiştirilemez; rıza geri alınabilir.' using errcode = 'check_violation';
  end if;
  if old.rapor_no is not null and new.rapor_no is distinct from old.rapor_no then
    raise exception 'Rapor numarası değiştirilemez.' using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;

drop trigger if exists docentlik_kvkk_koru on public.docentlik_formlari;
create trigger docentlik_kvkk_koru
  before update on public.docentlik_formlari
  for each row execute function private.arvo_docentlik_kvkk_koru();

/*
  Rapor numarası teslimde (ve teslim edilmiş olarak eklenen satırda) verilir:
  kurum + yıl içinde sıralı. Kurum başına danışma kilidiyle: iki teslim aynı
  anda aynı numarayı almasın.
*/
create or replace function private.arvo_docentlik_rapor_no()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_yil text;
  v_sira integer;
begin
  if new.teslim_at is null or new.rapor_no is not null then
    return new;
  end if;
  v_yil := to_char(new.teslim_at at time zone 'Europe/Istanbul', 'YYYY');
  perform pg_advisory_xact_lock(hashtext('docentlik_rapor_no:' || new.organization_id::text || ':' || v_yil));
  select coalesce(max(substring(rapor_no from '^DR-[0-9]{4}-([0-9]+)$')::integer), 0) + 1 into v_sira
  from public.docentlik_formlari
  where organization_id = new.organization_id and rapor_no like 'DR-' || v_yil || '-%';
  new.rapor_no := 'DR-' || v_yil || '-' || lpad(v_sira::text, 4, '0');
  return new;
end;
$function$;
revoke all on function private.arvo_docentlik_rapor_no() from public, anon, authenticated;

drop trigger if exists docentlik_rapor_no on public.docentlik_formlari;
create trigger docentlik_rapor_no
  before insert or update of teslim_at on public.docentlik_formlari
  for each row execute function private.arvo_docentlik_rapor_no();

-- Mevcut teslimler numarasını teslim sırasıyla alır.
update public.docentlik_formlari d
   set rapor_no = 'DR-' || x.yil || '-' || lpad(x.sira::text, 4, '0')
  from (select id, to_char(teslim_at at time zone 'Europe/Istanbul', 'YYYY') as yil,
               row_number() over (partition by organization_id, to_char(teslim_at at time zone 'Europe/Istanbul', 'YYYY') order by teslim_at, id) as sira
          from public.docentlik_formlari where teslim_at is not null and rapor_no is null) x
 where d.id = x.id;

-- 3. Kilit: onaylı metin + adayın okuması ----------------------------------------------
create or replace function private.arvo_docentlik_aydinlatma_onayli(p_organization uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (select 1 from public.docentlik_kurum_ayarlari a
                 where a.organization_id = p_organization and a.aydinlatma is not null and a.aydinlatma_onay_at is not null);
$function$;
revoke all on function private.arvo_docentlik_aydinlatma_onayli(uuid) from public, anon, authenticated;
grant execute on function private.arvo_docentlik_aydinlatma_onayli(uuid) to service_role;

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
  -- 14.12.2026: aydınlatma veri toplanmadan ÖNCE. Eskiden form doğrudan açılıyordu.
  if not private.arvo_docentlik_aydinlatma_onayli(f.organization_id) then
    raise exception 'Form henüz yayımlanmadı: kurumun aydınlatma metni onay bekliyor.' using errcode = 'check_violation';
  end if;
  if f.aydinlatma_okundu_at is null then
    raise exception 'Bilgilerinizi girmeden önce aydınlatma metnini okuyup onaylayın.' using errcode = 'check_violation';
  end if;
  return f;
end;
$function$;
revoke all on function private.arvo_docentlik_acik_form(text) from public, anon, authenticated;
grant execute on function private.arvo_docentlik_acik_form(text) to service_role;

-- 4. Aday kapısı ------------------------------------------------------------------------
create or replace function public.arvo_docentlik_aday_formu(p_anahtar text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  a public.docentlik_kurum_ayarlari%rowtype;
  v_kurum text;
  v_logo text;
begin
  select d.* into f from public.docentlik_form_baglantilari b
  join public.docentlik_formlari d on d.id = b.form_id
  where b.anahtar = p_anahtar;
  if f.id is null or not private.arvo_docentlik_acik(f.organization_id) then
    return null;
  end if;
  select coalesce(nullif(btrim(display_name), ''), name), logo_url into v_kurum, v_logo from public.organizations where id = f.organization_id;
  select * into a from public.docentlik_kurum_ayarlari where organization_id = f.organization_id;
  return jsonb_build_object(
    'id', f.id,
    'kurum', v_kurum,
    'kurum_logo', v_logo,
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
      when a.aydinlatma is null or a.aydinlatma_onay_at is null then 'yayimlanmadi'
      else 'acik' end,
    -- Onaysız metin adaya gösterilmez; aday okuduysa OKUDUĞU anlık görüntü döner.
    'aydinlatma', coalesce(f.aydinlatma_metni, case when a.aydinlatma_onay_at is not null then a.aydinlatma end),
    'aydinlatma_surum', coalesce(f.aydinlatma_surum, case when a.aydinlatma_onay_at is not null then a.aydinlatma_surum end),
    'aydinlatma_okundu_at', f.aydinlatma_okundu_at,
    'acik_riza_metni', coalesce(f.acik_riza_metni, case when a.aydinlatma_onay_at is not null then nullif(btrim(a.acik_riza_metni), '') end),
    'acik_riza', f.acik_riza_at is not null and f.acik_riza_geri_at is null,
    -- Geri alınan rıza yeniden verilemez (arvo_docentlik_acik_riza); ekran bunu bilmeli, yoksa
    -- "Açık rıza veriyorum" düğmesini gösterip veritabanı reddini hata diye yazıyordu.
    'acik_riza_geri', f.acik_riza_geri_at is not null,
    'taslak', case when f.teslim_at is null then f.taslak else null end,
    'taslak_at', f.taslak_at,
    'belgeler', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'tur', g.tur, 'ad', g.ad, 'boyut', g.boyut) order by g.created_at)
                          from public.docentlik_form_belgeleri g where g.form_id = f.id), '[]'::jsonb));
end;
$function$;
revoke all on function public.arvo_docentlik_aday_formu(text) from public, anon, authenticated;
grant execute on function public.arvo_docentlik_aday_formu(text) to service_role;

-- 5. Adayın eylemleri -----------------------------------------------------------------
/*
  Aday metni okuduğunu onaylar. p_surum ekranda gösterilen sürüm: arada
  kurum metni değiştirdiyse aday GÖRMEDİĞİ metni onaylamış olmasın diye
  reddedilir. Kilit açık formla aynı (teslim/iptal/süre), ama okuma şartı
  burada aranmaz.
*/
create or replace function public.arvo_docentlik_aydinlatma_okundu(p_anahtar text, p_surum integer)
returns timestamptz
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  a public.docentlik_kurum_ayarlari%rowtype;
begin
  select d.* into f from public.docentlik_form_baglantilari b
  join public.docentlik_formlari d on d.id = b.form_id
  where b.anahtar = p_anahtar
  for update of d;
  if f.id is null or not private.arvo_docentlik_acik(f.organization_id) then
    raise exception 'Form bağlantısı geçersiz.' using errcode = 'P0002';
  end if;
  if f.teslim_at is not null then raise exception 'Bu form zaten teslim edildi.' using errcode = 'check_violation'; end if;
  if f.iptal_at is not null then raise exception 'Bu form bağlantısı iptal edildi.' using errcode = 'check_violation'; end if;
  if f.son_gecerlilik <= now() then raise exception 'Bu form bağlantısının süresi doldu.' using errcode = 'check_violation'; end if;
  if f.aydinlatma_okundu_at is not null then
    return f.aydinlatma_okundu_at;
  end if;
  select * into a from public.docentlik_kurum_ayarlari where organization_id = f.organization_id;
  if a.aydinlatma is null or a.aydinlatma_onay_at is null then
    raise exception 'Form henüz yayımlanmadı: kurumun aydınlatma metni onay bekliyor.' using errcode = 'check_violation';
  end if;
  if p_surum is distinct from a.aydinlatma_surum then
    raise exception 'Aydınlatma metni güncellendi; sayfayı yenileyip güncel metni okuyun.' using errcode = 'check_violation';
  end if;
  update public.docentlik_formlari
     set aydinlatma_surum = a.aydinlatma_surum, aydinlatma_metni = a.aydinlatma,
         acik_riza_metni = nullif(btrim(a.acik_riza_metni), ''), aydinlatma_okundu_at = now()
   where id = f.id;
  return now();
end;
$function$;
revoke all on function public.arvo_docentlik_aydinlatma_okundu(text, integer) from public, anon, authenticated;
grant execute on function public.arvo_docentlik_aydinlatma_okundu(text, integer) to service_role;

/* Açık rıza AYRI eylem; verilmesi formun gönderilmesinin şartı değil. Geri alma, verildiği anı silmez. */
create or replace function public.arvo_docentlik_acik_riza(p_anahtar text, p_ver boolean)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
begin
  f := private.arvo_docentlik_acik_form(p_anahtar);
  if f.acik_riza_metni is null then
    raise exception 'Bu formda açık rıza istenmiyor.' using errcode = 'check_violation';
  end if;
  if p_ver then
    if f.acik_riza_at is not null and f.acik_riza_geri_at is null then return true; end if;
    if f.acik_riza_at is not null then
      raise exception 'Geri alınan rıza bu bağlantıyla yeniden verilemez; danışmanınızla iletişime geçin.' using errcode = 'check_violation';
    end if;
    update public.docentlik_formlari set acik_riza_at = now() where id = f.id;
    return true;
  end if;
  if f.acik_riza_at is not null and f.acik_riza_geri_at is null then
    update public.docentlik_formlari set acik_riza_geri_at = now() where id = f.id;
  end if;
  return false;
end;
$function$;
revoke all on function public.arvo_docentlik_acik_riza(text, boolean) from public, anon, authenticated;
grant execute on function public.arvo_docentlik_acik_riza(text, boolean) to service_role;

-- 6. Panel: metni kaydet / onayla ---------------------------------------------------
create or replace function public.docentlik_aydinlatma_kaydet(p_organization uuid, p_metin jsonb, p_acik_riza text)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_alan text;
  v_surum integer;
  v_ad text;
begin
  if not private.arvo_docentlik_acik(p_organization) then
    raise exception 'Doçentlik ön değerlendirmesi bu kurumda açık değil.' using errcode = '42501';
  end if;
  if coalesce(private.arvo_docentlik_rol(p_organization), '') not in ('owner', 'admin') then
    raise exception 'Aydınlatma metnini yalnızca Kurum Sahibi ve yöneticiler düzenler.' using errcode = '42501';
  end if;
  if p_metin is null or jsonb_typeof(p_metin) <> 'object' then
    raise exception 'Aydınlatma metni okunamadı.' using errcode = 'check_violation';
  end if;
  foreach v_alan in array array['veri_sorumlusu', 'amac', 'hukuki_sebep', 'toplama_yontemi', 'aktarim', 'haklar'] loop
    if char_length(btrim(coalesce(p_metin ->> v_alan, ''))) < 10 or char_length(p_metin ->> v_alan) > 4000 then
      raise exception 'Aydınlatma metninde "%" bölümü 10–4000 karakter olmalı.', v_alan using errcode = 'check_violation';
    end if;
  end loop;
  if p_acik_riza is not null and char_length(p_acik_riza) > 2000 then
    raise exception 'Açık rıza metni en çok 2000 karakter olabilir.' using errcode = 'check_violation';
  end if;
  select coalesce(nullif(btrim(e.full_name), ''), null) into v_ad
  from public.hr_employees e where e.organization_id = p_organization and e.user_id = (select auth.uid()) limit 1;
  update public.docentlik_kurum_ayarlari
     set aydinlatma = p_metin, acik_riza_metni = nullif(btrim(p_acik_riza), ''),
         aydinlatma_surum = aydinlatma_surum + 1,
         aydinlatma_kaydeden_ad = v_ad, aydinlatma_kayit_at = now(),
         aydinlatma_onay_at = null, aydinlatma_onaylayan = null, aydinlatma_onaylayan_ad = null
   where organization_id = p_organization
  returning aydinlatma_surum into v_surum;
  return v_surum;
end;
$function$;
revoke all on function public.docentlik_aydinlatma_kaydet(uuid, jsonb, text) from public, anon;
grant execute on function public.docentlik_aydinlatma_kaydet(uuid, jsonb, text) to authenticated, service_role;

/* p_surum: onaylayanın EKRANDA gördüğü sürüm; arada değişen metin onaylanmaz. */
create or replace function public.docentlik_aydinlatma_onayla(p_organization uuid, p_surum integer)
returns timestamptz
language plpgsql
security definer
set search_path to ''
as $function$
declare
  a public.docentlik_kurum_ayarlari%rowtype;
  v_ad text;
begin
  if not private.arvo_docentlik_acik(p_organization) then
    raise exception 'Doçentlik ön değerlendirmesi bu kurumda açık değil.' using errcode = '42501';
  end if;
  if coalesce(private.arvo_docentlik_rol(p_organization), '') not in ('owner', 'admin') then
    raise exception 'Aydınlatma metnini yalnızca Kurum Sahibi ve yöneticiler onaylar.' using errcode = '42501';
  end if;
  select * into a from public.docentlik_kurum_ayarlari where organization_id = p_organization for update;
  if a.aydinlatma is null then
    raise exception 'Onaylanacak aydınlatma metni yok.' using errcode = 'check_violation';
  end if;
  if p_surum is distinct from a.aydinlatma_surum then
    raise exception 'Metin siz incelerken değişti; sayfayı yenileyip güncel sürümü inceleyin.' using errcode = 'check_violation';
  end if;
  if a.aydinlatma_onay_at is not null then
    return a.aydinlatma_onay_at;
  end if;
  select coalesce(nullif(btrim(e.full_name), ''), null) into v_ad
  from public.hr_employees e where e.organization_id = p_organization and e.user_id = (select auth.uid()) limit 1;
  update public.docentlik_kurum_ayarlari
     set aydinlatma_onay_at = now(), aydinlatma_onaylayan = (select auth.uid()), aydinlatma_onaylayan_ad = v_ad
   where organization_id = p_organization;
  return now();
end;
$function$;
revoke all on function public.docentlik_aydinlatma_onayla(uuid, integer) from public, anon;
grant execute on function public.docentlik_aydinlatma_onayla(uuid, integer) to authenticated, service_role;
