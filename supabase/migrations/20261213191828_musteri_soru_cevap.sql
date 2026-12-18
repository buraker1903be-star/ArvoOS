-- musteri_soru_cevap
--
-- SATIŞTAN OPERASYONA SORU-CEVAP DEVRİ (13.12.2026).
--
-- Eskiden imzalı sözleşmeden sonra müşteriye sorulacak şeyler ("verileriniz
-- hazır mı?", "sunum tarihiniz ne zaman?") WhatsApp'ta ya da telefonda
-- soruluyordu; cevap satışçının kafasında kalıyor, devir notuna elle
-- yazılıyor, devirden sonra gelen cevap operasyona hiç ulaşmıyordu.
--
-- Bu migration:
--   1. musteri_soru_sablonlari: kurumun (isteğe bağlı olarak hizmete özel)
--      soru şablonları. Tür: tarih / secenek / kisa_metin.
--   2. musteri_sorulari: sözleşmeye gönderilen soruların ANLIK GÖRÜNTÜSÜ ve
--      müşterinin cevabı. Şablon sonradan değişse de gönderilen soru
--      değişmez (devir yanıtlarıyla aynı ilke).
--      durum: bekliyor / yanitlandi / belli_degil. "Henüz belli değil" boş
--      yanıttan AYRI bir durumdur: müşteri soruyu gördü ve bilmediğini
--      söyledi; sonra gerçek cevabı verebilir.
--   3. public.musteri_sorusu_gonder: panelden soru gönderme. İmzalı
--      sözleşme şart. İş açılmadan önce satış (talebin temsilcisi ya da
--      owner/admin/manager), iş açıldıktan sonra operasyon (işi yürüten,
--      arvo_can_access_workflow — takip eden satışçı değil).
--   4. public.arvo_tracking_sorular / arvo_tracking_soru_yanitla: takip
--      kodu kapısından (service_role) müşterinin okuması ve cevabı. Cevap
--      gelince satış sorumlusuna, iş açıldıysa operasyon sorumlusuna da
--      bildirim düşer (geç cevap).
--
-- Tablolara istemciden YAZMA yok: yalnızca SELECT (RLS) ve definer
-- işlevler. Durum sütunu müşterinin beyanı; personelin API'den "yanıtlandı"
-- yazabilmesi kaydı anlamsızlaştırırdı.

-- 1. Şablonlar -----------------------------------------------------------------
create table if not exists public.musteri_soru_sablonlari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  hizmet_adi text,
  soru text not null,
  tur text not null,
  secenekler text[] not null default '{}',
  sira integer not null default 0,
  aktif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint musteri_soru_sablonlari_hizmet_check check (hizmet_adi is null or char_length(hizmet_adi) between 2 and 120),
  constraint musteri_soru_sablonlari_soru_check check (char_length(soru) between 3 and 300),
  constraint musteri_soru_sablonlari_tur_check check (tur = any (array['tarih', 'secenek', 'kisa_metin'])),
  constraint musteri_soru_sablonlari_secenek_check check (
    cardinality(secenekler) <= 12 and array_position(secenekler, null) is null
    and (tur <> 'secenek' or cardinality(secenekler) >= 2)),
  constraint musteri_soru_sablonlari_sira_check check (sira >= 0)
);

create index if not exists musteri_soru_sablonlari_kurum_idx
  on public.musteri_soru_sablonlari (organization_id, sira);

alter table public.musteri_soru_sablonlari enable row level security;

-- Hizmet alanlarıyla aynı kural (20261212235711): kurum üyesi okur, owner/admin yazar.
drop policy if exists members_read_soru_sablonlari on public.musteri_soru_sablonlari;
create policy members_read_soru_sablonlari on public.musteri_soru_sablonlari
  for select to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = musteri_soru_sablonlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active));

