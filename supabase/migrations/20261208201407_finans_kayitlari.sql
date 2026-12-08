/*
  FİNANS KAYITLARI (08.12.2026, Finans modülü yenilemesi — önizlemede
  doğrulanır, canlıya ayrı onayla).

  Mevcut kayıtlar yeniden kullanılıyor; ikinci bir müşteri, alacak ya da
  defter tablosu açılmıyor:
    - Müşteri = account_parties (CRM imzada aynı kaydı eşliyor). Eskiden
      bireysel/kurumsal yalnızca talebin request_details'inde, arşiv ise
      "bakiyesi 0" demekti: geçmişi olan sıfır bakiyeli müşteri ile hiç
      hareketi olmayan yeni müşteri ayrılamıyordu. musteri_tipi ve
      arsivlendi_at açık alanlar.
    - Alacak = sözleşme taksitleri (payment_installments) + ek hizmet
      (account_entries debit/manual "Ek hizmet · …"). Ek hizmet artık
      HANGİ sözleşmeye ait olduğunu taşıyor (contract_id) ve kendi vadesi
      var (due_date); imzalı sözleşmenin taksit planına dokunulmaz.
    - Tahsilat = account_entries credit. Eskiden ödeme yöntemi hiçbir yerde
      tutulmuyordu ve tahsilat havuza düşüp en eski vadeye dağılıyordu;
      artık yöntem (odeme_yontemi) ve uygulanacağı kalem
      (uygulanan_taksit_id / uygulanan_hareket_id) kaydediliyor. Dağıtım:
      hedeflenen kalem önce, sonra vade sırası (aşağıdaki uzlaştırma ve
      lib/alacak-dagitimi.ts aynı sırayı kullanır).
    - istek_anahtari: formun ürettiği kimlik; aynı gönderim ikinci kez
      gelirse (çift tıklama, ağ yeniden denemesi) ikinci satır yazılmaz.
    - Maliyet = contract_cost_items (işe bağlı) + finance_transactions
      expense (genel gider; "Hizmet maliyeti" özet satırları hariç).
      Eskiden ödeme hep-ya-hiç idi (status paid); kısmi tedarikçi ödemesi
      tedarikci_odemeleri'nde, kaynak satırın durumu toplamdan türetilir.
    - Müşteriye yansıtılan maliyet ayrı bir alacak hareketi (ek hizmet
      kuralıyla sayılır) ve kaynağına bağlı (kaynak_maliyet_id).
    - Fatura = finans_faturalari (satış/alış). billing_invoices platformun
      (kurucu yazar, ürün kodları Arvo'nun) — kurum faturası değil. Fatura
      bağlamak BAKİYEYE DOKUNMAZ: borç sözleşmeden/ek hizmetten gelir.
*/

-- Yetki: finans tutarları kurum sahibi ve yöneticiye (account_entries ve
-- contract_cost_items yazım politikalarıyla aynı rol listesi).
create or replace function private.arvo_finans_yoneticisi(target_org uuid)
returns boolean
language sql
stable security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = target_org and m.user_id = (select auth.uid())
      and m.is_active and m.role::text in ('owner', 'admin')
  )
$$;
revoke all on function private.arvo_finans_yoneticisi(uuid) from public;
grant execute on function private.arvo_finans_yoneticisi(uuid) to authenticated;

-- ── Müşteri ────────────────────────────────────────────────────
alter table public.account_parties add column if not exists musteri_tipi text;
alter table public.account_parties add column if not exists arsivlendi_at timestamptz;
alter table public.account_parties drop constraint if exists account_parties_musteri_tipi_check;
alter table public.account_parties add constraint account_parties_musteri_tipi_check
  check (musteri_tipi is null or musteri_tipi in ('bireysel', 'kurumsal'));

-- Geçmiş verinin eşlemesi: talebin müşteri tipi sözleşme üzerinden müşteriye.
update public.account_parties p
   set musteri_tipi = x.tip
  from (
    select distinct on (c.party_id) c.party_id,
           case lower(o.request_details->>'customer_type') when 'kurumsal' then 'kurumsal' when 'bireysel' then 'bireysel' end as tip
      from public.crm_contracts c
      join public.crm_opportunities o on o.id = c.opportunity_id
     where c.party_id is not null and o.request_details ? 'customer_type'
     order by c.party_id, c.created_at desc
  ) x
 where p.id = x.party_id and p.musteri_tipi is null and x.tip is not null;

