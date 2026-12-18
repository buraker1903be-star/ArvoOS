/*
  TEKLİF VE SÖZLEŞME TASARIMCISI (13.12.2026, Ayarlar → Belge Şablonları).

  1. Şablon (organization_belge_sablonlari): kurumun teklif ya da sözleşme
     için kurduğu A4 düzeni. Gövdesi sıralı bir blok listesi (logo, başlık,
     metin, taraflar, özet, hizmet kalemleri, ödeme planı, koşullar, imza);
     yazılan hâli TASLAKTIR ve hiçbir belgeye inmez.
  2. Taslak → Önizle → Yayımla. Önizleme kaydı (onizlendi_at) yalnızca
     public.belge_sablonu_onizlendi ile yazılır; taslak değişince önizleme
     eskir (taslak_degisti_at) ve yayın yeniden önizleme ister. Yayımlanan
     hâl DEĞİŞMEZ bir sürümdür (organization_belge_sablon_surumleri);
     yazan yalnızca public.belge_sablonu_yayinla.
  3. Hizmetin varsayılan şablonları (organization_hizmet_belge_sablonlari):
     her hizmete teklif ve sözleşme için AYRI şablon. Hizmetler kurumda adla
     tutuluyor (organization_service_types.turler), bağ da adla — iş akışı
     ve özel alan eşlemesiyle aynı; ad değişince uygulama taşır.
  4. Belge sürümü (crm_proposals / crm_contracts.belge_sablon_surum_id):
     belge OLUŞURKEN veritabanı seçer — fırsatın hizmeti → hizmetin o türdeki
     şablonu → şablonun EN SON yayımlanan sürümü. İstemcinin gönderdiği değer
     yok sayılır, sonradan değiştirilemez. Bağ yoksa (şablon atanmamış ya da
     hiç yayımlanmamış) NULL kalır ve belge eski düzenle çizilir: şablon
     kullanmayan kurumların belgeleri bu migration'la değişmez.
     Gönderilmiş teklif ve imzalı sözleşme kendi sürümüne bağlı kaldığı için
     yeni yayın onların düzenini değiştirmez.
  5. Zorunlu bloklar yayında sınanır: koşullar ve imza her iki türde, hizmet
     kalemleri teklifte. Koşullar bloğu kurumun belge metnini (zorunlu
     maddeler dahil) çizer, imza bloğu mevcut imza/karar akışını — yani
     şablon yasal metni ve imza kaydını DEĞİŞTİRMEZ, yalnızca yerleşimi.

  Yetki üç yerde: RLS (yazma owner/admin, kurumlar arası bağ bileşik
  yabancı anahtarla imkânsız), sunucu işlemi (settings.belge_metni.yonet /
  settings.hizmet_turu.yonet) ve ekran.
*/

-- 1. Blok denetimi ------------------------------------------------------------
/*
  Saf denetim; taslakta (yapı) ve yayında (yapı + zorunlu bloklar) aynı işlev.
  TypeScript ikizi lib/belge-sablonu.ts (bloklariDenetle) — ikisi aynı
  listeleri taşır, birim ve akış testleri ikisini de sınar. public şemada:
  taslak koruması invoker tetikleyicide çalışıyor ve private şemaya
  authenticated'ın erişimi yok.
*/
create or replace function public.belge_sablonu_sorunu(p_tur text, p_bloklar jsonb, p_yayin boolean default false)
returns text
language plpgsql
immutable
set search_path to ''
as $function$
declare
  v_blok jsonb;
  v_t text;
  v_gorulen text[] := '{}';
  v_izinli constant text[] := array['logo', 'baslik', 'metin', 'taraflar', 'ozet', 'kalemler', 'odeme_plani', 'kosullar', 'imza'];
  v_tekil constant text[] := array['taraflar', 'ozet', 'kalemler', 'odeme_plani', 'kosullar', 'imza'];
  v_zorunlu text[];
  v_ad text;