drop policy if exists admins_manage_soru_sablonlari on public.musteri_soru_sablonlari;
create policy admins_manage_soru_sablonlari on public.musteri_soru_sablonlari
  for all to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = musteri_soru_sablonlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active
                   and m.role = any (array['owner'::public.membership_role, 'admin'::public.membership_role])))
  with check (exists (select 1 from public.organization_memberships m
                 where m.organization_id = musteri_soru_sablonlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active
                   and m.role = any (array['owner'::public.membership_role, 'admin'::public.membership_role])));

revoke all on table public.musteri_soru_sablonlari from public, anon, authenticated;
grant select, insert, update, delete on table public.musteri_soru_sablonlari to authenticated;
grant all on table public.musteri_soru_sablonlari to service_role;

-- 2. Gönderilen sorular ----------------------------------------------------------
create table if not exists public.musteri_sorulari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  -- Kaskat: soru yalnızca İMZALI sözleşmeye gönderilir ve imzalı sözleşme
  -- silinemiyor (arvo_guard_contract_signature + silme engeli); kaskat
  -- yalnızca kurum silindiğinde işler.
  contract_id uuid not null references public.crm_contracts(id) on delete cascade,
  opportunity_id uuid not null references public.crm_opportunities(id) on delete cascade,
  kaynak text not null,
  soran_user_id uuid references auth.users(id) on delete set null,
  soran_ad text,
  sablon_id uuid references public.musteri_soru_sablonlari(id) on delete set null,
  soru text not null,
  tur text not null,
  secenekler text[] not null default '{}',
  durum text not null default 'bekliyor',
  cevap text,
  yanit_at timestamptz,
  created_at timestamptz not null default now(),
  constraint musteri_sorulari_kaynak_check check (kaynak = any (array['satis', 'operasyon'])),
  constraint musteri_sorulari_soru_check check (char_length(soru) between 3 and 300),
  constraint musteri_sorulari_tur_check check (tur = any (array['tarih', 'secenek', 'kisa_metin'])),
  constraint musteri_sorulari_secenek_check check (
    cardinality(secenekler) <= 12 and array_position(secenekler, null) is null
    and (tur <> 'secenek' or cardinality(secenekler) >= 2)),
  constraint musteri_sorulari_durum_check check (durum = any (array['bekliyor', 'yanitlandi', 'belli_degil'])),
  -- Durum ile cevap birbirini tutmalı: "yanıtlandı" boş olamaz, "bekliyor" cevap taşımaz.
  constraint musteri_sorulari_cevap_check check (
    (durum = 'bekliyor' and cevap is null and yanit_at is null)
    or (durum = 'belli_degil' and cevap is null and yanit_at is not null)
    or (durum = 'yanitlandi' and cevap is not null and char_length(cevap) between 1 and 500 and yanit_at is not null))
);

create index if not exists musteri_sorulari_sozlesme_idx
  on public.musteri_sorulari (organization_id, contract_id, created_at);

alter table public.musteri_sorulari enable row level security;

