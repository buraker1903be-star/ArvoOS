/*
  DOÇENTLİK · ÖN HESAPLAMAYI YENİLE (15.12.2026, Hesaplayıcı uçtan uca).

  Eskiden teslim edilmiş bir formun puanı yalnızca bir yönde değişebiliyordu:
  'bekleniyor' ya da 'on_hesap' → 'dogrulandi' (uzman seti onaylayınca).
  Teslim anında alanın hiçbir seti yoksa form 'bekleniyor'da kalıyor ve
  sonradan ÜAK PDF'i yüklenip taslak çıkarılsa bile puanı oluşmuyordu:
  personel adaydan formu yeniden doldurmasını istemek zorundaydı. Puan
  motoru yeni kurallar öğrendiğinde (aynı kitaptan tek bölüm, eş danışman
  yarım puan…) eski ön hesaplamalar da eski hâliyle kalıyordu.

  Artık:
    1. docentlik_on_hesabi_yenile: teslim (beyan) DEĞİŞMEDEN 'bekleniyor'
       ya da 'on_hesap' form, ön hesaplama setiyle (aynı kural:
       arvo_docentlik_on_hesap_seti_mi) yeniden hesaplanır → 'on_hesap'.
       Hesabı uygulama sunucusu yapar (lib/docentlik/on-hesap.ts); işlev
       yalnızca service_role'e açık, kişi ve set koşulunu yeniden sorar,
       talebe kurum içi yorum yazar.
    2. Koruma tetikleyicisi bu geçişe YALNIZCA işlevin işlem içi işaretiyle
       (arvo.docentlik_on_hesap_yenile) izin verir; beyan ve teslim anı yine
       değiştirilemez, 'dogrulandi' sonuç geri 'on_hesap'a inemez. Koşul
       ifadesi coalesce ile sarılı: NULL kalan bir koşul reddi atlatmasın.
    3. arvo_docentlik_kural_kaynaklari genel kuralların BÜTÜN anahtarlarını,
       yayın satırı şartlarını (yayin_sart:n) ve nitel şartları (nitel:kod)
       sayar: lib/docentlik/kaynak-denetimi.ts → kurallarinKaynaklari ile
       aynı yer adları. Eskiden yalnızca genel.tez_yayinlari ve
       genel.tek_bolum vardı; yeni kurallar onayda alıntı denetiminden ve
       kural kural incelemeden geçmeden onaylanabilirdi.
*/

