/*
  AYLIK TAHSİLAT: PARA BİRİMİ KIRILIMI (28.11.2026).

  `platform_tahsilat_aylik` `sum(amount)`'ı para birimi ayırmadan
  topluyordu. Şerit rakamları 20261128140008 ile birim birim yazılmaya
  başladı ama HEMEN ALTINDAKİ grafik ve aylık rapor hâlâ TRY ile USD'yi
  aynı çubukta topluyordu: aynı ekranda bir sayı doğru, bir sayı yanlış
  (ölçüldü — ArvoLab ilk USD satın alması, önizleme).

  İşlev artık ay × BİRİM döndürüyor. Ekran her birim için AYRI bir
  grafik çiziyor; hiçbir yerde toplanmıyorlar. Proformanın birimi
  `platform_proformalari.para_birimi`den geliyor.

  Hiç veri olmasa bile TRY satırları dönüyor: boş bir grafik
  çizilebilsin, "veri yok" ile "okunamadı" karışmasın.

  SÜTUN EKLENDİ, SIRA DEĞİŞTİ: dönüş tipine `birim` girdiği için eski
  sürüm bu işlevi okuyamaz. Yayın sırasında bu migration uygulamanın
  yeni sürümü dağıtıldıktan SONRA uygulanır (S10).
*/

/* Dönüş tipine sütun eklendi: Postgres "cannot change return type of
   existing function" diyor, önce düşürmek gerekiyor. */
drop function if exists public.platform_tahsilat_aylik(integer);

create function public.platform_tahsilat_aylik(p_ay integer default 12)
returns table(ay date, birim text, tahsilat bigint, tahsilat_adet integer, bekleyen bigint, bekleyen_adet integer, proforma bigint, proforma_adet integer)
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
    select r.amount, coalesce(nullif(btrim(r.currency), ''), 'TRY') as birim,
           date_trunc('month', timezone('Europe/Istanbul', r.reviewed_at))::date as ay
    from public.organization_payment_requests r
    join musteri m on m.id = r.organization_id
    where r.status = 'approved' and r.reviewed_at is not null
    union all
    select s.amount, coalesce(nullif(btrim(s.currency), ''), 'TRY'),
           date_trunc('month', timezone('Europe/Istanbul', s.paid_at))::date
    from public.subscriber_payments s
    where s.paid_at is not null
  ),
  bekleyen as (
    select r.amount, coalesce(nullif(btrim(r.currency), ''), 'TRY') as birim,
           date_trunc('month', timezone('Europe/Istanbul', r.created_at))::date as ay
    from public.organization_payment_requests r
    join musteri m on m.id = r.organization_id
    where r.status = 'pending'
  ),
  proforma as (
    select p.toplam as amount, coalesce(nullif(btrim(p.para_birimi), ''), 'TRY') as birim,
           date_trunc('month', p.duzenleme_tarihi)::date as ay
    from public.platform_proformalari p
    where p.durum = 'bekliyor'
      and p.gecerlilik_tarihi >= timezone('Europe/Istanbul', now())::date
      and (p.organization_id is null or p.organization_id in (select id from musteri))
  ),
  /* Hangi birimlerde veri var: ay × birim ızgarası ancak böyle
     kurulabiliyor. Hiç veri yoksa TRY tek başına kalıyor ki grafik
     boş bir seriyle de çizilebilsin. */
  birimler as (
    select distinct birim from (
      select birim from gelen union all select birim from bekleyen union all select birim from proforma
    ) t
    union select 'TRY'
  )
  select a.ay, b.birim,
    coalesce((select sum(amount) from gelen g where g.ay = a.ay and g.birim = b.birim), 0)::bigint,
    (select count(*) from gelen g where g.ay = a.ay and g.birim = b.birim)::integer,
    coalesce((select sum(amount) from bekleyen k where k.ay = a.ay and k.birim = b.birim), 0)::bigint,
    (select count(*) from bekleyen k where k.ay = a.ay and k.birim = b.birim)::integer,
    coalesce((select sum(amount) from proforma p where p.ay = a.ay and p.birim = b.birim), 0)::bigint,
    (select count(*) from proforma p where p.ay = a.ay and p.birim = b.birim)::integer
  from aylar a cross join birimler b
  order by b.birim, a.ay
$function$;


revoke all on function public.platform_tahsilat_aylik(integer) from public, anon, authenticated;
grant execute on function public.platform_tahsilat_aylik(integer) to service_role;