begin
  if p_tur is null or p_tur not in ('proposal', 'contract') then
    return 'Bilinmeyen belge türü.';
  end if;
  if p_bloklar is null or jsonb_typeof(p_bloklar) <> 'array' then
    return 'Şablon bir blok listesi olmalı.';
  end if;
  if jsonb_array_length(p_bloklar) > 30 then
    return 'Bir şablonda en çok 30 blok olabilir.';
  end if;
  for v_blok in select e from jsonb_array_elements(p_bloklar) as x(e) loop
    if jsonb_typeof(v_blok) <> 'object' or jsonb_typeof(v_blok -> 'id') is distinct from 'string' then
      return 'Blok biçimi geçersiz.';
    end if;
    v_t := v_blok ->> 'tur';
    if v_t is null or not (v_t = any (v_izinli)) then
      return format('Bilinmeyen blok türü: %s.', coalesce(v_t, '—'));
    end if;
    if v_blok ? 'metin' and jsonb_typeof(v_blok -> 'metin') <> 'string' then
      return 'Blok metni yazı olmalı.';
    end if;
    if char_length(coalesce(v_blok ->> 'metin', '')) > 4000 then
      return 'Bir bloğun metni en çok 4000 karakter olabilir.';
    end if;
    if v_t = any (v_tekil) and v_t = any (v_gorulen) then
      return format('%s bloğu şablonda bir kez yer alabilir.', public.belge_sablonu_blok_adi(v_t));
    end if;
    v_gorulen := v_gorulen || v_t;
  end loop;

  if p_yayin then
    v_zorunlu := case p_tur when 'proposal' then array['kalemler', 'kosullar', 'imza'] else array['kosullar', 'imza'] end;
    foreach v_t in array v_zorunlu loop
      if not (v_t = any (v_gorulen)) then
        return format('Zorunlu blok eksik: %s.', public.belge_sablonu_blok_adi(v_t));
      end if;
    end loop;
    -- Boş başlık/metin bloğu yayına girmesin: A4'te boş bir aralık bırakır.
    for v_blok in select e from jsonb_array_elements(p_bloklar) as x(e) loop
      if v_blok ->> 'tur' in ('baslik', 'metin') and btrim(coalesce(v_blok ->> 'metin', '')) = '' then
        v_ad := public.belge_sablonu_blok_adi(v_blok ->> 'tur');
        return format('%s bloğunun metni boş; yazın ya da bloğu kaldırın.', v_ad);
      end if;
    end loop;
  end if;
  return null;
end;
$function$;

create or replace function public.belge_sablonu_blok_adi(p_tur text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case p_tur
    when 'logo' then 'Logo' when 'baslik' then 'Başlık' when 'metin' then 'Metin'
    when 'taraflar' then 'Taraflar' when 'ozet' then 'Özet kutuları' when 'kalemler' then 'Hizmet kalemleri'
    when 'odeme_plani' then 'Ödeme planı' when 'kosullar' then 'Koşullar' when 'imza' then 'İmza'
    else coalesce(p_tur, '—') end;
$function$;

revoke all on function public.belge_sablonu_blok_adi(text) from public, anon;
grant execute on function public.belge_sablonu_blok_adi(text) to authenticated, service_role;
revoke all on function public.belge_sablonu_sorunu(text, jsonb, boolean) from public, anon;
grant execute on function public.belge_sablonu_sorunu(text, jsonb, boolean) to authenticated, service_role;

-- 2. Şablon (taslak) ----------------------------------------------------------
create table if not exists public.organization_belge_sablonlari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  tur text not null,
  ad text not null,
  taslak jsonb not null default '[]'::jsonb,
  taslak_degisti_at timestamptz not null default now(),
  onizlendi_at timestamptz,
  guncelleyen uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_belge_sablonlari_tur_check check (tur = any (array['proposal', 'contract'])),
  constraint organization_belge_sablonlari_ad_check check (char_length(btrim(ad)) between 2 and 80),
  -- Bileşik anahtar: sürüm ve hizmet bağı şablona KURUMUYLA birlikte bağlanır, başka kurumun şablonuna bağ kurulamaz.
  constraint organization_belge_sablonlari_kurum_id unique (organization_id, id)
);

