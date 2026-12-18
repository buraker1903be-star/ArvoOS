/*
  HESAP GÜVENLİĞİ VE KİŞİSEL TERCİHLER (17.12.2026).

  Ayarlar → Hesabım / Güvenlik / Tercihler. Dört parça:

  1. İKİ ADIMLI DOĞRULAMA (TOTP, RFC 6238). İsteğe bağlı, varsayılan
     kapalı. Gizli anahtar YALNIZCA veritabanında: kurulum başlarken bir
     kez kişiye döner (QR ve elle kurulum aynı kayıttan), sonra hiçbir
     işlev onu geri vermez. Kod doğrulaması da burada (pgcrypto hmac):
     uygulama sunucusu anahtarı tutmaz, günlüğe de yazamaz.
     Tablo istemciye tamamen kapalı (politika yok): yalnızca aşağıdaki
     işlevler okur.

  2. OTURUMLAR. Her satır bir giriş oturumu; kimliği JWT'nin session_id
     iddiası (Supabase oturumu). Ara katman her korumalı istekte
     hesap_oturum_denetle'yi çağırır: oturum kapatıldıysa ya da 2FA'nın
     ikinci adımı tamamlanmadıysa sayfa, API ve sunucu işlemi durur.
     "Diğer oturumu kapat" satırı kapatır ve Supabase oturumunu siler
     (yenileme anahtarı ölür).

  3. VERİ KATMANINDA AYNI KURAL. Ara katman yalnızca uygulamanın
     adreslerini korur; tarayıcıdaki JWT ile doğrudan PostgREST'e giden
     istek oradan geçmez. Bu yüzden RLS'li her public tabloya
     authenticated için KISITLAYICI bir politika eklenir:
     hesap_oturumu_gecerli() — kapatılmış oturum ya da ikinci adımı
     bekleyen 2FA hesabı hiçbir satırı okuyamaz/yazamaz. 2FA'sı olmayan
     kişide ve oturum satırı açık olanda davranış değişmez.
     Sınır: SECURITY DEFINER işlevler RLS'i atlar; onları ara katman
     korur (rapor).

  4. KİŞİSEL TERCİHLER hesap düzeyinde (kurumdan bağımsız): tema, dil,
     tablo görünümü. Bildirim türleri push_tercihleri'nde (kurum + kişi;
     bildirimler kurumun).
*/

-- 1. İki adımlı doğrulama --------------------------------------------------

create table if not exists public.hesap_iki_adim (
  user_id uuid primary key references auth.users(id) on delete cascade,
  gizli bytea not null,
  durum text not null check (durum in ('kurulum', 'etkin')),
  kurulum_at timestamptz not null default now(),
  etkin_at timestamptz,
  son_sayac bigint not null default 0,
  hatali_deneme integer not null default 0,
  kilit_bitis timestamptz
);
alter table public.hesap_iki_adim enable row level security;
revoke all on table public.hesap_iki_adim from public, anon, authenticated;
grant all on table public.hesap_iki_adim to service_role;

create table if not exists public.hesap_kurtarma_kodlari (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kod_ozeti text not null,
  olusturuldu_at timestamptz not null default now(),
  kullanildi_at timestamptz
);
create index if not exists hesap_kurtarma_kodlari_kisi_idx on public.hesap_kurtarma_kodlari(user_id) where kullanildi_at is null;
alter table public.hesap_kurtarma_kodlari enable row level security;
revoke all on table public.hesap_kurtarma_kodlari from public, anon, authenticated;
grant all on table public.hesap_kurtarma_kodlari to service_role;

-- 2. Oturumlar ----------------------------------------------------------------

create table if not exists public.hesap_oturumlari (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  olusturuldu_at timestamptz not null default now(),
  son_gorulme_at timestamptz not null default now(),
  tarayici text,
  ikinci_adim_at timestamptz,
  kapatildi_at timestamptz,
  kapatma_nedeni text check (kapatma_nedeni in ('cikis', 'kullanici', 'iki_adim_kapandi'))
);
create index if not exists hesap_oturumlari_kisi_idx on public.hesap_oturumlari(user_id, son_gorulme_at desc) where kapatildi_at is null;
alter table public.hesap_oturumlari enable row level security;
revoke all on table public.hesap_oturumlari from public, anon, authenticated;
grant all on table public.hesap_oturumlari to service_role;

