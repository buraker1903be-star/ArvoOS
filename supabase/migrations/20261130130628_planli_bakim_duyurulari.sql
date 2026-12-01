/*
  PLANLI BAKIM DUYURUSU (30.11.2026). Kural lib/konsol/bakim-duyurusu.ts,
  ekran app/panel/platform/bakim.

  Kurumlara duyuru (platform_duyurulari, 02.11.2026) tek hedef ve zaman
  aralığı olmadan çalışıyordu: "ArvoLab 3 Aralık 02:00–04:00 arası
  kapalı" diyebilmek için ne başlangıç/bitiş ne de birden fazla ürün
  seçilebiliyordu. Bu tablo onun bakım hâli; duyuru tablosu yerinde
  kalıyor (ikisi ayrı iş: biri serbest duyuru, öteki planlı kesinti).

  İKİ TABLO, ÇÜNKÜ TESLİM KANAL BAZINDA İZLENİYOR:

   - platform_bakim_duyurulari: duyurunun kendisi (başlık, mesaj,
     aralık, hedef ürünler).
   - platform_bakim_gonderimleri: HER ALICI × HER KANAL için bir satır.
     Benzersizlik (duyuru, kanal, hedef) üzerinde: çift tıklama,
     eşzamanlı yayım ve yeniden deneme aynı alıcıya ikinci kez
     göndermiyor — kararı veritabanı veriyor, uygulamanın "önce oku
     sonra yaz" denetimi değil (o iki istek arasında yarışır).

  İSTEK ANAHTARI (istek_anahtari): formun ürettiği kimlik. Aynı form
  iki kez gönderilirse ikinci kayıt açılmıyor, var olanın üstüne
  gidiliyor. Çift tıklamanın İKİ DUYURU üretmesini bu engelliyor;
  yukarıdaki gönderim tekilliği ise aynı duyurunun ikinci kez
  gönderilmesini.

  Zaman damgaları timestamptz: sunucu UTC'de çalışıyor, ekran
  Europe/Istanbul gösteriyor (AGENTS.md · lib/istanbul-date).
*/
create table if not exists public.platform_bakim_duyurulari (
  id uuid primary key default gen_random_uuid(),
  istek_anahtari uuid not null unique,
  baslik text not null check (char_length(baslik) between 3 and 120),
  mesaj text not null check (char_length(mesaj) between 3 and 2000),
  baslangic timestamptz not null,
  bitis timestamptz not null,
  /*
    Hedef ürünler: en az bir, yalnızca bilinen kodlar (lib/products).

    COALESCE ŞART: boş dizide array_length NULL döndürüyor,
    `null between 1 and 4` de NULL — kısıt "yanlış" demediği için
    HİÇBİR ÜRÜNÜ hedeflemeyen duyuru kabul ediliyordu (kimseye
    ulaşmayan, ekranda duran bir kayıt). Testi
    tests/db/bakim-duyurusu.test.mjs sabitliyor.
  */
  urunler text[] not null constraint platform_bakim_urunleri check (
    coalesce(array_length(urunler, 1), 0) between 1 and 4
    and urunler <@ array['arvoos', 'arvolab', 'arc', 'randevu']::text[]
  ),
  /* GEÇERSİZ ARALIK VERİTABANINDA DA REDDEDİLİYOR: sunucu denetimi
     atlanırsa (başka bir yol, elle yazma) kayıt yine oluşmasın. */
  constraint platform_bakim_araligi check (bitis > baslangic),
  olusturan uuid references auth.users(id) on delete set null,
  olusturuldu timestamptz not null default now(),
  yayimlandi timestamptz
);

create index if not exists platform_bakim_duyurulari_baslangic_idx
  on public.platform_bakim_duyurulari (baslangic desc);

create table if not exists public.platform_bakim_gonderimleri (
  id uuid primary key default gen_random_uuid(),
  duyuru_id uuid not null references public.platform_bakim_duyurulari(id) on delete cascade,
  kanal text not null check (kanal in ('panel', 'eposta')),
  /* Panelde kurum kimliği, e-postada adres: ikisi de "bu alıcıya bu
     kanaldan gitti mi" sorusunun anahtarı. */
  hedef text not null check (char_length(hedef) between 1 and 320),
  durum text not null default 'gonderiliyor' check (durum in ('gonderiliyor', 'tamam', 'hata')),
  hata text,
  kurum_id uuid references public.organizations(id) on delete set null,
  olusturuldu timestamptz not null default now(),
  guncellendi timestamptz not null default now(),
  constraint platform_bakim_gonderim_tekil unique (duyuru_id, kanal, hedef)
);

create index if not exists platform_bakim_gonderimleri_duyuru_idx
  on public.platform_bakim_gonderimleri (duyuru_id, kanal, durum);

alter table public.platform_bakim_duyurulari enable row level security;
alter table public.platform_bakim_gonderimleri enable row level security;
revoke all on public.platform_bakim_duyurulari from public, anon;
revoke all on public.platform_bakim_gonderimleri from public, anon;
grant select, insert on public.platform_bakim_duyurulari to authenticated;
grant select on public.platform_bakim_gonderimleri to authenticated;

/*
  Yalnızca kurucu okur ve yazar; kiracıya kapalı. Gönderim satırlarını
  SUNUCU ANAHTARI yazıyor (service_role RLS'i atlıyor) — kurucunun
  oturumu onları yalnızca okuyor, çünkü teslim durumu bir ÖLÇÜM, elle
  düzeltilecek bir alan değil.
*/
drop policy if exists "Bakım duyurusunu kurucu okur" on public.platform_bakim_duyurulari;
create policy "Bakım duyurusunu kurucu okur" on public.platform_bakim_duyurulari for select to authenticated
  using ((select private.is_arvoos_founder()));
drop policy if exists "Bakım duyurusunu kurucu yazar" on public.platform_bakim_duyurulari;
create policy "Bakım duyurusunu kurucu yazar" on public.platform_bakim_duyurulari for insert to authenticated
  with check ((select private.is_arvoos_founder()) and olusturan = (select auth.uid()));

drop policy if exists "Bakım gönderimlerini kurucu okur" on public.platform_bakim_gonderimleri;
create policy "Bakım gönderimlerini kurucu okur" on public.platform_bakim_gonderimleri for select to authenticated
  using ((select private.is_arvoos_founder()));

/*
  TESLİM ÖZETİ GÖRÜNÜM OLARAK: ekran gönderim satırlarının TAMAMINI
  çekip bellekte saymıyor. Alıcı sayısı kurum sayısı kadar; otuz
  duyuruluk bir geçmişte satır sayısı PostgREST'in tavanını aşıp
  rozetleri sessizce eksiltirdi (AGENTS.md · rakam denetimi).

  security_invoker: RLS çağıranın yetkisiyle işliyor, yani yalnızca
  kurucu okuyor. Invoker OLMAYAN bir görünüm tablo RLS'ini atlardı.
*/
create or replace view public.platform_bakim_ozeti with (security_invoker = true) as
select
  g.duyuru_id,
  g.kanal,
  count(*) filter (where g.durum = 'tamam')::int as tamam,
  count(*) filter (where g.durum = 'hata')::int as hata,
  count(*) filter (where g.durum = 'gonderiliyor')::int as suruyor
from public.platform_bakim_gonderimleri g
group by g.duyuru_id, g.kanal;

revoke all on public.platform_bakim_ozeti from public, anon;
grant select on public.platform_bakim_ozeti to authenticated;