-- ── Defter ─────────────────────────────────────────────────────
alter table public.account_entries add column if not exists odeme_yontemi text;
alter table public.account_entries add column if not exists contract_id uuid references public.crm_contracts(id) on delete set null;
alter table public.account_entries add column if not exists uygulanan_taksit_id uuid references public.payment_installments(id) on delete set null;
alter table public.account_entries add column if not exists uygulanan_hareket_id uuid references public.account_entries(id) on delete set null;
alter table public.account_entries add column if not exists kaynak_maliyet_id uuid references public.contract_cost_items(id) on delete set null;
alter table public.account_entries add column if not exists istek_anahtari uuid;
alter table public.account_entries drop constraint if exists account_entries_odeme_yontemi_check;
alter table public.account_entries add constraint account_entries_odeme_yontemi_check
  check (odeme_yontemi is null or (entry_type = 'credit' and odeme_yontemi in ('nakit', 'havale_eft', 'kredi_karti', 'cek_senet', 'diger')));
alter table public.account_entries drop constraint if exists account_entries_tek_hedef;
alter table public.account_entries add constraint account_entries_tek_hedef
  check (uygulanan_taksit_id is null or uygulanan_hareket_id is null);
alter table public.account_entries drop constraint if exists account_entries_istek_anahtari_key;
alter table public.account_entries add constraint account_entries_istek_anahtari_key unique (organization_id, istek_anahtari);
create index if not exists account_entries_sozlesme on public.account_entries (contract_id) where contract_id is not null;
create index if not exists account_entries_kaynak_maliyet on public.account_entries (kaynak_maliyet_id) where kaynak_maliyet_id is not null;

-- ── Maliyet ────────────────────────────────────────────────────
alter table public.contract_cost_items add column if not exists tedarikci_id uuid references public.account_parties(id) on delete set null;
alter table public.contract_cost_items add column if not exists musteriye_yansitilan bigint not null default 0;
alter table public.contract_cost_items add column if not exists yansitma_hareketi_id uuid references public.account_entries(id) on delete set null;
alter table public.contract_cost_items drop constraint if exists contract_cost_items_yansitilan_check;
alter table public.contract_cost_items add constraint contract_cost_items_yansitilan_check check (musteriye_yansitilan >= 0);
alter table public.finance_transactions add column if not exists tedarikci_id uuid references public.account_parties(id) on delete set null;

-- ── Tedarikçi ödemeleri (kısmi) ────────────────────────────────
create table if not exists public.tedarikci_odemeleri (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  maliyet_kalemi_id uuid references public.contract_cost_items(id) on delete cascade,
  gider_id uuid references public.finance_transactions(id) on delete cascade,
  tutar bigint not null check (tutar > 0),
  odeme_tarihi date not null,
  odeme_yontemi text not null check (odeme_yontemi in ('nakit', 'havale_eft', 'kredi_karti', 'cek_senet', 'diger')),
  aciklama text check (aciklama is null or char_length(aciklama) <= 500),
  istek_anahtari uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint tedarikci_odemeleri_tek_kaynak check ((maliyet_kalemi_id is null) <> (gider_id is null)),
  constraint tedarikci_odemeleri_istek_anahtari_key unique (organization_id, istek_anahtari)
);
create index if not exists tedarikci_odemeleri_maliyet on public.tedarikci_odemeleri (maliyet_kalemi_id) where maliyet_kalemi_id is not null;
create index if not exists tedarikci_odemeleri_gider on public.tedarikci_odemeleri (gider_id) where gider_id is not null;
create index if not exists tedarikci_odemeleri_kurum_tarih on public.tedarikci_odemeleri (organization_id, odeme_tarihi);
alter table public.tedarikci_odemeleri enable row level security;
drop policy if exists tedarikci_odemeleri_finans on public.tedarikci_odemeleri;
create policy tedarikci_odemeleri_finans on public.tedarikci_odemeleri for all to authenticated
  using ((select private.arvo_finans_yoneticisi(organization_id)))
  with check ((select private.arvo_finans_yoneticisi(organization_id)));
revoke all on table public.tedarikci_odemeleri from public, anon, authenticated, service_role;
grant select, insert, delete on table public.tedarikci_odemeleri to authenticated;
grant select, insert, update, delete on table public.tedarikci_odemeleri to service_role;

/*
  Ödeme yazılmadan önce: kaynak aynı kurumda mı, toplam kaynağın tutarını
  aşıyor mu? Kaynak satır kilitleniyor; eşzamanlı iki ödeme toplamı
  birlikte aşamaz. Sonra kaynak durumu toplamdan türetilir.
*/
create or replace function private.arvo_tedarikci_odemesi_denetle()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_tutar bigint;
  v_org uuid;
  v_odenen bigint;
