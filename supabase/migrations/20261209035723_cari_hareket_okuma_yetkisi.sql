/*
  CARİ HAREKETLERİN OKUNMASI FİNANS YETKİSİNE BAĞLANDI (09.12.2026).

  Eskiden `members_read_own_account_entries` kurumun HER etkin üyesine
  (finans ya da İK modülü açıksa) bütün cari hareketleri açıyordu: finans
  ekranlarını göremeyen bir satış temsilcisi oturum jetonuyla
  `/rest/v1/account_entries` çağırıp kurumun bütün tahsilat ve borç
  tutarlarını okuyabiliyordu. Panel bu tutarları finans yetkisi olmadan
  göstermiyordu, ama yetki üç yerde olmalı (AGENTS.md): RLS eksikti.

  Yeni kural: kişi tabloyu, kurumun şu yeteneklerinden BİRİ kendisinde
  açıksa okur —
    finance.gor        (modül finance)  Finans ekranları, ekstre, tahsilat
    finance.rapor.gor  (modül reports)  Tahsilat/Finans/Kokpit raporları
  İK prim ekranı (hr.prim.gor) tabloyu OKUMAZ: prim matrahı için
  `prim_tahsilat_hareketleri` yalnız ödeme/iade satırlarının beş sütununu
  verir. Eskiden İK modülü açık her üye tabloyu tümüyle okuyordu.
  Yeteneğin çözümü lib/yetkiler.ts `etkinYetkiler` ile AYNI sırada:
  Kurum Sahibi her zaman → katalog varsayılanı (rol listesi) → rol kuralı
  (role_capability_permissions) → kişi kuralı (member_capability_permissions)
  → modül kapısı (private.arvo_modul_acik: kişi/rol modül kuralı).
  Varsayılan rol listeleri katalogdan KOPYA; tests/unit/rapor-para-birimi.test.ts
  birim testi bu dosyadaki listeleri katalogla karşılaştırır, katalog
  değişip burası kalırsa test düşer.

  Yazma politikaları (owner/admin) değişmedi. Security definer işlevler
  (taksit uzlaştırma, sözleşme ödeme özeti, finans_maliyet_yansit) RLS'e
  tabi değil, etkilenmez.

  CRM'in sözleşme taksit durumu (satış temsilcisi de görüyor) artık ham
  hareketleri okumuyor: `sozlesme_cari_hareket_ozeti` sözleşmeyi ÇAĞIRANIN
  yetkisiyle okur (security invoker; göremediği sözleşmede boş döner) ve
  carinin hareketlerini yalnızca tür toplamı olarak verir.
*/

-- Tek bir yeteneğin çağıran için açık olup olmadığı (etkinYetkiler'in SQL ikizi).
create or replace function private.arvo_yetenek_acik(p_org uuid, p_key text, p_modul text, p_varsayilan text[])
returns boolean
language sql
stable security definer
set search_path to ''
as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org
      and m.user_id = (select auth.uid())
      and m.is_active
      and (
        m.role::text = 'owner'
        or (
          coalesce(
            (select mc.allowed from public.member_capability_permissions mc
              where mc.organization_id = p_org and mc.user_id = m.user_id and mc.capability_key = p_key),
            (select rc.allowed from public.role_capability_permissions rc
              where rc.organization_id = p_org and rc.role = m.role::text and rc.capability_key = p_key),
            m.role::text = any (p_varsayilan)
          )
          and private.arvo_modul_acik(p_org, p_modul)
        )
      )
  )
$$;
revoke all on function private.arvo_yetenek_acik(uuid, text, text, text[]) from public, anon;
grant execute on function private.arvo_yetenek_acik(uuid, text, text, text[]) to authenticated;

-- Cari hareketleri okuyabilecek kişi: finans ya da rapor yetkisi.
create or replace function private.arvo_cari_hareket_okur(p_org uuid)
returns boolean
language sql
stable security definer
set search_path to ''
as $$
  select private.arvo_yetenek_acik(p_org, 'finance.gor', 'finance', array['admin'])
      or private.arvo_yetenek_acik(p_org, 'finance.rapor.gor', 'reports', array['admin'])
