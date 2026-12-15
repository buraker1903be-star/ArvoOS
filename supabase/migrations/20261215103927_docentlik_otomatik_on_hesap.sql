/*
  DOÇENTLİK · OTOMATİK ÖN HESAPLAMA (15.12.2026).

  Eskiden aday formu gönderdiğinde yalnızca uzmanın ONAYLADIĞI kriter seti
  puan üretiyordu. ArvoAI'nın ÜAK PDF'inden çıkardığı taslak, personel her
  kuralı tek tek inceleyip uzman onaylayana kadar hiçbir hesapta
  kullanılmıyordu: form "Kriter doğrulaması bekleniyor" diye CRM'e düşüyor,
  satışçı adaya bir gün, bazen bir hafta ön puan söyleyemiyordu.

  Artık:
    - 'on_hesap' sonuç durumu: form, aynı temel alanın PDF'ten çıkarılmış
      resmî TASLAK setiyle (kaynak_sha256 dolu) ya da başka dönemin onaylı
      setiyle hesaplanır. Hangi kuralın kaynak ve şema denetiminden geçtiği,
      hangisinin "İnceleme gerekli" olduğu sonucun içinde (on_puan.hesap);
      bu ayrımı uygulama sunucusu yapar (lib/docentlik/on-hesap.ts), çünkü
      sayının alıntıda yazıyla geçmesi denetimi yalnızca orada.
    - Uzman seti onaylayınca 'on_hesap' → 'dogrulandi' geçişi açık (aynı
      beyan, aynı alan + dönemin onaylı seti). Geçişi yapan işlev
      docentlik_onayli_setle_puanla; artık atanmış kriter onay uzmanı da
      çağırabilir (onayı veren kişi odur; eskiden yalnızca owner/admin/manager).
    - Ön hesaplama müşteriye giden rapora girmez: rapor yalnızca
      'dogrulandi' ve 'demo' sonucunu okur (lib/docentlik/rapor-verisi.ts).
*/

-- 1. Sonuç durumu ------------------------------------------------------------------
alter table public.docentlik_formlari
  drop constraint if exists docentlik_formlari_kriter_check,
  add constraint docentlik_formlari_kriter_check check (
    kriter_durumu is null or kriter_durumu = any (array['dogrulandi', 'demo', 'on_hesap', 'bekleniyor'])),
  drop constraint if exists docentlik_formlari_teslim_check,
  add constraint docentlik_formlari_teslim_check check (
    (teslim_at is null and teslim is null and on_puan is null and kriter_durumu is null)
    or (teslim_at is not null and teslim is not null and kriter_durumu is not null
        and ((kriter_durumu in ('dogrulandi', 'demo', 'on_hesap') and kriter_set_id is not null and on_puan is not null)
             or (kriter_durumu = 'bekleniyor' and kriter_set_id is null and on_puan is null))));

/*
  Ön hesaplamada kullanılabilecek set: aynı kurum + temel alan, resmî ve
    - PDF'ten çıkarılmış taslak (kaynak_sha256 dolu), dönemi ne olursa olsun, ya da
    - başka dönemin onaylı seti.
  Dönem eşleşmesi burada ŞART DEĞİL: eşleşmeyen dönem sonucu engellemez,
  "İnceleme gerekli" yazdırır (uygulama). Elle girilmiş eski taslaklar
  (kaynak_sha256 yok) ve demo setler ön hesaplamaya girmez.
*/
create or replace function private.arvo_docentlik_on_hesap_seti_mi(p_set public.docentlik_kriter_setleri, p_organization uuid, p_temel_alan text, p_donem text)
returns boolean
language sql
stable
set search_path to ''
as $function$
  select p_set.id is not null
     and p_set.organization_id = p_organization
     and p_set.tur = 'resmi'
     and p_set.temel_alan = btrim(p_temel_alan)
     and ((p_set.durum = 'taslak' and p_set.kaynak_sha256 is not null)
          or (p_set.durum = 'dogrulandi' and p_set.donem <> p_donem));
$function$;
revoke all on function private.arvo_docentlik_on_hesap_seti_mi(public.docentlik_kriter_setleri, uuid, text, text) from public, anon, authenticated;

-- 2. Teslim (gövde 20261213213533 ile aynı; 'on_hesap' dalı eklendi) -------------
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
    where id = p_kriter_set and organization_id = f.organization_id;
    if s.id is not null and s.temel_alan = btrim(p_temel_alan) and s.donem = p_donem
       and s.tur = 'resmi' and s.durum = 'dogrulandi' then
      v_durum := 'dogrulandi';
    elsif s.id is not null and s.temel_alan = btrim(p_temel_alan) and s.donem = p_donem
          and s.tur = 'demo' and s.durum = 'taslak' and f.deneme then
      v_durum := 'demo';
    elsif private.arvo_docentlik_on_hesap_seti_mi(s, f.organization_id, p_temel_alan, p_donem) then
      v_durum := 'on_hesap';
    else
      raise exception 'Kriter seti bu alan ve dönem için doğrulanmış değil.' using errcode = 'check_violation';
    end if;
    if p_on_puan is null or jsonb_typeof(p_on_puan) <> 'object'
       or (p_on_puan->'kriter'->>'id') is distinct from s.id::text
       or (v_durum = 'on_hesap' and jsonb_typeof(p_on_puan->'hesap') is distinct from 'object') then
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
           when 'on_hesap' then ' · ön hesaplama hazır, PDF ile kontrol edin'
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

-- 3. Koruma (gövde 20261214095849 ile aynı; geçişe 'on_hesap' kaynağı eklendi) ---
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
    if not (old.kriter_durumu in ('bekleniyor', 'on_hesap') and new.kriter_durumu = 'dogrulandi'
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
  4. Onaylı setle puanla (gövde 20261214095849 ile aynı). İki değişiklik:
    - 'on_hesap' sonucu da onaylı setle yeniden puanlanır (→ 'dogrulandi').
    - Kişi denetimi: kurumun owner/admin/manager üyesi YA DA atanmış kriter
      onay uzmanı. Seti onaylayan uzman, onayın hemen ardından aynı alan +
      dönemin ön hesaplamalarını doğrulatır; eskiden uzman 'employee'
      rolündeyse bu çağrı reddedilirdi.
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
                   and (m.role::text in ('owner', 'admin', 'manager')
                        or exists (select 1 from public.docentlik_kriter_uzmanlari u
                                   where u.organization_id = f.organization_id and u.user_id = p_user))) then
    raise exception 'Formu yalnızca yetkili uzman puanlayabilir.' using errcode = '42501';
  end if;
  if f.teslim_at is null or f.kriter_durumu is null or f.kriter_durumu not in ('bekleniyor', 'on_hesap') then
    raise exception 'Yalnızca kriter doğrulaması bekleyen ya da ön hesaplanmış teslim puanlanır.' using errcode = 'check_violation';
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