/* JWT'deki oturum kimliği; biçimsizse null (dönüşüm hatası sorguyu düşürmesin). */
create or replace function public.hesap_oturum_kimligi()
returns uuid
language sql
stable
set search_path = ''
as $$
  select case when (auth.jwt() ->> 'session_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (auth.jwt() ->> 'session_id')::uuid end
$$;

/*
  Oturum geçerli mi (RLS'in kısıtlayıcı politikası ve işlevlerin kapısı).
  - Oturumsuz (anon, service_role): karar başka politikalarda → true.
  - Oturum satırı kapatılmış ya da başka kişinin → false.
  - 2FA etkin: bu oturumun ikinci adımı tamamlanmış olmalı.
*/
create or replace function public.hesap_oturumu_gecerli()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when auth.uid() is null then true
    when exists (
      select 1 from public.hesap_oturumlari o
      where o.id = public.hesap_oturum_kimligi() and (o.kapatildi_at is not null or o.user_id <> auth.uid())
    ) then false
    when exists (select 1 from public.hesap_iki_adim a where a.user_id = auth.uid() and a.durum = 'etkin') then exists (
      select 1 from public.hesap_oturumlari o
      where o.id = public.hesap_oturum_kimligi() and o.user_id = auth.uid()
        and o.ikinci_adim_at is not null and o.kapatildi_at is null
    )
    else true
  end
$$;

/*
  Ara katmanın tek çağrısı. Satırı yoksa açar (ilk istek), son görülmeyi
  dakikada bir yazar. Dönüş: oturumsuz | kapali | iki_adim | tamam.
*/
create or replace function public.hesap_oturum_denetle(p_tarayici text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kisi uuid := auth.uid();
  v_oturum uuid := public.hesap_oturum_kimligi();
  v_satir public.hesap_oturumlari;
  v_iki_adim boolean;
begin
  if v_kisi is null then
    return 'oturumsuz';
  end if;
  v_iki_adim := exists (select 1 from public.hesap_iki_adim a where a.user_id = v_kisi and a.durum = 'etkin');
  if v_oturum is null then
    return case when v_iki_adim then 'iki_adim' else 'tamam' end;
  end if;

  insert into public.hesap_oturumlari (id, user_id, tarayici)
  values (v_oturum, v_kisi, left(p_tarayici, 300))
  on conflict (id) do nothing;

  select * into v_satir from public.hesap_oturumlari where id = v_oturum;
  if v_satir.user_id <> v_kisi or v_satir.kapatildi_at is not null then
    return 'kapali';
  end if;
  if v_satir.son_gorulme_at < now() - interval '60 seconds' then
    update public.hesap_oturumlari
       set son_gorulme_at = now(), tarayici = coalesce(left(p_tarayici, 300), tarayici)
     where id = v_oturum;
  end if;
  if v_iki_adim and v_satir.ikinci_adim_at is null then
    return 'iki_adim';
  end if;
  return 'tamam';
end
$$;

/* TOTP kodu (RFC 6238: HMAC-SHA1, 30 sn, 6 hane). */
create or replace function private.totp_kodu(p_gizli bytea, p_sayac bigint)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_ozet bytea := extensions.hmac(int8send(p_sayac), p_gizli, 'sha1');
  v_konum integer := get_byte(v_ozet, 19) & 15;
  v_sayi bigint;
begin
  v_sayi := ((get_byte(v_ozet, v_konum) & 127)::bigint << 24)
          | (get_byte(v_ozet, v_konum + 1)::bigint << 16)
          | (get_byte(v_ozet, v_konum + 2)::bigint << 8)
          |  get_byte(v_ozet, v_konum + 3)::bigint;
  return lpad((v_sayi % 1000000)::text, 6, '0');
end
$$;
revoke all on function private.totp_kodu(bytea, bigint) from public;

/*
  Kodu doğrular: ±1 adım (saat kayması), aynı ya da önceki adımın kodu
  ikinci kez kabul edilmez (son_sayac). 5 hatalı denemede 5 dk kilit.
  Dönüş: tamam | hatali | kilitli | kurulum_yok.
*/
create or replace function private.iki_adim_kodu_dene(p_kisi uuid, p_kod text, p_durum text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kayit public.hesap_iki_adim;
  v_simdi bigint := floor(extract(epoch from now()) / 30)::bigint;
  v_adim bigint;
begin
  select * into v_kayit from public.hesap_iki_adim where user_id = p_kisi and durum = p_durum for update;
  if not found then
    return 'kurulum_yok';
  end if;
  if v_kayit.kilit_bitis is not null and v_kayit.kilit_bitis > now() then
    return 'kilitli';
  end if;
  if coalesce(p_kod, '') ~ '^[0-9]{6}$' then
    for v_adim in v_simdi - 1 .. v_simdi + 1 loop
      if v_adim > v_kayit.son_sayac and private.totp_kodu(v_kayit.gizli, v_adim) = p_kod then
        update public.hesap_iki_adim set son_sayac = v_adim, hatali_deneme = 0, kilit_bitis = null where user_id = p_kisi;
        return 'tamam';
      end if;
    end loop;
  end if;
  update public.hesap_iki_adim
     set hatali_deneme = case when hatali_deneme + 1 >= 5 then 0 else hatali_deneme + 1 end,
         kilit_bitis = case when hatali_deneme + 1 >= 5 then now() + interval '5 minutes' else kilit_bitis end
   where user_id = p_kisi;
  return 'hatali';
end
$$;
revoke all on function private.iki_adim_kodu_dene(uuid, text, text) from public;

/* Kurtarma kodu biçimi: XXXXX-XXXXX (Crockford'a yakın, karışan harfler yok). Özet büyük harf, tiresiz. */
create or replace function private.kurtarma_ozeti(p_kod text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(upper(regexp_replace(coalesce(p_kod, ''), '[^0-9A-Za-z]', '', 'g')), 'UTF8')), 'hex')
$$;
revoke all on function private.kurtarma_ozeti(text) from public;

create or replace function private.kurtarma_kodlari_uret(p_kisi uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_harfler constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_kodlar text[] := '{}';
  v_bayt bytea;
  v_kod text;
  i integer;
  j integer;
begin
  delete from public.hesap_kurtarma_kodlari where user_id = p_kisi;
  for i in 1 .. 10 loop
    v_bayt := extensions.gen_random_bytes(10);
    v_kod := '';
    for j in 0 .. 9 loop
      v_kod := v_kod || substr(v_harfler, (get_byte(v_bayt, j) % 32) + 1, 1);
    end loop;
    v_kod := substr(v_kod, 1, 5) || '-' || substr(v_kod, 6, 5);
    v_kodlar := v_kodlar || v_kod;
    insert into public.hesap_kurtarma_kodlari (user_id, kod_ozeti) values (p_kisi, private.kurtarma_ozeti(v_kod));
  end loop;
  return v_kodlar;
end
$$;
revoke all on function private.kurtarma_kodlari_uret(uuid) from public;

/* Kullanılmamış bir kurtarma kodunu harcar. 5 hatalı deneme kilidi TOTP ile ortak. */
create or replace function private.kurtarma_kodu_harca(p_kisi uuid, p_kod text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kayit public.hesap_iki_adim;
  v_id uuid;
begin
  select * into v_kayit from public.hesap_iki_adim where user_id = p_kisi and durum = 'etkin' for update;
  if not found then
    return 'kurulum_yok';
  end if;
  if v_kayit.kilit_bitis is not null and v_kayit.kilit_bitis > now() then
    return 'kilitli';
  end if;
  select id into v_id from public.hesap_kurtarma_kodlari
   where user_id = p_kisi and kullanildi_at is null and kod_ozeti = private.kurtarma_ozeti(p_kod)
   limit 1 for update;
  if v_id is null then
    update public.hesap_iki_adim
       set hatali_deneme = case when hatali_deneme + 1 >= 5 then 0 else hatali_deneme + 1 end,
           kilit_bitis = case when hatali_deneme + 1 >= 5 then now() + interval '5 minutes' else kilit_bitis end
     where user_id = p_kisi;
    return 'hatali';
  end if;
  update public.hesap_kurtarma_kodlari set kullanildi_at = now() where id = v_id;
  update public.hesap_iki_adim set hatali_deneme = 0, kilit_bitis = null where user_id = p_kisi;
  return 'tamam';
end
$$;
revoke all on function private.kurtarma_kodu_harca(uuid, text) from public;

create or replace function private.iki_adim_sonuc(p_durum text)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('tamam', p_durum = 'tamam', 'hata', case when p_durum = 'tamam' then null else p_durum end)
$$;
revoke all on function private.iki_adim_sonuc(text) from public;

/* Kişinin 2FA durumu (anahtar DÖNMEZ). */
create or replace function public.iki_adim_durumu()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'etkin', coalesce((select a.durum = 'etkin' from public.hesap_iki_adim a where a.user_id = auth.uid()), false),
    'etkin_at', (select a.etkin_at from public.hesap_iki_adim a where a.user_id = auth.uid() and a.durum = 'etkin'),
    'kurtarma_kalan', (select count(*) from public.hesap_kurtarma_kodlari k where k.user_id = auth.uid() and k.kullanildi_at is null)
  )
  where auth.uid() is not null
$$;

/*
  Kurulumu başlatır: yeni rastgele 20 baytlık anahtar, kişiye YALNIZCA
  BURADA döner (hex; arayüz base32'ye çevirip QR ve metin olarak
  gösterir). Etkin 2FA'nın üzerine yazılmaz.
*/
create or replace function public.iki_adim_kurulum_baslat()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kisi uuid := auth.uid();
  v_gizli bytea := extensions.gen_random_bytes(20);
begin
  if v_kisi is null or not public.hesap_oturumu_gecerli() then
    raise exception 'oturum gerekli' using errcode = '42501';
  end if;
  if exists (select 1 from public.hesap_iki_adim where user_id = v_kisi and durum = 'etkin') then
    raise exception 'iki adımlı doğrulama zaten etkin' using errcode = '22023';
  end if;
  insert into public.hesap_iki_adim (user_id, gizli, durum, kurulum_at, son_sayac, hatali_deneme, kilit_bitis)
  values (v_kisi, v_gizli, 'kurulum', now(), 0, 0, null)
  on conflict (user_id) do update
    set gizli = excluded.gizli, durum = 'kurulum', kurulum_at = now(), etkin_at = null,
        son_sayac = 0, hatali_deneme = 0, kilit_bitis = null;
  return encode(v_gizli, 'hex');
end
$$;

/*
  İlk kod doğrulanınca 2FA etkinleşir, bu oturum ikinci adımı geçmiş
  sayılır ve 10 kurtarma kodu bir kez döner. Kurulum 15 dk'da eskir.
*/
create or replace function public.iki_adim_kurulum_tamamla(p_kod text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kisi uuid := auth.uid();
  v_sonuc text;
begin
  if v_kisi is null or not public.hesap_oturumu_gecerli() then
    raise exception 'oturum gerekli' using errcode = '42501';
  end if;
  if not exists (select 1 from public.hesap_iki_adim where user_id = v_kisi and durum = 'kurulum' and kurulum_at > now() - interval '15 minutes') then
    return private.iki_adim_sonuc('kurulum_yok');
  end if;
  v_sonuc := private.iki_adim_kodu_dene(v_kisi, p_kod, 'kurulum');
  if v_sonuc <> 'tamam' then
    return private.iki_adim_sonuc(v_sonuc);
  end if;
  update public.hesap_iki_adim set durum = 'etkin', etkin_at = now() where user_id = v_kisi;
  update public.hesap_oturumlari set ikinci_adim_at = now()
   where id = public.hesap_oturum_kimligi() and user_id = v_kisi and kapatildi_at is null;
  return private.iki_adim_sonuc('tamam') || jsonb_build_object('kodlar', to_jsonb(private.kurtarma_kodlari_uret(v_kisi)));
end
$$;

/* Girişin ikinci adımı: bu oturum için. Kapatılmış oturum geçemez. */
create or replace function public.iki_adim_giris_dogrula(p_kod text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kisi uuid := auth.uid();
  v_oturum uuid := public.hesap_oturum_kimligi();
  v_sonuc text;
begin
  if v_kisi is null or v_oturum is null
     or not exists (select 1 from public.hesap_oturumlari where id = v_oturum and user_id = v_kisi and kapatildi_at is null) then
    raise exception 'oturum gerekli' using errcode = '42501';
  end if;
  v_sonuc := private.iki_adim_kodu_dene(v_kisi, p_kod, 'etkin');
  if v_sonuc = 'tamam' then
    update public.hesap_oturumlari set ikinci_adim_at = now() where id = v_oturum;
  end if;
  return private.iki_adim_sonuc(v_sonuc);
end
$$;

/*
  HESAP KURTARMA (doğrulama uygulamasına erişim kaybı): ikinci adım bir
  kurtarma koduyla geçilir; kod harcanır, kalan sayı döner. Kişi sonra
  Güvenlik'ten 2FA'yı kapatıp yeni cihazla yeniden kurar.
*/
create or replace function public.iki_adim_kurtarma_kullan(p_kod text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kisi uuid := auth.uid();
  v_oturum uuid := public.hesap_oturum_kimligi();
  v_sonuc text;
begin
  if v_kisi is null or v_oturum is null
     or not exists (select 1 from public.hesap_oturumlari where id = v_oturum and user_id = v_kisi and kapatildi_at is null) then
    raise exception 'oturum gerekli' using errcode = '42501';
  end if;
  v_sonuc := private.kurtarma_kodu_harca(v_kisi, p_kod);
  if v_sonuc = 'tamam' then
    update public.hesap_oturumlari set ikinci_adim_at = now() where id = v_oturum;
  end if;
  return private.iki_adim_sonuc(v_sonuc) || jsonb_build_object(
    'kalan', (select count(*) from public.hesap_kurtarma_kodlari where user_id = v_kisi and kullanildi_at is null));
end
$$;

/* 2FA'yı kapatma: YENİDEN DOĞRULAMA ister (uygulama kodu ya da kurtarma kodu). */
create or replace function public.iki_adim_kapat(p_kod text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kisi uuid := auth.uid();
  v_sonuc text;
begin
  if v_kisi is null or not public.hesap_oturumu_gecerli() then
    raise exception 'oturum gerekli' using errcode = '42501';
  end if;
  if coalesce(p_kod, '') ~ '^[0-9]{6}$' then
    v_sonuc := private.iki_adim_kodu_dene(v_kisi, p_kod, 'etkin');
  else
    v_sonuc := private.kurtarma_kodu_harca(v_kisi, p_kod);
  end if;
  if v_sonuc <> 'tamam' then
    return private.iki_adim_sonuc(v_sonuc);
  end if;
  delete from public.hesap_kurtarma_kodlari where user_id = v_kisi;
  delete from public.hesap_iki_adim where user_id = v_kisi;
  return private.iki_adim_sonuc('tamam');
end
$$;

/* Kurtarma kodlarını yeniler (eskiler geçersiz); uygulama kodu ister. */
create or replace function public.iki_adim_kurtarma_yenile(p_kod text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kisi uuid := auth.uid();
  v_sonuc text;
begin
  if v_kisi is null or not public.hesap_oturumu_gecerli() then
    raise exception 'oturum gerekli' using errcode = '42501';
  end if;
  v_sonuc := private.iki_adim_kodu_dene(v_kisi, p_kod, 'etkin');
  if v_sonuc <> 'tamam' then
    return private.iki_adim_sonuc(v_sonuc);
  end if;
  return private.iki_adim_sonuc('tamam') || jsonb_build_object('kodlar', to_jsonb(private.kurtarma_kodlari_uret(v_kisi)));
end
$$;

/* Kişinin açık oturumları (son 30 gün görülen). bu_oturum: isteği yapan oturum. */
create or replace function public.hesap_oturumlarim()
returns table (id uuid, olusturuldu_at timestamptz, son_gorulme_at timestamptz, tarayici text, bu_oturum boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.olusturuldu_at, o.son_gorulme_at, o.tarayici, o.id = public.hesap_oturum_kimligi()
    from public.hesap_oturumlari o
   where o.user_id = auth.uid() and o.kapatildi_at is null
     and o.son_gorulme_at > now() - interval '30 days'
     and public.hesap_oturumu_gecerli()
   order by (o.id = public.hesap_oturum_kimligi()) desc, o.son_gorulme_at desc
$$;

/*
  Başka bir oturumu kapatır. Kendi oturumu buradan kapatılmaz (Çıkış yap).
  Supabase oturumu da silinir: yenileme anahtarı ölür; elde kalan erişim
  anahtarı süresi dolana dek ara katmanda ve RLS'te zaten reddedilir.
*/
create or replace function public.hesap_oturum_kapat(p_oturum uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kisi uuid := auth.uid();
begin
  if v_kisi is null or not public.hesap_oturumu_gecerli() then
    raise exception 'oturum gerekli' using errcode = '42501';
  end if;
  if p_oturum is null or p_oturum = public.hesap_oturum_kimligi() then
    return false;
  end if;
  update public.hesap_oturumlari set kapatildi_at = now(), kapatma_nedeni = 'kullanici'
   where id = p_oturum and user_id = v_kisi and kapatildi_at is null;
  if not found then
    return false;
  end if;
  if to_regclass('auth.sessions') is not null then
    begin
      execute 'delete from auth.sessions where id = $1 and user_id = $2' using p_oturum, v_kisi;
    exception when others then
      raise warning 'auth oturumu silinemedi: %', sqlerrm;
    end;
  end if;
  return true;
end
$$;

/* Çıkış yap: bu oturumun satırı kapanır (oturum listesinden düşer). */
create or replace function public.hesap_oturumu_sonlandir()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.hesap_oturumlari set kapatildi_at = now(), kapatma_nedeni = 'cikis'
   where id = public.hesap_oturum_kimligi() and user_id = auth.uid() and kapatildi_at is null
$$;

do $$
declare
  v_ad text;
begin
  foreach v_ad in array array[
    'hesap_oturum_kimligi()', 'hesap_oturumu_gecerli()', 'hesap_oturum_denetle(text)', 'iki_adim_durumu()',
    'iki_adim_kurulum_baslat()', 'iki_adim_kurulum_tamamla(text)', 'iki_adim_giris_dogrula(text)',
    'iki_adim_kurtarma_kullan(text)', 'iki_adim_kapat(text)', 'iki_adim_kurtarma_yenile(text)',
    'hesap_oturumlarim()', 'hesap_oturum_kapat(uuid)', 'hesap_oturumu_sonlandir()'
  ] loop
    execute format('revoke all on function public.%s from public, anon', v_ad);
    execute format('grant execute on function public.%s to authenticated, service_role', v_ad);
  end loop;
end $$;

-- 3. Veri katmanında aynı kural ---------------------------------------------

/*
  RLS'li her public tabloya kısıtlayıcı politika. İleride eklenen tablo
  için birim testi (tests/db/hesap-guvenligi.test.mjs) eksik politikayı
  yakalar.
*/
do $$
declare
  v_tablo record;
begin
  for v_tablo in
    select c.relname
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    execute format('drop policy if exists hesap_oturumu_gecerli on public.%I', v_tablo.relname);
    execute format(
      'create policy hesap_oturumu_gecerli on public.%I as restrictive for all to authenticated using ((select public.hesap_oturumu_gecerli())) with check ((select public.hesap_oturumu_gecerli()))',
      v_tablo.relname);
  end loop;
end $$;

-- 4. Kişisel tercihler --------------------------------------------------------

create table if not exists public.hesap_tercihleri (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  tema text check (tema in ('light', 'dark', 'system')),
  dil text not null default 'tr' check (dil in ('tr', 'en')),
  tablo text not null default 'rahat' check (tablo in ('rahat', 'kompakt')),
  updated_at timestamptz not null default now()
);
alter table public.hesap_tercihleri enable row level security;
-- Supabase varsayılanı authenticated'a TRUNCATE/REFERENCES/TRIGGER da veriyor;
-- istemci rolü yalnızca kendi satırını okuyup yazar (fazla-tablo-yetkileri testi).
revoke all on table public.hesap_tercihleri from public, anon, authenticated;
grant select, insert, update, delete on table public.hesap_tercihleri to authenticated;
grant all on table public.hesap_tercihleri to service_role;
drop policy if exists hesap_tercihleri_kendi on public.hesap_tercihleri;
create policy hesap_tercihleri_kendi on public.hesap_tercihleri
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy hesap_oturumu_gecerli on public.hesap_tercihleri as restrictive for all to authenticated
  using ((select public.hesap_oturumu_gecerli())) with check ((select public.hesap_oturumu_gecerli()));

/* Anlık bildirimde kapatılan türler (kategori listesi; boş: hepsi açık). */
alter table public.push_tercihleri add column if not exists kapali_kategoriler text[] not null default '{}';