begin
  if new.maliyet_kalemi_id is not null then
    select amount, organization_id into v_tutar, v_org from public.contract_cost_items where id = new.maliyet_kalemi_id for update;
    select coalesce(sum(tutar), 0) into v_odenen from public.tedarikci_odemeleri where maliyet_kalemi_id = new.maliyet_kalemi_id;
  else
    select amount, organization_id into v_tutar, v_org from public.finance_transactions
      where id = new.gider_id and transaction_type = 'expense' and status <> 'canceled' for update;
    select coalesce(sum(tutar), 0) into v_odenen from public.tedarikci_odemeleri where gider_id = new.gider_id;
  end if;
  if v_org is null or v_org <> new.organization_id then
    raise exception 'Maliyet kaydı bulunamadı.' using errcode = 'P0001';
  end if;
  if v_odenen + new.tutar > v_tutar then
    raise exception 'Ödeme kalan tutarı aşıyor (kalan: % kuruş).', v_tutar - v_odenen using errcode = 'P0001';
  end if;
  return new;
end
$$;

create or replace function private.arvo_tedarikci_odemesi_esitle()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_kalem uuid := coalesce(new.maliyet_kalemi_id, old.maliyet_kalemi_id);
  v_gider uuid := coalesce(new.gider_id, old.gider_id);
  v_odenen bigint;
  v_son date;
begin
  if v_kalem is not null then
    select coalesce(sum(tutar), 0) into v_odenen from public.tedarikci_odemeleri where maliyet_kalemi_id = v_kalem;
    update public.contract_cost_items
       set status = case when v_odenen >= amount then 'paid' else 'planned' end, updated_at = now()
     where id = v_kalem and status is distinct from (case when v_odenen >= amount then 'paid' else 'planned' end);
  end if;
  if v_gider is not null then
    select coalesce(sum(tutar), 0), max(odeme_tarihi) into v_odenen, v_son from public.tedarikci_odemeleri where gider_id = v_gider;
    update public.finance_transactions
       set status = case when v_odenen >= amount then 'paid' else 'planned' end,
           paid_at = case when v_odenen >= amount then (v_son::timestamp at time zone 'Europe/Istanbul') else null end,
           updated_at = now()
     where id = v_gider and status <> 'canceled';
  end if;
  return null;
end
$$;
revoke all on function private.arvo_tedarikci_odemesi_denetle() from public;
revoke all on function private.arvo_tedarikci_odemesi_esitle() from public;

drop trigger if exists tedarikci_odemesi_denetle on public.tedarikci_odemeleri;
create trigger tedarikci_odemesi_denetle before insert on public.tedarikci_odemeleri
  for each row execute function private.arvo_tedarikci_odemesi_denetle();
drop trigger if exists tedarikci_odemesi_esitle on public.tedarikci_odemeleri;
create trigger tedarikci_odemesi_esitle after insert or delete on public.tedarikci_odemeleri
  for each row execute function private.arvo_tedarikci_odemesi_esitle();

/*
  Geçmiş verinin eşlemesi: "ödendi" işaretli maliyet ve genel giderin
  tamamı tek bir ödeme satırına dönüşür (tarih: maliyet tarihi / ödeme
  anı, yöntem "diger" — eskiden yöntem tutulmuyordu). "Hizmet maliyeti"
  kategorili gider satırları maliyet kalemlerinin özetidir; onlar ikinci
  kez ödeme sayılmaz.
*/
insert into public.tedarikci_odemeleri (organization_id, maliyet_kalemi_id, tutar, odeme_tarihi, odeme_yontemi, aciklama, created_by, created_at)
select c.organization_id, c.id, c.amount, c.cost_date, 'diger', 'Geçmiş kayıt (ödendi işaretli maliyet)', c.created_by, c.updated_at
  from public.contract_cost_items c
 where c.status = 'paid' and c.amount > 0
   and not exists (select 1 from public.tedarikci_odemeleri t where t.maliyet_kalemi_id = c.id);
insert into public.tedarikci_odemeleri (organization_id, gider_id, tutar, odeme_tarihi, odeme_yontemi, aciklama, created_by, created_at)
select f.organization_id, f.id, f.amount, (coalesce(f.paid_at, f.updated_at) at time zone 'Europe/Istanbul')::date, 'diger', 'Geçmiş kayıt (ödendi işaretli gider)', f.created_by, f.updated_at
  from public.finance_transactions f
 where f.transaction_type = 'expense' and f.status = 'paid' and f.amount > 0
   and coalesce(f.category, '') <> 'Hizmet maliyeti'
   and not exists (select 1 from public.tedarikci_odemeleri t where t.gider_id = f.id);

