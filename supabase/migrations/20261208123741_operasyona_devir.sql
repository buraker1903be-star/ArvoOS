-- Satıştan operasyona KONTROLLÜ DEVİR (08.12.2026).
--
-- Eskiden sözleşme imzalanınca iş akışı imza işlevinde (sign_crm_contract)
-- hemen açılıyor ve Operasyon'un İşler listesine düşüyordu: sorumlusuz,
-- öncelik "normal", satış ekibinin operasyona söyleyeceği hiçbir şey
-- (etik kurul süreci kimde, sunum ne zaman) kayda geçmeden. Artık:
--
--   1. İmza: sözleşme "signed", ödeme planı/cari/fatura eskisi gibi; İŞ YOK.
--      Sözleşme "İmzalandı · operasyona devir bekliyor" (liste grubu
--      'imzali', crm_sozlesme_liste zaten böyle ayırıyordu).
--   2. Satış temsilcisi ya da yönetici "Operasyona aktar" çekmecesinde
--      operasyon sorumlusunu, önceliği, kurumun devir formu alanlarını ve
--      devir notunu doldurur; public.operasyona_devret işi, devir kaydını
--      ve sözleşme bağını TEK işlemde yazar.
--
-- Kurumun devir formu: operasyon_devir_alanlari (Ayarlar → Operasyon →
-- Devir formu; owner/admin yönetir). İlk sürümde üç tür: onay kutusu,
-- tarih-saat, kısa metin.
--
-- Devir kaydı (operasyon_devirleri) DEĞİŞMEZ ve yanıtları ANLIK GÖRÜNTÜ
-- olarak taşır (etiket, tür, zorunluluk, değer): form sonradan
-- düzenlenince (etiket değişir, alan silinir) geçmiş devrin anlamı
-- değişmesin. Alan kimliği yalnızca iz için saklanır.
--
-- Çift tıklama / yeniden deneme: işlev sözleşme satırını kilitler
-- (for update) ve iş zaten bağlıysa AYNI işin kimliğini döndürür;
-- operation_workflows (contract_id) ve operasyon_devirleri (contract_id)
-- benzersiz. İkinci iş oluşamaz.
--
-- Önceden açılmış işler (contract.workflow_id dolu) olduğu gibi kalır:
-- devir kaydı yoktur, İş Bilgileri'nde "Operasyona devir" bölümü çıkmaz.
--
-- İmza sonrası ikinci otomatik yol: fırsat 'won' olunca
-- private.process_won_crm_opportunity iş + açık fatura üretiyordu (imzalı
-- sözleşmenin işi varsa atlıyordu). İmza artık iş açmadığı için tetikleyici
-- imzalı sözleşmesi olan fırsatı da atlıyor; yoksa devir formu atlanırdı.

create table if not exists public.operasyon_devir_alanlari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  etiket text not null check (char_length(btrim(etiket)) between 2 and 160),
  tur text not null check (tur in ('onay', 'tarih_saat', 'kisa_metin')),
  zorunlu boolean not null default false,
  sira integer not null default 0,
  aktif boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists operasyon_devir_alanlari_kurum on public.operasyon_devir_alanlari (organization_id, sira);
alter table public.operasyon_devir_alanlari enable row level security;

-- Formu herkes okur (çekmeceyi açan satış temsilcisi dahil); yalnızca
-- owner/admin değiştirir (adım şablonlarıyla aynı kural).
drop policy if exists uyeler_devir_alanlarini_okur on public.operasyon_devir_alanlari;
create policy uyeler_devir_alanlarini_okur on public.operasyon_devir_alanlari for select to authenticated
  using (exists (select 1 from public.organization_memberships m
                 where m.organization_id = operasyon_devir_alanlari.organization_id
                   and m.user_id = (select auth.uid()) and m.is_active));
drop policy if exists yoneticiler_devir_alanlarini_yonetir on public.operasyon_devir_alanlari;
create policy yoneticiler_devir_alanlarini_yonetir on public.operasyon_devir_alanlari for all to authenticated
  using ((select private.arvo_is_org_admin(organization_id)))
  with check ((select private.arvo_is_org_admin(organization_id)));

