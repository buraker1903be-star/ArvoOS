/*
  DOÇENTLİK · KURAL KURAL UZMAN İNCELEMESİ (14.12.2026).

  Eskiden uzman onayı tek bir onay kutusuydu ("Eşikleri resmî metinle madde
  madde karşılaştırdım"): hangi kurala bakıldığı, hangisinde belgeyle
  uyuşmazlık görüldüğü kayıtta yoktu. Ekran da henüz kimsenin bakmadığı
  kuralı "Sorunlu" sayıyordu. Artık atanmış kriter onay uzmanı her kuralı
  (madde, yayın puanı, faaliyet, atıf, ortak yazarlık, grup tavanı, koşul)
  ÜAK PDF'inin sayfası ve alıntısıyla karşılaştırıp "uygun" ya da
  "uyuşmuyor" der; set yalnızca bütün kuralları "uygun" olduğunda onaylanır.

  1. kural_incelemeleri: yer → { karar, notu, user_id, ad, at }. Yer adları
     private.arvo_docentlik_kural_kaynaklari ile aynı.
  2. docentlik_kriter_kurali_incele: yalnızca bu kurumda AÇIKÇA atanmış
     kriter onay uzmanı; yalnızca resmî, taslak ve dönemle eşleşen belgeli
     sette (başka dönemin belgesinden hazırlanan set önce kendi döneminin
     belgesiyle yeniden çıkarılır).
  3. Tetikleyici:
       - kurallar değişirse incelemeler SIFIRLANIR (incelenen metin artık
         başka; eski "uygun" yeni sayıya geçmesin),
       - yeni set (yeni sürüm dahil) incelemesiz başlar,
       - taslak dışındaki setin incelemeleri değişmez,
       - taslak → doğrulandı geçişinde her kural "uygun" olmalı.
     Onay işlevi (docentlik_kriter_setini_dogrula) yeniden YAZILMADI: kural
     tetikleyicide, onu kim çağırırsa çağırsın geçerli.

  Tablo istemciye yalnızca SELECT ile açık (yazma security definer
  işlevlerden); incelemeyi doğrudan yazan bir yol yok.
*/

alter table public.docentlik_kriter_setleri
  add column if not exists kural_incelemeleri jsonb not null default '{}'::jsonb;

alter table public.docentlik_kriter_setleri
  drop constraint if exists docentlik_kriter_setleri_kural_incelemeleri_check,
  add constraint docentlik_kriter_setleri_kural_incelemeleri_check check (jsonb_typeof(kural_incelemeleri) = 'object');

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
    new.kural_incelemeleri := '{}'::jsonb;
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

drop trigger if exists docentlik_kriter_inceleme on public.docentlik_kriter_setleri;
create trigger docentlik_kriter_inceleme
  before insert or update on public.docentlik_kriter_setleri
  for each row execute function private.arvo_docentlik_kural_incelemesi_koru();

/*
  Kural incelemesi. p_karar: 'uygun' | 'uyusmaz' | 'sil' (kararı geri al).
  "Uyuşmuyor" gerekçesiz yazılmaz: düzeltecek kişi neyin yanlış olduğunu
  kayıttan okumalı. Dönen değer: işlenen kural sayısı.
*/
create or replace function public.docentlik_kriter_kurali_incele(p_id uuid, p_yerler text[], p_karar text, p_notu text)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  s public.docentlik_kriter_setleri%rowtype;
  v_ad text;
  v_yabanci text;
  v_inc jsonb;
  v_yer text;
  v_notu text := nullif(btrim(coalesce(p_notu, '')), '');
begin
  select * into s from public.docentlik_kriter_setleri where id = p_id for update;
  if s.id is null then
    raise exception 'Kriter seti bulunamadı.' using errcode = 'P0002';
  end if;
  if not private.arvo_docentlik_acik(s.organization_id)
     or not private.arvo_docentlik_kriter_uzmani_mi(s.organization_id) then
    raise exception 'Kuralları yalnızca kurumun atadığı kriter onay uzmanı inceleyebilir.' using errcode = '42501';
  end if;
  if s.tur = 'demo' then
    raise exception 'Deneme (örnek) setin kuralları incelenmez.' using errcode = 'check_violation';
  end if;
  if s.durum <> 'taslak' then
    raise exception 'Onaylı ya da geri çekilmiş setin kural incelemesi değişmez; yeni sürüm oluşturun.' using errcode = 'check_violation';
  end if;
  if private.arvo_docentlik_deneme_seti_mi(s.tur, s.donem, s.kurallar) or s.donem_belgesi_url is null then
    raise exception 'Dönem belgesi bekleniyor: set hedef dönemin (%) belgesiyle hazırlanmadan kuralları incelenmez.', s.donem
      using errcode = 'check_violation';
  end if;
  if p_karar is null or p_karar not in ('uygun', 'uyusmaz', 'sil') then
    raise exception 'Geçersiz karar.' using errcode = 'check_violation';
  end if;
  if p_karar = 'uyusmaz' and char_length(coalesce(v_notu, '')) < 3 then
    raise exception 'Uyuşmazlığın nedenini yazın.' using errcode = 'check_violation';
  end if;
  if p_yerler is null or cardinality(p_yerler) = 0 or cardinality(p_yerler) > 300 then
    raise exception 'İncelenecek kuralı seçin.' using errcode = 'check_violation';
  end if;
  select string_agg(y, ', ') into v_yabanci
  from unnest(p_yerler) y
  where y not in (select r.yer from private.arvo_docentlik_kural_kaynaklari(s.kurallar) r);
  if v_yabanci is not null then
    raise exception 'Bu sette olmayan kural: %.', left(v_yabanci, 200) using errcode = 'check_violation';
  end if;

  select coalesce(nullif(btrim(e.full_name), ''), u.email) into v_ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = s.organization_id
  where u.id = (select auth.uid());

  v_inc := s.kural_incelemeleri;
  foreach v_yer in array p_yerler loop
    if p_karar = 'sil' then
      v_inc := v_inc - v_yer;
    else
      v_inc := v_inc || jsonb_build_object(v_yer, jsonb_build_object(
        'karar', p_karar, 'notu', left(v_notu, 500), 'user_id', (select auth.uid()), 'ad', v_ad, 'at', now()));
    end if;
  end loop;
  update public.docentlik_kriter_setleri set kural_incelemeleri = v_inc where id = s.id;
  return cardinality(p_yerler);
end;
$function$;
revoke all on function public.docentlik_kriter_kurali_incele(uuid, text[], text, text) from public, anon;
grant execute on function public.docentlik_kriter_kurali_incele(uuid, text[], text, text) to authenticated, service_role;