create index if not exists organization_belge_sablonlari_kurum_idx
  on public.organization_belge_sablonlari (organization_id, tur, created_at);

/*
  Taslak koruması (invoker: current_user'a bakıyor). Önizleme damgasını
  istemci yazamaz — yazabilseydi "önizlemeden yayımlama" kuralı tek bir
  API çağrısıyla aşılırdı. Taslak değişince damga kendiliğinden eskir.
  clock_timestamp: önizleme ayrı bir ifadede alınıyor, aynı işlemin now()'ı
  sırayı ayırt edemezdi.
*/
create or replace function private.arvo_belge_sablonu_taslak()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_sorun text;
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.organization_belge_sablon_surumleri v where v.sablon_id = old.id) then
      raise exception 'Yayımlanmış şablon silinemez; belgeler sürümlerine bağlı.' using errcode = 'check_violation';
    end if;
    return old;
  end if;
  v_sorun := public.belge_sablonu_sorunu(new.tur, new.taslak, false);
  if v_sorun is not null then
    raise exception '%', v_sorun using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' then
    if new.tur is distinct from old.tur or new.organization_id is distinct from old.organization_id then
      raise exception 'Şablonun türü ve kurumu değiştirilemez.' using errcode = 'check_violation';
    end if;
    new.taslak_degisti_at := case when new.taslak is distinct from old.taslak then clock_timestamp() else old.taslak_degisti_at end;
    if current_user in ('authenticated', 'anon') then
      new.onizlendi_at := old.onizlendi_at;
    end if;
  else
    new.taslak_degisti_at := clock_timestamp();
    if current_user in ('authenticated', 'anon') then
      new.onizlendi_at := null;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists arvo_belge_sablonu_taslak on public.organization_belge_sablonlari;
create trigger arvo_belge_sablonu_taslak before insert or update or delete on public.organization_belge_sablonlari
  for each row execute function private.arvo_belge_sablonu_taslak();

alter table public.organization_belge_sablonlari enable row level security;

drop policy if exists members_read_belge_sablonlari on public.organization_belge_sablonlari;
create policy members_read_belge_sablonlari on public.organization_belge_sablonlari
  for select to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = organization_belge_sablonlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active));

-- Belge metinleriyle aynı kural (organization_document_texts): owner/admin yazar.
drop policy if exists admins_manage_belge_sablonlari on public.organization_belge_sablonlari;
create policy admins_manage_belge_sablonlari on public.organization_belge_sablonlari
  for all to authenticated
  using (private.arvo_is_org_admin(organization_id))
  with check (private.arvo_is_org_admin(organization_id));

revoke all on table public.organization_belge_sablonlari from public, anon, authenticated;
grant select, insert, update, delete on table public.organization_belge_sablonlari to authenticated;
grant all on table public.organization_belge_sablonlari to service_role;

-- 3. Yayımlanan sürümler -------------------------------------------------------
create table if not exists public.organization_belge_sablon_surumleri (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  sablon_id uuid not null,
  tur text not null,
  surum integer not null,
  ad text not null,
  bloklar jsonb not null,
  yayin_notu text,
  yayinlayan uuid references auth.users(id) on delete set null,
  yayinlayan_adi text,
  yayinlandi_at timestamptz not null default now(),
  constraint organization_belge_sablon_surumleri_tekil unique (sablon_id, surum),
  constraint organization_belge_sablon_surumleri_surum_check check (surum >= 1),
  constraint organization_belge_sablon_surumleri_tur_check check (tur = any (array['proposal', 'contract'])),
  constraint organization_belge_sablon_surumleri_bloklar_check check (jsonb_typeof(bloklar) = 'array' and jsonb_array_length(bloklar) between 1 and 30),
  constraint organization_belge_sablon_surumleri_not_check check (yayin_notu is null or char_length(yayin_notu) <= 300),
  -- Silme engeli: sürümü olan şablon silinmez (belgeler sürüme bağlı).
  constraint organization_belge_sablon_surumleri_sablon_fkey foreign key (organization_id, sablon_id)
    references public.organization_belge_sablonlari(organization_id, id) on delete restrict
);