create table if not exists public.operasyon_devirleri (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  contract_id uuid not null unique references public.crm_contracts(id) on delete cascade,
  workflow_id uuid not null unique references public.operation_workflows(id) on delete cascade,
  devreden_user_id uuid,
  devreden_ad text,
  sorumlu_employee_id uuid references public.hr_employees(id) on delete set null,
  oncelik text not null check (oncelik in ('low', 'normal', 'high', 'urgent')),
  devir_notu text check (devir_notu is null or char_length(devir_notu) <= 4000),
  yanitlar jsonb not null default '[]'::jsonb check (jsonb_typeof(yanitlar) = 'array'),
  created_at timestamptz not null default now()
);
create index if not exists operasyon_devirleri_kurum on public.operasyon_devirleri (organization_id, created_at desc);
alter table public.operasyon_devirleri enable row level security;

-- Okuma: işi görebilen (operasyon sorumlusu, ek sorumlu, RLS'in tanıdığı
-- herkes) ve kurumun yöneticileri. Yazma politikası YOK: kayıt yalnızca
-- operasyona_devret ile doğar ve değiştirilmez.
drop policy if exists devri_isi_gorebilen_okur on public.operasyon_devirleri;
create policy devri_isi_gorebilen_okur on public.operasyon_devirleri for select to authenticated
  using ((select private.arvo_is_privileged_member(organization_id))
         or (select private.arvo_can_access_workflow(workflow_id)));

-- Tablo hakları açıkça (Supabase varsayılanı anon'a da TRUNCATE/TRIGGER
-- veriyor; tests/db/fazla-tablo-yetkileri bunu yakalıyor). Devir kaydına
-- istemciden yalnızca okuma: yazma security definer işlevin işi.
revoke all on table public.operasyon_devir_alanlari from public, anon, authenticated;
grant select, insert, update, delete on table public.operasyon_devir_alanlari to authenticated;
grant all on table public.operasyon_devir_alanlari to service_role;
revoke all on table public.operasyon_devirleri from public, anon, authenticated;
grant select on table public.operasyon_devirleri to authenticated;
grant all on table public.operasyon_devirleri to service_role;

create or replace function public.operasyona_devret(
  p_contract uuid, p_sorumlu uuid, p_oncelik text, p_not text, p_yanitlar jsonb
) returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  con public.crm_contracts%rowtype;
  opp public.crm_opportunities%rowtype;
  alan record;
  ham text;
  deger jsonb;
  anlik jsonb := '[]'::jsonb;
  eksik text[] := '{}';
  yeni_is uuid;
  ad text;
