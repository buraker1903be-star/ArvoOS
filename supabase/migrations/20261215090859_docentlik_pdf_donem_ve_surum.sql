/*
  DOÇENTLİK · ÜAK PDF'İNDEN OTOMATİK TASLAK, DÖNEM DOĞRULAMASI VE SÜRÜM
  BAĞI (15.12.2026).

  Eskiden PDF'ten taslağı yalnızca yönetici (owner/admin) çıkarabiliyordu;
  temel alanı ve "PDF'in ait olduğu dönemi" yükleme formunda elle
  seçiyordu (belgede dönem yazmasa da), aynı PDF ikinci kez yüklenince
  ikinci bir taslak açılıyordu ve yeni dönemin taslağı önceki dönemin
  setine hiçbir bağ taşımıyordu. Artık:

  1. Personel (crm.docentlik.kullan: owner/admin/manager/member) bir ya da
     birden çok ÜAK PDF'i yükler. Tablo no ve temel alan PDF başlığından,
     dönem yalnızca PDF'te açıkça yazıyorsa ondan alınır
     (lib/docentlik/uak-belge.ts). Yazmıyorsa taslak
     donem_durumu = 'dogrulanacak' açılır ve personel dönemi ÜAK
     duyurusundan doğrular; bu yapılmadan uzmana gönderilemez ve onaylanamaz.
  2. Aynı PDF (sha256) geri çekilmemiş bir sette varsa yeni taslak AÇILMAZ;
     var olan döner (tekil dizin, yarış durumunda da).
  3. Yeni taslak, aynı temel alan + tablonun başka dönemdeki en güncel
     setine bağlanır (onceki_set_id): ekran kural farkını ondan hesaplar.
     Önceki set ve onunla puanlanmış formlar DEĞİŞMEZ (dondurma
     tetikleyicisi); yeni set yalnızca kendi döneminin puanlamasında
     kullanılır (tek doğrulanmış set: alan + dönem).
  4. Akış: PDF yükle → personel incelemesi → "Uzman onayına gönder" →
     atanmış uzman kural kural inceler, gerekirse alanı FORMDAN düzeltir
     (yalnızca düzeltilen kuralın incelemesi sıfırlanır, düzeltme kayda
     yazılır) ve motorun hesaplamadığı kuralları çözer → onay.
  5. Onay kilidi (tetikleyici, onay işlevini kim çağırırsa çağırsın):
     dönem doğrulanmamış, uzmana gönderilmemiş PDF taslağı ya da çözülmemiş
     "desteklenmeyen" kuralı olan set onaylanamaz.

  Yer adları (arvo_docentlik_kural_kaynaklari) lib/docentlik/kaynak-denetimi.ts
  ile aynı kalsın diye yeni kural yerleri (haric, genel:*, destek:*) burada
  da eklendi; kural incelemesi tetikleyicisi bunları da "uygun" ister.
*/

-- 1. Sütunlar ----------------------------------------------------------------------

alter table public.docentlik_kriter_setleri
  add column if not exists tablo_no integer,
  add column if not exists onceki_set_id uuid references public.docentlik_kriter_setleri(id) on delete set null,
  add column if not exists kaynak_sha256 text,
  add column if not exists donem_durumu text,
  add column if not exists donem_kaniti jsonb,
  add column if not exists incelemeye_gonderildi_at timestamptz,
  add column if not exists incelemeye_gonderen_ad text,
  add column if not exists duzeltmeler jsonb not null default '[]'::jsonb;

alter table public.docentlik_kriter_setleri
  drop constraint if exists docentlik_kriter_setleri_tablo_no_check,
  add constraint docentlik_kriter_setleri_tablo_no_check check (tablo_no is null or tablo_no between 1 and 40),
  drop constraint if exists docentlik_kriter_setleri_sha_check,
  add constraint docentlik_kriter_setleri_sha_check check (kaynak_sha256 is null or kaynak_sha256 ~ '^[0-9a-f]{64}$'),
  drop constraint if exists docentlik_kriter_setleri_donem_durumu_check,
  add constraint docentlik_kriter_setleri_donem_durumu_check check (donem_durumu is null or donem_durumu = any (array['pdf', 'dogrulanacak', 'dogrulandi'])),
  drop constraint if exists docentlik_kriter_setleri_duzeltmeler_check,
  add constraint docentlik_kriter_setleri_duzeltmeler_check check (jsonb_typeof(duzeltmeler) = 'array');

