-- KAYDA BAĞLI HATIRLATICI (02.12.2026, CRM 2. etap).
--
-- Takvim CRM navigasyonundan çıktı; satışçının takip işi talep, teklif ve
-- sözleşme detayındaki "Hatırlatıcı ekle" ile, listelerdeki "Sonraki
-- takip" bilgisiyle ve Genel Bakış'taki "Bugün ve geciken takipler"
-- bölümüyle yürüyor.
--
-- YENİ TABLO YOK: hatırlatıcı crm_appointments satırı. Mevcut randevular
-- olduğu gibi duruyor (hiçbir satır değişmiyor, sütunlar boş kalıyor) ve
-- Genel Bakış'taki bölümde kayda bağlı olmayan takip olarak görünüyor.
-- Okuma/yazma politikaları aynı: personel kendi hatırlatıcısını,
-- owner/admin/manager kurumunkileri.
--
-- Eklenen bağ: opportunity_id (her zaman; teklif ve sözleşmenin de
-- fırsatı var), kayit_turu ('talep' | 'teklif' | 'sozlesme') ve kayit_id
-- (talepte fırsatın kendisi). Üçü birlikte boş ya da birlikte dolu.
--
-- İKİ KORUMA:
--  1. Restrictive RLS: kayda bağlı satırı yalnızca o fırsatı OKUYABİLEN
--     yazar (private.arvo_firsat_tutar_gorebilir; liste ve detay
--     sayfalarının kullandığı kuralın aynısı). Yoksa bir satışçı
--     başkasının talebine kimliğini tahmin ederek hatırlatıcı bağlayıp
--     listelerdeki "Sonraki takip"e yazabilirdi.
--  2. Tetikleyici: bağın tutarlılığı — fırsat aynı kurumda, teklif ya da
--     sözleşme o fırsata ait. RLS "kim yazabilir"i söyler, "neyi"yi
--     söylemez (AGENTS.md).

alter table public.crm_appointments
  add column if not exists opportunity_id uuid references public.crm_opportunities(id) on delete cascade,
  add column if not exists kayit_turu text,
  add column if not exists kayit_id uuid;

alter table public.crm_appointments drop constraint if exists crm_appointments_kayit_bagi_check;
alter table public.crm_appointments add constraint crm_appointments_kayit_bagi_check check (
  (opportunity_id is null and kayit_turu is null and kayit_id is null)
  or (
    opportunity_id is not null and kayit_id is not null
    and kayit_turu in ('talep', 'teklif', 'sozlesme')
    and (kayit_turu <> 'talep' or kayit_id = opportunity_id)
  )
);

-- Listelerdeki "Sonraki takip" ve detaydaki açık hatırlatıcılar.
create index if not exists crm_appointments_kayit_acik_idx
  on public.crm_appointments (kayit_turu, kayit_id, starts_at) where status = 'planned';
-- Genel Bakış: kurumun açık takipleri tarih sırasıyla.
create index if not exists crm_appointments_acik_idx
  on public.crm_appointments (organization_id, starts_at) where status = 'planned';

create or replace function private.crm_randevu_kayit_bagi_denetle()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  if new.kayit_turu is null then
    return new;
  end if;
  if not exists (
    select 1 from public.crm_opportunities o
    where o.id = new.opportunity_id and o.organization_id = new.organization_id
  ) then
    raise exception 'Hatırlatıcının bağlandığı talep bu kurumda bulunamadı.' using errcode = '23514';
  end if;
  if new.kayit_turu = 'teklif' and not exists (
    select 1 from public.crm_proposals p
    where p.id = new.kayit_id and p.opportunity_id = new.opportunity_id and p.organization_id = new.organization_id
  ) then
    raise exception 'Hatırlatıcının bağlandığı teklif bu talebe ait değil.' using errcode = '23514';
  end if;
  if new.kayit_turu = 'sozlesme' and not exists (
    select 1 from public.crm_contracts c
    where c.id = new.kayit_id and c.opportunity_id = new.opportunity_id and c.organization_id = new.organization_id
  ) then
    raise exception 'Hatırlatıcının bağlandığı sözleşme bu talebe ait değil.' using errcode = '23514';
  end if;
  return new;
end
$$;

revoke all on function private.crm_randevu_kayit_bagi_denetle() from public, anon, authenticated;

drop trigger if exists crm_appointments_kayit_bagi on public.crm_appointments;
create trigger crm_appointments_kayit_bagi
  before insert or update of organization_id, opportunity_id, kayit_turu, kayit_id on public.crm_appointments
  for each row execute function private.crm_randevu_kayit_bagi_denetle();

drop policy if exists "crm_appointments_kayit_erisimi_ekle" on public.crm_appointments;
create policy "crm_appointments_kayit_erisimi_ekle" on public.crm_appointments
  as restrictive for insert to authenticated
  with check (opportunity_id is null or private.arvo_firsat_tutar_gorebilir(opportunity_id));

drop policy if exists "crm_appointments_kayit_erisimi_guncelle" on public.crm_appointments;
create policy "crm_appointments_kayit_erisimi_guncelle" on public.crm_appointments
  as restrictive for update to authenticated
  with check (opportunity_id is null or private.arvo_firsat_tutar_gorebilir(opportunity_id));
