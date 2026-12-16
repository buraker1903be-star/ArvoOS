/*
  MÜŞTERİ PORTALI OTURUMLARI — SEKME BAŞINA (16.12.2026)

  Üst çubuktaki "Müşteri · N" sayacı ve Çevrimiçi menüsünün Müşteriler
  sekmesi için. crm_contract_portal_visits (20261012131639) sözleşme
  başına TEK satır tutuyor: "son görülme" her istekte yenileniyor, ama
  aynı dosyanın iki sekmesi ayırt edilemiyor ve müşterinin "Yeni sorgu"
  ile çıktığı hiçbir yere yazılmıyordu — sayaç son isteğin üstünden 70 sn
  geçene kadar müşteriyi ekranda sayardı, öteki sekme hâlâ açıkken de
  çıkışı "herkes çıktı" sanamazdı.

  Bu tablo portalın HER SEKMESİNE bir satır: kimliği sekmenin kendi
  ürettiği uuid; sekme açıkken 20 sn'de bir last_seen_at yenilenir,
  "Yeni sorgu"da ended_at yazılır (bitis_nedeni 'yeni_sorgu'). Zaman
  aşımı ayrıca yazılmaz: 90 sn'dir sinyal vermeyen sekme okuma tarafında
  açık sayılmaz (lib/portal-cevrimici.ts → PORTAL_CEVRIMICI_ESIGI_MS).

  YAZMA yalnızca sunucudan (service_role): satır, kapıdan
  (arvo_tracking_guard) geçen ve sözleşmesi bulunan bir takip koduyla
  açılıyor (app/durum/[slug]/portal-oturum-actions.ts). anon ve
  authenticated hiçbir şey yazamaz.

  OKUMA personelin SÖZLEŞMEYİ GÖREBİLDİĞİ kadar: politika
  crm_contracts'a çağıranın kendi RLS'iyle bakıyor (members read assigned
  contracts → arvo_firsat_tutar_gorebilir). Satış temsilcisi yalnızca
  kendi müşterisinin portal oturumunu görür; kurum dışı hiç kimse hiçbir
  şey görmez. Sayaç ve liste bu yüzden sunucuda, kişinin kendi istemcisiyle
  okunur — service_role ile okuyup süzmek kuralı kodda ikinci kez yazmak
  olurdu.

  Gizlilik: yalnızca zaman; IP ve cihaz bilgisi YOK.
*/

create table if not exists public.crm_portal_oturumlari (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  contract_id uuid not null references public.crm_contracts(id) on delete cascade,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz,
  bitis_nedeni text,
  constraint crm_portal_oturumlari_bitis_check check (bitis_nedeni is null or bitis_nedeni = any (array['yeni_sorgu'::text])),
  constraint crm_portal_oturumlari_bitis_tutarli check ((ended_at is null) = (bitis_nedeni is null))
);

-- Sayaç sorgusu: kurumun açık (bitmemiş) oturumları, son görülmeye göre.
create index if not exists crm_portal_oturumlari_acik_idx
  on public.crm_portal_oturumlari (organization_id, last_seen_at desc) where ended_at is null;
create index if not exists crm_portal_oturumlari_sozlesme_idx
  on public.crm_portal_oturumlari (contract_id);

alter table public.crm_portal_oturumlari enable row level security;

drop policy if exists portal_oturumu_sozlesmeyi_goren_okur on public.crm_portal_oturumlari;
create policy portal_oturumu_sozlesmeyi_goren_okur on public.crm_portal_oturumlari
  as permissive for select to authenticated
  using (exists (
    select 1 from public.crm_contracts c
    where c.id = crm_portal_oturumlari.contract_id
      and c.organization_id = crm_portal_oturumlari.organization_id
  ));

revoke all on table public.crm_portal_oturumlari from public, anon, authenticated;
grant select on table public.crm_portal_oturumlari to authenticated;
grant all on table public.crm_portal_oturumlari to service_role;