/*
  Kim görür: talebi görebilen (satış temsilcisi, owner/admin/manager) ya da
  sözleşmenin işini yürüten. İkincisi için sözleşmeye bakmak gerekiyor ve
  operasyon personeli sözleşme satırını RLS'te göremeyebilir; o yüzden
  definer yardımcı.
*/
create or replace function private.arvo_musteri_sorusu_gorebilir(p_contract uuid, p_opportunity uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select private.arvo_can_access_opportunity(p_opportunity)
      or exists (select 1 from public.crm_contracts c
                 where c.id = p_contract and c.workflow_id is not null
                   and private.arvo_can_access_workflow(c.workflow_id))
$function$;
revoke all on function private.arvo_musteri_sorusu_gorebilir(uuid, uuid) from public, anon;
grant execute on function private.arvo_musteri_sorusu_gorebilir(uuid, uuid) to authenticated, service_role;

drop policy if exists members_read_musteri_sorulari on public.musteri_sorulari;
create policy members_read_musteri_sorulari on public.musteri_sorulari
  for select to authenticated
  using (private.arvo_musteri_sorusu_gorebilir(contract_id, opportunity_id));

revoke all on table public.musteri_sorulari from public, anon, authenticated;
grant select on table public.musteri_sorulari to authenticated;
grant all on table public.musteri_sorulari to service_role;

-- 3. Panelden soru gönderme -----------------------------------------------------
/*
  p_sorular: [{ "soru": "...", "tur": "tarih|secenek|kisa_metin",
                "secenekler": ["..."], "sablon_id": "<uuid>|null" }, …]
  Aynı sözleşmede aynı metinle hâlâ BEKLEYEN bir soru varsa yeniden
  eklenmez: çift tıklama ve "yeniden dene" ikinci kopya üretmesin.
  Dönen değer: eklenen soru sayısı.
*/
create or replace function public.musteri_sorusu_gonder(p_contract uuid, p_sorular jsonb)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  con public.crm_contracts%rowtype;
  opp public.crm_opportunities%rowtype;
  v_kaynak text;
  v_ad text;
  oge jsonb;
  v_soru text;
  v_tur text;
  v_secenekler text[];
  v_sablon uuid;
  v_eklenen integer := 0;
begin
  if v_uid is null then
    raise exception 'Oturum gerekli.' using errcode = 'insufficient_privilege';
  end if;
  select * into con from public.crm_contracts where id = p_contract for update;
  if con.id is null or not exists (select 1 from public.organization_memberships m
                 where m.organization_id = con.organization_id and m.user_id = v_uid and m.is_active) then
    raise exception 'Sözleşme bulunamadı.' using errcode = 'P0002';
  end if;
  if con.status not in ('signed', 'completed') then
    raise exception 'Müşteriye soru yalnızca imzalı sözleşmeden gönderilir.' using errcode = 'check_violation';
  end if;
  select * into opp from public.crm_opportunities where id = con.opportunity_id;

  if con.workflow_id is null then
    v_kaynak := 'satis';
    if not (select private.arvo_is_privileged_member(con.organization_id))
       and not exists (select 1 from public.hr_employees e
                       where e.id = opp.assigned_employee_id and e.user_id = v_uid
                         and e.organization_id = con.organization_id) then
      raise exception 'Bu sözleşmeden müşteriye soru gönderme yetkiniz yok.' using errcode = 'insufficient_privilege';
    end if;
  else
    -- İş açıldıktan sonra soruyu işi YÜRÜTEN sorar; takip eden satışçı yalnızca okur (20261208151500).
    v_kaynak := 'operasyon';
    if not (select private.arvo_can_access_workflow(con.workflow_id)) then
      raise exception 'Bu işten müşteriye soru gönderme yetkiniz yok.' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if jsonb_typeof(p_sorular) is distinct from 'array' or jsonb_array_length(p_sorular) = 0 then
    raise exception 'En az bir soru seçin ya da yazın.' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_sorular) > 20 then
    raise exception 'Tek seferde en çok 20 soru gönderilebilir.' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.musteri_sorulari q where q.contract_id = con.id) + jsonb_array_length(p_sorular) > 60 then
    raise exception 'Bu sözleşmede en çok 60 soru olabilir.' using errcode = 'check_violation';
  end if;

  select coalesce(nullif(btrim(e.full_name), ''), 'Ekip') into v_ad
  from public.hr_employees e where e.organization_id = con.organization_id and e.user_id = v_uid limit 1;

  for oge in select * from jsonb_array_elements(p_sorular) loop
    v_soru := btrim(coalesce(oge->>'soru', ''));
    v_tur := coalesce(oge->>'tur', '');
    if char_length(v_soru) < 3 or char_length(v_soru) > 300 then
      raise exception 'Soru 3–300 karakter olmalı.' using errcode = 'check_violation';
    end if;
    if v_tur not in ('tarih', 'secenek', 'kisa_metin') then
      raise exception 'Geçersiz soru türü: %', v_soru using errcode = 'check_violation';
    end if;
    select coalesce(array_agg(btrim(s)) filter (where btrim(s) <> ''), '{}') into v_secenekler
    from jsonb_array_elements_text(case when jsonb_typeof(oge->'secenekler') = 'array' then oge->'secenekler' else '[]'::jsonb end) s;
    if v_tur <> 'secenek' then
      v_secenekler := '{}';
    elsif cardinality(v_secenekler) < 2 or cardinality(v_secenekler) > 12 then
      raise exception '"%": seçenekli soruda 2–12 seçenek olmalı.', v_soru using errcode = 'check_violation';
    end if;
    v_sablon := null;
    if nullif(oge->>'sablon_id', '') is not null then
      select t.id into v_sablon from public.musteri_soru_sablonlari t
      where t.id = (oge->>'sablon_id')::uuid and t.organization_id = con.organization_id;
    end if;
    if exists (select 1 from public.musteri_sorulari q
               where q.contract_id = con.id and q.durum = 'bekliyor' and lower(q.soru) = lower(v_soru)) then
      continue;
    end if;
    insert into public.musteri_sorulari
      (organization_id, contract_id, opportunity_id, kaynak, soran_user_id, soran_ad, sablon_id, soru, tur, secenekler)
    values (con.organization_id, con.id, con.opportunity_id, v_kaynak, v_uid, v_ad, v_sablon, v_soru, v_tur, v_secenekler);
    v_eklenen := v_eklenen + 1;
  end loop;
  return v_eklenen;
