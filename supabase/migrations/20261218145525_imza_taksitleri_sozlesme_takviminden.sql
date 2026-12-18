/*
  İMZADA TAKSİTLER SÖZLEŞMENİN KENDİ TAKVİMİNDEN (18.12.2026).

  CANLI HATA (SOZ-2026-000067, AkademikMerkez): teklif ₺4.800 peşin;
  sözleşme imzadan ÖNCE ₺4.000'e düşürüldü (crm_contracts.amount ve
  crm_contracts.payment_schedule ₺4.000 oldu). İmzada ödeme planının
  toplamı ve cari borç sözleşmeden (₺4.000) yazıldı, ama taksit satırı
  TEKLİFİN takviminden (₺4.800) kuruldu. Müşteri ₺4.000 ödedi: cari
  ekstre ₺0,00 kapanırken taksit "bekliyor"da kaldı ve alacak kalemleri
  (Müşteri Bilgileri, Tahsilatlar, Finans Genel Bakış, Tahsilat raporu)
  ₺800 "vadesi geçen" gösterdi. Ekstre doğruydu; taksit yanlıştı.

  Eskiden: takvim her zaman crm_proposals.payment_schedule'dan okunuyordu.
  Sözleşme teklif kopyalandıktan sonra düzenlenebildiği için (tutar, plan)
  teklif bu noktada artık bağlayıcı belge değil; müşteri SÖZLEŞMEYİ
  imzalıyor.

  Şimdi:
    1) Sözleşmenin kendi payment_schedule'ı (boş değilse);
    2) yoksa teklifin takvimi (eski sözleşmeler; sözleşmede takvim yok);
    3) seçilen takvimin toplamı sözleşme tutarını TUTMUYORSA hiçbiri
       kullanılmaz: tek taksit = sözleşme tutarı. Ölçeklenmez — ödeme
       planı kuralı (lib/odeme-plani.ts → gelenPlaniDogrula) tutmayan
       planı ölçeklemiyor, reddediyor; imzada reddetmek müşterinin imzasını
       düşürürdü. Tek taksit plan toplamını, cari borcu ve taksitleri aynı
       tutarda tutar; ekip planı sonra Ödeme planı'ndan böler
       (arvo_taksitleri_kaydet).
  Planlı gelir satırları (finance_transactions) taksitlerden üretildiği
  için onlar da doğru tutarla açılır.

  Gövde canlıdaki tanımdan alındı (pg_get_functiondef, 18.12.2026; md5
  4760499ff62c1adccb2fb67bb11fc1c1), yalnızca takvim seçimi değişti.
*/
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
  schedule jsonb;
  schedule_total numeric;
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

  -- Takvim: önce sözleşmenin kendisi, yoksa teklif (başlıktaki gerekçe).
  schedule := case
    when jsonb_typeof(con.payment_schedule) = 'array' and jsonb_array_length(con.payment_schedule) > 0
      then con.payment_schedule
    else coalesce(proposal_schedule, '[]'::jsonb)
  end;
  if jsonb_typeof(schedule) <> 'array' then
    schedule := '[]'::jsonb;
  end if;
  select coalesce(sum(greatest(0, coalesce(nullif(x->>'amount', '')::numeric, 0))), 0)
    into schedule_total
    from jsonb_array_elements(schedule) x;
  -- Toplamı tutmayan takvim ölçeklenmez, kullanılmaz: tek taksit = sözleşme tutarı.
  if schedule_total is distinct from con.amount::numeric then
    schedule := '[]'::jsonb;
  end if;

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

  if jsonb_array_length(schedule) > 0 then
    for schedule_item in select value from jsonb_array_elements(schedule)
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
$function$;
-- Yetki satırı YOK, bilerek: create or replace mevcut ACL'i korur. Müşteri imza
-- sayfası bu işlevi anon olarak çağırıyor; burada bir revoke imzayı düşürebilirdi.