-- Aynı PDF'ten ikinci taslak yok (geri çekilen set yer açar).
create unique index if not exists docentlik_kriter_setleri_tek_pdf
  on public.docentlik_kriter_setleri (organization_id, kaynak_sha256)
  where kaynak_sha256 is not null and durum <> 'geri_cekildi';

create index if not exists docentlik_kriter_setleri_onceki_idx
  on public.docentlik_kriter_setleri (organization_id, temel_alan, tablo_no, donem desc);

-- 2. Kural yerleri (TS ile aynı) ------------------------------------------------------

create or replace function private.arvo_docentlik_kural_kaynaklari(p jsonb)
returns table (yer text, kaynak jsonb)
language sql
immutable
set search_path to ''
as $function$
  with d as (
    select
      case when jsonb_typeof(p->'maddeler') = 'array' then p->'maddeler' else '[]'::jsonb end as maddeler,
      case when jsonb_typeof(p->'yayin_puanlari') = 'array' then p->'yayin_puanlari' else '[]'::jsonb end as yayinlar,
      case when jsonb_typeof(p->'faaliyetler') = 'array' then p->'faaliyetler' else '[]'::jsonb end as faaliyetler,
      case when jsonb_typeof(p->'kosullar') = 'array' then p->'kosullar' else '[]'::jsonb end as kosullar,
      case when jsonb_typeof(p->'grup_tavanlari') = 'object' then p->'grup_tavanlari' else '{}'::jsonb end as gruplar,
      case when jsonb_typeof(p->'desteklenmeyen') = 'array' then p->'desteklenmeyen' else '[]'::jsonb end as destek
  )
  select 'madde:' || coalesce(m->>'kod', '?'), m->'kaynak' from d, jsonb_array_elements(d.maddeler) m
  union all
  select 'yayin:' || t.o::text, t.y->'kaynak' from d, jsonb_array_elements(d.yayinlar) with ordinality as t(y, o)
  union all
  select 'faaliyet:' || coalesce(f->>'alan', '?'), f->'kaynak' from d, jsonb_array_elements(d.faaliyetler) f
  union all
  select 'atif', p->'atif'->'kaynak' where jsonb_typeof(p->'atif') = 'object'
  union all
  select 'ortak_yazarlik', p->'ortak_yazarlik'->'kaynak' where jsonb_typeof(p->'ortak_yazarlik') = 'object'
  union all
  select 'grup:' || g.key, p->'grup_tavan_kaynaklari'->g.key from d, jsonb_each(d.gruplar) g
  union all
  select 'kosul:' || coalesce(c->>'kod', '?'), c->'kaynak' from d, jsonb_array_elements(d.kosullar) c
  union all
  select 'haric', p->'doktora_sonrasi_haric_kaynak'
  where jsonb_typeof(p->'doktora_sonrasi_haric') = 'array' and jsonb_array_length(p->'doktora_sonrasi_haric') > 0
    -- Elle hazırlanmış eski setlerde liste kaynaksızdı; yalnızca kaynağı ya da PDF çıkarımı olan sette ayrı kural (kaynak-denetimi.ts ile aynı).
    and (p ? 'doktora_sonrasi_haric_kaynak' or p ? 'cikarim')
  union all
  select 'genel:tez_yayinlari', p->'genel'->'tez_yayinlari'->'kaynak' where jsonb_typeof(p->'genel'->'tez_yayinlari') = 'object'
  union all
  select 'genel:tek_bolum', p->'genel'->'tek_bolum'->'kaynak' where jsonb_typeof(p->'genel'->'tek_bolum') = 'object'
  union all
  select 'destek:' || coalesce(x->>'kod', '?'), x->'kaynak' from d, jsonb_array_elements(d.destek) x
$function$;
revoke all on function private.arvo_docentlik_kural_kaynaklari(jsonb) from public, anon;
grant execute on function private.arvo_docentlik_kural_kaynaklari(jsonb) to authenticated, service_role;

-- 3. Kural incelemesi tetikleyicisi: düzeltmede yalnızca düzeltilen kural sıfırlanır --