$$;
revoke all on function private.arvo_cari_hareket_okur(uuid) from public, anon;
grant execute on function private.arvo_cari_hareket_okur(uuid) to authenticated;

-- Politikada satır başına değil sorgu başına bir kez çözülsün diye kurum kümesi
-- (organization_id in (select …) → initplan). Satır başına işlev çağrısı
-- büyük kurumda listeyi yavaşlatırdı.
create or replace function private.arvo_cari_hareket_kurumlari()
returns setof uuid
language sql
stable security definer
set search_path to ''
as $$
  select m.organization_id from public.organization_memberships m
  where m.user_id = (select auth.uid()) and m.is_active
    and private.arvo_cari_hareket_okur(m.organization_id)
$$;
revoke all on function private.arvo_cari_hareket_kurumlari() from public, anon;
grant execute on function private.arvo_cari_hareket_kurumlari() to authenticated;

drop policy if exists members_read_own_account_entries on public.account_entries;
drop policy if exists finans_yetkilisi_cari_hareket_okur on public.account_entries;
create policy finans_yetkilisi_cari_hareket_okur on public.account_entries
  as permissive for select to authenticated
  using (organization_id in (select private.arvo_cari_hareket_kurumlari()));

-- Sözleşmenin carisinin hareket toplamları (CRM taksit durumu için).
-- Yardımcı private ve definer: hareketleri RLS'siz toplar, ama yalnızca
-- dıştaki invoker işlevin ÇAĞIRANIN YETKİSİYLE okuyabildiği sözleşme için çağrılır.
create or replace function private.arvo_cari_hareket_toplamlari(p_org uuid, p_party uuid)
returns table (entry_type text, source_type text, amount bigint)
language sql
stable security definer
set search_path to ''
as $$
  select e.entry_type::text, e.source_type::text, sum(e.amount)::bigint
  from public.account_entries e
  where e.organization_id = p_org and e.party_id = p_party
  group by e.entry_type, e.source_type
$$;
revoke all on function private.arvo_cari_hareket_toplamlari(uuid, uuid) from public, anon;
grant execute on function private.arvo_cari_hareket_toplamlari(uuid, uuid) to authenticated;

create or replace function public.sozlesme_cari_hareket_ozeti(p_contract uuid)
returns table (entry_type text, source_type text, amount bigint)
language sql
stable security invoker
set search_path to ''
as $$
  select t.entry_type, t.source_type, t.amount
  from public.crm_contracts c
  cross join lateral private.arvo_cari_hareket_toplamlari(c.organization_id, c.party_id) t
  where c.id = p_contract and c.party_id is not null
$$;
revoke all on function public.sozlesme_cari_hareket_ozeti(uuid) from public, anon;
grant execute on function public.sozlesme_cari_hareket_ozeti(uuid) to authenticated;

-- İK prim matrahı: gerçek tahsilat (ödeme) ve iade satırları, yalnız prim
-- yetkilisine. Yetkisizde boş liste değil HATA: boş liste "hiç tahsilat yok"
-- diye okunur ve prim sıfır görünürdü (AGENTS.md "Engelin sorgusu hata yutmaz").
create or replace function public.prim_tahsilat_hareketleri(p_org uuid)
returns table (id uuid, party_id uuid, entry_type text, amount bigint, transaction_date date)
language plpgsql
stable security definer
set search_path to ''
as $$
begin
  if not private.arvo_yetenek_acik(p_org, 'hr.prim.gor', 'hr', array['admin', 'manager']) then
    raise exception 'Prim hesaplarını görme yetkiniz yok.' using errcode = '42501';
  end if;
  return query
    select e.id, e.party_id, e.entry_type::text, e.amount::bigint, e.transaction_date::date
    from public.account_entries e
    where e.organization_id = p_org
      and ((e.entry_type = 'credit' and e.source_type = 'payment')
        or (e.entry_type = 'debit' and e.source_type = 'adjustment'));
end;
$$;
revoke all on function public.prim_tahsilat_hareketleri(uuid) from public, anon;
grant execute on function public.prim_tahsilat_hareketleri(uuid) to authenticated;