end;
$function$;
revoke all on function public.musteri_sorusu_gonder(uuid, jsonb) from public, anon;
grant execute on function public.musteri_sorusu_gonder(uuid, jsonb) to authenticated, service_role;

-- 4. Takip kodu kapısı (yalnızca service_role; lib/tracking-access.ts) ----------
create or replace function public.arvo_tracking_sorular(p_tracking_code text)
returns table(id uuid, soru text, tur text, secenekler text[], durum text, cevap text, yanit_at timestamptz, created_at timestamptz)
language sql
stable
security definer
set search_path to ''
as $function$
  select q.id, q.soru, q.tur, q.secenekler, q.durum, q.cevap, q.yanit_at, q.created_at
  from public.crm_contracts c
  join public.musteri_sorulari q on q.contract_id = c.id
  where upper(c.tracking_code) = upper(regexp_replace(btrim(coalesce(p_tracking_code, '')), '[^A-Za-z0-9]', '', 'g'))
    and char_length(coalesce(c.tracking_code, '')) >= 6
    and private.arvo_contract_tracking_open(c.status, c.tracking_open_before_signature)
  order by q.created_at, q.id
$function$;
revoke all on function public.arvo_tracking_sorular(text) from public, anon, authenticated;
grant execute on function public.arvo_tracking_sorular(text) to service_role;

/*
  Müşterinin cevabı. "Yanıtlandı" kesindir (yeniden yazılamaz); "Henüz
  belli değil" sonradan gerçek cevapla değiştirilebilir. Dönen durum
  'yanitlandi' / 'belli_degil'; soru bu koda ait değilse ya da zaten
  yanıtlanmışsa hata.
*/
create or replace function public.arvo_tracking_soru_yanitla(p_tracking_code text, p_soru uuid, p_cevap text, p_belli_degil boolean)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  c public.crm_contracts%rowtype;
  q public.musteri_sorulari%rowtype;
  v_cevap text := nullif(btrim(coalesce(p_cevap, '')), '');
  v_durum text;
  v_musteri text;
  v_satis_uid uuid;
  v_operasyon_uid uuid;
