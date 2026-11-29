/*
  İLK SATIN ALMADA PARA BİRİMİ SERBEST (28.11.2026).

  20261128122230 lisansın birimini ödemenin birimiyle karşılaştırıyor
  ve uyuşmazlıkta işlemi düşürüyor. Kural doğru ama ÇOK GENİŞ çıktı:
  `para_birimi` sütunu 'TRY' varsayılanıyla eklendi (20261128120350) ve
  çekirdek lisans satırını kurumla birlikte bir tetikleyici açıyor.
  Yani hiç ödeme yapmamış, denemedeki bir kurumun satırında da 'TRY'
  yazıyor ve o değer bir karar değil, varsayılan. Sonuç: ArvoOS hiçbir
  kurumda USD ile satın ALINAMIYORDU.

  Netleşen kural: **abonelik birimi ilk dönem açıldığında sabitlenir.**
   - `current_period_end is null` → hiç ödenmemiş; ilk satın alma
     serbest, ödemenin birimi aboneliğin birimi olur.
   - dönem varsa → yenileme aboneliğin birimini İZLER; başka birimde
     gelen ödeme düşer, dönem uzamaz, tahsilat işlenmez.

  AYNI DOSYADA İKİNCİ DÜZELTME: İLK ÖDEME AYLIK ÜCRETİ DE YAZIYOR.
  Dönem açma işlevleri `monthly_fee` sütununa hiç dokunmuyordu; ilk
  satın almadan hemen sonra kiracının ekranında "Aylık ücret henüz
  belirlenmedi. ArvoOS ile iletişime geçin." yazıyordu — para ödenmiş,
  lisans açılmış, ücret boş (ölçüldü: ArvoLab ilk USD satın alması,
  önizleme). Ücret YALNIZCA BOŞKEN yazılıyor: kurucunun elle
  belirlediği bir ücret varsa ödeme onu ezmez.

  Gövdeler 20261128122230'dan türetildi (o dosya da canlıya
  uygulanmadı); tek fark yukarıdaki koşul. Ürün yönlendirmesi ve
  havale onayındaki ret serbestliği aynen korundu.
  Ölçüm: tests/db/odeme-para-birimi.test.mjs, usd-ilk-satin-alma.test.mjs.
*/

create or replace function private.arvo_activate_license_period(p_organization_id uuid, p_plan_code plan_code, p_amount bigint, p_currency text, p_provider text, p_actor uuid)
 returns timestamp with time zone
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_current_end timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_birim text := private.para_birimi_coz(p_currency);
  v_lisans_birimi text;
begin
  select current_period_end, para_birimi into v_current_end, v_lisans_birimi
  from public.organization_licenses
  where organization_id = p_organization_id
  for update;

  /*
    PARA BİRİMİ UYUŞMAZLIĞINDA HİÇBİR ŞEY YAPILMIYOR — AMA YALNIZCA
    ÖDENMİŞ BİR DÖNEM VARSA (28.11.2026).

    `organization_licenses.para_birimi` sütunu 'TRY' VARSAYILANIYLA
    eklendi ve lisans satırını kurumla birlikte bir tetikleyici
    açıyor: yani hiç ödeme yapmamış, denemedeki bir kurumun satırında
    da 'TRY' yazıyor. O değer bir KARAR değil, varsayılan. İlk
    denemede bu, ArvoOS'u USD ile hiç satın alınamaz yapıyordu.

    Kural netleşti: abonelik birimi, ilk dönem açıldığında sabitlenir.
    Dönem yoksa (current_period_end null) ilk satın alma serbesttir ve
    ödemenin birimi aboneliğin birimi olur. Dönem varsa yenileme
    aboneliğin birimini İZLER — başka birimde gelen ödeme düşer.
  */
  if v_current_end is not null and v_lisans_birimi is not null and v_lisans_birimi <> v_birim then
    raise exception 'Para birimi uyuşmuyor: abonelik %, ödeme %. Lisans açılmadı.', v_lisans_birimi, v_birim;
  end if;

  -- Süre dolmadıysa yeni ay mevcut dönem sonundan başlar.
  v_start := greatest(now(), coalesce(v_current_end, now()));
  v_end := v_start + interval '1 month';

  update public.organization_licenses
  set plan_code = p_plan_code,
      license_status = 'active',
      /* Ücret yalnızca BOŞKEN ödemeden yazılıyor; kurucunun elle
         girdiği tutar ezilmiyor. */
      monthly_fee = coalesce(monthly_fee, p_amount),
      /* İlk satın almada abonelik para birimi buradan sabitleniyor. */
      para_birimi = v_birim,
      current_period_start = case when v_current_end is not null and v_current_end > now() then coalesce(current_period_start, now()) else now() end,
      current_period_end = v_end,
      trial_ends_at = null,
      suspended_at = null,
      suspension_reason = null,
      updated_by = p_actor,
      updated_at = now()
  where organization_id = p_organization_id;

  update public.organizations
  set plan_code = p_plan_code,
      status = 'active',
      provisioning_state = 'active',
      updated_at = now()
  where id = p_organization_id;

  insert into public.billing_subscriptions (
    organization_id, provider, plan_code, status, currency, unit_amount,
    interval, current_period_start, current_period_end, updated_at
  ) values (
    p_organization_id, p_provider, p_plan_code, 'active', v_birim,
    p_amount, 'month', v_start, v_end, now()
  );

  insert into public.billing_invoices (
    organization_id, provider, status, currency, subtotal, tax, total, due_at, paid_at
  ) values (
    p_organization_id, p_provider, 'paid', v_birim,
    p_amount, 0, p_amount, now(), now()
  );

  return v_end;