begin
  if v_uid is null then
    raise exception 'Oturum gerekli.' using errcode = 'insufficient_privilege';
  end if;

  select * into con from public.crm_contracts where id = p_contract for update;
  if con.id is null then
    raise exception 'Sözleşme bulunamadı.' using errcode = 'P0002';
  end if;

  if not exists (select 1 from public.organization_memberships m
                 where m.organization_id = con.organization_id and m.user_id = v_uid and m.is_active) then
    raise exception 'Sözleşme bulunamadı.' using errcode = 'P0002';
  end if;

  select * into opp from public.crm_opportunities where id = con.opportunity_id;

  -- Yetki: kurum yöneticileri (owner/admin/manager) ya da talebin satış temsilcisi.
  if not (select private.arvo_is_privileged_member(con.organization_id))
     and not exists (select 1 from public.hr_employees e
                     where e.id = opp.assigned_employee_id and e.user_id = v_uid
                       and e.organization_id = con.organization_id) then
    raise exception 'Bu sözleşmeyi operasyona aktarma yetkiniz yok.' using errcode = 'insufficient_privilege';
  end if;

  -- Yeniden deneme / çift tıklama: iş zaten açıldıysa aynısını döndür.
  if con.workflow_id is not null then
    return con.workflow_id;
  end if;

  if con.status <> 'signed' then
    raise exception 'Yalnızca imzalı sözleşme operasyona aktarılır.' using errcode = 'check_violation';
  end if;

  if p_oncelik is null or p_oncelik not in ('low', 'normal', 'high', 'urgent') then
    raise exception 'Geçersiz öncelik.' using errcode = 'check_violation';
  end if;

  if p_sorumlu is not null and not exists (
    select 1 from public.hr_employees e
    where e.id = p_sorumlu and e.organization_id = con.organization_id and e.employment_status = 'active') then
    raise exception 'Operasyon sorumlusu bu kurumun aktif personeli değil.' using errcode = 'check_violation';
  end if;

  if p_not is not null and char_length(p_not) > 4000 then
    raise exception 'Devir notu en çok 4000 karakter olabilir.' using errcode = 'check_violation';
  end if;

  -- Yanıtlar: { "<alan kimliği>": değer }. Kurumun GÜNCEL aktif alanları
  -- sırasıyla okunur, zorunluluk burada (sunucuda) denetlenir.
  for alan in
    select a.id, a.etiket, a.tur, a.zorunlu
    from public.operasyon_devir_alanlari a
    where a.organization_id = con.organization_id and a.aktif
    order by a.sira, a.created_at
  loop
    ham := nullif(btrim(coalesce(p_yanitlar ->> alan.id::text, '')), '');
    if alan.tur = 'onay' then
      deger := to_jsonb(coalesce(ham, 'false') in ('true', 'on', '1'));
      if alan.zorunlu and deger = 'false'::jsonb then eksik := eksik || alan.etiket; end if;
    elsif alan.tur = 'tarih_saat' then
      if ham is null then
        deger := 'null'::jsonb;
        if alan.zorunlu then eksik := eksik || alan.etiket; end if;
      else
        begin
          -- Formdan yerel saat gelir (datetime-local, "2026-12-20T14:30"):
          -- Türkiye saati olarak, saat dilimi eklenmeden saklanır.
          deger := to_jsonb(to_char(ham::timestamp, 'YYYY-MM-DD"T"HH24:MI'));
        exception when others then
          raise exception 'Geçersiz tarih-saat: %', alan.etiket using errcode = 'check_violation';
        end;
      end if;
    else
      if ham is not null and char_length(ham) > 300 then
        raise exception '% en çok 300 karakter olabilir.', alan.etiket using errcode = 'check_violation';
      end if;
      deger := coalesce(to_jsonb(ham), 'null'::jsonb);
      if alan.zorunlu and ham is null then eksik := eksik || alan.etiket; end if;
    end if;
    anlik := anlik || jsonb_build_array(jsonb_build_object(
      'alan_id', alan.id, 'etiket', alan.etiket, 'tur', alan.tur, 'zorunlu', alan.zorunlu, 'deger', deger));
  end loop;

  if array_length(eksik, 1) > 0 then
    raise exception 'Zorunlu alanlar eksik: %', array_to_string(eksik, ', ') using errcode = 'check_violation';
  end if;

  insert into public.operation_workflows(
    organization_id, contract_id, title, customer_name, description,
    status, priority, start_date, due_date, created_by, assigned_employee_id
  ) values (
    con.organization_id, con.id, con.title, opp.customer_name, con.scope,
    'planned', p_oncelik, coalesce(con.start_date, current_date),
    con.due_date, v_uid, p_sorumlu
  )
  on conflict (contract_id) where contract_id is not null do nothing
  returning id into yeni_is;

  if yeni_is is null then
    select w.id into yeni_is from public.operation_workflows w where w.contract_id = con.id;
  end if;

  -- Görevler çalışma türünün şablonundan (operation_workflows_seed_standard_steps);
  -- şablon yoksa imza işlevinin eskiden yazdığı dört varsayılan görev.
  if not exists (select 1 from public.operation_steps s where s.workflow_id = yeni_is) then
    insert into public.operation_steps(organization_id, workflow_id, title, sort_order) values
      (con.organization_id, yeni_is, 'Başlangıç ve kapsam kontrolü', 10),
      (con.organization_id, yeni_is, 'Üretim / hizmet çalışması', 20),
      (con.organization_id, yeni_is, 'Kalite kontrolü', 30),
      (con.organization_id, yeni_is, 'Müşteri teslimi', 40);
  end if;

  update public.crm_contracts set workflow_id = yeni_is, updated_at = now() where id = con.id;

  select coalesce(nullif(btrim(e.full_name), ''), u.email) into ad
  from auth.users u
  left join public.hr_employees e on e.user_id = u.id and e.organization_id = con.organization_id
  where u.id = v_uid
  limit 1;

  insert into public.operasyon_devirleri(
    organization_id, contract_id, workflow_id, devreden_user_id, devreden_ad,
    sorumlu_employee_id, oncelik, devir_notu, yanitlar
  ) values (
    con.organization_id, con.id, yeni_is, v_uid, ad,
    p_sorumlu, p_oncelik, nullif(btrim(coalesce(p_not, '')), ''), anlik
  )
  on conflict (contract_id) do nothing;

  return yeni_is;
end;
$function$;

revoke all on function public.operasyona_devret(uuid, uuid, text, text, jsonb) from public, anon;
grant execute on function public.operasyona_devret(uuid, uuid, text, text, jsonb) to authenticated, service_role;

-- Aşağıdaki üç gövde supabase/schema/canli-sema.sql'den alındı ve yalnızca
-- yorumlarda anlatılan yerlerde değişti.

