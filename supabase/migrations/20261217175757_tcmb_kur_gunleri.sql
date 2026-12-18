/*
  TCMB KUR ÖNBELLEĞİ — GÜN BAZINDA (17.12.2026).

  Finans → Giderler ve Finans → Raporlar her giderin TL ve USD
  karşılığını KENDİ gününün TCMB döviz alış kuruyla hesaplıyor
  (lib/finans/kur-karsilik.ts). Eskiden bülten yalnızca sunucu
  örneğinin belleğinde saklanıyordu (lib/finans/tcmb-kur-oku.ts): her
  soğuk başlangıçta yüzlerce gider gününün bülteni TCMB'den yeniden
  isteniyordu ve TCMB'ye ulaşılamayan bir anda geçmiş günler de
  "kur bulunamadı" oluyordu.

  Bir satır = bir TAKVİM günü:
    yayimlandi = true  → o gün bülten var; kurlar 1 birim döviz için TL
                         (döviz alış, TCMB "Unit" alanına bölünmüş).
    yayimlandi = false → o gün bülten yok (hafta sonu, resmî tatil; TCMB
                         404). Önceki güne bakılır.
  Geçmiş bülten değişmez; bugünün "yok"u YAZILMAZ (15:30'da yayımlanır).

  Kurum verisi değil, herkese açık referans verisi: organization_id yok.
  Okuma oturum açmış herkese açık; YAZMA yalnızca sunucuda service_role
  ile (istemciden yazılabilseydi bir kullanıcı herkesin karşılığını
  değiştirebilirdi). Uygulama tablo yokken (migration canlıya
  uygulanmadan) yalnızca bellek önbelleğiyle çalışır.
*/
create table if not exists public.tcmb_kur_gunleri (
  gun date primary key,
  yayimlandi boolean not null,
  kurlar jsonb,
  alindi_at timestamptz not null default now(),
  constraint tcmb_kur_gunleri_kurlar_yayimlanan check (
    (yayimlandi and kurlar is not null and jsonb_typeof(kurlar) = 'object' and (kurlar ? 'USD'))
    or (not yayimlandi and kurlar is null)
  )
);

alter table public.tcmb_kur_gunleri enable row level security;

drop policy if exists "tcmb_kur_gunleri_okuma" on public.tcmb_kur_gunleri;
create policy "tcmb_kur_gunleri_okuma" on public.tcmb_kur_gunleri
  for select to authenticated using (true);
-- Kapatılmış oturum / tamamlanmamış ikinci adım bu tabloyu da okuyamaz (20261217120000 kuralı: her RLS tablosunda).
drop policy if exists hesap_oturumu_gecerli on public.tcmb_kur_gunleri;
create policy hesap_oturumu_gecerli on public.tcmb_kur_gunleri as restrictive for all to authenticated
  using ((select public.hesap_oturumu_gecerli())) with check ((select public.hesap_oturumu_gecerli()));

revoke all on table public.tcmb_kur_gunleri from public, anon, authenticated;
grant select on table public.tcmb_kur_gunleri to authenticated;
grant select, insert, update on table public.tcmb_kur_gunleri to service_role;