end
$function$;

create or replace function private.arvo_activate_product_period(p_organization_id uuid, p_product text, p_plan_code plan_code, p_amount bigint, p_currency text, p_provider text, p_actor uuid)
 returns timestamp with time zone
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_current_end timestamptz;
  v_start timestamptz;
  v_end timestamptz;
  v_period_start timestamptz;
  v_birim text := private.para_birimi_coz(p_currency);
  v_lisans_birimi text;
begin
  if p_product not in ('arvolab', 'arc', 'randevu') then
    raise exception 'Bilinmeyen ürün: %', p_product;
  end if;

  select current_period_end, para_birimi into v_current_end, v_lisans_birimi
  from public.organization_product_licenses
  where organization_id = p_organization_id and product = p_product
  for update;

  /* Aynı kural ürün lisansında: dönem açılmamışsa ilk satın alma
     serbest, açılmışsa yenileme birimi izler. */
  if v_current_end is not null and v_lisans_birimi is not null and v_lisans_birimi <> v_birim then
    raise exception 'Para birimi uyuşmuyor: % aboneliği %, ödeme %. Lisans açılmadı.', p_product, v_lisans_birimi, v_birim;
  end if;

  v_start := greatest(now(), coalesce(v_current_end, now()));
  v_end := v_start + interval '1 month';
  v_period_start := case when v_current_end is not null and v_current_end > now() then null else now() end;

  insert into public.organization_product_licenses (
    organization_id, product, status, plan_code, para_birimi, monthly_fee,
    current_period_start, current_period_end,
    trial_ends_at, suspended_at, suspension_reason, updated_by, updated_at
  ) values (
    p_organization_id, p_product, 'active', p_plan_code, v_birim, p_amount, now(), v_end,
    null, null, null, p_actor, now()
  )
  on conflict (organization_id, product) do update
  set status = 'active',
      /* Ücret yalnızca BOŞKEN ödemeden yazılıyor. */
      monthly_fee = coalesce(public.organization_product_licenses.monthly_fee, p_amount),
      plan_code = coalesce(excluded.plan_code, public.organization_product_licenses.plan_code),
      para_birimi = v_birim,
      current_period_start = coalesce(v_period_start, public.organization_product_licenses.current_period_start, now()),
      current_period_end = v_end,
      trial_ends_at = null,
      suspended_at = null,
      suspension_reason = null,
      updated_by = p_actor,
      updated_at = now();

  insert into public.billing_subscriptions (
    organization_id, product, provider, plan_code, status, currency, unit_amount,
    interval, current_period_start, current_period_end, updated_at
  ) values (
    p_organization_id, p_product, p_provider, p_plan_code, 'active', v_birim,
    p_amount, 'month', v_start, v_end, now()
  );

  insert into public.billing_invoices (
    organization_id, product, provider, status, currency, subtotal, tax, total, due_at, paid_at
  ) values (
    p_organization_id, p_product, p_provider, 'paid', v_birim,
    p_amount, 0, p_amount, now(), now()
  );

  return v_end;
end
$function$;

