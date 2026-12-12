-- AYARLAR YÖNETİM MERKEZİ, İLK TESLİM (12.12.2026).
--
-- İki tablo:
--
-- 1) panel_kullanici_tercihleri — "Panelim": tema, vurgu rengi, tablo
--    yoğunluğu, başlangıç sayfası, menü sırası/görünürlüğü, ana ekran
--    kartları ve panel içi bildirim tercihleri. ÇALIŞAN + KURUM başına bir
--    satır (panel_tablo_tercihleri ile aynı kural: iki kurumda çalışan iki
--    ayrı düzen). İçerik yalnızca GÖRÜNÜM: menüde bir modülü gizlemek
--    erişimi değiştirmez; paket ve rol izinleri sunucuda ve RLS'te
--    uygulanmaya devam eder. Uygulama okurken kişinin izinli modül ve kart
--    kümesiyle kesiştirir (lib/panel-tercihleri.ts); buraya yazılan bir
--    anahtar hiçbir veriyi açmaz.
--
-- 2) ayar_denetim_kayitlari — kurum ayarı ve yetki değişikliklerinin
--    DEĞİŞTİRİLEMEZ kaydı. Yalnızca sunucu yazar (service_role, oturumdaki
--    kişi ve kurum sunucuda belirlenir: lib/ayar-denetimi-sunucu.ts);
--    tarayıcıdaki oturum jetonuyla INSERT/UPDATE/DELETE yetkisi YOK.
--    activity_logs bu iş için kullanılmadı: o tabloya kurumdaki her etkin
--    üye yazabiliyor (activity_logs_insert), yani bir denetim kaydı
--    tarayıcıdan uydurulabilirdi. Okuma kurumun Kurum Sahibi ve
--    Yöneticisine (owner/admin) açık; panel ayrıca "settings.denetim.gor"
--    yeteneğine bakar (lib/yetkiler.ts, rlsBagli: yalnızca daraltılabilir).
--    Hassas değerler (IBAN, vergi no, anahtar/jeton) uygulama tarafından
--    maskelenmiş yazılır; tablo ham sırrı hiç görmez.

create table if not exists public.panel_kullanici_tercihleri (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tercihler jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id),
  constraint panel_kullanici_tercihleri_nesne_check check (jsonb_typeof(tercihler) = 'object'),
  -- Birkaç seçim ve iki kısa liste; şişirilmiş satır kimsenin işine yaramaz.
  constraint panel_kullanici_tercihleri_boyut_check check (pg_column_size(tercihler) <= 8192)
);

alter table public.panel_kullanici_tercihleri enable row level security;

-- Herkes YALNIZCA kendi satırını ve yalnızca etkin üyesi olduğu kurumda görür/yazar/siler.
drop policy if exists panel_kullanici_tercihleri_oku on public.panel_kullanici_tercihleri;
create policy panel_kullanici_tercihleri_oku on public.panel_kullanici_tercihleri
  as permissive for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists panel_kullanici_tercihleri_ekle on public.panel_kullanici_tercihleri;
create policy panel_kullanici_tercihleri_ekle on public.panel_kullanici_tercihleri
  as permissive for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.organization_memberships m
      where m.organization_id = panel_kullanici_tercihleri.organization_id
        and m.user_id = (select auth.uid())
        and m.is_active = true
    )
  );

drop policy if exists panel_kullanici_tercihleri_guncelle on public.panel_kullanici_tercihleri;
create policy panel_kullanici_tercihleri_guncelle on public.panel_kullanici_tercihleri
  as permissive for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.organization_memberships m
      where m.organization_id = panel_kullanici_tercihleri.organization_id
        and m.user_id = (select auth.uid())
        and m.is_active = true
    )
  );

-- "Varsayılana dön" satırı siler.
drop policy if exists panel_kullanici_tercihleri_sil on public.panel_kullanici_tercihleri;
create policy panel_kullanici_tercihleri_sil on public.panel_kullanici_tercihleri
  as permissive for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.panel_kullanici_tercihleri from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.panel_kullanici_tercihleri to authenticated;
grant all on table public.panel_kullanici_tercihleri to service_role;


create table if not exists public.ayar_denetim_kayitlari (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  -- Kişi silinse de kayıt kalır; ad kayıt anında aktor_adi'na yazılır.
  aktor_user_id uuid references auth.users(id) on delete set null,
  aktor_adi text,
  modul text not null,
  islem text not null,
  hedef text,
  sonuc text not null default 'basarili',
  -- Yalnızca değişen ve gösterilmesi uygun alanlar; hassas değerler maskeli.
  onceki jsonb,
  yeni jsonb,
  aciklama text,
  created_at timestamptz not null default now(),
  constraint ayar_denetim_kayitlari_modul_check check (modul = any (array['kurum','yetki','hizmet','akis','sablon','entegrasyon'])),
  constraint ayar_denetim_kayitlari_sonuc_check check (sonuc = any (array['basarili','basarisiz'])),
  constraint ayar_denetim_kayitlari_islem_check check (islem ~ '^[a-z_]{2,60}$'),
  constraint ayar_denetim_kayitlari_boyut_check check (pg_column_size(onceki) <= 16384 and pg_column_size(yeni) <= 16384 and coalesce(length(aciklama), 0) <= 1000 and coalesce(length(hedef), 0) <= 300)
);

create index if not exists ayar_denetim_kayitlari_kurum_zaman_idx on public.ayar_denetim_kayitlari (organization_id, created_at desc, id desc);
create index if not exists ayar_denetim_kayitlari_kurum_modul_idx on public.ayar_denetim_kayitlari (organization_id, modul, created_at desc);

alter table public.ayar_denetim_kayitlari enable row level security;

drop policy if exists ayar_denetim_kayitlari_oku on public.ayar_denetim_kayitlari;
create policy ayar_denetim_kayitlari_oku on public.ayar_denetim_kayitlari
  as permissive for select to authenticated
  using (
    exists (
      select 1 from public.organization_memberships m
      where m.organization_id = ayar_denetim_kayitlari.organization_id
        and m.user_id = (select auth.uid())
        and m.is_active = true
        and m.role::text = any (array['owner','admin'])
    )
  );

-- INSERT/UPDATE/DELETE politikası YOK: yazan yalnızca service_role.
revoke all on table public.ayar_denetim_kayitlari from public, anon, authenticated, service_role;
grant select on table public.ayar_denetim_kayitlari to authenticated;
grant select, insert, delete on table public.ayar_denetim_kayitlari to service_role;

-- Kayıt sonradan değiştirilemez; service_role dahil. (DELETE yalnızca kurum
-- silinirken kaskatla gerekiyor; ona dokunulmadı.)
create or replace function private.ayar_denetim_degismez()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Ayar denetim kaydı değiştirilemez' using errcode = '42501';
end;
$$;
revoke all on function private.ayar_denetim_degismez() from public, anon, authenticated;

drop trigger if exists ayar_denetim_kayitlari_degismez on public.ayar_denetim_kayitlari;
create trigger ayar_denetim_kayitlari_degismez
  before update on public.ayar_denetim_kayitlari
  for each row execute function private.ayar_denetim_degismez();