CREATE OR REPLACE FUNCTION public.sign_crm_contract(public_token text, signer_name text, signer_ip text DEFAULT NULL::text, signer_user_agent text DEFAULT NULL::text)
 RETURNS TABLE(result_status text, workflow_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  con public.crm_contracts%rowtype;
  opp public.crm_opportunities%rowtype;
  proposal_schedule jsonb;
  org_slug text;
  template_key text;
  template_version text := '2.0';
  schedule_item jsonb;
  party uuid;
  plan uuid;
  invoice uuid;
  due_on date;
  installment_count integer := 0;
begin
  select * into con
  from public.crm_contracts
  where access_token_hash = encode(extensions.digest(public_token, 'sha256'), 'hex')
  for update;

  if con.id is null then
    raise exception 'invalid_token';
  end if;

  if con.workflow_id is not null then
    return query select
      case when con.status = 'signed' then 'signed' else 'workflow_exists' end,
      con.workflow_id;
    return;
  end if;

  if con.status = 'signed' then
    return query select 'signed', con.workflow_id;
    return;
  end if;

  -- Yalnızca taslak ve gönderilmiş sözleşme imzalanır. Eskiden durum hiç
  -- denetlenmiyordu: iptal edilmiş ya da reddedilmiş sözleşme eski
  -- bağlantıdan imzalanıp iş akışı, ödeme planı ve cari borç üretiyordu
  -- (kural yalnızca app/sozlesme/[token]/actions.ts içindeydi).
  if con.status not in ('draft', 'sent') then
    raise exception 'contract_closed';
  end if;

  if length(trim(coalesce(signer_name, ''))) < 2 then
    raise exception 'invalid_signer';
  end if;

  select * into opp
  from public.crm_opportunities
  where id = con.opportunity_id;

  select slug into org_slug
  from public.organizations
  where id = con.organization_id;

  template_key := case
    when regexp_replace(lower(coalesce(org_slug, '')), '[^a-z0-9]', '', 'g') like '%akademikmerkez%'
      then 'akademikmerkez_academic'
    else 'arvoos_general'
  end;

  select coalesce(payment_schedule, '[]'::jsonb)
  into proposal_schedule
  from public.crm_proposals
  where id = con.proposal_id;

  /*
    Müşterinin carisi: önce TELEFON (son 10 hane), sonra AD. Eskiden
    yalnızca birebir ad (lower(name) = lower(...)) aranıyordu: "EMİNE
    ÇETİN" ile "Emine Çetin" farklı sayılıyor ve aynı müşteriye ikinci
    bir cari açılıyordu (borç iki kayda bölünüyordu); aynı adı taşıyan
    iki farklı kişi de tek cariye düşüyordu. Ad karşılaştırması
    arvo_name_key ile: Türkçe harf ve büyük/küçük harf farkı gözetmez.
  */
  if length(private.arvo_phone_key(opp.contact_phone)) = 10 then
    select id into party
    from public.account_parties
    where organization_id = con.organization_id
      and is_active = true
      and private.arvo_phone_key(phone) = private.arvo_phone_key(opp.contact_phone)
    order by created_at
    limit 1;
  end if;
  if party is null and private.arvo_name_key(opp.customer_name) <> '' then
    select id into party
    from public.account_parties
    where organization_id = con.organization_id
      and is_active = true
      and private.arvo_name_key(name) = private.arvo_name_key(opp.customer_name)
    order by created_at
    limit 1;
  end if;

  if party is null then
    insert into public.account_parties(
      organization_id, party_type, name, email, phone, is_active, created_by
    ) values (
      con.organization_id, 'customer', opp.customer_name,
      opp.contact_email, opp.contact_phone, true, con.created_by
    ) returning id into party;
  end if;

  /*
    İŞ BURADA AÇILMIYOR (08.12.2026, operasyona kontrollü devir). Eskiden
    imza anında iş akışı (ve dört varsayılan görev) açılıyor, iş hemen
    Operasyon'un İşler listesine düşüyordu; satış ekibi işi kime, hangi
    öncelikle ve hangi bilgilerle teslim ettiğini söyleyemiyordu. İş artık
    public.operasyona_devret ile, devir formu onaylanınca açılıyor; o
    zamana kadar sözleşme "İmzalandı · operasyona devir bekliyor".
    Ödeme planı, cari borç, planlı gelir ve fatura taslağı imzada kalıyor:
    para kaydı imzayla doğar, işin kime verildiğine bağlı değil.
  */

  due_on := coalesce(con.due_date, current_date + 30);

  insert into public.payment_plans(
    organization_id, contract_id, party_id, total_amount,
    currency, status, created_by
  ) values (
    con.organization_id, con.id, party, con.amount,
    con.currency, 'active', con.created_by
  ) returning id into plan;

  if jsonb_typeof(proposal_schedule) = 'array'
     and jsonb_array_length(proposal_schedule) > 0 then
    for schedule_item in select value from jsonb_array_elements(proposal_schedule)
    loop
      installment_count := installment_count + 1;
      insert into public.payment_installments(
        organization_id, payment_plan_id, installment_no,
        due_date, amount, status
      ) values (
        con.organization_id,
        plan,
        coalesce(nullif(schedule_item->>'sequence', '')::integer, installment_count),
        coalesce(nullif(schedule_item->>'due_date', '')::date, due_on),
        greatest(0, coalesce(nullif(schedule_item->>'amount', '')::bigint, 0)),
        'pending'
      );
    end loop;
  end if;

  if installment_count = 0 then
    insert into public.payment_installments(
      organization_id, payment_plan_id, installment_no,
      due_date, amount, status
    ) values (
      con.organization_id, plan, 1, due_on, con.amount, 'pending'
    );
  end if;

  insert into public.account_entries(
    organization_id, party_id, entry_type, source_type,
    amount, currency, description, reference_no,
    transaction_date, due_date, created_by
  ) values (
    con.organization_id, party, 'debit', 'crm_contract',
    con.amount, con.currency, con.title, con.contract_no,
    current_date, due_on, con.created_by
  );

  /*
    PLANLI GELİR ARTIK TAKSİT BAŞINA ve taksite BAĞLI (24.10.2026).

    Önceden sözleşmenin TAMAMI için tek bir satır yazılıyordu; tahsilat
    ise TAKSİT tutarıyla eşleşme arıyordu. Üç taksitli bir sözleşmede
    tutarlar hiçbir zaman tutmuyor, kayıt asla 'paid' olmuyordu —
    üstelik eşleşmeyen `update` hata vermediği için sessizce. Canlıda
    27 kayıt bu yüzden "planlı"da takılı kaldı.

    Eşleştirme artık ad/tutar tahminiyle değil `payment_installment_id`
    ile; sıfır tutarlı taksit gelir satırı üretmiyor.
  */
  insert into public.finance_transactions(
    organization_id, transaction_type, status, title,
    counterparty, category, amount, currency,
    due_date, notes, created_by, party_id, payment_installment_id
  )
  select
    con.organization_id, 'income', 'planned', con.title,
    opp.customer_name, 'Sözleşme Tahsilatı', i.amount, con.currency,
    i.due_date,
    'Sözleşme ' || con.contract_no || ' · ' || i.installment_no || '. taksit',
    con.created_by, party, i.id
  from public.payment_installments i
  where i.payment_plan_id = plan and i.amount > 0;

  insert into public.billing_invoices(
    organization_id, provider, status, currency,
    subtotal, tax, total, due_at
  ) values (
    con.organization_id, 'manual', 'draft', con.currency,
    con.amount, 0, con.amount, due_on::timestamptz
  ) returning id into invoice;

  update public.crm_contracts c
  set status = 'signed',
      signed_name = trim(signer_name),
      signed_at = now(),
      signed_ip = nullif(left(trim(coalesce(signer_ip, '')), 120), ''),
      signed_user_agent = nullif(left(trim(coalesce(signer_user_agent, '')), 1000), ''),
      acceptance_recorded_at = now(),
      contract_template_key = template_key,
      contract_template_version = template_version,
      party_id = party,
      payment_plan_id = plan,
      invoice_id = invoice,
      updated_at = now()
  where c.id = con.id;

  update public.crm_opportunities o
  set stage = 'won', probability = 100, updated_at = now()
  where o.id = con.opportunity_id;

  return query select 'signed', null::uuid;
end
$function$
;

CREATE OR REPLACE FUNCTION private.arvo_guard_contract_signature()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status in ('signed', 'completed')
    or new.signed_at is not null
    or new.signed_name is not null
    or new.signed_signature_data is not null
    or new.acceptance_recorded_at is not null then
      raise exception 'Sözleşme imzalı olarak oluşturulamaz.'
        using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;

  -- İmza kanıtı yalnızca imza fonksiyonlarıyla yazılır.
  if new.signed_at             is distinct from old.signed_at
  or new.signed_name           is distinct from old.signed_name
  or new.signed_ip             is distinct from old.signed_ip
  or new.signed_user_agent     is distinct from old.signed_user_agent
  or new.signed_signature_data is distinct from old.signed_signature_data
  or new.signed_consents       is distinct from old.signed_consents
  or new.acceptance_recorded_at is distinct from old.acceptance_recorded_at
  or new.legal_text_version    is distinct from old.legal_text_version
  or new.issuer_snapshot       is distinct from old.issuer_snapshot
  then
    raise exception 'İmza bilgileri yalnızca müşteri imzasıyla değişir.'
      using errcode = 'insufficient_privilege';
  end if;

  /*
    İş sözleşmeye yalnızca operasyona devirle (public.operasyona_devret)
    bağlanır (08.12.2026). Eskiden imza işlevi bağlıyordu ve oturum
    jetonuyla workflow_id'yi doğrudan yazmak devir formunu atlatırdı.
    Bağı KALDIRMAK serbest: iş silinince (deleteWorkflow) sözleşme
    yeniden devir bekler.
  */
  if new.workflow_id is not null and new.workflow_id is distinct from old.workflow_id then
    raise exception 'İş sözleşmeye yalnızca operasyona devirle bağlanır.'
      using errcode = 'insufficient_privilege';
  end if;

  if new.status is distinct from old.status then
    if new.status = 'signed' then
      raise exception 'Sözleşme yalnızca müşteri imzasıyla imzalanır.'
        using errcode = 'insufficient_privilege';
    end if;

    if new.status = 'completed' then
      if not private.arvo_contract_workflow_completed(new.id, new.workflow_id) then
        raise exception 'Sözleşme, bağlı iş akışı tamamlanınca tamamlanır.'
          using errcode = 'insufficient_privilege';
      end if;
    elsif old.status in ('signed', 'completed') then
      raise exception 'İmzalanmış sözleşmenin durumu geri alınamaz.'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION private.process_won_crm_opportunity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  new_workflow_id uuid;
  new_invoice_id uuid;
  workflow_due_date date;
begin
  if new.stage <> 'won' or old.stage = 'won' then return new; end if;

  /*
    İmzalı sözleşmesi olan fırsat (08.12.2026): iş operasyona devirle açılır.
    Eskiden yalnızca İŞİ OLAN sözleşmeye bakılıyordu; imza artık iş açmadığı
    için imza işlevinin fırsatı 'won' yapması bu tetikleyicide ikinci bir
    yoldan iş (ve açık fatura) üretirdi — devir formu atlanırdı.
  */
  if exists (select 1 from public.crm_contracts c
             where c.opportunity_id = new.id
               and (c.workflow_id is not null or c.status in ('signed', 'completed'))) then
    return new;
  end if;

  if exists (select 1 from public.crm_automation_runs a
             where a.opportunity_id = new.id) then
    return new;
  end if;

  workflow_due_date := coalesce(new.expected_close_date, current_date + 30);

  insert into public.operation_workflows (
    organization_id, title, customer_name, description,
    status, priority, start_date, due_date, created_by, step_template_set
  ) values (
    new.organization_id, new.title, new.customer_name,
    concat('CRM fırsatından otomatik oluşturuldu. Fırsat: ', new.title),
    'planned', 'normal', current_date, workflow_due_date, new.created_by,
    new.step_template_set
  ) returning id into new_workflow_id;

  -- Adımlar operation_workflows_seed_standard_steps tetikleyicisinden gelir.

  insert into public.billing_invoices (
    organization_id, provider, status, currency, subtotal, tax, total, due_at
  ) values (
    new.organization_id, 'manual', 'open', 'TRY',
    new.estimated_value, 0, new.estimated_value,
    (workflow_due_date::timestamp at time zone 'Europe/Istanbul')
  ) returning id into new_invoice_id;

  insert into public.crm_automation_runs (opportunity_id, organization_id, workflow_id, invoice_id)
  values (new.id, new.organization_id, new_workflow_id, new_invoice_id);

  insert into public.notifications (
    organization_id, audience, category, title, message, action_url, metadata
  ) values (
    new.organization_id, 'organization', 'crm_won_automation',
    'Satış operasyona aktarıldı',
    'Kazanılan fırsat için operasyon iş akışı ve açık ödeme kaydı otomatik oluşturuldu.',
    '/panel/operations',
    jsonb_build_object('opportunity_id', new.id, 'workflow_id', new_workflow_id, 'invoice_id', new_invoice_id)
  );

  return new;
end;
$function$
;