create or replace function public.review_bank_transfer_payment(p_payment_id uuid, p_decision text, p_review_note text default null::text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  payment public.organization_payment_requests%rowtype;
  v_odeme_birimi text;
  v_lisans_birimi text;
begin
  if not (select private.is_arvoos_founder()) then
    raise exception 'Founder authorization required';
  end if;
  if p_decision not in ('approved','rejected') then
    raise exception 'Invalid decision';
  end if;

  select * into payment
  from public.organization_payment_requests
  where id = p_payment_id and status = 'pending'
  for update;
  if not found then raise exception 'Pending payment not found'; end if;

  /*
    ONAYDAN ÖNCE PARA BİRİMİ. Ret serbest: uyuşmayan bildirim zaten
    reddedilmeli. Onayda uyuşmazlık varsa işlem düşüyor; bildirim
    "bekliyor" kalıyor, yani tahsilat da işlenmiyor.
  */
  if p_decision = 'approved' then
    v_odeme_birimi := private.para_birimi_coz(payment.currency);
    if coalesce(payment.product, 'arvoos') = 'arvoos' then
      select para_birimi into v_lisans_birimi from public.organization_licenses
       where organization_id = payment.organization_id;
    else
      select para_birimi into v_lisans_birimi from public.organization_product_licenses
       where organization_id = payment.organization_id and product = payment.product;
    end if;
    if v_lisans_birimi is not null and v_lisans_birimi <> v_odeme_birimi then
      raise exception 'Para birimi uyuşmuyor: abonelik %, bildirim %. Onaylanmadı; lisans açılmadı.', v_lisans_birimi, v_odeme_birimi;
    end if;
  end if;

  update public.organization_payment_requests
  set status = p_decision,
      review_note = nullif(trim(p_review_note), ''),
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      updated_at = now()
  where id = payment.id;

  if p_decision = 'approved' then
    if coalesce(payment.product, 'arvoos') = 'arvoos' then
      perform private.arvo_activate_license_period(
        payment.organization_id, payment.plan_code, payment.amount, payment.currency, 'manual', (select auth.uid())
      );
    else
      perform private.arvo_activate_product_period(
        payment.organization_id, payment.product, payment.plan_code, payment.amount, payment.currency, 'manual', (select auth.uid())
      );
    end if;
  end if;
end;
$function$;

create or replace function public.review_bank_transfer_payment(p_payment_id uuid, p_decision text, p_review_note text default null::text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  payment public.organization_payment_requests%rowtype;
  v_odeme_birimi text;
  v_lisans_birimi text;
begin
  if not (select private.is_arvoos_founder()) then
    raise exception 'Founder authorization required';
  end if;
  if p_decision not in ('approved','rejected') then
    raise exception 'Invalid decision';
  end if;

  select * into payment
  from public.organization_payment_requests
  where id = p_payment_id and status = 'pending'
  for update;
  if not found then raise exception 'Pending payment not found'; end if;

  /*
    ONAYDAN ÖNCE PARA BİRİMİ. Ret serbest: uyuşmayan bildirim zaten
    reddedilmeli. Onayda uyuşmazlık varsa işlem düşüyor; bildirim
    "bekliyor" kalıyor, yani tahsilat da işlenmiyor.
  */
  if p_decision = 'approved' then
    v_odeme_birimi := private.para_birimi_coz(payment.currency);
    /* Dönem açılmamışsa lisanstaki birim bir KARAR değil, varsayılan:
       ilk satın alma serbest (28.11.2026). */
    if coalesce(payment.product, 'arvoos') = 'arvoos' then
      select case when current_period_end is null then null else para_birimi end
        into v_lisans_birimi from public.organization_licenses
       where organization_id = payment.organization_id;
    else
      select case when current_period_end is null then null else para_birimi end
        into v_lisans_birimi from public.organization_product_licenses
       where organization_id = payment.organization_id and product = payment.product;
    end if;
    if v_lisans_birimi is not null and v_lisans_birimi <> v_odeme_birimi then
      raise exception 'Para birimi uyuşmuyor: abonelik %, bildirim %. Onaylanmadı; lisans açılmadı.', v_lisans_birimi, v_odeme_birimi;
    end if;
  end if;

  update public.organization_payment_requests
  set status = p_decision,
      review_note = nullif(trim(p_review_note), ''),
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      updated_at = now()
  where id = payment.id;

  if p_decision = 'approved' then
    if coalesce(payment.product, 'arvoos') = 'arvoos' then
      perform private.arvo_activate_license_period(
        payment.organization_id, payment.plan_code, payment.amount, payment.currency, 'manual', (select auth.uid())
      );
    else
      perform private.arvo_activate_product_period(
        payment.organization_id, payment.product, payment.plan_code, payment.amount, payment.currency, 'manual', (select auth.uid())
      );
    end if;
  end if;
end;
$function$;

revoke all on function private.arvo_activate_license_period(uuid, public.plan_code, bigint, text, text, uuid) from public, anon, authenticated;
grant execute on function private.arvo_activate_license_period(uuid, public.plan_code, bigint, text, text, uuid) to service_role;
revoke all on function private.arvo_activate_product_period(uuid, text, public.plan_code, bigint, text, text, uuid) from public, anon, authenticated;
grant execute on function private.arvo_activate_product_period(uuid, text, public.plan_code, bigint, text, text, uuid) to service_role;
revoke all on function public.review_bank_transfer_payment(uuid,text,text) from public, anon;
grant execute on function public.review_bank_transfer_payment(uuid,text,text) to authenticated;
