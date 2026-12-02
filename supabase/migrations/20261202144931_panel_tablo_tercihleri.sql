-- TABLO SÜTUN TERCİHLERİ (02.12.2026, CRM tabloları).
--
-- Talepler, Teklifler ve Sözleşmeler listelerinde sütun başlığına sağ
-- tıklayıp (klavyede menü tuşu / Shift+F10, dokunmatikte uzun basma)
-- sütun gizleniyor, gösteriliyor (eklenebilir sütunlar dahil), sola /
-- sağa taşınıyor, varsayılana dönülüyor; başlık kenarından genişlik
-- ayarlanıyor. Tercih ÇALIŞAN + KURUM + TABLO
-- başına bir satır: aynı kişi iki kurumda çalışıyorsa iki ayrı düzen,
-- iki çalışan aynı kurumda birbirinin düzenini görmez.
--
-- Tarayıcıda (localStorage) tutulmadı: telefonla masaüstü arasında ve
-- tarayıcı temizlenince düzen kayboluyordu; tercihin bir kişiye ait
-- olduğu da yalnızca sunucuda güvenle söylenebilir.
--
-- İçerik yalnızca görünüm: hangi sütunun GÖRÜNECEĞİNE değil, kullanıcının
-- zaten görebildiği sütunlardan hangilerini GİZLEDİĞİNE dair. Uygulama
-- okurken kullanıcının yetkili olduğu sütun kataloğuyla kesiştiriyor
-- (lib/tablo-tercihleri.ts); buraya yazılan bir anahtar hiçbir veriyi
-- açmaz.

create table if not exists public.panel_tablo_tercihleri (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tablo text not null,
  -- Varsayılanda görünüp kullanıcının gizlediği sütunlar.
  gizli text[] not null default '{}'::text[],
  -- Varsayılanda gizli olup kullanıcının açtığı (eklenebilir) sütunlar.
  acik text[] not null default '{}'::text[],
  -- Kullanıcının sütun sırası; boşsa varsayılan sıra.
  sira text[] not null default '{}'::text[],
  genislik jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id, tablo),
  -- Tablo anahtarı uygulamanın sabit listesinden; serbest metin değil.
  constraint panel_tablo_tercihleri_tablo_check check (tablo ~ '^[a-z_]{2,40}$'),
  -- Boyut sınırı: bir sütun listesi ve sayılar; şişirilmiş bir satır kimsenin işine yaramaz.
  constraint panel_tablo_tercihleri_boyut_check check (cardinality(gizli) <= 40 and cardinality(acik) <= 40 and cardinality(sira) <= 40 and pg_column_size(genislik) <= 4096),
  constraint panel_tablo_tercihleri_genislik_check check (jsonb_typeof(genislik) = 'object')
);

alter table public.panel_tablo_tercihleri enable row level security;

-- Herkes YALNIZCA kendi satırını ve yalnızca etkin üyesi olduğu kurumda görür/yazar.
drop policy if exists panel_tablo_tercihleri_oku on public.panel_tablo_tercihleri;
create policy panel_tablo_tercihleri_oku on public.panel_tablo_tercihleri
  as permissive for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists panel_tablo_tercihleri_ekle on public.panel_tablo_tercihleri;
create policy panel_tablo_tercihleri_ekle on public.panel_tablo_tercihleri
  as permissive for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.organization_memberships m
      where m.organization_id = panel_tablo_tercihleri.organization_id
        and m.user_id = (select auth.uid())
        and m.is_active = true
    )
  );

drop policy if exists panel_tablo_tercihleri_guncelle on public.panel_tablo_tercihleri;
create policy panel_tablo_tercihleri_guncelle on public.panel_tablo_tercihleri
  as permissive for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.organization_memberships m
      where m.organization_id = panel_tablo_tercihleri.organization_id
        and m.user_id = (select auth.uid())
        and m.is_active = true
    )
  );

drop policy if exists panel_tablo_tercihleri_sil on public.panel_tablo_tercihleri;
create policy panel_tablo_tercihleri_sil on public.panel_tablo_tercihleri
  as permissive for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.panel_tablo_tercihleri from public, anon, authenticated;
grant select, insert, update, delete on table public.panel_tablo_tercihleri to authenticated;
grant all on table public.panel_tablo_tercihleri to service_role;
