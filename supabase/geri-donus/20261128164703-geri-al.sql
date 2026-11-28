/*
  AYLIK TAHSİLAT İŞLEVİNİ GERİ AL — HAZIRLANMIŞ GERİ DÖNÜŞ BETİĞİ.

  BU BİR MIGRATION DEĞİL ve `supabase/migrations/` altında DURMAZ
  (numaralı olsaydı her dağıtımda ve her akış testinde sırayla
  uygulanır, yani geçişi kendiliğinden geri alırdı). Elle, yalnızca
  karar verilirse çalıştırılır. Sınanıyor:
  tests/db/dagitim-sonrasi-geri-donus.test.mjs.

  NE İŞE YARIYOR. 20261128164703 `platform_tahsilat_aylik`'ı DÜŞÜRÜP
  yeni dönüş tipiyle (ay × birim) yeniden yaratıyor. Uygulamanın ESKİ
  sürümü (main @ 5ef77c8e) bu işlevi ÜÇ yerden çağırıyor —
  app/panel/platform/rapor/page.tsx, app/panel/platform/tahsilat/page.tsx,
  lib/aylik-musteri-raporu.ts — ve `birim` sütunu olmayan eski şekli
  bekliyor. Yani Vercel'den eski dağıtıma dönmek tek başına yetmiyor:
  bu işlev de eski hâline dönmeli, yoksa aylık tahsilat raporu ve
  grafiği yanlış ayrışır (aynı ay birim başına birden çok satır).

  ÖNCE OKUNACAK UYARI. Varsayılan yol GERİ DÖNÜŞ DEĞİL, İLERİ YÖNLÜ
  DÜZELTMEDİR (docs/para-birimi-gecis-plani.md). Bu betik son çare.

  VERİ KAYBI YOK. İşlev salt okuma; gövdesi değişiyor, hiçbir satıra
  dokunulmuyor. Birim bilgisi tablolarda duruyor, yalnızca bu işlev onu
  ayırmayı bırakıyor (eski davranış: bütün birimleri tek sayıya katar —
  geri dönüşün bedeli bu ve bilerek kabul ediliyor).

  SIRA. 20261128122145 de geri alınacaksa iki betik birlikte
  çalıştırılır; aralarında bağımlılık yok, sıra önemsiz. İkisini bir
  arada prova eden test yukarıda.

  KOŞUL: RAPORDA USD TAHSİLAT VARSA BU BETİK ÇALIŞMAZ (28.11.2026).

  İki geri dönüşün kapısı AYRI şeye bakıyor ve bunu karıştırmak
  tehlikeli:
   - Fiyat anahtarı geri dönüşü → `platform_fiyat_listesi`'ndeki USD
     FİYAT SATIRLARINA bakar (aynı kodun iki birimi duramaz).
   - Bu betik → raporun kapsadığı USD TAHSİLAT KAYITLARINA bakar.

  Neden: eski işlev birimleri AYIRMIYOR, hepsini tek `sum(amount)`
  içinde topluyor. Rapor USD tahsilat içeriyorsa eski gövdeyi geri
  yüklemek 100.000 TRY + 11.900 USD'yi 111.900 diye gösterir — yani
  PARA KÜTÜĞÜNDE yanlış rakam. Boş bir grafik kabul edilebilir, yanlış
  toplam edilemez. Bu yüzden betik sayıp düşüyor; o durumda para birimi
  ayrımını KORUYAN ileri yönlü düzeltme kullanılır
  (docs/para-birimi-gecis-plani.md → "C · rapor USD içeriyorsa").

  Pencere: işlevin kendi penceresiyle aynı (son 36 ay), yani raporun
  gerçekten gösterdiği kayıtlar sayılıyor — iki yıl önce kapanmış bir
  USD tahsilat bugünün raporunu etkilemiyorsa geri dönüşü de
  engellemiyor.
*/

do $$
declare
  v_usd_tahsilat integer;
  v_usd_bekleyen integer;
