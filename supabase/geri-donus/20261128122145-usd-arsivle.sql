/*
  USD FİYAT SATIRLARINI ARŞİVLE — GERİ DÖNÜŞÜN BİRİNCİ ADIMI.

  BU BİR MIGRATION DEĞİL; elle çalıştırılır (supabase/geri-donus).

  `20261128122145-geri-al.sql` birincil anahtarı `(kod)`a döndürüyor ve
  aynı kodun iki satırı varsa HİÇBİR ŞEY YAPMADAN düşüyor — haklı
  olarak: tek sütunlu anahtar ikinci satırı taşıyamaz. Peki USD
  satırları ZATEN OLUŞTUYSA geçmiş ne olacak?

  Cevap: hiçbir şey SİLİNMİYOR, TAŞINIYOR.

   1. `platform_fiyat_listesi_usd_arsivi` tablosu USD satırlarının
      tamamını olduğu gibi alıyor (tutar, taslak, yayım anı, kim).
   2. Satırlar listeden kaldırılıyor; liste yeniden tek anahtarlı
      olabilecek hâle geliyor.
   3. `platform_fiyat_gecmisi` HİÇ ELLENMİYOR. Geçmiş zaten orada ve
      `para_birimi` sütununu taşıyor (20261128114027): hangi birimde
      ne zaman ne yayımlandığı kayıtlı kalıyor.

  İLERİ YÖNDE GERİ ALINABİLİR: 20261128122145 yeniden uygulandıktan
  sonra arşivdeki satırlar listeye geri yazılabiliyor (aşağıda hazır
  INSERT yorumda). Yani bu adım tek yönlü bir kayıp değil.

  SIRA: önce bu betik, sonra 20261128122145-geri-al.sql.
  Ölçüm: tests/db/para-birimi-geri-donus.test.mjs.
*/

create table if not exists public.platform_fiyat_listesi_usd_arsivi (
  kod text not null,
  para_birimi text not null,
  tur text,
  aylik_kurus bigint,
  taslak_kurus bigint,
  taslak_bekliyor boolean,
  yayimlandi_at timestamptz,
  updated_by uuid,
  updated_at timestamptz,
  arsivlendi timestamptz not null default now(),
  primary key (kod, para_birimi, arsivlendi)
);

alter table public.platform_fiyat_listesi_usd_arsivi enable row level security;

/* Arşiv iç kayıt: yalnızca kurucu okur, kimse API'den yazmaz. */
drop policy if exists kurucu_fiyat_arsivini_okur on public.platform_fiyat_listesi_usd_arsivi;
create policy kurucu_fiyat_arsivini_okur on public.platform_fiyat_listesi_usd_arsivi
  for select to authenticated
  using ((select private.is_arvoos_founder()));

revoke all on table public.platform_fiyat_listesi_usd_arsivi from anon, authenticated;
grant select on table public.platform_fiyat_listesi_usd_arsivi to authenticated;
grant all on table public.platform_fiyat_listesi_usd_arsivi to service_role;

insert into public.platform_fiyat_listesi_usd_arsivi
  (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_by, updated_at)
select kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_by, updated_at
  from public.platform_fiyat_listesi
 where para_birimi <> 'TRY';

delete from public.platform_fiyat_listesi where para_birimi <> 'TRY';

/*
  İLERİ YÖNDE GERİ YÜKLEME (20261128122145 yeniden uygulandıktan sonra):

    insert into public.platform_fiyat_listesi
      (kod, para_birimi, tur, aylik_kurus, taslak_kurus, taslak_bekliyor, yayimlandi_at, updated_by, updated_at)
    select a.kod, a.para_birimi, a.tur, a.aylik_kurus, a.taslak_kurus, a.taslak_bekliyor,
           a.yayimlandi_at, a.updated_by, a.updated_at
      from public.platform_fiyat_listesi_usd_arsivi a
      join (select kod, para_birimi, max(arsivlendi) as son
              from public.platform_fiyat_listesi_usd_arsivi group by 1, 2) s
        on s.kod = a.kod and s.para_birimi = a.para_birimi and s.son = a.arsivlendi
    on conflict (kod, para_birimi) do nothing;
*/