-- 1. Kural kaynakları (gövde 20261215090859 ile aynı; genel.*, yayin_sart, nitel eklendi) --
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
      case when jsonb_typeof(p->'desteklenmeyen') = 'array' then p->'desteklenmeyen' else '[]'::jsonb end as destek,
      case when jsonb_typeof(p->'genel') = 'object' then p->'genel' else '{}'::jsonb end as genel,
      case when jsonb_typeof(p->'nitel_sartlar') = 'array' then p->'nitel_sartlar' else '[]'::jsonb end as nitel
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
  -- Genel kuralların hepsi (tez_yayinlari, tek_bolum ve 15.12.2026'da motora alınanlar); nesne olmayan değer kural değil.
  select 'genel:' || g.key, g.value->'kaynak' from d, jsonb_each(d.genel) g where jsonb_typeof(g.value) = 'object'
  union all
  select 'yayin_sart:' || t.o::text, t.y->'sart'->'kaynak' from d, jsonb_array_elements(d.yayinlar) with ordinality as t(y, o)
  where jsonb_typeof(t.y->'sart') = 'object'
  union all
  select 'destek:' || coalesce(x->>'kod', '?'), x->'kaynak' from d, jsonb_array_elements(d.destek) x
  union all
  select 'nitel:' || coalesce(n->>'kod', '?'), n->'kaynak' from d, jsonb_array_elements(d.nitel) n
$function$;
revoke all on function private.arvo_docentlik_kural_kaynaklari(jsonb) from public, anon;
grant execute on function private.arvo_docentlik_kural_kaynaklari(jsonb) to authenticated, service_role;

-- 2. Koruma (gövde 20261215103927 ile aynı; 'on_hesap' yenileme geçişi eklendi) ----
create or replace function private.arvo_docentlik_formu_koru()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  s public.docentlik_kriter_setleri%rowtype;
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
    if new.teslim is distinct from old.teslim or new.teslim_at is distinct from old.teslim_at then
      raise exception 'Teslim edilmiş formun ön puanı ve beyanı değiştirilemez.' using errcode = 'check_violation';
    end if;
    if new.kriter_set_id is not null then
      select * into s from public.docentlik_kriter_setleri where id = new.kriter_set_id;
    end if;
    -- coalesce: koşullardan biri NULL kalırsa (set yok, hesap anahtarı yok) "not (NULL)" da NULL olur ve ret atlanırdı.
    if not coalesce((
         -- Uzman onayı: onaylı setle puanlama → Doğrulandı.
         (old.kriter_durumu in ('bekleniyor', 'on_hesap') and new.kriter_durumu = 'dogrulandi'
          and new.on_puan is not null and s.id is not null and s.organization_id = new.organization_id
          and s.tur = 'resmi' and s.durum = 'dogrulandi' and s.temel_alan = new.temel_alan and s.donem = new.donem)
         -- 15.12.2026: ön hesaplamayı yenile (puanı oluşmamış teslim ya da yeni kural/sürüm) → yine Ön hesaplama.
         -- Yalnızca docentlik_on_hesabi_yenile'nin işlem içi işaretiyle: UPDATE hakkı olan istemci tutarlı görünen bir ön puanı kendisi yazamasın.
         or (coalesce(current_setting('arvo.docentlik_on_hesap_yenile', true), '') = 'evet'
             and old.kriter_durumu in ('bekleniyor', 'on_hesap') and new.kriter_durumu = 'on_hesap'
             and new.on_puan is not null and jsonb_typeof(new.on_puan->'hesap') = 'object'
             and (new.on_puan->'kriter'->>'id') is not distinct from new.kriter_set_id::text
             and private.arvo_docentlik_on_hesap_seti_mi(s, new.organization_id, new.temel_alan, new.donem))), false) then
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

-- 3. Yenileme işlevi -------------------------------------------------------------
/*
  Kişi: kurumun etkin üyesi (yetenek crm.docentlik.kullan sunucuda ayrıca
  sorulur; rol listesiyle karar burada verilmez). Set: formun alanı için
  ön hesaplamada kullanılabilen set (arvo_docentlik_on_hesap_seti_mi).
  'dogrulandi' ve 'demo' sonuç yenilenmez: onaylı puanı ön hesaplama ezemez.
  Uzman hesabı (uzman_maddeler/uzman_puan) dokunulmaz; ayrı kayıt.
*/
create or replace function public.docentlik_on_hesabi_yenile(p_form uuid, p_kriter_set uuid, p_on_puan jsonb, p_user uuid, p_ozet text)
returns text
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
                 where m.organization_id = f.organization_id and m.user_id = p_user and m.is_active) then
    raise exception 'Formu yalnızca kurumun yetkili personeli yeniden hesaplatabilir.' using errcode = '42501';
  end if;
  if f.teslim_at is null or f.kriter_durumu is null or f.kriter_durumu not in ('bekleniyor', 'on_hesap') then
    raise exception 'Yalnızca puanı oluşmamış ya da ön hesaplanmış teslim yeniden hesaplanır.' using errcode = 'check_violation';
  end if;
  select * into s from public.docentlik_kriter_setleri where id = p_kriter_set and organization_id = f.organization_id;
  if not private.arvo_docentlik_on_hesap_seti_mi(s, f.organization_id, f.temel_alan, f.donem) then
    raise exception 'Bu alan için ön hesaplamada kullanılabilecek kriter seti yok.' using errcode = 'check_violation';
  end if;
  -- coalesce: anahtar hiç yoksa jsonb_typeof NULL verir ve "<> 'object'" de NULL olur; denetim sessizce geçerdi.
  if p_on_puan is null or coalesce(jsonb_typeof(p_on_puan), '') <> 'object' or coalesce(jsonb_typeof(p_on_puan->'maddeler'), '') <> 'array'
     or coalesce(jsonb_typeof(p_on_puan->'hesap'), '') <> 'object' or (p_on_puan->'kriter'->>'id') is distinct from s.id::text then
    raise exception 'Ön puan bu kriter setiyle hesaplanmamış.' using errcode = 'check_violation';
  end if;
  perform set_config('arvo.docentlik_on_hesap_yenile', 'evet', true);
  update public.docentlik_formlari
     set on_puan = p_on_puan, kriter_set_id = s.id, kriter_durumu = 'on_hesap'
   where id = f.id;
  perform set_config('arvo.docentlik_on_hesap_yenile', '', true);
  insert into public.crm_internal_comments (organization_id, opportunity_id, context_type, context_id, body, created_by)
  values (f.organization_id, f.opportunity_id, 'request', f.opportunity_id,
          left(coalesce(nullif(btrim(p_ozet), ''), 'Doçentlik ön hesaplaması yenilendi.'), 4000), p_user);
  return 'on_hesap';
end;
$function$;
revoke all on function public.docentlik_on_hesabi_yenile(uuid, uuid, jsonb, uuid, text) from public, anon, authenticated;
grant execute on function public.docentlik_on_hesabi_yenile(uuid, uuid, jsonb, uuid, text) to service_role;
