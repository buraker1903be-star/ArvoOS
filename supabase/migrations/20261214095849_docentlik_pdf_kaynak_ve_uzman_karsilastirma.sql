/*
  Doçentlik: PDF'e bağlı kriter kaynağı ve uzman hesabıyla karşılaştırma
  (14.12.2026).

  1. KAYNAK. Eskiden (20261213213533) resmî setin onayı için her madde ve
     koşulda "https bağlantı + sayfa" yetiyordu; sayfada gerçekten ne
     yazdığına bakılmıyordu ve yayın puanı, faaliyet puanı, atıf,
     ortak yazarlık gibi kurallar kaynaksız kalabiliyordu. Artık HER kural
     sayfa + bent + alıntı taşır ve alıntı, kurumun yüklediği ÜAK PDF'inin
     o sayfasındaki metinde geçmek zorundadır. PDF'in sayfa metni
     docentlik_kriter_belgeleri'nde (yalnızca işlevle yazılır); denetim
     private.arvo_docentlik_alinti_denetimi, onay işlevi onu sorar.
     Karşılaştırma anahtarı lib/docentlik/kaynak-denetimi.ts → anahtar()
     ile aynıdır (NFC, tırnak/tire birliği, bütün boşluklar silinir): PDF
     çıkarıcısı sözcük içine boşluk koyabiliyor ("Ür etilmiş").
     Kuralın SAYILARININ alıntıda geçmesi uygulamada denetlenir (yazıyla
     "doksan", "en az üç" gibi biçimler SQL'de kırılgan olurdu).

  2. PUAN. Teslimde onaylı set yoksa form "Kriter doğrulaması bekleniyor"
     kalıyordu ve set SONRADAN onaylansa da puanlanamıyordu (koruma
     tetikleyicisi teslimden sonra ön puanı kilitliyor). Artık bekleyen
     form, aynı alan + dönem için atanmış uzmanın onayladığı setle
     SUNUCUDA puanlanabilir (docentlik_onayli_setle_puanla; yalnızca
     service_role — hesap uygulamada lib/docentlik/puan.ts ile yapılır,
     istemci kendi puanını yazamaz). Tetikleyici yalnızca bu geçişi açar.

  3. UZMAN HESABI. Eskiden uzman tek bir toplam giriyordu. Artık madde
     madde puan ve fark gerekçesi girer (uzman_maddeler, uzman_gerekceler);
     uzman_puan bunların toplamıdır. Değerlendirme (kabul) yalnızca her
     madde VE toplam sistemle birebir eşleşirse kapanır; gerekçe farkı
     kayda alır, kabulü açmaz. Kapandıktan sonra uzman hesabı değişmez.
     Kural lib/docentlik/karsilastirma.ts ile aynı.

  4. DENEME SETİ. Başka bir dönemin ÜAK tablosundan hazırlanan resmî set
     (kurallar.belge.hazirlanan_donem <> donem; ör. Ekim 2026 tablosuyla
     Mart 2027 seti) onaylanamaz ve gerçek adayı puanlayamaz. Kural
     lib/docentlik/deneme-seti.ts ile aynı.
*/

-- 1. PDF sayfa metinleri ----------------------------------------------------------

create table if not exists public.docentlik_kriter_belgeleri (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  url text not null,
  ad text not null,
  sha256 text not null,
  sayfalar jsonb not null,
  yukleyen_user_id uuid references auth.users(id) on delete set null,
  yukleyen_ad text,
  created_at timestamptz not null default now(),
  constraint docentlik_kriter_belgeleri_url_check check (url ~ '^https://' and char_length(url) <= 500),
  constraint docentlik_kriter_belgeleri_ad_check check (char_length(ad) between 2 and 200),
  constraint docentlik_kriter_belgeleri_sha_check check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint docentlik_kriter_belgeleri_sayfa_check check (
    jsonb_typeof(sayfalar) = 'array' and jsonb_array_length(sayfalar) between 1 and 80),
  constraint docentlik_kriter_belgeleri_key unique (organization_id, url, sha256)
);

create index if not exists docentlik_kriter_belgeleri_url_idx
  on public.docentlik_kriter_belgeleri (organization_id, url, created_at desc);

alter table public.docentlik_kriter_belgeleri enable row level security;