-- ── Faturalar ──────────────────────────────────────────────────
create table if not exists public.finans_faturalari (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  yon text not null check (yon in ('satis', 'alis')),
  fatura_no text not null check (char_length(fatura_no) between 1 and 60),
  party_id uuid references public.account_parties(id) on delete set null,
  contract_id uuid references public.crm_contracts(id) on delete set null,
  maliyet_kalemi_id uuid references public.contract_cost_items(id) on delete set null,
  gider_id uuid references public.finance_transactions(id) on delete set null,
  belge_tarihi date not null,
  vade_tarihi date,
  ara_toplam bigint not null check (ara_toplam >= 0),
  kdv_orani numeric(5, 2) not null default 20 check (kdv_orani >= 0 and kdv_orani <= 100),
  kdv_tutari bigint not null check (kdv_tutari >= 0),
  toplam bigint not null check (toplam >= 0),
  para_birimi text not null default 'TRY',
  pdf_yolu text,
  aciklama text check (aciklama is null or char_length(aciklama) <= 500),
  istek_anahtari uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint finans_faturalari_no_key unique (organization_id, yon, fatura_no),
  constraint finans_faturalari_istek_anahtari_key unique (organization_id, istek_anahtari),
  constraint finans_faturalari_toplam check (toplam = ara_toplam + kdv_tutari),
  constraint finans_faturalari_satis_baglanti check (yon = 'alis' or (maliyet_kalemi_id is null and gider_id is null)),
  constraint finans_faturalari_alis_baglanti check (yon = 'satis' or contract_id is null)
);
create index if not exists finans_faturalari_kurum on public.finans_faturalari (organization_id, yon, belge_tarihi desc);
create index if not exists finans_faturalari_sozlesme on public.finans_faturalari (contract_id) where contract_id is not null;
alter table public.finans_faturalari enable row level security;
drop policy if exists finans_faturalari_finans on public.finans_faturalari;
create policy finans_faturalari_finans on public.finans_faturalari for all to authenticated
  using ((select private.arvo_finans_yoneticisi(organization_id)))
  with check ((select private.arvo_finans_yoneticisi(organization_id)));
revoke all on table public.finans_faturalari from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.finans_faturalari to authenticated;
grant select, insert, update, delete on table public.finans_faturalari to service_role;

