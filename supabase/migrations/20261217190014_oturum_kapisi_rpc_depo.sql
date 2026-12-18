/*
  OTURUM KAPISI: RPC VE DOSYA DEPOSU (17.12.2026).

  Eskiden 20261217120000 kapatılmış oturumu ve 2FA'nın ikinci adımını
  tamamlamamış girişi iki yerde durduruyordu: Next ara katmanı ve RLS'li
  tablolardaki kısıtlayıcı politika. Aynı erişim anahtarı PostgREST'e ya da
  Storage'a doğrudan gönderildiğinde iki açık kalıyordu; izole Supabase
  yığınında (GoTrue + PostgREST + Storage) gerçek girişle ölçüldü:
  - SECURITY DEFINER RPC'ler RLS'i atlıyor: get_my_workspaces kapatılmış
    ve ikinci adımı bekleyen oturuma kurumu döndürdü (authenticated'ın
    çalıştırabildiği 180 definer işlevden yalnız 7'si oturumu soruyordu).
  - storage.objects'te kısıtlayıcı politika yoktu: indirme, listeleme,
    imzalı adres ve yükleme açıktı.

  Çözüm iki parça:
  1. PostgREST db_pre_request (public.oturum_kapisi): /rpc/ isteğinde oturum
     geçersizse 42501 → 403. Tek tek 180 işlevi düzeltmek yerine tek kapı;
     ileride eklenen işlev de kendiliğinden korunur. Giriş ve ikinci adımın
     kendi işlevleri listede, çünkü ara katman durumu onlarla öğreniyor ve
     kişi ikinci adımı onlarla tamamlıyor.
     Tablo istekleri kapıdan geçmiyor: onları kısıtlayıcı politika zaten
     boş döndürüyor. Hata yerine boş liste veren eski davranışı korumak
     için (ikinci adım ekranı ve ilk ziyaret okuması buna göre yazıldı).
  2. storage.objects'e kısıtlayıcı politika: indirme, listeleme, imzalı
     adres, yükleme, silme.

  Anonim istek (auth.uid() boş) ve service_role kapıdan etkilenmez:
  kamusal teklif/sözleşme/takip işlevleri anon çalışıyor.
*/

create or replace function public.oturum_kapisi()
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_yol text := lower(coalesce(current_setting('request.path', true), ''));
begin
  if v_yol not like '/rpc/%' or auth.uid() is null then
    return;
  end if;
  -- Girişi ve ikinci adımı tamamlamanın, çıkışın kendi işlevleri.
  if split_part(substr(v_yol, 6), '/', 1) in (
    'hesap_oturum_denetle', 'hesap_oturum_kimligi', 'hesap_oturumu_gecerli', 'hesap_oturumu_sonlandir',
    'iki_adim_durumu', 'iki_adim_giris_dogrula', 'iki_adim_kurtarma_kullan'
  ) then
    return;
  end if;
  if not public.hesap_oturumu_gecerli() then
    raise exception 'oturum kapalı ya da ikinci adım tamamlanmadı'
      using errcode = '42501', hint = 'oturum_gecersiz';
  end if;
end
$$;

/* Kapı HER istekte istek rolüyle çalışır: anon da çağırabilmeli, yoksa kamusal sayfalar düşer. */
revoke all on function public.oturum_kapisi() from public;
grant execute on function public.oturum_kapisi() to anon, authenticated, service_role;

/*
  Başka bir db_pre_request zaten kuruluysa sessizce ezmiyoruz: migration
  durur ve iki işlev bilerek birleştirilir. authenticator rolü yalnız
  Supabase'te var; yerel test kabuğunda adım atlanır.
*/
do $$
declare
  v_mevcut text;
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    return;
  end if;
  select substr(c, length('pgrst.db_pre_request=') + 1) into v_mevcut
    from pg_roles r, unnest(r.rolconfig) c
   where r.rolname = 'authenticator' and c like 'pgrst.db_pre_request=%';
  if v_mevcut is not null and v_mevcut <> 'public.oturum_kapisi' then
    raise exception 'authenticator başka bir db_pre_request kullanıyor: %', v_mevcut;
  end if;
  execute 'alter role authenticator set pgrst.db_pre_request = ''public.oturum_kapisi''';
end
$$;

notify pgrst, 'reload config';

/* Dosya deposu: aynı kural, Storage'ın kendi isteklerinde (istek rolü authenticated). */
do $$
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;
  execute 'drop policy if exists hesap_oturumu_gecerli on storage.objects';
  execute 'create policy hesap_oturumu_gecerli on storage.objects as restrictive for all to authenticated
             using ((select public.hesap_oturumu_gecerli())) with check ((select public.hesap_oturumu_gecerli()))';
end
$$;