-- Kriter setini görebilen, kaynağını da görür (uzman alıntıyı sayfa metniyle karşılaştırabilsin).
drop policy if exists members_read_docentlik_kriter_belgeleri on public.docentlik_kriter_belgeleri;
create policy members_read_docentlik_kriter_belgeleri on public.docentlik_kriter_belgeleri
  for select to authenticated
  using (private.arvo_docentlik_acik(organization_id) and private.arvo_docentlik_rol(organization_id) is not null);

revoke all on table public.docentlik_kriter_belgeleri from public, anon, authenticated;
grant select on table public.docentlik_kriter_belgeleri to authenticated;
grant all on table public.docentlik_kriter_belgeleri to service_role;

/*
  PDF metnini kaydet: kriter düzenleme yetkisi (owner/admin) olan kişi.
  Aynı adres + aynı içerik ikinci kez gelirse var olan satır döner. Metni
  uygulama çıkarır (lib/pdf/sayfa-metni.ts); sha256 dosyanın kendisinin
  özeti, uzman hangi dosyanın okunduğunu görebilsin.
*/
create or replace function public.docentlik_kriter_belgesi_kaydet(
  p_organization uuid, p_url text, p_ad text, p_sha256 text, p_sayfalar jsonb)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_ad text;
begin
  if not private.arvo_docentlik_acik(p_organization) then
    raise exception 'Doçentlik hesaplayıcısı bu kurumda açık değil.' using errcode = '42501';
  end if;
  if coalesce(private.arvo_docentlik_rol(p_organization), '') not in ('owner', 'admin') then
    raise exception 'Kriter belgelerini yalnızca yönetici yükleyebilir.' using errcode = '42501';
  end if;
  if p_sayfalar is null or jsonb_typeof(p_sayfalar) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_sayfalar) x where jsonb_typeof(x) <> 'string') then
    raise exception 'Sayfa metinleri bir metin listesi olmalı.' using errcode = 'check_violation';
  end if;
  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = p_organization
  where u.id = (select auth.uid());
  insert into public.docentlik_kriter_belgeleri (organization_id, url, ad, sha256, sayfalar, yukleyen_user_id, yukleyen_ad)
  values (p_organization, btrim(p_url), btrim(p_ad), lower(p_sha256), p_sayfalar, (select auth.uid()), v_ad)
  on conflict (organization_id, url, sha256) do update set ad = excluded.ad
  returning id into v_id;
  return v_id;