/*
  Gövde 20261214201205'teki ile aynı; tek fark: kurallar değiştiğinde
  incelemeler, işlem içinde arvo.docentlik_inceleme_koru = 'evet' ise
  SIFIRLANMAZ — o durumda incelemeleri çağıran işlev
  (docentlik_kriter_kurali_duzelt) yazar ve yalnızca düzeltilen kuralın
  kararını kaldırır. Eskiden bir puanın düzeltilmesi 80 kuralın hepsinin
  incelemesini siliyordu; uzman her düzeltmeden sonra baştan başlıyordu.
  Ayar yalnızca security definer işlevin içinden verilebilir (tabloya
  istemciden yazma yok, PostgREST set_config açmıyor).
*/
create or replace function private.arvo_docentlik_kural_incelemesi_koru()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_eksik text;
begin
  if tg_op = 'INSERT' then
    new.kural_incelemeleri := '{}'::jsonb;
    return new;
  end if;
  if new.kurallar is distinct from old.kurallar then
    if coalesce(current_setting('arvo.docentlik_inceleme_koru', true), '') <> 'evet' then
      new.kural_incelemeleri := '{}'::jsonb;
    end if;
  elsif new.kural_incelemeleri is distinct from old.kural_incelemeleri and old.durum <> 'taslak' then
    raise exception 'Onaylı ya da geri çekilmiş setin kural incelemesi değişmez; yeni sürüm oluşturun.' using errcode = 'check_violation';
  end if;
  if old.durum = 'taslak' and new.durum = 'dogrulandi' and new.tur = 'resmi' then
    select string_agg(r.yer, ', ' order by r.yer) into v_eksik
    from private.arvo_docentlik_kural_kaynaklari(new.kurallar) r
    where coalesce(new.kural_incelemeleri->r.yer->>'karar', '') <> 'uygun';
    if v_eksik is not null then
      raise exception 'Her kural atanmış uzman tarafından "uygun" incelenmeden set onaylanamaz (bekleyen: %).', left(v_eksik, 400)
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$function$;
revoke all on function private.arvo_docentlik_kural_incelemesi_koru() from public, anon;

-- 4. Onay kilidi --------------------------------------------------------------------

create or replace function private.arvo_docentlik_pdf_onay_kilidi()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_acik text;
begin
  if not (old.durum = 'taslak' and new.durum = 'dogrulandi') then
    return new;
  end if;
  if new.donem_durumu = 'dogrulanacak' then
    raise exception 'Başvuru dönemi doğrulanmadan set onaylanamaz.' using errcode = 'check_violation';
  end if;
  if new.kaynak_sha256 is not null and new.incelemeye_gonderildi_at is null then
    raise exception 'Taslak uzman onayına gönderilmeden onaylanamaz.' using errcode = 'check_violation';
  end if;
  select string_agg(coalesce(x->>'kod', '?'), ', ') into v_acik
  from jsonb_array_elements(case when jsonb_typeof(new.kurallar->'desteklenmeyen') = 'array' then new.kurallar->'desteklenmeyen' else '[]'::jsonb end) x
  where coalesce(x->'cozum'->>'karar', '') not in ('elle', 'kapsam_disi')
     or char_length(btrim(coalesce(x->'cozum'->>'notu', ''))) < 3;
  if v_acik is not null then
    raise exception 'Puan motorunun hesaplamadığı kurallar çözülmeden set onaylanamaz (%).', left(v_acik, 300) using errcode = 'check_violation';
  end if;
  return new;
end;
$function$;
revoke all on function private.arvo_docentlik_pdf_onay_kilidi() from public, anon;

drop trigger if exists docentlik_kriter_pdf_onay_kilidi on public.docentlik_kriter_setleri;
create trigger docentlik_kriter_pdf_onay_kilidi
  before update on public.docentlik_kriter_setleri
  for each row execute function private.arvo_docentlik_pdf_onay_kilidi();

-- 5. Yardımcılar ----------------------------------------------------------------------