create index if not exists organization_belge_sablon_surumleri_son_idx
  on public.organization_belge_sablon_surumleri (sablon_id, surum desc);

alter table public.organization_belge_sablon_surumleri enable row level security;

drop policy if exists members_read_belge_sablon_surumleri on public.organization_belge_sablon_surumleri;
create policy members_read_belge_sablon_surumleri on public.organization_belge_sablon_surumleri
  for select to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = organization_belge_sablon_surumleri.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active));

revoke all on table public.organization_belge_sablon_surumleri from public, anon, authenticated;
grant select on table public.organization_belge_sablon_surumleri to authenticated;
grant all on table public.organization_belge_sablon_surumleri to service_role;

-- 4. Hizmetin varsayılan şablonları -------------------------------------------
create table if not exists public.organization_hizmet_belge_sablonlari (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  hizmet_adi text not null,
  tur text not null,
  sablon_id uuid not null,
  guncelleyen uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint organization_hizmet_belge_sablonlari_pkey primary key (organization_id, hizmet_adi, tur),
  constraint organization_hizmet_belge_sablonlari_hizmet_check check (char_length(hizmet_adi) between 2 and 120),
  constraint organization_hizmet_belge_sablonlari_tur_check check (tur = any (array['proposal', 'contract'])),
  constraint organization_hizmet_belge_sablonlari_sablon_fkey foreign key (organization_id, sablon_id)
    references public.organization_belge_sablonlari(organization_id, id) on delete cascade
);

-- Talep formundaki hizmet adı büyük/küçük harf farkıyla gelebiliyor (hizmet-turu-actions da öyle eşliyor).
create unique index if not exists organization_hizmet_belge_sablonlari_ad_idx
  on public.organization_hizmet_belge_sablonlari (organization_id, lower(hizmet_adi), tur);

/* Teklif şablonu sözleşme yerine bağlanamasın (ve tersi). */
create or replace function private.arvo_hizmet_belge_sablonu_tur()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not exists (select 1 from public.organization_belge_sablonlari s
                 where s.id = new.sablon_id and s.organization_id = new.organization_id and s.tur = new.tur) then
    raise exception 'Seçilen şablon bu belge türüne ait değil.' using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function private.arvo_hizmet_belge_sablonu_tur() from public, anon, authenticated;

drop trigger if exists arvo_hizmet_belge_sablonu_tur on public.organization_hizmet_belge_sablonlari;
create trigger arvo_hizmet_belge_sablonu_tur before insert or update on public.organization_hizmet_belge_sablonlari
  for each row execute function private.arvo_hizmet_belge_sablonu_tur();

alter table public.organization_hizmet_belge_sablonlari enable row level security;

drop policy if exists members_read_hizmet_belge_sablonlari on public.organization_hizmet_belge_sablonlari;
create policy members_read_hizmet_belge_sablonlari on public.organization_hizmet_belge_sablonlari
  for select to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = organization_hizmet_belge_sablonlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active));

drop policy if exists admins_manage_hizmet_belge_sablonlari on public.organization_hizmet_belge_sablonlari;
create policy admins_manage_hizmet_belge_sablonlari on public.organization_hizmet_belge_sablonlari
  for all to authenticated
  using (private.arvo_is_org_admin(organization_id))
  with check (private.arvo_is_org_admin(organization_id));

revoke all on table public.organization_hizmet_belge_sablonlari from public, anon, authenticated;
grant select, insert, update, delete on table public.organization_hizmet_belge_sablonlari to authenticated;
grant all on table public.organization_hizmet_belge_sablonlari to service_role;