/*
  Müşteriye yansıtma tek işlemde: alacak hareketi (ek hizmet kuralıyla —
  bakiye ve ekstre onu aynen sayar) + maliyet satırındaki bağ. İkinci
  çağrı (aynı anahtar ya da zaten yansıtılmış maliyet) yeni borç yazmaz.
*/
create or replace function public.finans_maliyet_yansit(p_maliyet uuid, p_tutar bigint, p_vade date, p_anahtar uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $$
declare
  k record;
  v_party uuid;
  v_hareket uuid;
begin
  select c.*, s.party_id as sozlesme_party, s.contract_no
    into k
    from public.contract_cost_items c
    join public.crm_contracts s on s.id = c.contract_id
   where c.id = p_maliyet
   for update of c;
  if k.id is null or not private.arvo_finans_yoneticisi(k.organization_id) then
    raise exception 'Maliyet kaydı bulunamadı.' using errcode = 'P0001';
  end if;
  if k.yansitma_hareketi_id is not null then
    return k.yansitma_hareketi_id;
  end if;
  if p_tutar is null or p_tutar <= 0 or p_tutar > 99999999999 then
    raise exception 'Yansıtılacak tutar geçersiz.' using errcode = 'P0001';
  end if;
  v_party := k.sozlesme_party;
  if v_party is null then
    raise exception 'Sözleşmenin cari kaydı yok; önce sözleşme müşteriye bağlanmalı.' using errcode = 'P0001';
  end if;
  insert into public.account_entries (organization_id, party_id, entry_type, source_type, amount, currency, description,
    reference_no, transaction_date, due_date, created_by, contract_id, kaynak_maliyet_id, istek_anahtari)
  values (k.organization_id, v_party, 'debit', 'manual', p_tutar, 'TRY',
    left('Ek hizmet · Yansıtılan maliyet · ' || k.description, 500), 'YNS:' || k.id::text,
    (now() at time zone 'Europe/Istanbul')::date, p_vade, (select auth.uid()), k.contract_id, k.id, p_anahtar)
  on conflict (organization_id, istek_anahtari) do nothing
  returning id into v_hareket;
  if v_hareket is null then
    select id into v_hareket from public.account_entries where organization_id = k.organization_id and istek_anahtari = p_anahtar;
  end if;
  update public.contract_cost_items set musteriye_yansitilan = p_tutar, yansitma_hareketi_id = v_hareket, updated_at = now()
   where id = k.id;
  return v_hareket;
end
$$;
revoke all on function public.finans_maliyet_yansit(uuid, bigint, date, uuid) from public, anon;
grant execute on function public.finans_maliyet_yansit(uuid, bigint, date, uuid) to authenticated;

/*
  Uzlaştırma sırası: tahsilatı belirli bir taksite uygulanmış taksit
  önce, sonra vade. Eskiden yalnızca vade sırasıydı: "4. taksit için"
  alınan para 1. taksidi kapatıyordu.
*/
CREATE OR REPLACE FUNCTION private.arvo_reconcile_party_installments(p_organization_id uuid, p_party_id uuid, p_dry_run boolean DEFAULT false)
 RETURNS TABLE(installment_id uuid, installment_no integer, amount bigint, due_date date)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_unallocated bigint;
  v_party_name text;
  r record;
begin
  if p_organization_id is null or p_party_id is null then
    return;
  end if;

  -- Eşzamanlı tahsilatlarda aynı taksidin iki kez kapanmasını önle.
  perform 1
  from public.payment_installments i
  join public.payment_plans p on p.id = i.payment_plan_id
  where p.organization_id = p_organization_id and p.party_id = p_party_id
  for update of i;

  select
    coalesce(sum(case
      when e.entry_type = 'credit' then e.amount
      when e.entry_type = 'debit' and e.source_type = 'adjustment' then -e.amount
      else 0
    end), 0)
  into v_unallocated
  from public.account_entries e
  where e.organization_id = p_organization_id and e.party_id = p_party_id;

  v_unallocated := v_unallocated - coalesce((
    select sum(i.amount)
    from public.payment_installments i
    join public.payment_plans p on p.id = i.payment_plan_id
    where p.organization_id = p_organization_id
      and p.party_id = p_party_id
      and i.status = 'paid'
  ), 0);

  select name into v_party_name from public.account_parties where id = p_party_id;

  for r in
    select i.id, i.installment_no, i.amount, i.due_date
    from public.payment_installments i
    join public.payment_plans p on p.id = i.payment_plan_id
    where p.organization_id = p_organization_id
      and p.party_id = p_party_id
      and i.status = 'pending'
    order by (exists (select 1 from public.account_entries h
                       where h.uygulanan_taksit_id = i.id and h.entry_type = 'credit')) desc,
             i.due_date nulls last, i.installment_no
  loop
    exit when v_unallocated < r.amount;
    v_unallocated := v_unallocated - r.amount;

    installment_id := r.id;
    installment_no := r.installment_no;
    amount := r.amount;
    due_date := r.due_date;
    return next;

    if not p_dry_run then
      update public.payment_installments
      set status = 'paid', paid_at = now()
      where id = r.id;

      -- collect_payment_installment ile aynı eşleştirme: taksit kimliği.
      update public.finance_transactions
      set status = 'paid', paid_at = now(), updated_at = now()
      where payment_installment_id = r.id
        and organization_id = p_organization_id
        and transaction_type = 'income'
        and status = 'planned';
    end if;
  end loop;

  if not p_dry_run then
    update public.payment_plans p
    set status = 'completed', updated_at = now()
    where p.organization_id = p_organization_id
      and p.party_id = p_party_id
      and p.status is distinct from 'completed'
      and exists (select 1 from public.payment_installments i where i.payment_plan_id = p.id)
      and not exists (
        select 1 from public.payment_installments i
        where i.payment_plan_id = p.id and i.status = 'pending'
      );
  end if;
end
$function$;
revoke all on function private.arvo_reconcile_party_installments(p_organization_id uuid, p_party_id uuid, p_dry_run boolean) from public;

-- Fatura PDF'leri: özel depo, yalnızca PDF, 10 MB. Politika yok: okuma ve
-- yazma yalnızca service_role ile; PDF'e erişim sunucudaki yetki
-- kontrolünden sonra kısa ömürlü imzalı bağlantıyla
-- (app/panel/finance/faturalar/[id]/pdf). Depo şeması yalnızca
-- Supabase'te var; test veritabanında (PGlite) yok.
do $depo$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('finans-faturalari', 'finans-faturalari', false, 10485760, array['application/pdf'])
    on conflict (id) do update set
      public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
  end if;
end
$depo$;