end;
$function$;
revoke all on function public.docentlik_kriter_belgesi_kaydet(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.docentlik_kriter_belgesi_kaydet(uuid, text, text, text, jsonb) to authenticated, service_role;

-- Karşılaştırma anahtarı: lib/docentlik/kaynak-denetimi.ts → anahtar() ile AYNI kural.
create or replace function private.arvo_docentlik_anahtar(p text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select regexp_replace(
    translate(normalize(coalesce(p, ''), NFC), E'’‘`´“”„–—−­', E'\'\'\'\'"""---'),
    E'[ \\t\\n\\r\\f\\v   ]+', '', 'g')
$function$;
revoke all on function private.arvo_docentlik_anahtar(text) from public, anon;
grant execute on function private.arvo_docentlik_anahtar(text) to authenticated, service_role;

/*
  Setin bütün kuralları ve kaynakları. Yer adları
  lib/docentlik/kaynak-denetimi.ts → kurallarinKaynaklari ile AYNI.
*/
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
      case when jsonb_typeof(p->'grup_tavanlari') = 'object' then p->'grup_tavanlari' else '{}'::jsonb end as gruplar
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
$function$;
revoke all on function private.arvo_docentlik_kural_kaynaklari(jsonb) from public, anon;
grant execute on function private.arvo_docentlik_kural_kaynaklari(jsonb) to authenticated, service_role;

/*
  Sorunlu kurallar (ilk 8, "yer (neden)" biçiminde); hepsi tamamsa null.
  Belge, kaynağın adresiyle kurumun yüklediği EN SON PDF'tir.
*/
create or replace function private.arvo_docentlik_alinti_denetimi(p_organization uuid, p_kurallar jsonb)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select string_agg(x.yer || ' (' || x.neden || ')', ', ')
  from (
    select r.yer,
      case
        when jsonb_typeof(r.kaynak) is distinct from 'object'
             or coalesce(r.kaynak->>'url', '') !~ '^https://'
             or coalesce(r.kaynak->>'sayfa', '') !~ '^[1-9][0-9]{0,2}$' then 'kaynak yok'
        when coalesce(btrim(r.kaynak->>'bent'), '') = '' then 'bent yok'
        when char_length(btrim(coalesce(r.kaynak->>'alinti', ''))) < 8 then 'alıntı yok'
        when b.sayfalar is null then 'PDF yüklenmedi'
        when (r.kaynak->>'sayfa')::int > jsonb_array_length(b.sayfalar) then 'sayfa yok'
        when position(private.arvo_docentlik_anahtar(r.kaynak->>'alinti')
                      in private.arvo_docentlik_anahtar(b.sayfalar->>((r.kaynak->>'sayfa')::int - 1))) = 0
          then 'alıntı s. ' || (r.kaynak->>'sayfa') || ' metninde yok'
      end as neden
    from private.arvo_docentlik_kural_kaynaklari(p_kurallar) r
    left join lateral (
      select kb.sayfalar from public.docentlik_kriter_belgeleri kb
      where kb.organization_id = p_organization and kb.url = r.kaynak->>'url'
      order by kb.created_at desc limit 1
    ) b on true
  ) x
  where x.neden is not null
  having count(*) > 0
$function$;
revoke all on function private.arvo_docentlik_alinti_denetimi(uuid, jsonb) from public, anon;
grant execute on function private.arvo_docentlik_alinti_denetimi(uuid, jsonb) to authenticated, service_role;

/*
  Deneme seti: resmî set başka bir dönemin tablosundan hazırlandıysa
  (kurallar.belge.hazirlanan_donem yazılı ve setin döneminden farklı).
  Eskiden böyle bir set, dönem belgesi alanına eski dönemin adresi
  yazılınca onaylanıp gerçek adayı puanlayabiliyordu.
*/
create or replace function private.arvo_docentlik_deneme_seti_mi(p_tur text, p_donem text, p_kurallar jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select p_tur = 'resmi'
     and coalesce(p_kurallar->'belge'->>'hazirlanan_donem', '') ~ '^\d{4}-(03|10)$'
     and (p_kurallar->'belge'->>'hazirlanan_donem') <> p_donem;
$function$;
revoke all on function private.arvo_docentlik_deneme_seti_mi(text, text, jsonb) from public, anon;
grant execute on function private.arvo_docentlik_deneme_seti_mi(text, text, jsonb) to authenticated, service_role;

/*
  Onay. Gövde 20261214060010 ile aynı; eklenen iki adım: alıntı denetimi
  ve deneme seti engeli. Alıntı denetimi:
  her kural yüklenen PDF'in gösterilen sayfasında geçen bir alıntıya bağlı
  olmalı. Eski "kaynaksız" denetimi (bağlantı + sayfa) yerinde kalıyor.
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
  v_alinti text;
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
  if private.arvo_docentlik_deneme_seti_mi(s.tur, s.donem, s.kurallar) then
    raise exception 'Bu set % döneminin tablosundan hazırlandı; Deneme setidir, onaylanamaz ve gerçek adayın puanında kullanılamaz.',
      s.kurallar->'belge'->>'hazirlanan_donem' using errcode = 'check_violation';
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
  v_alinti := private.arvo_docentlik_alinti_denetimi(s.organization_id, s.kurallar);
  if v_alinti is not null then
    raise exception 'Her kural yüklenen ÜAK PDF''inin sayfasına, bendine ve o sayfada geçen bir alıntıya bağlı olmalı (sorunlu: %).',
      left(v_alinti, 600) using errcode = 'check_violation';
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

-- 2–3. Form: sonradan puanlama, uzman hesabı, kabul ---------------------------------

alter table public.docentlik_formlari
  add column if not exists uzman_maddeler jsonb,
  add column if not exists uzman_gerekceler jsonb,
  add column if not exists puanlama_at timestamptz,
  add column if not exists kabul_at timestamptz,
  add column if not exists kabul_user_id uuid references auth.users(id) on delete set null,
  add column if not exists kabul_ad text;

alter table public.docentlik_formlari
  drop constraint if exists docentlik_formlari_uzman_hesabi_check,
  add constraint docentlik_formlari_uzman_hesabi_check check (
    (uzman_maddeler is null or jsonb_typeof(uzman_maddeler) = 'object')
    and (uzman_gerekceler is null or jsonb_typeof(uzman_gerekceler) = 'object')),
  drop constraint if exists docentlik_formlari_kabul_check,
  -- Kabul yalnızca gerçek adayın onaylı setle puanlanmış ve uzman hesabı girilmiş formunda.
  add constraint docentlik_formlari_kabul_check check (
    kabul_at is null or (kriter_durumu = 'dogrulandi' and uzman_maddeler is not null and uzman_puan is not null));

/*
  Koruma. Gövde 20261213213533 ile aynı; iki ekleme:
    - Teslimden sonra ön puan değişmez KURALININ tek istisnası:
      'bekleniyor' → 'dogrulandi' geçişi (beyan aynı kalır, set aynı alan +
      dönemin onaylı resmî seti olmalı). Bunu yalnızca
      docentlik_onayli_setle_puanla yapar.
    - Kabul edilen değerlendirmenin uzman hesabı ve kabul kaydı değişmez;
      madde hesabı olan formda toplam maddelerden ayrı değişmez.
*/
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
    if not (old.kriter_durumu = 'bekleniyor' and new.kriter_durumu = 'dogrulandi'
            and new.teslim is not distinct from old.teslim and new.teslim_at is not distinct from old.teslim_at
            and new.on_puan is not null and new.kriter_set_id is not null
            and exists (select 1 from public.docentlik_kriter_setleri s
                        where s.id = new.kriter_set_id and s.organization_id = new.organization_id
                          and s.tur = 'resmi' and s.durum = 'dogrulandi'
                          and s.temel_alan = new.temel_alan and s.donem = new.donem)) then
      raise exception 'Teslim edilmiş formun ön puanı ve beyanı değiştirilemez.' using errcode = 'check_violation';
    end if;
  end if;
  if old.kabul_at is not null and (
       new.uzman_maddeler is distinct from old.uzman_maddeler
       or new.uzman_gerekceler is distinct from old.uzman_gerekceler
       or new.uzman_puan is distinct from old.uzman_puan
       or new.uzman_notu is distinct from old.uzman_notu
       or new.kabul_at is distinct from old.kabul_at
       or new.kabul_user_id is distinct from old.kabul_user_id) then
    raise exception 'Kabul edilen değerlendirmenin uzman hesabı değiştirilemez.' using errcode = 'check_violation';
  end if;
  -- Madde hesabı girilmiş formda toplam yalnızca maddelerle birlikte değişir (eski tek-toplam işlevi ezemesin).
  if new.uzman_maddeler is not null and new.uzman_maddeler is not distinct from old.uzman_maddeler
     and new.uzman_puan is distinct from old.uzman_puan then
    raise exception 'Uzman puanı madde hesabından gelir; maddeleri güncelleyin.' using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function private.arvo_docentlik_formu_koru() from public, anon;

/*
  Bekleyen formu onaylı setle puanla. YALNIZCA service_role: puanı
  uygulama sunucusu hesaplar (lib/docentlik/puan.ts → onPuanHesapla);
  istemci bu işlevi çağırabilseydi kendi yazdığı puanı kaydedebilirdi.
  p_user: işlemi isteyen kişi; uygulama yetkisini doğruladı, burada
  ikinci kez bakılır (kurumun etkin owner/admin/manager üyesi).
*/
create or replace function public.docentlik_onayli_setle_puanla(p_form uuid, p_kriter_set uuid, p_on_puan jsonb, p_user uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  s public.docentlik_kriter_setleri%rowtype;
begin
  select * into f from public.docentlik_formlari where id = p_form for update;
  if f.id is null or not private.arvo_docentlik_acik(f.organization_id) then
    raise exception 'Form bulunamadı.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.organization_memberships m
                 where m.organization_id = f.organization_id and m.user_id = p_user and m.is_active
                   and m.role::text in ('owner', 'admin', 'manager')) then
    raise exception 'Formu yalnızca yetkili uzman puanlayabilir.' using errcode = '42501';
  end if;
  if f.teslim_at is null or f.kriter_durumu is distinct from 'bekleniyor' then
    raise exception 'Yalnızca kriter doğrulaması bekleyen teslim puanlanır.' using errcode = 'check_violation';
  end if;
  select * into s from public.docentlik_kriter_setleri
  where id = p_kriter_set and organization_id = f.organization_id;
  if s.id is null or s.tur <> 'resmi' or s.durum <> 'dogrulandi' or s.temel_alan <> f.temel_alan or s.donem <> f.donem
     or s.dogrulayan_user_id is null or private.arvo_docentlik_deneme_seti_mi(s.tur, s.donem, s.kurallar) then
    raise exception 'Bu alan ve dönem için atanmış uzmanın onayladığı kriter seti yok.' using errcode = 'check_violation';
  end if;
  if p_on_puan is null or jsonb_typeof(p_on_puan) <> 'object' or jsonb_typeof(p_on_puan->'maddeler') <> 'array'
     or (p_on_puan->'kriter'->>'id') is distinct from s.id::text then
    raise exception 'Ön puan bu kriter setiyle hesaplanmamış.' using errcode = 'check_violation';
  end if;
  update public.docentlik_formlari
     set on_puan = p_on_puan, kriter_set_id = s.id, kriter_durumu = 'dogrulandi', puanlama_at = now()
   where id = f.id;
end;
$function$;
revoke all on function public.docentlik_onayli_setle_puanla(uuid, uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.docentlik_onayli_setle_puanla(uuid, uuid, jsonb, uuid) to service_role;

-- Ortak yetki kapısı: owner/admin/manager (docentlik_uzman_puani_kaydet ile aynı).
create or replace function private.arvo_docentlik_uzman_formu(p_form uuid)
returns public.docentlik_formlari
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
begin
  select * into f from public.docentlik_formlari where id = p_form for update;
  if f.id is null or not private.arvo_docentlik_acik(f.organization_id)
     or coalesce(private.arvo_docentlik_rol(f.organization_id), '') not in ('owner', 'admin', 'manager') then
    raise exception 'Uzman hesabını yalnızca yetkili uzman girebilir.' using errcode = '42501';
  end if;
  if f.teslim_at is null or f.kriter_durumu not in ('dogrulandi', 'demo') or f.on_puan is null then
    raise exception 'Form onaylı (ya da deneme için demo) kriter setiyle puanlanmadan uzman hesabı girilemez.' using errcode = 'check_violation';
  end if;
  return f;
end;
$function$;
revoke all on function private.arvo_docentlik_uzman_formu(uuid) from public, anon;
grant execute on function private.arvo_docentlik_uzman_formu(uuid) to authenticated, service_role;

/*
  Uzman hesabı: madde madde puan + fark gerekçeleri. Maddeler sistemin
  hesabındaki maddelerle BİREBİR aynı olmalı (eksik ya da fazla madde
  karşılaştırmayı anlamsız kılar). uzman_puan = madde puanlarının toplamı.
*/
create or replace function public.docentlik_uzman_hesabi_kaydet(p_form uuid, p_maddeler jsonb, p_gerekceler jsonb, p_notu text)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  v_ad text;
  v_toplam numeric;
begin
  f := private.arvo_docentlik_uzman_formu(p_form);
  if f.kabul_at is not null then
    raise exception 'Değerlendirme kabul edilip kapatıldı; uzman hesabı değiştirilemez.' using errcode = 'check_violation';
  end if;
  if p_maddeler is null or jsonb_typeof(p_maddeler) <> 'object' then
    raise exception 'Uzman puanları okunamadı.' using errcode = 'check_violation';
  end if;
  if (select coalesce(array_agg(k order by k), '{}') from jsonb_object_keys(p_maddeler) k)
     is distinct from (select coalesce(array_agg(m->>'kod' order by m->>'kod'), '{}') from jsonb_array_elements(f.on_puan->'maddeler') m) then
    raise exception 'Uzman hesabı sistem hesabının bütün maddelerini içermeli.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_each(p_maddeler) e
             where jsonb_typeof(e.value) <> 'number' or (e.value)::text::numeric < 0 or (e.value)::text::numeric > 1000) then
    raise exception 'Her madde puanı 0 ile 1000 arasında bir sayı olmalı.' using errcode = 'check_violation';
  end if;
  if p_gerekceler is not null and (jsonb_typeof(p_gerekceler) <> 'object'
     or exists (select 1 from jsonb_each(p_gerekceler) e where jsonb_typeof(e.value) <> 'string' or char_length(e.value #>> '{}') > 1000)) then
    raise exception 'Fark gerekçeleri okunamadı (her biri en çok 1000 karakter).' using errcode = 'check_violation';
  end if;
  select round(sum((e.value)::text::numeric), 2) into v_toplam from jsonb_each(p_maddeler) e;
  if v_toplam > 1000 then
    raise exception 'Uzman toplamı 1000''i geçemez.' using errcode = 'check_violation';
  end if;
  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = f.organization_id
  where u.id = (select auth.uid());
  update public.docentlik_formlari
     set uzman_maddeler = p_maddeler, uzman_gerekceler = coalesce(p_gerekceler, '{}'::jsonb),
         uzman_puan = v_toplam, uzman_notu = nullif(btrim(coalesce(p_notu, '')), ''),
         uzman_user_id = (select auth.uid()), uzman_ad = v_ad, uzman_at = now()
   where id = f.id;
end;
$function$;
revoke all on function public.docentlik_uzman_hesabi_kaydet(uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.docentlik_uzman_hesabi_kaydet(uuid, jsonb, jsonb, text) to authenticated, service_role;

/*
  Değerlendirmeyi kabul edip kapat. Fark açıkken KAPANMAZ: her maddede
  her madde VE toplam sistemle birebir eşit (2 haneye yuvarlı; 0,005
  hoşgörü yalnızca kayan nokta için). Gerekçe farkı kayda alır, kabulü
  açmaz (14.12.2026; eskiden ≥ 10 karakterlik gerekçe farkı kapatıyordu).
  Deneme (demo) formu kabul edilmez.
*/
create or replace function public.docentlik_degerlendirmeyi_kapat(p_form uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  f public.docentlik_formlari%rowtype;
  v_acik text;
  v_ad text;
begin
  f := private.arvo_docentlik_uzman_formu(p_form);
  if f.kriter_durumu <> 'dogrulandi' then
    raise exception 'Deneme formunun değerlendirmesi kabul edilemez; yalnızca onaylı setle puanlanan gerçek aday kapanır.' using errcode = 'check_violation';
  end if;
  if f.kabul_at is not null then
    raise exception 'Değerlendirme zaten kabul edildi.' using errcode = 'check_violation';
  end if;
  if f.uzman_maddeler is null then
    raise exception 'Uzman hesabı girilmeden değerlendirme kapatılamaz.' using errcode = 'check_violation';
  end if;
  select string_agg(coalesce(m->>'ad', m->>'kod'), ', ') into v_acik
  from jsonb_array_elements(f.on_puan->'maddeler') m
  where (f.uzman_maddeler->>(m->>'kod')) is null
     or abs(round((f.uzman_maddeler->>(m->>'kod'))::numeric, 2) - round((m->>'sayilan')::numeric, 2)) > 0.005;
  if v_acik is not null then
    raise exception 'Sistem ve uzman puanı eşleşmiyor: %. Kabul için her madde birebir aynı olmalı; gerekçe farkı kayda alır, kabulü açmaz.', v_acik using errcode = 'check_violation';
  end if;
  if abs(round(coalesce(f.uzman_puan, -1)::numeric, 2) - round((f.on_puan->>'toplam')::numeric, 2)) > 0.005 then
    raise exception 'Toplam puan eşleşmiyor (sistem %, uzman %). Kabul için toplam da birebir aynı olmalı.',
      f.on_puan->>'toplam', f.uzman_puan using errcode = 'check_violation';
  end if;
  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = f.organization_id
  where u.id = (select auth.uid());
  update public.docentlik_formlari
     set kabul_at = now(), kabul_user_id = (select auth.uid()), kabul_ad = v_ad
   where id = f.id;
end;
$function$;
revoke all on function public.docentlik_degerlendirmeyi_kapat(uuid) from public, anon;
grant execute on function public.docentlik_degerlendirmeyi_kapat(uuid) to authenticated, service_role;