-- 5. Önizleme ve yayın --------------------------------------------------------
create or replace function public.belge_sablonu_onizlendi(p_sablon uuid)
returns timestamptz
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_an timestamptz := clock_timestamp();
begin
  if (select auth.uid()) is null then
    raise exception 'Oturum gerekli.' using errcode = 'insufficient_privilege';
  end if;
  update public.organization_belge_sablonlari s
     set onizlendi_at = v_an
   where s.id = p_sablon and private.arvo_is_org_admin(s.organization_id);
  if not found then
    raise exception 'Bu şablonu önizleme yetkiniz yok.' using errcode = 'insufficient_privilege';
  end if;
  return v_an;
end;
$function$;

revoke all on function public.belge_sablonu_onizlendi(uuid) from public, anon;
grant execute on function public.belge_sablonu_onizlendi(uuid) to authenticated, service_role;

create or replace function public.belge_sablonu_yayinla(p_sablon uuid, p_not text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_s record;
  v_son record;
  v_sorun text;
  v_surum integer;
  v_id uuid;
  v_ad text;
begin
  if v_uid is null then
    raise exception 'Oturum gerekli.' using errcode = 'insufficient_privilege';
  end if;

  select s.* into v_s from public.organization_belge_sablonlari s where s.id = p_sablon;
  -- Başka kurumun şablonu ile hiç olmayan şablon aynı cevabı alır: kimlik sızmasın.
  if v_s.id is null or not private.arvo_is_org_admin(v_s.organization_id) then
    raise exception 'Bu şablonu yayımlama yetkiniz yok.' using errcode = 'insufficient_privilege';
  end if;

  if p_not is not null and char_length(p_not) > 300 then
    raise exception 'Yayın notu en çok 300 karakter olabilir.' using errcode = 'check_violation';
  end if;

  -- Aynı şablonun iki yayını aynı numarayı almasın; önizleme damgası da kilit altında okunur.
  perform pg_advisory_xact_lock(hashtext('belge_sablonu:' || p_sablon::text));
  select s.* into v_s from public.organization_belge_sablonlari s where s.id = p_sablon;

  if v_s.onizlendi_at is null or v_s.onizlendi_at < v_s.taslak_degisti_at then
    raise exception 'Taslağın son hâli önizlenmedi; yayımlamadan önce önizleyin.' using errcode = 'check_violation';
  end if;

  v_sorun := public.belge_sablonu_sorunu(v_s.tur, v_s.taslak, true);
  if v_sorun is not null then
    raise exception '%', v_sorun using errcode = 'check_violation';
  end if;

  select v.surum, v.bloklar into v_son
  from public.organization_belge_sablon_surumleri v
  where v.sablon_id = p_sablon
  order by v.surum desc limit 1;
  if v_son.surum is not null and v_son.bloklar = v_s.taslak then
    raise exception 'Taslak, yayımlanan %. sürümle aynı; yayımlanacak değişiklik yok.', v_son.surum using errcode = 'check_violation';
  end if;
  v_surum := coalesce(v_son.surum, 0) + 1;

  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = v_s.organization_id
  where u.id = v_uid limit 1;

  insert into public.organization_belge_sablon_surumleri (organization_id, sablon_id, tur, surum, ad, bloklar, yayin_notu, yayinlayan, yayinlayan_adi)
  values (v_s.organization_id, p_sablon, v_s.tur, v_surum, v_s.ad, v_s.taslak, nullif(btrim(coalesce(p_not, '')), ''), v_uid, v_ad)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'surum', v_surum);
end;
$function$;

revoke all on function public.belge_sablonu_yayinla(uuid, text) from public, anon;
grant execute on function public.belge_sablonu_yayinla(uuid, text) to authenticated, service_role;

-- 6. Belgenin sürümü ----------------------------------------------------------
alter table public.crm_proposals add column if not exists belge_sablon_surum_id uuid;
alter table public.crm_contracts add column if not exists belge_sablon_surum_id uuid;

alter table public.crm_proposals drop constraint if exists crm_proposals_belge_sablon_surum_fkey;
alter table public.crm_proposals add constraint crm_proposals_belge_sablon_surum_fkey
  foreign key (belge_sablon_surum_id) references public.organization_belge_sablon_surumleri(id) on delete restrict;