begin
  select count(*) into v_usd_tahsilat
  from public.organization_payment_requests r
  where r.currency = 'USD' and r.status = 'approved' and r.reviewed_at is not null
    and r.reviewed_at >= date_trunc('month', timezone('Europe/Istanbul', now())) - interval '36 months';

  select count(*) into v_usd_bekleyen
  from public.organization_payment_requests r
  where r.currency = 'USD' and r.status = 'pending'
    and r.created_at >= date_trunc('month', timezone('Europe/Istanbul', now())) - interval '36 months';

  /* Abone ödemelerinde birim sütunu 20261128133418'den beri kısıtlı;
     sütun yoksa (migration uygulanmamış) sayım atlanıyor. */
  if v_usd_tahsilat + v_usd_bekleyen > 0 then
    raise exception 'Geri alınamaz: raporun penceresinde % onaylı ve % bekleyen USD tahsilat kaydı var.',
      v_usd_tahsilat, v_usd_bekleyen
      using hint = 'Eski işlev birimleri tek toplama katar; para birimi ayrımını koruyan ileri yönlü düzeltmeyi kullanın (docs/para-birimi-gecis-plani.md).';
  end if;
end
$$;

drop function if exists public.platform_tahsilat_aylik(integer);

create or replace function public.platform_tahsilat_aylik(p_ay integer default 12)
returns table(ay date, tahsilat bigint, tahsilat_adet integer, bekleyen bigint, bekleyen_adet integer, proforma bigint, proforma_adet integer)
language sql
stable
set search_path to ''
as $function$
  with aylar as (
    select (date_trunc('month', timezone('Europe/Istanbul', now())) - make_interval(months => g))::date as ay
    from generate_series(0, greatest(least(coalesce(p_ay, 12), 36), 1) - 1) g
  ),
  musteri as (
    select id from public.organizations
    where coalesce(kind, 'customer') <> 'internal' and not grup_markasi
  ),
  gelen as (
    select r.amount, date_trunc('month', timezone('Europe/Istanbul', r.reviewed_at))::date as ay
    from public.organization_payment_requests r
    join musteri m on m.id = r.organization_id
    where r.status = 'approved' and r.reviewed_at is not null
    union all
    select s.amount, date_trunc('month', timezone('Europe/Istanbul', s.paid_at))::date
    from public.subscriber_payments s
    where s.paid_at is not null
  ),
  bekleyen as (
    select r.amount, date_trunc('month', timezone('Europe/Istanbul', r.created_at))::date as ay
    from public.organization_payment_requests r
    join musteri m on m.id = r.organization_id
    where r.status = 'pending'
  ),
  proforma as (
    select p.toplam as amount, date_trunc('month', p.duzenleme_tarihi)::date as ay
    from public.platform_proformalari p
    where p.durum = 'bekliyor'
      and p.gecerlilik_tarihi >= timezone('Europe/Istanbul', now())::date
      and (p.organization_id is null or p.organization_id in (select id from musteri))
  )
  select a.ay,
    coalesce((select sum(amount) from gelen g where g.ay = a.ay), 0)::bigint,
    (select count(*) from gelen g where g.ay = a.ay)::integer,
    coalesce((select sum(amount) from bekleyen b where b.ay = a.ay), 0)::bigint,
    (select count(*) from bekleyen b where b.ay = a.ay)::integer,
    coalesce((select sum(amount) from proforma p where p.ay = a.ay), 0)::bigint,
    (select count(*) from proforma p where p.ay = a.ay)::integer
  from aylar a
  order by a.ay
$function$;

/* Yetki canlıdaki gibi: işlev yalnızca service_role'e açık (konsol onu
   sunucu anahtarıyla, kurucuyu doğruladıktan sonra çağırıyor). */
revoke all on function public.platform_tahsilat_aylik(integer) from public, anon, authenticated;
grant execute on function public.platform_tahsilat_aylik(integer) to service_role;