create or replace function private.arvo_docentlik_personel_mi(p_organization uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(private.arvo_docentlik_rol(p_organization), '') = any (array['owner', 'admin', 'manager', 'member'])
$function$;
revoke all on function private.arvo_docentlik_personel_mi(uuid) from public, anon;
grant execute on function private.arvo_docentlik_personel_mi(uuid) to authenticated, service_role;

create or replace function private.arvo_docentlik_kisi_adi(p_organization uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(nullif(btrim(e.full_name), ''), u.email)
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = p_organization
  where u.id = (select auth.uid())
$function$;
revoke all on function private.arvo_docentlik_kisi_adi(uuid) from public, anon;
grant execute on function private.arvo_docentlik_kisi_adi(uuid) to authenticated, service_role;

/* Aynı alan + tablonun BAŞKA dönemdeki en güncel seti: önce onaylı, sonra yeni dönem, sonra yüksek sürüm. */
create or replace function private.arvo_docentlik_onceki_set(p_organization uuid, p_temel_alan text, p_tablo_no integer, p_donem text, p_haric uuid)
returns uuid
language sql
stable
security definer
set search_path to ''
as $function$
  select s.id from public.docentlik_kriter_setleri s
  where s.organization_id = p_organization and s.temel_alan = p_temel_alan
    and s.tur = 'resmi' and s.donem <> p_donem and s.durum <> 'geri_cekildi'
    and (p_tablo_no is null or s.tablo_no is null or s.tablo_no = p_tablo_no)
    and (p_haric is null or s.id <> p_haric)
  order by (s.durum = 'dogrulandi') desc, s.donem desc, s.surum desc
  limit 1
$function$;
revoke all on function private.arvo_docentlik_onceki_set(uuid, text, integer, text, uuid) from public, anon;
grant execute on function private.arvo_docentlik_onceki_set(uuid, text, integer, text, uuid) to authenticated, service_role;

-- 6. PDF belgesi: personel de yükler ----------------------------------------------------

create or replace function public.docentlik_kriter_belgesi_kaydet(
  p_organization uuid, p_url text, p_ad text, p_sha256 text, p_sayfalar jsonb)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
begin
  if not private.arvo_docentlik_acik(p_organization) then
    raise exception 'Doçentlik hesaplayıcısı bu kurumda açık değil.' using errcode = '42501';
  end if;
  -- 15.12.2026: eskiden yalnızca owner/admin; PDF'i yükleyen artık personel (taslak, uzman onayına kadar kullanılmaz).
  if not private.arvo_docentlik_personel_mi(p_organization) then
    raise exception 'Kriter belgelerini yalnızca kurum personeli yükleyebilir.' using errcode = '42501';
  end if;
  if p_sayfalar is null or jsonb_typeof(p_sayfalar) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_sayfalar) x where jsonb_typeof(x) <> 'string') then
    raise exception 'Sayfa metinleri bir metin listesi olmalı.' using errcode = 'check_violation';
  end if;
  insert into public.docentlik_kriter_belgeleri (organization_id, url, ad, sha256, sayfalar, yukleyen_user_id, yukleyen_ad)
  values (p_organization, btrim(p_url), btrim(p_ad), lower(p_sha256), p_sayfalar, (select auth.uid()), private.arvo_docentlik_kisi_adi(p_organization))
  on conflict (organization_id, url, sha256) do update set ad = excluded.ad
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.docentlik_kriter_belgesi_kaydet(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.docentlik_kriter_belgesi_kaydet(uuid, text, text, text, jsonb) to authenticated, service_role;

-- 7. PDF'ten taslak -----------------------------------------------------------------

create or replace function public.docentlik_kriter_pdf_taslagi(
  p_organization uuid, p_temel_alan text, p_tablo_no integer, p_donem text, p_donem_durumu text,
  p_donem_kaniti jsonb, p_ad text, p_kurallar jsonb, p_sha256 text)
returns table (id uuid, yeni boolean)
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
  if not private.arvo_docentlik_personel_mi(p_organization) then
    raise exception 'Kriter taslağını yalnızca kurum personeli yükleyebilir.' using errcode = '42501';
  end if;
  if p_donem_durumu not in ('pdf', 'dogrulanacak') then
    raise exception 'Dönem durumu pdf ya da dogrulanacak olmalı.' using errcode = 'check_violation';
  end if;
  if p_kurallar is null or jsonb_typeof(p_kurallar) <> 'object' then
    raise exception 'Kurallar bir JSON nesnesi olmalı.' using errcode = 'check_violation';
  end if;
  -- Aynı PDF: var olan set döner (dizin yarışta da korur).
  select s.id into v_id from public.docentlik_kriter_setleri s
  where s.organization_id = p_organization and s.kaynak_sha256 = lower(p_sha256) and s.durum <> 'geri_cekildi'
  limit 1;
  if v_id is not null then
    return query select v_id, false;
    return;
  end if;
  select coalesce(max(s.surum), 0) + 1 into v_surum from public.docentlik_kriter_setleri s
  where s.organization_id = p_organization and s.temel_alan = btrim(p_temel_alan) and s.donem = p_donem;
  insert into public.docentlik_kriter_setleri (organization_id, temel_alan, donem, surum, ad, kurallar, created_by,
    tablo_no, kaynak_sha256, donem_durumu, donem_kaniti, donem_belgesi_url, onceki_set_id)
  values (p_organization, btrim(p_temel_alan), p_donem, v_surum, btrim(p_ad), p_kurallar, (select auth.uid()),
    p_tablo_no, lower(p_sha256), p_donem_durumu, p_donem_kaniti,
    -- Dönem PDF'te yazıyorsa dönemin belgesi PDF'in kendisidir; yazmıyorsa personelin doğruladığı duyuru.
    case when p_donem_durumu = 'pdf' and coalesce(p_kurallar->'belge'->>'tablo_url', '') ~ '^https://' then p_kurallar->'belge'->>'tablo_url' end,
    private.arvo_docentlik_onceki_set(p_organization, btrim(p_temel_alan), p_tablo_no, p_donem, null))
  returning docentlik_kriter_setleri.id into v_id;
  return query select v_id, true;
end;
$function$;
revoke all on function public.docentlik_kriter_pdf_taslagi(uuid, text, integer, text, text, jsonb, text, jsonb, text) from public, anon;
grant execute on function public.docentlik_kriter_pdf_taslagi(uuid, text, integer, text, text, jsonb, text, jsonb, text) to authenticated, service_role;

-- 8. Dönem doğrulaması --------------------------------------------------------------

/*
  PDF'te dönem yazmıyorsa personel dönemi ÜAK duyurusundan doğrular:
  dönem + duyurunun adresi. PDF'te yazan dönem burada değiştirilmez
  (belge kendi dönemini söylüyor). Dönem değişirse sürüm o dönemde
  yeniden sayılır, önceki set yeniden bulunur ve kurallardaki
  hazirlanan_donem aynı döneme yazılır (Deneme sayılmasın).
*/
create or replace function public.docentlik_kriter_donemi_dogrula(p_id uuid, p_donem text, p_donem_belgesi_url text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  s public.docentlik_kriter_setleri;
  v_surum integer;
  v_url text := btrim(coalesce(p_donem_belgesi_url, ''));
begin
  select * into s from public.docentlik_kriter_setleri where id = p_id for update;
  if s.id is null or not private.arvo_docentlik_acik(s.organization_id) or not private.arvo_docentlik_personel_mi(s.organization_id) then
    raise exception 'Kriter seti bulunamadı.' using errcode = '42501';
  end if;
  if s.durum <> 'taslak' then
    raise exception 'Yalnızca taslak setin dönemi doğrulanır.' using errcode = 'check_violation';
  end if;
  if s.donem_durumu is distinct from 'dogrulanacak' and s.donem_durumu is distinct from 'dogrulandi' then
    raise exception 'Bu setin dönemi PDF''ten okundu; değiştirilemez.' using errcode = 'check_violation';
  end if;
  if s.incelemeye_gonderildi_at is not null then
    raise exception 'Uzman onayına gönderilmiş taslağın dönemi değişmez.' using errcode = 'check_violation';
  end if;
  if p_donem !~ '^[0-9]{4}-(03|10)$' then
    raise exception 'Başvuru dönemini seçin.' using errcode = 'check_violation';
  end if;
  if v_url !~ '^https://' or char_length(v_url) > 500 then
    raise exception 'Dönemi gösteren ÜAK duyurusunun https adresini yazın.' using errcode = 'check_violation';
  end if;
  if p_donem = s.donem then
    v_surum := s.surum;
  else
    select coalesce(max(x.surum), 0) + 1 into v_surum from public.docentlik_kriter_setleri x
    where x.organization_id = s.organization_id and x.temel_alan = s.temel_alan and x.donem = p_donem;
  end if;
  update public.docentlik_kriter_setleri
     set donem = p_donem, surum = v_surum, donem_durumu = 'dogrulandi', donem_belgesi_url = v_url,
         donem_kaniti = jsonb_build_object('kaynak', 'personel', 'url', v_url, 'ad', private.arvo_docentlik_kisi_adi(s.organization_id), 'at', now()),
         kurallar = jsonb_set(kurallar, '{belge,hazirlanan_donem}', to_jsonb(p_donem), true),
         onceki_set_id = private.arvo_docentlik_onceki_set(s.organization_id, s.temel_alan, s.tablo_no, p_donem, s.id)
   where id = s.id;
end;
$function$;
revoke all on function public.docentlik_kriter_donemi_dogrula(uuid, text, text) from public, anon;
grant execute on function public.docentlik_kriter_donemi_dogrula(uuid, text, text) to authenticated, service_role;

-- 9. Uzman onayına gönder -----------------------------------------------------------

create or replace function public.docentlik_kriter_incelemeye_gonder(p_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  s public.docentlik_kriter_setleri;
begin
  select * into s from public.docentlik_kriter_setleri where id = p_id for update;
  if s.id is null or not private.arvo_docentlik_acik(s.organization_id) or not private.arvo_docentlik_personel_mi(s.organization_id) then
    raise exception 'Kriter seti bulunamadı.' using errcode = '42501';
  end if;
  if s.durum <> 'taslak' or s.kaynak_sha256 is null then
    raise exception 'Yalnızca PDF''ten çıkarılmış taslak uzmana gönderilir.' using errcode = 'check_violation';
  end if;
  if s.donem_durumu = 'dogrulanacak' then
    raise exception 'Önce başvuru dönemini doğrulayın.' using errcode = 'check_violation';
  end if;
  if s.incelemeye_gonderildi_at is not null then
    return;
  end if;
  update public.docentlik_kriter_setleri
     set incelemeye_gonderildi_at = now(), incelemeye_gonderen_ad = private.arvo_docentlik_kisi_adi(s.organization_id)
   where id = s.id;
end;
$function$;
revoke all on function public.docentlik_kriter_incelemeye_gonder(uuid) from public, anon;
grant execute on function public.docentlik_kriter_incelemeye_gonder(uuid) to authenticated, service_role;

-- 10. Kural düzeltme (uzman, formdan) --------------------------------------------------

/*
  Atanmış kriter onay uzmanı ya da yönetici (owner/admin) taslaktaki bir
  kuralın alanlarını düzeltir. Yeni kurallar uygulamada kurulur ve
  denetlenir (kurallariDenetle); burada yetki, taslak oluşu ve kayıt.
  Düzeltilen yerlerin incelemesi kaldırılır, diğerleri korunur. Kayıt:
  { yer, alan, eski, yeni, ad, at } — kim neyi neden değiştirdi kayıtta.
*/
create or replace function public.docentlik_kriter_kurali_duzelt(p_id uuid, p_kurallar jsonb, p_yerler text[], p_kayit jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  s public.docentlik_kriter_setleri;
  v_ad text;
  v_inceleme jsonb;
begin
  select * into s from public.docentlik_kriter_setleri where id = p_id for update;
  if s.id is null or not private.arvo_docentlik_acik(s.organization_id) then
    raise exception 'Kriter seti bulunamadı.' using errcode = '42501';
  end if;
  if not (private.arvo_docentlik_kriter_uzmani_mi(s.organization_id)
          or coalesce(private.arvo_docentlik_rol(s.organization_id), '') in ('owner', 'admin')) then
    raise exception 'Kuralı yalnızca atanmış kriter onay uzmanı ya da yönetici düzeltebilir.' using errcode = '42501';
  end if;
  if s.durum <> 'taslak' then
    raise exception 'Yalnızca taslak setin kuralı düzeltilir; onaylı sete yeni sürümle başlayın.' using errcode = 'check_violation';
  end if;
  -- p_yerler boş olabilir: desteklenmeyen kuralın çözümü incelemeyi sıfırlamaz (kuralın değeri değişmedi).
  if p_kurallar is null or jsonb_typeof(p_kurallar) <> 'object' then
    raise exception 'Kurallar bir JSON nesnesi olmalı.' using errcode = 'check_violation';
  end if;
  if p_kayit is null or jsonb_typeof(p_kayit) <> 'object' then
    raise exception 'Düzeltme kaydı eksik.' using errcode = 'check_violation';
  end if;
  v_ad := private.arvo_docentlik_kisi_adi(s.organization_id);
  v_inceleme := s.kural_incelemeleri - coalesce(p_yerler, '{}'::text[]);
  perform set_config('arvo.docentlik_inceleme_koru', 'evet', true);
  update public.docentlik_kriter_setleri
     set kurallar = p_kurallar,
         kural_incelemeleri = v_inceleme,
         duzeltmeler = duzeltmeler || jsonb_build_array(p_kayit || jsonb_build_object('ad', v_ad, 'user_id', (select auth.uid()), 'at', now()))
   where id = s.id;
  perform set_config('arvo.docentlik_inceleme_koru', '', true);
end;
$function$;
revoke all on function public.docentlik_kriter_kurali_duzelt(uuid, jsonb, text[], jsonb) from public, anon;
grant execute on function public.docentlik_kriter_kurali_duzelt(uuid, jsonb, text[], jsonb) to authenticated, service_role;