alter table public.crm_contracts drop constraint if exists crm_contracts_belge_sablon_surum_fkey;
alter table public.crm_contracts add constraint crm_contracts_belge_sablon_surum_fkey
  foreign key (belge_sablon_surum_id) references public.organization_belge_sablon_surumleri(id) on delete restrict;

/*
  Seçim ve değişmezlik tek yerde. Belgeyi yazan yollar çok (panel işlemi,
  create_crm_proposal_v2, respond_to_crm_proposal, doğrudan sözleşme);
  hiçbirine dokunmadan hepsi aynı kuralı alsın diye tetikleyicide.
  security definer: anon'un çağırdığı müşteri kararı da sözleşme açıyor ve
  bağ tablosunu okuyabilmeli. Değer HER ZAMAN burada hesaplanır; istemcinin
  gönderdiği kimlik (başka kurumun sürümü dahil) yok sayılır.
*/
create or replace function private.arvo_belge_sablon_surumu()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tur text := tg_argv[0];
begin
  if tg_op = 'UPDATE' then
    if new.belge_sablon_surum_id is distinct from old.belge_sablon_surum_id then
      raise exception 'Belgenin şablon sürümü sonradan değiştirilemez.' using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  select v.id into new.belge_sablon_surum_id
  from public.crm_opportunities o
  join public.organization_hizmet_belge_sablonlari m
    on m.organization_id = new.organization_id
   and m.tur = v_tur
   and lower(m.hizmet_adi) = lower(btrim(o.request_details ->> 'service_type'))
  join public.organization_belge_sablon_surumleri v
    on v.sablon_id = m.sablon_id and v.organization_id = new.organization_id
  where o.id = new.opportunity_id and o.organization_id = new.organization_id
  order by v.surum desc
  limit 1;
  -- Eşleşme yoksa select hiçbir şey atamaz; istemcinin değeri kalmasın.
  if not found then
    new.belge_sablon_surum_id := null;
  end if;
  return new;
end;
$function$;

revoke all on function private.arvo_belge_sablon_surumu() from public, anon, authenticated;

drop trigger if exists arvo_belge_sablon_surumu on public.crm_proposals;
create trigger arvo_belge_sablon_surumu before insert or update on public.crm_proposals
  for each row execute function private.arvo_belge_sablon_surumu('proposal');
drop trigger if exists arvo_belge_sablon_surumu on public.crm_contracts;
create trigger arvo_belge_sablon_surumu before insert or update on public.crm_contracts
  for each row execute function private.arvo_belge_sablon_surumu('contract');

-- 7. Müşteri sayfası ----------------------------------------------------------
/*
  Herkese açık teklif/sözleşme sayfası belgeyi panel ve PDF ile AYNI düzende
  çizsin diye: jetonla belgenin bağlı sürümünün blokları. Bağ yoksa NULL
  (eski düzen). Jeton doğrulaması arvo_public_document_text ile aynı.
*/
create or replace function public.arvo_public_belge_sablonu(public_token text, document_type text)
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'extensions'
as $function$
  with hedef as (
    select p.belge_sablon_surum_id as surum_id, p.organization_id
    from public.crm_proposals p
    where arvo_public_belge_sablonu.document_type = 'proposal'
      and p.access_token_hash = encode(extensions.digest(public_token, 'sha256'), 'hex')
    union all
    select c.belge_sablon_surum_id, c.organization_id
    from public.crm_contracts c
    where arvo_public_belge_sablonu.document_type = 'contract'
      and c.access_token_hash = encode(extensions.digest(public_token, 'sha256'), 'hex')
  )
  select v.bloklar
  from hedef h
  join public.organization_belge_sablon_surumleri v on v.id = h.surum_id and v.organization_id = h.organization_id
  where coalesce(public_token, '') <> ''
  limit 1;
$function$;

revoke all on function public.arvo_public_belge_sablonu(text, text) from public, anon;
grant execute on function public.arvo_public_belge_sablonu(text, text) to anon, authenticated, service_role;