begin
  select * into c from public.crm_contracts x
  where upper(x.tracking_code) = upper(regexp_replace(btrim(coalesce(p_tracking_code, '')), '[^A-Za-z0-9]', '', 'g'))
    and char_length(coalesce(x.tracking_code, '')) >= 6
    and private.arvo_contract_tracking_open(x.status, x.tracking_open_before_signature)
  limit 1;
  if c.id is null then
    raise exception 'Takip kodu geçersiz.' using errcode = 'P0002';
  end if;
  select * into q from public.musteri_sorulari where id = p_soru and contract_id = c.id for update;
  if q.id is null then
    raise exception 'Soru bulunamadı.' using errcode = 'P0002';
  end if;
  if q.durum = 'yanitlandi' then
    raise exception 'Bu soru zaten yanıtlandı.' using errcode = 'check_violation';
  end if;

  if coalesce(p_belli_degil, false) then
    if q.durum = 'belli_degil' then
      return 'belli_degil';
    end if;
    v_durum := 'belli_degil';
    v_cevap := null;
  else
    if v_cevap is null then
      raise exception 'Cevap boş olamaz.' using errcode = 'check_violation';
    end if;
    if char_length(v_cevap) > 500 then
      raise exception 'Cevap en çok 500 karakter olabilir.' using errcode = 'check_violation';
    end if;
    if q.tur = 'tarih' then
      if v_cevap !~ '^\d{4}-\d{2}-\d{2}$' then
        raise exception 'Geçerli bir tarih seçin.' using errcode = 'check_violation';
      end if;
      perform v_cevap::date;
    elsif q.tur = 'secenek' and not (v_cevap = any (q.secenekler)) then
      raise exception 'Seçeneklerden birini işaretleyin.' using errcode = 'check_violation';
    end if;
    v_durum := 'yanitlandi';
  end if;

  update public.musteri_sorulari
     set durum = v_durum, cevap = v_cevap, yanit_at = now()
   where id = q.id;

  select o.customer_name into v_musteri from public.crm_opportunities o where o.id = c.opportunity_id;
  select e.user_id into v_satis_uid
  from public.crm_opportunities o join public.hr_employees e on e.id = o.assigned_employee_id and e.organization_id = o.organization_id
  where o.id = c.opportunity_id;
  if c.workflow_id is not null then
    select e.user_id into v_operasyon_uid
    from public.operation_workflows w join public.hr_employees e on e.id = w.assigned_employee_id and e.organization_id = w.organization_id
    where w.id = c.workflow_id;
  end if;

  /*
    Satış sorumlusu her cevapta; iş açıldıysa operasyon sorumlusu da
    (geç cevap işe yansır). Aynı kişi ikisiyse tek bildirim, operasyon
    adresiyle.
  */
  if v_satis_uid is not null and v_satis_uid is distinct from v_operasyon_uid then
    insert into public.notifications (organization_id, user_id, audience, category, title, message, action_url, metadata)
    values (c.organization_id, v_satis_uid, 'organization', 'musteri_soru_yaniti',
      case v_durum when 'yanitlandi' then 'Müşteri soruyu yanıtladı' else 'Müşteri: henüz belli değil' end,
      coalesce(v_musteri, 'Müşteri') || ' · ' || q.soru,
      '/panel/crm/contracts/' || c.id::text,
      jsonb_build_object('contract_id', c.id, 'soru_id', q.id, 'durum', v_durum));
  end if;
  if v_operasyon_uid is not null then
    insert into public.notifications (organization_id, user_id, audience, category, title, message, action_url, metadata)
    values (c.organization_id, v_operasyon_uid, 'organization', 'musteri_soru_yaniti',
      case v_durum when 'yanitlandi' then 'Müşteri soruyu yanıtladı' else 'Müşteri: henüz belli değil' end,
      coalesce(v_musteri, 'Müşteri') || ' · ' || q.soru,
      '/panel/operations/' || c.workflow_id::text,
      jsonb_build_object('contract_id', c.id, 'workflow_id', c.workflow_id, 'soru_id', q.id, 'durum', v_durum));
  end if;
  return v_durum;
end;
$function$;
revoke all on function public.arvo_tracking_soru_yanitla(text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.arvo_tracking_soru_yanitla(text, uuid, text, boolean) to service_role;
